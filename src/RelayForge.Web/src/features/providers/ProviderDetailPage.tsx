import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertTriangle,
  Box,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CircleDollarSign,
  CloudDownload,
  History,
  Info,
  KeyRound,
  ListPlus,
  Pencil,
  Plus,
  Settings2,
  ShieldCheck,
  Unplug,
  XCircle,
} from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { useParams } from 'react-router-dom'
import { z } from 'zod'
import { useToast } from '../../app/toast-context'
import { Badge, Button, Card, CardHeader, ConfirmDialog, Field, FormError, Input, Modal, PageHeader, QueryState, Select, StatusBadge } from '../../components/ui'
import { api, queryString } from '../../lib/api'
import { normalizeAvailableModel, normalizeCatalogModel, normalizeList, normalizePrice, normalizeProvider, normalizeProviderModel } from '../../lib/adapters'
import { cx, formatCompactNumber, formatDateTime, formatMoney, formatPrice, formatRelativeTime, toIsoDateTime } from '../../lib/format'
import type { ConnectionTestResult, ModelPrice, Provider, ProviderModel } from '../../lib/types'

const capabilityOptions = [['chat', 'Chat'], ['responses', 'Responses'], ['embeddings', 'Embeddings'], ['tools', '工具调用'], ['vision', '视觉'], ['reasoning', '推理']] as const

export default function ProviderDetailPage() {
  const { id = '' } = useParams()
  const toast = useToast()
  const queryClient = useQueryClient()
  const [tab, setTab] = useState<'models' | 'connection'>('models')
  const [expandedModel, setExpandedModel] = useState<string | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [credentialOpen, setCredentialOpen] = useState(false)
  const [addModelsOpen, setAddModelsOpen] = useState(false)
  const [editModel, setEditModel] = useState<ProviderModel | null>(null)
  const [priceModel, setPriceModel] = useState<ProviderModel | null>(null)
  const [toggleModel, setToggleModel] = useState<ProviderModel | null>(null)
  const [closePrice, setClosePrice] = useState<{ model: ProviderModel; price: ModelPrice } | null>(null)
  const [disableOpen, setDisableOpen] = useState(false)
  const [testResult, setTestResult] = useState<ConnectionTestResult | null>(null)

  const providerQuery = useQuery({
    queryKey: ['providers', id],
    queryFn: async () => normalizeProvider(await api.get<unknown>(`/providers/${id}`)),
    enabled: Boolean(id),
  })
  const modelsQuery = useQuery({
    queryKey: ['providers', id, 'models'],
    queryFn: async () => normalizeList(await api.get<unknown>(`/providers/${id}/models`), normalizeProviderModel),
    enabled: Boolean(id),
  })
  const catalogModelsQuery = useQuery({
    queryKey: ['catalog', 'providers', providerQuery.data?.catalogProviderId, 'models'],
    queryFn: async () => normalizeList(await api.get<unknown>(`/catalog/providers/${providerQuery.data?.catalogProviderId}/models`), normalizeCatalogModel),
    enabled: Boolean(providerQuery.data?.catalogProviderId),
  })
  const provider = providerQuery.data
  const models = modelsQuery.data?.items.length ? modelsQuery.data.items : provider?.models || []
  const catalogModels = catalogModelsQuery.data?.items || []
  const currentCatalogIds = new Set(models.map((model) => model.providerModelId))
  const missingCatalogModels = catalogModels.filter((model) => !currentCatalogIds.has(model.id))
  const removedCatalogModels = models.filter((model) => model.catalogModelId && !catalogModels.some((item) => item.id === model.catalogModelId))

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['providers'] }),
      queryClient.invalidateQueries({ queryKey: ['api-keys'] }),
    ])
  }
  const testMutation = useMutation({
    mutationFn: async () => normalizeTestResult(await api.post<unknown>(`/providers/${id}/test`)),
    onSuccess: (result) => {
      setTestResult(result)
      if (result.success) toast.success(result.message || '连接测试成功')
      else toast.error(result.message || '连接测试失败')
      queryClient.invalidateQueries({ queryKey: ['providers', id] })
    },
    onError: (error) => { setTestResult({ success: false, message: error.message }); toast.error(error) },
  })
  const statusMutation = useMutation({
    mutationFn: (enabled: boolean) => api.patch(`/providers/${id}`, { status: enabled ? 'active' : 'disabled' }),
    onSuccess: async (_, enabled) => {
      toast.success(enabled ? '提供商已启用' : '提供商已禁用')
      setDisableOpen(false)
      await invalidate()
    },
    onError: toast.error,
  })
  const modelStatusMutation = useMutation({
    mutationFn: (model: ProviderModel) => api.patch(`/providers/${id}/models/${model.id}`, { status: model.enabled ? 'disabled' : 'active' }),
    onSuccess: async (_, model) => {
      toast.success(model.enabled ? `已禁用 ${model.publicName}` : `已启用 ${model.publicName}`)
      setToggleModel(null)
      await invalidate()
    },
    onError: toast.error,
  })
  const closePriceMutation = useMutation({
    mutationFn: ({ model, price }: { model: ProviderModel; price: ModelPrice }) => api.post(`/providers/${id}/models/${model.id}/prices/${price.id}/close`),
    onSuccess: async () => {
      toast.success('价格版本已关闭，历史请求仍保留原价格快照')
      setClosePrice(null)
      await queryClient.invalidateQueries({ queryKey: ['providers', id, 'models'] })
    },
    onError: toast.error,
  })

  return (
    <>
      <PageHeader
        title={provider?.name || '提供商详情'}
        description={provider?.baseUrl || '查看上游连接、模型与销售价格。'}
        back={{ to: '/providers', label: '返回提供商列表' }}
        actions={provider ? <><Button onClick={() => testMutation.mutate()} loading={testMutation.isPending}><Unplug className="size-4" aria-hidden="true" />测试连接</Button><Button onClick={() => setSettingsOpen(true)}><Settings2 className="size-4" aria-hidden="true" />连接设置</Button><Button variant={provider.enabled ? 'secondary' : 'primary'} onClick={() => provider.enabled ? setDisableOpen(true) : statusMutation.mutate(true)}>{provider.enabled ? '禁用提供商' : '启用提供商'}</Button></> : undefined}
      />

      <QueryState isLoading={providerQuery.isLoading} error={providerQuery.error} onRetry={() => providerQuery.refetch()}>
        {provider && <>
          <div className="mb-5 grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_repeat(3,minmax(140px,.5fr))]">
            <Card className="flex items-center gap-4 p-5"><span className="grid size-12 shrink-0 place-items-center rounded-xl bg-emerald-950 text-lg font-semibold text-lime-300">{provider.name.slice(0, 1).toUpperCase()}</span><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h2 className="truncate font-semibold text-slate-950">{provider.name}</h2><StatusBadge status={provider.status} enabled={provider.enabled} /></div><p className="mt-1.5 truncate font-mono text-xs text-slate-500">{provider.baseUrl}</p><p className="mt-1 text-xs text-slate-400">ID: {provider.providerId}</p></div></Card>
            <InfoCard label="已配置模型" value={`${models.length || provider.modelCount} 个`} icon={<Box className="size-[18px]" aria-hidden="true" />} />
            <InfoCard label="目录来源" value={provider.catalogProviderId || '自定义'} icon={<CloudDownload className="size-[18px]" aria-hidden="true" />} mono={Boolean(provider.catalogProviderId)} />
            <InfoCard label="最近测试" value={testResult ? (testResult.success ? '连接正常' : '连接失败') : provider.lastTestStatus || '尚未测试'} note={formatRelativeTime(provider.lastTestAt)} icon={testResult?.success === false ? <XCircle className="size-[18px] text-red-600" aria-hidden="true" /> : <ShieldCheck className="size-[18px]" aria-hidden="true" />} />
          </div>

          {testResult && <div className={cx('mb-5 flex items-start gap-3 rounded-xl border p-4 text-sm', testResult.success ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-red-200 bg-red-50 text-red-900')} role="status">{testResult.success ? <CheckCircle2 className="mt-0.5 size-5 shrink-0" aria-hidden="true" /> : <XCircle className="mt-0.5 size-5 shrink-0" aria-hidden="true" />}<div className="flex-1"><p className="font-medium">{testResult.success ? '上游连接测试成功' : '上游连接测试失败'}</p><p className="mt-1 leading-5 opacity-80">{testResult.message || (testResult.success ? '服务可访问，未执行计费模型调用。' : '请检查 Base URL、认证 Header 与凭据。')}</p></div>{testResult.latencyMs !== undefined && <span className="text-xs tabular-nums">{testResult.latencyMs} ms</span>}</div>}

          {provider.catalogProviderId && !catalogModelsQuery.isLoading && !catalogModelsQuery.error && (missingCatalogModels.length > 0 || removedCatalogModels.length > 0) && <div className="mb-5 flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center"><AlertTriangle className="size-5 shrink-0 text-amber-700" aria-hidden="true" /><div className="flex-1 text-sm leading-6 text-amber-950"><span className="font-medium">目录与当前配置存在差异。</span>{missingCatalogModels.length > 0 && ` ${missingCatalogModels.length} 个目录模型尚未添加。`}{removedCatalogModels.length > 0 && ` ${removedCatalogModels.length} 个已选模型不在最新目录中，仍会保留。`}<span className="text-amber-800/75"> 不会自动修改销售价格。</span></div><Button size="sm" onClick={() => setAddModelsOpen(true)}>查看模型</Button></div>}

          <div className="mb-5 flex gap-1 border-b border-slate-200" role="tablist" aria-label="提供商配置"><button role="tab" aria-selected={tab === 'models'} onClick={() => setTab('models')} className={cx('min-h-11 border-b-2 px-4 text-sm font-medium', tab === 'models' ? 'border-teal-800 text-teal-900' : 'border-transparent text-slate-500 hover:text-slate-900')}>模型与价格<span className="ml-2 rounded-md bg-slate-100 px-1.5 py-0.5 text-xs">{models.length}</span></button><button role="tab" aria-selected={tab === 'connection'} onClick={() => setTab('connection')} className={cx('min-h-11 border-b-2 px-4 text-sm font-medium', tab === 'connection' ? 'border-teal-800 text-teal-900' : 'border-transparent text-slate-500 hover:text-slate-900')}>连接与凭据</button></div>

          {tab === 'models' ? (
            <Card className="overflow-hidden">
              <CardHeader title="供应商模型" description="公开名对客户端可见；价格修改会创建新版本，不影响历史账单。" action={<Button variant="primary" size="sm" onClick={() => setAddModelsOpen(true)}><ListPlus className="size-4" aria-hidden="true" />添加模型</Button>} />
              <QueryState isLoading={modelsQuery.isLoading && !models.length} error={modelsQuery.error} onRetry={() => modelsQuery.refetch()} isEmpty={!models.length} emptyTitle="此提供商还没有模型" emptyDescription="从目录与实时清单选择，或添加自定义模型。模型不能脱离提供商单独创建。" emptyAction={<Button variant="primary" onClick={() => setAddModelsOpen(true)}><Plus className="size-4" aria-hidden="true" />添加模型</Button>}>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[980px] text-left text-sm">
                    <thead className="bg-slate-50/70 text-xs text-slate-500"><tr><th className="px-5 py-3 font-medium">模型</th><th className="px-5 py-3 font-medium">能力</th><th className="px-5 py-3 font-medium">当前销售价 / 百万 Token</th><th className="px-5 py-3 font-medium">状态</th><th className="px-5 py-3 text-right font-medium">操作</th></tr></thead>
                    <tbody className="divide-y divide-slate-100">
                      {models.map((model) => <ModelRows key={model.id} model={model} expanded={expandedModel === model.id} onToggleExpand={() => setExpandedModel(expandedModel === model.id ? null : model.id)} onEdit={() => setEditModel(model)} onNewPrice={() => setPriceModel(model)} onToggleStatus={() => setToggleModel(model)} onClosePrice={(price) => setClosePrice({ model, price })} providerId={id} />)}
                    </tbody>
                  </table>
                </div>
              </QueryState>
            </Card>
          ) : (
            <div className="grid gap-5 lg:grid-cols-2">
              <Card><CardHeader title="连接参数" action={<Button size="sm" onClick={() => setSettingsOpen(true)}><Pencil className="size-3.5" aria-hidden="true" />编辑</Button>} /><dl className="divide-y divide-slate-100 px-5"><DetailRow label="Base URL" value={<span className="break-all font-mono text-xs">{provider.baseUrl}</span>} /><DetailRow label="认证 Header" value={<span className="font-mono text-xs">{provider.authHeader || 'Authorization'}</span>} /><DetailRow label="Organization" value={provider.organization || '未设置'} /><DetailRow label="Project" value={provider.project || '未设置'} /><DetailRow label="连接超时" value={provider.connectTimeoutMs ? `${provider.connectTimeoutMs} ms` : '服务端默认'} /><DetailRow label="响应超时" value={provider.responseTimeoutMs ? `${provider.responseTimeoutMs} ms` : '服务端默认'} /><DetailRow label="最大并发" value={provider.maxConcurrentRequests || '服务端默认'} /></dl></Card>
              <Card><CardHeader title="供应商凭据" description="凭据加密保存在服务端，任何查询都不会返回明文。" action={<Button size="sm" onClick={() => setCredentialOpen(true)}><KeyRound className="size-3.5" aria-hidden="true" />更新凭据</Button>} /><div className="p-5"><div className="rounded-xl border border-slate-200 bg-slate-50 p-4"><div className="flex items-center gap-2 text-sm font-medium text-slate-800"><ShieldCheck className="size-4 text-emerald-700" aria-hidden="true" />Write-only credential</div><p className="mt-3 font-mono text-sm tracking-wider text-slate-600">{provider.hasCredential ? '••••••••••••••••' : '未配置凭据'}</p><p className="mt-3 text-xs leading-5 text-slate-500">如上游轮换密钥，请在此写入新值。旧明文不会显示，也无法恢复。</p></div><div className="mt-4 flex items-start gap-2 text-xs leading-5 text-slate-500"><Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />更新后建议立即执行一次连接测试。测试只访问模型列表等不计费端点。</div><Button className="mt-5 w-full" onClick={() => testMutation.mutate()} loading={testMutation.isPending}><Unplug className="size-4" aria-hidden="true" />测试当前连接</Button></div></Card>
            </div>
          )}
        </>}
      </QueryState>

      {provider && <ProviderSettingsModal key={provider.id} provider={provider} open={settingsOpen} onClose={() => setSettingsOpen(false)} />}
      {provider && <CredentialModal provider={provider} open={credentialOpen} onClose={() => setCredentialOpen(false)} />}
      {provider && <AddModelsModal provider={provider} open={addModelsOpen} onClose={() => setAddModelsOpen(false)} existingModels={models} />}
      {editModel && <EditModelModal key={editModel.id} providerId={id} model={editModel} onClose={() => setEditModel(null)} />}
      {priceModel && <NewPriceModal key={priceModel.id} providerId={id} model={priceModel} onClose={() => setPriceModel(null)} />}

      <ConfirmDialog open={disableOpen} onClose={() => setDisableOpen(false)} onConfirm={() => statusMutation.mutate(false)} title="禁用提供商？" description={<>禁用 <strong>{provider?.name}</strong> 后，其所有模型的新请求都会立即被拒绝。历史配置与账单数据会保留。</>} confirmLabel="确认禁用" danger loading={statusMutation.isPending} />
      <ConfirmDialog open={Boolean(toggleModel)} onClose={() => setToggleModel(null)} onConfirm={() => toggleModel && modelStatusMutation.mutate(toggleModel)} title={toggleModel?.enabled ? '禁用模型？' : '启用模型？'} description={toggleModel?.enabled ? <>客户端将无法再通过 <span className="font-mono">{toggleModel.publicName}</span> 发起新请求，其他模型不受影响。</> : <>模型 <span className="font-mono">{toggleModel?.publicName}</span> 将重新对已授权 API Key 可见。</>} confirmLabel={toggleModel?.enabled ? '确认禁用' : '确认启用'} danger={toggleModel?.enabled} loading={modelStatusMutation.isPending} />
      <ConfirmDialog open={Boolean(closePrice)} onClose={() => setClosePrice(null)} onConfirm={() => closePrice && closePriceMutation.mutate(closePrice)} title="关闭当前价格版本？" description={<>关闭后需要创建新价格才能继续计费。已产生的请求继续使用其价格快照，此操作不会改写历史流水。</>} confirmLabel="关闭价格版本" danger loading={closePriceMutation.isPending} />
    </>
  )
}

function ModelRows({ model, providerId, expanded, onToggleExpand, onEdit, onNewPrice, onToggleStatus, onClosePrice }: { model: ProviderModel; providerId: string; expanded: boolean; onToggleExpand: () => void; onEdit: () => void; onNewPrice: () => void; onToggleStatus: () => void; onClosePrice: (price: ModelPrice) => void }) {
  return <>
    <tr className={cx('hover:bg-slate-50/60', expanded && 'bg-slate-50/60')}>
      <td className="max-w-xs px-5 py-4"><div className="flex items-start gap-2"><span className="min-w-0"><span className="block truncate font-medium text-slate-900">{model.publicName}</span><span className="mt-1 block truncate font-mono text-[11px] text-slate-400">{model.providerModelId}</span></span>{model.catalogModelId && <Badge className="mt-0.5" tone="info">目录</Badge>}</div></td>
      <td className="px-5 py-4"><div className="flex max-w-48 flex-wrap gap-1">{model.capabilities.length ? model.capabilities.slice(0, 3).map((item) => <Badge key={item}>{capabilityOptions.find(([key]) => key === item)?.[1] || item}</Badge>) : <span className="text-xs text-slate-400">未声明</span>}</div>{model.contextLimit && <p className="mt-1.5 text-xs text-slate-400">上下文 {formatCompactNumber(model.contextLimit)}</p>}</td>
      <td className="px-5 py-4">{model.currentPrice ? <div className="space-y-1 text-xs tabular-nums text-slate-600"><p>输入 <span className="float-right ml-4 font-medium text-slate-800">{formatMoney(model.currentPrice.inputPerMillionTokens, model.currentPrice.currency)}</span></p><p>缓存 <span className="float-right ml-4">{formatMoney(model.currentPrice.cachedInputPerMillionTokens, model.currentPrice.currency)}</span></p><p>输出 <span className="float-right ml-4 font-medium text-slate-800">{formatMoney(model.currentPrice.outputPerMillionTokens, model.currentPrice.currency)}</span></p></div> : <Badge tone="warning">未配置价格</Badge>}</td>
      <td className="px-5 py-4"><StatusBadge enabled={model.enabled} /></td>
      <td className="px-5 py-4"><div className="flex justify-end gap-1"><Button size="sm" variant="ghost" onClick={onEdit} aria-label={`编辑 ${model.publicName}`}><Pencil className="size-3.5" aria-hidden="true" />编辑</Button><Button size="sm" variant="ghost" onClick={onNewPrice}><CircleDollarSign className="size-3.5" aria-hidden="true" />新价格</Button><Button size="sm" variant="ghost" onClick={onToggleStatus}>{model.enabled ? '禁用' : '启用'}</Button><Button size="sm" variant="secondary" onClick={onToggleExpand} aria-expanded={expanded}>价格历史{expanded ? <ChevronUp className="size-3.5" aria-hidden="true" /> : <ChevronDown className="size-3.5" aria-hidden="true" />}</Button></div></td>
    </tr>
    {expanded && <tr><td colSpan={5} className="bg-slate-50/70 px-5 py-4"><PriceHistory providerId={providerId} model={model} onClosePrice={onClosePrice} /></td></tr>}
  </>
}

function PriceHistory({ providerId, model, onClosePrice }: { providerId: string; model: ProviderModel; onClosePrice: (price: ModelPrice) => void }) {
  const query = useQuery({ queryKey: ['providers', providerId, 'models', model.id, 'prices'], queryFn: async () => normalizeList(await api.get<unknown>(`/providers/${providerId}/models/${model.id}/prices`), normalizePrice) })
  return <div className="overflow-hidden rounded-lg border border-slate-200 bg-white"><div className="flex items-center gap-2 border-b border-slate-100 px-4 py-3"><History className="size-4 text-slate-400" aria-hidden="true" /><h3 className="text-xs font-semibold text-slate-800">不可变价格历史</h3></div><QueryState isLoading={query.isLoading} error={query.error} onRetry={() => query.refetch()} isEmpty={!query.data?.items.length} emptyTitle="暂无价格版本" loadingRows={2}><table className="w-full text-left text-xs"><thead className="text-slate-400"><tr><th className="px-4 py-2 font-medium">生效区间</th><th className="px-4 py-2 font-medium">输入</th><th className="px-4 py-2 font-medium">缓存输入</th><th className="px-4 py-2 font-medium">输出</th><th className="px-4 py-2 font-medium">状态</th><th className="px-4 py-2" /></tr></thead><tbody className="divide-y divide-slate-100">{query.data?.items.map((price) => <tr key={price.id}><td className="px-4 py-3 text-slate-600">{formatDateTime(price.effectiveFrom)}<br /><span className="text-slate-400">至 {price.effectiveTo ? formatDateTime(price.effectiveTo) : '长期有效'}</span></td><td className="px-4 py-3 tabular-nums">{formatPrice(price.inputPerMillionTokens, price.currency)}</td><td className="px-4 py-3 tabular-nums">{formatPrice(price.cachedInputPerMillionTokens, price.currency)}</td><td className="px-4 py-3 tabular-nums">{formatPrice(price.outputPerMillionTokens, price.currency)}</td><td className="px-4 py-3"><StatusBadge status={price.isCurrent ? 'active' : 'closed'} /></td><td className="px-4 py-3 text-right">{price.isCurrent && price.id && <Button size="sm" variant="ghost" className="text-red-700" onClick={() => onClosePrice(price)}>关闭</Button>}</td></tr>)}</tbody></table></QueryState></div>
}

const settingsSchema = z.object({
  name: z.string().trim().min(1, '请输入名称'),
  baseUrl: z.string().trim().url('请输入完整 URL'),
  authHeaderName: z.string().trim().min(1, '请输入认证 Header'),
  authScheme: z.string().trim().optional(),
  connectTimeoutMs: z.number().int().min(1).max(300000),
  responseTimeoutMs: z.number().int().min(1).max(3600000),
  maxConcurrentRequests: z.number().int().min(1).max(10000),
  organization: z.string().trim().optional(),
  project: z.string().trim().optional(),
})
type SettingsForm = z.infer<typeof settingsSchema>

function ProviderSettingsModal({ provider, open, onClose }: { provider: Provider; open: boolean; onClose: () => void }) {
  const toast = useToast()
  const queryClient = useQueryClient()
  const form = useForm<SettingsForm>({ resolver: zodResolver(settingsSchema), defaultValues: { name: provider.name, baseUrl: provider.baseUrl, authHeaderName: provider.authHeader || 'Authorization', authScheme: provider.authScheme || 'Bearer', connectTimeoutMs: provider.connectTimeoutMs || 10000, responseTimeoutMs: provider.responseTimeoutMs || 120000, maxConcurrentRequests: provider.maxConcurrentRequests || 20, organization: provider.organization || '', project: provider.project || '' } })
  const mutation = useMutation({ mutationFn: (values: SettingsForm) => api.patch(`/providers/${provider.id}`, values), onSuccess: async () => { toast.success('连接设置已保存'); onClose(); await queryClient.invalidateQueries({ queryKey: ['providers'] }) } })
  return <Modal open={open} onClose={onClose} title="连接设置" description="修改上游 URL、超时与并发限制。" size="lg"><form className="space-y-5" onSubmit={form.handleSubmit((values) => mutation.mutate(values))}><FormError error={mutation.error} /><div className="grid gap-5 sm:grid-cols-2"><Field id="settings-name" label="显示名称" required error={form.formState.errors.name?.message}><Input id="settings-name" {...form.register('name')} /></Field><Field id="settings-url" label="Base URL" required error={form.formState.errors.baseUrl?.message}><Input id="settings-url" className="font-mono text-xs" {...form.register('baseUrl')} /></Field></div><div className="grid gap-5 sm:grid-cols-2"><Field id="settings-auth-header" label="认证 Header 名称" required error={form.formState.errors.authHeaderName?.message}><Input id="settings-auth-header" className="font-mono" {...form.register('authHeaderName')} /></Field><Field id="settings-auth-scheme" label="认证 Scheme"><Input id="settings-auth-scheme" className="font-mono" placeholder="Bearer" {...form.register('authScheme')} /></Field></div><div className="grid gap-5 sm:grid-cols-3"><Field id="connect-timeout" label="连接超时（ms）" error={form.formState.errors.connectTimeoutMs?.message}><Input id="connect-timeout" type="number" min="1" {...form.register('connectTimeoutMs', { valueAsNumber: true })} /></Field><Field id="response-timeout" label="响应超时（ms）" error={form.formState.errors.responseTimeoutMs?.message}><Input id="response-timeout" type="number" min="1" {...form.register('responseTimeoutMs', { valueAsNumber: true })} /></Field><Field id="max-concurrency" label="最大并发请求" error={form.formState.errors.maxConcurrentRequests?.message}><Input id="max-concurrency" type="number" min="1" {...form.register('maxConcurrentRequests', { valueAsNumber: true })} /></Field></div><div className="grid gap-5 sm:grid-cols-2"><Field id="settings-org" label="Organization"><Input id="settings-org" {...form.register('organization')} /></Field><Field id="settings-project" label="Project"><Input id="settings-project" {...form.register('project')} /></Field></div><div className="flex justify-end gap-2 pt-2"><Button type="button" onClick={onClose}>取消</Button><Button type="submit" variant="primary" loading={mutation.isPending}>保存设置</Button></div></form></Modal>
}

const credentialSchema = z.object({ credential: z.string().min(1, '请输入新的供应商凭据'), authHeaderName: z.string().trim().min(1, '请输入认证 Header'), authScheme: z.string().trim().optional() })
type CredentialForm = z.infer<typeof credentialSchema>
function CredentialModal({ provider, open, onClose }: { provider: Provider; open: boolean; onClose: () => void }) {
  const toast = useToast()
  const queryClient = useQueryClient()
  const form = useForm<CredentialForm>({ resolver: zodResolver(credentialSchema), defaultValues: { credential: '', authHeaderName: provider.authHeader || 'Authorization', authScheme: provider.authScheme || 'Bearer' } })
  const mutation = useMutation({ mutationFn: (values: CredentialForm) => api.put(`/providers/${provider.id}/credential`, values), onSuccess: async () => { toast.success('凭据已更新'); form.reset(); onClose(); await queryClient.invalidateQueries({ queryKey: ['providers', provider.id] }) } })
  const close = () => { if (!mutation.isPending) { form.reset(); mutation.reset(); onClose() } }
  return <Modal open={open} onClose={close} title="更新供应商凭据" description="新凭据只写不读。保存后旧凭据无法通过管理后台恢复。" size="sm"><form className="space-y-4" onSubmit={form.handleSubmit((values) => mutation.mutate(values))}><FormError error={mutation.error} /><Field id="new-credential" label="新凭据" required error={form.formState.errors.credential?.message}><Input id="new-credential" type="password" autoComplete="new-password" className="font-mono" {...form.register('credential')} /></Field><Field id="credential-header" label="认证 Header 名称" required error={form.formState.errors.authHeaderName?.message}><Input id="credential-header" className="font-mono" {...form.register('authHeaderName')} /></Field><Field id="credential-scheme" label="认证 Scheme"><Input id="credential-scheme" className="font-mono" placeholder="Bearer" {...form.register('authScheme')} /></Field><div className="flex justify-end gap-2 pt-2"><Button type="button" onClick={close}>取消</Button><Button type="submit" variant="primary" loading={mutation.isPending}>更新凭据</Button></div></form></Modal>
}

const editModelSchema = z.object({ publicName: z.string().trim().min(1, '请输入公开模型名'), displayName: z.string().trim().min(1, '请输入显示名称'), capabilities: z.array(z.string()), supportsStreamUsage: z.boolean() })
type EditModelForm = z.infer<typeof editModelSchema>
function EditModelModal({ providerId, model, onClose }: { providerId: string; model: ProviderModel; onClose: () => void }) {
  const toast = useToast()
  const queryClient = useQueryClient()
  const form = useForm<EditModelForm>({ resolver: zodResolver(editModelSchema), defaultValues: { publicName: model.publicName, displayName: model.displayName || model.providerModelId, capabilities: model.capabilities.filter((item) => ['chat', 'responses', 'embeddings'].includes(item)), supportsStreamUsage: model.supportsStreamUsage ?? true } })
  const selectedCapabilities = useWatch({ control: form.control, name: 'capabilities' })
  const mutation = useMutation({ mutationFn: (values: EditModelForm) => api.patch(`/providers/${providerId}/models/${model.id}`, { publicName: values.publicName, displayName: values.displayName, supportsChat: values.capabilities.includes('chat'), supportsResponses: values.capabilities.includes('responses'), supportsEmbeddings: values.capabilities.includes('embeddings'), supportsStreamUsage: values.supportsStreamUsage, contextWindow: model.contextLimit ?? null, maxInputTokens: model.maxInputTokens ?? null, maxOutputTokens: model.outputLimit ?? null, status: model.status || (model.enabled ? 'active' : 'disabled') }), onSuccess: async () => { toast.success('模型配置已保存'); onClose(); await queryClient.invalidateQueries({ queryKey: ['providers'] }) } })
  return <Modal open onClose={onClose} title="编辑供应商模型" description={model.providerModelId} size="sm"><form className="space-y-5" onSubmit={form.handleSubmit((values) => mutation.mutate(values))}><FormError error={mutation.error} /><Field id="edit-public-name" label="公开模型名" required error={form.formState.errors.publicName?.message}><Input id="edit-public-name" className="font-mono text-xs" {...form.register('publicName')} /></Field><Field id="edit-display-name" label="显示名称" required error={form.formState.errors.displayName?.message}><Input id="edit-display-name" {...form.register('displayName')} /></Field><fieldset><legend className="text-sm font-medium text-slate-700">能力覆盖</legend><div className="mt-2 grid grid-cols-2 gap-2">{capabilityOptions.slice(0, 3).map(([value, label]) => <label key={value} className="flex min-h-10 items-center gap-2 rounded-lg border border-slate-200 px-3 text-sm text-slate-600"><input type="checkbox" className="size-4 accent-teal-800" checked={selectedCapabilities.includes(value)} onChange={(event) => form.setValue('capabilities', event.target.checked ? [...form.getValues('capabilities'), value] : form.getValues('capabilities').filter((item) => item !== value))} />{label}</label>)}</div></fieldset><label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" className="size-4 accent-teal-800" {...form.register('supportsStreamUsage')} />流式响应包含 Usage</label><div className="flex justify-end gap-2 pt-2"><Button type="button" onClick={onClose}>取消</Button><Button type="submit" variant="primary" loading={mutation.isPending}>保存模型</Button></div></form></Modal>
}

const priceSchema = z.object({ currency: z.string().length(3), inputPerMillion: z.number().min(0), cachedInputPerMillion: z.number().min(0), outputPerMillion: z.number().min(0), effectiveFrom: z.string().optional() })
type PriceForm = z.infer<typeof priceSchema>
function NewPriceModal({ providerId, model, onClose }: { providerId: string; model: ProviderModel; onClose: () => void }) {
  const toast = useToast()
  const queryClient = useQueryClient()
  const form = useForm<PriceForm>({ resolver: zodResolver(priceSchema), defaultValues: { currency: model.currentPrice?.currency || 'USD', inputPerMillion: model.currentPrice?.inputPerMillionTokens || 0, cachedInputPerMillion: model.currentPrice?.cachedInputPerMillionTokens || 0, outputPerMillion: model.currentPrice?.outputPerMillionTokens || 0, effectiveFrom: '' } })
  const mutation = useMutation({ mutationFn: (values: PriceForm) => api.post(`/providers/${providerId}/models/${model.id}/prices`, { ...values, effectiveFrom: toIsoDateTime(values.effectiveFrom) }), onSuccess: async () => { toast.success('新销售价格版本已创建'); onClose(); await queryClient.invalidateQueries({ queryKey: ['providers'] }) } })
  return <Modal open onClose={onClose} title="创建销售价格版本" description={model.publicName} size="md"><form className="space-y-5" onSubmit={form.handleSubmit((values) => mutation.mutate(values))}><FormError error={mutation.error} /><div className="flex items-start gap-2 rounded-lg bg-sky-50 p-3 text-xs leading-5 text-sky-900"><Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />新版本只影响生效后的请求。历史请求继续使用请求开始时的价格快照。</div><div className="grid grid-cols-2 gap-4"><Field id="price-currency" label="币种"><Select id="price-currency" {...form.register('currency')}><option value="USD">USD</option><option value="CNY">CNY</option><option value="EUR">EUR</option></Select></Field><Field id="price-effective" label="生效时间" hint="留空表示立即生效"><Input id="price-effective" type="datetime-local" {...form.register('effectiveFrom')} /></Field></div><div className="grid gap-4 sm:grid-cols-3"><Field id="price-input" label="输入 / 百万" error={form.formState.errors.inputPerMillion?.message}><Input id="price-input" type="number" min="0" step="0.000001" {...form.register('inputPerMillion', { valueAsNumber: true })} /></Field><Field id="price-cached" label="缓存输入 / 百万" error={form.formState.errors.cachedInputPerMillion?.message}><Input id="price-cached" type="number" min="0" step="0.000001" {...form.register('cachedInputPerMillion', { valueAsNumber: true })} /></Field><Field id="price-output" label="输出 / 百万" error={form.formState.errors.outputPerMillion?.message}><Input id="price-output" type="number" min="0" step="0.000001" {...form.register('outputPerMillion', { valueAsNumber: true })} /></Field></div><div className="flex justify-end gap-2 pt-2"><Button type="button" onClick={onClose}>取消</Button><Button type="submit" variant="primary" loading={mutation.isPending}>创建价格版本</Button></div></form></Modal>
}

const availableCustomSchema = z.object({ providerModelId: z.string().trim().min(1, '请输入实际模型 ID'), publicName: z.string().trim().min(1, '请输入公开模型名') })
type AvailableCustomForm = z.infer<typeof availableCustomSchema>
function AddModelsModal({ provider, open, onClose, existingModels }: { provider: Provider; open: boolean; onClose: () => void; existingModels: ProviderModel[] }) {
  const toast = useToast()
  const queryClient = useQueryClient()
  const [includeLive, setIncludeLive] = useState(false)
  const completedCatalog = useRef(new Set<string>())
  const completedCustom = useRef(new Set<string>())
  const [selected, setSelected] = useState<string[]>([])
  const [useReference, setUseReference] = useState(true)
  const [customModels, setCustomModels] = useState<Array<{ providerModelId: string; publicName: string; capabilities: string[] }>>([])
  const [capabilities, setCapabilities] = useState<string[]>(['chat'])
  const customForm = useForm<AvailableCustomForm>({ resolver: zodResolver(availableCustomSchema), defaultValues: { providerModelId: '', publicName: '' } })
  const query = useQuery({ queryKey: ['providers', provider.id, 'available-models', includeLive], queryFn: async () => normalizeList(await api.get<unknown>(`/providers/${provider.id}/available-models${queryString({ live: includeLive || undefined })}`), normalizeAvailableModel), enabled: open })
  const existing = new Set(existingModels.map((model) => model.providerModelId))
  const available = (query.data?.items || []).filter((model) => !model.selected && !existing.has(model.providerModelId))
  const mutation = useMutation({
    mutationFn: async () => {
      const chosen = available.filter((model) => selected.includes(model.id))
      for (const model of chosen) {
        if (completedCatalog.current.has(model.id)) continue
        if (model.inCatalog) {
          await api.post(`/providers/${provider.id}/models`, {
            catalogModelId: model.id,
            publicName: `${provider.catalogProviderId || provider.providerId}/${model.providerModelId}`,
            initializeSalePriceFromCatalog: useReference,
            inputPerMillion: useReference ? model.cost.input || 0 : 0,
            cachedInputPerMillion: useReference ? model.cost.cachedInput || 0 : 0,
            outputPerMillion: useReference ? model.cost.output || 0 : 0,
          })
        } else {
          await api.post(`/providers/${provider.id}/models/custom`, {
            providerModelId: model.providerModelId,
            publicName: `${provider.catalogProviderId || 'custom'}/${model.providerModelId}`,
            displayName: model.name,
            supportsChat: true,
            supportsResponses: false,
            supportsEmbeddings: false,
            supportsStreamUsage: true,
            contextWindow: null,
            maxOutputTokens: null,
            inputPerMillion: 0,
            cachedInputPerMillion: 0,
            outputPerMillion: 0,
          })
        }
        completedCatalog.current.add(model.id)
      }
      for (const model of customModels) {
        if (completedCustom.current.has(model.providerModelId)) continue
        await api.post(`/providers/${provider.id}/models/custom`, {
          providerModelId: model.providerModelId,
          publicName: model.publicName,
          displayName: model.providerModelId,
          supportsChat: model.capabilities.includes('chat'),
          supportsResponses: model.capabilities.includes('responses'),
          supportsEmbeddings: model.capabilities.includes('embeddings'),
          supportsStreamUsage: true,
          contextWindow: null,
          maxOutputTokens: null,
          inputPerMillion: 0,
          cachedInputPerMillion: 0,
          outputPerMillion: 0,
        })
        completedCustom.current.add(model.providerModelId)
      }
    },
    onSuccess: async () => { toast.success('模型已添加，请检查并确认销售价格'); completedCatalog.current.clear(); completedCustom.current.clear(); setSelected([]); setCustomModels([]); onClose(); await queryClient.invalidateQueries({ queryKey: ['providers'] }) },
    onError: async (error) => { toast.error(error); await queryClient.invalidateQueries({ queryKey: ['providers'] }) },
  })
  const addCustom = customForm.handleSubmit((values) => {
    if (existing.has(values.providerModelId) || customModels.some((model) => model.providerModelId === values.providerModelId)) { customForm.setError('providerModelId', { message: '该模型已存在' }); return }
    setCustomModels((items) => [...items, { ...values, capabilities }]); customForm.reset(); setCapabilities(['chat'])
  })
  const close = () => { if (!mutation.isPending) { mutation.reset(); setSelected([]); setCustomModels([]); onClose() } }
  return <Modal open={open} onClose={close} title="向提供商添加模型" description="从目录/实时清单选择，或在当前提供商下添加自定义模型。" size="xl"><div className="space-y-5"><FormError error={mutation.error} /><div className="flex flex-col gap-3 sm:flex-row sm:items-center"><div className="flex-1"><h3 className="text-sm font-semibold text-slate-900">可用模型</h3><p className="mt-1 text-xs text-slate-500">实时清单合并失败不会影响本地目录模型。</p></div><Button size="sm" onClick={() => setIncludeLive(true)} loading={includeLive && query.isFetching}><CloudDownload className="size-4" aria-hidden="true" />合并供应商实时模型</Button></div><QueryState isLoading={query.isLoading} error={query.error} onRetry={() => query.refetch()} isEmpty={!available.length} emptyTitle="没有更多可用模型" emptyDescription="目录与实时清单中的模型均已添加，或上游未返回模型。" loadingRows={3}><div className="max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">{available.map((model) => <label key={model.id} className="flex cursor-pointer items-start gap-3 p-3 hover:bg-slate-50"><input type="checkbox" className="mt-1 size-4 accent-teal-800" checked={selected.includes(model.id)} onChange={() => setSelected((items) => items.includes(model.id) ? items.filter((item) => item !== model.id) : [...items, model.id])} /><span className="min-w-0 flex-1"><span className="flex items-center gap-2 text-sm font-medium text-slate-800">{model.name}{(model.source === 'provider_api' || model.inProviderApi) && <Badge tone="info">实时</Badge>}</span><span className="mt-0.5 block truncate font-mono text-xs text-slate-400">{model.providerModelId}</span></span><span className="text-right text-xs text-slate-500">输入 {formatMoney(model.cost.input, model.currency)}<br />输出 {formatMoney(model.cost.output, model.currency)}</span></label>)}</div></QueryState><label className="flex items-center gap-2 text-sm text-slate-600"><input type="checkbox" className="size-4 accent-teal-800" checked={useReference} onChange={(event) => setUseReference(event.target.checked)} />使用目录参考价初始化销售价（保存前仍需确认）</label><div className="rounded-xl border border-dashed border-slate-300 p-4"><h3 className="text-sm font-semibold text-slate-900">添加自定义模型</h3><div className="mt-3 grid gap-3 sm:grid-cols-[1fr_1fr_auto]"><Field id="available-custom-id" label="实际模型 ID" error={customForm.formState.errors.providerModelId?.message}><Input id="available-custom-id" className="font-mono text-xs" {...customForm.register('providerModelId')} /></Field><Field id="available-custom-public" label="公开模型名" error={customForm.formState.errors.publicName?.message}><Input id="available-custom-public" className="font-mono text-xs" {...customForm.register('publicName')} /></Field><Button type="button" className="self-end" onClick={addCustom}><Plus className="size-4" aria-hidden="true" />添加</Button></div><div className="mt-3 flex flex-wrap gap-3">{capabilityOptions.slice(0, 3).map(([value, label]) => <label key={value} className="flex items-center gap-1.5 text-xs text-slate-600"><input type="checkbox" className="size-3.5 accent-teal-800" checked={capabilities.includes(value)} onChange={() => setCapabilities((items) => items.includes(value) ? items.filter((item) => item !== value) : [...items, value])} />{label}</label>)}</div>{customModels.length > 0 && <div className="mt-3 space-y-2">{customModels.map((model) => <div key={model.providerModelId} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs"><span className="truncate font-mono">{model.publicName}</span><Button type="button" variant="ghost" size="sm" onClick={() => setCustomModels((items) => items.filter((item) => item.providerModelId !== model.providerModelId))}>移除</Button></div>)}</div>}</div><div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-4"><span className="text-xs text-slate-500">将添加 {selected.length + customModels.length} 个模型</span><div className="flex gap-2"><Button onClick={close}>取消</Button><Button variant="primary" onClick={() => mutation.mutate()} disabled={!selected.length && !customModels.length} loading={mutation.isPending}>确认添加</Button></div></div></div></Modal>
}

function InfoCard({ label, value, note, icon, mono }: { label: string; value: string; note?: string; icon: ReactNode; mono?: boolean }) {
  return <Card className="p-5"><div className="flex items-center justify-between gap-2 text-slate-400"><p className="text-xs text-slate-500">{label}</p>{icon}</div><p className={cx('mt-3 truncate text-lg font-semibold text-slate-900', mono && 'font-mono text-sm')} title={value}>{value}</p>{note && <p className="mt-1 text-xs text-slate-400">{note}</p>}</Card>
}

function DetailRow({ label, value }: { label: string; value: ReactNode }) {
  return <div className="grid gap-1 py-3.5 text-sm sm:grid-cols-[120px_minmax(0,1fr)]"><dt className="text-slate-500">{label}</dt><dd className="min-w-0 text-slate-800">{value}</dd></div>
}

function normalizeTestResult(value: unknown): ConnectionTestResult {
  const item = value && typeof value === 'object' ? value as Record<string, unknown> : {}
  return { success: item.success === true || item.ok === true || item.status === 'success' || item.status === 'healthy', message: typeof item.message === 'string' ? item.message : undefined, statusCode: typeof item.statusCode === 'number' ? item.statusCode : undefined, elapsedMs: typeof item.elapsedMs === 'number' ? item.elapsedMs : undefined, latencyMs: typeof item.elapsedMs === 'number' ? item.elapsedMs : typeof item.latencyMs === 'number' ? item.latencyMs : undefined, modelCount: typeof item.modelCount === 'number' ? item.modelCount : undefined }
}
