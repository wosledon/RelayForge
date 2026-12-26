using System.Net;
using System.Text;

namespace RelayForge.Catalog;

public sealed record CatalogFetchResult(bool NotModified, string? Payload, string? ETag);

public sealed class ModelsDevClient(HttpClient httpClient, Microsoft.Extensions.Options.IOptions<CatalogOptions> options)
{
    public async Task<CatalogFetchResult> FetchAsync(string? etag, CancellationToken cancellationToken)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, options.Value.SourceUrl);
        if (!string.IsNullOrWhiteSpace(etag)) request.Headers.IfNoneMatch.ParseAdd(etag);
        using var response = await httpClient.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, cancellationToken);
        if (response.StatusCode == HttpStatusCode.NotModified) return new CatalogFetchResult(true, null, etag);
        response.EnsureSuccessStatusCode();
        await using var stream = await response.Content.ReadAsStreamAsync(cancellationToken);
        await using var memory = new MemoryStream();
        var buffer = new byte[32 * 1024];
        var total = 0;
        int read;
        while ((read = await stream.ReadAsync(buffer, cancellationToken)) > 0)
        {
            total += read;
            if (total > options.Value.MaxPayloadBytes) throw new InvalidDataException("models.dev response exceeds the configured size limit.");
            await memory.WriteAsync(buffer.AsMemory(0, read), cancellationToken);
        }
        var payload = Encoding.UTF8.GetString(memory.ToArray());
        return new CatalogFetchResult(false, payload, response.Headers.ETag?.ToString());
    }
}

public sealed class CatalogOptions
{
    public const string SectionName = "Catalog";
    public string SourceUrl { get; set; } = "https://models.dev/api.json";
    public int MaxPayloadBytes { get; set; } = 32 * 1024 * 1024;
    public int SyncIntervalHours { get; set; } = 24;
}
