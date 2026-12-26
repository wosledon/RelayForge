using Microsoft.EntityFrameworkCore;
using RelayForge.Data;

namespace RelayForge.Security;

public sealed class AdminAuthService(RelayForgeDbContext db, AdminTokenService tokens, Microsoft.Extensions.Options.IOptions<SecurityOptions> options, Microsoft.Extensions.Hosting.IHostEnvironment environment, Microsoft.Extensions.Logging.ILogger<AdminAuthService> logger)
{
    public async Task EnsureBootstrapAsync(CancellationToken cancellationToken = default)
    {
        if (await db.AdminUsers.AnyAsync(cancellationToken)) return;
        var username = options.Value.AdminBootstrapUsername;
        var password = options.Value.AdminBootstrapPassword;
        if (string.IsNullOrWhiteSpace(password))
        {
            if (!environment.IsDevelopment()) throw new InvalidOperationException("Security:AdminBootstrapPassword must be configured for the first production start.");
            password = "admin";
            logger.LogWarning("Using the development bootstrap admin password. Change it before exposing this service.");
        }
        db.AdminUsers.Add(new AdminUser { Username = username, PasswordHash = SecretProtector.HashPassword(password) });
        await db.SaveChangesAsync(cancellationToken);
    }

    public async Task<(bool Success, string? Token, AdminUser? User, string? Error)> LoginAsync(string username, string password, CancellationToken cancellationToken)
    {
        var user = await db.AdminUsers.SingleOrDefaultAsync(x => x.Username == username, cancellationToken);
        if (user is null || !user.Enabled || !SecretProtector.VerifyPassword(password, user.PasswordHash)) return (false, null, null, "Invalid username or password.");
        user.LastLoginAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(cancellationToken);
        return (true, tokens.CreateToken(user), user, null);
    }

    public async Task<bool> ChangePasswordAsync(Guid userId, string currentPassword, string newPassword, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(newPassword) || newPassword.Length < 8) throw new RelayForge.Contracts.ServiceException(400, "weak_password", "The new password must contain at least 8 characters.");
        var user = await db.AdminUsers.SingleAsync(x => x.Id == userId, cancellationToken);
        if (!SecretProtector.VerifyPassword(currentPassword, user.PasswordHash)) return false;
        user.PasswordHash = SecretProtector.HashPassword(newPassword);
        await db.SaveChangesAsync(cancellationToken);
        return true;
    }
}
