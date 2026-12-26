import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowRight, Eye, EyeOff, LockKeyhole, ShieldCheck, UserRound, Waypoints } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { z } from 'zod'
import { useAuth } from '../../app/auth-context'
import { LoginAside } from '../../components/layout'
import { Button, Field, FormError, Input } from '../../components/ui'

const loginSchema = z.object({
  username: z.string().trim().min(1, '请输入管理员用户名'),
  password: z.string().min(1, '请输入管理员密码'),
})
type LoginForm = z.infer<typeof loginSchema>

export default function LoginPage() {
  const { isAuthenticated, login } = useAuth()
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<unknown>()
  const [submitting, setSubmitting] = useState(false)
  const navigate = useNavigate()
  const location = useLocation()
  const { register, handleSubmit, formState: { errors } } = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
    defaultValues: { username: '', password: '' },
  })

  if (isAuthenticated) return <Navigate to="/" replace />

  const submit = handleSubmit(async (values) => {
    setSubmitting(true)
    setError(undefined)
    try {
      await login(values.username, values.password)
      const from = (location.state as { from?: string } | null)?.from
      navigate(from && from !== '/login' ? from : '/', { replace: true })
    } catch (submitError) {
      setError(submitError)
    } finally {
      setSubmitting(false)
    }
  })

  return (
    <main className="grid min-h-svh bg-white lg:grid-cols-[minmax(0,1.05fr)_minmax(480px,.95fr)]">
      <LoginAside />
      <section className="relative flex min-h-svh items-center justify-center px-5 py-12 sm:px-10">
        <div className="absolute left-6 top-6 flex items-center gap-2.5 lg:hidden">
          <span className="grid size-9 place-items-center rounded-lg bg-emerald-900 text-lime-300"><Waypoints className="size-5" aria-hidden="true" /></span>
          <span className="text-lg font-semibold tracking-tight text-slate-950">RelayForge</span>
        </div>
        <div className="w-full max-w-[400px]">
          <div className="mb-8">
            <div className="mb-5 grid size-11 place-items-center rounded-xl border border-slate-200 bg-slate-50 text-teal-800 lg:hidden"><LockKeyhole className="size-5" aria-hidden="true" /></div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-teal-800">Admin console</p>
            <h1 className="text-3xl font-semibold tracking-[-0.035em] text-slate-950">登录管理控制台</h1>
            <p className="mt-3 text-sm leading-6 text-slate-500">使用部署时配置的管理员账号继续。</p>
          </div>
          <form onSubmit={submit} className="space-y-5" noValidate>
            <FormError error={error} />
            <Field id="username" label="用户名" required error={errors.username?.message}>
              <div className="relative">
                <UserRound className="pointer-events-none absolute left-3 top-3.5 size-4 text-slate-400" aria-hidden="true" />
                <Input id="username" className="pl-10" autoComplete="username" autoCapitalize="none" autoFocus placeholder="管理员用户名" aria-invalid={Boolean(errors.username)} {...register('username')} />
              </div>
            </Field>
            <Field id="password" label="密码" required error={errors.password?.message}>
              <div className="relative">
                <LockKeyhole className="pointer-events-none absolute left-3 top-3.5 size-4 text-slate-400" aria-hidden="true" />
                <Input id="password" className="px-10" type={showPassword ? 'text' : 'password'} autoComplete="current-password" placeholder="输入登录密码" aria-invalid={Boolean(errors.password)} {...register('password')} />
                <button type="button" className="absolute right-0 top-0 grid size-11 place-items-center rounded-r-lg text-slate-400 hover:text-slate-700" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? '隐藏密码' : '显示密码'}>{showPassword ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}</button>
              </div>
            </Field>
            <Button type="submit" variant="primary" className="w-full" loading={submitting}>登录<ArrowRight className="size-4" aria-hidden="true" /></Button>
          </form>
          <div className="mt-8 flex items-start gap-2.5 rounded-lg bg-slate-50 px-3.5 py-3 text-xs leading-5 text-slate-500">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-teal-700" aria-hidden="true" />
            <span>访问令牌仅保存在当前页面内存中，刷新或关闭页面后需要重新登录。</span>
          </div>
          <p className="mt-6 text-center text-xs leading-5 text-slate-400">账号由部署管理员维护，不提供公开注册。</p>
        </div>
      </section>
    </main>
  )
}
