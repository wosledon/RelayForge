using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;

namespace RelayForge.Security;

public sealed class ConfigureJwtBearerOptions(SecretProtector protector, IOptions<SecurityOptions> security) : IConfigureOptions<JwtBearerOptions>
{
    public void Configure(JwtBearerOptions options)
    {
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidateAudience = true,
            ValidateLifetime = true,
            ValidateIssuerSigningKey = true,
            ValidIssuer = security.Value.JwtIssuer,
            ValidAudience = security.Value.JwtAudience,
            IssuerSigningKey = new SymmetricSecurityKey(protector.JwtSigningKey),
            ClockSkew = TimeSpan.FromSeconds(30)
        };
    }
}
