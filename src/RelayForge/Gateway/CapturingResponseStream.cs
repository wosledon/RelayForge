using RelayForge.Billing;

namespace RelayForge.Gateway;

public sealed class CapturingResponseStream(Stream inner, int maxCaptureBytes = 16 * 1024 * 1024) : Stream
{
    private readonly MemoryStream _capture = new();
    public bool TooLarge { get; private set; }
    public UsageInfo? Usage { get; private set; }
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
        await inner.WriteAsync(buffer, cancellationToken);
        if (TooLarge) return;
        if (_capture.Length + buffer.Length > maxCaptureBytes) { TooLarge = true; _capture.SetLength(0); return; }
        _capture.Write(buffer.Span);
    }

    public void Complete()
    {
        if (!TooLarge && _capture.Length > 0) Usage = UsageParser.Parse(System.Text.Encoding.UTF8.GetString(_capture.ToArray()), "json");
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing) { Complete(); _capture.Dispose(); }
        base.Dispose(disposing);
    }
}
