using Microsoft.EntityFrameworkCore;
using RelayForge.Data;

namespace RelayForge.Gateway;

public sealed class UsageRecoveryWorker(IServiceScopeFactory scopeFactory, ILogger<UsageRecoveryWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await using var scope = scopeFactory.CreateAsyncScope();
                var db = scope.ServiceProvider.GetRequiredService<RelayForgeDbContext>();
                var now = DateTimeOffset.UtcNow;
                var cutoff = now.AddMinutes(-15);
                var count = await db.UsageRequests.Where(x => x.BillingStatus == "pending" && x.StartedAt < cutoff)
                    .ExecuteUpdateAsync(x => x
                        .SetProperty(y => y.Status, "gateway_failed")
                        .SetProperty(y => y.BillingStatus, "usage_missing")
                        .SetProperty(y => y.ErrorCode, "stale_request")
                        .SetProperty(y => y.CompletedAt, now)
                        .SetProperty(y => y.UpdatedAt, now), stoppingToken);
                if (count > 0) logger.LogWarning("Marked {Count} stale pending requests as usage_missing", count);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { break; }
            catch (Exception ex) { logger.LogError(ex, "Usage recovery scan failed"); }
            try { await Task.Delay(TimeSpan.FromMinutes(5), stoppingToken); }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { break; }
        }
    }
}
