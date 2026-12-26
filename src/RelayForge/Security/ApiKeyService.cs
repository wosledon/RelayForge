using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using RelayForge.Data;

namespace RelayForge.Security;

public sealed record ApiKeyValidationResult(bool Succeeded, string? ErrorCode, ApiKey? Key)
{
    public static ApiKeyValidationResult Fail(string code) => new(false, code, null);
}

public sealed class ApiKeyService(RelayForgeDbContext db, SecretProtector protector)
{
    public (ApiKey Entity, string Secret) Create(Guid accountId, string name, DateTimeOffset? expiresAt, int? rpmLimit, int? maxConcurrent, decimal? quotaLimit)
    {
        var id = Guid.NewGuid();
        var secret = Base64Url(RandomNumberGenerator.GetBytes(32));
        var prefix = $"rf_{id:N}";
        var fullSecret = $"{prefix}.{secret}";
        var entity = new ApiKey
        {
            Id = id,
            AccountId = accountId,
            Name = name,
            KeyPrefix = prefix,
            SecretHash = protector.HashApiKeySecret(secret),
            LastFour = secret[^4..],
            ExpiresAt = expiresAt,
            RpmLimit = rpmLimit,
            MaxConcurrentRequests = maxConcurrent,
            QuotaLimit = quotaLimit
        };
        return (entity, fullSecret);
    }

    public async Task<ApiKeyValidationResult> ValidateAsync(string? authorization, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(authorization) || !authorization.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase))
            return ApiKeyValidationResult.Fail("invalid_api_key");
        var token = authorization[7..].Trim();
        var parts = token.Split('.', 2);
        if (parts.Length != 2 || !parts[0].StartsWith("rf_", StringComparison.Ordinal) || !Guid.TryParseExact(parts[0][3..], "N", out var id))
            return ApiKeyValidationResult.Fail("invalid_api_key");
        var key = await db.ApiKeys.Include(x => x.Account).Include(x => x.ApiKeyModels)
            .SingleOrDefaultAsync(x => x.Id == id, cancellationToken);
        if (key is null || !protector.VerifyApiKeySecret(parts[1], key.SecretHash)) return ApiKeyValidationResult.Fail("invalid_api_key");
        if (key.Status is "revoked" or "disabled" || key.RevokedAt is not null || key.ExpiresAt <= DateTimeOffset.UtcNow)
            return ApiKeyValidationResult.Fail("invalid_api_key");
        if (key.Account.Status != "active") return ApiKeyValidationResult.Fail("permission_denied");
        return new ApiKeyValidationResult(true, null, key);
    }

    private static string Base64Url(byte[] bytes) => Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');
}
