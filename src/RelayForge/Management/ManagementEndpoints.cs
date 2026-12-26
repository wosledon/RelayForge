using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using RelayForge.Billing;
using RelayForge.Catalog;
using RelayForge.Contracts;
using RelayForge.Data;
using RelayForge.Providers;
using RelayForge.Security;

namespace RelayForge.Management;

public static class ManagementEndpoints
{
    public static void MapManagementEndpoints(this WebApplication app)
    {
        var auth = app.MapGroup("/api/v1/auth");
        auth.MapPost("/login", async (LoginRequest request, AdminAuthService service, CancellationToken ct) =>
        {
            if (string.IsNullOrWhiteSpace(request.Username) || string.IsNullOrWhiteSpace(request.Password)) return Results.Unauthorized();
            var result = await service.LoginAsync(request.Username, request.Password, ct);
            return result.Success ? Results.Ok(new LoginResponse(result.Token!, new AdminUserDto(result.User!.Id, result.User.Username))) : Results.Unauthorized();
        });
        auth.MapGet("/me", (ClaimsPrincipal user) => Results.Ok(new AdminUserDto(AdminId(user), user.Identity?.Name ?? user.FindFirstValue(ClaimTypes.Name) ?? "admin"))).RequireAuthorization();
        auth.MapPost("/change-password", async (ChangePasswordRequest request, ClaimsPrincipal user, AdminAuthService service, CancellationToken ct) =>
            await service.ChangePasswordAsync(AdminId(user), request.CurrentPassword, request.NewPassword, ct) ? Results.NoContent() : Results.BadRequest(new { message = "Current password is incorrect." })).RequireAuthorization();

        var catalog = app.MapGroup("/api/v1/catalog").RequireAuthorization();
        catalog.MapGet("/status", (CatalogService service, CancellationToken ct) => service.StatusAsync(ct));
        catalog.MapGet("/providers", (string? compatibility, string? query, CatalogService service, CancellationToken ct) => service.GetProvidersAsync(compatibility, query, ct));
        catalog.MapGet("/providers/{catalogProviderId}", async (string catalogProviderId, CatalogService service, CancellationToken ct) =>
            await service.GetProviderAsync(catalogProviderId, ct) is { } entry ? Results.Ok(entry.Dto) : Results.NotFound());
        catalog.MapGet("/providers/{catalogProviderId}/models", (string catalogProviderId, CatalogService service, CancellationToken ct) => service.GetModelsAsync(catalogProviderId, ct));
        catalog.MapPost("/refresh", async (CatalogService service, CancellationToken ct) => Results.Ok(await service.SyncAsync(ct)));

        var providers = app.MapGroup("/api/v1/providers").RequireAuthorization();
        providers.MapGet("", (ProviderService service, CancellationToken ct) => service.ListAsync(ct));
        providers.MapPost("/import", async (ImportProviderRequest request, ProviderService service, CancellationToken ct) => Results.Created($"/api/v1/providers", await service.ImportAsync(request, ct)));
        providers.MapPost("", async (CreateCustomProviderRequest request, ProviderService service, CancellationToken ct) => Results.Created($"/api/v1/providers", await service.CreateCustomAsync(request, ct)));
        providers.MapGet("/{id:guid}", async (Guid id, ProviderService service, CancellationToken ct) => await service.GetAsync(id, ct) is { } provider ? Results.Ok(provider) : Results.NotFound());
        providers.MapPatch("/{id:guid}", async (Guid id, UpdateProviderRequest request, ProviderService service, CancellationToken ct) => await service.UpdateAsync(id, request, ct) is { } provider ? Results.Ok(provider) : Results.NotFound());
        providers.MapPut("/{id:guid}/credential", async (Guid id, UpdateCredentialRequest request, ProviderService service, CancellationToken ct) => await service.UpdateCredentialAsync(id, request, ct) ? Results.NoContent() : Results.NotFound());
        providers.MapPost("/{id:guid}/test", async (Guid id, ProviderService service, CancellationToken ct) => Results.Ok(await service.TestAsync(id, ct)));
        providers.MapGet("/{id:guid}/available-models", (Guid id, bool? live, ProviderService service, CancellationToken ct) => service.GetAvailableModelsAsync(id, live ?? false, ct));
        providers.MapGet("/{id:guid}/models", (Guid id, ProviderService service, CancellationToken ct) => service.GetModelsAsync(id, ct));
        providers.MapPost("/{id:guid}/models", async (Guid id, ImportProviderModelRequest request, ProviderService service, CancellationToken ct) => Results.Ok(await service.AddCatalogModelsAsync(id, request, ct)));
        providers.MapPost("/{id:guid}/models/custom", async (Guid id, CustomProviderModelRequest request, ProviderService service, CancellationToken ct) => Results.Ok(await service.AddCustomModelAsync(id, request, ct)));
        providers.MapPatch("/{id:guid}/models/{modelId:guid}", async (Guid id, Guid modelId, UpdateProviderModelRequest request, ProviderService service, CancellationToken ct) => await service.UpdateModelAsync(id, modelId, request, ct) is { } model ? Results.Ok(model) : Results.NotFound());
        providers.MapGet("/{id:guid}/models/{modelId:guid}/prices", async (Guid id, Guid modelId, RelayForgeDbContext db, CancellationToken ct) =>
            await db.ProviderModelPrices.AsNoTracking().Where(x => x.ProviderModelId == modelId && x.ProviderModel.ProviderId == id).OrderByDescending(x => x.EffectiveFrom).Select(x => new ProviderPriceDto(x.Id, x.Currency, x.InputPerMillion, x.CachedInputPerMillion, x.OutputPerMillion, x.EffectiveFrom, x.EffectiveTo)).ToListAsync(ct));
        providers.MapPost("/{id:guid}/models/{modelId:guid}/prices", async (Guid id, Guid modelId, CreatePriceRequest request, ProviderService service, CancellationToken ct) => Results.Ok(await service.CreatePriceAsync(id, modelId, request, ct)));
        providers.MapPost("/{id:guid}/models/{modelId:guid}/prices/{priceId:guid}/close", async (Guid id, Guid modelId, Guid priceId, ProviderService service, CancellationToken ct) => await service.ClosePriceAsync(id, modelId, priceId, ct) ? Results.NoContent() : Results.NotFound());

        var accounts = app.MapGroup("/api/v1/billing-accounts").RequireAuthorization();
        accounts.MapGet("", (BillingService service, CancellationToken ct) => service.GetAccountsAsync(ct));
        accounts.MapPost("", async (CreateBillingAccountRequest request, BillingService service, CancellationToken ct) => Results.Created("/api/v1/billing-accounts", await service.CreateAccountAsync(request, ct)));
        accounts.MapGet("/{id:guid}", async (Guid id, BillingService service, CancellationToken ct) => await service.GetAccountAsync(id, ct) is { } account ? Results.Ok(account) : Results.NotFound());
        accounts.MapPatch("/{id:guid}", async (Guid id, UpdateBillingAccountRequest request, BillingService service, CancellationToken ct) => await service.UpdateAccountAsync(id, request, ct) is { } account ? Results.Ok(account) : Results.NotFound());
        accounts.MapPost("/{id:guid}/recharge", async (Guid id, RechargeRequest request, HttpContext context, ClaimsPrincipal user, BillingService service, CancellationToken ct) => Results.Ok(await service.RechargeAsync(id, request, IdempotencyKey(context), AdminId(user), ct)));
        accounts.MapPost("/{id:guid}/adjustments", async (Guid id, AdjustmentRequest request, HttpContext context, ClaimsPrincipal user, BillingService service, CancellationToken ct) => Results.Ok(await service.AdjustAsync(id, request, IdempotencyKey(context), AdminId(user), ct)));
        accounts.MapGet("/{id:guid}/ledger", (Guid id, int? limit, BillingService service, CancellationToken ct) => service.GetLedgerAsync(id, limit ?? 100, ct));

        var keys = app.MapGroup("/api/v1/api-keys").RequireAuthorization();
        keys.MapGet("", async (RelayForgeDbContext db, CancellationToken ct) => Results.Ok(await GetKeysAsync(db, ct)));
        keys.MapPost("", async (CreateApiKeyRequest request, ApiKeyService service, RelayForgeDbContext db, CancellationToken ct) =>
        {
            if (!await db.BillingAccounts.AnyAsync(x => x.Id == request.AccountId, ct)) throw new ServiceException(404, "not_found", "Billing account was not found.");
            var modelIds = request.ModelIds?.Distinct().ToArray() ?? [];
            if (modelIds.Length == 0 || await db.ProviderModels.CountAsync(x => modelIds.Contains(x.Id), ct) != modelIds.Length) throw new ServiceException(400, "invalid_models", "Select valid provider models.");
            var created = service.Create(request.AccountId, request.Name, request.ExpiresAt, request.RpmLimit, request.MaxConcurrentRequests, request.QuotaLimit);
            created.Entity.ApiKeyModels = modelIds.Select(x => new ApiKeyModel { ApiKeyId = created.Entity.Id, ProviderModelId = x }).ToList();
            db.ApiKeys.Add(created.Entity);
            await db.SaveChangesAsync(ct);
            return Results.Created($"/api/v1/api-keys/{created.Entity.Id}", new ApiKeyCreatedDto((await GetKeyDtoAsync(db, created.Entity.Id, ct))!, created.Secret));
        });
        keys.MapGet("/{id:guid}", async (Guid id, RelayForgeDbContext db, CancellationToken ct) => await GetKeyDtoAsync(db, id, ct) is { } key ? Results.Ok(key) : Results.NotFound());
        keys.MapPatch("/{id:guid}", async (Guid id, UpdateApiKeyRequest request, RelayForgeDbContext db, CancellationToken ct) =>
        {
            var key = await db.ApiKeys.Include(x => x.ApiKeyModels).SingleOrDefaultAsync(x => x.Id == id, ct);
            if (key is null) return Results.NotFound();
            if (request.Name is not null) key.Name = request.Name.Trim();
            if (request.ExpiresAt is not null) key.ExpiresAt = request.ExpiresAt;
            if (request.RpmLimit is not null) key.RpmLimit = request.RpmLimit;
            if (request.MaxConcurrentRequests is not null) key.MaxConcurrentRequests = request.MaxConcurrentRequests;
            if (request.QuotaLimit is not null) key.QuotaLimit = request.QuotaLimit;
            if (request.Status is not null) key.Status = request.Status;
            if (request.ModelIds is not null)
            {
                var ids = request.ModelIds.Distinct().ToArray();
                if (ids.Length == 0 || await db.ProviderModels.CountAsync(x => ids.Contains(x.Id), ct) != ids.Length) throw new ServiceException(400, "invalid_models", "Select valid provider models.");
                key.ApiKeyModels.Clear();
                foreach (var modelId in ids) key.ApiKeyModels.Add(new ApiKeyModel { ApiKeyId = key.Id, ProviderModelId = modelId });
            }
            key.UpdatedAt = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync(ct);
            return Results.Ok(await GetKeyDtoAsync(db, id, ct));
        });
        keys.MapPost("/{id:guid}/revoke", async (Guid id, RelayForgeDbContext db, CancellationToken ct) =>
        {
            var key = await db.ApiKeys.SingleOrDefaultAsync(x => x.Id == id, ct);
            if (key is null) return Results.NotFound();
            key.Status = "revoked";
            key.RevokedAt = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync(ct);
            return Results.NoContent();
        });

        var usage = app.MapGroup("/api/v1/usage-requests").RequireAuthorization();
        usage.MapGet("", async (Guid? accountId, Guid? apiKeyId, Guid? providerId, Guid? modelId, string? status, string? billingStatus, DateTimeOffset? from, DateTimeOffset? to, int? limit, string? cursor, RelayForgeDbContext db, CancellationToken ct) =>
        {
            var query = db.UsageRequests.AsNoTracking().AsQueryable();
            if (accountId is not null) query = query.Where(x => x.AccountId == accountId);
            if (apiKeyId is not null) query = query.Where(x => x.ApiKeyId == apiKeyId);
            if (providerId is not null) query = query.Where(x => x.ProviderId == providerId);
            if (modelId is not null) query = query.Where(x => x.ProviderModelId == modelId);
            if (!string.IsNullOrWhiteSpace(status)) query = query.Where(x => x.Status == status);
            if (!string.IsNullOrWhiteSpace(billingStatus)) query = query.Where(x => x.BillingStatus == billingStatus);
            if (from is not null) query = query.Where(x => x.StartedAt >= from);
            if (to is not null) query = query.Where(x => x.StartedAt < to);
            if (long.TryParse(cursor, out var cursorMilliseconds)) query = query.Where(x => x.StartedAt < DateTimeOffset.FromUnixTimeMilliseconds(cursorMilliseconds));
            var take = Math.Clamp(limit ?? 50, 1, 100);
            var items = await query.OrderByDescending(x => x.StartedAt).ThenByDescending(x => x.Id).Take(take + 1).Select(x => ToUsageDto(x)).ToListAsync(ct);
            string? nextCursor = null;
            if (items.Count > take)
            {
                nextCursor = items[take - 1].StartedAt.ToUnixTimeMilliseconds().ToString();
                items = items.Take(take).ToList();
            }
            return Results.Ok(new PagedResult<UsageRequestDto>(items, nextCursor));
        });
        usage.MapGet("/{id:guid}", async (Guid id, RelayForgeDbContext db, CancellationToken ct) =>
        {
            var request = await db.UsageRequests.AsNoTracking().SingleOrDefaultAsync(x => x.Id == id, ct);
            if (request is null) return Results.NotFound();
            var attempts = await db.RequestAttempts.AsNoTracking().Where(x => x.RequestId == id).OrderBy(x => x.AttemptNo).Select(x => new RequestAttemptDto(x.Id, x.AttemptNo, x.ProviderId, x.ProviderModelId, x.StartedAt, x.CompletedAt, x.HttpStatus, x.ErrorCode, x.ProviderRequestId, x.DurationMs)).ToListAsync(ct);
            return Results.Ok(new UsageRequestDetailDto(ToUsageDto(request), attempts.ToArray(), new ProviderPriceDto(request.PriceId, request.Currency, request.InputPerMillion, request.CachedInputPerMillion, request.OutputPerMillion, request.StartedAt, null)));
        });

        var ledger = app.MapGroup("/api/v1/ledger").RequireAuthorization();
        ledger.MapGet("", (Guid? accountId, int? limit, BillingService service, CancellationToken ct) => service.GetLedgerAsync(accountId, limit ?? 100, ct));
        var dashboard = app.MapGroup("/api/v1/dashboard").RequireAuthorization();
        dashboard.MapGet("/summary", async (DateTimeOffset? from, DateTimeOffset? to, BillingService service, CancellationToken ct) => Results.Ok(await service.GetDashboardAsync(from ?? DateTimeOffset.UtcNow.AddDays(-1), to ?? DateTimeOffset.UtcNow, ct)));
        dashboard.MapGet("/timeseries", async (DateTimeOffset? from, DateTimeOffset? to, BillingService service, CancellationToken ct) => Results.Ok(await service.GetTimeseriesAsync(from ?? DateTimeOffset.UtcNow.AddDays(-1), to ?? DateTimeOffset.UtcNow, ct)));
        app.MapGet("/api/v1/system/info", (IHostEnvironment environment) => Results.Ok(new SystemInfoDto("0.1.0", environment.EnvironmentName, DateTimeOffset.UtcNow, true))).RequireAuthorization();
    }

    private static Guid AdminId(ClaimsPrincipal user) => Guid.Parse(user.FindFirstValue(ClaimTypes.NameIdentifier) ?? throw new ServiceException(401, "unauthorized", "Administrator identity is missing."));
    private static string? IdempotencyKey(HttpContext context) => context.Request.Headers["Idempotency-Key"].FirstOrDefault();
    private static async Task<ApiKeyDto?> GetKeyDtoAsync(RelayForgeDbContext db, Guid id, CancellationToken ct)
    {
        var key = await db.ApiKeys.AsNoTracking().Include(x => x.ApiKeyModels).SingleOrDefaultAsync(x => x.Id == id, ct);
        return key is null ? null : ToKeyDto(key);
    }
    private static async Task<IReadOnlyList<ApiKeyDto>> GetKeysAsync(RelayForgeDbContext db, CancellationToken ct) =>
        (await db.ApiKeys.AsNoTracking().Include(x => x.ApiKeyModels).OrderByDescending(x => x.CreatedAt).ToListAsync(ct)).Select(ToKeyDto).ToArray();
    private static ApiKeyDto ToKeyDto(ApiKey key) => new(key.Id, key.AccountId, key.Name, key.KeyPrefix, key.LastFour, key.Status, key.ExpiresAt, key.RpmLimit, key.MaxConcurrentRequests, key.QuotaLimit, key.QuotaUsed, key.LastUsedAt, key.CreatedAt, key.ApiKeyModels.Select(x => x.ProviderModelId).ToArray());
    private static UsageRequestDto ToUsageDto(UsageRequest x) => new(x.Id, x.AccountId, x.ApiKeyId, x.ProviderId, x.ProviderModelId, x.Endpoint, x.PublicModelName, x.ProviderModelIdSnapshot, x.IsStream, x.Status, x.HttpStatus, x.ErrorCode, x.ProviderRequestId, x.InputTokens, x.CachedInputTokens, x.OutputTokens, x.ReasoningTokens, x.TotalTokens, x.CostAmount, x.Currency, x.BillingStatus, x.UsageSource, x.StartedAt, x.FirstTokenAt, x.CompletedAt, x.DurationMs);
}
