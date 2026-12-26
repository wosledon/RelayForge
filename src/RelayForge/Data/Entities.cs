namespace RelayForge.Data;

public abstract class Entity
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class AdminUser : Entity
{
    public string Username { get; set; } = string.Empty;
    public string PasswordHash { get; set; } = string.Empty;
    public bool Enabled { get; set; } = true;
    public DateTimeOffset? LastLoginAt { get; set; }
}

public sealed class CatalogSnapshot : Entity
{
    public string SourceUrl { get; set; } = "https://models.dev/api.json";
    public string? ETag { get; set; }
    public string ContentHash { get; set; } = string.Empty;
    public string PayloadJson { get; set; } = "{}";
    public DateTimeOffset FetchedAt { get; set; } = DateTimeOffset.UtcNow;
    public bool IsCurrent { get; set; }
}

public sealed class Provider : Entity
{
    public string Source { get; set; } = "custom";
    public string? CatalogProviderId { get; set; }
    public Guid? CatalogSnapshotId { get; set; }
    public CatalogSnapshot? CatalogSnapshot { get; set; }
    public string Name { get; set; } = string.Empty;
    public string BaseUrl { get; set; } = string.Empty;
    public string AuthHeaderName { get; set; } = "Authorization";
    public string? AuthScheme { get; set; } = "Bearer";
    public byte[] EncryptedCredential { get; set; } = [];
    public byte[] CredentialNonce { get; set; } = [];
    public int CredentialKeyVersion { get; set; } = 1;
    public byte[]? EncryptedExtraHeaders { get; set; }
    public string? Organization { get; set; }
    public string? Project { get; set; }
    public string Status { get; set; } = "active";
    public int ConnectTimeoutMs { get; set; } = 10_000;
    public int ResponseTimeoutMs { get; set; } = 120_000;
    public int? MaxConcurrentRequests { get; set; }
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
    public ICollection<ProviderModel> Models { get; set; } = new List<ProviderModel>();
}

public sealed class ProviderModel : Entity
{
    public Guid ProviderId { get; set; }
    public Provider Provider { get; set; } = null!;
    public string ProviderModelId { get; set; } = string.Empty;
    public string PublicName { get; set; } = string.Empty;
    public string DisplayName { get; set; } = string.Empty;
    public string Source { get; set; } = "custom";
    public Guid? CatalogSnapshotId { get; set; }
    public CatalogSnapshot? CatalogSnapshot { get; set; }
    public string? CanonicalModelId { get; set; }
    public string? MetadataJson { get; set; }
    public string? ReferenceCostJson { get; set; }
    public bool SupportsChat { get; set; } = true;
    public bool SupportsResponses { get; set; }
    public bool SupportsEmbeddings { get; set; }
    public bool SupportsStreamUsage { get; set; } = true;
    public string CapabilitiesJson { get; set; } = "{}";
    public int? ContextWindow { get; set; }
    public int? MaxInputTokens { get; set; }
    public int? MaxOutputTokens { get; set; }
    public string Status { get; set; } = "active";
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
    public ICollection<ProviderModelPrice> Prices { get; set; } = new List<ProviderModelPrice>();
    public ICollection<ApiKeyModel> ApiKeyModels { get; set; } = new List<ApiKeyModel>();
}

public sealed class ProviderModelPrice : Entity
{
    public Guid ProviderModelId { get; set; }
    public ProviderModel ProviderModel { get; set; } = null!;
    public string Currency { get; set; } = "USD";
    public decimal InputPerMillion { get; set; }
    public decimal? CachedInputPerMillion { get; set; }
    public decimal OutputPerMillion { get; set; }
    public DateTimeOffset EffectiveFrom { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset? EffectiveTo { get; set; }
}

public sealed class BillingAccount : Entity
{
    public string Name { get; set; } = string.Empty;
    public string Currency { get; set; } = "USD";
    public decimal Balance { get; set; }
    public string Status { get; set; } = "active";
    public long Version { get; set; }
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
    public ICollection<ApiKey> ApiKeys { get; set; } = new List<ApiKey>();
    public ICollection<LedgerEntry> LedgerEntries { get; set; } = new List<LedgerEntry>();
}

public sealed class ApiKey : Entity
{
    public Guid AccountId { get; set; }
    public BillingAccount Account { get; set; } = null!;
    public string Name { get; set; } = string.Empty;
    public string KeyPrefix { get; set; } = string.Empty;
    public string SecretHash { get; set; } = string.Empty;
    public string LastFour { get; set; } = string.Empty;
    public string Status { get; set; } = "active";
    public DateTimeOffset? ExpiresAt { get; set; }
    public int? RpmLimit { get; set; }
    public int? MaxConcurrentRequests { get; set; }
    public decimal? QuotaLimit { get; set; }
    public decimal QuotaUsed { get; set; }
    public DateTimeOffset? LastUsedAt { get; set; }
    public DateTimeOffset? RevokedAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
    public ICollection<ApiKeyModel> ApiKeyModels { get; set; } = new List<ApiKeyModel>();
}

public sealed class ApiKeyModel
{
    public Guid ApiKeyId { get; set; }
    public ApiKey ApiKey { get; set; } = null!;
    public Guid ProviderModelId { get; set; }
    public ProviderModel ProviderModel { get; set; } = null!;
}

public sealed class UsageRequest : Entity
{
    public Guid AccountId { get; set; }
    public BillingAccount Account { get; set; } = null!;
    public Guid ApiKeyId { get; set; }
    public ApiKey ApiKey { get; set; } = null!;
    public Guid ProviderId { get; set; }
    public Provider Provider { get; set; } = null!;
    public Guid ProviderModelId { get; set; }
    public ProviderModel ProviderModel { get; set; } = null!;
    public string Endpoint { get; set; } = string.Empty;
    public string PublicModelName { get; set; } = string.Empty;
    public string ProviderModelIdSnapshot { get; set; } = string.Empty;
    public bool IsStream { get; set; }
    public string Status { get; set; } = "started";
    public int? HttpStatus { get; set; }
    public string? ErrorCode { get; set; }
    public string? ProviderRequestId { get; set; }
    public long? InputTokens { get; set; }
    public long? CachedInputTokens { get; set; }
    public long? OutputTokens { get; set; }
    public long? ReasoningTokens { get; set; }
    public long? TotalTokens { get; set; }
    public Guid PriceId { get; set; }
    public string Currency { get; set; } = "USD";
    public decimal InputPerMillion { get; set; }
    public decimal? CachedInputPerMillion { get; set; }
    public decimal OutputPerMillion { get; set; }
    public decimal CostAmount { get; set; }
    public string BillingStatus { get; set; } = "pending";
    public string? UsageSource { get; set; }
    public DateTimeOffset StartedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset? FirstTokenAt { get; set; }
    public DateTimeOffset? CompletedAt { get; set; }
    public long? DurationMs { get; set; }
    public DateTimeOffset? BilledAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
    public ICollection<RequestAttempt> Attempts { get; set; } = new List<RequestAttempt>();
}

public sealed class RequestAttempt : Entity
{
    public Guid RequestId { get; set; }
    public UsageRequest Request { get; set; } = null!;
    public int AttemptNo { get; set; }
    public Guid ProviderId { get; set; }
    public Guid ProviderModelId { get; set; }
    public DateTimeOffset StartedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset? CompletedAt { get; set; }
    public int? HttpStatus { get; set; }
    public string? ErrorCode { get; set; }
    public string? ProviderRequestId { get; set; }
    public long? DurationMs { get; set; }
}

public sealed class LedgerEntry : Entity
{
    public Guid AccountId { get; set; }
    public BillingAccount Account { get; set; } = null!;
    public Guid? RequestId { get; set; }
    public UsageRequest? Request { get; set; }
    public string EntryType { get; set; } = string.Empty;
    public decimal Amount { get; set; }
    public decimal BalanceAfter { get; set; }
    public string Currency { get; set; } = "USD";
    public string? IdempotencyKey { get; set; }
    public string? Reference { get; set; }
    public Guid? CreatedBy { get; set; }
}

public sealed class AuditLog : Entity
{
    public Guid? AdminUserId { get; set; }
    public string Action { get; set; } = string.Empty;
    public string TargetType { get; set; } = string.Empty;
    public string? TargetId { get; set; }
    public string? SourceIp { get; set; }
    public string Result { get; set; } = "succeeded";
    public string? DetailsJson { get; set; }
}
