using Microsoft.Extensions.Options;
using RelayForge.Security;

namespace RelayForge.Tests;

public sealed class SecretProtectorTests
{
    private static SecretProtector Create() => new(Options.Create(new SecurityOptions
    {
        EncryptionKey = Convert.ToBase64String(new byte[32]),
        ApiKeyPepper = Convert.ToBase64String(new byte[32]),
        JwtSigningKey = Convert.ToBase64String(new byte[32])
    }));

    [Fact]
    public void EncryptsProviderCredentialsWithAUniqueNonce()
    {
        var protector = Create();
        var first = protector.Encrypt("secret");
        var second = protector.Encrypt("secret");
        Assert.NotEqual(first.Nonce, second.Nonce);
        Assert.Equal("secret", protector.Decrypt(first));
        Assert.NotEqual("secret", Convert.ToBase64String(first.Payload));
    }

    [Fact]
    public void HashesApiKeysAndPasswordsWithoutStoringPlaintext()
    {
        var protector = Create();
        var hash = protector.HashApiKeySecret("key-secret");
        Assert.True(protector.VerifyApiKeySecret("key-secret", hash));
        Assert.False(protector.VerifyApiKeySecret("other", hash));
        var password = SecretProtector.HashPassword("correct horse");
        Assert.True(SecretProtector.VerifyPassword("correct horse", password));
        Assert.False(SecretProtector.VerifyPassword("wrong", password));
    }
}
