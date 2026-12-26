using System.Text.Json;
using RelayForge.Billing;

namespace RelayForge.Gateway;

public static class UsageParser
{
    public static UsageInfo? Parse(string json, string source = "provider")
    {
        try
        {
            using var document = JsonDocument.Parse(json, new JsonDocumentOptions { MaxDepth = 64 });
            var root = document.RootElement;
            if (root.TryGetProperty("usage", out var usage) && usage.ValueKind == JsonValueKind.Object) return FromUsage(usage, source);
            if (root.TryGetProperty("response", out var response) && response.ValueKind == JsonValueKind.Object && response.TryGetProperty("usage", out usage) && usage.ValueKind == JsonValueKind.Object) return FromUsage(usage, source);
            return null;
        }
        catch (JsonException) { return null; }
    }

    private static UsageInfo FromUsage(JsonElement usage, string source)
    {
        var input = GetLong(usage, "input_tokens") ?? GetLong(usage, "prompt_tokens");
        var output = GetLong(usage, "output_tokens") ?? GetLong(usage, "completion_tokens");
        var total = GetLong(usage, "total_tokens");
        var cached = GetNestedLong(usage, "input_tokens_details", "cached_tokens") ?? GetNestedLong(usage, "prompt_tokens_details", "cached_tokens");
        var reasoning = GetNestedLong(usage, "output_tokens_details", "reasoning_tokens") ?? GetNestedLong(usage, "completion_tokens_details", "reasoning_tokens");
        return new UsageInfo(input, cached, output, reasoning, total, source);
    }

    private static long? GetLong(JsonElement element, string name) => element.TryGetProperty(name, out var value) && value.TryGetInt64(out var result) ? result : null;
    private static long? GetNestedLong(JsonElement element, string objectName, string name) => element.TryGetProperty(objectName, out var nested) && nested.ValueKind == JsonValueKind.Object ? GetLong(nested, name) : null;
}
