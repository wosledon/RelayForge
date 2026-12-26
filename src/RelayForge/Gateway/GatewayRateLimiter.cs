using System.Collections.Concurrent;

namespace RelayForge.Gateway;

public sealed class GatewayRateLimiter
{
    private sealed class Window
    {
        public DateTimeOffset StartedAt { get; set; }
        public int Count { get; set; }
    }

    private readonly ConcurrentDictionary<Guid, Window> _windows = new();
    private readonly ConcurrentDictionary<Guid, int> _concurrency = new();
    private readonly ConcurrentDictionary<Guid, int> _providerConcurrency = new();

    public bool TryAcquireRpm(Guid keyId, int? limit, out int retryAfterSeconds)
    {
        retryAfterSeconds = 0;
        if (limit is null or <= 0) return true;
        var now = DateTimeOffset.UtcNow;
        var window = _windows.GetOrAdd(keyId, _ => new Window { StartedAt = now });
        lock (window)
        {
            if (now - window.StartedAt >= TimeSpan.FromMinutes(1))
            {
                window.StartedAt = now;
                window.Count = 0;
            }
            if (window.Count >= limit)
            {
                retryAfterSeconds = Math.Max(1, 60 - (int)(now - window.StartedAt).TotalSeconds);
                return false;
            }
            window.Count++;
            return true;
        }
    }

    public bool TryEnter(Guid keyId, int? limit)
    {
        if (limit is null or <= 0) return true;
        while (true)
        {
            var current = _concurrency.GetOrAdd(keyId, 0);
            if (current >= limit) return false;
            if (_concurrency.TryUpdate(keyId, current + 1, current)) return true;
        }
    }

    public void Exit(Guid keyId, int? limit)
    {
        if (limit is null or <= 0) return;
        _concurrency.AddOrUpdate(keyId, 0, (_, value) => Math.Max(0, value - 1));
    }

    public bool TryEnterProvider(Guid providerId, int? limit)
    {
        if (limit is null or <= 0) return true;
        while (true)
        {
            var current = _providerConcurrency.GetOrAdd(providerId, 0);
            if (current >= limit) return false;
            if (_providerConcurrency.TryUpdate(providerId, current + 1, current)) return true;
        }
    }

    public void ExitProvider(Guid providerId, int? limit)
    {
        if (limit is null or <= 0) return;
        _providerConcurrency.AddOrUpdate(providerId, 0, (_, value) => Math.Max(0, value - 1));
    }
}
