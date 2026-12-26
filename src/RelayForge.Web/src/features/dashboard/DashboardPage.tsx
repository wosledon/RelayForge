import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  CircleDollarSign,
  Coins,
  DatabaseZap,
  RefreshCw,
  ServerCog,
  WalletCards,
} from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { useToast } from '../../app/toast-context'
import { Badge, Button, Card, CardHeader, PageHeader, QueryState, Select, Skeleton, StatusBadge } from '../../components/ui'
import { api, queryString } from '../../lib/api'
import { normalizeAccount, normalizeCatalogStatus, normalizeList, normalizeSummary, normalizeTimeseries, normalizeUsage } from '../../lib/adapters'
import { formatCompactNumber, formatDateTime, formatDuration, formatMoney, formatNumber, formatPercent, formatRelativeTime } from '../../lib/format'
import type { TimeseriesPoint } from '../../lib/types'

const ranges = {
  '24h': { label: '最近 24 小时', hours: 24 },
  '7d': { label: '最近 7 天', hours: 24 * 7 },
  '30d': { label: '最近 30 天', hours: 24 * 30 },
} as const

type RangeKey = keyof typeof ranges
type MetricKey = 'requests' | 'tokens' | 'cost'
const metricLabels: Record<MetricKey, string> = { requests: '请求数', tokens: 'Token 用量', cost: '费用' }

function MetricCard({ label, value, note, icon, tone = 'teal' }: { label: string; value: string; note: string; icon: ReactNode; tone?: 'teal' | 'blue' | 'amber' | 'emerald' }) {
  const colors = { teal: 'bg-teal-50 text-teal-800', blue: 'bg-sky-50 text-sky-700', amber: 'bg-amber-50 text-amber-700', emerald: 'bg-emerald-50 text-emerald-700' }
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between gap-3">
        <div><p className="text-sm text-slate-500">{label}</p><p className="mt-3 text-[26px] font-semibold leading-none tracking-[-0.035em] text-slate-950">{value}</p></div>
        <span className={`grid size-9 place-items-center rounded-lg ${colors[tone]}`}>{icon}</span>
      </div>
      <p className="mt-4 text-xs text-slate-400">{note}</p>
    </Card>
  )
}

function ChartTooltipLabel(label: React.ReactNode) {
  return <span className="text-xs text-slate-500">{String(label ?? '')}</span>
}

export default function DashboardPage() {
  const [range, setRange] = useState<RangeKey>('24h')
  const [metric, setMetric] = useState<MetricKey>('requests')
  const [dates, setDates] = useState(() => getRangeDates('24h'))
  const toast = useToast()
  const queryClient = useQueryClient()
  const changeRange = (value: RangeKey) => {
    setRange(value)
    setDates(getRangeDates(value))
  }

  const summaryQuery = useQuery({
    queryKey: ['dashboard', 'summary', dates],
    queryFn: async () => normalizeSummary(await api.get<unknown>(`/dashboard/summary${queryString(dates)}`)),
  })
  const seriesQuery = useQuery({
    queryKey: ['dashboard', 'timeseries', dates],
    queryFn: async () => normalizeTimeseries(await api.get<unknown>(`/dashboard/timeseries${queryString(dates)}`)),
  })
  const catalogQuery = useQuery({
    queryKey: ['catalog', 'status'],
    queryFn: async () => normalizeCatalogStatus(await api.get<unknown>('/catalog/status')),
  })
  const recentQuery = useQuery({
    queryKey: ['usage-requests', 'recent'],
    queryFn: async () => normalizeList(await api.get<unknown>('/usage-requests?limit=6'), normalizeUsage),
  })
  const accountsQuery = useQuery({
    queryKey: ['billing-accounts', 'dashboard'],
    queryFn: async () => normalizeList(await api.get<unknown>('/billing-accounts'), normalizeAccount),
  })

  const refreshCatalog = useMutation({
    mutationFn: () => api.post<unknown>('/catalog/refresh'),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['catalog'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ])
      toast.success('目录同步已完成；已有模型和销售价格未被修改')
    },
    onError: toast.error,
  })

  const summary = summaryQuery.data
  const series = seriesQuery.data || []
  const recent = recentQuery.data?.items || []
  const catalog = catalogQuery.data
  const accountTotals = (accountsQuery.data?.items || []).reduce<Record<string, number>>((totals, account) => ({ ...totals, [account.currency]: (totals[account.currency] || 0) + account.balance }), {})
  const balanceCurrencies = Object.keys(accountTotals)
  const balanceText = balanceCurrencies.length === 1 ? formatMoney(accountTotals[balanceCurrencies[0]], balanceCurrencies[0]) : balanceCurrencies.length > 1 ? `${balanceCurrencies.length} 种币种` : '—'
  const hasAttention = Boolean(summary?.usageMissing || catalog?.error)

  const chartData = series.map((point) => ({
    ...point,
    label: formatChartTime(point, range),
  }))

  return (
    <>
      <PageHeader
        title="网关概览"
        description="查看请求、Token、费用与上游运行状态。所有指标均来自当前 RelayForge 实例。"
        actions={<Select aria-label="统计时间范围" value={range} onChange={(event) => changeRange(event.target.value as RangeKey)} className="w-auto min-w-36">{Object.entries(ranges).map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}</Select>}
      />

      <QueryState isLoading={summaryQuery.isLoading} error={summaryQuery.error} onRetry={() => summaryQuery.refetch()}>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard label="请求总数" value={formatNumber(summary?.requests)} note={ranges[range].label} icon={<Activity className="size-[18px]" aria-hidden="true" />} />
          <MetricCard label="Token 总量" value={formatCompactNumber(summary?.tokens)} note="输入与输出 Token 合计" icon={<Coins className="size-[18px]" aria-hidden="true" />} tone="blue" />
          <MetricCard label="请求费用" value={formatMoney(summary?.cost, summary?.currency)} note="按请求生效的销售价格计费" icon={<CircleDollarSign className="size-[18px]" aria-hidden="true" />} tone="amber" />
          <MetricCard label="请求成功率" value={formatPercent(summary?.successRate)} note={summary?.requests ? `平均耗时 ${formatDuration(summary.averageDurationMs)}` : '当前范围暂无已完成请求'} icon={<CheckCircle2 className="size-[18px]" aria-hidden="true" />} tone="emerald" />
        </div>
      </QueryState>

      <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(300px,1fr)]">
        <Card className="min-w-0">
          <CardHeader
            title="用量趋势"
            description="按服务端聚合粒度展示"
            action={<div className="flex rounded-lg bg-slate-100 p-1">{(Object.keys(metricLabels) as MetricKey[]).map((key) => <button key={key} className={`min-h-8 rounded-md px-3 text-xs font-medium transition ${metric === key ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'}`} onClick={() => setMetric(key)} aria-pressed={metric === key}>{metricLabels[key]}</button>)}</div>}
          />
          <QueryState isLoading={seriesQuery.isLoading} error={seriesQuery.error} onRetry={() => seriesQuery.refetch()} isEmpty={!series.length} emptyTitle="当前时间范围暂无趋势数据" emptyDescription="产生网关请求后，这里会显示真实聚合结果。">
            <div className="h-[310px] px-3 pb-4 pt-6 sm:px-5">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <defs><linearGradient id="metric-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#0f766e" stopOpacity={0.22} /><stop offset="100%" stopColor="#0f766e" stopOpacity={0.01} /></linearGradient></defs>
                  <CartesianGrid vertical={false} stroke="#e8eeeb" strokeDasharray="3 4" />
                  <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: '#84918d', fontSize: 11 }} minTickGap={36} dy={10} />
                  <YAxis axisLine={false} tickLine={false} tick={{ fill: '#84918d', fontSize: 11 }} tickFormatter={(value) => formatCompactNumber(Number(value))} width={50} />
                  <Tooltip
                    contentStyle={{ borderRadius: 10, borderColor: '#e2e8f0', boxShadow: '0 8px 24px rgba(15,23,42,.08)', fontSize: 12 }}
                    labelFormatter={ChartTooltipLabel}
                    formatter={(value) => [metric === 'cost' ? formatMoney(Number(value), summary?.currency) : formatNumber(Number(value)), metricLabels[metric]]}
                    cursor={{ stroke: '#94a3b8', strokeDasharray: '3 3' }}
                  />
                  <Area type="monotone" dataKey={metric} stroke="#0f766e" strokeWidth={2} fill="url(#metric-fill)" activeDot={{ r: 4, fill: '#0f766e', stroke: '#fff', strokeWidth: 2 }} animationDuration={450} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </QueryState>
        </Card>

        <Card>
          <CardHeader title="运行概况" description="余额、提供商与目录快照" />
          <div className="divide-y divide-slate-100">
            <div className="flex items-center gap-3 px-5 py-4">
              <span className="grid size-9 place-items-center rounded-lg bg-emerald-50 text-emerald-700"><WalletCards className="size-[18px]" aria-hidden="true" /></span>
              <div className="min-w-0 flex-1"><p className="text-xs text-slate-500">账户总余额</p><p className="mt-1 truncate text-lg font-semibold text-slate-950">{accountsQuery.isLoading ? <Skeleton className="h-6 w-24" /> : balanceText}</p></div>
              <Link to="/billing/accounts" className="grid size-9 place-items-center rounded-lg text-slate-400 hover:bg-slate-50 hover:text-teal-800" aria-label="查看计费账户"><ArrowRight className="size-4" aria-hidden="true" /></Link>
            </div>
            <div className="flex items-center gap-3 px-5 py-4">
              <span className="grid size-9 place-items-center rounded-lg bg-sky-50 text-sky-700"><ServerCog className="size-[18px]" aria-hidden="true" /></span>
              <div className="min-w-0 flex-1"><p className="text-xs text-slate-500">上游提供商</p><p className="mt-1 text-sm font-medium text-slate-900">{summary ? `${formatNumber(summary.activeProviders)} 个启用 · ${formatNumber(summary.activeModelCount)} 个启用模型` : '—'}</p></div>
              <Link to="/providers" className="grid size-9 place-items-center rounded-lg text-slate-400 hover:bg-slate-50 hover:text-teal-800" aria-label="查看提供商"><ArrowRight className="size-4" aria-hidden="true" /></Link>
            </div>
            <div className="px-5 py-4">
              <div className="flex items-center gap-3">
                <span className="grid size-9 place-items-center rounded-lg bg-teal-50 text-teal-700"><DatabaseZap className="size-[18px]" aria-hidden="true" /></span>
                <div className="min-w-0 flex-1"><p className="text-xs text-slate-500">models.dev 目录</p><div className="mt-1">{catalogQuery.isLoading ? <Skeleton className="h-5 w-24" /> : catalog ? <StatusBadge status={catalog.error ? 'error' : catalog.status} /> : <Badge>状态未知</Badge>}</div></div>
                <Button variant="ghost" size="icon" className="size-9" onClick={() => refreshCatalog.mutate()} loading={refreshCatalog.isPending} aria-label="刷新 models.dev 目录"><RefreshCw className="size-4" aria-hidden="true" /></Button>
              </div>
              <p className="ml-12 mt-2 text-xs leading-5 text-slate-400">快照 {formatRelativeTime(catalog?.snapshotAt || summary?.catalogFetchedAt)}<br />同步不会覆盖销售价格</p>
              {catalogQuery.error && <p className="ml-12 mt-2 text-xs text-red-600">{catalogQuery.error.message}</p>}
            </div>
          </div>
        </Card>
      </div>

      {hasAttention && (
        <div className="mt-5 flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50/70 p-4 sm:flex-row sm:items-center">
          <AlertTriangle className="size-5 shrink-0 text-amber-700" aria-hidden="true" />
          <div className="min-w-0 flex-1 text-sm leading-6 text-amber-950"><span className="font-semibold">有项目需要关注。</span>{Boolean(summary?.usageMissing) && ` ${summary?.usageMissing} 条请求缺少 usage。`}{catalog?.error && ` 目录同步异常：${catalog.error}`}</div>
          <Link to={summary?.usageMissing ? '/usage?billingStatus=usage_missing' : '/providers'} className="shrink-0 text-sm font-medium text-amber-900 hover:underline">查看详情 →</Link>
        </div>
      )}

      <Card className="mt-5 overflow-hidden">
        <CardHeader title="最近请求" description="最新进入网关的调用记录" action={<Link to="/usage" className="inline-flex min-h-9 items-center gap-1 text-sm font-medium text-teal-800 hover:text-teal-950">全部请求<ArrowRight className="size-4" aria-hidden="true" /></Link>} />
        <QueryState isLoading={recentQuery.isLoading} error={recentQuery.error} onRetry={() => recentQuery.refetch()} isEmpty={!recent.length} emptyTitle="还没有网关请求" emptyDescription="配置提供商并签发 API Key 后，请求会显示在这里。">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-slate-50/70 text-xs text-slate-500"><tr><th className="px-5 py-3 font-medium">Request ID</th><th className="px-5 py-3 font-medium">模型</th><th className="px-5 py-3 font-medium">状态</th><th className="px-5 py-3 font-medium">Token</th><th className="px-5 py-3 font-medium">费用</th><th className="px-5 py-3 font-medium">耗时</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {recent.map((request) => <tr key={request.id} className="hover:bg-slate-50/60"><td className="px-5 py-3.5"><Link to={`/usage?requestId=${encodeURIComponent(request.requestId)}`} className="font-mono text-xs font-medium text-teal-800 hover:underline">{request.requestId.slice(0, 18)}{request.requestId.length > 18 ? '…' : ''}</Link><p className="mt-1 text-xs text-slate-400">{formatDateTime(request.createdAt)}</p></td><td className="max-w-56 px-5 py-3.5"><p className="truncate font-medium text-slate-800">{request.model || '—'}</p><p className="mt-1 truncate text-xs text-slate-400">{request.providerName || request.accountName || '—'}</p></td><td className="px-5 py-3.5"><StatusBadge status={request.status} /></td><td className="px-5 py-3.5 tabular-nums text-slate-600">{formatNumber(request.totalTokens)}</td><td className="px-5 py-3.5 tabular-nums text-slate-600">{formatMoney(request.cost, request.currency)}</td><td className="px-5 py-3.5 tabular-nums text-slate-600">{formatDuration(request.durationMs)}</td></tr>)}
              </tbody>
            </table>
          </div>
        </QueryState>
      </Card>
    </>
  )
}

function getRangeDates(range: RangeKey) {
  const to = new Date()
  const from = new Date(to.getTime() - ranges[range].hours * 60 * 60 * 1000)
  return { from: from.toISOString(), to: to.toISOString() }
}

function formatChartTime(point: TimeseriesPoint, range: RangeKey) {
  const date = new Date(point.timestamp)
  if (Number.isNaN(date.getTime())) return point.timestamp
  return new Intl.DateTimeFormat('zh-CN', range === '24h' ? { hour: '2-digit', minute: '2-digit', hour12: false } : { month: '2-digit', day: '2-digit', hour: '2-digit', hour12: false }).format(date)
}
