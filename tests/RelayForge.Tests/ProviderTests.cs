using RelayForge.Providers;

namespace RelayForge.Tests;

public sealed class ProviderTests
{
    [Theory]
    [InlineData("https://api.openai.com/v1", "/v1/chat/completions", "https://api.openai.com/v1/chat/completions")]
    [InlineData("https://example.com/openai/v1/", "/v1/models", "https://example.com/openai/v1/models")]
    public void BuildsProviderEndpointWithoutDuplicatingV1(string baseUrl, string path, string expected)
    {
        Assert.Equal(expected, ProviderService.BuildEndpoint(baseUrl, path));
    }
}
