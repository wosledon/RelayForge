using System.Security.Cryptography;
using System.Text;
using Microsoft.Extensions.Options;

namespace RelayForge.Security;

public sealed record EncryptedSecret(byte[] Payload, byte[] Nonce, int KeyVersion);

public sealed class SecretProtector
{
    private readonly byte[] _encryptionKey;
    private readonly byte[] _pepper;

    public SecretProtector(IOptions<SecurityOptions> options)
    {
        var value = options.Value;
        _encryptionKey = DecodeOrGenerate(value.EncryptionKey, 32);
        _pepper = DecodeOrGenerate(value.ApiKeyPepper, 32);
        JwtSigningKey = DecodeOrGenerate(value.JwtSigningKey, 32);
    }

    public byte[] JwtSigningKey { get; }

    public EncryptedSecret Encrypt(string plaintext)
    {
        var nonce = RandomNumberGenerator.GetBytes(12);
        var input = Encoding.UTF8.GetBytes(plaintext);
        var ciphertext = new byte[input.Length];
        var tag = new byte[16];
        using var aes = new AesGcm(_encryptionKey, tag.Length);
        aes.Encrypt(nonce, input, ciphertext, tag);
        var payload = new byte[tag.Length + ciphertext.Length];
        tag.CopyTo(payload, 0);
        ciphertext.CopyTo(payload, tag.Length);
        CryptographicOperations.ZeroMemory(input);
        return new EncryptedSecret(payload, nonce, 1);
    }

    public string Decrypt(EncryptedSecret secret)
    {
        if (secret.Payload.Length < 16) throw new CryptographicException("Invalid encrypted payload.");
        var tag = secret.Payload.AsSpan(0, 16);
        var ciphertext = secret.Payload.AsSpan(16);
        var plaintext = new byte[ciphertext.Length];
        using var aes = new AesGcm(_encryptionKey, tag.Length);
        aes.Decrypt(secret.Nonce, ciphertext, tag, plaintext);
        return Encoding.UTF8.GetString(plaintext);
    }

    public string HashApiKeySecret(string secret)
    {
        var bytes = Encoding.UTF8.GetBytes(secret);
        return Convert.ToBase64String(HMACSHA256.HashData(_pepper, bytes));
    }

    public bool VerifyApiKeySecret(string secret, string expectedHash)
    {
        var actual = Convert.FromBase64String(HashApiKeySecret(secret));
        byte[] expected;
        try { expected = Convert.FromBase64String(expectedHash); }
        catch (FormatException) { return false; }
        return CryptographicOperations.FixedTimeEquals(actual, expected);
    }

    public static string HashPassword(string password)
    {
        var salt = RandomNumberGenerator.GetBytes(16);
        var hash = Rfc2898DeriveBytes.Pbkdf2(password, salt, 100_000, HashAlgorithmName.SHA256, 32);
        return $"PBKDF2$100000${Convert.ToBase64String(salt)}${Convert.ToBase64String(hash)}";
    }

    public static bool VerifyPassword(string password, string encoded)
    {
        var parts = encoded.Split('$');
        if (parts.Length != 4 || parts[0] != "PBKDF2" || !int.TryParse(parts[1], out var iterations)) return false;
        try
        {
            var salt = Convert.FromBase64String(parts[2]);
            var expected = Convert.FromBase64String(parts[3]);
            var actual = Rfc2898DeriveBytes.Pbkdf2(password, salt, iterations, HashAlgorithmName.SHA256, expected.Length);
            return CryptographicOperations.FixedTimeEquals(actual, expected);
        }
        catch (FormatException) { return false; }
    }

    private static byte[] DecodeOrGenerate(string value, int length)
    {
        if (!string.IsNullOrWhiteSpace(value))
        {
            var decoded = Convert.FromBase64String(value);
            if (decoded.Length != length) throw new InvalidOperationException($"Security keys must contain {length} bytes.");
            return decoded;
        }
        return RandomNumberGenerator.GetBytes(length);
    }
}
