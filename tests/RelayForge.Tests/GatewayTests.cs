using System.Text;
using RelayForge.Gateway;

namespace RelayForge.Tests;

public sealed class GatewayTests
{
    [Fact]
    public void ParsesChatUsageIncludingCachedAndReasoningTokens()
    {
        var usage = UsageParser.Parse("""
            {"usage":{"prompt_tokens":100,"completion_tokens":20,"total_tokens":120,"prompt_tokens_details":{"cached_tokens":10},"completion_tokens_details":{"reasoning_tokens":4}}}
            """);
        Assert.NotNull(usage);
        Assert.Equal(100, usage!.InputTokens);
        Assert.Equal(10, usage.CachedInputTokens);
        Assert.Equal(20, usage.OutputTokens);
        Assert.Equal(4, usage.ReasoningTokens);
        Assert.Equal(120, usage.TotalTokens);
    }

    [Fact]
    public void ParsesResponsesUsage()
    {
        var usage = UsageParser.Parse("""
            {"type":"response.completed","response":{"usage":{"input_tokens":30,"input_tokens_details":{"cached_tokens":5},"output_tokens":7,"total_tokens":37}}}
            """, "sse");
        Assert.NotNull(usage);
        Assert.Equal(30, usage!.InputTokens);
        Assert.Equal(5, usage.CachedInputTokens);
        Assert.Equal(7, usage.OutputTokens);
        Assert.Equal("sse", usage.Source);
    }

    [Fact]
    public void InvalidJsonDoesNotProduceUsage()
    {
        Assert.Null(UsageParser.Parse("not-json"));
        Assert.Null(UsageParser.Parse("{}"));
    }

    [Fact]
    public async Task SseObserverHandlesSplitEventsAndSuppressesUsageOnlyChunk()
    {
        await using var output = new MemoryStream();
        await using var stream = new SseUsageStream(output, exposeUsage: false);
        var bytes = Encoding.UTF8.GetBytes("data: {\"choices\":[{\"delta\":{\"content\":\"hello\"}}]}\n\n" +
            "data: {\"choices\":[],\"usage\":{\"prompt_tokens\":8,\"completion_tokens\":2,\"total_tokens\":10}}\n\n" +
            "data: [DONE]\n\n");
        await stream.WriteAsync(bytes.AsMemory(0, 17));
        await stream.WriteAsync(bytes.AsMemory(17, bytes.Length - 17));
        await stream.CompleteAsync(CancellationToken.None);
        var text = Encoding.UTF8.GetString(output.ToArray());
        Assert.Contains("hello", text);
        Assert.DoesNotContain("prompt_tokens", text);
        Assert.Contains("[DONE]", text);
        Assert.Equal(8, stream.Usage!.InputTokens);
        Assert.Equal(2, stream.Usage.OutputTokens);
    }

    [Fact]
    public async Task SseObserverCanExposeUsageWhenClientRequestedIt()
    {
        await using var output = new MemoryStream();
        await using var stream = new SseUsageStream(output, exposeUsage: true);
        var bytes = Encoding.UTF8.GetBytes("data: {\"choices\":[],\"usage\":{\"prompt_tokens\":8,\"completion_tokens\":2}}\n\n");
        await stream.WriteAsync(bytes);
        await stream.CompleteAsync(CancellationToken.None);
        Assert.Contains("prompt_tokens", Encoding.UTF8.GetString(output.ToArray()));
    }
}
