import { useQuery } from '@tanstack/react-query'
import { ArrowDownLeft, ArrowUpRight, Filter, Landmark, LockKeyhole, RefreshCw, RotateCcw, Search } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Badge, Button, Card, CursorPagination, Field, Input, LinkButton, PageHeader, QueryState, Select } from '../../components/ui'
import { api, queryString } from '../../lib/api'
import { normalizeAccount, normalizeLedger, normalizeList } from '../../lib/adapters'
import { formatDateTime, formatMoney, toIsoDateTime } from '../../lib/format'
import { useCursorStack } from '../../lib/hooks'
import type { LedgerEntry } from '../../lib/types'

interface Filters { accountId: string; type: string; requestId: string; from: string; to: string }
const emptyFilters: Filters = { accountId: '', type: '', requestId: '', from: '', to: '' }
const typeLabels: Record<string, string> = { recharge: '充值', adjustment: '人工调整', charge: '请求扣费', usage_charge: '请求扣费', usage: '请求扣费', debit: '扣费', credit: '入账', refund: '退款' }

export default function LedgerPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [draft, setDraft] = useState<Filters>(() => Object.fromEntries(Object.keys(emptyFilters).map((key) => [key, searchParams.get(key) || ''])) as unknown as Filters)
  const pagination = useCursorStack()
  const filters = Object.fromEntries(Object.keys(emptyFilters).map((key) => [key, searchParams.get(key) || ''])) as unknown as Filters
  const activeFilterCount = Object.values(filters).filter(Boolean).length
  const query = useQuery({ queryKey: ['ledger', filters.accountId, pagination.cursor], queryFn: async () => normalizeList(await api.get<unknown>(`/ledger${queryString({ accountId: filters.accountId, limit: 100 })}`), normalizeLedger) })
  const accountsQuery = useQuery({ queryKey: ['billing-accounts', 'options'], queryFn: async () => normalizeList(await api.get<unknown>('/billing-accounts'), normalizeAccount) })
  const from = toIsoDateTime(filters.from)
  const to = toIsoDateTime(filters.to)
  const entries = (query.data?.items || []).filter((entry) => {
    if (filters.type && entry.type !== filters.type) return false
    if (filters.requestId && !entry.requestId?.toLowerCase().includes(filters.requestId.toLowerCase())) return false
    if (from && (!entry.createdAt || new Date(entry.createdAt) < new Date(from))) return false
    if (to && (!entry.createdAt || new Date(entry.createdAt) >= new Date(to))) return false
    return true
  })
  const selectedAccount = accountsQuery.data?.items.find((account) => account.id === filters.accountId)

  const updateDraft = (key: keyof Filters, value: string) => setDraft((items) => ({ ...items, [key]: value }))
  const applyFilters = (event?: FormEvent) => { event?.preventDefault(); const params = new URLSearchParams(); Object.entries(draft).forEach(([key, value]) => { if (value) params.set(key, value) }); setSearchParams(params); pagination.reset() }
  const clearFilters = () => { setDraft(emptyFilters); setSearchParams({}); pagination.reset() }

  return (
    <>
      <PageHeader title="账单流水" description={selectedAccount ? `${selectedAccount.name} 的充值、请求扣费与人工调整记录。` : '查询所有计费账户的不可变资金变动。'} actions={<LinkButton to="/billing/accounts"><Landmark className="size-4" aria-hidden="true" />管理计费账户</LinkButton>} />
      <div className="mb-5 flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-600"><LockKeyhole className="mt-0.5 size-5 shrink-0 text-teal-800" aria-hidden="true" /><div><span className="font-medium text-slate-900">流水不可修改或删除。</span> 每笔请求最多产生一笔扣费流水；需要补账或冲正时，请创建带原因的人工调整，不要改写历史记录。</div></div>
      <Card className="mb-5 p-4 sm:p-5"><form onSubmit={applyFilters}><div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5"><Field id="ledger-account" label="计费账户"><Select id="ledger-account" value={draft.accountId} onChange={(event) => updateDraft('accountId', event.target.value)}><option value="">全部账户</option>{accountsQuery.data?.items.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</Select></Field><Field id="ledger-type" label="流水类型"><Select id="ledger-type" value={draft.type} onChange={(event) => updateDraft('type', event.target.value)}><option value="">全部类型</option><option value="recharge">充值</option><option value="charge">请求扣费</option><option value="adjustment">人工调整</option></Select></Field><Field id="ledger-request" label="Request ID"><div className="relative"><Search className="pointer-events-none absolute left-3 top-3.5 size-4 text-slate-400" aria-hidden="true" /><Input id="ledger-request" value={draft.requestId} onChange={(event) => updateDraft('requestId', event.target.value)} className="pl-10 font-mono text-xs" placeholder="req_…" /></div></Field><Field id="ledger-from" label="开始时间"><Input id="ledger-from" type="datetime-local" value={draft.from} onChange={(event) => updateDraft('from', event.target.value)} /></Field><Field id="ledger-to" label="结束时间"><Input id="ledger-to" type="datetime-local" value={draft.to} onChange={(event) => updateDraft('to', event.target.value)} /></Field></div><div className="mt-4 flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between"><p className="text-xs text-slate-400">{activeFilterCount ? `已应用 ${activeFilterCount} 个筛选条件` : '类型、Request ID 和时间筛选作用于当前最多 100 条记录；金额正负表示余额增减。'}</p><div className="flex gap-2"><Button type="button" variant="ghost" onClick={clearFilters} disabled={!activeFilterCount}><RotateCcw className="size-4" aria-hidden="true" />清除</Button><Button type="submit" variant="primary"><Filter className="size-4" aria-hidden="true" />应用筛选</Button></div></div></form></Card>
      <Card className="overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4"><div><h2 className="text-sm font-semibold text-slate-900">资金记录</h2><p className="mt-1 text-xs text-slate-500">按服务端返回顺序排列</p></div><Button variant="ghost" size="sm" onClick={() => query.refetch()}><RefreshCw className="size-4" aria-hidden="true" />刷新</Button></div>
        <QueryState isLoading={query.isLoading} error={query.error} onRetry={() => query.refetch()} isEmpty={!entries.length} emptyTitle={activeFilterCount ? '没有符合筛选条件的流水' : '还没有账单流水'} emptyDescription={activeFilterCount ? '调整账户、类型或时间范围后重试。' : '充值、调整或请求结算后，资金记录会显示在这里。'} emptyAction={activeFilterCount ? <Button size="sm" onClick={clearFilters}>清除筛选</Button> : <LinkButton to="/billing/accounts" size="sm">前往充值</LinkButton>}>
          <div className="overflow-x-auto"><table className="w-full min-w-[1050px] text-left text-sm"><thead className="bg-slate-50/70 text-xs text-slate-500"><tr><th className="px-5 py-3 font-medium">时间</th><th className="px-5 py-3 font-medium">账户</th><th className="px-5 py-3 font-medium">类型</th><th className="px-5 py-3 font-medium">变动金额</th><th className="px-5 py-3 font-medium">变动后余额</th><th className="px-5 py-3 font-medium">关联请求 / 参考号</th><th className="px-5 py-3 font-medium">原因与操作者</th></tr></thead><tbody className="divide-y divide-slate-100">{entries.map((entry) => <LedgerRow key={entry.id} entry={entry} accountName={entry.accountName || accountsQuery.data?.items.find((account) => account.id === entry.billingAccountId)?.name} />)}</tbody></table></div>
        </QueryState>
        <CursorPagination nextCursor={query.data?.nextCursor} total={query.data?.total} hasPrevious={pagination.hasPrevious} onNext={() => query.data?.nextCursor && pagination.next(query.data.nextCursor)} onPrevious={pagination.previous} />
      </Card>
    </>
  )
}

function LedgerRow({ entry, accountName }: { entry: LedgerEntry; accountName?: string }) {
  const positive = entry.amount >= 0
  return <tr className="hover:bg-slate-50/60"><td className="whitespace-nowrap px-5 py-4"><p className="text-xs text-slate-600">{formatDateTime(entry.createdAt)}</p><p className="mt-1 font-mono text-[11px] text-slate-400">{entry.id.slice(0, 16)}</p></td><td className="px-5 py-4"><Link to={`/billing/ledger?accountId=${entry.billingAccountId}`} className="font-medium text-slate-800 hover:text-teal-800 hover:underline">{accountName || entry.billingAccountId || '—'}</Link></td><td className="px-5 py-4"><Badge tone={entry.type === 'recharge' ? 'success' : entry.type === 'adjustment' ? 'warning' : 'neutral'}>{typeLabels[entry.type] || entry.type}</Badge></td><td className="px-5 py-4"><span className={positive ? 'inline-flex items-center gap-1 font-semibold tabular-nums text-emerald-700' : 'inline-flex items-center gap-1 font-semibold tabular-nums text-red-700'}>{positive ? <ArrowDownLeft className="size-3.5" aria-hidden="true" /> : <ArrowUpRight className="size-3.5" aria-hidden="true" />}{positive ? '+' : ''}{formatMoney(entry.amount, entry.currency)}</span></td><td className="px-5 py-4 tabular-nums text-slate-600">{formatMoney(entry.balanceAfter, entry.currency)}</td><td className="max-w-52 px-5 py-4">{entry.requestId ? <Link to={`/usage?requestId=${encodeURIComponent(entry.requestId)}`} className="block truncate font-mono text-xs text-teal-800 hover:underline" title={entry.requestId}>{entry.requestId}</Link> : <span className="block truncate font-mono text-xs text-slate-500">{entry.reference || '—'}</span>}{entry.requestId && entry.reference && <p className="mt-1 truncate font-mono text-[11px] text-slate-400">{entry.reference}</p>}</td><td className="max-w-64 px-5 py-4"><p className="truncate text-slate-700" title={entry.reason || entry.description}>{entry.reason || entry.description || '—'}</p><p className="mt-1 text-xs text-slate-400">{entry.createdBy || '系统'}{entry.apiKeyId ? ` · ${entry.apiKeyId}` : ''}</p></td></tr>
}
