import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation } from '@tanstack/react-query'
import {
  Activity,
  BookOpenText,
  ChevronsUpDown,
  CircleGauge,
  KeyRound,
  Landmark,
  LogOut,
  Menu,
  Network,
  PanelLeftClose,
  ReceiptText,
  ServerCog,
  Settings2,
  ShieldCheck,
  Waypoints,
  X,
} from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { useForm } from 'react-hook-form'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { z } from 'zod'
import { useAuth } from '../app/auth-context'
import { useToast } from '../app/toast-context'
import { api } from '../lib/api'
import { cx } from '../lib/format'
import { Button, Field, FormError, Input, Modal } from './ui'

const navigation = [
  {
    label: '工作台',
    items: [{ to: '/', label: '概览', icon: CircleGauge, end: true }],
  },
  {
    label: '网关配置',
    items: [
      { to: '/providers', label: '提供商', icon: ServerCog },
      { to: '/api-keys', label: 'API Keys', icon: KeyRound },
      { to: '/docs', label: '接入文档', icon: BookOpenText },
    ],
  },
  {
    label: '计费与观测',
    items: [
      { to: '/billing/accounts', label: '计费账户', icon: Landmark },
      { to: '/usage', label: '请求明细', icon: Activity },
      { to: '/billing/ledger', label: '账单流水', icon: ReceiptText },
    ],
  },
]

const pageNames: Record<string, string> = {
  '/': '概览',
  '/providers': '提供商',
  '/providers/new': '添加提供商',
  '/api-keys': 'API Keys',
  '/docs': '接入文档',
  '/billing/accounts': '计费账户',
  '/billing/ledger': '账单流水',
  '/usage': '请求明细',
}

const passwordSchema = z.object({
  currentPassword: z.string().min(1, '请输入当前密码'),
  newPassword: z.string().min(8, '新密码至少需要 8 个字符'),
  confirmPassword: z.string().min(1, '请再次输入新密码'),
}).refine((value) => value.newPassword === value.confirmPassword, {
  path: ['confirmPassword'],
  message: '两次输入的新密码不一致',
})
type PasswordForm = z.infer<typeof passwordSchema>

function Brand({ tone = 'light' }: { tone?: 'light' | 'dark' }) {
  return (
    <div className="flex items-center gap-3">
      <span className="grid size-9 place-items-center rounded-lg bg-lime-300 text-emerald-950 shadow-[inset_0_0_0_1px_rgba(255,255,255,.3)]">
        <Waypoints className="size-5" strokeWidth={2.2} aria-hidden="true" />
      </span>
      <div>
        <div className={`text-[17px] font-semibold tracking-[-0.02em] ${tone === 'light' ? 'text-white' : 'text-slate-950'}`}>RelayForge</div>
        <div className={`text-[10px] font-medium uppercase tracking-[0.18em] ${tone === 'light' ? 'text-emerald-100/45' : 'text-slate-500'}`}>AI Gateway</div>
      </div>
    </div>
  )
}

function Sidebar({ mobile, onClose }: { mobile?: boolean; onClose: () => void }) {
  return (
    <aside className={cx('flex h-full w-64 flex-col bg-[#10231f] px-3 py-5', mobile && 'shadow-2xl')} aria-label="管理导航">
      <div className="flex items-center justify-between px-3">
        <Brand />
        {mobile && <Button variant="ghost" size="icon" onClick={onClose} className="text-emerald-100 hover:bg-white/10 hover:text-white" aria-label="关闭导航"><X className="size-5" aria-hidden="true" /></Button>}
      </div>
      <div className="mx-3 mt-6 flex items-center gap-2 rounded-lg border border-white/8 bg-white/[0.045] px-3 py-2.5 text-xs text-emerald-50/65">
        <ShieldCheck className="size-4 text-lime-300" aria-hidden="true" />
        单实例管理控制台
      </div>
      <nav className="mt-7 flex-1 space-y-7 overflow-y-auto">
        {navigation.map((group) => (
          <div key={group.label}>
            <div className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-emerald-100/35">{group.label}</div>
            <div className="space-y-1">
              {group.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={'end' in item ? item.end : undefined}
                  onClick={onClose}
                  className={({ isActive }) => cx(
                    'group flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors',
                    isActive ? 'bg-white/[0.11] text-white shadow-[inset_3px_0_0_#bef264]' : 'text-emerald-50/60 hover:bg-white/[0.06] hover:text-emerald-50',
                  )}
                >
                  <item.icon className="size-[18px] shrink-0" strokeWidth={1.8} aria-hidden="true" />
                  {item.label}
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>
      <div className="mx-3 border-t border-white/8 pt-4 text-[11px] leading-5 text-emerald-100/35">
        <div className="flex items-center gap-2"><Network className="size-3.5" aria-hidden="true" />OpenAI 兼容网关</div>
        <p className="mt-1">供应商凭据不会返回浏览器</p>
      </div>
    </aside>
  )
}

function ChangePassword({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast()
  const { logout } = useAuth()
  const { register, handleSubmit, reset, formState: { errors } } = useForm<PasswordForm>({ resolver: zodResolver(passwordSchema) })
  const mutation = useMutation({
    mutationFn: (values: PasswordForm) => api.post('/auth/change-password', {
      currentPassword: values.currentPassword,
      newPassword: values.newPassword,
    }),
    onSuccess: () => {
      toast.success('密码已更新，请重新登录')
      reset()
      onClose()
      logout()
    },
  })
  const close = () => {
    if (mutation.isPending) return
    reset()
    mutation.reset()
    onClose()
  }
  return (
    <Modal open={open} onClose={close} title="修改管理员密码" description="修改成功后，当前会话会立即退出。" size="sm">
      <form className="space-y-4" onSubmit={handleSubmit((values) => mutation.mutate(values))}>
        <FormError error={mutation.error} />
        <Field id="current-password" label="当前密码" required error={errors.currentPassword?.message}><Input id="current-password" type="password" autoComplete="current-password" {...register('currentPassword')} /></Field>
        <Field id="new-password" label="新密码" required error={errors.newPassword?.message}><Input id="new-password" type="password" autoComplete="new-password" {...register('newPassword')} /></Field>
        <Field id="confirm-password" label="确认新密码" required error={errors.confirmPassword?.message}><Input id="confirm-password" type="password" autoComplete="new-password" {...register('confirmPassword')} /></Field>
        <div className="flex justify-end gap-2 pt-2"><Button type="button" onClick={close}>取消</Button><Button type="submit" variant="primary" loading={mutation.isPending}>更新密码</Button></div>
      </form>
    </Modal>
  )
}

export function AppLayout({ children }: { children?: ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false)
  const [userOpen, setUserOpen] = useState(false)
  const [passwordOpen, setPasswordOpen] = useState(false)
  const { admin, logout } = useAuth()
  const location = useLocation()
  const pageName = pageNames[location.pathname] || (location.pathname.startsWith('/providers/') ? '提供商详情' : location.pathname.startsWith('/usage/') ? '请求详情' : '管理控制台')

  useEffect(() => {
    document.title = `${pageName} · RelayForge`
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [location.pathname, pageName])

  return (
    <div className="min-h-svh bg-[#f5f7f6]">
      <a href="#main-content" className="fixed left-4 top-3 z-[80] -translate-y-20 rounded-lg bg-white px-4 py-3 text-sm font-medium text-teal-900 shadow-xl focus:translate-y-0">跳到主要内容</a>
      <div className="fixed inset-y-0 left-0 hidden lg:block"><Sidebar onClose={() => undefined} /></div>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[2px] lg:hidden" onMouseDown={(event) => event.target === event.currentTarget && setMobileOpen(false)}>
          <div className="h-full w-fit"><Sidebar mobile onClose={() => setMobileOpen(false)} /></div>
        </div>
      )}
      <div className="lg:pl-64">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-slate-200/90 bg-[#f5f7f6]/90 px-4 backdrop-blur-xl sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="icon" className="-ml-2 lg:hidden" onClick={() => setMobileOpen(true)} aria-label="打开导航" aria-expanded={mobileOpen}><Menu className="size-5" aria-hidden="true" /></Button>
            <div className="hidden items-center gap-2 text-sm sm:flex">
              <PanelLeftClose className="size-4 text-slate-400" aria-hidden="true" />
              <span className="text-slate-500">RelayForge</span><span className="text-slate-300">/</span><span className="font-medium text-slate-700">{pageName}</span>
            </div>
            <div className="sm:hidden"><Brand tone="dark" /></div>
          </div>
          <div className="relative flex items-center gap-2">
            <div className="mr-2 hidden items-center gap-2 text-xs text-slate-500 md:flex"><span className="size-1.5 rounded-full bg-emerald-500" />管理会话已加密</div>
            <button
              className="flex min-h-11 items-center gap-2 rounded-lg px-2 text-left hover:bg-slate-200/60"
              onClick={() => setUserOpen((value) => !value)}
              aria-expanded={userOpen}
              aria-haspopup="menu"
            >
              <span className="grid size-8 place-items-center rounded-full bg-emerald-900 text-xs font-semibold text-emerald-50">{(admin?.displayName || admin?.username || 'A').slice(0, 1).toUpperCase()}</span>
              <span className="hidden max-w-32 truncate text-sm font-medium text-slate-700 sm:block">{admin?.displayName || admin?.username}</span>
              <ChevronsUpDown className="hidden size-3.5 text-slate-400 sm:block" aria-hidden="true" />
            </button>
            {userOpen && (
              <>
                <button className="fixed inset-0 z-30 cursor-default" onClick={() => setUserOpen(false)} aria-label="关闭用户菜单" tabIndex={-1} />
                <div role="menu" className="absolute right-0 top-[calc(100%+8px)] z-40 w-52 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl">
                  <div className="border-b border-slate-100 px-3 py-2.5">
                    <p className="truncate text-sm font-medium text-slate-900">{admin?.displayName || admin?.username}</p>
                    <p className="mt-0.5 text-xs text-slate-500">{admin?.role || '管理员'}</p>
                  </div>
                  <button role="menuitem" className="mt-1 flex min-h-10 w-full items-center gap-2.5 rounded-lg px-3 text-sm text-slate-600 hover:bg-slate-50" onClick={() => { setPasswordOpen(true); setUserOpen(false) }}><Settings2 className="size-4" aria-hidden="true" />修改密码</button>
                  <button role="menuitem" className="flex min-h-10 w-full items-center gap-2.5 rounded-lg px-3 text-sm text-red-700 hover:bg-red-50" onClick={logout}><LogOut className="size-4" aria-hidden="true" />退出登录</button>
                </div>
              </>
            )}
          </div>
        </header>
        <main id="main-content" className="mx-auto w-full max-w-[1600px] p-4 sm:p-6 lg:p-8">{children || <Outlet />}</main>
      </div>
      <ChangePassword open={passwordOpen} onClose={() => setPasswordOpen(false)} />
    </div>
  )
}

export function LoginAside() {
  return (
    <div className="relative hidden overflow-hidden bg-[#10231f] p-12 lg:flex lg:flex-col lg:justify-between">
      <div className="relative z-10"><Brand /></div>
      <div className="relative z-10 max-w-lg">
        <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-lime-200/15 bg-lime-200/5 px-3 py-1.5 text-xs text-lime-100/75"><BookOpenText className="size-3.5" aria-hidden="true" />面向私有部署的 AI 网关</div>
        <h2 className="text-4xl font-medium leading-[1.18] tracking-[-0.04em] text-white">把模型、密钥与账单，<br />收拢到一个入口。</h2>
        <p className="mt-5 max-w-md text-sm leading-7 text-emerald-50/55">连接 OpenAI 兼容提供商，统一签发调用密钥，并按真实 Token 用量完成计费。</p>
        <div className="mt-10 grid grid-cols-3 gap-3 border-t border-white/10 pt-6 text-xs text-emerald-50/55">
          <div><Network className="mb-3 size-5 text-lime-300" aria-hidden="true" />统一模型路由</div>
          <div><KeyRound className="mb-3 size-5 text-lime-300" aria-hidden="true" />独立访问密钥</div>
          <div><ReceiptText className="mb-3 size-5 text-lime-300" aria-hidden="true" />请求级账单</div>
        </div>
      </div>
      <p className="relative z-10 text-xs text-emerald-100/30">RelayForge · Self-hosted AI infrastructure</p>
      <div className="absolute -bottom-32 -right-24 size-[440px] rounded-full border border-lime-200/10" aria-hidden="true" />
      <div className="absolute -bottom-16 -right-8 size-[280px] rounded-full border border-lime-200/10" aria-hidden="true" />
      <div className="absolute right-24 top-24 size-2 rounded-full bg-lime-300/50 shadow-[0_0_60px_25px_rgba(190,242,100,.08)]" aria-hidden="true" />
    </div>
  )
}
