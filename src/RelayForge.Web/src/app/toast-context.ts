import { createContext, useContext } from 'react'

export type Toast = { id: number; tone: 'success' | 'error' | 'info'; message: string }
export type ToastContextValue = {
  success: (message: string) => void
  error: (error: unknown) => void
  info: (message: string) => void
}

export const ToastContext = createContext<ToastContextValue | null>(null)

export function useToast() {
  const value = useContext(ToastContext)
  if (!value) throw new Error('useToast must be used within ToastProvider')
  return value
}
