using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace RelayForge.Data.Migrations;

/// <inheritdoc />
public partial class _20261225180934_InitialCreate : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "admin_users",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uuid", nullable: false),
                Username = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                PasswordHash = table.Column<string>(type: "text", nullable: false),
                Enabled = table.Column<bool>(type: "boolean", nullable: false),
                LastLoginAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_admin_users", x => x.Id);
            });

        migrationBuilder.CreateTable(
            name: "audit_logs",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uuid", nullable: false),
                AdminUserId = table.Column<Guid>(type: "uuid", nullable: true),
                Action = table.Column<string>(type: "character varying(128)", maxLength: 128, nullable: false),
                TargetType = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                TargetId = table.Column<string>(type: "text", nullable: true),
                SourceIp = table.Column<string>(type: "text", nullable: true),
                Result = table.Column<string>(type: "text", nullable: false),
                DetailsJson = table.Column<string>(type: "jsonb", nullable: true),
                CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_audit_logs", x => x.Id);
            });

        migrationBuilder.CreateTable(
            name: "billing_accounts",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uuid", nullable: false),
                Name = table.Column<string>(type: "character varying(128)", maxLength: 128, nullable: false),
                Currency = table.Column<string>(type: "character varying(3)", maxLength: 3, nullable: false),
                Balance = table.Column<decimal>(type: "numeric(20,8)", precision: 20, scale: 8, nullable: false),
                Status = table.Column<string>(type: "text", nullable: false),
                Version = table.Column<long>(type: "bigint", nullable: false),
                UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_billing_accounts", x => x.Id);
            });

        migrationBuilder.CreateTable(
            name: "catalog_snapshots",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uuid", nullable: false),
                SourceUrl = table.Column<string>(type: "text", nullable: false),
                ETag = table.Column<string>(type: "character varying(512)", maxLength: 512, nullable: true),
                ContentHash = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                PayloadJson = table.Column<string>(type: "jsonb", nullable: false),
                FetchedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                IsCurrent = table.Column<bool>(type: "boolean", nullable: false),
                CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_catalog_snapshots", x => x.Id);
            });

        migrationBuilder.CreateTable(
            name: "api_keys",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uuid", nullable: false),
                AccountId = table.Column<Guid>(type: "uuid", nullable: false),
                Name = table.Column<string>(type: "character varying(128)", maxLength: 128, nullable: false),
                KeyPrefix = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                SecretHash = table.Column<string>(type: "text", nullable: false),
                LastFour = table.Column<string>(type: "character varying(4)", maxLength: 4, nullable: false),
                Status = table.Column<string>(type: "text", nullable: false),
                ExpiresAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                RpmLimit = table.Column<int>(type: "integer", nullable: true),
                MaxConcurrentRequests = table.Column<int>(type: "integer", nullable: true),
                QuotaLimit = table.Column<decimal>(type: "numeric(20,8)", precision: 20, scale: 8, nullable: true),
                QuotaUsed = table.Column<decimal>(type: "numeric(20,8)", precision: 20, scale: 8, nullable: false),
                LastUsedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                RevokedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_api_keys", x => x.Id);
                table.ForeignKey(
                    name: "FK_api_keys_billing_accounts_AccountId",
                    column: x => x.AccountId,
                    principalTable: "billing_accounts",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "providers",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uuid", nullable: false),
                Source = table.Column<string>(type: "text", nullable: false),
                CatalogProviderId = table.Column<string>(type: "character varying(128)", maxLength: 128, nullable: true),
                CatalogSnapshotId = table.Column<Guid>(type: "uuid", nullable: true),
                Name = table.Column<string>(type: "character varying(128)", maxLength: 128, nullable: false),
                BaseUrl = table.Column<string>(type: "text", nullable: false),
                AuthHeaderName = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                AuthScheme = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: true),
                EncryptedCredential = table.Column<byte[]>(type: "bytea", nullable: false),
                CredentialNonce = table.Column<byte[]>(type: "bytea", nullable: false),
                CredentialKeyVersion = table.Column<int>(type: "integer", nullable: false),
                EncryptedExtraHeaders = table.Column<byte[]>(type: "bytea", nullable: true),
                Organization = table.Column<string>(type: "text", nullable: true),
                Project = table.Column<string>(type: "text", nullable: true),
                Status = table.Column<string>(type: "text", nullable: false),
                ConnectTimeoutMs = table.Column<int>(type: "integer", nullable: false),
                ResponseTimeoutMs = table.Column<int>(type: "integer", nullable: false),
                MaxConcurrentRequests = table.Column<int>(type: "integer", nullable: true),
                UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_providers", x => x.Id);
                table.ForeignKey(
                    name: "FK_providers_catalog_snapshots_CatalogSnapshotId",
                    column: x => x.CatalogSnapshotId,
                    principalTable: "catalog_snapshots",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.SetNull);
            });

        migrationBuilder.CreateTable(
            name: "provider_models",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uuid", nullable: false),
                ProviderId = table.Column<Guid>(type: "uuid", nullable: false),
                ProviderModelId = table.Column<string>(type: "character varying(512)", maxLength: 512, nullable: false),
                PublicName = table.Column<string>(type: "character varying(512)", maxLength: 512, nullable: false),
                DisplayName = table.Column<string>(type: "character varying(256)", maxLength: 256, nullable: false),
                Source = table.Column<string>(type: "text", nullable: false),
                CatalogSnapshotId = table.Column<Guid>(type: "uuid", nullable: true),
                CanonicalModelId = table.Column<string>(type: "character varying(512)", maxLength: 512, nullable: true),
                MetadataJson = table.Column<string>(type: "jsonb", nullable: true),
                ReferenceCostJson = table.Column<string>(type: "jsonb", nullable: true),
                SupportsChat = table.Column<bool>(type: "boolean", nullable: false),
                SupportsResponses = table.Column<bool>(type: "boolean", nullable: false),
                SupportsEmbeddings = table.Column<bool>(type: "boolean", nullable: false),
                SupportsStreamUsage = table.Column<bool>(type: "boolean", nullable: false),
                CapabilitiesJson = table.Column<string>(type: "jsonb", nullable: false),
                ContextWindow = table.Column<int>(type: "integer", nullable: true),
                MaxInputTokens = table.Column<int>(type: "integer", nullable: true),
                MaxOutputTokens = table.Column<int>(type: "integer", nullable: true),
                Status = table.Column<string>(type: "text", nullable: false),
                UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_provider_models", x => x.Id);
                table.ForeignKey(
                    name: "FK_provider_models_catalog_snapshots_CatalogSnapshotId",
                    column: x => x.CatalogSnapshotId,
                    principalTable: "catalog_snapshots",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.SetNull);
                table.ForeignKey(
                    name: "FK_provider_models_providers_ProviderId",
                    column: x => x.ProviderId,
                    principalTable: "providers",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateTable(
            name: "api_key_models",
            columns: table => new
            {
                ApiKeyId = table.Column<Guid>(type: "uuid", nullable: false),
                ProviderModelId = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_api_key_models", x => new { x.ApiKeyId, x.ProviderModelId });
                table.ForeignKey(
                    name: "FK_api_key_models_api_keys_ApiKeyId",
                    column: x => x.ApiKeyId,
                    principalTable: "api_keys",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
                table.ForeignKey(
                    name: "FK_api_key_models_provider_models_ProviderModelId",
                    column: x => x.ProviderModelId,
                    principalTable: "provider_models",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateTable(
            name: "provider_model_prices",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uuid", nullable: false),
                ProviderModelId = table.Column<Guid>(type: "uuid", nullable: false),
                Currency = table.Column<string>(type: "character varying(3)", maxLength: 3, nullable: false),
                InputPerMillion = table.Column<decimal>(type: "numeric(20,8)", precision: 20, scale: 8, nullable: false),
                CachedInputPerMillion = table.Column<decimal>(type: "numeric(20,8)", precision: 20, scale: 8, nullable: true),
                OutputPerMillion = table.Column<decimal>(type: "numeric(20,8)", precision: 20, scale: 8, nullable: false),
                EffectiveFrom = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                EffectiveTo = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_provider_model_prices", x => x.Id);
                table.ForeignKey(
                    name: "FK_provider_model_prices_provider_models_ProviderModelId",
                    column: x => x.ProviderModelId,
                    principalTable: "provider_models",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateTable(
            name: "usage_requests",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uuid", nullable: false),
                AccountId = table.Column<Guid>(type: "uuid", nullable: false),
                ApiKeyId = table.Column<Guid>(type: "uuid", nullable: false),
                ProviderId = table.Column<Guid>(type: "uuid", nullable: false),
                ProviderModelId = table.Column<Guid>(type: "uuid", nullable: false),
                Endpoint = table.Column<string>(type: "character varying(128)", maxLength: 128, nullable: false),
                PublicModelName = table.Column<string>(type: "character varying(512)", maxLength: 512, nullable: false),
                ProviderModelIdSnapshot = table.Column<string>(type: "character varying(512)", maxLength: 512, nullable: false),
                IsStream = table.Column<bool>(type: "boolean", nullable: false),
                Status = table.Column<string>(type: "text", nullable: false),
                HttpStatus = table.Column<int>(type: "integer", nullable: true),
                ErrorCode = table.Column<string>(type: "text", nullable: true),
                ProviderRequestId = table.Column<string>(type: "text", nullable: true),
                InputTokens = table.Column<long>(type: "bigint", nullable: true),
                CachedInputTokens = table.Column<long>(type: "bigint", nullable: true),
                OutputTokens = table.Column<long>(type: "bigint", nullable: true),
                ReasoningTokens = table.Column<long>(type: "bigint", nullable: true),
                TotalTokens = table.Column<long>(type: "bigint", nullable: true),
                PriceId = table.Column<Guid>(type: "uuid", nullable: false),
                Currency = table.Column<string>(type: "character varying(3)", maxLength: 3, nullable: false),
                InputPerMillion = table.Column<decimal>(type: "numeric(20,8)", precision: 20, scale: 8, nullable: false),
                CachedInputPerMillion = table.Column<decimal>(type: "numeric(20,8)", precision: 20, scale: 8, nullable: true),
                OutputPerMillion = table.Column<decimal>(type: "numeric(20,8)", precision: 20, scale: 8, nullable: false),
                CostAmount = table.Column<decimal>(type: "numeric(20,8)", precision: 20, scale: 8, nullable: false),
                BillingStatus = table.Column<string>(type: "text", nullable: false),
                UsageSource = table.Column<string>(type: "text", nullable: true),
                StartedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                FirstTokenAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                CompletedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                DurationMs = table.Column<long>(type: "bigint", nullable: true),
                BilledAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_usage_requests", x => x.Id);
                table.ForeignKey(
                    name: "FK_usage_requests_api_keys_ApiKeyId",
                    column: x => x.ApiKeyId,
                    principalTable: "api_keys",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "FK_usage_requests_billing_accounts_AccountId",
                    column: x => x.AccountId,
                    principalTable: "billing_accounts",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "FK_usage_requests_provider_models_ProviderModelId",
                    column: x => x.ProviderModelId,
                    principalTable: "provider_models",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "FK_usage_requests_providers_ProviderId",
                    column: x => x.ProviderId,
                    principalTable: "providers",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "ledger_entries",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uuid", nullable: false),
                AccountId = table.Column<Guid>(type: "uuid", nullable: false),
                RequestId = table.Column<Guid>(type: "uuid", nullable: true),
                EntryType = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                Amount = table.Column<decimal>(type: "numeric(20,8)", precision: 20, scale: 8, nullable: false),
                BalanceAfter = table.Column<decimal>(type: "numeric(20,8)", precision: 20, scale: 8, nullable: false),
                Currency = table.Column<string>(type: "character varying(3)", maxLength: 3, nullable: false),
                IdempotencyKey = table.Column<string>(type: "text", nullable: true),
                Reference = table.Column<string>(type: "text", nullable: true),
                CreatedBy = table.Column<Guid>(type: "uuid", nullable: true),
                CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_ledger_entries", x => x.Id);
                table.ForeignKey(
                    name: "FK_ledger_entries_billing_accounts_AccountId",
                    column: x => x.AccountId,
                    principalTable: "billing_accounts",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "FK_ledger_entries_usage_requests_RequestId",
                    column: x => x.RequestId,
                    principalTable: "usage_requests",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "request_attempts",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uuid", nullable: false),
                RequestId = table.Column<Guid>(type: "uuid", nullable: false),
                AttemptNo = table.Column<int>(type: "integer", nullable: false),
                ProviderId = table.Column<Guid>(type: "uuid", nullable: false),
                ProviderModelId = table.Column<Guid>(type: "uuid", nullable: false),
                StartedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                CompletedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                HttpStatus = table.Column<int>(type: "integer", nullable: true),
                ErrorCode = table.Column<string>(type: "text", nullable: true),
                ProviderRequestId = table.Column<string>(type: "text", nullable: true),
                DurationMs = table.Column<long>(type: "bigint", nullable: true),
                CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_request_attempts", x => x.Id);
                table.ForeignKey(
                    name: "FK_request_attempts_usage_requests_RequestId",
                    column: x => x.RequestId,
                    principalTable: "usage_requests",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateIndex(
            name: "IX_admin_users_Username",
            table: "admin_users",
            column: "Username",
            unique: true);

        migrationBuilder.CreateIndex(
            name: "IX_api_key_models_ProviderModelId",
            table: "api_key_models",
            column: "ProviderModelId");

        migrationBuilder.CreateIndex(
            name: "IX_api_keys_AccountId",
            table: "api_keys",
            column: "AccountId");

        migrationBuilder.CreateIndex(
            name: "IX_api_keys_KeyPrefix",
            table: "api_keys",
            column: "KeyPrefix",
            unique: true);

        migrationBuilder.CreateIndex(
            name: "IX_catalog_snapshots_ContentHash",
            table: "catalog_snapshots",
            column: "ContentHash");

        migrationBuilder.CreateIndex(
            name: "IX_ledger_entries_AccountId",
            table: "ledger_entries",
            column: "AccountId");

        migrationBuilder.CreateIndex(
            name: "IX_ledger_entries_IdempotencyKey",
            table: "ledger_entries",
            column: "IdempotencyKey",
            unique: true);

        migrationBuilder.CreateIndex(
            name: "IX_ledger_entries_RequestId",
            table: "ledger_entries",
            column: "RequestId",
            unique: true);

        migrationBuilder.CreateIndex(
            name: "IX_provider_model_prices_ProviderModelId_Currency_EffectiveFrom",
            table: "provider_model_prices",
            columns: new[] { "ProviderModelId", "Currency", "EffectiveFrom" });

        migrationBuilder.CreateIndex(
            name: "IX_provider_models_CatalogSnapshotId",
            table: "provider_models",
            column: "CatalogSnapshotId");

        migrationBuilder.CreateIndex(
            name: "IX_provider_models_ProviderId_ProviderModelId",
            table: "provider_models",
            columns: new[] { "ProviderId", "ProviderModelId" },
            unique: true);

        migrationBuilder.CreateIndex(
            name: "IX_provider_models_PublicName",
            table: "provider_models",
            column: "PublicName",
            unique: true);

        migrationBuilder.CreateIndex(
            name: "IX_providers_CatalogSnapshotId",
            table: "providers",
            column: "CatalogSnapshotId");

        migrationBuilder.CreateIndex(
            name: "IX_request_attempts_RequestId",
            table: "request_attempts",
            column: "RequestId");

        migrationBuilder.CreateIndex(
            name: "IX_usage_requests_AccountId_StartedAt",
            table: "usage_requests",
            columns: new[] { "AccountId", "StartedAt" });

        migrationBuilder.CreateIndex(
            name: "IX_usage_requests_ApiKeyId_StartedAt",
            table: "usage_requests",
            columns: new[] { "ApiKeyId", "StartedAt" });

        migrationBuilder.CreateIndex(
            name: "IX_usage_requests_BillingStatus_StartedAt",
            table: "usage_requests",
            columns: new[] { "BillingStatus", "StartedAt" });

        migrationBuilder.CreateIndex(
            name: "IX_usage_requests_ProviderId_StartedAt",
            table: "usage_requests",
            columns: new[] { "ProviderId", "StartedAt" });

        migrationBuilder.CreateIndex(
            name: "IX_usage_requests_ProviderModelId_StartedAt",
            table: "usage_requests",
            columns: new[] { "ProviderModelId", "StartedAt" });

        migrationBuilder.CreateIndex(
            name: "IX_usage_requests_StartedAt",
            table: "usage_requests",
            column: "StartedAt");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(
            name: "admin_users");

        migrationBuilder.DropTable(
            name: "api_key_models");

        migrationBuilder.DropTable(
            name: "audit_logs");

        migrationBuilder.DropTable(
            name: "ledger_entries");

        migrationBuilder.DropTable(
            name: "provider_model_prices");

        migrationBuilder.DropTable(
            name: "request_attempts");

        migrationBuilder.DropTable(
            name: "usage_requests");

        migrationBuilder.DropTable(
            name: "api_keys");

        migrationBuilder.DropTable(
            name: "provider_models");

        migrationBuilder.DropTable(
            name: "billing_accounts");

        migrationBuilder.DropTable(
            name: "providers");

        migrationBuilder.DropTable(
            name: "catalog_snapshots");
    }
}
