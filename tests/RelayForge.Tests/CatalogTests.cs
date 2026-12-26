using System.Text.Json;
using RelayForge.Catalog;

namespace RelayForge.Tests;

public sealed class CatalogTests
{
    [Fact]
    public void ReadsProviderCompatibilityAndModelMetadata()
    {
        using var providerDocument = JsonDocument.Parse("""
            {"id":"demo","name":"Demo","npm":"@ai-sdk/openai-compatible","api":"https://demo.example/v1","env":["DEMO_KEY"],"doc":"https://demo.example/docs","models":{}}
            """);
        var provider = CatalogService.ToProviderDto("demo", providerDocument.RootElement);
        Assert.Equal("openai_compatible", provider.Compatibility);
        Assert.Equal("https://demo.example/v1", provider.Api);
        using var modelDocument = JsonDocument.Parse("""
            {"id":"chat","name":"Chat","tool_call":true,"reasoning":true,"modalities":{"input":["text"],"output":["text"]},"limit":{"context":1000,"output":100},"cost":{"input":1.5,"output":2,"cache_read":0.2}}
            """);
        var model = CatalogService.ToModelDto("chat", modelDocument.RootElement);
        Assert.True(model.ToolCall);
        Assert.Equal(1000, model.ContextWindow);
        Assert.Equal(0.2m, model.Cost!.CacheRead);
    }
}
