import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Ban, Check, CheckCircle2, KeyRound, Pencil, Plus, RefreshCw, Search, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { Link } from 'react-router-dom'
import { z } from 'zod'
import { useToast } from '../../app/toast-context'
import { Badge, Button, Card, ConfirmDialog, CopyButton, CursorPagination, EmptyState, Field, FormError, Input, Modal, PageHeader, QueryState, Select, StatusBadge } from '../../components/ui'
import { api } from '../../lib/api'
import { normalizeAccount, normalizeApiKey, normalizeCreatedApiKey, normalizeList, normalizeProvider, normalizeProviderModel } from '../../lib/adapters'
import { formatDateTime, formatMoney, formatRelativeTime, toDateTimeLocal, toIsoDateTime } from '../../lib/format'
import { useCursorStack } from '../../lib/hooks'
import type { ApiKey, BillingAccount, CreatedApiKey, Provider, ProviderModel } from '../../lib/types'

const keySchema = z.object({
  name: z.string().trim().min(1, '请输入 Key 名称'),
  billingAccountId: z.string().min(1, '请选择计费账户'),
  allowedModelIds: z.array(z.string()).min(1, '请至少选择一个供应商模型'),
  expiresAt: z.string().optional(),
  rpm: z.string().refine((value) => !value || (Number.isInteger(Number(value)) && Number(value) > 0), 'RPM 必须是正整数'),
  maxConcurrency: z.string().refine((value) => !value || (Number.isInteger(Number(value)) && Number(value) > 0), '并发必须是正整数'),
  totalCostLimit: z.string().refine((value) => !value || (Number(value) >= 0 && Number.isFinite(Number(value))), '费用上限不能小于 0'),
})
type KeyForm = z.infer<typeof keySchema>

interface ModelGroup { provider: Provider; models: ProviderModel[] }

export default function ApiKeysPage() {
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('all')
  const [formOpen, setFormOpen] = useState(false)
  const [editingKey, setEditingKey] = useState<ApiKey | null>(null)
  const [createdKey, setCreatedKey] = useState<CreatedApiKey | null>(null)
  const [revokeKey, setRevokeKey] = useState<ApiKey | null>(null)
  const [toggleKey, setToggleKey] = useState<ApiKey | null>(null)
  const pagination = useCursorStack()
  const toast = useToast()
  const queryClient = useQueryClient()

  const keysQuery = useQuery({ queryKey: ['api-keys', pagination.cursor], queryFn: async () => normalizeList(await api.get<unknown>('/api-keys'), normalizeApiKey) })
  const accountsQuery = useQuery({ queryKey: ['billing-accounts', 'options'], queryFn: async () => normalizeList(await api.get<unknown>('/billing-accounts'), normalizeAccount) })
  const providersQuery = useQuery({ queryKey: ['providers', 'options'], queryFn: async () => normalizeList(await api.get<unknown>('/providers'), normalizeProvider) })
  const providers = providersQuery.data?.items || []
  const modelQueries = useQueries({ queries: providers.map((provider) => ({ queryKey: ['providers', provider.id, 'models', 'options'], queryFn: async () => normalizeList(await api.get<unknown>(`/providers/${provider.id}/models`), normalizeProviderModel), staleTime: 60_000 })) })
  const modelGroups: ModelGroup[] = providers.map((provider, index) => ({ provider, models: modelQueries[index]?.data?.items || [] }))
  const keys = keysQuery.data?.items || []
  const accounts = accountsQuery.data?.items || []
  const filtered = keys.filter((key) => `${key.name} ${key.prefix} ${key.billingAccountName || ''}`.toLowerCase().includes(search.toLowerCase()) && (status === 'all' || (status === 'active' ? key.enabled && key.status !== 'revoked' : status === 'revoked' ? key.status === 'revoked' : !key.enabled)))

  const revokeMutation = useMutation({
    mutationFn: (key: ApiKey) => api.post(`/api-keys/${key.id}/revoke`),
    onSuccess: async () => { toast.success('API Key 已吊销，客户端将无法继续使用'); setRevokeKey(null); await queryClient.invalidateQueries({ queryKey: ['api-keys'] }) },
    onError: toast.error,
  })
  const toggleMutation = useMutation({
    mutationFn: (key: ApiKey) => api.patch(`/api-keys/${key.id}`, { status: key.enabled ? 'disabled' : 'active' }),
    onSuccess: async (_, key) => { toast.success(key.enabled ? 'API Key 已禁用' : 'API Key 已启用'); setToggleKey(null); await queryClient.invalidateQueries({ queryKey: ['api-keys'] }) },
    onError: toast.error,
  })

  return (
    <>
      <PageHeader title="API Keys" description="为调用方签发独立网关密钥，绑定计费账户、模型权限与用量限额。" actions={<Button variant="primary" onClick={() => { setEditingKey(null); setFormOpen(true) }}><Plus className="size-4" aria-hidden="true" />签发 API Key</Button>} />
      <div className="mb-5 flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-600"><ShieldCheck className="mt-0.5 size-5 shrink-0 text-teal-800" aria-hidden="true" /><div><span className="font-medium text-slate-900">完整密钥只在签发成功时显示一次。</span> 列表仅保留前缀；轮换时请创建新 Key，并吊销旧 Key。网关 Key 不能调用管理 API。</div></div>
      <Card className="overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row"><div className="relative flex-1"><Search className="pointer-events-none absolute left-3 top-3.5 size-4 text-slate-400" aria-hidden="true" /><Input className="pl-10" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="搜索名称、前缀或账户" aria-label="搜索 API Key" /></div><Select className="sm:w-36" value={status} onChange={(event) => setStatus(event.target.value)} aria-label="按 Key 状态筛选"><option value="all">全部状态</option><option value="active">已启用</option><option value="disabled">已禁用</option><option value="revoked">已吊销</option></Select><Button variant="ghost" onClick={() => keysQuery.refetch()} aria-label="刷新 API Key"><RefreshCw className="size-4" aria-hidden="true" /></Button></div>
        <QueryState isLoading={keysQuery.isLoading} error={keysQuery.error} onRetry={() => keysQuery.refetch()} isEmpty={!keys.length} emptyTitle="尚未签发 API Key" emptyDescription="先创建计费账户，再为调用方签发带模型权限和限额的密钥。" emptyAction={<Button variant="primary" onClick={() => setFormOpen(true)}><Plus className="size-4" aria-hidden="true" />签发第一个 Key</Button>}>
          {!filtered.length ? <EmptyState title="没有匹配的 API Key" description="调整搜索词或状态筛选。" /> : <div className="overflow-x-auto"><table className="w-full min-w-[1120px] text-left text-sm"><thead className="bg-slate-50/70 text-xs text-slate-500"><tr><th className="px-5 py-3 font-medium">名称与前缀</th><th className="px-5 py-3 font-medium">计费账户</th><th className="px-5 py-3 font-medium">模型权限</th><th className="px-5 py-3 font-medium">限额</th><th className="px-5 py-3 font-medium">已用费用</th><th className="px-5 py-3 font-medium">有效期 / 最近使用</th><th className="px-5 py-3 font-medium">状态</th><th className="px-5 py-3 text-right font-medium">操作</th></tr></thead><tbody className="divide-y divide-slate-100">{filtered.map((key) => <tr key={key.id} className="hover:bg-slate-50/60"><td className="px-5 py-4"><div className="flex items-center gap-3"><span className="grid size-9 place-items-center rounded-lg bg-teal-50 text-teal-800"><KeyRound className="size-4" aria-hidden="true" /></span><div><p className="font-medium text-slate-900">{key.name}</p><p className="mt-1 font-mono text-xs text-slate-400">{key.prefix}</p></div></div></td><td className="px-5 py-4">{accounts.find((account) => account.id === key.billingAccountId) ? <Link to={`/billing/ledger?accountId=${key.billingAccountId}`} className="text-slate-700 hover:text-teal-800 hover:underline">{key.billingAccountName || accounts.find((account) => account.id === key.billingAccountId)?.name}</Link> : key.billingAccountName || key.billingAccountId || '—'}</td><td className="px-5 py-4">{key.allowedModelIds.length ? <Badge tone="info">白名单 {key.allowedModelIds.length} 个</Badge> : <Badge tone="warning">未授权模型</Badge>}</td><td className="px-5 py-4 text-xs leading-6 text-slate-500"><p>RPM {key.rpm || '不限'}</p><p>并发 {key.maxConcurrency || '不限'}</p><p>总额 {key.totalCostLimit === undefined ? '不限' : formatMoney(key.totalCostLimit)}</p></td><td className="px-5 py-4 tabular-nums text-slate-700">{formatMoney(key.totalCostUsed)}<p className="mt-1 text-xs text-slate-400">历史累计</p></td><td className="px-5 py-4 text-xs leading-6 text-slate-500"><p>{key.expiresAt ? formatDateTime(key.expiresAt) : '长期有效'}</p><p className="text-slate-400">{formatRelativeTime(key.lastUsedAt)}使用</p></td><td className="px-5 py-4"><StatusBadge status={key.status} enabled={key.enabled} /></td><td className="px-5 py-4"><div className="flex justify-end gap-1"><Button size="sm" variant="ghost" onClick={() => { setEditingKey(key); setFormOpen(true) }} disabled={key.status === 'revoked'}><Pencil className="size-3.5" aria-hidden="true" />编辑</Button>{key.status !== 'revoked' && <><Button size="sm" variant="ghost" onClick={() => setToggleKey(key)}>{key.enabled ? '禁用' : '启用'}</Button><Button size="sm" variant="ghost" className="text-red-700 hover:bg-red-50" onClick={() => setRevokeKey(key)}><Ban className="size-3.5" aria-hidden="true" />吊销</Button></>}</div></td></tr>)}</tbody></table></div>}
        </QueryState>
        <CursorPagination nextCursor={keysQuery.data?.nextCursor} total={keysQuery.data?.total} hasPrevious={pagination.hasPrevious} onNext={() => keysQuery.data?.nextCursor && pagination.next(keysQuery.data.nextCursor)} onPrevious={pagination.previous} />
      </Card>

      {formOpen && <KeyFormModal key={editingKey?.id || 'new'} apiKey={editingKey} accounts={accounts} modelGroups={modelGroups} modelsLoading={modelQueries.some((query) => query.isLoading)} onClose={() => { setFormOpen(false); setEditingKey(null) }} onCreated={setCreatedKey} />}
      {createdKey && <CreatedKeyModal createdKey={createdKey} onClose={() => setCreatedKey(null)} />}
      <ConfirmDialog open={Boolean(revokeKey)} onClose={() => setRevokeKey(null)} onConfirm={() => revokeKey && revokeMutation.mutate(revokeKey)} title="永久吊销 API Key？" description={<>吊销 <strong>{revokeKey?.name}</strong> 后，所有使用此密钥的客户端都会立即失去访问权限，且无法恢复。轮换流程应先签发并部署新 Key。</>} confirmLabel="永久吊销" danger loading={revokeMutation.isPending} />
      <ConfirmDialog open={Boolean(toggleKey)} onClose={() => setToggleKey(null)} onConfirm={() => toggleKey && toggleMutation.mutate(toggleKey)} title={toggleKey?.enabled ? '禁用 API Key？' : '启用 API Key？'} description={toggleKey?.enabled ? <>禁用期间，使用 <strong>{toggleKey.name}</strong> 的新请求会被拒绝。之后可以重新启用。</> : <>启用 <strong>{toggleKey?.name}</strong> 后，客户端可恢复调用其获授权的模型。</>} confirmLabel={toggleKey?.enabled ? '确认禁用' : '确认启用'} danger={toggleKey?.enabled} loading={toggleMutation.isPending} />
    </>
  )
}

function KeyFormModal({ apiKey, accounts, modelGroups, modelsLoading, onClose, onCreated }: { apiKey: ApiKey | null; accounts: BillingAccount[]; modelGroups: ModelGroup[]; modelsLoading: boolean; onClose: () => void; onCreated: (key: CreatedApiKey) => void }) {
  const toast = useToast()
  const queryClient = useQueryClient()
  const form = useForm<KeyForm>({ resolver: zodResolver(keySchema), defaultValues: { name: apiKey?.name || '', billingAccountId: apiKey?.billingAccountId || '', allowedModelIds: apiKey?.allowedModelIds || [], expiresAt: toDateTimeLocal(apiKey?.expiresAt), rpm: apiKey?.rpm?.toString() || '', maxConcurrency: apiKey?.maxConcurrency?.toString() || '', totalCostLimit: apiKey?.totalCostLimit?.toString() || '' } })
  const allowed = useWatch({ control: form.control, name: 'allowedModelIds' })
  const mutation = useMutation({
    mutationFn: (values: KeyForm) => {
      const payload = {
        name: values.name,
        modelIds: values.allowedModelIds,
        expiresAt: toIsoDateTime(values.expiresAt) || null,
        rpmLimit: values.rpm ? Number(values.rpm) : null,
        maxConcurrentRequests: values.maxConcurrency ? Number(values.maxConcurrency) : null,
        quotaLimit: values.totalCostLimit ? Number(values.totalCostLimit) : null,
      }
      if (apiKey) return api.patch(`/api-keys/${apiKey.id}`, { ...payload, status: apiKey.status })
      return api.post<unknown>('/api-keys', { ...payload, accountId: values.billingAccountId })
    },
    onSuccess: async (result) => {
      if (apiKey) toast.success('API Key 配置已更新')
      else {
        const created = normalizeCreatedApiKey(result)
        onCreated(created)
        toast.success('API Key 已签发，请立即保存完整密钥')
      }
      onClose()
      await queryClient.invalidateQueries({ queryKey: ['api-keys'] })
    },
  })
  const toggleModel = (id: string) => form.setValue('allowedModelIds', allowed.includes(id) ? allowed.filter((item) => item !== id) : [...allowed, id])
  const close = () => { if (!mutation.isPending) { mutation.reset(); onClose() } }
  return <Modal open onClose={close} title={apiKey ? '编辑 API Key' : '签发 API Key'} description={apiKey ? apiKey.prefix : '完整密钥只显示一次，请在签发后立即保存。'} size="lg"><form className="space-y-5" onSubmit={form.handleSubmit((values) => mutation.mutate(values))}><FormError error={mutation.error} /><div className="grid gap-5 sm:grid-cols-2"><Field id="key-name" label="Key 名称" required error={form.formState.errors.name?.message}><Input id="key-name" placeholder="例如：生产环境后端" {...form.register('name')} /></Field><Field id="key-account" label="计费账户" required error={form.formState.errors.billingAccountId?.message}><Select id="key-account" {...form.register('billingAccountId')}><option value="">选择账户</option>{accounts.map((account) => <option key={account.id} value={account.id}>{account.name}（{formatMoney(account.balance, account.currency)}）</option>)}</Select></Field></div><fieldset><div className="flex items-center justify-between gap-3"><legend className="text-sm font-medium text-slate-700">模型白名单</legend><Badge tone="teal">已选 {allowed.length} 个</Badge></div><p className="mt-1 text-xs leading-5 text-slate-500">后端要求至少选择一个有效的供应商模型。</p>{form.formState.errors.allowedModelIds?.message && <p className="mt-2 text-xs text-red-700">{form.formState.errors.allowedModelIds.message}</p>}<div className="mt-3 max-h-64 space-y-3 overflow-y-auto">{modelsLoading ? <div className="rounded-lg bg-slate-50 p-4 text-sm text-slate-500">正在加载模型选项…</div> : modelGroups.length ? modelGroups.map((group) => <div key={group.provider.id} className="rounded-lg border border-slate-200 p-3"><div className="mb-2 flex items-center gap-2"><span className="text-xs font-semibold text-slate-800">{group.provider.name}</span><Badge>{group.models.length} 个模型</Badge>{!group.provider.enabled && <Badge tone="warning">提供商已禁用</Badge>}</div>{group.models.length ? <div className="grid gap-2 sm:grid-cols-2">{group.models.map((model) => <label key={model.id} className="flex min-h-9 items-start gap-2 rounded-md px-2 py-1.5 text-xs text-slate-600 hover:bg-slate-50"><input type="checkbox" className="mt-0.5 size-3.5 shrink-0 accent-teal-800" checked={allowed.includes(model.id)} onChange={() => toggleModel(model.id)} /><span className="min-w-0"><span className="block truncate font-mono text-slate-700">{model.publicName}</span>{!model.enabled && <span className="text-slate-400">已禁用</span>}</span></label>)}</div> : <p className="text-xs text-slate-400">暂无模型</p>}</div>) : <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-500">暂无提供商。请先配置提供商和模型，再签发 Key。</p>}</div></fieldset><div className="grid gap-5 sm:grid-cols-2"><Field id="key-expiry" label="过期时间" hint={apiKey ? '留空表示保持原值' : '留空表示长期有效'}><Input id="key-expiry" type="datetime-local" {...form.register('expiresAt')} /></Field><Field id="key-rpm" label="每分钟请求数（RPM）" hint={apiKey ? '留空表示保持原值' : '留空表示不限'} error={form.formState.errors.rpm?.message}><Input id="key-rpm" type="number" min="1" step="1" placeholder="不限" {...form.register('rpm')} /></Field><Field id="key-concurrency" label="最大并发请求" hint={apiKey ? '留空表示保持原值' : '留空表示不限'} error={form.formState.errors.maxConcurrency?.message}><Input id="key-concurrency" type="number" min="1" step="1" placeholder="不限" {...form.register('maxConcurrency')} /></Field><Field id="key-cost-limit" label="累计费用上限（USD）" hint={apiKey ? '留空表示保持原值' : '留空表示不限；最后一次请求可能小幅超额'} error={form.formState.errors.totalCostLimit?.message}><Input id="key-cost-limit" type="number" min="0" step="0.000001" placeholder="不限" {...form.register('totalCostLimit')} /></Field></div><div className="flex justify-end gap-2 border-t border-slate-100 pt-4"><Button type="button" onClick={close}>取消</Button><Button type="submit" variant="primary" loading={mutation.isPending}>{apiKey ? '保存配置' : '确认签发'}</Button></div></form></Modal>
}

function CreatedKeyModal({ createdKey, onClose }: { createdKey: CreatedApiKey; onClose: () => void }) {
  const toast = useToast()
  return <Modal open onClose={onClose} title="API Key 签发成功" description="这是完整密钥唯一一次展示，关闭后无法再次查看。" size="md"><div className="space-y-5"><div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950"><AlertTriangle className="mt-0.5 size-5 shrink-0 text-amber-700" aria-hidden="true" /><p>请立即复制并保存到安全的密钥管理位置。不要写入前端代码、日志或聊天记录。</p></div><div><label htmlFor="created-secret" className="mb-2 block text-sm font-medium text-slate-700">完整 API Key</label><div className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-950 p-3 sm:flex-row sm:items-center"><Input id="created-secret" readOnly value={createdKey.secret} className="min-w-0 flex-1 border-0 bg-transparent font-mono text-xs text-lime-200 shadow-none focus:ring-0" onFocus={(event) => event.target.select()} /><CopyButton value={createdKey.secret} label="复制密钥" onCopied={() => toast.success('完整密钥已复制')} /></div>{!createdKey.secret && <p className="mt-2 text-sm text-red-700">服务端未返回 secret，请检查创建 Key 的 API 响应。</p>}</div><div className="rounded-lg bg-slate-50 p-4"><p className="text-sm font-medium text-slate-800">{createdKey.name}</p><dl className="mt-3 grid grid-cols-2 gap-3 text-xs"><div><dt className="text-slate-500">前缀</dt><dd className="mt-1 font-mono text-slate-700">{createdKey.prefix}</dd></div><div><dt className="text-slate-500">模型权限</dt><dd className="mt-1 text-slate-700">{createdKey.allowedModelIds.length ? `${createdKey.allowedModelIds.length} 个白名单模型` : '未授权模型'}</dd></div><div><dt className="text-slate-500">RPM</dt><dd className="mt-1 text-slate-700">{createdKey.rpm || '不限'}</dd></div><div><dt className="text-slate-500">过期时间</dt><dd className="mt-1 text-slate-700">{createdKey.expiresAt ? formatDateTime(createdKey.expiresAt) : '长期有效'}</dd></div></dl></div><div className="flex items-center gap-2 text-xs leading-5 text-slate-500"><CheckCircle2 className="size-4 shrink-0 text-emerald-600" aria-hidden="true" />密钥未写入浏览器持久存储；关闭对话框后即从当前视图清除。</div><Button variant="primary" className="w-full" onClick={onClose}><Check className="size-4" aria-hidden="true" />我已安全保存</Button></div></Modal>
}
