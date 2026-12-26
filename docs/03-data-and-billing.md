# 数据模型与计费

## 1. 数据约定

- 主键使用应用生成的 UUID；时间统一使用 PostgreSQL `timestamptz`，服务端按 UTC 处理。
- 金额和单价使用 `numeric(20,8)`，.NET 侧使用 `decimal`，禁止 `double`。
- token 数使用 `bigint`；时间、状态和错误码不使用浮点数。
- 账务流水不物理修改、不删除；错误通过反向调整流水修复。
- 请求表不保存 prompt、响应正文、完整 Authorization 或任何凭据明文。
- 目录原始元数据与已确认业务配置分离，models.dev 刷新不能直接覆盖业务配置。

## 2. 实体关系

```mermaid
erDiagram
    CATALOG_SNAPSHOTS ||--o{ PROVIDERS : sourced_from
    CATALOG_SNAPSHOTS ||--o{ PROVIDER_MODELS : metadata_from
    PROVIDERS ||--o{ PROVIDER_MODELS : offers
    PROVIDER_MODELS ||--o{ PROVIDER_MODEL_PRICES : priced_by
    PROVIDER_MODELS ||--o{ API_KEY_MODELS : permitted
    API_KEYS ||--o{ API_KEY_MODELS : grants
    BILLING_ACCOUNTS ||--o{ API_KEYS : owns
    BILLING_ACCOUNTS ||--o{ LEDGER_ENTRIES : has
    API_KEYS ||--o{ USAGE_REQUESTS : makes
    PROVIDERS ||--o{ USAGE_REQUESTS : serves
    PROVIDER_MODELS ||--o{ USAGE_REQUESTS : consumed
    USAGE_REQUESTS ||--o{ REQUEST_ATTEMPTS : attempts
    USAGE_REQUESTS ||--o| LEDGER_ENTRIES : charge
    ADMIN_USERS ||--o{ AUDIT_LOGS : performs
```

核心约束：`provider_models.provider_id` 必填，公开模型名属于供应商模型。没有独立 `models` 或 `model_routes` 表，也不存在先建模型再绑定供应商的写入路径。

## 3. 表设计

### 3.1 `catalog_snapshots`

保存 models.dev 稳定版目录的有效快照。

| 字段 | 类型/约束 | 说明 |
| --- | --- | --- |
| `id` | uuid PK | 快照 ID |
| `source_url` | text | 固定为受信 models.dev API 地址 |
| `etag` | text null | 用于下次条件请求 |
| `content_hash` | char(64) | 原始响应 SHA-256 |
| `payload_json` | jsonb | 完整目录，仅用于管理和差异比较 |
| `fetched_at` | timestamptz | 获取时间 |
| `is_current` | boolean | 当前有效快照；只允许一条 |
| `created_at` | timestamptz | 入库时间 |

同步先写候选快照并完整校验，再切换当前标记。下载、解析或校验失败不改变当前快照。

### 3.2 `admin_users`

| 字段 | 类型/约束 | 说明 |
| --- | --- | --- |
| `id` | uuid PK | 管理员 ID |
| `username` | varchar(64) unique | 登录名 |
| `password_hash` | text | PBKDF2 哈希，包含算法、参数和 salt |
| `enabled` | boolean | 是否允许登录 |
| `last_login_at` | timestamptz null | 最近登录时间 |
| `created_at` / `updated_at` | timestamptz | 审计时间 |

单管理员，不提供公开注册。bootstrap 密码首次登录后必须修改。

### 3.3 `providers`

已配置的 OpenAI 兼容供应商，不是 models.dev 目录条目的实时镜像。

| 字段 | 类型/约束 | 说明 |
| --- | --- | --- |
| `id` | uuid PK | 配置供应商 ID，保存后保持不变 |
| `source` | varchar(16) | `models_dev` / `custom` |
| `catalog_provider_id` | varchar(128) null | models.dev provider ID |
| `catalog_snapshot_id` | uuid null FK | 创建时使用的目录快照 |
| `name` | varchar(128) | 显示名 |
| `base_url` | text | OpenAI 兼容 Base URL，路径规则统一 |
| `auth_header_name` | varchar(64) | 默认 `Authorization`，可配置 `api-key` 等 |
| `auth_scheme` | varchar(32) null | 默认 `Bearer`，无前缀时为空 |
| `encrypted_credential` | bytea | AES-GCM 加密的供应商凭据 |
| `credential_nonce` | bytea | 每次加密的唯一随机 nonce |
| `credential_key_version` | integer | 加密主密钥版本 |
| `encrypted_extra_headers` | bytea null | 含秘密的额外 Header，整体加密 |
| `organization` / `project` | text null | 可选 OpenAI 风格配置 |
| `status` | varchar(16) | `active` / `disabled` / `unhealthy` |
| `connect_timeout_ms` | integer | 连接超时 |
| `response_timeout_ms` | integer | 普通响应或流式空闲超时 |
| `max_concurrent_requests` | integer null | 供应商并发限制 |
| `created_at` / `updated_at` | timestamptz | 审计时间 |

读取 DTO 只包含 `has_credential` 和掩码。修改 Base URL、认证 Header 或凭据需要管理员权限并写审计日志。

### 3.4 `provider_models`

在保存供应商时创建和选择的模型配置。

| 字段 | 类型/约束 | 说明 |
| --- | --- | --- |
| `id` | uuid PK | 供应商模型 ID |
| `provider_id` | uuid FK | 所属供应商，必填 |
| `provider_model_id` | varchar(512) | 实际发给供应商的 model ID |
| `public_name` | varchar(512) unique | 客户端请求名，默认 `providerId/providerModelId` |
| `display_name` | varchar(256) | 显示名 |
| `source` | varchar(16) | `models_dev` / `provider_api` / `custom` |
| `catalog_snapshot_id` | uuid null FK | 导入时的目录快照 |
| `canonical_model_id` | varchar(512) null | models.dev 规范模型元数据 ID |
| `metadata_json` | jsonb null | 导入时的能力、模态、限制等元数据快照 |
| `reference_cost_json` | jsonb null | 目录参考成本，USD/百万 token |
| `supports_chat` | boolean | 是否允许 Chat Completions |
| `supports_responses` | boolean | 是否允许 Responses |
| `supports_embeddings` | boolean | 是否允许 Embeddings |
| `supports_stream_usage` | boolean | 是否可注入/读取流式 usage |
| `capabilities_json` | jsonb | 当前生效能力，可由管理员覆盖 |
| `context_window` | integer null | 当前上下文限制 |
| `max_input_tokens` | integer null | 当前输入限制 |
| `max_output_tokens` | integer null | 当前输出限制 |
| `status` | varchar(16) | `active` / `disabled` / `catalog_removed` |
| `created_at` / `updated_at` | timestamptz | 审计时间 |

`(provider_id, provider_model_id)` 唯一。目录中移除模型时只改变展示状态，不删除已有配置；有历史请求时不允许物理删除。

`capabilities_json` 保存工具调用、推理、结构化输出、模态等信息；代理路由使用明确的 `supports_*` 列，避免每次请求解析 JSONB。

### 3.5 `provider_model_prices`

实际向 RelayForge 计费账户收取的销售价格版本，与目录参考成本分离。

| 字段 | 类型/约束 | 说明 |
| --- | --- | --- |
| `id` | uuid PK | 销售价格版本 ID |
| `provider_model_id` | uuid FK | 供应商模型 |
| `currency` | char(3) | 首版建议统一 USD，不做隐式换汇 |
| `input_per_million` | numeric(20,8) | 普通输入 token 销售单价 |
| `cached_input_per_million` | numeric(20,8) null | 缓存输入销售单价；空时按普通输入价 |
| `output_per_million` | numeric(20,8) | 输出 token 销售单价 |
| `effective_from` | timestamptz | 生效起点，包含 |
| `effective_to` | timestamptz null | 生效终点，不包含 |
| `created_at` | timestamptz | 创建时间 |

同一供应商模型、币种的有效区间不能重叠。修改销售价通过关闭旧版本并创建新版本完成。models.dev 的 `cost.input/output/cache_read/cache_write/reasoning` 只保存在参考成本中，可在管理员确认后用于初始化以上字段。

### 3.6 `billing_accounts`

| 字段 | 类型/约束 | 说明 |
| --- | --- | --- |
| `id` | uuid PK | 计费账户 ID |
| `name` | varchar(128) | 账户显示名 |
| `currency` | char(3) | 账户币种，必须和模型销售价一致 |
| `balance` | numeric(20,8) | 当前余额；扣费后允许为负 |
| `status` | varchar(16) | `active` / `disabled` |
| `version` | bigint | 每次余额变动递增 |
| `created_at` / `updated_at` | timestamptz | 审计时间 |

首版建议系统统一 USD，避免目录价、账户币种和销售价之间出现隐式汇率问题。

### 3.7 `api_keys` 与 `api_key_models`

`api_keys` 保存：`id/account_id/name/key_prefix/secret_hash/last_four/status/expires_at/rpm_limit/max_concurrent_requests/quota_limit/quota_used/last_used_at/revoked_at/created_at/updated_at`。

- 完整 Key 格式为 `rf_<key_id>.<base64url_secret>`，只展示一次。
- `secret_hash = HMAC-SHA256(pepper, secret)`，验证使用固定时间比较。
- `quota_used` 与账户余额在同笔结算事务中更新。
- `api_key_models` 使用 `(api_key_id, provider_model_id)` 联合主键，显式绑定供应商模型白名单。
- 禁用供应商或供应商模型后，即使 Key 白名单仍存在也不能调用。

### 3.8 `usage_requests`

一条记录对应一次客户端请求，不因供应商重试而重复创建。

| 字段组 | 主要字段 | 说明 |
| --- | --- | --- |
| 关联 | `id`、`account_id`、`api_key_id`、`provider_id`、`provider_model_id` | request_id 即主键 |
| 请求 | `endpoint`、`public_model_name`、`provider_model_id_snapshot`、`is_stream` | 不保存正文 |
| 状态 | `status`、`http_status`、`error_code` | `started/succeeded/provider_failed/client_cancelled/gateway_failed` |
| 上游 | `provider_request_id` | 最终 attempt 的供应商请求 ID |
| usage | `input_tokens`、`cached_input_tokens`、`output_tokens`、`reasoning_tokens`、`total_tokens` | 缺失时保持 null |
| 销售价格快照 | `currency`、三个 `*_per_million` 快照、`price_id` | 防止改价影响历史 |
| 账单 | `cost_amount`、`billing_status`、`usage_source`、`billed_at` | `pending/billed/no_charge/usage_missing` |
| 时间 | `started_at`、`first_token_at`、`completed_at`、`duration_ms` | 首 token 和总耗时 |

索引至少覆盖 `started_at`、`(account_id, started_at)`、`(api_key_id, started_at)`、`(provider_id, started_at)`、`(provider_model_id, started_at)`、`(billing_status, started_at)` 和 `provider_request_id`。

### 3.9 `request_attempts`

记录每次实际供应商尝试：`id`、`request_id`、`attempt_no`、`provider_id`、`provider_model_id`、`started_at`、`completed_at`、`http_status`、`error_code`、`provider_request_id` 和 `duration_ms`。

首版重试不切换供应商。attempt 用于诊断；对调用方只按最终成功响应结算一次，不把失败重试重复计费。

### 3.10 `ledger_entries`

| 字段 | 类型/约束 | 说明 |
| --- | --- | --- |
| `id` | uuid PK | 流水 ID |
| `account_id` | uuid FK | 账户 |
| `request_id` | uuid null FK | 普通扣费关联请求 |
| `entry_type` | varchar(16) | `recharge` / `charge` / `adjustment` / `refund` |
| `amount` | numeric(20,8) | 正数增加余额，负数减少余额 |
| `balance_after` | numeric(20,8) | 本事务更新后的余额 |
| `currency` | char(3) | 币种 |
| `idempotency_key` | text null unique | 充值、调整防重 |
| `reference` | text null | 外部凭证或备注 |
| `created_by` | uuid null | 管理员；系统扣费为空 |
| `created_at` | timestamptz | 入账时间 |

对 `request_id` 建立仅针对 `charge` 的唯一索引，从数据库层保证一个请求最多一笔普通扣费。

### 3.11 `audit_logs`

记录目录刷新、供应商和模型配置、价格版本、Key 签发/吊销、充值、调整等操作。包含操作者、动作、目标、时间、来源 IP、结果和脱敏摘要，不保存秘密明文。

## 4. 计费公式

设：

- `I` = 输入 token 总数；若供应商定义其包含缓存输入，则先按该定义归一化。
- `C` = 缓存输入 token 数，且 `0 <= C <= I`。
- `O` = 输出 token 总数。
- `Pi`、`Pc`、`Po` = 每百万 token 的普通输入、缓存输入、输出销售单价。

```text
cost = ((I - C) × Pi + C × Pc + O × Po) / 1,000,000
```

规则：

1. `Pc` 未配置时使用 `Pi`。
2. reasoning token 若已包含在 `O` 中，只记录、不重复收费；按供应商 usage 定义归一化。
3. 销售价格、币种和公式版本在请求开始时快照；目录参考价不参与客户扣费公式。
4. 中间计算不舍入，最终按 `numeric(20,8)` 舍入一次，使用 `MidpointRounding.ToEven`。
5. token 为负数、`C > I`、价格缺失或币种不一致时不得静默按 0 收费，应标记异常并进入人工处理。
6. 首版只按 token 计费；按张、按秒、按字符或特殊上下文阶梯价的模型，在计费能力支持前不得启用。

## 5. 请求与结算状态机

```mermaid
stateDiagram-v2
    [*] --> started: 通过准入并写入请求
    started --> succeeded: 供应商响应完整结束
    started --> provider_failed: 供应商失败且未获得可用响应
    started --> client_cancelled: 客户端断开
    started --> gateway_failed: 网关异常

    state succeeded {
        [*] --> pending
        pending --> billed: usage 有效且事务提交
        pending --> usage_missing: usage 缺失或无法解析
    }

    provider_failed --> no_charge: 未向客户提供成功结果
    client_cancelled --> usage_missing: 无最终 usage
    gateway_failed --> usage_missing: 已消费上游但无法确认 usage
```

- 上游明确失败且没有成功响应：`no_charge`，不生成扣费流水。
- 成功响应且 usage 有效：`billed`。
- 成功但 usage 缺失：`usage_missing`，费用 0，等待人工核查。
- 客户端断开但已经收到最终 usage：仍按实际 usage 结算。
- 进程崩溃遗留的 `started/pending` 请求由后台恢复任务扫描；不能盲目按 0 token 结算，也不能自动重复请求上游。

## 6. usage 获取与供应商差异

### 6.1 Chat Completions 流式响应

- 只有供应商模型声明支持时才注入 `stream_options.include_usage = true`；不能假设所有兼容供应商都接受该字段。
- 客户端原本要求 include_usage 时正常转发最终 usage chunk；未要求时，网关可观察并消费 usage-only chunk，不额外插入客户端流。
- 使用增量 UTF-8/SSE 解析器处理任意 TCP 分片、CRLF、注释和多行 `data:`。
- 每收到上游字节立即写客户端并 flush；usage 解析失败不能截断正常响应。
- `[DONE]` 只作为流结束标记，不作为 usage 来源。
- 供应商始终不返回 usage 时标记 `usage_missing`，不得用 content 长度伪造精确 token。

### 6.2 Responses 流式响应

- 仅对声明支持 Responses 的供应商模型开放。
- 从 `response.completed` 等包含最终 response.usage 的事件中提取 usage。
- 不在每个 delta 上累加输出 token，保留事件原样转发。

### 6.3 普通 JSON 响应

- 从响应的 `usage` 字段提取，兼容 Chat Completions、Responses 和 Embeddings 的常见字段差异。
- 供应商字段差异通过显式 usage adapter 归一化，不能靠反射遍历任意 JSON 猜 token。
- 使用有界缓存；超过阈值时停止缓存并标记 usage 风险，避免大响应造成无限内存增长。
- 代理响应正文不写入数据库或日志。

## 7. 原子结算与幂等

结算在一个短数据库事务中完成：

1. 根据 request_id 检查请求和既有 charge 流水；已结算则直接返回。
2. 校验最终状态、usage 和销售价格快照。
3. 写入 usage、费用和 `billed` 状态。
4. 对 `billing_accounts` 执行原子 `balance = balance - cost`、`version = version + 1`，通过 `RETURNING` 获得 `balance_after`。
5. 对对应 Key 执行 `quota_used = quota_used + cost`。
6. 插入负数 `charge` 流水，写入 `balance_after`。
7. 提交事务；任一步失败全部回滚。

并发安全依赖数据库原子更新和唯一约束，而不是进程内锁。账户余额更新不需要先读后写；多请求同时结算时由 PostgreSQL 串行化同一行的更新。

充值和人工调整使用独立事务，并支持管理端 `Idempotency-Key`。客户端重试导致的“供应商已经执行但客户端没有收到响应”不属于可自动识别的重复请求，首版不做请求结果重放。

## 8. 对账与保留

- 每日核对：`sum(ledger.amount)` 与账户余额变动一致；每笔 charge 都有对应 usage；billed 请求都有 charge。
- 检查长期 `started/pending`、`usage_missing`、销售价格区间重叠和负余额账户。
- 定期检查目录参考成本与销售价差异，但只提示，不自动调价。
- ledger 和销售价格版本永久保留；usage 明细建议至少保留 180 天，之后可归档。
- 目录快照可保留最近若干版本用于差异和回滚；不必永久保留所有重复内容。
- 应用运行日志建议保留 30 天；不通过清理流水来减少存储。
