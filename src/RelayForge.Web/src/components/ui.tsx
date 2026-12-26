import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronRight,
  Copy,
  Inbox,
  LoaderCircle,
  RefreshCw,
  X,
} from 'lucide-react'
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ComponentProps,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { cx, errorText } from '../lib/format'

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger'
type ButtonSize = 'sm' | 'md' | 'icon'

function buttonClassName(variant: ButtonVariant, size: ButtonSize, className?: string) {
  return cx(
    'inline-flex shrink-0 items-center justify-center gap-2 rounded-lg font-medium transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 disabled:pointer-events-none disabled:opacity-50',
    size === 'sm' && 'min-h-9 px-3 text-sm',
    size === 'md' && 'min-h-11 px-4 text-sm',
    size === 'icon' && 'size-11',
    variant === 'primary' && 'bg-teal-800 text-white shadow-sm hover:-translate-y-px hover:bg-teal-900 active:translate-y-0',
    variant === 'secondary' && 'border border-slate-200 bg-white text-slate-700 shadow-xs hover:border-slate-300 hover:bg-slate-50 active:bg-slate-100',
    variant === 'ghost' && 'text-slate-600 hover:bg-slate-100 hover:text-slate-950',
    variant === 'danger' && 'bg-red-700 text-white shadow-sm hover:bg-red-800',
    className,
  )
}

export function Button({
  variant = 'secondary',
  size = 'md',
  loading = false,
  className,
  children,
  disabled,
  type = 'button',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant
  size?: ButtonSize
  loading?: boolean
}) {
  return (
    <button
      type={type}
      className={buttonClassName(variant, size, className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}
      {children}
    </button>
  )
}

export function LinkButton({
  variant = 'secondary',
  size = 'md',
  className,
  children,
  ...props
}: Omit<ComponentProps<typeof Link>, 'className'> & {
  variant?: ButtonVariant
  size?: ButtonSize
  className?: string
}) {
  return <Link className={buttonClassName(variant, size, className)} {...props}>{children}</Link>
}

export function Card({ className, children, ...props }: ComponentProps<'section'>) {
  return (
    <section className={cx('rounded-xl border border-slate-200/90 bg-white shadow-xs', className)} {...props}>
      {children}
    </section>
  )
}

export function CardHeader({
  title,
  description,
  action,
  className,
}: {
  title: ReactNode
  description?: ReactNode
  action?: ReactNode
  className?: string
}) {
  return (
    <div className={cx('flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-4', className)}>
      <div className="min-w-0">
        <h2 className="text-sm font-semibold text-slate-950">{title}</h2>
        {description && <p className="mt-1 text-xs leading-5 text-slate-500">{description}</p>}
      </div>
      {action}
    </div>
  )
}

export function PageHeader({
  title,
  description,
  actions,
  back,
}: {
  title: string
  description?: ReactNode
  actions?: ReactNode
  back?: { to: string; label: string }
}) {
  return (
    <header className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <div className="min-w-0">
        {back && (
          <Link to={back.to} className="mb-3 inline-flex min-h-8 items-center gap-1 text-sm text-slate-500 hover:text-teal-800">
            <ArrowLeft className="size-4" aria-hidden="true" />
            {back.label}
          </Link>
        )}
        <h1 className="text-2xl font-semibold tracking-[-0.025em] text-slate-950 sm:text-[28px]">{title}</h1>
        {description && <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-500">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  )
}

export function Field({
  id,
  label,
  hint,
  error,
  required,
  children,
  className,
}: {
  id: string
  label: ReactNode
  hint?: ReactNode
  error?: string
  required?: boolean
  children: ReactNode
  className?: string
}) {
  return (
    <div className={cx('space-y-1.5', className)}>
      <label htmlFor={id} className="block text-sm font-medium text-slate-700">
        {label}
        {required && <span className="ml-1 text-red-600" aria-hidden="true">*</span>}
      </label>
      {children}
      {hint && !error && <p id={`${id}-hint`} className="text-xs leading-5 text-slate-500">{hint}</p>}
      {error && <p id={`${id}-error`} className="flex items-start gap-1.5 text-xs leading-5 text-red-700"><AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />{error}</p>}
    </div>
  )
}

const controlClass =
  'block w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-950 shadow-xs outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-teal-700 focus:ring-3 focus:ring-teal-700/10 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500 aria-invalid:border-red-500 aria-invalid:ring-red-500/10'

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input className={cx(controlClass, 'h-11', className)} {...props} />
}

export { Select } from './select'

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return <textarea className={cx(controlClass, 'min-h-24 py-2.5 leading-6', className)} {...props} />
}

export function FormError({ error }: { error?: unknown }) {
  if (!error) return null
  return (
    <div role="alert" className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-sm leading-5 text-red-800">
      <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>{errorText(error)}</span>
    </div>
  )
}

const tones = {
  neutral: 'bg-slate-100 text-slate-600 ring-slate-200',
  success: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  warning: 'bg-amber-50 text-amber-800 ring-amber-200',
  danger: 'bg-red-50 text-red-700 ring-red-200',
  info: 'bg-sky-50 text-sky-700 ring-sky-200',
  teal: 'bg-teal-50 text-teal-800 ring-teal-200',
}

export function Badge({
  children,
  tone = 'neutral',
  dot = false,
  className,
}: {
  children: ReactNode
  tone?: keyof typeof tones
  dot?: boolean
  className?: string
}) {
  return (
    <span className={cx('inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium ring-1 ring-inset', tones[tone], className)}>
      {dot && <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />}
      {children}
    </span>
  )
}

export function StatusBadge({ status, enabled }: { status?: string; enabled?: boolean }) {
  const value = (enabled === false ? 'disabled' : status || 'active').toLowerCase()
  if (['active', 'enabled', 'healthy', 'success', 'succeeded', 'completed', 'billed', 'ready', 'ok'].includes(value)) {
    const labels: Record<string, string> = { success: '成功', succeeded: '成功', completed: '已完成', billed: '已计费', healthy: '正常', ready: '就绪', ok: '正常' }
    return <Badge tone="success" dot>{labels[value] || '已启用'}</Badge>
  }
  if (['error', 'failed', 'failure', 'unhealthy', 'revoked', 'provider_failed', 'gateway_failed'].includes(value)) {
    const labels: Record<string, string> = { failed: '失败', failure: '失败', error: '异常', unhealthy: '异常', revoked: '已吊销', provider_failed: '上游失败', gateway_failed: '网关失败' }
    return <Badge tone="danger" dot>{labels[value] || value}</Badge>
  }
  if (['pending', 'running', 'processing', 'streaming'].includes(value)) {
    const labels: Record<string, string> = { pending: '等待中', running: '处理中', processing: '处理中', streaming: '流式响应中' }
    return <Badge tone="info" dot>{labels[value] || value}</Badge>
  }
  if (['usage_missing', 'warning', 'manual_required', 'partial'].includes(value)) {
    return <Badge tone="warning" dot>{value === 'usage_missing' ? 'Usage 缺失' : value === 'manual_required' ? '需手动确认' : value}</Badge>
  }
  if (['disabled', 'inactive', 'closed', 'expired', 'unbilled', 'no_charge', 'client_cancelled', 'unknown'].includes(value)) {
    const labels: Record<string, string> = { disabled: '已禁用', inactive: '未启用', closed: '已关闭', expired: '已过期', unbilled: '未计费', no_charge: '不收费', client_cancelled: '客户端取消', unknown: '未知' }
    return <Badge dot>{labels[value] || value}</Badge>
  }
  return <Badge>{value}</Badge>
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx('animate-pulse rounded-md bg-slate-100', className)} aria-hidden="true" />
}

export function LoadingState({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-3 p-5" role="status" aria-label="正在加载">
      {Array.from({ length: rows }, (_, index) => <Skeleton key={index} className="h-12 w-full" />)}
      <span className="sr-only">正在加载数据…</span>
    </div>
  )
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div className="flex min-h-56 flex-col items-center justify-center px-6 py-12 text-center" role="alert">
      <div className="mb-4 grid size-11 place-items-center rounded-full bg-red-50 text-red-700"><AlertCircle className="size-5" aria-hidden="true" /></div>
      <h2 className="text-sm font-semibold text-slate-900">数据加载失败</h2>
      <p className="mt-2 max-w-md text-sm leading-6 text-slate-500">{errorText(error)}</p>
      {onRetry && <Button className="mt-5" size="sm" onClick={onRetry}><RefreshCw className="size-4" aria-hidden="true" />重新加载</Button>}
    </div>
  )
}

export function EmptyState({
  title,
  description,
  action,
  icon,
}: {
  title: string
  description?: string
  action?: ReactNode
  icon?: ReactNode
}) {
  return (
    <div className="flex min-h-56 flex-col items-center justify-center px-6 py-12 text-center">
      <div className="mb-4 grid size-11 place-items-center rounded-full border border-slate-200 bg-slate-50 text-slate-400">{icon || <Inbox className="size-5" aria-hidden="true" />}</div>
      <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
      {description && <p className="mt-2 max-w-sm text-sm leading-6 text-slate-500">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}

export function QueryState({
  isLoading,
  error,
  onRetry,
  isEmpty,
  emptyTitle = '暂无数据',
  emptyDescription,
  emptyAction,
  children,
  loadingRows,
}: {
  isLoading: boolean
  error?: unknown
  onRetry?: () => void
  isEmpty?: boolean
  emptyTitle?: string
  emptyDescription?: string
  emptyAction?: ReactNode
  children: ReactNode
  loadingRows?: number
}) {
  if (isLoading) return <LoadingState rows={loadingRows} />
  if (error) return <ErrorState error={error} onRetry={onRetry} />
  if (isEmpty) return <EmptyState title={emptyTitle} description={emptyDescription} action={emptyAction} />
  return children
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
}: {
  open: boolean
  onClose: () => void
  title: string
  description?: string
  children: ReactNode
  footer?: ReactNode
  size?: 'sm' | 'md' | 'lg' | 'xl'
}) {
  const titleId = useId()
  const descriptionId = useId()
  const panel = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    if (!open) return
    const previous = document.activeElement as HTMLElement | null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const focusTimer = window.setTimeout(() => {
      const first = panel.current?.querySelector<HTMLElement>('[autofocus]') ||
        panel.current?.querySelector<HTMLElement>('input, select, textarea') ||
        panel.current?.querySelector<HTMLElement>('button')
      first?.focus()
    }, 0)
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRef.current()
      if (event.key !== 'Tab') return
      const focusable = Array.from(
        panel.current?.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex="0"]') || [],
      )
      if (!focusable.length) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      window.clearTimeout(focusTimer)
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', onKeyDown)
      previous?.focus()
    }
  }, [open])

  if (!open) return null
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-6" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        className={cx(
          'flex max-h-[92svh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl',
          size === 'sm' && 'sm:max-w-md',
          size === 'md' && 'sm:max-w-lg',
          size === 'lg' && 'sm:max-w-2xl',
          size === 'xl' && 'sm:max-w-4xl',
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-4 sm:px-6">
          <div>
            <h2 id={titleId} className="text-base font-semibold text-slate-950">{title}</h2>
            {description && <p id={descriptionId} className="mt-1 text-sm leading-5 text-slate-500">{description}</p>}
          </div>
          <Button variant="ghost" size="icon" className="-mr-2 -mt-2 size-10" onClick={onClose} aria-label="关闭对话框"><X className="size-5" aria-hidden="true" /></Button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">{children}</div>
        {footer && <div className="flex flex-col-reverse gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-4 sm:flex-row sm:justify-end sm:px-6">{footer}</div>}
      </div>
    </div>,
    document.body,
  )
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = '确认',
  danger = false,
  loading = false,
}: {
  open: boolean
  onClose: () => void
  onConfirm: () => void
  title: string
  description: ReactNode
  confirmLabel?: string
  danger?: boolean
  loading?: boolean
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      footer={<><Button onClick={onClose} disabled={loading}>取消</Button><Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm} loading={loading}>{confirmLabel}</Button></>}
    >
      <div className="text-sm leading-6 text-slate-600">{description}</div>
    </Modal>
  )
}

export function CursorPagination({
  nextCursor,
  hasPrevious,
  onNext,
  onPrevious,
  total,
}: {
  nextCursor?: string | null
  hasPrevious?: boolean
  onNext: () => void
  onPrevious: () => void
  total?: number
}) {
  if (!nextCursor && !hasPrevious && total === undefined) return null
  return (
    <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-5 py-3">
      <p className="text-xs text-slate-500">{total === undefined ? '游标分页' : `共 ${total.toLocaleString('zh-CN')} 条`}</p>
      <div className="flex gap-2">
        <Button size="sm" onClick={onPrevious} disabled={!hasPrevious}><ArrowLeft className="size-4" aria-hidden="true" />上一页</Button>
        <Button size="sm" onClick={onNext} disabled={!nextCursor}>下一页<ArrowRight className="size-4" aria-hidden="true" /></Button>
      </div>
    </div>
  )
}

export function CopyButton({ value, label = '复制', onCopied }: { value: string; label?: string; onCopied?: () => void }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      onCopied?.()
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      setCopied(false)
    }
  }
  return (
    <Button type="button" size="sm" onClick={copy} aria-label={copied ? '已复制' : label}>
      {copied ? <Check className="size-4 text-emerald-600" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
      {copied ? '已复制' : label}
    </Button>
  )
}

export function InlineLink({ children }: { children: ReactNode }) {
  return <span className="inline-flex items-center gap-1 font-medium text-teal-800">{children}<ChevronRight className="size-3.5" aria-hidden="true" /></span>
}
