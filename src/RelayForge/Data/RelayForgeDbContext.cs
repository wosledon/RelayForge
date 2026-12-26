using Microsoft.EntityFrameworkCore;

namespace RelayForge.Data;

public sealed class RelayForgeDbContext(DbContextOptions<RelayForgeDbContext> options) : DbContext(options)
{
    public DbSet<AdminUser> AdminUsers => Set<AdminUser>();
    public DbSet<CatalogSnapshot> CatalogSnapshots => Set<CatalogSnapshot>();
    public DbSet<Provider> Providers => Set<Provider>();
    public DbSet<ProviderModel> ProviderModels => Set<ProviderModel>();
    public DbSet<ProviderModelPrice> ProviderModelPrices => Set<ProviderModelPrice>();
    public DbSet<BillingAccount> BillingAccounts => Set<BillingAccount>();
    public DbSet<ApiKey> ApiKeys => Set<ApiKey>();
    public DbSet<ApiKeyModel> ApiKeyModels => Set<ApiKeyModel>();
    public DbSet<UsageRequest> UsageRequests => Set<UsageRequest>();
    public DbSet<RequestAttempt> RequestAttempts => Set<RequestAttempt>();
    public DbSet<LedgerEntry> LedgerEntries => Set<LedgerEntry>();
    public DbSet<AuditLog> AuditLogs => Set<AuditLog>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<AdminUser>(e =>
        {
            e.ToTable("admin_users");
            e.HasKey(x => x.Id);
            e.HasIndex(x => x.Username).IsUnique();
            e.Property(x => x.Username).HasMaxLength(64).IsRequired();
            e.Property(x => x.PasswordHash).IsRequired();
        });

        modelBuilder.Entity<CatalogSnapshot>(e =>
        {
            e.ToTable("catalog_snapshots");
            e.HasKey(x => x.Id);
            e.HasIndex(x => x.ContentHash);
            e.Property(x => x.SourceUrl).IsRequired();
            e.Property(x => x.ContentHash).HasMaxLength(64).IsRequired();
            e.Property(x => x.PayloadJson).HasColumnType("jsonb").IsRequired();
            e.Property(x => x.ETag).HasMaxLength(512);
        });

        modelBuilder.Entity<Provider>(e =>
        {
            e.ToTable("providers");
            e.HasKey(x => x.Id);
            e.Property(x => x.Name).HasMaxLength(128).IsRequired();
            e.Property(x => x.BaseUrl).IsRequired();
            e.Property(x => x.AuthHeaderName).HasMaxLength(64).IsRequired();
            e.Property(x => x.AuthScheme).HasMaxLength(32);
            e.Property(x => x.CatalogProviderId).HasMaxLength(128);
            e.HasOne(x => x.CatalogSnapshot).WithMany().HasForeignKey(x => x.CatalogSnapshotId).OnDelete(DeleteBehavior.SetNull);
            e.HasMany(x => x.Models).WithOne(x => x.Provider).HasForeignKey(x => x.ProviderId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<ProviderModel>(e =>
        {
            e.ToTable("provider_models");
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.ProviderId, x.ProviderModelId }).IsUnique();
            e.HasIndex(x => x.PublicName).IsUnique();
            e.Property(x => x.ProviderModelId).HasMaxLength(512).IsRequired();
            e.Property(x => x.PublicName).HasMaxLength(512).IsRequired();
            e.Property(x => x.DisplayName).HasMaxLength(256).IsRequired();
            e.Property(x => x.CanonicalModelId).HasMaxLength(512);
            e.Property(x => x.MetadataJson).HasColumnType("jsonb");
            e.Property(x => x.ReferenceCostJson).HasColumnType("jsonb");
            e.Property(x => x.CapabilitiesJson).HasColumnType("jsonb").IsRequired();
            e.HasOne(x => x.CatalogSnapshot).WithMany().HasForeignKey(x => x.CatalogSnapshotId).OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<ProviderModelPrice>(e =>
        {
            e.ToTable("provider_model_prices");
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.ProviderModelId, x.Currency, x.EffectiveFrom });
            e.Property(x => x.Currency).HasMaxLength(3).IsRequired();
            e.Property(x => x.InputPerMillion).HasPrecision(20, 8);
            e.Property(x => x.CachedInputPerMillion).HasPrecision(20, 8);
            e.Property(x => x.OutputPerMillion).HasPrecision(20, 8);
            e.HasOne(x => x.ProviderModel).WithMany(x => x.Prices).HasForeignKey(x => x.ProviderModelId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<BillingAccount>(e =>
        {
            e.ToTable("billing_accounts");
            e.HasKey(x => x.Id);
            e.Property(x => x.Name).HasMaxLength(128).IsRequired();
            e.Property(x => x.Currency).HasMaxLength(3).IsRequired();
            e.Property(x => x.Balance).HasPrecision(20, 8);
        });

        modelBuilder.Entity<ApiKey>(e =>
        {
            e.ToTable("api_keys");
            e.HasKey(x => x.Id);
            e.HasIndex(x => x.KeyPrefix).IsUnique();
            e.Property(x => x.Name).HasMaxLength(128).IsRequired();
            e.Property(x => x.KeyPrefix).HasMaxLength(64).IsRequired();
            e.Property(x => x.SecretHash).IsRequired();
            e.Property(x => x.LastFour).HasMaxLength(4).IsRequired();
            e.Property(x => x.QuotaLimit).HasPrecision(20, 8);
            e.Property(x => x.QuotaUsed).HasPrecision(20, 8);
            e.HasOne(x => x.Account).WithMany(x => x.ApiKeys).HasForeignKey(x => x.AccountId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<ApiKeyModel>(e =>
        {
            e.ToTable("api_key_models");
            e.HasKey(x => new { x.ApiKeyId, x.ProviderModelId });
            e.HasOne(x => x.ApiKey).WithMany(x => x.ApiKeyModels).HasForeignKey(x => x.ApiKeyId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.ProviderModel).WithMany(x => x.ApiKeyModels).HasForeignKey(x => x.ProviderModelId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<UsageRequest>(e =>
        {
            e.ToTable("usage_requests");
            e.HasKey(x => x.Id);
            e.HasIndex(x => x.StartedAt);
            e.HasIndex(x => new { x.AccountId, x.StartedAt });
            e.HasIndex(x => new { x.ApiKeyId, x.StartedAt });
            e.HasIndex(x => new { x.ProviderId, x.StartedAt });
            e.HasIndex(x => new { x.ProviderModelId, x.StartedAt });
            e.HasIndex(x => new { x.BillingStatus, x.StartedAt });
            e.Property(x => x.Endpoint).HasMaxLength(128).IsRequired();
            e.Property(x => x.PublicModelName).HasMaxLength(512).IsRequired();
            e.Property(x => x.ProviderModelIdSnapshot).HasMaxLength(512).IsRequired();
            e.Property(x => x.Currency).HasMaxLength(3).IsRequired();
            e.Property(x => x.InputPerMillion).HasPrecision(20, 8);
            e.Property(x => x.CachedInputPerMillion).HasPrecision(20, 8);
            e.Property(x => x.OutputPerMillion).HasPrecision(20, 8);
            e.Property(x => x.CostAmount).HasPrecision(20, 8);
            e.HasOne(x => x.Account).WithMany().HasForeignKey(x => x.AccountId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.ApiKey).WithMany().HasForeignKey(x => x.ApiKeyId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Provider).WithMany().HasForeignKey(x => x.ProviderId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.ProviderModel).WithMany().HasForeignKey(x => x.ProviderModelId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<RequestAttempt>(e =>
        {
            e.ToTable("request_attempts");
            e.HasKey(x => x.Id);
            e.HasIndex(x => x.RequestId);
            e.HasOne(x => x.Request).WithMany(x => x.Attempts).HasForeignKey(x => x.RequestId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<LedgerEntry>(e =>
        {
            e.ToTable("ledger_entries");
            e.HasKey(x => x.Id);
            e.HasIndex(x => x.RequestId).IsUnique();
            e.HasIndex(x => x.IdempotencyKey).IsUnique();
            e.Property(x => x.EntryType).HasMaxLength(16).IsRequired();
            e.Property(x => x.Currency).HasMaxLength(3).IsRequired();
            e.Property(x => x.Amount).HasPrecision(20, 8);
            e.Property(x => x.BalanceAfter).HasPrecision(20, 8);
            e.HasOne(x => x.Account).WithMany(x => x.LedgerEntries).HasForeignKey(x => x.AccountId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Request).WithMany().HasForeignKey(x => x.RequestId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<AuditLog>(e =>
        {
            e.ToTable("audit_logs");
            e.HasKey(x => x.Id);
            e.Property(x => x.Action).HasMaxLength(128).IsRequired();
            e.Property(x => x.TargetType).HasMaxLength(64).IsRequired();
            e.Property(x => x.DetailsJson).HasColumnType("jsonb");
        });
    }
}
