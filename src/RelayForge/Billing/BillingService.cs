using Microsoft.EntityFrameworkCore;
using RelayForge.Contracts;
using RelayForge.Data;

namespace RelayForge.Billing;

public sealed record UsageInfo(long? InputTokens, long? CachedInputTokens, long? OutputTokens, long? ReasoningTokens, long? TotalTokens, string Source)
{
    public bool HasUsage => InputTokens.HasValue || OutputTokens.HasValue || TotalTokens.HasValue;
}

public sealed class BillingService(RelayForgeDbContext db)
{
    public async Task<BillingAccountDto> CreateAccountAsync(CreateBillingAccountRequest request, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(request.Name)) throw new ServiceException(400, "invalid_request", "Account name is required.");
        if (request.InitialBalance < 0) throw new ServiceException(400, "invalid_request", "Initial balance cannot be negative.");
        var account = new BillingAccount { Name = request.Name.Trim(), Currency = request.Currency.ToUpperInvariant(), Balance = request.InitialBalance };
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        db.BillingAccounts.Add(account);
        if (request.InitialBalance > 0)
            db.LedgerEntries.Add(new LedgerEntry { Account = account, EntryType = "recharge", Amount = request.InitialBalance, BalanceAfter = request.InitialBalance, Currency = account.Currency, Reference = "Initial balance" });
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return ToDto(account);
    }

    public async Task<IReadOnlyList<BillingAccountDto>> GetAccountsAsync(CancellationToken cancellationToken) =>
        await db.BillingAccounts.AsNoTracking().OrderBy(x => x.Name).Select(x => ToDto(x)).ToListAsync(cancellationToken);

    public async Task<BillingAccountDto?> GetAccountAsync(Guid id, CancellationToken cancellationToken) =>
        await db.BillingAccounts.AsNoTracking().Where(x => x.Id == id).Select(x => ToDto(x)).SingleOrDefaultAsync(cancellationToken);

    public async Task<BillingAccountDto?> UpdateAccountAsync(Guid id, UpdateBillingAccountRequest request, CancellationToken cancellationToken)
    {
        var account = await db.BillingAccounts.SingleOrDefaultAsync(x => x.Id == id, cancellationToken);
        if (account is null) return null;
        if (request.Name is not null) account.Name = request.Name.Trim();
        if (request.Status is not null) account.Status = request.Status;
        account.UpdatedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(cancellationToken);
        return ToDto(account);
    }

    public async Task<LedgerEntryDto> RechargeAsync(Guid accountId, RechargeRequest request, string? idempotencyKey, Guid? adminId, CancellationToken cancellationToken)
    {
        if (request.Amount <= 0) throw new ServiceException(400, "invalid_request", "Recharge amount must be greater than zero.");
        return await ChangeBalanceAsync(accountId, request.Amount, "recharge", request.Reference, idempotencyKey, adminId, cancellationToken);
    }

    public async Task<LedgerEntryDto> AdjustAsync(Guid accountId, AdjustmentRequest request, string? idempotencyKey, Guid? adminId, CancellationToken cancellationToken)
    {
        if (request.Amount == 0) throw new ServiceException(400, "invalid_request", "Adjustment amount cannot be zero.");
        if (string.IsNullOrWhiteSpace(request.Reason)) throw new ServiceException(400, "invalid_request", "Adjustment reason is required.");
        return await ChangeBalanceAsync(accountId, request.Amount, "adjustment", request.Reason + (string.IsNullOrWhiteSpace(request.Reference) ? "" : $": {request.Reference}"), idempotencyKey, adminId, cancellationToken);
    }

    private async Task<LedgerEntryDto> ChangeBalanceAsync(Guid accountId, decimal amount, string type, string? reference, string? idempotencyKey, Guid? adminId, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(idempotencyKey)) throw new ServiceException(400, "idempotency_key_required", "Idempotency-Key is required for this operation.");
        if (!await db.BillingAccounts.AnyAsync(x => x.Id == accountId, cancellationToken)) throw new ServiceException(404, "not_found", "Billing account was not found.");
        var existing = await db.LedgerEntries.AsNoTracking().SingleOrDefaultAsync(x => x.IdempotencyKey == idempotencyKey, cancellationToken);
        if (existing is not null)
        {
            if (existing.AccountId != accountId || existing.Amount != amount || existing.EntryType != type)
                throw new ServiceException(409, "idempotency_conflict", "The Idempotency-Key was already used for a different operation.");
            return ToDto(existing);
        }
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            var now = DateTimeOffset.UtcNow;
            var balance = (await db.Database.SqlQuery<decimal>($"UPDATE billing_accounts SET \"Balance\" = \"Balance\" + {amount}, \"Version\" = \"Version\" + 1, \"UpdatedAt\" = {now} WHERE \"Id\" = {accountId} RETURNING \"Balance\"").ToListAsync(cancellationToken)).Single();
            var entry = new LedgerEntry { AccountId = accountId, EntryType = type, Amount = amount, BalanceAfter = balance, Currency = await db.BillingAccounts.Where(x => x.Id == accountId).Select(x => x.Currency).SingleAsync(cancellationToken), IdempotencyKey = idempotencyKey, Reference = reference, CreatedBy = adminId };
            db.LedgerEntries.Add(entry);
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return ToDto(entry);
        }
        catch (DbUpdateException) when (idempotencyKey is not null)
        {
            await transaction.RollbackAsync(cancellationToken);
            var duplicate = await db.LedgerEntries.AsNoTracking().SingleOrDefaultAsync(x => x.IdempotencyKey == idempotencyKey, cancellationToken);
            if (duplicate is not null) return ToDto(duplicate);
            throw;
        }
    }

    public async Task<ProviderModelPrice> GetCurrentPriceAsync(Guid providerModelId, string currency, CancellationToken cancellationToken)
    {
        var now = DateTimeOffset.UtcNow;
        return await db.ProviderModelPrices.AsNoTracking().Where(x => x.ProviderModelId == providerModelId && x.Currency == currency && x.EffectiveFrom <= now && (x.EffectiveTo == null || x.EffectiveTo > now))
            .OrderByDescending(x => x.EffectiveFrom).FirstOrDefaultAsync(cancellationToken)
            ?? throw new ServiceException(400, "price_not_configured", "No active sale price is configured for this model and currency.");
    }

    public async Task<UsageRequest> StartRequestAsync(ApiKey apiKey, Provider provider, ProviderModel model, ProviderModelPrice price, string endpoint, bool isStream, CancellationToken cancellationToken, Guid? requestId = null)
    {
        var request = new UsageRequest
        {
            Id = requestId ?? Guid.NewGuid(),
            AccountId = apiKey.AccountId,
            ApiKeyId = apiKey.Id,
            ProviderId = provider.Id,
            ProviderModelId = model.Id,
            Endpoint = endpoint,
            PublicModelName = model.PublicName,
            ProviderModelIdSnapshot = model.ProviderModelId,
            IsStream = isStream,
            PriceId = price.Id,
            Currency = price.Currency,
            InputPerMillion = price.InputPerMillion,
            CachedInputPerMillion = price.CachedInputPerMillion,
            OutputPerMillion = price.OutputPerMillion,
            StartedAt = DateTimeOffset.UtcNow
        };
        db.UsageRequests.Add(request);
        apiKey.LastUsedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(cancellationToken);
        return request;
    }

    public async Task SettleAsync(Guid requestId, UsageInfo usage, int httpStatus, string? providerRequestId, DateTimeOffset? firstTokenAt, CancellationToken cancellationToken)
    {
        var request = await db.UsageRequests.SingleAsync(x => x.Id == requestId, cancellationToken);
        if (request.BillingStatus != "pending") return;
        if (!usage.HasUsage)
        {
            await MarkAsync(requestId, "succeeded", httpStatus, "usage_missing", providerRequestId, firstTokenAt, null, cancellationToken);
            return;
        }
        var input = usage.InputTokens ?? usage.TotalTokens ?? 0;
        var output = usage.OutputTokens ?? 0;
        var cached = usage.CachedInputTokens ?? 0;
        if (input < 0 || output < 0 || cached < 0 || cached > input) throw new ServiceException(400, "invalid_usage", "The provider returned an invalid token usage payload.");
        var cost = CalculateCost(input, cached, output, request.InputPerMillion, request.CachedInputPerMillion, request.OutputPerMillion);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var now = DateTimeOffset.UtcNow;
        var balance = (await db.Database.SqlQuery<decimal>($"UPDATE billing_accounts SET \"Balance\" = \"Balance\" - {cost}, \"Version\" = \"Version\" + 1, \"UpdatedAt\" = {now} WHERE \"Id\" = {request.AccountId} RETURNING \"Balance\"").ToListAsync(cancellationToken)).Single();
        await db.ApiKeys.Where(x => x.Id == request.ApiKeyId).ExecuteUpdateAsync(x => x.SetProperty(y => y.QuotaUsed, y => y.QuotaUsed + cost).SetProperty(y => y.UpdatedAt, now), cancellationToken);
        request.Status = "succeeded";
        request.HttpStatus = httpStatus;
        request.ProviderRequestId = providerRequestId;
        request.InputTokens = input;
        request.CachedInputTokens = cached;
        request.OutputTokens = output;
        request.ReasoningTokens = usage.ReasoningTokens;
        request.TotalTokens = usage.TotalTokens ?? input + output;
        request.CostAmount = cost;
        request.BillingStatus = "billed";
        request.UsageSource = usage.Source;
        request.FirstTokenAt = firstTokenAt;
        request.CompletedAt = now;
        request.DurationMs = Math.Max(0, (long)(now - request.StartedAt).TotalMilliseconds);
        request.BilledAt = now;
        request.UpdatedAt = now;
        db.LedgerEntries.Add(new LedgerEntry { AccountId = request.AccountId, RequestId = request.Id, EntryType = "charge", Amount = -cost, BalanceAfter = balance, Currency = request.Currency, Reference = request.PublicModelName });
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
    }

    public async Task MarkAsync(Guid requestId, string status, int? httpStatus, string billingStatus, string? providerRequestId, DateTimeOffset? firstTokenAt, string? errorCode, CancellationToken cancellationToken)
    {
        var request = await db.UsageRequests.SingleAsync(x => x.Id == requestId, cancellationToken);
        if (request.BillingStatus is "billed") return;
        var now = DateTimeOffset.UtcNow;
        request.Status = status;
        request.HttpStatus = httpStatus;
        request.BillingStatus = billingStatus;
        request.ProviderRequestId = providerRequestId;
        request.FirstTokenAt = firstTokenAt ?? request.FirstTokenAt;
        request.ErrorCode = errorCode;
        request.CompletedAt = now;
        request.DurationMs = Math.Max(0, (long)(now - request.StartedAt).TotalMilliseconds);
        request.UpdatedAt = now;
        await db.SaveChangesAsync(cancellationToken);
    }

    public async Task AddAttemptAsync(RequestAttempt attempt, CancellationToken cancellationToken)
    {
        db.RequestAttempts.Add(attempt);
        await db.SaveChangesAsync(cancellationToken);
    }

    public static decimal CalculateCost(long input, long cached, long output, decimal inputPrice, decimal? cachedPrice, decimal outputPrice) =>
        Math.Round(((input - cached) * inputPrice + cached * (cachedPrice ?? inputPrice) + output * outputPrice) / 1_000_000m, 8, MidpointRounding.ToEven);

    public async Task<IReadOnlyList<LedgerEntryDto>> GetLedgerAsync(Guid? accountId, int limit, CancellationToken cancellationToken)
    {
        var query = db.LedgerEntries.AsNoTracking().AsQueryable();
        if (accountId is not null) query = query.Where(x => x.AccountId == accountId);
        return await query.OrderByDescending(x => x.CreatedAt).Take(Math.Clamp(limit, 1, 100)).Select(x => ToDto(x)).ToListAsync(cancellationToken);
    }

    public async Task<DashboardSummaryDto> GetDashboardAsync(DateTimeOffset from, DateTimeOffset to, CancellationToken cancellationToken)
    {
        var requests = db.UsageRequests.AsNoTracking().Where(x => x.StartedAt >= from && x.StartedAt < to);
        var count = await requests.LongCountAsync(cancellationToken);
        var success = await requests.LongCountAsync(x => x.Status == "succeeded", cancellationToken);
        var cost = await requests.SumAsync(x => (decimal?)x.CostAmount, cancellationToken) ?? 0;
        var input = await requests.SumAsync(x => (long?)x.InputTokens, cancellationToken) ?? 0;
        var output = await requests.SumAsync(x => (long?)x.OutputTokens, cancellationToken) ?? 0;
        var missing = await requests.LongCountAsync(x => x.BillingStatus == "usage_missing", cancellationToken);
        var avg = await requests.AverageAsync(x => (double?)x.DurationMs, cancellationToken) ?? 0;
        var providerCount = await db.Providers.CountAsync(x => x.Status == "active", cancellationToken);
        var modelCount = await db.ProviderModels.CountAsync(x => x.Status == "active", cancellationToken);
        var catalog = await db.CatalogSnapshots.Where(x => x.IsCurrent).Select(x => (DateTimeOffset?)x.FetchedAt).FirstOrDefaultAsync(cancellationToken);
        return new DashboardSummaryDto(count, success, cost, input, output, missing, (decimal)avg, providerCount, modelCount, catalog);
    }

    public async Task<IReadOnlyList<DashboardPointDto>> GetTimeseriesAsync(DateTimeOffset from, DateTimeOffset to, CancellationToken cancellationToken)
    {
        var rows = await db.UsageRequests.AsNoTracking().Where(x => x.StartedAt >= from && x.StartedAt < to)
            .GroupBy(x => new { x.StartedAt.Year, x.StartedAt.Month, x.StartedAt.Day, x.StartedAt.Hour })
            .Select(g => new { g.Key.Year, g.Key.Month, g.Key.Day, g.Key.Hour, Count = g.LongCount(), Cost = g.Sum(x => x.CostAmount), Input = g.Sum(x => x.InputTokens ?? 0), Output = g.Sum(x => x.OutputTokens ?? 0) })
            .OrderBy(x => x.Year).ThenBy(x => x.Month).ThenBy(x => x.Day).ThenBy(x => x.Hour).ToListAsync(cancellationToken);
        return rows.Select(x => new DashboardPointDto(new DateTimeOffset(x.Year, x.Month, x.Day, x.Hour, 0, 0, TimeSpan.Zero), x.Count, x.Cost, x.Input, x.Output)).ToArray();
    }

    private static BillingAccountDto ToDto(BillingAccount x) => new(x.Id, x.Name, x.Currency, x.Balance, x.Status, x.Version, x.CreatedAt);
    private static LedgerEntryDto ToDto(LedgerEntry x) => new(x.Id, x.AccountId, x.RequestId, x.EntryType, x.Amount, x.BalanceAfter, x.Currency, x.IdempotencyKey, x.Reference, x.CreatedBy, x.CreatedAt);
}
