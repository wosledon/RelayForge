using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using RelayForge.Contracts;
using RelayForge.Data;

namespace RelayForge.Catalog;

public sealed record CatalogProviderEntry(string Id, JsonElement Payload, CatalogProviderDto Dto);
public sealed record CatalogModelEntry(string Id, JsonElement Payload, CatalogModelDto Dto);

public sealed class CatalogService(RelayForgeDbContext db, ModelsDevClient client, Microsoft.Extensions.Options.IOptions<CatalogOptions> options, Microsoft.Extensions.Logging.ILogger<CatalogService> logger)
{
    public async Task<CatalogSyncResultDto> SyncAsync(CancellationToken cancellationToken)
    {
        var current = await CurrentAsync(cancellationToken);
        try
        {
            var result = await client.FetchAsync(current?.ETag, cancellationToken);
            if (result.NotModified)
            {
                if (current is not null)
                {
                    current.FetchedAt = DateTimeOffset.UtcNow;
                    await db.SaveChangesAsync(cancellationToken);
                }
                return new CatalogSyncResultDto(false, "Catalog is not modified.", await StatusAsync(cancellationToken));
            }
            var payload = result.Payload ?? throw new InvalidDataException("Empty models.dev response.");
            using (var document = JsonDocument.Parse(payload, new JsonDocumentOptions { MaxDepth = 64 }))
            {
                if (document.RootElement.ValueKind != JsonValueKind.Object) throw new InvalidDataException("Catalog root must be an object.");
                foreach (var provider in document.RootElement.EnumerateObject())
                {
                    if (provider.Value.ValueKind != JsonValueKind.Object || !provider.Value.TryGetProperty("models", out var models) || models.ValueKind != JsonValueKind.Object)
                        throw new InvalidDataException($"Provider '{provider.Name}' has an invalid shape.");
                }
            }
            var hash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(payload))).ToLowerInvariant();
            if (current?.ContentHash == hash)
            {
                current.FetchedAt = DateTimeOffset.UtcNow;
                current.ETag = result.ETag;
                await db.SaveChangesAsync(cancellationToken);
                return new CatalogSyncResultDto(false, "Catalog content is unchanged.", await StatusAsync(cancellationToken));
            }
            await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
            await db.CatalogSnapshots.Where(x => x.IsCurrent).ExecuteUpdateAsync(x => x.SetProperty(y => y.IsCurrent, false), cancellationToken);
            var snapshot = new CatalogSnapshot
            {
                SourceUrl = options.Value.SourceUrl,
                ETag = result.ETag,
                ContentHash = hash,
                PayloadJson = payload,
                FetchedAt = DateTimeOffset.UtcNow,
                IsCurrent = true
            };
            db.CatalogSnapshots.Add(snapshot);
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            logger.LogInformation("models.dev catalog updated: {Hash}, {Bytes} bytes", hash, payload.Length);
            return new CatalogSyncResultDto(true, "Catalog updated.", await StatusAsync(cancellationToken));
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogError(ex, "models.dev catalog synchronization failed");
            throw;
        }
    }

    public async Task<CatalogStatusDto> StatusAsync(CancellationToken cancellationToken)
    {
        var current = await CurrentAsync(cancellationToken);
        if (current is null) return new CatalogStatusDto(false, null, null, null, 0, 0, null);
        using var document = JsonDocument.Parse(current.PayloadJson);
        var providers = document.RootElement.EnumerateObject().ToArray();
        var models = providers.Sum(x => x.Value.GetProperty("models").EnumerateObject().Count());
        return new CatalogStatusDto(true, current.Id, current.FetchedAt, current.ContentHash, providers.Length, models, null);
    }

    public async Task<IReadOnlyList<CatalogProviderDto>> GetProvidersAsync(string? compatibility, string? query, CancellationToken cancellationToken)
    {
        var current = await CurrentAsync(cancellationToken);
        if (current is null) return [];
        using var document = JsonDocument.Parse(current.PayloadJson);
        var result = new List<CatalogProviderDto>();
        foreach (var property in document.RootElement.EnumerateObject())
        {
            var dto = ToProviderDto(property.Name, property.Value);
            if (!string.IsNullOrWhiteSpace(compatibility) && !dto.Compatibility.Equals(compatibility, StringComparison.OrdinalIgnoreCase)) continue;
            if (!string.IsNullOrWhiteSpace(query) && !dto.Name.Contains(query, StringComparison.OrdinalIgnoreCase) && !dto.Id.Contains(query, StringComparison.OrdinalIgnoreCase)) continue;
            result.Add(dto);
        }
        return result.OrderBy(x => x.Name).ToArray();
    }

    public async Task<CatalogProviderEntry?> GetProviderAsync(string providerId, CancellationToken cancellationToken)
    {
        var current = await CurrentAsync(cancellationToken);
        if (current is null) return null;
        using var document = JsonDocument.Parse(current.PayloadJson);
        if (!document.RootElement.TryGetProperty(providerId, out var provider)) return null;
        return new CatalogProviderEntry(providerId, provider.Clone(), ToProviderDto(providerId, provider));
    }

    public async Task<CatalogModelEntry?> GetModelAsync(string providerId, string modelId, CancellationToken cancellationToken)
    {
        var provider = await GetProviderAsync(providerId, cancellationToken);
        if (provider is null || !provider.Payload.TryGetProperty("models", out var models) || !models.TryGetProperty(modelId, out var model)) return null;
        return new CatalogModelEntry(modelId, model.Clone(), ToModelDto(modelId, model));
    }

    public async Task<IReadOnlyList<CatalogModelDto>> GetModelsAsync(string providerId, CancellationToken cancellationToken)
    {
        var provider = await GetProviderAsync(providerId, cancellationToken);
        if (provider is null) return [];
        return provider.Payload.GetProperty("models").EnumerateObject().Select(x => ToModelDto(x.Name, x.Value)).OrderBy(x => x.Name).ToArray();
    }

    public async Task<CatalogSnapshot?> CurrentAsync(CancellationToken cancellationToken) =>
        await db.CatalogSnapshots.Where(x => x.IsCurrent).OrderByDescending(x => x.FetchedAt).FirstOrDefaultAsync(cancellationToken);

    public static CatalogProviderDto ToProviderDto(string id, JsonElement provider)
    {
        var npm = GetString(provider, "npm") ?? string.Empty;
        var api = GetString(provider, "api");
        var compatibility = npm switch
        {
            "@ai-sdk/openai" => "openai",
            "@ai-sdk/openai-compatible" or "@openrouter/ai-sdk-provider" or "merge-gateway-ai-sdk-provider" => "openai_compatible",
            _ when !string.IsNullOrWhiteSpace(api) => "manual_required",
            _ => "manual_required"
        };
        var modelCount = provider.TryGetProperty("models", out var models) && models.ValueKind == JsonValueKind.Object ? models.EnumerateObject().Count() : 0;
        return new CatalogProviderDto(id, GetString(provider, "name") ?? id, api, npm,
            provider.TryGetProperty("env", out var env) && env.ValueKind == JsonValueKind.Array ? env.EnumerateArray().Select(x => x.GetString() ?? string.Empty).Where(x => x.Length > 0).ToArray() : [],
            GetString(provider, "doc"), compatibility, modelCount);
    }

    public static CatalogModelDto ToModelDto(string id, JsonElement model)
    {
        var input = GetStringArray(model, "modalities", "input");
        var output = GetStringArray(model, "modalities", "output");
        var limit = model.TryGetProperty("limit", out var limitElement) ? limitElement : default;
        return new CatalogModelDto(
            id,
            GetString(model, "name") ?? id,
            GetString(model, "canonical_model_id"),
            input,
            output,
            GetBool(model, "tool_call"),
            GetBool(model, "reasoning"),
            GetInt(limit, "context"),
            GetInt(limit, "input"),
            GetInt(limit, "output"),
            ToCost(model),
            model.Clone());
    }

    public static CatalogCostDto? ToCost(JsonElement model)
    {
        if (!model.TryGetProperty("cost", out var cost) || cost.ValueKind != JsonValueKind.Object) return null;
        return new CatalogCostDto(GetDecimal(cost, "input"), GetDecimal(cost, "output"), GetDecimal(cost, "reasoning"), GetDecimal(cost, "cache_read"), GetDecimal(cost, "cache_write"));
    }

    private static string? GetString(JsonElement element, string name) => element.ValueKind == JsonValueKind.Object && element.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;
    private static bool GetBool(JsonElement element, string name) => element.ValueKind == JsonValueKind.Object && element.TryGetProperty(name, out var value) && (value.ValueKind is JsonValueKind.True or JsonValueKind.False) && value.GetBoolean();
    private static int? GetInt(JsonElement element, string name) => element.ValueKind == JsonValueKind.Object && element.TryGetProperty(name, out var value) && value.TryGetInt32(out var number) ? number : null;
    private static decimal? GetDecimal(JsonElement element, string name) => element.ValueKind == JsonValueKind.Object && element.TryGetProperty(name, out var value) && value.TryGetDecimal(out var number) ? number : null;
    private static string[] GetStringArray(JsonElement element, string objectName, string arrayName) =>
        element.ValueKind == JsonValueKind.Object && element.TryGetProperty(objectName, out var obj) && obj.ValueKind == JsonValueKind.Object && obj.TryGetProperty(arrayName, out var array) && array.ValueKind == JsonValueKind.Array
            ? array.EnumerateArray().Select(x => x.GetString() ?? string.Empty).Where(x => x.Length > 0).ToArray() : [];
}
