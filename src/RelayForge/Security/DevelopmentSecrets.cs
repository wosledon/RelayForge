using System.Security.Cryptography;
using System.Text.Json;

namespace RelayForge.Security;

public static class DevelopmentSecrets
{
    private sealed class StoredSecrets
    {
        public string EncryptionKey { get; set; } = string.Empty;
        public string ApiKeyPepper { get; set; } = string.Empty;
        public string JwtSigningKey { get; set; } = string.Empty;
    }

    public static SecurityOptions Load(SecurityOptions options, IHostEnvironment environment, string contentRoot)
    {
        if (!environment.IsDevelopment())
        {
            if (string.IsNullOrWhiteSpace(options.EncryptionKey) || string.IsNullOrWhiteSpace(options.ApiKeyPepper) || string.IsNullOrWhiteSpace(options.JwtSigningKey))
                throw new InvalidOperationException("Security:EncryptionKey, Security:ApiKeyPepper, and Security:JwtSigningKey must be configured in production.");
            return options;
        }

        var directory = Path.Combine(contentRoot, ".relayforge");
        var path = Path.Combine(directory, "secrets.json");
        var stored = File.Exists(path)
            ? JsonSerializer.Deserialize<StoredSecrets>(File.ReadAllText(path)) ?? throw new InvalidDataException("The local RelayForge secret file is invalid.")
            : new StoredSecrets();
        var changed = false;
        if (string.IsNullOrWhiteSpace(options.EncryptionKey)) { options.EncryptionKey = ValueOrNew(stored.EncryptionKey); stored.EncryptionKey = options.EncryptionKey; changed = true; }
        if (string.IsNullOrWhiteSpace(options.ApiKeyPepper)) { options.ApiKeyPepper = ValueOrNew(stored.ApiKeyPepper); stored.ApiKeyPepper = options.ApiKeyPepper; changed = true; }
        if (string.IsNullOrWhiteSpace(options.JwtSigningKey)) { options.JwtSigningKey = ValueOrNew(stored.JwtSigningKey); stored.JwtSigningKey = options.JwtSigningKey; changed = true; }
        if (changed)
        {
            Directory.CreateDirectory(directory);
            File.WriteAllText(path, JsonSerializer.Serialize(stored, new JsonSerializerOptions { WriteIndented = true }));
        }
        return options;
    }

    private static string ValueOrNew(string value) => string.IsNullOrWhiteSpace(value) ? Convert.ToBase64String(RandomNumberGenerator.GetBytes(32)) : value;
}
