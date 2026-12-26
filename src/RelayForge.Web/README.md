# RelayForge Web

RelayForge 自托管 AI 网关的 React + TypeScript 管理后台。使用 Vite、Tailwind CSS v4、TanStack Query、React Hook Form、Zod 与 Recharts。

## 本地开发

```sh
npm run dev
npm run build
npm run lint
```

开发与生产环境均请求同源 `/api/v1`。生产环境应由 RelayForge 后端托管 `dist`，并将非 `/api`、`/v1` 的前端路由回退到 `index.html`。

## 后端契约

- 登录读取 `token`，随后通过 `/auth/me` 获取管理员信息。JWT 仅保存在模块内存中，401 会清除会话并返回登录页。
- 实体字段在 `src/lib/adapters.ts` 集中归一化；列表支持后端数组及 usage 的 `{ items, nextCursor }`。
- 目录搜索使用 `query`，实时模型合并使用 `live=true`。目录导入使用 `selectedModels` 和平铺的 `inputPerMillion/cachedInputPerMillion/outputPerMillion`；自定义提供商使用 `models` 和能力布尔字段。
- 提供商详情通过 `POST /providers/{id}/models` 逐条添加目录模型，通过 `POST /providers/{id}/models/custom` 添加自定义模型。价格请求使用 `inputPerMillion/cachedInputPerMillion/outputPerMillion`。
- API Key 使用 `accountId/modelIds/rpmLimit/maxConcurrentRequests/quotaLimit`，且必须至少选择一个模型。编辑时空的可选限额表示保持后端原值；完整 `secret` 只在当前对话框内存中展示。
- usage 详情适配 `{ request, attempts, price }`；Request ID 筛选直接调用详情端点，模型筛选使用 `modelId`。ledger 的账户筛选由后端执行，其余筛选作用于当前最多 100 条记录。
- 充值、调整携带 `Idempotency-Key`。金额与 Token 价格使用 JSON number，后端继续以 decimal/numeric 存储和计算。
