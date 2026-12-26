using System.Text;
using System.Text.Json;
using RelayForge.Billing;

namespace RelayForge.Gateway;

public sealed class SseUsageStream(Stream inner, bool exposeUsage) : Stream
{
    private readonly List<byte> _pending = [];
    private bool _completed;
    public UsageInfo? Usage { get; private set; }
    public DateTimeOffset? FirstTokenAt { get; private set; }

    public override bool CanRead => false;
    public override bool CanSeek => false;
    public override bool CanWrite => true;
    public override long Length => throw new NotSupportedException();
    public override long Position { get => throw new NotSupportedException(); set => throw new NotSupportedException(); }
    public override void Flush() => inner.Flush();
    public override Task FlushAsync(CancellationToken cancellationToken) => inner.FlushAsync(cancellationToken);
    public override int Read(byte[] buffer, int offset, int count) => throw new NotSupportedException();
    public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();
    public override void SetLength(long value) => throw new NotSupportedException();

    public override void Write(byte[] buffer, int offset, int count) => WriteAsync(buffer.AsMemory(offset, count)).GetAwaiter().GetResult();
    public override Task WriteAsync(byte[] buffer, int offset, int count, CancellationToken cancellationToken) => WriteAsync(buffer.AsMemory(offset, count), cancellationToken).AsTask();

    public override async ValueTask WriteAsync(ReadOnlyMemory<byte> buffer, CancellationToken cancellationToken = default)
    {
        _pending.AddRange(buffer.ToArray());
        while (TryTakeEvent(out var eventBytes)) await WriteEventAsync(eventBytes, cancellationToken);
    }

    public async Task CompleteAsync(CancellationToken cancellationToken)
    {
        if (_completed) return;
        _completed = true;
        if (_pending.Count > 0)
        {
            var remaining = _pending.ToArray();
            _pending.Clear();
            await WriteEventAsync(remaining, cancellationToken);
        }
        await inner.FlushAsync(cancellationToken);
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing && !_completed)
        {
            try { CompleteAsync(CancellationToken.None).GetAwaiter().GetResult(); } catch { /* response teardown is best effort */ }
        }
        base.Dispose(disposing);
    }

    private async Task WriteEventAsync(byte[] bytes, CancellationToken cancellationToken)
    {
        FirstTokenAt ??= DateTimeOffset.UtcNow;
        if (bytes.Length > 1024 * 1024)
        {
            await inner.WriteAsync(bytes, cancellationToken);
            return;
        }
        var text = Encoding.UTF8.GetString(bytes);
        var data = string.Join("\n", text.Split('\n').Select(x => x.TrimEnd('\r')).Where(x => x.StartsWith("data:", StringComparison.Ordinal)).Select(x => x[5..].TrimStart()));
        var usage = string.IsNullOrWhiteSpace(data) || data == "[DONE]" ? null : UsageParser.Parse(data, "sse");
        if (usage is not null) Usage = usage;
        var usageOnly = false;
        if (usage is not null)
        {
            try
            {
                using var document = JsonDocument.Parse(data);
                usageOnly = !document.RootElement.TryGetProperty("choices", out var choices) || choices.ValueKind == JsonValueKind.Array && choices.GetArrayLength() == 0;
            }
            catch (JsonException) { }
        }
        if (!(usageOnly && !exposeUsage)) await inner.WriteAsync(bytes, cancellationToken);
    }

    private bool TryTakeEvent(out byte[] eventBytes)
    {
        var lf = FindDelimiter([10, 10]);
        var crlf = FindDelimiter([13, 10, 13, 10]);
        var useCrLf = crlf >= 0 && (lf < 0 || crlf < lf);
        var index = useCrLf ? crlf : lf;
        if (index < 0) { eventBytes = []; return false; }
        var length = index + (useCrLf ? 4 : 2);
        eventBytes = _pending.Take(length).ToArray();
        _pending.RemoveRange(0, length);
        return true;
    }

    private int FindDelimiter(byte[] delimiter)
    {
        for (var i = 0; i <= _pending.Count - delimiter.Length; i++)
        {
            var match = true;
            for (var j = 0; j < delimiter.Length; j++) if (_pending[i + j] != delimiter[j]) { match = false; break; }
            if (match) return i;
        }
        return -1;
    }
}
