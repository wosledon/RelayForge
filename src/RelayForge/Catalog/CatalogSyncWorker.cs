using Microsoft.Extensions.Options;

namespace RelayForge.Catalog;

public sealed class CatalogSyncWorker(IServiceScopeFactory scopeFactory, IOptions<CatalogOptions> options, ILogger<CatalogSyncWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await Task.Delay(TimeSpan.FromSeconds(2), stoppingToken);
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await using var scope = scopeFactory.CreateAsyncScope();
                var service = scope.ServiceProvider.GetRequiredService<CatalogService>();
                await service.SyncAsync(stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { break; }
            catch (Exception ex) { logger.LogWarning(ex, "Scheduled models.dev synchronization failed; keeping the previous snapshot."); }
            try { await Task.Delay(TimeSpan.FromHours(Math.Max(1, options.Value.SyncIntervalHours)), stoppingToken); }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { break; }
        }
    }
}
