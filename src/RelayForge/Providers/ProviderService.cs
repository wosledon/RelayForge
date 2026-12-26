using System.Diagnostics;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using RelayForge.Catalog;
using RelayForge.Contracts;
using RelayForge.Data;
using RelayForge.Security;

namespace RelayForge.Providers;

public sealed class ProviderService(RelayForgeDbContext db, CatalogService catalog, SecretProtector protector, IHttpClientFactory httpClientFactory)
{
    public async Task<IReadOnlyList<ProviderDto>> ListAsync(CancellationToken cancellationToken) =>
        await db.Providers.AsNoTracking().OrderBy(x => x.Name).Select(x => new ProviderDto(x.Id, x.Source, x.CatalogProviderId, x.Name, x.BaseUrl, x.AuthHeaderName, x.AuthScheme,
            x.EncryptedCredential.Length > 0, x.Status, x.ConnectTimeoutMs, x.ResponseTimeoutMs, x.MaxConcurrentRequests, x.Models.Count, x.CreatedAt)).ToListAsync(cancellationToken);

    public async Task<ProviderDto?> GetAsync(Guid id, CancellationToken cancellationToken) =>
        await db.Providers.AsNoTracking().Where(x => x.Id == id).Select(x => new ProviderDto(x.Id, x.Source, x.CatalogProviderId, x.Name, x.BaseUrl, x.AuthHeaderName, x.AuthScheme,
            x.EncryptedCredential.Length > 0, x.Status, x.ConnectTimeoutMs, x.ResponseTimeoutMs, x.MaxConcurrentRequests, x.Models.Count, x.CreatedAt)).SingleOrDefaultAsync(cancellationToken);

    public async Task<ProviderDto> ImportAsync(ImportProviderRequest request, CancellationToken cancellationToken)
    {
        if (request.SelectedModels is null or { Count: 0 }) throw BadRequest("Select at least one model.");
        if (string.IsNullOrWhiteSpace(request.Credential)) throw BadRequest("Provider credential is required.");
        var entry = await catalog.GetProviderAsync(request.CatalogProviderId, cancellationToken) ?? throw NotFound("Catalog provider was not found.");
        if (entry.Dto.Compatibility == "manual_required" && !request.ConfirmCompatibility)
            throw new ServiceException(400, "compatibility_confirmation_required", "Confirm that this provider exposes an OpenAI-compatible endpoint before importing it.");
        var baseUrl = request.BaseUrl ?? entry.Dto.Api ?? (entry.Dto.Compatibility == "openai" ? "https://api.openai.com/v1" : null);
        if (string.IsNullOrWhiteSpace(baseUrl)) throw BadRequest("Base URL is required for this provider.");
        ValidateBaseUrl(baseUrl);
        var snapshot = await catalog.CurrentAsync(cancellationToken);
        var provider = new Provider
        {
            Source = "models_dev",
            CatalogProviderId = entry.Id,
            CatalogSnapshotId = snapshot?.Id,
            Name = string.IsNullOrWhiteSpace(request.Name) ? entry.Dto.Name : request.Name.Trim(),
            BaseUrl = NormalizeBaseUrl(baseUrl),
            AuthHeaderName = string.IsNullOrWhiteSpace(request.AuthHeaderName) ? "Authorization" : request.AuthHeaderName.Trim(),
            AuthScheme = string.IsNullOrWhiteSpace(request.AuthScheme) ? "Bearer" : request.AuthScheme.Trim(),
            Organization = request.Organization,
            Project = request.Project,
            Status = request.Enabled ? "active" : "disabled"
        };
        ApplyCredential(provider, request.Credential);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        db.Providers.Add(provider);
        foreach (var selected in request.SelectedModels)
        {
            var model = await catalog.GetModelAsync(entry.Id, selected.CatalogModelId, cancellationToken) ?? throw NotFound($"Catalog model '{selected.CatalogModelId}' was not found.");
            AddCatalogModel(provider, model, selected, snapshot?.Id);
        }
        db.AuditLogs.Add(new AuditLog { Action = "provider.import", TargetType = "provider", TargetId = provider.Id.ToString(), DetailsJson = JsonSerializer.Serialize(new { provider = entry.Id, models = request.SelectedModels.Count }) });
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return (await GetAsync(provider.Id, cancellationToken))!;
    }

    public async Task<ProviderDto> CreateCustomAsync(CreateCustomProviderRequest request, CancellationToken cancellationToken)
    {
        if (request.Models is null or { Count: 0 }) throw BadRequest("Add at least one model in the provider wizard.");
        if (string.IsNullOrWhiteSpace(request.Credential)) throw BadRequest("Provider credential is required.");
        ValidateBaseUrl(request.BaseUrl);
        var provider = new Provider
        {
            Source = "custom",
            Name = request.Name.Trim(),
            BaseUrl = NormalizeBaseUrl(request.BaseUrl),
            AuthHeaderName = string.IsNullOrWhiteSpace(request.AuthHeaderName) ? "Authorization" : request.AuthHeaderName.Trim(),
            AuthScheme = string.IsNullOrWhiteSpace(request.AuthScheme) ? "Bearer" : request.AuthScheme.Trim(),
            ConnectTimeoutMs = request.ConnectTimeoutMs,
            ResponseTimeoutMs = request.ResponseTimeoutMs,
            MaxConcurrentRequests = request.MaxConcurrentRequests,
            Organization = request.Organization,
            Project = request.Project,
            Status = request.Enabled ? "active" : "disabled"
        };
        ApplyCredential(provider, request.Credential);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        db.Providers.Add(provider);
        foreach (var item in request.Models)
        {
            if (string.IsNullOrWhiteSpace(item.ProviderModelId)) throw BadRequest("Every custom model needs a provider model ID.");
            var model = new ProviderModel
            {
                Provider = provider,
                ProviderModelId = item.ProviderModelId.Trim(),
                PublicName = string.IsNullOrWhiteSpace(item.PublicName) ? $"custom/{provider.Id:N}/{item.ProviderModelId.Trim()}" : item.PublicName.Trim(),
                DisplayName = string.IsNullOrWhiteSpace(item.DisplayName) ? item.ProviderModelId.Trim() : item.DisplayName.Trim(),
                Source = "custom",
                SupportsChat = item.SupportsChat,
                SupportsResponses = item.SupportsResponses,
                SupportsEmbeddings = item.SupportsEmbeddings,
                SupportsStreamUsage = item.SupportsStreamUsage,
                ContextWindow = item.ContextWindow,
                MaxOutputTokens = item.MaxOutputTokens,
                CapabilitiesJson = "{}"
            };
            AddPrice(model, item.InputPerMillion, item.CachedInputPerMillion, item.OutputPerMillion, "USD", DateTimeOffset.UtcNow);
            provider.Models.Add(model);
        }
        db.AuditLogs.Add(new AuditLog { Action = "provider.create", TargetType = "provider", TargetId = provider.Id.ToString(), DetailsJson = JsonSerializer.Serialize(new { provider.Source, models = request.Models.Count }) });
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return (await GetAsync(provider.Id, cancellationToken))!;
    }

    public async Task<ProviderDto?> UpdateAsync(Guid id, UpdateProviderRequest request, CancellationToken cancellationToken)
    {
        var provider = await db.Providers.SingleOrDefaultAsync(x => x.Id == id, cancellationToken);
        if (provider is null) return null;
        if (request.Name is not null) provider.Name = request.Name.Trim();
        if (request.BaseUrl is not null) { ValidateBaseUrl(request.BaseUrl); provider.BaseUrl = NormalizeBaseUrl(request.BaseUrl); }
        if (request.AuthHeaderName is not null) provider.AuthHeaderName = request.AuthHeaderName.Trim();
        if (request.AuthScheme is not null) provider.AuthScheme = request.AuthScheme.Trim();
        if (request.Status is not null) provider.Status = request.Status;
        if (request.ConnectTimeoutMs is not null) provider.ConnectTimeoutMs = request.ConnectTimeoutMs.Value;
        if (request.ResponseTimeoutMs is not null) provider.ResponseTimeoutMs = request.ResponseTimeoutMs.Value;
        if (request.MaxConcurrentRequests is not null) provider.MaxConcurrentRequests = request.MaxConcurrentRequests;
        if (request.Organization is not null) provider.Organization = request.Organization;
        if (request.Project is not null) provider.Project = request.Project;
        provider.UpdatedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(cancellationToken);
        return await GetAsync(id, cancellationToken);
    }

    public async Task<bool> UpdateCredentialAsync(Guid id, UpdateCredentialRequest request, CancellationToken cancellationToken)
    {
        var provider = await db.Providers.SingleOrDefaultAsync(x => x.Id == id, cancellationToken);
        if (provider is null) return false;
        if (string.IsNullOrWhiteSpace(request.Credential)) throw BadRequest("Credential is required.");
        ApplyCredential(provider, request.Credential);
        if (request.AuthHeaderName is not null) provider.AuthHeaderName = request.AuthHeaderName.Trim();
        if (request.AuthScheme is not null) provider.AuthScheme = request.AuthScheme.Trim();
        provider.UpdatedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(cancellationToken);
        return true;
    }

    public async Task<IReadOnlyList<ProviderModelDto>> GetModelsAsync(Guid providerId, CancellationToken cancellationToken)
    {
        var models = await db.ProviderModels.AsNoTracking().Include(x => x.Prices).Where(x => x.ProviderId == providerId).OrderBy(x => x.PublicName).ToListAsync(cancellationToken);
        return models.Select(ToModelDto).ToArray();
    }

    public async Task<ProviderModelDto> AddCatalogModelsAsync(Guid providerId, ImportProviderModelRequest request, CancellationToken cancellationToken)
    {
        var provider = await db.Providers.Include(x => x.Models).SingleOrDefaultAsync(x => x.Id == providerId, cancellationToken) ?? throw NotFound("Provider was not found.");
        if (provider.CatalogProviderId is null) throw BadRequest("This custom provider does not have a models.dev catalog.");
        var model = await catalog.GetModelAsync(provider.CatalogProviderId, request.CatalogModelId, cancellationToken) ?? throw NotFound("Catalog model was not found.");
        if (provider.Models.Any(x => x.ProviderModelId == request.CatalogModelId)) throw new ServiceException(409, "model_exists", "The model is already configured for this provider.");
        AddCatalogModel(provider, model, request, provider.CatalogSnapshotId);
        await db.SaveChangesAsync(cancellationToken);
        return ToModelDto(provider.Models.Single(x => x.ProviderModelId == request.CatalogModelId));
    }

    public async Task<ProviderModelDto> AddCustomModelAsync(Guid providerId, CustomProviderModelRequest request, CancellationToken cancellationToken)
    {
        var provider = await db.Providers.Include(x => x.Models).SingleOrDefaultAsync(x => x.Id == providerId, cancellationToken) ?? throw NotFound("Provider was not found.");
        if (provider.Models.Any(x => x.ProviderModelId == request.ProviderModelId)) throw new ServiceException(409, "model_exists", "The model is already configured for this provider.");
        var model = new ProviderModel
        {
            Provider = provider,
            ProviderId = provider.Id,
            ProviderModelId = request.ProviderModelId.Trim(),
            PublicName = string.IsNullOrWhiteSpace(request.PublicName) ? $"custom/{provider.Id:N}/{request.ProviderModelId.Trim()}" : request.PublicName.Trim(),
            DisplayName = string.IsNullOrWhiteSpace(request.DisplayName) ? request.ProviderModelId.Trim() : request.DisplayName.Trim(),
            Source = "custom",
            SupportsChat = request.SupportsChat,
            SupportsResponses = request.SupportsResponses,
            SupportsEmbeddings = request.SupportsEmbeddings,
            SupportsStreamUsage = request.SupportsStreamUsage,
            ContextWindow = request.ContextWindow,
            MaxOutputTokens = request.MaxOutputTokens
        };
        var price = AddPrice(model, request.InputPerMillion, request.CachedInputPerMillion, request.OutputPerMillion, "USD", DateTimeOffset.UtcNow);
        db.ProviderModels.Add(model);
        db.ProviderModelPrices.Add(price);
        await db.SaveChangesAsync(cancellationToken);
        return ToModelDto(model);
    }

    public async Task<ProviderModelDto?> UpdateModelAsync(Guid providerId, Guid modelId, UpdateProviderModelRequest request, CancellationToken cancellationToken)
    {
        var model = await db.ProviderModels.Include(x => x.Prices).SingleOrDefaultAsync(x => x.Id == modelId && x.ProviderId == providerId, cancellationToken);
        if (model is null) return null;
        if (request.PublicName is not null) model.PublicName = request.PublicName.Trim();
        if (request.DisplayName is not null) model.DisplayName = request.DisplayName.Trim();
        if (request.SupportsChat is not null) model.SupportsChat = request.SupportsChat.Value;
        if (request.SupportsResponses is not null) model.SupportsResponses = request.SupportsResponses.Value;
        if (request.SupportsEmbeddings is not null) model.SupportsEmbeddings = request.SupportsEmbeddings.Value;
        if (request.SupportsStreamUsage is not null) model.SupportsStreamUsage = request.SupportsStreamUsage.Value;
        if (request.ContextWindow is not null) model.ContextWindow = request.ContextWindow;
        if (request.MaxInputTokens is not null) model.MaxInputTokens = request.MaxInputTokens;
        if (request.MaxOutputTokens is not null) model.MaxOutputTokens = request.MaxOutputTokens;
        if (request.Status is not null) model.Status = request.Status;
        model.UpdatedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(cancellationToken);
        return ToModelDto(model);
    }

    public async Task<ProviderPriceDto> CreatePriceAsync(Guid providerId, Guid modelId, CreatePriceRequest request, CancellationToken cancellationToken)
    {
        var model = await db.ProviderModels.Include(x => x.Prices).SingleOrDefaultAsync(x => x.Id == modelId && x.ProviderId == providerId, cancellationToken) ?? throw NotFound("Provider model was not found.");
        var from = request.EffectiveFrom ?? DateTimeOffset.UtcNow;
        if (model.Prices.Any(x => x.EffectiveFrom == from || (x.EffectiveTo is null && x.EffectiveFrom <= from) || (x.EffectiveFrom < from && x.EffectiveTo > from)))
            throw new ServiceException(409, "price_overlap", "The new price overlaps an existing price version.");
        var current = model.Prices.Where(x => x.EffectiveTo is null && x.EffectiveFrom <= from).OrderByDescending(x => x.EffectiveFrom).FirstOrDefault();
        if (current is not null) current.EffectiveTo = from;
        var price = AddPrice(model, request.InputPerMillion, request.CachedInputPerMillion, request.OutputPerMillion, request.Currency, from);
        await db.SaveChangesAsync(cancellationToken);
        return ToPriceDto(price);
    }

    public async Task<bool> ClosePriceAsync(Guid providerId, Guid modelId, Guid priceId, CancellationToken cancellationToken)
    {
        var price = await db.ProviderModelPrices.SingleOrDefaultAsync(x => x.Id == priceId && x.ProviderModelId == modelId && x.ProviderModel.ProviderId == providerId, cancellationToken);
        if (price is null) return false;
        price.EffectiveTo = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(cancellationToken);
        return true;
    }

    public async Task<IReadOnlyList<AvailableProviderModelDto>> GetAvailableModelsAsync(Guid providerId, bool live, CancellationToken cancellationToken)
    {
        var provider = await db.Providers.AsNoTracking().Include(x => x.Models).SingleOrDefaultAsync(x => x.Id == providerId, cancellationToken) ?? throw NotFound("Provider was not found.");
        var selected = provider.Models.ToDictionary(x => x.ProviderModelId, StringComparer.Ordinal);
        var catalogModels = provider.CatalogProviderId is null ? [] : await catalog.GetModelsAsync(provider.CatalogProviderId, cancellationToken);
        var liveModels = live ? await GetLiveModelIdsAsync(provider, cancellationToken) : [];
        var result = new Dictionary<string, AvailableProviderModelDto>(StringComparer.Ordinal);
        foreach (var model in catalogModels)
        {
            result[model.Id] = new AvailableProviderModelDto(model.Id, model.Name, selected.ContainsKey(model.Id) ? "selected" : "catalog", selected.ContainsKey(model.Id), true, liveModels.Contains(model.Id), model);
        }
        foreach (var id in liveModels)
        {
            if (result.ContainsKey(id)) continue;
            result[id] = new AvailableProviderModelDto(id, id, "provider_api", selected.ContainsKey(id), false, true, null);
        }
        foreach (var model in provider.Models)
        {
            if (result.ContainsKey(model.ProviderModelId)) continue;
            result[model.ProviderModelId] = new AvailableProviderModelDto(model.ProviderModelId, model.DisplayName, "selected", true, false, liveModels.Contains(model.ProviderModelId), null);
        }
        return result.Values.OrderBy(x => x.Name).ToArray();
    }

    public async Task<ProviderTestResultDto> TestAsync(Guid providerId, CancellationToken cancellationToken)
    {
        var provider = await db.Providers.SingleOrDefaultAsync(x => x.Id == providerId, cancellationToken) ?? throw NotFound("Provider was not found.");
        var stopwatch = Stopwatch.StartNew();
        try
        {
            var ids = await GetLiveModelIdsAsync(provider, cancellationToken);
            stopwatch.Stop();
            if (provider.Status != "disabled") provider.Status = "active";
            provider.UpdatedAt = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync(cancellationToken);
            return new ProviderTestResultDto(true, "Connection succeeded.", 200, stopwatch.ElapsedMilliseconds, ids.Count);
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or JsonException)
        {
            stopwatch.Stop();
            if (provider.Status != "disabled") provider.Status = "unhealthy";
            provider.UpdatedAt = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync(cancellationToken);
            return new ProviderTestResultDto(false, ex.Message, null, stopwatch.ElapsedMilliseconds, 0);
        }
    }

    private void AddCatalogModel(Provider provider, CatalogModelEntry entry, ImportProviderModelRequest selected, Guid? snapshotId)
    {
        if (provider.Models.Any(x => x.ProviderModelId == entry.Id)) throw new ServiceException(409, "model_exists", $"Model '{entry.Id}' is already selected.");
        var publicName = string.IsNullOrWhiteSpace(selected.PublicName) ? $"{provider.CatalogProviderId}/{entry.Id}" : selected.PublicName.Trim();
        if (provider.Models.Any(x => x.PublicName == publicName)) throw new ServiceException(409, "public_model_exists", $"Public model name '{publicName}' is duplicated.");
        var model = new ProviderModel
        {
            Provider = provider,
            ProviderId = provider.Id,
            ProviderModelId = entry.Id,
            PublicName = publicName,
            DisplayName = entry.Dto.Name,
            Source = "models_dev",
            CatalogSnapshotId = snapshotId,
            CanonicalModelId = entry.Dto.CanonicalModelId,
            MetadataJson = entry.Payload.GetRawText(),
            ReferenceCostJson = entry.Payload.TryGetProperty("cost", out var costElement) ? costElement.GetRawText() : null,
            SupportsChat = true,
            SupportsResponses = false,
            SupportsEmbeddings = false,
            SupportsStreamUsage = true,
            CapabilitiesJson = JsonSerializer.Serialize(new { toolCall = entry.Dto.ToolCall, reasoning = entry.Dto.Reasoning, inputModalities = entry.Dto.InputModalities, outputModalities = entry.Dto.OutputModalities }, new JsonSerializerOptions(JsonSerializerDefaults.Web)),
            ContextWindow = entry.Dto.ContextWindow,
            MaxInputTokens = entry.Dto.MaxInputTokens,
            MaxOutputTokens = entry.Dto.MaxOutputTokens
        };
        var costInfo = entry.Dto.Cost;
        var input = selected.InputPerMillion ?? (selected.InitializeSalePriceFromCatalog ? costInfo?.Input : null);
        var output = selected.OutputPerMillion ?? (selected.InitializeSalePriceFromCatalog ? costInfo?.Output : null);
        if (input is null || output is null) throw BadRequest($"Model '{entry.Id}' needs an explicit sale price or a catalog price.");
        var price = AddPrice(model, input.Value, selected.CachedInputPerMillion ?? (selected.InitializeSalePriceFromCatalog ? costInfo?.CacheRead : null), output.Value, "USD", DateTimeOffset.UtcNow);
        db.ProviderModels.Add(model);
        db.ProviderModelPrices.Add(price);
        provider.Models.Add(model);
    }

    private static ProviderModelPrice AddPrice(ProviderModel model, decimal input, decimal? cached, decimal output, string currency, DateTimeOffset from)
    {
        if (input < 0 || output < 0 || cached < 0) throw BadRequest("Prices cannot be negative.");
        var price = new ProviderModelPrice { ProviderModel = model, Currency = currency.ToUpperInvariant(), InputPerMillion = input, CachedInputPerMillion = cached, OutputPerMillion = output, EffectiveFrom = from };
        model.Prices.Add(price);
        return price;
    }

    private void ApplyCredential(Provider provider, string credential)
    {
        var encrypted = protector.Encrypt(credential);
        provider.EncryptedCredential = encrypted.Payload;
        provider.CredentialNonce = encrypted.Nonce;
        provider.CredentialKeyVersion = encrypted.KeyVersion;
    }

    private async Task<HashSet<string>> GetLiveModelIdsAsync(Provider provider, CancellationToken cancellationToken)
    {
        var client = httpClientFactory.CreateClient("provider-tests");
        using var request = new HttpRequestMessage(HttpMethod.Get, BuildEndpoint(provider.BaseUrl, "/v1/models"));
        AddProviderHeaders(request, provider);
        using var response = await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, cancellationToken);
        response.EnsureSuccessStatusCode();
        await using var stream = await response.Content.ReadAsStreamAsync(cancellationToken);
        using var document = await JsonDocument.ParseAsync(stream, cancellationToken: cancellationToken);
        var result = new HashSet<string>(StringComparer.Ordinal);
        if (document.RootElement.TryGetProperty("data", out var data) && data.ValueKind == JsonValueKind.Array)
        {
            foreach (var item in data.EnumerateArray())
            {
                if (item.TryGetProperty("id", out var id) && id.ValueKind == JsonValueKind.String) result.Add(id.GetString()!);
            }
        }
        return result;
    }

    private void AddProviderHeaders(HttpRequestMessage request, Provider provider)
    {
        var credential = protector.Decrypt(new EncryptedSecret(provider.EncryptedCredential, provider.CredentialNonce, provider.CredentialKeyVersion));
        if (provider.AuthHeaderName.Equals("Authorization", StringComparison.OrdinalIgnoreCase))
            request.Headers.Authorization = new AuthenticationHeaderValue(provider.AuthScheme ?? "Bearer", credential);
        else
            request.Headers.TryAddWithoutValidation(provider.AuthHeaderName, string.IsNullOrWhiteSpace(provider.AuthScheme) ? credential : $"{provider.AuthScheme} {credential}");
        if (!string.IsNullOrWhiteSpace(provider.Organization)) request.Headers.TryAddWithoutValidation("OpenAI-Organization", provider.Organization);
        if (!string.IsNullOrWhiteSpace(provider.Project)) request.Headers.TryAddWithoutValidation("OpenAI-Project", provider.Project);
    }

    private static ProviderModelDto ToModelDto(ProviderModel model)
    {
        var now = DateTimeOffset.UtcNow;
        var current = model.Prices.Where(x => x.EffectiveFrom <= now && (x.EffectiveTo is null || x.EffectiveTo > now)).OrderByDescending(x => x.EffectiveFrom).FirstOrDefault();
        return new ProviderModelDto(model.Id, model.ProviderId, model.ProviderModelId, model.PublicName, model.DisplayName, model.Source, model.CanonicalModelId,
            model.SupportsChat, model.SupportsResponses, model.SupportsEmbeddings, model.SupportsStreamUsage, model.ContextWindow, model.MaxInputTokens, model.MaxOutputTokens, model.Status,
            ParseCost(model.ReferenceCostJson), current is null ? null : ToPriceDto(current), ParseCapabilities(model.CapabilitiesJson));
    }

    private static ProviderPriceDto ToPriceDto(ProviderModelPrice price) => new(price.Id, price.Currency, price.InputPerMillion, price.CachedInputPerMillion, price.OutputPerMillion, price.EffectiveFrom, price.EffectiveTo);

    private static CatalogCostDto? ParseCost(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return null;
        using var document = JsonDocument.Parse(json);
        var root = document.RootElement;
        return new CatalogCostDto(GetDecimal(root, "input"), GetDecimal(root, "output"), GetDecimal(root, "reasoning"), GetDecimal(root, "cache_read"), GetDecimal(root, "cache_write"));
    }

    private static JsonElement? ParseCapabilities(string json)
    {
        using var document = JsonDocument.Parse(string.IsNullOrWhiteSpace(json) ? "{}" : json);
        return document.RootElement.Clone();
    }

    private static decimal? GetDecimal(JsonElement element, string name) => element.TryGetProperty(name, out var value) && value.TryGetDecimal(out var result) ? result : null;

    public static string BuildEndpoint(string baseUrl, string incomingPath)
    {
        var path = incomingPath.StartsWith("/v1/", StringComparison.OrdinalIgnoreCase) ? incomingPath[3..] : incomingPath;
        return $"{NormalizeBaseUrl(baseUrl)}/{path.TrimStart('/')}";
    }

    private static string NormalizeBaseUrl(string baseUrl) => baseUrl.Trim().TrimEnd('/');
    private static void ValidateBaseUrl(string baseUrl)
    {
        if (!Uri.TryCreate(baseUrl, UriKind.Absolute, out var uri) || (uri.Scheme != Uri.UriSchemeHttps && !(uri.Scheme == Uri.UriSchemeHttp && (uri.IsLoopback || uri.Host.StartsWith("192.168.", StringComparison.Ordinal) || uri.Host.StartsWith("10.", StringComparison.Ordinal)))))
            throw BadRequest("Base URL must be an absolute HTTPS URL, or an explicitly local development HTTP URL.");
    }
    private static ServiceException BadRequest(string message) => new(400, "invalid_request", message);
    private static ServiceException NotFound(string message) => new(404, "not_found", message);
}
