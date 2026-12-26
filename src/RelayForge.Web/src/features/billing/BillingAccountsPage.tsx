import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, CircleDollarSign, Landmark, Pencil, Plus, ReceiptText, RefreshCw, Scale, Search, WalletCards } from 'lucide-react'
import { useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { Link } from 'react-router-dom'
import { z } from 'zod'
import { useToast } from '../../app/toast-context'
import { Button, Card, ConfirmDialog, CursorPagination, EmptyState, Field, FormError, Input, LinkButton, Modal, PageHeader, QueryState, Select, StatusBadge } from '../../components/ui'
import { api, idempotencyHeaders } from '../../lib/api'
import { normalizeAccount, normalizeList } from '../../lib/adapters'
import { formatDateTime, formatMoney } from '../../lib/format'
import { useCursorStack } from '../../lib/hooks'
import type { BillingAccount } from '../../lib/types'

const accountSchema = z.object({ name: z.string().trim().min(1, '请输入账户名称'), currency: z.string().length(3) })
type AccountForm = z.infer<typeof accountSchema>

export default function BillingAccountsPage() {
  const [search, setSearch] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [editing, setEditing] = useState<BillingAccount | null>(null)
  const [moneyAction, setMoneyAction] = useState<{ account: BillingAccount; mode: 'recharge' | 'adjustment' } | null>(null)
  const [toggleAccount, setToggleAccount] = useState<BillingAccount | null>(null)
  const pagination = useCursorStack()
  const toast = useToast()
  const queryClient = useQueryClient()
  const query = useQuery({ queryKey: ['billing-accounts', pagination.cursor], queryFn: async () => normalizeList(await api.get<unknown>('/billing-accounts'), normalizeAccount) })
  const accounts = query.data?.items || []
  const filtered = accounts.filter((account) => account.name.toLowerCase().includes(search.toLowerCase()))
  const totals = accounts.reduce<Record<string, number>>((result, account) => ({ ...result, [account.currency]: (result[account.currency] || 0) + account.balance }), {})

  const toggleMutation = useMutation({
    mutationFn: (account: BillingAccount) => api.patch(`/billing-accounts/${account.id}`, { status: account.enabled ? 'disabled' : 'active' }),
    onSuccess: async (_, account) => { toast.success(account.enabled ? '账户已禁用，其 API Key 将无法发起新请求' : '账户已启用'); setToggleAccount(null); await Promise.all([queryClient.invalidateQueries({ queryKey: ['billing-accounts'] }), queryClient.invalidateQueries({ queryKey: ['api-keys'] })]) },
    onError: toast.error,
  })

  return (
    <>
      <PageHeader title="计费账户" description="账户余额由其下所有 API Key 共享。充值与人工调整都会写入不可变流水。" actions={<Button variant="primary" onClick={() => setCreateOpen(true)}><Plus className="size-4" aria-hidden="true" />创建计费账户</Button>} />
      <div className="mb-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Card className="flex items-center gap-4 p-5 sm:col-span-2 lg:col-span-1"><span className="grid size-11 place-items-center rounded-xl bg-emerald-950 text-lime-300"><WalletCards className="size-5" aria-hidden="true" /></span><div className="min-w-0"><p className="text-xs text-slate-500">当前页账户总余额</p>{Object.keys(totals).length ? <div className="mt-1 space-y-0.5">{Object.entries(totals).map(([currency, balance]) => <p key={currency} className="truncate text-xl font-semibold tracking-tight text-slate-950">{formatMoney(balance, currency)}</p>)}</div> : <p className="mt-1 text-xl font-semibold text-slate-400">—</p>}</div></Card>
        <Card className="flex items-center gap-4 p-5"><span className="grid size-11 place-items-center rounded-xl bg-teal-50 text-teal-800"><Landmark className="size-5" aria-hidden="true" /></span><div><p className="text-xs text-slate-500">当前页账户</p><p className="mt-1 text-xl font-semibold text-slate-950">{accounts.length}</p></div></Card>
        <Card className="flex items-center gap-4 p-5"><span className="grid size-11 place-items-center rounded-xl bg-sky-50 text-sky-700"><Scale className="size-5" aria-hidden="true" /></span><div><p className="text-xs text-slate-500">已启用账户</p><p className="mt-1 text-xl font-semibold text-slate-950">{accounts.filter((account) => account.enabled).length}</p></div></Card>
      </div>
      <div className="mb-5 flex items-start gap-3 rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm leading-6 text-sky-950"><CircleDollarSign className="mt-0.5 size-5 shrink-0 text-sky-700" aria-hidden="true" /><p>余额是请求准入控制，不是银行级硬限额。最后一个并发请求可能形成有限负余额；usage 缺失时不会自动伪造扣费。</p></div>
      <Card className="overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row"><div className="relative flex-1"><Search className="pointer-events-none absolute left-3 top-3.5 size-4 text-slate-400" aria-hidden="true" /><Input value={search} onChange={(event) => setSearch(event.target.value)} className="pl-10" placeholder="搜索账户名称" aria-label="搜索计费账户" /></div><Button variant="ghost" onClick={() => query.refetch()}><RefreshCw className="size-4" aria-hidden="true" /><span className="hidden sm:inline">刷新</span></Button></div>
        <QueryState isLoading={query.isLoading} error={query.error} onRetry={() => query.refetch()} isEmpty={!accounts.length} emptyTitle="还没有计费账户" emptyDescription="创建账户并充值后，即可为调用方签发共享余额的 API Key。" emptyAction={<Button variant="primary" onClick={() => setCreateOpen(true)}><Plus className="size-4" aria-hidden="true" />创建第一个账户</Button>}>
          {!filtered.length ? <EmptyState title="没有匹配的账户" description="尝试其他账户名称。" /> : <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-left text-sm"><thead className="bg-slate-50/70 text-xs text-slate-500"><tr><th className="px-5 py-3 font-medium">账户</th><th className="px-5 py-3 font-medium">可用余额</th><th className="px-5 py-3 font-medium">状态</th><th className="px-5 py-3 font-medium">创建时间</th><th className="px-5 py-3 text-right font-medium">操作</th></tr></thead><tbody className="divide-y divide-slate-100">{filtered.map((account) => <tr key={account.id} className="hover:bg-slate-50/60"><td className="px-5 py-4"><div className="flex items-center gap-3"><span className="grid size-9 place-items-center rounded-lg bg-slate-100 text-slate-600"><Landmark className="size-4" aria-hidden="true" /></span><div><p className="font-medium text-slate-900">{account.name}</p><p className="mt-1 font-mono text-[11px] text-slate-400">{account.id}</p></div></div></td><td className="px-5 py-4"><p className={account.balance < 0 ? 'font-semibold tabular-nums text-red-700' : 'font-semibold tabular-nums text-slate-950'}>{formatMoney(account.balance, account.currency)}</p><p className="mt-1 text-xs text-slate-400">{account.currency}</p></td><td className="px-5 py-4"><StatusBadge status={account.status} enabled={account.enabled} /></td><td className="px-5 py-4 text-xs text-slate-500">{formatDateTime(account.createdAt)}</td><td className="px-5 py-4"><div className="flex justify-end gap-1"><Button size="sm" variant="primary" onClick={() => setMoneyAction({ account, mode: 'recharge' })}><Plus className="size-3.5" aria-hidden="true" />充值</Button><Button size="sm" onClick={() => setMoneyAction({ account, mode: 'adjustment' })}><Scale className="size-3.5" aria-hidden="true" />调整</Button><LinkButton to={`/billing/ledger?accountId=${account.id}`} size="sm" variant="ghost"><ReceiptText className="size-3.5" aria-hidden="true" />流水</LinkButton><Button size="sm" variant="ghost" onClick={() => setEditing(account)} aria-label={`编辑 ${account.name}`}><Pencil className="size-3.5" aria-hidden="true" /></Button><Button size="sm" variant="ghost" onClick={() => setToggleAccount(account)}>{account.enabled ? '禁用' : '启用'}</Button></div></td></tr>)}</tbody></table></div>}
        </QueryState>
        <CursorPagination nextCursor={query.data?.nextCursor} total={query.data?.total} hasPrevious={pagination.hasPrevious} onNext={() => query.data?.nextCursor && pagination.next(query.data.nextCursor)} onPrevious={pagination.previous} />
      </Card>
      <div className="mt-4 text-right"><Link to="/billing/ledger" className="inline-flex min-h-10 items-center gap-1 text-sm font-medium text-teal-800 hover:text-teal-950">查看全局账单流水<ArrowRight className="size-4" aria-hidden="true" /></Link></div>

      {createOpen && <AccountModal onClose={() => setCreateOpen(false)} />}
      {editing && <AccountModal key={editing.id} account={editing} onClose={() => setEditing(null)} />}
      {moneyAction && <MoneyModal key={`${moneyAction.account.id}-${moneyAction.mode}`} account={moneyAction.account} mode={moneyAction.mode} onClose={() => setMoneyAction(null)} />}
      <ConfirmDialog open={Boolean(toggleAccount)} onClose={() => setToggleAccount(null)} onConfirm={() => toggleAccount && toggleMutation.mutate(toggleAccount)} title={toggleAccount?.enabled ? '禁用计费账户？' : '启用计费账户？'} description={toggleAccount?.enabled ? <>禁用 <strong>{toggleAccount.name}</strong> 后，其下所有 API Key 都无法发起新请求。余额、Key 与流水会保留。</> : <>启用 <strong>{toggleAccount?.name}</strong> 后，其下有效且余额充足的 API Key 可恢复请求。</>} confirmLabel={toggleAccount?.enabled ? '确认禁用' : '确认启用'} danger={toggleAccount?.enabled} loading={toggleMutation.isPending} />
    </>
  )
}

function AccountModal({ account, onClose }: { account?: BillingAccount; onClose: () => void }) {
  const toast = useToast()
  const queryClient = useQueryClient()
  const form = useForm<AccountForm>({ resolver: zodResolver(accountSchema), defaultValues: { name: account?.name || '', currency: account?.currency || 'USD' } })
  const mutation = useMutation({ mutationFn: (values: AccountForm) => account ? api.patch(`/billing-accounts/${account.id}`, { name: values.name }) : api.post('/billing-accounts', values), onSuccess: async () => { toast.success(account ? '账户名称已更新' : '计费账户已创建，可继续充值并签发 API Key'); onClose(); await queryClient.invalidateQueries({ queryKey: ['billing-accounts'] }) } })
  return <Modal open onClose={onClose} title={account ? '编辑计费账户' : '创建计费账户'} description={account ? '币种不能在创建后修改。' : '创建后通过充值写入首笔余额流水。'} size="sm"><form className="space-y-5" onSubmit={form.handleSubmit((values) => mutation.mutate(values))}><FormError error={mutation.error} /><Field id="account-name" label="账户名称" required error={form.formState.errors.name?.message}><Input id="account-name" placeholder="例如：研发团队" {...form.register('name')} /></Field><Field id="account-currency" label="币种" hint="首版建议所有账户统一使用 USD，不进行隐式汇率转换。"><Select id="account-currency" disabled={Boolean(account)} {...form.register('currency')}><option value="USD">USD</option><option value="CNY">CNY</option><option value="EUR">EUR</option></Select></Field>{!account && <div className="rounded-lg bg-slate-50 p-3 text-xs leading-5 text-slate-500">新账户初始余额为 0。创建后使用“充值”增加余额，所有变动均可在流水中审计。</div>}<div className="flex justify-end gap-2 pt-2"><Button type="button" onClick={onClose}>取消</Button><Button type="submit" variant="primary" loading={mutation.isPending}>{account ? '保存账户' : '创建账户'}</Button></div></form></Modal>
}

const moneySchema = z.object({ amount: z.string().trim().min(1, '请输入金额'), reason: z.string().trim().optional(), reference: z.string().trim().optional() })
type MoneyForm = z.infer<typeof moneySchema>
function MoneyModal({ account, mode, onClose }: { account: BillingAccount; mode: 'recharge' | 'adjustment'; onClose: () => void }) {
  const toast = useToast()
  const queryClient = useQueryClient()
  const [idempotencyKey] = useState(() => crypto.randomUUID())
  const [reviewValues, setReviewValues] = useState<MoneyForm | null>(null)
  const form = useForm<MoneyForm>({ resolver: zodResolver(moneySchema), defaultValues: { amount: '', reason: '', reference: '' } })
  const amount = Number(useWatch({ control: form.control, name: 'amount' }))
  const mutation = useMutation({
    mutationFn: (values: MoneyForm) => api.post(mode === 'recharge' ? `/billing-accounts/${account.id}/recharge` : `/billing-accounts/${account.id}/adjustments`, { amount: Number(values.amount), ...(mode === 'recharge' ? { reference: values.reference || undefined } : { reason: values.reason, reference: values.reference || undefined }) }, { headers: idempotencyHeaders(idempotencyKey) }),
    onSuccess: async () => { toast.success(mode === 'recharge' ? '充值已入账' : '余额调整已写入流水'); onClose(); await Promise.all([queryClient.invalidateQueries({ queryKey: ['billing-accounts'] }), queryClient.invalidateQueries({ queryKey: ['ledger'] }), queryClient.invalidateQueries({ queryKey: ['dashboard'] })]) },
  })
  const submit = form.handleSubmit((values) => {
    const value = Number(values.amount)
    if (!Number.isFinite(value) || value === 0 || (mode === 'recharge' && value <= 0)) { form.setError('amount', { message: mode === 'recharge' ? '充值金额必须大于 0' : '调整金额不能为 0' }); return }
    if (mode === 'adjustment' && !values.reason?.trim()) { form.setError('reason', { message: '人工调整必须填写原因' }); return }
    setReviewValues(values)
  })
  const close = () => { if (!mutation.isPending) { mutation.reset(); onClose() } }
  return <Modal open onClose={close} title={reviewValues ? '核对资金变动' : mode === 'recharge' ? '账户充值' : '人工余额调整'} description={`${account.name} · 当前余额 ${formatMoney(account.balance, account.currency)}`} size="sm">{reviewValues ? <div className="space-y-5"><FormError error={mutation.error} />{mode === 'adjustment' && Number(reviewValues.amount) < 0 && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm leading-6 text-red-900">这是一笔负向调整，确认后会立即扣减账户余额并生成不可变流水。</div>}<dl className="divide-y divide-slate-100 rounded-xl border border-slate-200 px-4"><ReviewRow label="操作" value={mode === 'recharge' ? '账户充值' : '人工余额调整'} /><ReviewRow label="变动金额" value={`${Number(reviewValues.amount) > 0 ? '+' : ''}${formatMoney(Number(reviewValues.amount), account.currency)}`} strong danger={Number(reviewValues.amount) < 0} /><ReviewRow label="变动后余额" value={formatMoney(account.balance + Number(reviewValues.amount), account.currency)} strong danger={account.balance + Number(reviewValues.amount) < 0} />{mode === 'adjustment' && <ReviewRow label="调整原因" value={reviewValues.reason || '—'} />}{reviewValues.reference && <ReviewRow label="关联参考号" value={reviewValues.reference} mono />}</dl><p className="text-xs leading-5 text-slate-500">请再次核对账户、金额和正负方向。提交后流水不可修改或删除。</p><div className="flex justify-end gap-2 pt-2"><Button onClick={() => { setReviewValues(null); mutation.reset() }} disabled={mutation.isPending}>返回修改</Button><Button variant={mode === 'adjustment' && Number(reviewValues.amount) < 0 ? 'danger' : 'primary'} onClick={() => mutation.mutate(reviewValues)} loading={mutation.isPending}>{mode === 'recharge' ? '确认入账' : '确认调整'}</Button></div></div> : <form className="space-y-5" onSubmit={submit}><FormError error={mutation.error} /><Field id="money-amount" label={mode === 'recharge' ? '充值金额' : '调整金额（正数增加，负数扣减）'} required error={form.formState.errors.amount?.message}><div className="relative"><Input id="money-amount" type="number" step="0.000001" inputMode="decimal" className="pr-16 font-mono text-lg" placeholder="0.00" {...form.register('amount')} /><span className="absolute right-3 top-3 text-sm text-slate-400">{account.currency}</span></div></Field>{Number.isFinite(amount) && amount !== 0 && <div className="flex items-center justify-between rounded-lg bg-slate-50 px-4 py-3 text-sm"><span className="text-slate-500">调整后余额</span><span className={account.balance + amount < 0 ? 'font-semibold text-red-700' : 'font-semibold text-slate-900'}>{formatMoney(account.balance + amount, account.currency)}</span></div>}{mode === 'adjustment' && <Field id="money-reason" label="调整原因" required error={form.formState.errors.reason?.message}><Input id="money-reason" placeholder="例如：usage 缺失补账" {...form.register('reason')} /></Field>}<Field id="money-reference" label={mode === 'recharge' ? '充值备注 / 参考号' : '关联 Request ID / 参考号'} hint="可选；用于在流水中关联外部凭证或 usage 缺失请求。"><Input id="money-reference" className="font-mono text-xs" placeholder={mode === 'recharge' ? '可选备注' : 'req_…'} {...form.register('reference')} /></Field><div className="rounded-lg border border-slate-200 p-3 text-xs leading-5 text-slate-500">{mode === 'recharge' ? '提交会生成一笔正数充值流水。重复点击或网络重试使用相同 Idempotency-Key，不会重复入账。' : '人工调整不可删除或修改。请核对正负方向、金额和原因；关联 Request ID 不会篡改原请求 usage。'}</div><div className="flex justify-end gap-2 pt-2"><Button type="button" onClick={close}>取消</Button><Button type="submit" variant={mode === 'adjustment' && amount < 0 ? 'danger' : 'primary'} loading={mutation.isPending}>  下一步：核对金额</Button></div></form>}</Modal>
}

  function ReviewRow({ label, value, strong, danger, mono }: { label: string; value: string; strong?: boolean; danger?: boolean; mono?: boolean }) {
    return <div className="grid gap-1 py-3.5 text-sm sm:grid-cols-[120px_minmax(0,1fr)]"><dt className="text-slate-500">{label}</dt><dd className={`${mono ? 'break-all font-mono text-xs' : 'break-words'} ${strong ? 'font-semibold' : ''} ${danger ? 'text-red-700' : 'text-slate-900'}`}>{value}</dd></div>
  }
