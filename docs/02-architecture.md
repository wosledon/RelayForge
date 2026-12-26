# 架构设计

## 1. 总体架构

默认采用**单实例、模块化单体、供应商优先配置**。模块边界保持在代码和数据库事务层，不拆成网络服务，避免自用系统承担不必要的分布式复杂度。

```mermaid
flowchart LR
    Client[OpenAI SDK / 调用方] -->|/v1/* + Gateway Key| Host[RelayForge Host]
    Admin[管理员浏览器] -->|/api/v1/* + JWT| Host
    Admin -->|静态资源| Web[React + TS + Tailwind]
    Web --> Host

    subgraph HostProcess[RelayForge 单进程]
        Host --> Proxy[Gateway 模块]
        Host --> Manage[Management 模块]
        Manage --> Catalog[Catalog 模块]
        Proxy --> Billing[Billing 模块]
        Manage --> Billing
        Proxy --> Data[Data 模块]
        Catalog --> Data
        Manage --> Data
        Billing --> Data
    end

    Proxy -->|YARP Direct Forwarding / HTTPS| Providers[OpenAI 兼容供应商]
    Catalog -->|手动/定时同步| ModelsDev[models.dev api.json]
    Data -->|EF Core + Npgsql| PG[(PostgreSQL)]
```

### 为什么首版不用微服务

- 请求日志、usage、余额和流水需要本地数据库事务，单进程最容易保证一致性。
- 单实例下内存限流和配置缓存足够，不需要 Redis。
- models.dev 同步是后台管理任务，不需要独立服务。
- 使用常规 .NET 11 发布，保留完整 EF Core、诊断和第三方库能力，不启用 Native AOT 或 trimming。

## 2. 技术栈

| 层 | 技术 | 用途 |
| --- | --- | --- |
| Runtime | .NET 11 / ASP.NET Core 11 | Minimal APIs、JWT、Rate Limiting、Health Checks |
| 发布 | 常规 .NET 11 发布 | 容器或进程部署，不启用 AOT/trimming |
| 代理 | YARP | HTTP 转发、连接管理、hop-by-hop 头处理、取消传播 |
| ORM | EF Core 11 + Npgsql EF Core Provider | 供应商、模型、目录快照、Key、账务 |
| 数据库 | PostgreSQL | 事务、JSONB 目录快照、numeric 金额、审计数据 |
| 目录 HTTP | `IHttpClientFactory` Typed Client | models.dev 下载、条件请求、超时和大小限制 |
| 前端 | React + TypeScript + Vite + Tailwind CSS | 同源管理 SPA |
| 前端建议库 | React Router、TanStack Query、React Hook Form + Zod | 路由、服务端状态、表单和校验 |
| 部署 | 反向代理 + RelayForge + PostgreSQL | TLS 终止、单实例运行、数据备份 |

具体 NuGet 版本在项目初始化时按兼容矩阵锁定，不使用浮动版本。

## 3. 代码组织

首版保持一个后端 Web 项目和独立前端项目，通过功能目录划分模块：

```text
RelayForge.slnx
├── src/
│   ├── RelayForge/
│   │   ├── Program.cs
│   │   ├── Gateway/          # 鉴权、公开模型路由、YARP、SSE usage 观察
│   │   ├── Catalog/          # models.dev 客户端、快照、兼容性判定和差异
│   │   ├── Providers/        # 供应商向导、凭据、供应商模型和能力覆盖
│   │   ├── Management/       # Key、账户、请求查询和仪表盘端点
│   │   ├── Billing/          # 销售价格快照、结算、充值、流水
│   │   ├── Data/             # DbContext、实体、查询和迁移
│   │   ├── Security/         # API Key、JWT、供应商凭据加密
│   │   ├── Contracts/        # API DTO 和目录 DTO
│   │   └── wwwroot/          # 前端发布产物，由构建复制
│   └── RelayForge.Web/       # React + TypeScript + Tailwind CSS
└── tests/
    ├── RelayForge.Tests/         # 单元、目录、数据库和 HTTP 集成测试
    └── RelayForge.ReleaseTests/  # 对正式发布制品的 smoke tests
```

规则：

- `Program.cs` 只做组合根和中间件编排，业务逻辑进入对应功能模块。
- `providers` 是已配置资源，`provider_models` 必须依附于供应商；不存在独立模型创建用例。
- 目录 DTO、业务实体和 API DTO 分离，models.dev 原始数据不直接泄漏到代理热路径。
- 代理模块不依赖 models.dev 客户端；它只读取本地已保存的供应商模型。
- 不先建通用 Repository 抽象；直接使用清晰的 EF Core 查询和应用服务。

## 4. models.dev 集成

### 4.1 数据来源与缓存

使用稳定版 `GET https://models.dev/api.json`，不使用实验 v2 作为首版依赖。后端 Catalog 模块负责：

1. 手动或定时发起同步，默认周期可配置为 24 小时。
2. 发送 `If-None-Match`；304 时只更新时间，不重复解析。
3. 限制下载大小、超时和 JSON 深度，校验必需字段和数据类型。
4. 计算 SHA-256 内容哈希，将完整有效 JSON 作为 JSONB 快照保存。
5. 新快照完整校验并写入成功后才切换 `is_current`；失败保留上一有效快照。
6. 管理查询和供应商向导只读取本地当前快照，前端不直接请求 models.dev。

### 4.2 供应商与模型映射

| models.dev 字段 | RelayForge 用途 |
| --- | --- |
| provider `id/name/doc` | 目录供应商标识、显示名和文档链接 |
| provider `api` | 预填 Base URL；缺失时要求管理员确认 |
| provider `npm` | 兼容性判断的输入之一，不作为唯一依据 |
| provider `env` | 凭据配置提示，不读取或保存对应环境变量值 |
| model `id/name` | 实际供应商模型 ID 和显示名 |
| `canonical_model_id` | 模型元数据归属，仅用于展示和未来聚合 |
| `modalities/capabilities` | 初始化能力，管理员可覆盖 |
| `limit` | 上下文和输出限制 |
| `cost` | 参考成本，USD/百万 token；不是自动销售价 |

兼容性适配器识别明确的 OpenAI、OpenAI-compatible 和 OpenAI 兼容网关条目，并结合 provider/model API endpoint 与协议 shape。无法确认的条目标为“需手动确认”；首版不为非 OpenAI 原生协议做转换。

### 4.3 供应商保存事务

管理端提交的是“供应商 + 选中模型”的聚合命令：

1. 重新读取当前目录快照，校验所选供应商和模型仍存在；自定义模型走显式手动参数。
2. 校验公开模型名全局唯一、URL 和认证配置、销售价格与币种。
3. 加密供应商凭据，创建 `providers`。
4. 为每个选中项创建 `provider_models`，保存实际模型 ID、默认公开名 `providerId/modelId`、目录元数据快照和能力。
5. 根据管理员确认创建初始销售价格版本；参考成本单独保存。
6. 写入审计日志并提交事务；任一步失败全部回滚。

保存后由网关使用本地 `provider_models`，不再访问 models.dev。

### 4.4 后续目录刷新

- 新增模型：在供应商详情显示“可添加”，不自动启用。
- 目录移除模型：显示“目录已移除”，已有模型继续按管理员配置运行。
- 能力/限制变化：显示差异，管理员选择是否应用到能力覆盖。
- 参考价格变化：只更新参考成本展示，不修改当前销售价或历史价格版本。
- 实时 `/models` 合并：可选调用供应商接口，标记“目录未收录/供应商未列出”；网络失败不阻塞使用目录清单。

## 5. 请求处理链路

### 5.1 `/v1/*` 代理请求

```mermaid
sequenceDiagram
    participant C as Client
    participant A as Gateway Auth
    participant R as Provider Model Router
    participant L as Admission / Rate Limit
    participant Y as YARP
    participant P as Provider API
    participant U as Usage Observer
    participant B as Billing
    participant D as PostgreSQL

    C->>A: 请求 + Bearer gateway key
    A->>D: 查询 Key、账户、供应商模型权限
    A-->>C: 401 / 403（失败时）
    A->>R: 已认证请求上下文
    R->>D: 按公开模型名读取 provider_model + provider
    R-->>C: 404 / 400（失败时）
    R->>L: Key + 账户 + 供应商模型上下文
    L->>L: 状态、过期、余额、额度、RPM、并发检查
    L-->>C: 429（失败时）
    L->>B: 创建 request_id，固定销售价格快照
    B->>D: 写入 started 请求记录
    L->>Y: provider + provider_model + 请求元数据
    Y->>P: 设置供应商认证并替换实际 model ID
    P-->>Y: 普通 JSON 或 SSE
    Y-->>U: 响应字节
    U-->>C: 立即透传
    U->>U: 提取普通 JSON / SSE usage
    U->>B: 最终状态与 usage
    B->>D: 事务写 usage、余额、Key 额度、ledger
```

处理顺序：

1. 先认证再解析公开模型，避免向未认证调用方泄露配置。
2. 请求体只读取 `model/stream` 等固定元数据，不反序列化任意 OpenAI 大对象。
3. 在访问供应商前完成所有准入检查并固定销售价格。
4. 先写 `started` 记录再访问供应商，进程崩溃后仍能发现未结算请求。
5. usage 观察与客户端转发并行，不能因账单解析阻塞 SSE。
6. 结算使用独立、短生命周期 DbContext 和事务，不把 DbContext 带入上游调用期间。

### 5.2 `/api/v1/*` 管理请求

```text
Forwarded Headers
  → Exception Handler / ProblemDetails
  → Routing
  → JWT Authentication
  → Admin Authorization
  → Rate Limiting
  → Minimal API Endpoint
  → Application Service
  → EF Core / PostgreSQL
```

### 5.3 路由约束

- `/v1`、`/api/v1`、`/health` 使用显式端点，SPA fallback 只处理非 API 的 GET 页面路径。
- API 的 404 必须返回 JSON，不能返回 `index.html`。
- 全局异常处理区分 OpenAI 兼容错误和管理端 ProblemDetails。
- 未实现端点返回 `unsupported_endpoint`，不能转发到任意供应商。

## 6. YARP 使用方式

### 6.1 Direct Forwarding

公开模型到供应商和实际模型的选择依赖请求体、Key 权限和数据库配置。首版使用 YARP `IHttpForwarder` / Direct Forwarding，而不是把动态供应商配置全部映射成 ReverseProxy `IConfigProvider`。

- 每次请求明确选择 Base URL、认证 Header 和实际模型 ID。
- 易于在转发前重写 `model`，并控制同一供应商的有限重试。
- 后台配置修改不需要生成复杂 YARP Route/Cluster。
- 仍复用 YARP 的 HTTP 转发、流复制和连接基础设施。

### 6.2 转发规则

- 删除客户端 `Authorization`、Cookie 和网关内部头，再设置供应商认证。
- 默认 Bearer；支持配置 `api-key`、`x-api-key` 等认证 Header，秘密额外 Header 也必须加密。
- Organization/Project 只能来自服务端供应商配置。
- 保留必要 OpenAI 请求头和客户端 `Idempotency-Key`（若提供），但不承诺网关去重。
- 只改写 JSON 顶层 `model` 字段；其他字段原样保留。
- 请求体在限制内缓冲以便解析和重试，默认上限建议 10 MiB，可配置。
- 不在网关层压缩响应，避免 SSE 被缓冲。
- 供应商状态码和错误正文尽量原样返回；网关自身错误使用 OpenAI 兼容结构。

### 6.3 重试与超时

- 仅连接失败、408、429、500/502/503/504 可重试。
- 不重试 400、401、403、404、409、422；401/403 同时标记供应商配置异常。
- 首版只在同一供应商、同一模型上最多再试一次，不切换供应商。
- 只有在响应状态和正文尚未提交给客户端时才能重试。
- 每次客户端请求最多两次 attempt，使用同一价格快照和 request_id。
- SSE 一旦开始向客户端写出，禁止重试。
- 连接超时、普通请求总超时、流式空闲超时分别配置。

## 7. EF Core 与数据访问

- 使用完整 EF Core/Npgsql 能力，允许按白名单组合管理列表筛选，不要求查询预编译。
- 代理热路径查询保持固定、可索引；管理报表使用投影和分页，避免加载无关实体。
- 动态排序必须映射到白名单，不能把用户输入直接拼成表达式或 SQL。
- 目录原始 JSON 使用 JSONB 保存；业务查询使用已保存的关系表，不在每次请求中解析 JSONB。
- 数据库迁移在 CI/部署阶段生成并执行，应用启动时检查版本但不自动修改 schema。
- 所有资金操作使用短事务、原子更新和唯一约束，不依赖进程内锁。

## 8. 配置、缓存与部署

### 8.1 配置分类

- 普通配置：监听地址、日志级别、超时、请求大小、目录同步周期、缓存 TTL。
- 秘密配置：供应商凭据加密主密钥、API Key HMAC pepper、JWT 签名密钥、管理员初始密码。
- 业务配置：目录快照、供应商、供应商模型、销售价格、账户和 Key 全部存 PostgreSQL。

生产秘密通过 Docker Secret、受保护环境文件或外部 Secret Store 注入，不写入 `appsettings.json` 或前端。

### 8.2 缓存

- Key 元数据、供应商和供应商模型可在单实例内短期缓存；后台修改后主动失效。
- 当前目录快照可在内存中缓存解析结果；新快照切换后整体替换。
- 余额、Key 已用额度和 ledger 不以缓存值作为扣费依据。
- 数据库不可用时不能放行无法确认状态的 Key；models.dev 不可用不影响已有代理。
- 首版只允许一个 Host 副本，避免内存限流、并发计数和缓存失效不一致。

### 8.3 部署

```text
Internet / LAN
     │ HTTPS
     ▼
Caddy / Nginx / 现有入口
     │ HTTP（受信内网）
     ▼
RelayForge .NET 11 ─── PostgreSQL
     │
     ├── 同源托管 React 静态文件
     └── 后台访问 models.dev（仅目录同步）
```

- 数据库迁移作为独立部署步骤，先备份，再迁移，最后启动新版本。
- PostgreSQL 每日备份并定期做恢复演练；账务数据不能只依赖容器卷。
- 加密主密钥和 JWT/HMAC 秘密与数据库备份分开保存。
- 提供 liveness 与 readiness；readiness 检查数据库和必要配置，不因 models.dev 或单个供应商短暂失败而杀死进程。
