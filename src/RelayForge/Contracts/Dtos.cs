using System.Text.Json;

namespace RelayForge.Contracts;

public sealed record LoginRequest(string Username, string Password);
public sealed record LoginResponse(string Token, AdminUserDto User);
public sealed record AdminUserDto(Guid Id, string Username);
public sealed record ChangePasswordRequest(string CurrentPassword, string NewPassword);

public sealed record CatalogCostDto(
    decimal? Input,
    decimal? Output,
    decimal? Reasoning,
    decimal? CacheRead,
    decimal? CacheWrite);

public sealed record CatalogProviderDto(
    string Id,
    string Name,
    string? Api,
    string Npm,
    string[] Env,
    string? Doc,
    string Compatibility,
    int ModelCount);

public sealed record CatalogModelDto(
    string Id,
    string Name,
    string? CanonicalModelId,
    string[] InputModalities,
    string[] OutputModalities,
    bool ToolCall,
    bool Reasoning,
    int? ContextWindow,
    int? MaxInputTokens,
    int? MaxOutputTokens,
    CatalogCostDto? Cost,
    JsonElement Metadata);

public sealed record CatalogStatusDto(
    bool HasSnapshot,
    Guid? SnapshotId,
    DateTimeOffset? FetchedAt,
    string? ContentHash,
    int ProviderCount,
    int ModelCount,
    string? LastError);

public sealed record CatalogSyncResultDto(bool Changed, string Message, CatalogStatusDto Status);

public sealed record ImportProviderModelRequest(
    string CatalogModelId,
    string? PublicName,
    bool InitializeSalePriceFromCatalog = true,
    decimal? InputPerMillion = null,
    decimal? CachedInputPerMillion = null,
    decimal? OutputPerMillion = null);

public sealed record ImportProviderRequest(
    string CatalogProviderId,
    string? Name,
    string? BaseUrl,
    string Credential,
    string? AuthHeaderName,
    string? AuthScheme,
    List<ImportProviderModelRequest> SelectedModels,
    bool ConfirmCompatibility = false,
    string? Organization = null,
    string? Project = null,
    bool Enabled = true);

public sealed record CustomProviderModelRequest(
    string ProviderModelId,
    string? PublicName,
    string? DisplayName,
    bool SupportsChat = true,
    bool SupportsResponses = false,
    bool SupportsEmbeddings = false,
    bool SupportsStreamUsage = true,
    int? ContextWindow = null,
    int? MaxOutputTokens = null,
    decimal InputPerMillion = 0,
    decimal? CachedInputPerMillion = null,
    decimal OutputPerMillion = 0);

public sealed record CreateCustomProviderRequest(
    string Name,
    string BaseUrl,
    string Credential,
    string? AuthHeaderName,
    string? AuthScheme,
    List<CustomProviderModelRequest> Models,
    int ConnectTimeoutMs = 10_000,
    int ResponseTimeoutMs = 120_000,
    int? MaxConcurrentRequests = null,
    string? Organization = null,
    string? Project = null,
    bool Enabled = true);

public sealed record ProviderDto(
    Guid Id,
    string Source,
    string? CatalogProviderId,
    string Name,
    string BaseUrl,
    string AuthHeaderName,
    string? AuthScheme,
    bool HasCredential,
    string Status,
    int ConnectTimeoutMs,
    int ResponseTimeoutMs,
    int? MaxConcurrentRequests,
    int ModelCount,
    DateTimeOffset CreatedAt);

public sealed record ProviderPriceDto(
    Guid Id,
    string Currency,
    decimal InputPerMillion,
    decimal? CachedInputPerMillion,
    decimal OutputPerMillion,
    DateTimeOffset EffectiveFrom,
    DateTimeOffset? EffectiveTo);

public sealed record ProviderModelDto(
    Guid Id,
    Guid ProviderId,
    string ProviderModelId,
    string PublicName,
    string DisplayName,
    string Source,
    string? CanonicalModelId,
    bool SupportsChat,
    bool SupportsResponses,
    bool SupportsEmbeddings,
    bool SupportsStreamUsage,
    int? ContextWindow,
    int? MaxInputTokens,
    int? MaxOutputTokens,
    string Status,
    CatalogCostDto? ReferenceCost,
    ProviderPriceDto? CurrentPrice,
    JsonElement? Capabilities);

public sealed record UpdateProviderRequest(
    string? Name,
    string? BaseUrl,
    string? AuthHeaderName,
    string? AuthScheme,
    string? Status,
    int? ConnectTimeoutMs,
    int? ResponseTimeoutMs,
    int? MaxConcurrentRequests,
    string? Organization,
    string? Project);

public sealed record UpdateCredentialRequest(string Credential, string? AuthHeaderName, string? AuthScheme);
public sealed record ProviderTestResultDto(bool Success, string Message, int? StatusCode, long ElapsedMs, int ModelCount);

public sealed record AvailableProviderModelDto(
    string ProviderModelId,
    string Name,
    string Source,
    bool Selected,
    bool InCatalog,
    bool InProviderApi,
    CatalogModelDto? CatalogModel);

public sealed record UpdateProviderModelRequest(
    string? PublicName,
    string? DisplayName,
    bool? SupportsChat,
    bool? SupportsResponses,
    bool? SupportsEmbeddings,
    bool? SupportsStreamUsage,
    int? ContextWindow,
    int? MaxInputTokens,
    int? MaxOutputTokens,
    string? Status);

public sealed record CreatePriceRequest(
    decimal InputPerMillion,
    decimal? CachedInputPerMillion,
    decimal OutputPerMillion,
    string Currency = "USD",
    DateTimeOffset? EffectiveFrom = null);

public sealed record BillingAccountDto(
    Guid Id,
    string Name,
    string Currency,
    decimal Balance,
    string Status,
    long Version,
    DateTimeOffset CreatedAt);

public sealed record CreateBillingAccountRequest(string Name, string Currency = "USD", decimal InitialBalance = 0);
public sealed record UpdateBillingAccountRequest(string? Name, string? Status);
public sealed record RechargeRequest(decimal Amount, string? Reference);
public sealed record AdjustmentRequest(decimal Amount, string Reason, string? Reference);

public sealed record ApiKeyDto(
    Guid Id,
    Guid AccountId,
    string Name,
    string KeyPrefix,
    string LastFour,
    string Status,
    DateTimeOffset? ExpiresAt,
    int? RpmLimit,
    int? MaxConcurrentRequests,
    decimal? QuotaLimit,
    decimal QuotaUsed,
    DateTimeOffset? LastUsedAt,
    DateTimeOffset CreatedAt,
    Guid[] ModelIds);

public sealed record CreateApiKeyRequest(
    Guid AccountId,
    string Name,
    List<Guid> ModelIds,
    DateTimeOffset? ExpiresAt,
    int? RpmLimit,
    int? MaxConcurrentRequests,
    decimal? QuotaLimit);

public sealed record ApiKeyCreatedDto(ApiKeyDto ApiKey, string Secret);
public sealed record UpdateApiKeyRequest(
    string? Name,
    List<Guid>? ModelIds,
    DateTimeOffset? ExpiresAt,
    int? RpmLimit,
    int? MaxConcurrentRequests,
    decimal? QuotaLimit,
    string? Status);

public sealed record LedgerEntryDto(
    Guid Id,
    Guid AccountId,
    Guid? RequestId,
    string EntryType,
    decimal Amount,
    decimal BalanceAfter,
    string Currency,
    string? IdempotencyKey,
    string? Reference,
    Guid? CreatedBy,
    DateTimeOffset CreatedAt);

public sealed record UsageRequestDto(
    Guid Id,
    Guid AccountId,
    Guid ApiKeyId,
    Guid ProviderId,
    Guid ProviderModelId,
    string Endpoint,
    string PublicModelName,
    string ProviderModelIdSnapshot,
    bool IsStream,
    string Status,
    int? HttpStatus,
    string? ErrorCode,
    string? ProviderRequestId,
    long? InputTokens,
    long? CachedInputTokens,
    long? OutputTokens,
    long? ReasoningTokens,
    long? TotalTokens,
    decimal CostAmount,
    string Currency,
    string BillingStatus,
    string? UsageSource,
    DateTimeOffset StartedAt,
    DateTimeOffset? FirstTokenAt,
    DateTimeOffset? CompletedAt,
    long? DurationMs);

public sealed record RequestAttemptDto(
    Guid Id,
    int AttemptNo,
    Guid ProviderId,
    Guid ProviderModelId,
    DateTimeOffset StartedAt,
    DateTimeOffset? CompletedAt,
    int? HttpStatus,
    string? ErrorCode,
    string? ProviderRequestId,
    long? DurationMs);

public sealed record UsageRequestDetailDto(UsageRequestDto Request, RequestAttemptDto[] Attempts, ProviderPriceDto Price);
public sealed record DashboardSummaryDto(
    long RequestCount,
    long SuccessCount,
    decimal TotalCost,
    long InputTokens,
    long OutputTokens,
    long UsageMissingCount,
    decimal AverageDurationMs,
    int ProviderCount,
    int ActiveModelCount,
    DateTimeOffset? CatalogFetchedAt);
public sealed record DashboardPointDto(DateTimeOffset Timestamp, long RequestCount, decimal Cost, long InputTokens, long OutputTokens);
public sealed record SystemInfoDto(string Version, string Environment, DateTimeOffset ServerTime, bool DatabaseReady);

public sealed record PagedResult<T>(IReadOnlyList<T> Items, string? NextCursor);
