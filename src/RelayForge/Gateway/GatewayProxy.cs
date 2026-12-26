using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using RelayForge.Billing;
using RelayForge.Contracts;
using RelayForge.Data;
using RelayForge.Providers;
using RelayForge.Security;
using Yarp.ReverseProxy.Forwarder;

namespace RelayForge.Gateway;

public sealed class ProviderTransformer(Provider provider, SecretProtector protector, string destination) : HttpTransformer
{
    public override async ValueTask TransformRequestAsync(HttpContext httpContext, HttpRequestMessage proxyRequest, string destinationPrefix, CancellationToken cancellationToken)
    {
        await base.TransformRequestAsync(httpContext, proxyRequest, destinationPrefix, cancellationToken);
        proxyRequest.RequestUri = new Uri(destination, UriKind.Absolute);
        proxyRequest.Headers.Host = null;
        proxyRequest.Headers.Remove("Authorization");
        proxyRequest.Headers.Remove("Cookie");
        proxyRequest.Headers.Remove("X-RelayForge-Request-Id");
        var credential = protector.Decrypt(new EncryptedSecret(provider.EncryptedCredential, provider.CredentialNonce, provider.CredentialKeyVersion));
        if (provider.AuthHeaderName.Equals("Authorization", StringComparison.OrdinalIgnoreCase))
            proxyRequest.Headers.Authorization = new AuthenticationHeaderValue(provider.AuthScheme ?? "Bearer", credential);
        else
            proxyRequest.Headers.TryAddWithoutValidation(provider.AuthHeaderName, string.IsNullOrWhiteSpace(provider.AuthScheme) ? credential : $"{provider.AuthScheme} {credential}");
        if (!string.IsNullOrWhiteSpace(provider.Organization)) proxyRequest.Headers.TryAddWithoutValidation("OpenAI-Organization", provider.Organization);
        if (!string.IsNullOrWhiteSpace(provider.Project)) proxyRequest.Headers.TryAddWithoutValidation("OpenAI-Project", provider.Project);
    }
}

public sealed class GatewayProxy(
    IHttpForwarder forwarder,
    HttpMessageInvoker httpClient,
    ApiKeyService apiKeys,
    BillingService billing,
    RelayForgeDbContext db,
    GatewayRateLimiter rateLimiter,
    SecretProtector protector,
    ILogger<GatewayProxy> logger)
{
    private static readonly HashSet<string> SupportedPaths = new(StringComparer.OrdinalIgnoreCase)
    {
        "/v1/chat/completions", "/v1/responses", "/v1/embeddings"
    };

    public async Task HandleAsync(HttpContext context)
    {
        var path = context.Request.Path.Value ?? string.Empty;
        if (!SupportedPaths.Contains(path))
        {
            await WriteErrorAsync(context, 404, "unsupported_endpoint", "This OpenAI endpoint is not implemented by RelayForge.");
            return;
        }
        var validation = await apiKeys.ValidateAsync(context.Request.Headers.Authorization, context.RequestAborted);
        if (!validation.Succeeded || validation.Key is null)
        {
            await WriteErrorAsync(context, validation.ErrorCode == "permission_denied" ? 403 : 401, validation.ErrorCode ?? "invalid_api_key", "The gateway API key is invalid, expired, or disabled.");
            return;
        }
        var key = validation.Key;
        var requestId = Guid.NewGuid();
        context.Response.Headers["X-RelayForge-Request-Id"] = requestId.ToString();
        var body = await ReadBodyAsync(context);
        if (body is null) return;
        JsonObject json;
        string publicModel;
        bool isStream;
        try
        {
            json = JsonNode.Parse(body) as JsonObject ?? throw new JsonException("JSON object required.");
            publicModel = json["model"]?.GetValue<string>() ?? throw new JsonException("model is required.");
            isStream = json["stream"]?.GetValue<bool>() ?? false;
        }
        catch (Exception ex) when (ex is JsonException or InvalidOperationException)
        {
            await WriteErrorAsync(context, 400, "invalid_request", "The request body must be a JSON object with a valid model and stream flag.");
            return;
        }
        var model = await db.ProviderModels.Include(x => x.Provider).SingleOrDefaultAsync(x => x.PublicName == publicModel, context.RequestAborted);
        if (model is null || !key.ApiKeyModels.Any(x => x.ProviderModelId == model.Id))
        {
            await WriteErrorAsync(context, 404, "model_not_found", "The requested model is not available to this API key.");
            return;
        }
        var provider = model.Provider;
        if (provider.Status != "active" || model.Status != "active")
        {
            await WriteErrorAsync(context, 403, "permission_denied", "The provider or model is disabled.");
            return;
        }
        if ((path.EndsWith("/chat/completions", StringComparison.OrdinalIgnoreCase) && !model.SupportsChat) ||
            (path.EndsWith("/responses", StringComparison.OrdinalIgnoreCase) && !model.SupportsResponses) ||
            (path.EndsWith("/embeddings", StringComparison.OrdinalIgnoreCase) && !model.SupportsEmbeddings))
        {
            await WriteErrorAsync(context, 404, "unsupported_endpoint", "The selected model does not support this endpoint.");
            return;
        }
        if (key.Account.Balance <= 0 || (key.QuotaLimit is not null && key.QuotaUsed >= key.QuotaLimit))
        {
            await WriteErrorAsync(context, 429, "insufficient_quota", "The account balance or API key quota is exhausted.");
            return;
        }
        if (!rateLimiter.TryAcquireRpm(key.Id, key.RpmLimit, out var retryAfter))
        {
            context.Response.Headers.RetryAfter = retryAfter.ToString();
            await WriteErrorAsync(context, 429, "rate_limit_exceeded", "The API key rate limit was exceeded.");
            return;
        }
        if (!rateLimiter.TryEnter(key.Id, key.MaxConcurrentRequests))
        {
            await WriteErrorAsync(context, 429, "rate_limit_exceeded", "The API key concurrency limit was exceeded.");
            return;
        }
        if (!rateLimiter.TryEnterProvider(provider.Id, provider.MaxConcurrentRequests))
        {
            rateLimiter.Exit(key.Id, key.MaxConcurrentRequests);
            await WriteErrorAsync(context, 429, "rate_limit_exceeded", "The provider concurrency limit was exceeded.");
            return;
        }
        var entered = true;
        Stream? originalResponseBody = null;
        SseUsageStream? sseStream = null;
        CapturingResponseStream? captureStream = null;
        UsageRequest? usageRequest = null;
        try
        {
            ProviderModelPrice price;
            try { price = await billing.GetCurrentPriceAsync(model.Id, key.Account.Currency, context.RequestAborted); }
            catch (ServiceException ex) { await WriteErrorAsync(context, ex.StatusCode, ex.Code, ex.Message); return; }
            usageRequest = await billing.StartRequestAsync(key, provider, model, price, path, isStream, context.RequestAborted, requestId);
            json["model"] = model.ProviderModelId;
            var exposeUsage = isStream && json["stream_options"]?["include_usage"]?.GetValue<bool>() == true;
            if (isStream && path.EndsWith("/chat/completions", StringComparison.OrdinalIgnoreCase) && model.SupportsStreamUsage)
            {
                if (json["stream_options"] is not JsonObject streamOptions)
                {
                    streamOptions = new JsonObject();
                    json["stream_options"] = streamOptions;
                }
                streamOptions["include_usage"] = true;
            }
            var upstreamBody = Encoding.UTF8.GetBytes(json.ToJsonString());
            originalResponseBody = context.Response.Body;
            var destination = ProviderService.BuildEndpoint(provider.BaseUrl, path) + context.Request.QueryString;
            var error = ForwarderError.None;
            var attempts = 0;
            while (attempts < 2)
            {
                if (attempts > 0)
                {
                    ResetResponse(context);
                    context.Response.Headers["X-RelayForge-Request-Id"] = requestId.ToString();
                }
                if (isStream)
                {
                    sseStream = new SseUsageStream(originalResponseBody, exposeUsage || path.EndsWith("/responses", StringComparison.OrdinalIgnoreCase));
                    captureStream = null;
                    context.Response.Body = sseStream;
                }
                else
                {
                    captureStream = new CapturingResponseStream(originalResponseBody);
                    sseStream = null;
                    context.Response.Body = captureStream;
                }
                attempts++;
                context.Request.Body = new MemoryStream(upstreamBody, writable: false);
                context.Request.ContentLength = upstreamBody.Length;
                var attempt = new RequestAttempt { RequestId = usageRequest.Id, AttemptNo = attempts, ProviderId = provider.Id, ProviderModelId = model.Id };
                await billing.AddAttemptAsync(attempt, context.RequestAborted);
                var config = new ForwarderRequestConfig { ActivityTimeout = isStream ? TimeSpan.FromMinutes(10) : TimeSpan.FromMilliseconds(provider.ResponseTimeoutMs) };
                error = await forwarder.SendAsync(context, destination, httpClient, config, new ProviderTransformer(provider, protector, destination));
                attempt.CompletedAt = DateTimeOffset.UtcNow;
                attempt.DurationMs = Math.Max(0, (long)(attempt.CompletedAt.Value - attempt.StartedAt).TotalMilliseconds);
                attempt.HttpStatus = context.Response.StatusCode;
                attempt.ErrorCode = error == ForwarderError.None && attempt.HttpStatus < 500 ? null : error == ForwarderError.None ? "provider_http_error" : error.ToString();
                attempt.ProviderRequestId = context.Response.Headers["x-request-id"].FirstOrDefault();
                await db.SaveChangesAsync(context.RequestAborted);
                var shouldRetry = attempts < 2 && !context.Response.HasStarted && IsRetryable(error, context.Response.StatusCode);
                if (!shouldRetry) break;
                context.Response.Body = originalResponseBody;
            }
            if (sseStream is not null) await sseStream.CompleteAsync(context.RequestAborted);
            captureStream?.Complete();
            var providerRequestId = context.Response.Headers["x-request-id"].FirstOrDefault();
            var statusCode = context.Response.StatusCode;
            if (error != ForwarderError.None && !context.Response.HasStarted)
            {
                await WriteErrorAsync(context, error == ForwarderError.RequestTimedOut ? 504 : 502, error == ForwarderError.RequestTimedOut ? "provider_timeout" : "provider_error", "The provider request failed.");
                statusCode = context.Response.StatusCode;
            }
            if (error == ForwarderError.None && statusCode is >= 200 and < 300)
            {
                var usage = sseStream?.Usage ?? captureStream?.Usage;
                if (usage is not null) await billing.SettleAsync(usageRequest.Id, usage, statusCode, providerRequestId, sseStream?.FirstTokenAt, CancellationToken.None);
                else await billing.MarkAsync(usageRequest.Id, "succeeded", statusCode, "usage_missing", providerRequestId, sseStream?.FirstTokenAt, "usage_missing", CancellationToken.None);
            }
            else
            {
                await billing.MarkAsync(usageRequest.Id, "provider_failed", statusCode, "no_charge", providerRequestId, sseStream?.FirstTokenAt, error == ForwarderError.None ? "provider_error" : error.ToString(), CancellationToken.None);
            }
        }
        catch (OperationCanceledException) when (context.RequestAborted.IsCancellationRequested)
        {
            if (usageRequest is not null) await billing.MarkAsync(usageRequest.Id, "client_cancelled", context.Response.HasStarted ? context.Response.StatusCode : null, "usage_missing", null, sseStream?.FirstTokenAt, "client_cancelled", CancellationToken.None);
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Gateway request {RequestId} failed", requestId);
            if (usageRequest is not null) await billing.MarkAsync(usageRequest.Id, "gateway_failed", context.Response.HasStarted ? context.Response.StatusCode : 502, "usage_missing", null, sseStream?.FirstTokenAt, "gateway_error", CancellationToken.None);
            if (!context.Response.HasStarted) await WriteErrorAsync(context, 502, "provider_error", "The gateway could not complete the provider request.");
        }
        finally
        {
            if (originalResponseBody is not null) context.Response.Body = originalResponseBody;
            if (entered)
            {
                rateLimiter.Exit(key.Id, key.MaxConcurrentRequests);
                rateLimiter.ExitProvider(provider.Id, provider.MaxConcurrentRequests);
            }
        }
    }

    public async Task GetModelsAsync(HttpContext context)
    {
        var validation = await apiKeys.ValidateAsync(context.Request.Headers.Authorization, context.RequestAborted);
        if (!validation.Succeeded || validation.Key is null)
        {
            await WriteErrorAsync(context, 401, "invalid_api_key", "The gateway API key is invalid, expired, or disabled.");
            return;
        }
        var allowed = validation.Key.ApiKeyModels.Select(x => x.ProviderModelId).ToArray();
        var models = await db.ProviderModels.AsNoTracking().Include(x => x.Provider).Where(x => allowed.Contains(x.Id) && x.Status == "active" && x.Provider.Status == "active").OrderBy(x => x.PublicName).ToListAsync(context.RequestAborted);
        context.Response.ContentType = "application/json";
        await context.Response.WriteAsJsonAsync(new { @object = "list", data = models.Select(x => new { id = x.PublicName, @object = "model", created = x.CreatedAt.ToUnixTimeSeconds(), owned_by = x.Provider.CatalogProviderId ?? "custom" }) }, context.RequestAborted);
    }

    private static async Task<byte[]?> ReadBodyAsync(HttpContext context)
    {
        const int maxBytes = 10 * 1024 * 1024;
        if (context.Request.ContentLength > maxBytes)
        {
            await WriteErrorAsync(context, 400, "invalid_request", "The request body is too large.");
            return null;
        }
        await using var memory = new MemoryStream();
        var buffer = new byte[16 * 1024];
        int read;
        while ((read = await context.Request.Body.ReadAsync(buffer, context.RequestAborted)) > 0)
        {
            if (memory.Length + read > maxBytes)
            {
                await WriteErrorAsync(context, 400, "invalid_request", "The request body is too large.");
                return null;
            }
            await memory.WriteAsync(buffer.AsMemory(0, read), context.RequestAborted);
        }
        return memory.ToArray();
    }

    private static bool IsRetryable(ForwarderError error, int statusCode) => error is ForwarderError.Request or ForwarderError.RequestTimedOut || statusCode is 408 or 429 or 500 or 502 or 503 or 504;
    private static void ResetResponse(HttpContext context)
    {
        context.Response.StatusCode = StatusCodes.Status200OK;
        context.Response.Headers.Clear();
        context.Response.ContentLength = null;
    }

    private static async Task WriteErrorAsync(HttpContext context, int statusCode, string code, string message)
    {
        if (context.Response.HasStarted) return;
        context.Response.StatusCode = statusCode;
        context.Response.ContentType = "application/json";
        await context.Response.WriteAsJsonAsync(new { error = new { message, type = code == "insufficient_quota" ? "insufficient_quota" : "invalid_request_error", param = (string?)null, code } }, context.RequestAborted);
    }
}
