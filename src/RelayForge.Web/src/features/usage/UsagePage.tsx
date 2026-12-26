import { useQueries, useQuery } from '@tanstack/react-query'
import { Activity, AlertTriangle, ArrowRight, ChevronRight, Clock3, Filter, RefreshCw, RotateCcw, Search, ServerCog } from 'lucide-react'
import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Button, Card, CopyButton, CursorPagination, EmptyState, Field, Input, Modal, PageHeader, QueryState, Select, StatusBadge } from '../../components/ui'
import { api, queryString } from '../../lib/api'
import { normalizeAccount, normalizeApiKey, normalizeList, normalizeProvider, normalizeProviderModel, normalizeUsage, normalizeUsageDetail } from '../../lib/adapters'
import { formatDateTime, formatDuration, formatMoney, formatNumber, formatPrice, toIsoDateTime } from '../../lib/format'
import { useCursorStack } from '../../lib/hooks'

interface Filters {
  requestId: string
  accountId: string
  apiKeyId: string
  providerId: string
  modelId: string
  status: string
  billingStatus: string
  from: string
  to: string
}

const emptyFilters: Filters = { requestId: '', accountId: '', apiKeyId: '', providerId: '', modelId: '', status: '', billingStatus: '', from: '', to: '' }

export default function UsagePage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [draft, setDraft] = useState<Filters>(() => Object.fromEntries(Object.keys(emptyFilters).map((key) => [key, searchParams.get(key) || ''])) as unknown as Filters)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const pagination = useCursorStack()
  const filters = Object.fromEntries(Object.keys(emptyFilters).map((key) => [key, searchParams.get(key) || ''])) as unknown as Filters
  const activeFilterCount = Object.values(filters).filter(Boolean).length
  const isDirectRequest = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(filters.requestId)

  const usageQuery = useQuery({
    queryKey: ['usage-requests', filters, pagination.cursor],
    queryFn: async () => normalizeList(await api.get<unknown>(`/usage-requests${queryString({ accountId: filters.accountId, apiKeyId: filters.apiKeyId, providerId: filters.providerId, modelId: filters.modelId, status: filters.status, billingStatus: filters.billingStatus, from: toIsoDateTime(filters.from), to: toIsoDateTime(filters.to), limit: 100 })}`), normalizeUsage),
    enabled: !isDirectRequest,
  })
  const directQuery = useQuery({
    queryKey: ['usage-requests', filters.requestId],
    queryFn: async () => normalizeUsageDetail(await api.get<unknown>(`/usage-requests/${filters.requestId}`)),
    enabled: isDirectRequest,
  })
  const accountsQuery = useQuery({ queryKey: ['billing-accounts', 'options'], queryFn: async () => normalizeList(await api.get<unknown>('/billing-accounts'), normalizeAccount) })
  const keysQuery = useQuery({ queryKey: ['api-keys', 'options'], queryFn: async () => normalizeList(await api.get<unknown>('/api-keys'), normalizeApiKey) })
  const providersQuery = useQuery({ queryKey: ['providers', 'options'], queryFn: async () => normalizeList(await api.get<unknown>('/providers'), normalizeProvider) })
  const providers = providersQuery.data?.items || []
  const modelQueries = useQueries({ queries: providers.map((provider) => ({ queryKey: ['providers', provider.id, 'models', 'options'], queryFn: async () => normalizeList(await api.get<unknown>(`/providers/${provider.id}/models`), normalizeProviderModel), staleTime: 60_000 })) })
  const modelOptions = providers.flatMap((provider, index) => (modelQueries[index]?.data?.items || []).map((model) => ({ ...model, providerName: provider.name })))
  const requests = isDirectRequest
    ? directQuery.data ? [directQuery.data] : []
    : (usageQuery.data?.items || []).filter((request) => !filters.requestId || request.requestId.toLowerCase().includes(filters.requestId.toLowerCase()))
  const requestsLoading = isDirectRequest ? directQuery.isLoading : usageQuery.isLoading
  const requestsError = isDirectRequest ? directQuery.error : usageQuery.error
  const retryRequests = () => isDirectRequest ? directQuery.refetch() : usageQuery.refetch()

  const updateDraft = (key: keyof Filters, value: string) => setDraft((items) => ({ ...items, [key]: value }))
  const applyFilters = (event?: FormEvent) => {
    event?.preventDefault()
    const params = new URLSearchParams()
    Object.entries(draft).forEach(([key, value]) => { if (value) params.set(key, value) })
    setSearchParams(params)
    pagination.reset()
  }
  const clearFilters = () => { setDraft(emptyFilters); setSearchParams({}); pagination.reset() }
  const quickUsageMissing = () => { const next = { ...draft, billingStatus: draft.billingStatus === 'usage_missing' ? '' : 'usage_missing' }; setDraft(next); const params = new URLSearchParams(searchParams); if (next.billingStatus) params.set('billingStatus', next.billingStatus); else params.delete('billingStatus'); setSearchParams(params); pagination.reset() }

  return (
    <>
      <PageHeader title="请求明细" description="按 Request ID、账户、模型与计费状态定位每一次网关调用。" actions={<Button onClick={quickUsageMissing} variant={filters.billingStatus === 'usage_missing' ? 'primary' : 'secondary'}><AlertTriangle className="size-4" aria-hidden="true" />{filters.billingStatus === 'usage_missing' ? '正在查看 Usage 缺失' : '查看 Usage 缺失'}</Button>} />
      <Card className="mb-5 p-4 sm:p-5">
        <form onSubmit={applyFilters}>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <Field id="filter-request" label="Request ID" className="xl:col-span-2"><div className="relative"><Search className="pointer-events-none absolute left-3 top-3.5 size-4 text-slate-400" aria-hidden="true" /><Input id="filter-request" value={draft.requestId} onChange={(event) => updateDraft('requestId', event.target.value)} className="pl-10 font-mono text-xs" placeholder="请求 GUID" /></div></Field>
            <Field id="filter-model" label="供应商模型"><Select id="filter-model" value={draft.modelId} onChange={(event) => updateDraft('modelId', event.target.value)}><option value="">全部模型</option>{modelOptions.map((model) => <option key={model.id} value={model.id}>{model.providerName} / {model.publicName}</option>)}</Select></Field>
            <Field id="filter-status" label="请求状态"><Select id="filter-status" value={draft.status} onChange={(event) => updateDraft('status', event.target.value)}><option value="">全部状态</option><option value="succeeded">成功</option><option value="pending">等待中</option><option value="provider_failed">上游失败</option><option value="gateway_failed">网关失败</option><option value="client_cancelled">客户端取消</option></Select></Field>
            <Field id="filter-account" label="计费账户"><Select id="filter-account" value={draft.accountId} onChange={(event) => updateDraft('accountId', event.target.value)}><option value="">全部账户</option>{accountsQuery.data?.items.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</Select></Field>
            <Field id="filter-key" label="API Key"><Select id="filter-key" value={draft.apiKeyId} onChange={(event) => updateDraft('apiKeyId', event.target.value)}><option value="">全部 Key</option>{keysQuery.data?.items.map((key) => <option key={key.id} value={key.id}>{key.name}（{key.prefix}）</option>)}</Select></Field>
            <Field id="filter-provider" label="提供商"><Select id="filter-provider" value={draft.providerId} onChange={(event) => updateDraft('providerId', event.target.value)}><option value="">全部提供商</option>{providersQuery.data?.items.map((provider) => <option key={provider.id} value={provider.id}>{provider.name}</option>)}</Select></Field>
            <Field id="filter-billing" label="计费状态"><Select id="filter-billing" value={draft.billingStatus} onChange={(event) => updateDraft('billingStatus', event.target.value)}><option value="">全部计费状态</option><option value="billed">已计费</option><option value="pending">等待结算</option><option value="usage_missing">Usage 缺失</option><option value="no_charge">不收费</option></Select></Field>
            <Field id="filter-from" label="开始时间"><Input id="filter-from" type="datetime-local" value={draft.from} onChange={(event) => updateDraft('from', event.target.value)} /></Field>
            <Field id="filter-to" label="结束时间"><Input id="filter-to" type="datetime-local" value={draft.to} onChange={(event) => updateDraft('to', event.target.value)} /></Field>
          </div>
          <div className="mt-4 flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between"><p className="text-xs text-slate-400">{activeFilterCount ? `已应用 ${activeFilterCount} 个筛选条件` : '时间均为浏览器本地时间，发送到 API 时转换为 UTC。'}</p><div className="flex gap-2"><Button type="button" variant="ghost" onClick={clearFilters} disabled={!activeFilterCount}><RotateCcw className="size-4" aria-hidden="true" />清除</Button><Button type="submit" variant="primary"><Filter className="size-4" aria-hidden="true" />应用筛选</Button></div></div>
        </form>
      </Card>

      {filters.billingStatus === 'usage_missing' && <div className="mb-5 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950"><AlertTriangle className="mt-0.5 size-5 shrink-0 text-amber-700" aria-hidden="true" /><p>这些请求未生成普通扣费流水。请在上游控制台核查 usage 后，通过计费账户的“调整”功能补账，并关联原 Request ID。</p></div>}

      <Card className="overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4"><div><h2 className="text-sm font-semibold text-slate-900">调用记录</h2><p className="mt-1 text-xs text-slate-500">不保存 Prompt 或响应正文</p></div><Button variant="ghost" size="sm" onClick={retryRequests}><RefreshCw className="size-4" aria-hidden="true" />刷新</Button></div>
        <QueryState isLoading={requestsLoading} error={requestsError} onRetry={retryRequests} isEmpty={!requests.length} emptyTitle={activeFilterCount ? '没有符合筛选条件的请求' : '还没有网关请求'} emptyDescription={activeFilterCount ? '调整时间范围、状态或模型筛选后重试。' : '配置提供商并签发 API Key 后，调用记录会显示在这里。'} emptyAction={activeFilterCount ? <Button size="sm" onClick={clearFilters}>清除筛选</Button> : undefined}>
          <div className="overflow-x-auto"><table className="w-full min-w-[1220px] text-left text-sm"><thead className="bg-slate-50/70 text-xs text-slate-500"><tr><th className="px-5 py-3 font-medium">时间 / Request ID</th><th className="px-5 py-3 font-medium">提供商 / 模型</th><th className="px-5 py-3 font-medium">账户 / Key</th><th className="px-5 py-3 font-medium">请求 / 计费</th><th className="px-5 py-3 font-medium">Token（输入 / 输出）</th><th className="px-5 py-3 font-medium">费用</th><th className="px-5 py-3 font-medium">耗时</th><th className="px-5 py-3" /></tr></thead><tbody className="divide-y divide-slate-100">{requests.map((request) => <tr key={request.id} className="cursor-pointer hover:bg-slate-50/70" onClick={() => setSelectedId(request.id)}><td className="px-5 py-4"><p className="text-xs text-slate-500">{formatDateTime(request.createdAt)}</p><button className="mt-1.5 max-w-44 truncate font-mono text-xs font-medium text-teal-800 hover:underline" onClick={(event) => { event.stopPropagation(); setSelectedId(request.id) }}>{request.requestId}</button></td><td className="max-w-60 px-5 py-4"><p className="truncate text-xs text-slate-500">{request.providerName || request.providerId || '—'}</p><p className="mt-1.5 truncate font-mono text-xs font-medium text-slate-800" title={request.model}>{request.model || '—'}</p></td><td className="max-w-44 px-5 py-4"><p className="truncate text-slate-700">{request.accountName || request.accountId || '—'}</p><p className="mt-1 truncate text-xs text-slate-400">{request.apiKeyName || request.apiKeyId || '—'}</p></td><td className="px-5 py-4"><div className="flex flex-col items-start gap-1.5"><StatusBadge status={request.status} /><StatusBadge status={request.billingStatus} /></div></td><td className="px-5 py-4 text-xs tabular-nums leading-6 text-slate-600"><p>{formatNumber(request.inputTokens)} / {formatNumber(request.outputTokens)}</p>{Boolean(request.cachedInputTokens) && <p className="text-slate-400">缓存 {formatNumber(request.cachedInputTokens)}</p>}</td><td className="px-5 py-4 font-medium tabular-nums text-slate-800">{formatMoney(request.cost, request.currency)}</td><td className="px-5 py-4"><p className="tabular-nums text-slate-600">{formatDuration(request.durationMs)}</p><p className="mt-1 text-xs text-slate-400">{request.attempts.length || 1} 次尝试</p></td><td className="px-5 py-4"><ChevronRight className="size-4 text-slate-400" aria-hidden="true" /></td></tr>)}</tbody></table></div>
        </QueryState>
        <CursorPagination nextCursor={usageQuery.data?.nextCursor} total={usageQuery.data?.total} hasPrevious={pagination.hasPrevious} onNext={() => usageQuery.data?.nextCursor && pagination.next(usageQuery.data.nextCursor)} onPrevious={pagination.previous} />
      </Card>
      {selectedId && <UsageDetailModal id={selectedId} onClose={() => setSelectedId(null)} />}
    </>
  )
}

function UsageDetailModal({ id, onClose }: { id: string; onClose: () => void }) {
  const query = useQuery({ queryKey: ['usage-requests', id], queryFn: async () => normalizeUsageDetail(await api.get<unknown>(`/usage-requests/${id}`)) })
  const request = query.data
  return <Modal open onClose={onClose} title="请求详情" description={request?.requestId || '正在读取请求与价格快照…'} size="xl"><QueryState isLoading={query.isLoading} error={query.error} onRetry={() => query.refetch()}>{request && <div className="space-y-6"><div className="flex flex-col gap-3 rounded-xl bg-slate-50 p-4 sm:flex-row sm:items-center"><div className="min-w-0 flex-1"><p className="text-xs text-slate-500">Request ID</p><div className="mt-1 flex items-center gap-2"><p className="truncate font-mono text-sm font-medium text-slate-900">{request.requestId}</p><CopyButton value={request.requestId} label="复制" /></div></div><div className="flex gap-2"><StatusBadge status={request.status} /><StatusBadge status={request.billingStatus} /></div></div>{request.error && <div role="alert" className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm leading-6 text-red-900"><AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden="true" /><div><p className="font-medium">请求错误</p><p className="mt-1 break-words opacity-80">{request.error}</p></div></div>}<div className="grid gap-5 lg:grid-cols-2"><Card className="shadow-none"><SectionTitle icon={<Activity className="size-4" aria-hidden="true" />} title="调用信息" /><dl className="grid grid-cols-2 gap-x-4 gap-y-4 p-4 text-sm"><Detail label="开始时间" value={formatDateTime(request.createdAt, true)} /><Detail label="HTTP 状态" value={request.httpStatus?.toString() || '—'} /><Detail label="提供商" value={request.providerName || request.providerId || '—'} /><Detail label="耗时" value={formatDuration(request.durationMs)} /><Detail label="公开模型" value={request.model || '—'} mono wide /><Detail label="上游模型 ID" value={request.providerModelIdSnapshot || '—'} mono wide /><Detail label="计费账户" value={request.accountId ? <Link className="text-teal-800 hover:underline" to={`/billing/ledger?accountId=${request.accountId}`}>{request.accountName || request.accountId}</Link> : request.accountName || '—'} /><Detail label="API Key" value={request.apiKeyName || request.apiKeyId || '—'} /></dl></Card><Card className="shadow-none"><SectionTitle icon={<Clock3 className="size-4" aria-hidden="true" />} title="Token 与费用" /><dl className="grid grid-cols-2 gap-x-4 gap-y-4 p-4 text-sm"><Detail label="输入 Token" value={formatNumber(request.inputTokens)} /><Detail label="缓存输入 Token" value={formatNumber(request.cachedInputTokens)} /><Detail label="输出 Token" value={formatNumber(request.outputTokens)} /><Detail label="总 Token" value={formatNumber(request.totalTokens)} /><Detail label="请求费用" value={formatMoney(request.cost, request.currency)} /><Detail label="计费状态" value={<StatusBadge status={request.billingStatus} />} /></dl>{request.priceSnapshot && <div className="border-t border-slate-100 p-4"><p className="mb-3 text-xs font-medium text-slate-500">请求开始时的销售价格快照 / 百万 Token</p><div className="grid grid-cols-3 gap-2 text-xs"><PriceSnapshot label="输入" value={formatPrice(request.priceSnapshot.inputPerMillionTokens, request.priceSnapshot.currency)} /><PriceSnapshot label="缓存输入" value={formatPrice(request.priceSnapshot.cachedInputPerMillionTokens, request.priceSnapshot.currency)} /><PriceSnapshot label="输出" value={formatPrice(request.priceSnapshot.outputPerMillionTokens, request.priceSnapshot.currency)} /></div></div>}</Card></div><Card className="shadow-none"><SectionTitle icon={<ServerCog className="size-4" aria-hidden="true" />} title={`上游尝试（${request.attempts.length}）`} />{request.attempts.length ? <div className="divide-y divide-slate-100">{request.attempts.map((attempt) => <div key={attempt.id || attempt.attempt} className="grid gap-3 p-4 text-sm sm:grid-cols-[80px_120px_1fr_auto] sm:items-center"><span className="font-medium text-slate-700">Attempt {attempt.attempt}</span><StatusBadge status={attempt.status} /><div className="min-w-0 text-xs text-slate-500"><p>{formatDateTime(attempt.startedAt, true)}</p>{attempt.error && <p className="mt-1 break-words text-red-600">{attempt.error}</p>}</div><span className="text-xs tabular-nums text-slate-500">HTTP {attempt.httpStatus || '—'} · {formatDuration(attempt.durationMs)}</span></div>)}</div> : <EmptyState title="没有独立 attempt 记录" description="服务端可能未返回重试明细；请求本身的用量与费用不受影响。" />}</Card>{request.billingStatus === 'usage_missing' && request.accountId && <div className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center"><AlertTriangle className="size-5 shrink-0 text-amber-700" aria-hidden="true" /><p className="flex-1 text-sm leading-6 text-amber-950">此请求缺少 usage，费用保持为 0。核查上游后可创建人工调整补账。</p><Link to={`/billing/accounts`} className="inline-flex min-h-10 items-center gap-1 text-sm font-medium text-amber-900 hover:underline">前往账户调整<ArrowRight className="size-4" aria-hidden="true" /></Link></div>}</div>}</QueryState></Modal>
}

function SectionTitle({ icon, title }: { icon: ReactNode; title: string }) {
  return <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-3 text-sm font-semibold text-slate-800">{icon}{title}</div>
}

function Detail({ label, value, mono, wide }: { label: string; value: ReactNode; mono?: boolean; wide?: boolean }) {
  return <div className={wide ? 'col-span-2 min-w-0' : 'min-w-0'}><dt className="text-xs text-slate-500">{label}</dt><dd className={mono ? 'mt-1.5 break-all font-mono text-xs text-slate-800' : 'mt-1.5 break-words text-slate-800'}>{value}</dd></div>
}

function PriceSnapshot({ label, value }: { label: string; value: string }) {
  return <div className="rounded-lg bg-slate-50 p-3"><p className="text-slate-400">{label}</p><p className="mt-1.5 break-words font-medium tabular-nums text-slate-700">{value}</p></div>
}
