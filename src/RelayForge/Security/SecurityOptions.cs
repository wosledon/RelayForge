namespace RelayForge.Security;

public sealed class SecurityOptions
{
    public const string SectionName = "Security";
    public string EncryptionKey { get; set; } = string.Empty;
    public string ApiKeyPepper { get; set; } = string.Empty;
    public string JwtSigningKey { get; set; } = string.Empty;
    public string JwtIssuer { get; set; } = "RelayForge";
    public string JwtAudience { get; set; } = "RelayForge.Admin";
    public string AdminBootstrapUsername { get; set; } = "admin";
    public string AdminBootstrapPassword { get; set; } = string.Empty;
}
