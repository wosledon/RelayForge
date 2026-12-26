import { AlertCircle, CheckCircle2, X } from 'lucide-react'
import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { cx, errorText } from '../lib/format'
import { ToastContext, type Toast, type ToastContextValue } from './toast-context'

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const remove = useCallback((id: number) => setToasts((items) => items.filter((item) => item.id !== id)), [])
  const add = useCallback((tone: Toast['tone'], message: string) => {
    const id = Date.now() + Math.random()
    setToasts((items) => [...items.slice(-3), { id, tone, message }])
    window.setTimeout(() => remove(id), tone === 'error' ? 7000 : 4000)
  }, [remove])
  const value = useMemo<ToastContextValue>(() => ({
    success: (message) => add('success', message),
    error: (error) => add('error', errorText(error)),
    info: (message) => add('info', message),
  }), [add])

  return (
    <ToastContext.Provider value={value}>
      {children}
      {createPortal(
        <div className="pointer-events-none fixed inset-x-4 top-4 z-[70] flex flex-col items-end gap-2 sm:left-auto sm:w-full sm:max-w-sm" aria-live="polite" aria-atomic="false">
          {toasts.map((toast) => (
            <div key={toast.id} role={toast.tone === 'error' ? 'alert' : 'status'} className={cx('pointer-events-auto flex w-full items-start gap-3 rounded-xl border bg-white p-4 text-sm shadow-xl', toast.tone === 'error' ? 'border-red-200' : 'border-slate-200')}>
              {toast.tone === 'error' ? <AlertCircle className="mt-0.5 size-5 shrink-0 text-red-600" aria-hidden="true" /> : <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-600" aria-hidden="true" />}
              <p className="min-w-0 flex-1 leading-5 text-slate-700">{toast.message}</p>
              <button className="-m-2 grid size-9 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700" onClick={() => remove(toast.id)} aria-label="关闭通知"><X className="size-4" aria-hidden="true" /></button>
            </div>
          ))}
        </div>,
        document.body,
      )}
    </ToastContext.Provider>
  )
}
