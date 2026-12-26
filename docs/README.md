# RelayForge 设计文档

> 状态：首版实现中，设计已同步到代码
> 日期：2026-12-26
> 范围：自用、多供应商 OpenAI 兼容网关。实现、运行和验证说明见根目录 [README.md](../README.md)。

## 1. 目标

RelayForge 用一个轻量服务完成以下工作：

- 向客户端提供统一的 OpenAI 兼容 API，代理到多个 OpenAI 兼容供应商。
- 使用 [models.dev](https://models.dev/) 目录快速添加供应商及其模型、能力和参考价格。
- 统一签发、禁用和限额网关 API Key，客户端不接触供应商凭据。
- 按实际 token usage 和销售价格记账，提供余额、流水和请求明细。
- 通过 React 管理后台维护供应商、模型、价格、Key 和账单。
- 使用常规 .NET 11 发布，保持单实例、单进程、易备份和易部署，不启用 Native AOT。

## 2. 核心操作流程

供应商是配置入口，模型必须依附于供应商：

1. 管理员从 models.dev 目录选择供应商，或选择自定义 OpenAI 兼容供应商。
2. 确认 Base URL、认证方式并填写供应商凭据。
3. 系统读取该供应商在 models.dev 中的模型列表；可补充调用其 `/models` 接口获取实时清单。
4. 管理员勾选需要的模型，确认公开模型名、能力和销售价格。
5. 一次保存同时写入供应商、选中的供应商模型和价格版本。

不提供“先创建独立模型，再绑定供应商”的流程。公开模型名默认是 `providerId/modelId`，由系统在保存供应商模型时生成。

## 3. 推荐方案摘要

| 项目 | 默认决策 |
| --- | --- |
| 部署形态 | 单实例模块化单体；一个 PostgreSQL；暂不引入 Redis、消息队列和微服务 |
| 后端 | .NET 11、ASP.NET Core Minimal APIs、YARP Direct Forwarding |
| 数据访问 | EF Core + Npgsql；迁移在部署阶段单独执行 |
| 供应商目录 | models.dev 稳定版 `api.json`；后端定时/手动同步并保存快照，代理请求不依赖目录服务 |
| 前端 | React + TypeScript + Vite + Tailwind CSS，构建产物由后端同源托管 |
| 管理认证 | 单管理员 + JWT Bearer；首版不引入完整 Identity 和用户注册体系 |
| 代理认证 | 独立网关 API Key，只保存带服务端 pepper 的 HMAC 哈希 |
| 计费 | 请求开始快照销售价格，请求结束按 usage 扣费；流水不可变；请求级幂等 |
| 目录价格 | models.dev 价格是参考成本；只在管理员确认后初始化销售价，后续不自动覆盖 |
| 余额策略 | 请求前要求余额大于 0；最后一次请求允许形成有限负余额，之后拒绝新请求 |
| 流式响应 | 增量观察 SSE 并立即透传，不缓冲完整响应；优先使用上游返回的 usage |
| 日志 | 默认不保存 prompt、响应正文、网关 Key 或供应商凭据 |

## 4. 技术边界

- 支持提供 OpenAI Chat Completions、Responses 或 Embeddings 兼容端点的供应商；不做 Anthropic、Gemini 等原生协议转换。
- models.dev 是配置目录，不是代理运行时依赖。目录暂时不可用时，已有供应商和模型继续工作。
- 目录刷新只展示新增、移除、能力和参考价格差异，不自动启用模型或修改销售价格。
- 首版一个公开模型对应一个供应商模型，默认 `providerId/modelId`；跨供应商聚合同名模型和自动故障转移后续再做。
- 使用完整 EF Core 能力，不启用 trimming，也不设置静态查询或 AOT 验证门槛。

## 5. 文档索引

1. [产品范围与功能需求](01-product-and-scope.md)：用户、供应商优先流程、MVP、非目标和验收。
2. [架构设计](02-architecture.md)：模块、models.dev 同步、请求链路、YARP、EF Core 和部署。
3. [数据模型与计费](03-data-and-billing.md)：目录快照、供应商模型、价格、usage、幂等和账务。
4. [API 与前端设计](04-api-and-frontend.md)：OpenAI 兼容端点、供应商向导、管理 API 和页面。
5. [安全、测试与实施计划](05-security-testing-and-roadmap.md)：秘密保护、目录安全、测试矩阵和里程碑。

## 6. 默认策略

- 余额是准入控制，不是银行级硬限额；最后一次请求可能有限透支。
- 上游未返回 usage 时记录 `usage_missing`，暂不自动收费并显式告警。
- 管理后台为单管理员，JWT 只保存在浏览器内存，刷新页面后重新登录。
- 首版仅单实例；限流、配置缓存失效和并发计数均不按多副本设计。
