using System.Net;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using RelayForge.Billing;
using RelayForge.Catalog;
using RelayForge.Contracts;
using RelayForge.Data;
using RelayForge.Gateway;
using RelayForge.Management;
using RelayForge.Providers;
using RelayForge.Security;

var builder = WebApplication.CreateBuilder(new WebApplicationOptions
{
    Args = args,
    WebRootPath = Path.Combine(AppContext.BaseDirectory, "wwwroot")
});

var securityOptions = DevelopmentSecrets.Load(builder.Configuration.GetSection(SecurityOptions.SectionName).Get<SecurityOptions>() ?? new SecurityOptions(), builder.Environment, builder.Environment.ContentRootPath);
var secretProtector = new SecretProtector(Options.Create(securityOptions));
builder.Services.AddSingleton(secretProtector);
builder.Services.Configure<SecurityOptions>(builder.Configuration.GetSection(SecurityOptions.SectionName));
builder.Services.Configure<CatalogOptions>(builder.Configuration.GetSection(CatalogOptions.SectionName));
builder.Services.AddDbContext<RelayForgeDbContext>(options =>
    options.UseNpgsql(builder.Configuration.GetConnectionString("RelayForge") ?? "Host=localhost;Port=5432;Database=RelayForge;Username=postgres;Password=postgres"));
builder.Services.AddSingleton<AdminTokenService>();
builder.Services.AddSingleton<GatewayRateLimiter>();
builder.Services.AddScoped<ApiKeyService>();
builder.Services.AddScoped<AdminAuthService>();
builder.Services.AddScoped<CatalogService>();
builder.Services.AddScoped<ProviderService>();
builder.Services.AddScoped<BillingService>();
builder.Services.AddScoped<GatewayProxy>();
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer(options =>
{
    options.TokenValidationParameters = new Microsoft.IdentityModel.Tokens.TokenValidationParameters
    {
        ValidateIssuer = true,
        ValidateAudience = true,
        ValidateLifetime = true,
        ValidateIssuerSigningKey = true,
        ValidIssuer = securityOptions.JwtIssuer,
        ValidAudience = securityOptions.JwtAudience,
        IssuerSigningKey = new Microsoft.IdentityModel.Tokens.SymmetricSecurityKey(secretProtector.JwtSigningKey),
        ClockSkew = TimeSpan.FromSeconds(30)
    };
});
builder.Services.AddAuthorization();
builder.Services.AddOpenApi();
builder.Services.AddHttpForwarder();
builder.Services.AddSingleton<HttpMessageInvoker>(_ => new HttpMessageInvoker(new SocketsHttpHandler
{
    AllowAutoRedirect = false,
    AutomaticDecompression = DecompressionMethods.None,
    ConnectTimeout = TimeSpan.FromSeconds(10),
    PooledConnectionLifetime = TimeSpan.FromMinutes(10)
}));
builder.Services.AddHttpClient<ModelsDevClient>(client => client.Timeout = TimeSpan.FromSeconds(30));
builder.Services.AddHttpClient("provider-tests", client => client.Timeout = TimeSpan.FromSeconds(30))
    .ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler { AllowAutoRedirect = false, ConnectTimeout = TimeSpan.FromSeconds(10) });
builder.Services.AddHealthChecks().AddDbContextCheck<RelayForgeDbContext>("database", tags: ["ready"]);
builder.Services.AddHostedService<CatalogSyncWorker>();
builder.Services.AddHostedService<UsageRecoveryWorker>();

var app = builder.Build();

app.UseForwardedHeaders();
app.UseExceptionHandler(errorApp => errorApp.Run(async context =>
{
    var exception = context.Features.Get<Microsoft.AspNetCore.Diagnostics.IExceptionHandlerFeature>()?.Error;
    var status = exception is ServiceException service ? service.StatusCode : exception is DbUpdateException ? 409 : 500;
    var code = exception is ServiceException serviceError ? serviceError.Code : exception is DbUpdateException ? "conflict" : "internal_error";
    context.Response.StatusCode = status;
    var detail = exception is ServiceException ? exception.Message : exception is DbUpdateException ? "The operation conflicts with existing data or a concurrent update." : "An unexpected server error occurred.";
    await Results.Problem(statusCode: status, title: code, detail: detail, extensions: new Dictionary<string, object?> { ["code"] = code }).ExecuteAsync(context);
}));

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
    await using var scope = app.Services.CreateAsyncScope();
    var db = scope.ServiceProvider.GetRequiredService<RelayForgeDbContext>();
    await db.Database.MigrateAsync();
}

await using (var bootstrapScope = app.Services.CreateAsyncScope())
{
    await bootstrapScope.ServiceProvider.GetRequiredService<AdminAuthService>().EnsureBootstrapAsync();
}

app.Use(async (context, next) =>
{
    context.Response.Headers["X-Content-Type-Options"] = "nosniff";
    context.Response.Headers["Referrer-Policy"] = "strict-origin-when-cross-origin";
    context.Response.Headers["X-Frame-Options"] = "DENY";
    await next();
});
app.UseAuthentication();
app.UseAuthorization();
app.UseDefaultFiles();
app.UseStaticFiles();

app.MapHealthChecks("/health/live", new HealthCheckOptions { Predicate = _ => false });
app.MapHealthChecks("/health/ready", new HealthCheckOptions { Predicate = check => check.Tags.Contains("ready") });
app.MapManagementEndpoints();
app.MapGet("/v1/models", (HttpContext context, GatewayProxy proxy) => proxy.GetModelsAsync(context));
app.Map("/v1/{**catch-all}", (HttpContext context, GatewayProxy proxy) => proxy.HandleAsync(context));
app.MapFallbackToFile("index.html");
app.Run();

public partial class Program { }
