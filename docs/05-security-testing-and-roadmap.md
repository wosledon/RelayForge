# 安全、测试与实施计划

## 1. 安全设计

### 1.1 秘密与密钥

| 秘密 | 保存方式 | 使用方式 |
| --- | --- | --- |
| 网关 API Key | 数据库只存 HMAC-SHA256 哈希 | 创建时展示一次；验证使用固定时间比较 |
| 供应商凭据 | AES-GCM 加密后存数据库 | 仅 Gateway 在转发时解密到短期内存 |
| 供应商额外秘密 Header | 整体 AES-GCM 加密 | 按供应商配置注入，不进入日志 |
| 凭据加密主密钥 | Docker Secret / 外部 Secret Store | 不写入数据库、配置仓库或前端 |
| API Key HMAC pepper | 独立 Secret | 与数据库备份分离 |
| JWT 签名密钥 | 独立 Secret | 只签发和验证管理 JWT |
| 管理员密码 | PBKDF2 哈希，含独立 salt 和参数 | 登录限流，首次登录后修改 bootstrap 密码 |

- AES-GCM 每次加密使用唯一随机 nonce，并保存主密钥版本。
- 日志、异常、审计和请求详情统一做秘密脱敏。
- 主密钥轮换先支持“新版本加密写入 + 按版本解密读取”，再提供后台批量重加密。
- 不在前端使用 localStorage 保存 JWT 或网关 Key；首版 JWT 仅存在内存。

### 1.2 认证与授权

- `/v1` 每次检查 Key 状态、过期、账户状态、供应商状态、模型白名单、余额和额度。
- `/api/v1` 只接受管理员 JWT，校验签名、issuer、audience、exp 和 nbf。
- 管理写操作在端点边界要求管理员授权，业务服务验证供应商和模型的归属关系。
- 登录、创建 Key、充值、目录刷新、供应商测试等敏感端点单独限流。
- 禁用/吊销后主动清理配置缓存；不能等待长 TTL 才生效。

### 1.3 网络安全、SSRF 与目录信任

- 公网或局域网入口必须使用 HTTPS；Host 只信任受信反向代理。
- 供应商 Base URL 默认只允许 HTTPS，重定向关闭或逐跳校验。
- 默认阻止 link-local、云 metadata 地址和未明确允许的本地地址；开发环境可显式放开。
- Base URL 只能由管理员配置，普通 API Key 不能指定任意上游 URL。
- models.dev 同步使用固定 HTTPS 源、独立 HttpClient、超时、响应大小和 JSON 深度限制。
- 目录内容视为不可信元数据：不能包含可执行配置，不能自动启用供应商或模型，不能自动修改销售价。
- 保存供应商时由服务端重新读取并校验目录模型，不能信任前端提交的能力、成本或 URL。
- 限制请求体、Header、SSE 单事件大小和响应观察缓存，防止内存耗尽。
- 同源部署，不启用宽泛 CORS；静态前端配置基础安全响应头。

### 1.4 审计与隐私

- 默认不保存 prompt、响应正文、文件内容或完整工具调用参数。
- 如未来增加正文调试日志，必须默认关闭、短期保留、显式授权并支持脱敏。
- 审计记录包含目录刷新、供应商/模型/价格修改、Key、资金等操作，但不记录秘密值。
- 数据库备份按敏感数据保护；恢复演练同时验证加密主密钥可用性。

## 2. 可观测性

### 2.1 结构化日志

每次代理请求至少记录：

```text
request_id、key_id、account_id、endpoint、public_model、
provider_id、provider_model_id、provider_request_id、attempt_no、
status、http_status、duration_ms、first_token_ms、
input_tokens、output_tokens、cost、billing_status、error_code
```

目录同步记录快照哈希、耗时、是否变更、供应商/模型数量和失败原因；不记录目录之外的秘密。

禁止记录 Authorization、Cookie、完整 Key、供应商凭据、prompt 和响应正文。

### 2.2 指标

使用 `System.Diagnostics.Metrics` 或 OpenTelemetry，至少覆盖：

- 请求总数、成功率、供应商错误率、延迟和首 token 延迟。
- 当前并发、限流拒绝数、余额/额度拒绝数。
- 输入/输出 token、销售费用、usage_missing 数、长期 pending 数。
- 供应商重试、连接失败和不健康状态。
- 数据库连接、事务失败和结算失败。
- models.dev 最近同步时间、失败次数和当前目录供应商/模型数。

指标标签不得包含 request_id、Key、公开模型名或用户输入等高基数字段；供应商维度使用受控 ID。

### 2.3 健康检查

- `/health/live`：进程存活，不访问外部依赖。
- `/health/ready`：数据库可连接、关键秘密和迁移版本满足要求。
- models.dev 或单个供应商短暂不可用只影响目录同步或相关代理请求，不导致 liveness 失败。
- 健康响应不返回连接字符串、秘密或详细内部异常。

## 3. 测试策略

### 3.1 单元测试

- API Key 生成、解析、HMAC 验证和固定时间比较路径。
- 公开模型名生成、全局唯一、供应商模型白名单和有限重试条件。
- models.dev 兼容性判定、目录 DTO 映射、参考成本解析和差异计算。
- 销售价格公式、缓存 token、reasoning token、舍入和价格快照。
- SSE 任意字节分片、CRLF、注释、多行 data、`[DONE]`、usage chunk 过滤。
- Responses 最终 usage、不同供应商 usage adapter、usage 缺失和非法 token。
- 客户端取消、供应商超时和流开始后的禁止重试。

### 3.2 数据库集成测试

使用真实 PostgreSQL 容器，不使用 EF InMemory 代替：

- EF migrations 从空库和上一版本升级。
- 供应商导入事务全部成功或全部回滚，不存在无供应商的孤立模型。
- `(provider_id, provider_model_id)` 和公开模型名唯一约束。
- 并发结算时余额和 quota_used 正确，无丢失更新。
- 同一 request_id 重复结算只有一笔 charge。
- 充值和调整的 Idempotency-Key 行为。
- ledger 与账户余额对账；销售价格区间重叠被拒绝。
- 坏目录快照不会替换当前有效快照。

### 3.3 HTTP 与目录集成测试

使用可控的 models.dev fake server 和多个供应商 fake server：

- 目录 200、304、超时、超大响应、非法 JSON 和缺少字段。
- 从目录选择供应商 → 加载模型 → 勾选 → 一次保存的完整 API 流程。
- 自定义供应商在同一流程中手动添加模型。
- models.dev 故障时已有代理、鉴权和计费不受影响。
- OpenAI SDK 请求兼容、认证 Header 替换和实际 model ID 改写。
- 普通、SSE、Embeddings、Responses 和 `/v1/models`。
- 不同供应商对 `stream_options` 的支持差异和 usage 缺失。
- JWT 与网关 Key 隔离、秘密不回显、API 404 不返回 SPA HTML。

### 3.4 发布制品测试

1. CI 执行正式配置的 `dotnet publish`，不启用 Native AOT 或 trimming。
2. 在干净容器启动发布制品，连接真实 PostgreSQL。
3. 跑通目录导入、自定义供应商、签发 Key、充值、普通/流式代理、扣费和流水查询。
4. 执行上游取消、重试、数据库重启、models.dev 断网和秘密错误配置场景。
5. 验证数据库迁移、健康检查和静态前端托管。
6. 只有全部通过才生成正式发布制品。

### 3.5 前端测试

- 供应商向导步骤、目录模型筛选、自定义模型和表单校验。
- 参考价带入销售价必须确认，目录刷新不自动覆盖价格。
- 创建 Key 的一次性 secret 展示和清理。
- 充值防重复提交、401 登录失效、危险操作确认。
- Playwright 覆盖“登录 → 添加供应商并选模型 → 签发 → 充值 → 调用 → 查账”。

## 4. 实施里程碑

### M0：工程基础

- 锁定 .NET/EF/Npgsql/YARP 版本。
- 建立 Host、DbContext、迁移、日志、健康检查、错误规范和 CI。
- 使用常规 .NET 11 发布，不引入 AOT 或 trimming 约束。

### M1：目录与供应商配置

- 完成 models.dev Typed Client、快照、条件请求和差异计算。
- 完成供应商优先的后端聚合保存事务。
- 完成自定义供应商、凭据加密、供应商模型和能力覆盖。
- 验证目录故障不影响已保存配置。

### M2：代理主链路

- 完成公开模型路由、YARP Direct Forwarding 和认证 Header 适配。
- 完成 Chat Completions、Responses、Embeddings、models。
- 完成 request_id、attempts、超时、取消和同一供应商有限重试。
- 完成普通及流式 usage 观察和供应商差异 adapter。

### M3：Key、账户与账务

- 完成单管理员 JWT、API Key 签发/吊销和供应商模型白名单。
- 完成计费账户、RPM、并发、余额和额度准入。
- 完成销售价格版本、价格快照、原子结算、ledger 和幂等。
- 完成 pending 恢复扫描、usage_missing 和对账查询。

### M4：React 管理后台

- 完成登录、仪表盘、供应商目录和添加向导。
- 完成供应商详情中的模型/价格管理、Key、账户、请求和流水。
- 完成同源静态托管、表单校验、错误处理和危险操作确认。
- 跑通端到端主流程。

### M5：发布与加固

- 完成真实 PostgreSQL、目录和供应商集成测试及发布制品测试。
- 完成备份恢复演练、部署脚本和 secrets 示例。
- 建立性能基线，修复安全和协议兼容问题。
- 编写运行手册：迁移、回滚、目录故障、Key/主密钥轮换和漏账处理。

## 5. 发布验收清单

- [ ] 从 models.dev 添加供应商并选择模型的流程通过，无需预先创建模型。
- [ ] 自定义 OpenAI 兼容供应商可以在同一向导中配置模型。
- [ ] models.dev 故障或坏快照不影响已有代理和账务。
- [ ] OpenAI SDK 的普通、流式、Responses 和 Embeddings 场景通过。
- [ ] SSE 不被网关完整缓冲，客户端取消能传播到供应商。
- [ ] Key 明文和供应商凭据不出现在任何查询、日志和审计中。
- [ ] 销售价格快照、金额精度、缓存 token 和 reasoning token 计费正确。
- [ ] 目录参考价不会未经确认覆盖销售价。
- [ ] 重复结算、双击充值和网络重试不会重复入账。
- [ ] usage_missing、pending 和负余额在后台可见并可处理。
- [ ] 管理端与代理端认证隔离，未授权请求不能泄露配置。
- [ ] 真实 PostgreSQL 集成测试和常规 .NET 11 发布制品测试通过。
- [ ] 数据库备份、加密主密钥备份和恢复演练完成。

## 6. 官方参考

- [models.dev API 与数据格式](https://github.com/anomalyco/models.dev/blob/dev/README.md)
- [models.dev api.json](https://models.dev/api.json)
- [YARP 文档](https://microsoft.github.io/reverse-proxy/)
- [YARP Direct Forwarding](https://microsoft.github.io/reverse-proxy/articles/direct-forwarding.html)
- [EF Core 文档](https://learn.microsoft.com/en-us/ef/core/)
- [Npgsql 文档](https://www.npgsql.org/doc/index.html)
- [OpenAI API Reference](https://platform.openai.com/docs/api-reference)
