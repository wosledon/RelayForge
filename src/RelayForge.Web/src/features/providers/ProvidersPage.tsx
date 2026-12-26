import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, Boxes, CheckCircle2, Plus, RefreshCw, Search, ServerCog, Unplug, XCircle } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useToast } from '../../app/toast-context'
import { Badge, Button, Card, ConfirmDialog, CursorPagination, EmptyState, Input, LinkButton, PageHeader, QueryState, Select, StatusBadge } from '../../components/ui'
import { api } from '../../lib/api'
import { normalizeCatalogStatus, normalizeList, normalizeProvider } from '../../lib/adapters'
import { formatRelativeTime } from '../../lib/format'
import { useCursorStack } from '../../lib/hooks'
import type { ConnectionTestResult, Provider } from '../../lib/types'

function normalizeTestResult(value: unknown): ConnectionTestResult {
  const item = value && typeof value === 'object' ? value as Record<string, unknown> : {}
  const success = item.success === true || item.status === 'success' || item.status === 'healthy' || item.ok === true
  return {
    success,
    message: typeof item.message === 'string' ? item.message : typeof item.detail === 'string' ? item.detail : undefined,
    statusCode: typeof item.statusCode === 'number' ? item.statusCode : undefined,
    elapsedMs: typeof item.elapsedMs === 'number' ? item.elapsedMs : undefined,
    latencyMs: typeof item.elapsedMs === 'number' ? item.elapsedMs : typeof item.latencyMs === 'number' ? item.latencyMs : undefined,
    modelCount: typeof item.modelCount === 'number' ? item.modelCount : undefined,
  }
}

export default function ProvidersPage() {
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('all')
  const [confirmProvider, setConfirmProvider] = useState<Provider | null>(null)
  const [testResults, setTestResults] = useState<Record<string, ConnectionTestResult>>({})
  const pagination = useCursorStack()
  const toast = useToast()
  const queryClient = useQueryClient()

  const providersQuery = useQuery({
    queryKey: ['providers', pagination.cursor],
    queryFn: async () => normalizeList(await api.get<unknown>('/providers'), normalizeProvider),
  })
  const catalogQuery = useQuery({
    queryKey: ['catalog', 'status'],
    queryFn: async () => normalizeCatalogStatus(await api.get<unknown>('/catalog/status')),
  })

  const testMutation = useMutation({
    mutationFn: async (provider: Provider) => ({ id: provider.id, result: normalizeTestResult(await api.post<unknown>(`/providers/${provider.id}/test`)) }),
    onSuccess: ({ id, result }) => {
      setTestResults((items) => ({ ...items, [id]: result }))
      if (result.success) toast.success(result.message || '连接测试成功')
      else toast.error(result.message || '连接测试失败，请检查 URL 与凭据')
      queryClient.invalidateQueries({ queryKey: ['providers'] })
    },
    onError: (error, provider) => {
      setTestResults((items) => ({ ...items, [provider.id]: { success: false, message: error.message } }))
      toast.error(error)
    },
  })
  const toggleMutation = useMutation({
    mutationFn: (provider: Provider) => api.patch(`/providers/${provider.id}`, { status: provider.enabled ? 'disabled' : 'active' }),
    onSuccess: (_, provider) => {
      toast.success(provider.enabled ? `已禁用 ${provider.name}，新请求将无法路由到此提供商` : `已启用 ${provider.name}`)
      setConfirmProvider(null)
      queryClient.invalidateQueries({ queryKey: ['providers'] })
    },
    onError: toast.error,
  })
  const refreshCatalog = useMutation({
    mutationFn: () => api.post('/catalog/refresh'),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['catalog'] })
      toast.success('models.dev 目录已刷新')
    },
    onError: toast.error,
  })

  const providers = providersQuery.data?.items || []
  const filtered = providers.filter((provider) => {
    const matchesSearch = `${provider.name} ${provider.baseUrl} ${provider.catalogProviderId || ''}`.toLowerCase().includes(search.toLowerCase())
    const matchesStatus = status === 'all' || (status === 'enabled' ? provider.enabled : !provider.enabled)
    return matchesSearch && matchesStatus
  })
  const testingId = testMutation.isPending ? testMutation.variables?.id : undefined

  return (
    <>
      <PageHeader
        title="上游提供商"
        description="管理 OpenAI 兼容连接、凭据状态与可用模型。模型始终依附于提供商配置。"
        actions={<LinkButton to="/providers/new" variant="primary"><Plus className="size-4" aria-hidden="true" />添加提供商</LinkButton>}
      />

      <div className="mb-5 grid gap-4 sm:grid-cols-3">
        <Card className="flex items-center gap-3 p-4"><span className="grid size-9 place-items-center rounded-lg bg-teal-50 text-teal-800"><ServerCog className="size-[18px]" aria-hidden="true" /></span><div><p className="text-xs text-slate-500">当前页提供商</p><p className="mt-0.5 text-xl font-semibold text-slate-950">{formatCount(providers.length)}</p></div></Card>
        <Card className="flex items-center gap-3 p-4"><span className="grid size-9 place-items-center rounded-lg bg-emerald-50 text-emerald-700"><CheckCircle2 className="size-[18px]" aria-hidden="true" /></span><div><p className="text-xs text-slate-500">已启用</p><p className="mt-0.5 text-xl font-semibold text-slate-950">{formatCount(providers.filter((item) => item.enabled).length)}</p></div></Card>
        <Card className="flex items-center gap-3 p-4"><span className="grid size-9 place-items-center rounded-lg bg-sky-50 text-sky-700"><Boxes className="size-[18px]" aria-hidden="true" /></span><div><p className="text-xs text-slate-500">当前页模型</p><p className="mt-0.5 text-xl font-semibold text-slate-950">{formatCount(providers.reduce((sum, item) => sum + item.modelCount, 0))}</p></div></Card>
      </div>

      <Card className="overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center">
          <div className="relative flex-1"><Search className="pointer-events-none absolute left-3 top-3.5 size-4 text-slate-400" aria-hidden="true" /><Input value={search} onChange={(event) => setSearch(event.target.value)} className="pl-10" placeholder="搜索名称、Base URL 或目录 ID" aria-label="搜索提供商" /></div>
          <Select value={status} onChange={(event) => setStatus(event.target.value)} className="sm:w-36" aria-label="按状态筛选"><option value="all">全部状态</option><option value="enabled">已启用</option><option value="disabled">已禁用</option></Select>
          <Button variant="ghost" onClick={() => providersQuery.refetch()} aria-label="刷新提供商列表"><RefreshCw className="size-4" aria-hidden="true" /><span className="hidden sm:inline">刷新</span></Button>
        </div>
        <QueryState
          isLoading={providersQuery.isLoading}
          error={providersQuery.error}
          onRetry={() => providersQuery.refetch()}
          isEmpty={!providers.length}
          emptyTitle="尚未配置上游提供商"
          emptyDescription="从 models.dev 目录导入，或添加自定义 OpenAI 兼容端点。"
          emptyAction={<LinkButton to="/providers/new" variant="primary"><Plus className="size-4" aria-hidden="true" />添加第一个提供商</LinkButton>}
        >
          {!filtered.length ? <EmptyState title="没有匹配的提供商" description="尝试调整关键字或状态筛选。" action={<Button size="sm" onClick={() => { setSearch(''); setStatus('all') }}>清除筛选</Button>} /> : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[940px] text-left text-sm">
                <thead className="bg-slate-50/70 text-xs text-slate-500"><tr><th className="px-5 py-3 font-medium">提供商</th><th className="px-5 py-3 font-medium">状态</th><th className="px-5 py-3 font-medium">模型</th><th className="px-5 py-3 font-medium">凭据</th><th className="px-5 py-3 font-medium">连接测试</th><th className="px-5 py-3 text-right font-medium">操作</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((provider) => {
                    const result = testResults[provider.id]
                    return (
                      <tr key={provider.id} className="group hover:bg-slate-50/60">
                        <td className="max-w-sm px-5 py-4"><Link to={`/providers/${provider.id}`} className="flex items-center gap-3"><ProviderMark name={provider.name} /><span className="min-w-0"><span className="block truncate font-semibold text-slate-900 group-hover:text-teal-800">{provider.name}</span><span className="mt-1 block truncate font-mono text-[11px] text-slate-400">{provider.baseUrl || '未设置 Base URL'}</span></span></Link></td>
                        <td className="px-5 py-4"><StatusBadge status={provider.status} enabled={provider.enabled} />{provider.catalogProviderId && <Badge className="ml-2" tone="info">目录导入</Badge>}</td>
                        <td className="px-5 py-4"><Link to={`/providers/${provider.id}`} className="inline-flex items-center gap-1.5 font-medium text-slate-700 hover:text-teal-800">{provider.modelCount} 个<ArrowRight className="size-3.5" aria-hidden="true" /></Link></td>
                        <td className="px-5 py-4"><span className="font-mono text-xs text-slate-500">{provider.hasCredential ? '已配置（只写）' : '未配置'}</span></td>
                        <td className="max-w-52 px-5 py-4">{result ? <div className={`flex items-start gap-1.5 text-xs ${result.success ? 'text-emerald-700' : 'text-red-700'}`}>{result.success ? <CheckCircle2 className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" /> : <XCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />}<span className="line-clamp-2">{result.message || (result.success ? '连接正常' : '连接失败')}</span></div> : <div className="text-xs text-slate-400">{provider.lastTestStatus || '尚未测试'}<p className="mt-1">{formatRelativeTime(provider.lastTestAt)}</p></div>}</td>
                        <td className="px-5 py-4"><div className="flex justify-end gap-1"><Button size="sm" onClick={() => testMutation.mutate(provider)} loading={testingId === provider.id}><Unplug className="size-3.5" aria-hidden="true" />测试</Button><Button size="sm" variant="ghost" onClick={() => setConfirmProvider(provider)}>{provider.enabled ? '禁用' : '启用'}</Button><LinkButton to={`/providers/${provider.id}`} size="sm" variant="secondary">详情</LinkButton></div></td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </QueryState>
        <CursorPagination nextCursor={providersQuery.data?.nextCursor} total={providersQuery.data?.total} hasPrevious={pagination.hasPrevious} onNext={() => providersQuery.data?.nextCursor && pagination.next(providersQuery.data.nextCursor)} onPrevious={pagination.previous} />
      </Card>

      <div className="mt-4 flex flex-col gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-500 sm:flex-row sm:items-center">
        <span className="flex items-center gap-2"><RefreshCw className={`size-3.5 ${refreshCatalog.isPending ? 'animate-spin' : ''}`} aria-hidden="true" />models.dev 快照：{formatRelativeTime(catalogQuery.data?.snapshotAt)}</span>
        <span className="hidden text-slate-300 sm:inline">·</span>
        <span>刷新只同步目录元数据，不会自动启用模型或覆盖销售价格。</span>
        <Button variant="ghost" size="sm" className="sm:ml-auto" onClick={() => refreshCatalog.mutate()} loading={refreshCatalog.isPending}>立即同步</Button>
      </div>

      <ConfirmDialog
        open={Boolean(confirmProvider)}
        onClose={() => setConfirmProvider(null)}
        onConfirm={() => confirmProvider && toggleMutation.mutate(confirmProvider)}
        title={confirmProvider?.enabled ? '禁用提供商？' : '启用提供商？'}
        description={confirmProvider?.enabled ? <>禁用 <strong>{confirmProvider.name}</strong> 后，使用其模型的新请求将立即被拒绝。历史请求、价格和流水会保留。</> : <>启用 <strong>{confirmProvider?.name}</strong> 后，其已启用模型可重新参与请求路由。</>}
        confirmLabel={confirmProvider?.enabled ? '确认禁用' : '确认启用'}
        danger={confirmProvider?.enabled}
        loading={toggleMutation.isPending}
      />
    </>
  )
}

function ProviderMark({ name }: { name: string }) {
  return <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-slate-200 bg-slate-50 text-sm font-semibold text-teal-900">{name.slice(0, 1).toUpperCase()}</span>
}

function formatCount(value: number) {
  return new Intl.NumberFormat('zh-CN').format(value)
}
