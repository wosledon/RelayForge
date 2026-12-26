# RelayForge

RelayForge 是一个自用的多供应商 OpenAI 兼容 AI 网关。它使用 models.dev 作为供应商和模型目录，提供 API Key、模型权限、余额、按 token 计费、请求明细和 React 管理后台。

## 已实现

- .NET 11 + ASP.NET Core Minimal APIs + YARP Direct Forwarding。
- EF Core + PostgreSQL，包含首个数据库迁移。
- models.dev 目录同步、快照、供应商优先导入和自定义 OpenAI 兼容供应商。
- Chat Completions、Responses、Embeddings、模型列表和 SSE 流式代理。
- 供应商凭据 AES-GCM 加密、网关 Key HMAC 哈希、管理员 JWT。
- 价格版本、请求价格快照、原子扣费、Key 额度、不可变流水和幂等充值。
- React + TypeScript + Tailwind CSS 管理后台，支持供应商向导、Key、账户、请求、流水和接入文档。
- 接入文档展示当前 Base URL、cURL/Python/Node.js 示例，以及已配置模型的公开参数、能力和销售价格。
- 后端 xUnit 测试和前端 TypeScript/Vite 构建。

不使用 Native AOT。首版按单实例设计，内存限流和配置缓存不用于多副本部署。

## 目录

```text
src/RelayForge/       ASP.NET Core 后端、EF 实体和迁移
src/RelayForge.Web/   React 管理后台
tests/                xUnit 测试
docs/                 需求和架构设计
```

## 本地运行

前置条件：.NET SDK 11、Node.js 22+、可访问的 PostgreSQL。

在 PowerShell 中设置连接信息（不要把真实密码提交到仓库）：

```powershell
$env:ConnectionStrings__RelayForge='Host=localhost;Port=5432;Database=RelayForge;Username=postgres;Password=<你的密码>'
$env:ASPNETCORE_ENVIRONMENT='Development'
```

应用迁移并启动后端：

```powershell
dotnet ef database update --project src\RelayForge\RelayForge.csproj --startup-project src\RelayForge\RelayForge.csproj
dotnet run --project src\RelayForge\RelayForge.csproj --urls http://127.0.0.1:5087
```

开发环境会自动应用迁移。首次启动如果没有管理员，会创建 `admin` / `admin` 开发账号；生产环境必须设置 `Security__AdminBootstrapPassword`，并在首次登录后修改密码。开发加密密钥保存在 `src/RelayForge/.relayforge/secrets.json`，该目录已被忽略；生产环境必须显式配置三个持久密钥。

打开 `http://127.0.0.1:5087` 使用后端托管的前端。若需要前端热更新：

```powershell
npm install --prefix src\RelayForge.Web
npm run dev --prefix src\RelayForge.Web -- --host 0.0.0.0
```

Vite 默认将 `/api` 和 `/health` 代理到 `127.0.0.1:5087`。

## 生产发布

先设置持久秘密（每个值都是 32 字节随机数的 Base64）：

```powershell
$env:Security__EncryptionKey='<base64-32-bytes>'
$env:Security__ApiKeyPepper='<base64-32-bytes>'
$env:Security__JwtSigningKey='<base64-32-bytes>'
$env:Security__AdminBootstrapPassword='<首次启动密码>'
$env:ConnectionStrings__RelayForge='Host=...;Database=RelayForge;Username=...;Password=...'
```

生成迁移脚本或使用 `dotnet ef database update` 在部署阶段执行迁移，再发布：

```powershell
dotnet publish src\RelayForge\RelayForge.csproj -c Release -o artifacts\RelayForge
$env:ASPNETCORE_ENVIRONMENT='Production'
dotnet artifacts\RelayForge\RelayForge.dll --urls http://0.0.0.0:5087
```

发布目标会自动执行前端 `npm install`、`npm run build`，并将 `dist` 复制到后端的 `wwwroot`。生产环境不会自动迁移数据库；启动会检查管理员 bootstrap，但不会替你备份或修改 schema。请在反向代理处终止 HTTPS。

## 使用网关

1. 在后台从 models.dev 添加供应商，或添加自定义 OpenAI 兼容供应商。
2. 在供应商向导中选择模型并确认销售价格，保存。
3. 创建计费账户并充值，签发绑定模型白名单的 API Key。
4. 将 OpenAI SDK 的 `base_url` 指向 `http://<host>:5087/v1`，`api_key` 使用签发的 Key。

```bash
curl http://127.0.0.1:5087/v1/chat/completions \
  -H "Authorization: Bearer $RELAYFORGE_API_KEY" \
  -H 'Content-Type: application/json' \
  -d '{"model":"openai/gpt-4.1","messages":[{"role":"user","content":"hello"}]}'
```

公开模型名默认是 `providerId/modelId`。Responses 和 Embeddings 只会对在供应商模型中显式启用的能力开放。流式 Chat 请求会尽量向上游请求 usage；如果客户端没有请求 `include_usage`，网关会过滤额外的 usage-only chunk。

## 验证

```powershell
dotnet test RelayForge.slnx
npm run build --prefix src\RelayForge.Web
npm run lint --prefix src\RelayForge.Web
```

健康检查：`GET /health/live` 和 `GET /health/ready`。管理 API 使用 `/api/v1`，代理 API 使用 `/v1`。

## Docker

复制 `.env.example` 为 `.env` 并填入本地 PostgreSQL 和秘密后：

```bash
docker compose up --build
```

Compose 默认连接外部 PostgreSQL，不会创建新的数据库。生产部署请先执行迁移，并将 `ASPNETCORE_ENVIRONMENT` 设置为 `Production`。

更多设计细节见 [docs/README.md](docs/README.md)。
