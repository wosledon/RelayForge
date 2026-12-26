import { useQueries, useQuery } from '@tanstack/react-query'
import {
  Box,
  CheckCircle2,
  Code2,
  Info,
  KeyRound,
  Search,
  TerminalSquare,
} from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Badge, Button, Card, CardHeader, CopyButton, Field, Input, LinkButton, PageHeader, QueryState, Select, StatusBadge } from '../../components/ui'
import { api } from '../../lib/api'
import { normalizeList, normalizeProvider, normalizeProviderModel } from '../../lib/adapters'
import { cx, formatNumber, formatPrice } from '../../lib/format'
import type { ProviderModel } from '../../lib/types'

type ExampleLanguage = 'curl' | 'python' | 'node'
type EndpointKind = 'chat' | 'responses' | 'embeddings'

type ModelWithProvider = ProviderModel & { providerName: string; providerCatalogId?: string }

const languageLabels: Record<ExampleLanguage, string> = { curl: 'cURL', python: 'Python', node: 'Node.js' }
const modalityLabels: Record<string, string> = { text: '文本', image: '图片', audio: '音频', video: '视频', pdf: 'PDF' }
const capabilityLabels: Record<string, string> = { chat: 'Chat', responses: 'Responses', embeddings: 'Embeddings', toolCall: '工具调用', reasoning: '推理' }

export default function IntegrationDocsPage() {
  const [providerFilter, setProviderFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [selectedModelId, setSelectedModelId] = useState('')
  const [language, setLanguage] = useState<ExampleLanguage>('curl')
  const [endpoint, setEndpoint] = useState<EndpointKind>('chat')

  const providersQuery = useQuery({
    queryKey: ['providers', 'integration-docs'],
    queryFn: async () => normalizeList(await api.get<unknown>('/providers'), normalizeProvider),
  })
  const providers = providersQuery.data?.items || []
  const modelQueries = useQueries({
    queries: providers.map((provider) => ({
      queryKey: ['providers', provider.id, 'models', 'integration-docs'],
      queryFn: async () => normalizeList(await api.get<unknown>(`/providers/${provider.id}/models`), normalizeProviderModel),
      staleTime: 60_000,
    })),
  })
  const models = providers.flatMap((provider, index) =>
    (modelQueries[index]?.data?.items || []).map((model) => ({ ...model, providerName: provider.name, providerCatalogId: provider.catalogProviderId })),
  )
  const modelsLoading = providersQuery.isLoading || modelQueries.some((query) => query.isLoading)
  const modelsError = providersQuery.error || modelQueries.find((query) => query.error)?.error
  const selectedModel = models.find((model) => model.id === selectedModelId) || models.find((model) => model.enabled) || models[0]
  const baseUrl = `${window.location.origin.replace(/\/$/, '')}/v1`
  const availableEndpoints = getAvailableEndpoints(selectedModel)
  const activeEndpoint = availableEndpoints.find((item) => item.id === endpoint && item.enabled) || availableEndpoints.find((item) => item.enabled) || availableEndpoints[0]
  const code = buildExample(language, activeEndpoint.id, baseUrl, selectedModel?.publicName || 'provider/model')

  const filteredModels = models.filter((model) => {
    if (providerFilter !== 'all' && model.providerId !== providerFilter) return false
    const keyword = search.trim().toLowerCase()
    if (!keyword) return true
    return [model.publicName, model.providerModelId, model.displayName, model.providerName]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(keyword))
  })

  const retryModels = () => {
    providersQuery.refetch()
    modelQueries.forEach((query) => query.refetch())
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="接入文档"
        description="使用 OpenAI 兼容 SDK 或 HTTP 请求接入 RelayForge。这里展示当前实例的地址、已配置模型及公开参数。"
        actions={<LinkButton to="/api-keys"><KeyRound className="size-4" aria-hidden="true" />管理 API Key</LinkButton>}
      />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(320px,1fr)]">
        <Card>
          <CardHeader title="连接信息" description="客户端只连接 RelayForge，不需要持有供应商凭据。" />
          <div className="space-y-5 p-5">
            <div>
              <p className="mb-2 text-xs font-medium text-slate-500">OpenAI Base URL</p>
              <div className="flex flex-col gap-2 rounded-lg bg-slate-950 px-4 py-3 sm:flex-row sm:items-center">
                <code className="min-w-0 flex-1 break-all text-sm text-emerald-200">{baseUrl}</code>
                <CopyButton value={baseUrl} label="复制地址" />
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <InfoItem label="认证方式" value="Authorization: Bearer <网关 API Key>" mono />
              <InfoItem label="模型字段" value="使用下方模型的公开模型名" />
            </div>
            <div className="flex items-start gap-2.5 rounded-lg bg-teal-50 px-3.5 py-3 text-xs leading-5 text-teal-950">
              <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <p>请使用在 API Keys 页面签发的网关 Key。管理员 JWT 和供应商 Key 都不能用于 <code>/v1</code> 调用。</p>
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader title="三步完成接入" description="先配置调用权限，再替换 SDK 的连接参数。" />
          <ol className="divide-y divide-slate-100">
            <Step number="01" title="签发网关 Key" description="绑定计费账户、可用模型、RPM 和费用上限。" to="/api-keys" action="去签发" />
            <Step number="02" title="确认公开模型名" description="模型名是请求中的 model 字段，不是上游模型 ID。" to="/providers" action="查看模型" />
            <Step number="03" title="替换 Base URL" description="保留原有 OpenAI SDK 调用方式，发起请求。" />
          </ol>
        </Card>
      </div>

      <Card id="examples" className="scroll-mt-24 overflow-hidden">
        <CardHeader title="调用示例" description="选择模型和接口后，示例会自动使用当前实例的真实配置。" />
        <div className="space-y-5 p-5">
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_220px]">
            <Field id="docs-model" label="示例模型">
              <Select id="docs-model" value={selectedModel?.id || ''} onChange={(event) => setSelectedModelId(event.target.value)} disabled={!models.length}>
                {!models.length && <option value="">暂无已配置模型</option>}
                {models.map((model) => <option key={model.id} value={model.id}>{model.providerName} / {model.publicName}{model.enabled ? '' : '（已禁用）'}</option>)}
              </Select>
            </Field>
            <Field id="docs-endpoint" label="接口">
              <Select id="docs-endpoint" value={activeEndpoint.id} onChange={(event) => setEndpoint(event.target.value as EndpointKind)}>
                {availableEndpoints.map((item) => <option key={item.id} value={item.id} disabled={!item.enabled}>{item.label}{item.enabled ? '' : '（未启用）'}</option>)}
              </Select>
            </Field>
          </div>
          {selectedModel && !selectedModel.enabled && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900">当前模型已禁用，示例仅用于说明参数；启用后才能发起调用。</p>}
          <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-2.5">
              <div className="flex gap-1" role="tablist" aria-label="示例语言">
                {(Object.keys(languageLabels) as ExampleLanguage[]).map((item) => (
                  <button key={item} type="button" role="tab" aria-selected={language === item} onClick={() => setLanguage(item)} className={cx('min-h-9 rounded-md px-3 text-xs font-medium transition', language === item ? 'bg-white/10 text-white' : 'text-slate-400 hover:bg-white/5 hover:text-slate-200')}>
                    {languageLabels[item]}
                  </button>
                ))}
              </div>
              <CopyButton value={code} label="复制示例" />
            </div>
            <pre className="max-h-[420px] overflow-auto p-4 text-xs leading-6 text-slate-200"><code>{code}</code></pre>
          </div>
          <div className="flex items-start gap-2 text-xs leading-5 text-slate-500">
            <TerminalSquare className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <p>将 <code className="rounded bg-slate-100 px-1 py-0.5 text-slate-700">$RELAYFORGE_API_KEY</code> 替换为网关 Key。Chat Completions 可在请求体加入 <code className="rounded bg-slate-100 px-1 py-0.5 text-slate-700">"stream": true</code> 使用流式响应；需要返回 usage 时加入 <code className="rounded bg-slate-100 px-1 py-0.5 text-slate-700">"stream_options": {"{ \"include_usage\": true }"}</code>。</p>
          </div>
        </div>
      </Card>

      <section aria-labelledby="model-parameters-title">
        <div className="mb-4 flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
          <div>
            <div className="flex items-center gap-2"><Box className="size-5 text-teal-800" aria-hidden="true" /><h2 id="model-parameters-title" className="text-lg font-semibold text-slate-950">已配置模型与公开参数</h2></div>
            <p className="mt-1.5 text-sm leading-6 text-slate-500">参数来自供应商配置；只有已启用且加入 Key 白名单的模型可以调用。</p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative sm:w-64"><Search className="pointer-events-none absolute left-3 top-3.5 size-4 text-slate-400" aria-hidden="true" /><Input value={search} onChange={(event) => setSearch(event.target.value)} className="pl-10" placeholder="搜索模型或供应商" aria-label="搜索已配置模型" /></div>
            <Select value={providerFilter} onChange={(event) => setProviderFilter(event.target.value)} className="sm:w-48" aria-label="按供应商筛选模型"><option value="all">全部供应商</option>{providers.map((provider) => <option key={provider.id} value={provider.id}>{provider.name}</option>)}</Select>
          </div>
        </div>
        <QueryState isLoading={modelsLoading} error={modelsError} onRetry={retryModels} isEmpty={!filteredModels.length} emptyTitle={models.length ? '没有匹配的模型' : '还没有配置模型'} emptyDescription={models.length ? '调整搜索词或供应商筛选条件。' : '先添加供应商并在向导中选择模型，接入参数会显示在这里。'} emptyAction={!models.length ? <LinkButton to="/providers/new" variant="primary">添加供应商</LinkButton> : undefined}>
          <div className="grid gap-4 xl:grid-cols-2">
            {filteredModels.map((model) => <ModelParameterCard key={model.id} model={model} onUse={() => { setSelectedModelId(model.id); document.getElementById('examples')?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }} />)}
          </div>
        </QueryState>
      </section>

      <Card className="p-5">
        <div className="flex items-start gap-3">
          <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-teal-800" aria-hidden="true" />
          <div className="text-sm leading-6 text-slate-600">
            <h2 className="font-semibold text-slate-900">接口与错误处理</h2>
            <p className="mt-1">支持 <code>POST /v1/chat/completions</code>、<code>POST /v1/responses</code>、<code>POST /v1/embeddings</code> 和 <code>GET /v1/models</code>。Responses 与 Embeddings 需要模型显式启用对应能力。网关错误采用 OpenAI 兼容结构，并返回 <code>X-RelayForge-Request-Id</code>，可在请求明细中定位。</p>
          </div>
        </div>
      </Card>
    </div>
  )
}

function InfoItem({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return <div className="rounded-lg border border-slate-200 px-3.5 py-3"><p className="text-xs text-slate-500">{label}</p><p className={cx('mt-1.5 break-words text-sm text-slate-800', mono && 'font-mono text-xs')}>{value}</p></div>
}

function Step({ number, title, description, to, action }: { number: string; title: string; description: string; to?: string; action?: string }) {
  return <li className="flex gap-3 px-5 py-4"><span className="grid size-8 shrink-0 place-items-center rounded-lg bg-teal-50 font-mono text-xs font-semibold text-teal-800">{number}</span><div className="min-w-0 flex-1"><p className="text-sm font-medium text-slate-900">{title}</p><p className="mt-1 text-xs leading-5 text-slate-600">{description}</p></div>{to && action && <Link to={to} className="shrink-0 self-center text-xs font-medium text-teal-800 hover:underline">{action}</Link>}</li>
}

function ModelParameterCard({ model, onUse }: { model: ModelWithProvider; onUse: () => void }) {
  const capabilities = [
    model.supportsChat && 'chat',
    model.supportsResponses && 'responses',
    model.supportsEmbeddings && 'embeddings',
    model.toolCall && 'toolCall',
    model.reasoning && 'reasoning',
  ].filter(Boolean) as string[]
  return (
    <Card className="overflow-hidden">
      <div className="border-b border-slate-100 p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0"><p className="text-xs font-medium text-teal-800">{model.providerName}</p><h3 className="mt-1 truncate text-base font-semibold text-slate-950">{model.displayName || model.name || model.providerModelId}</h3></div>
          <StatusBadge status={model.status} enabled={model.enabled} />
        </div>
        <div className="mt-4 flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2"><code className="min-w-0 flex-1 break-all text-xs font-medium text-slate-800">{model.publicName}</code><CopyButton value={model.publicName} label="复制模型名" /></div>
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-4 p-5 text-sm">
        <Parameter label="上游模型 ID" value={model.providerModelId} mono wide />
        <Parameter label="上下文窗口" value={formatNumber(model.contextLimit)} />
        <Parameter label="最大输入 Token" value={formatNumber(model.maxInputTokens)} />
        <Parameter label="最大输出 Token" value={formatNumber(model.outputLimit)} />
        <Parameter label="流式 Usage" value={model.supportsStreamUsage ? '支持' : '未启用'} />
        <Parameter label="输入模态" value={formatModalities(model.inputModalities)} />
        <Parameter label="输出模态" value={formatModalities(model.outputModalities)} />
      </dl>
      <div className="px-5 pb-5">
        <p className="mb-2 text-xs font-medium text-slate-500">可见能力</p>
        <div className="flex flex-wrap gap-1.5">{capabilities.length ? capabilities.map((capability) => <Badge key={capability} tone="teal">{capabilityLabels[capability] || capability}</Badge>) : <span className="text-xs text-slate-500">未声明额外能力</span>}</div>
      </div>
      <div className="border-t border-slate-100 bg-slate-50/60 px-5 py-4">
        <div className="mb-3 flex items-center justify-between gap-2"><p className="text-xs font-medium text-slate-500">销售价格 / 百万 Token</p><span className="text-xs text-slate-500">{model.currentPrice?.currency || 'USD'}</span></div>
        <div className="grid grid-cols-3 gap-2 text-xs"><Price label="输入" value={model.currentPrice?.inputPerMillionTokens} currency={model.currentPrice?.currency} /><Price label="缓存输入" value={model.currentPrice?.cachedInputPerMillionTokens} currency={model.currentPrice?.currency} /><Price label="输出" value={model.currentPrice?.outputPerMillionTokens} currency={model.currentPrice?.currency} /></div>
        <Button className="mt-4 w-full" size="sm" onClick={onUse}><Code2 className="size-4" aria-hidden="true" />用此模型生成示例</Button>
      </div>
    </Card>
  )
}

function Parameter({ label, value, mono, wide }: { label: string; value: string; mono?: boolean; wide?: boolean }) {
  return <div className={wide ? 'col-span-2 min-w-0' : 'min-w-0'}><dt className="text-xs text-slate-500">{label}</dt><dd className={cx('mt-1 break-words text-slate-800', mono && 'font-mono text-xs')}>{value}</dd></div>
}

function Price({ label, value, currency }: { label: string; value?: number; currency?: string }) {
  return <div className="rounded-lg bg-white px-2.5 py-2 ring-1 ring-slate-200/70"><p className="text-slate-500">{label}</p><p className="mt-1 truncate font-medium tabular-nums text-slate-800" title={formatPrice(value, currency)}>{formatPrice(value, currency).replace(' / 百万', '')}</p></div>
}

function formatModalities(values?: string[]) {
  return values?.length ? values.map((value) => modalityLabels[value] || value).join('、') : '未声明'
}

function getAvailableEndpoints(model?: ProviderModel) {
  return [
    { id: 'chat' as const, label: 'Chat Completions', enabled: model?.supportsChat ?? true },
    { id: 'responses' as const, label: 'Responses', enabled: model?.supportsResponses ?? false },
    { id: 'embeddings' as const, label: 'Embeddings', enabled: model?.supportsEmbeddings ?? false },
  ]
}

function buildExample(language: ExampleLanguage, endpoint: EndpointKind, baseUrl: string, model: string) {
  const path = endpoint === 'chat' ? '/chat/completions' : endpoint === 'responses' ? '/responses' : '/embeddings'
  const body = endpoint === 'embeddings' ? { model, input: 'Hello, RelayForge' } : endpoint === 'responses' ? { model, input: 'Hello, RelayForge' } : { model, messages: [{ role: 'user', content: 'Hello, RelayForge' }] }
  if (language === 'curl') {
    return `curl ${baseUrl}${path} \\\n  -H "Authorization: Bearer $RELAYFORGE_API_KEY" \\\n  -H "Content-Type: application/json" \\\n  -d '${JSON.stringify(body, null, 2)}'`
  }
  if (language === 'python') {
    const method = endpoint === 'chat' ? 'client.chat.completions.create' : endpoint === 'responses' ? 'client.responses.create' : 'client.embeddings.create'
    const argument = endpoint === 'chat' ? 'messages=[{"role": "user", "content": "Hello, RelayForge"}]' : 'input="Hello, RelayForge"'
    return `from openai import OpenAI\n\nclient = OpenAI(\n    base_url="${baseUrl}",\n    api_key="$RELAYFORGE_API_KEY",\n)\n\nresponse = ${method}(\n    model="${model}",\n    ${argument},\n)\nprint(response)`
  }
  const method = endpoint === 'chat' ? 'client.chat.completions.create' : endpoint === 'responses' ? 'client.responses.create' : 'client.embeddings.create'
  const argument = endpoint === 'chat' ? 'messages: [{ role: "user", content: "Hello, RelayForge" }]' : 'input: "Hello, RelayForge"'
  return `import OpenAI from "openai";\n\nconst client = new OpenAI({\n  baseURL: "${baseUrl}",\n  apiKey: process.env.RELAYFORGE_API_KEY,\n});\n\nconst response = await ${method}({\n  model: "${model}",\n  ${argument},\n});\nconsole.log(response);`
}
