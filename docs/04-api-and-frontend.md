# API 与前端设计

## 1. API 边界

| 前缀 | 调用方 | 认证 | 错误格式 |
| --- | --- | --- | --- |
| `/v1/*` | OpenAI SDK / API 调用方 | `Authorization: Bearer <gateway-key>` | OpenAI 兼容错误 |
| `/api/v1/*` | React 管理后台 | `Authorization: Bearer <admin-jwt>` | RFC ProblemDetails |
| `/health/*` | 部署和监控系统 | 无敏感信息，按网络层限制 | 简单健康状态 |

网关 Key 不能调用管理 API，管理员 JWT 不能代替网关 Key 消费模型。

## 2. OpenAI 兼容 API

### 2.1 端点

| 方法 | 路径 | 行为 |
| --- | --- | --- |
| POST | `/v1/chat/completions` | 普通/SSE 代理，按供应商模型能力计费 |
| POST | `/v1/responses` | 仅对声明支持的供应商模型开放 |
| POST | `/v1/embeddings` | 仅对声明支持的供应商模型开放 |
| GET | `/v1/models` | 返回当前 Key 可见且已启用的供应商模型 |
| 其他 | `/v1/*` | 返回 404 `unsupported_endpoint`，不转发 |

请求中的 `model` 是 `provider_models.public_name`，默认 `providerId/modelId`。网关只改写实际 model ID 和必要认证头，不修改其他业务参数。

`/v1/models` 的 `id` 返回公开模型名，`owned_by` 可返回供应商目录 ID 或自定义供应商标识；不返回 Base URL、凭据和内部成本。

### 2.2 网关错误结构

```json
{
  "error": {
    "message": "The API key has insufficient quota.",
    "type": "insufficient_quota",
    "param": null,
    "code": "insufficient_quota"
  }
}
```

| HTTP | code | 场景 |
| --- | --- | --- |
| 400 | `invalid_request` | JSON 无效、缺少 model、请求体超限 |
| 401 | `invalid_api_key` | Key 不存在、哈希不匹配、已吊销或已过期 |
| 403 | `permission_denied` | Key 无权访问模型、账户或供应商被禁用 |
| 404 | `model_not_found` | 公开模型不存在或对当前 Key 不可见 |
| 404 | `unsupported_endpoint` | 尚未支持的 OpenAI 端点 |
| 429 | `rate_limit_exceeded` | RPM 或并发限制，可返回 `Retry-After` |
| 429 | `insufficient_quota` | 余额不大于 0 或 Key 总额度已用完 |
| 502 | `provider_error` | 供应商连接或响应失败，且没有可透传错误 |
| 504 | `provider_timeout` | 供应商连接或响应超时 |

供应商已经返回的 OpenAI 兼容错误尽量保留其状态码和正文，同时添加 `X-RelayForge-Request-Id`。网关错误也返回该头。

### 2.3 响应头

- `X-RelayForge-Request-Id`：网关请求 ID。
- 首版不伪造供应商官方限流头。
- 不暴露供应商凭据、内部 Base URL、账户余额、参考成本或其他 Key 信息。

## 3. 管理 API

### 3.1 通用约定

- JSON 使用 `camelCase`，时间使用 RFC 3339 UTC。
- 列表使用 cursor pagination：`?limit=50&cursor=...`，`limit` 最大 100。
- 过滤和排序采用白名单；创建返回 201，无内容操作返回 204，冲突返回 409。
- 充值、调整等资金操作要求 `Idempotency-Key`。
- 所有写操作记录 audit log。
- 不提供 `POST /api/v1/models` 或独立模型路由创建端点；模型写入必须依附供应商命令。

### 3.2 认证

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/api/v1/auth/login` | 用户名密码登录，返回短期 JWT 和管理员信息 |
| GET | `/api/v1/auth/me` | 返回当前管理员 |
| POST | `/api/v1/auth/change-password` | 校验旧密码并修改，完成后重新登录 |

JWT 建议有效期 2 小时，首版不做 refresh token；前端只在内存保存 JWT。登录端点按 IP + 用户名限流。

### 3.3 models.dev 目录

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/v1/catalog/providers` | 本地目录供应商列表，支持兼容性和关键字筛选 |
| GET | `/api/v1/catalog/providers/{catalogProviderId}` | 目录供应商详情和预填 URL |
| GET | `/api/v1/catalog/providers/{catalogProviderId}/models` | 该供应商目录模型、能力和参考价 |
| POST | `/api/v1/catalog/refresh` | 手动同步；返回是否变更和新快照信息 |
| GET | `/api/v1/catalog/status` | 当前快照时间、哈希、上次同步结果 |

目录响应包含 `compatibility`：`openai`、`openai_compatible` 或 `manual_required`。前端默认展示前两类，其他类型需管理员明确确认。

### 3.4 供应商与供应商模型

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/v1/providers` | 已配置供应商列表 |
| POST | `/api/v1/providers/import` | 从目录导入：供应商 + 凭据 + 选中模型，一次事务保存 |
| POST | `/api/v1/providers` | 创建自定义供应商，请求中同时携带模型列表 |
| GET / PATCH | `/api/v1/providers/{id}` | 详情 / 修改名称、URL、状态和超时 |
| PUT | `/api/v1/providers/{id}/credential` | write-only 更新凭据和认证配置 |
| POST | `/api/v1/providers/{id}/test` | 手动测试连接 |
| GET | `/api/v1/providers/{id}/available-models` | 合并目录和可选实时 `/models` 清单 |
| GET / POST | `/api/v1/providers/{id}/models` | 已选模型列表 / 在该供应商下添加选中模型 |
| PATCH | `/api/v1/providers/{id}/models/{modelId}` | 修改公开名、能力覆盖和状态 |
| GET / POST | `/api/v1/providers/{id}/models/{modelId}/prices` | 销售价格历史 / 新价格版本 |
| POST | `/api/v1/providers/{id}/models/{modelId}/prices/{priceId}/close` | 关闭价格有效区间 |

目录导入请求示例：

```json
{
  "catalogProviderId": "example-provider",
  "name": "Example Provider",
  "baseUrl": "https://api.example.com/v1",
  "credential": "<write-only>",
  "selectedModels": [
    {
      "catalogModelId": "example-chat",
      "publicName": "example-provider/example-chat",
      "initializeSalePriceFromCatalog": true
    }
  ]
}
```

服务端根据当前目录快照重新读取模型元数据，不信任前端提交的成本和能力。自定义供应商请求使用相同的 `selectedModels` 结构，但显式提供 `providerModelId`、能力和销售价格。

供应商和模型默认禁用而非物理删除；存在历史请求时不能删除关联数据。

### 3.5 账户与 API Key

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET / POST | `/api/v1/billing-accounts` | 账户列表 / 创建 |
| GET / PATCH | `/api/v1/billing-accounts/{id}` | 详情 / 修改名称和状态 |
| POST | `/api/v1/billing-accounts/{id}/recharge` | 充值，写正数流水 |
| POST | `/api/v1/billing-accounts/{id}/adjustments` | 人工正/负调整，必须填写原因 |
| GET | `/api/v1/billing-accounts/{id}/ledger` | 账户流水 |
| GET / POST | `/api/v1/api-keys` | Key 列表 / 签发 |
| GET / PATCH | `/api/v1/api-keys/{id}` | 详情 / 修改供应商模型权限和限额 |
| POST | `/api/v1/api-keys/{id}/revoke` | 吊销 Key |

创建 Key 的响应只在当次包含 `secret`。任何后续查询都不返回 `secret` 或哈希。模型白名单选项按供应商分组展示。

### 3.6 请求、账单和仪表盘

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/v1/usage-requests` | 按时间、账户、Key、供应商、模型、状态筛选 |
| GET | `/api/v1/usage-requests/{id}` | 请求详情、价格快照、usage 和 attempts |
| GET | `/api/v1/ledger` | 全局流水查询 |
| GET | `/api/v1/dashboard/summary` | 请求、token、费用、成功率和目录异常概览 |
| GET | `/api/v1/dashboard/timeseries` | 按小时/天聚合趋势 |
| GET | `/api/v1/system/info` | 版本、构建信息和数据库 readiness，不返回秘密 |

`usage_missing` 和长期 pending 提供独立筛选值，避免漏账被成功请求统计掩盖。

## 4. React 前端

### 4.1 技术结构

```text
src/RelayForge.Web/src/
├── app/             # 路由、QueryClient、认证 Provider、全局错误边界
├── components/      # 表格、表单、Modal、金额/token/时间展示
├── features/
│   ├── auth/
│   ├── dashboard/
│   ├── api-keys/
│   ├── billing/
│   ├── catalog/         # 目录状态、供应商选择、模型选择
│   ├── providers/      # 添加向导、供应商详情、模型和价格
│   └── usage/
├── lib/             # API client、类型、格式化
└── main.tsx
```

- Tailwind CSS 负责统一样式，首版不引入大型组件库。
- TanStack Query 管理服务端状态、目录缓存、分页和失效。
- React Hook Form + Zod 负责供应商向导和表单校验；后端校验仍是最终边界。
- API client 统一附加 JWT 和 ProblemDetails 错误；401 清理内存令牌并回登录页。
- 金额、token 和时间统一格式化；目录参考价明确标记 USD/百万 token。

### 4.2 页面与关键交互

| 页面 | 路由 | 核心内容 |
| --- | --- | --- |
| 登录 | `/login` | 登录、错误提示、修改密码入口 |
| 仪表盘 | `/` | 请求/token/费用趋势、余额、异常 usage 和目录状态 |
| 供应商 | `/providers` | 已配置供应商、状态、模型数、连接测试 |
| 添加供应商 | `/providers/new` | 目录/自定义选择 → 连接配置 → 模型选择 → 确认保存 |
| 供应商详情 | `/providers/{id}` | 模型、公开名、能力、销售价格、目录差异 |
| API Keys | `/api-keys` | 签发、按供应商选择模型、权限限额、吊销 |
| 接入文档 | `/docs` | Base URL、SDK/curl 示例、已配置模型参数、能力和价格 |
| 计费账户 | `/billing/accounts` | 余额、充值、调整、状态 |
| 流水 | `/billing/ledger` | 全局或账户流水、关联 request_id |
| 请求明细 | `/usage` | 多维筛选、token、费用、耗时和 attempt 详情 |

没有独立“新增模型”页面。模型选择只出现在添加供应商向导或某个供应商详情中。

### 4.3 添加供应商向导

**步骤 1：选择来源**

- “从 models.dev 添加”：搜索目录供应商，显示兼容性、文档和模型数。
- “自定义 OpenAI 兼容”：手动输入名称和 Base URL。

**步骤 2：配置连接**

- Base URL 从目录预填但可修改；凭据输入框只写。
- 显示目录 `env` 名称作为提示，不声称已读取环境变量。
- 可选择测试连接；测试失败不阻止管理员明确保存为禁用配置。

**步骤 3：选择模型**

- 默认读取本地 models.dev 快照中该供应商的模型。
- 显示能力、模态、上下文、输出限制和参考价。
- 可点击“合并供应商实时模型”，标记目录与实时清单差异。
- 自定义模型直接在此步骤添加，至少需要实际模型 ID 和公开名。

**步骤 4：确认并保存**

- 默认公开名 `providerId/modelId`，允许修改并检查全局唯一。
- 参考价可一键复制到销售价，也可手动填写；明确提示不会自动跟随目录调价。
- 提交期间防止重复点击；成功后进入供应商详情并提示已启用的模型数量。

### 4.4 目录刷新与危险操作

- 目录刷新只显示差异，管理员逐项应用；不自动启用新模型或覆盖销售价。
- 创建 Key 使用一次性展示对话框，不使用浏览器持久存储保存完整 Key。
- 吊销 Key、禁用供应商/模型、关闭价格均二次确认并展示影响范围。
- 充值和调整使用 Idempotency-Key 防双击和网络重试。

### 4.5 同源托管

- 前端静态文件由 RelayForge 同源托管，浏览器只访问同源 `/api/v1`。
- `index.html` 禁止长期缓存，带内容哈希的 JS/CSS 可长期缓存。
- API 路径不参与 SPA fallback；配置 CSP 和基础安全响应头。
- models.dev 请求只由后端发起，避免浏览器跨域、泄露内部配置和运行时依赖。

## 5. 典型流程

### 5.1 从目录添加供应商

1. 管理员打开“添加供应商”，选择 models.dev 中的兼容供应商。
2. 确认预填 Base URL，填写凭据并测试连接。
3. 系统展示该供应商模型，管理员勾选一个或多个。
4. 确认公开名和销售价格，一次提交 `providers/import`。
5. 后端在同一事务保存供应商、模型和价格，返回详情。

### 5.2 客户端接入

1. 管理员创建计费账户并充值。
2. 管理员在已配置供应商下确认模型和销售价格。
3. 管理员签发绑定供应商模型白名单的 Key。
4. 调用方设置 OpenAI SDK：`base_url = https://relay.example.com/v1`，`api_key = <gateway-key>`。
5. 调用方通过响应头 request_id 在后台定位供应商、费用和问题。

### 5.3 供应商故障

1. 网关在响应提交前遇到可重试错误。
2. 在同一供应商、同一模型上创建第二条 attempt。
3. 成功后只返回第二次完整响应，并按同一销售价格快照结算一次。
4. 后台展示两次 attempt；首版不自动切换其他供应商。

### 5.4 usage 缺失补账

1. 请求显示 `usage_missing`，不生成普通扣费流水。
2. 管理员根据供应商 request_id 到对应供应商控制台核查。
3. 管理员创建带 request_id/reference 的调整流水补账。
4. 原请求保留缺失状态，调整流水保留操作者和原因，不篡改历史 usage。
