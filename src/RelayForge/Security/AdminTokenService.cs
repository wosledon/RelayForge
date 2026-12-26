using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;
using RelayForge.Data;

namespace RelayForge.Security;

public sealed class AdminTokenService(SecretProtector protector, IOptions<SecurityOptions> options)
{
    public string CreateToken(AdminUser user)
    {
        var now = DateTime.UtcNow;
        var claims = new[]
        {
            new Claim(JwtRegisteredClaimNames.Sub, user.Id.ToString()),
            new Claim(JwtRegisteredClaimNames.UniqueName, user.Username),
            new Claim(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString("N")),
            new Claim(ClaimTypes.NameIdentifier, user.Id.ToString())
        };
        var credentials = new SigningCredentials(new SymmetricSecurityKey(protector.JwtSigningKey), SecurityAlgorithms.HmacSha256);
        var token = new JwtSecurityToken(options.Value.JwtIssuer, options.Value.JwtAudience, claims, now, now.AddHours(2), credentials);
        return new JwtSecurityTokenHandler().WriteToken(token);
    }
}
