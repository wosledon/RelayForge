import { Component, type ErrorInfo, type ReactNode } from 'react'
import { Button } from '../components/ui'

export class ErrorBoundary extends Component<{ children: ReactNode }, { error?: Error }> {
  state: { error?: Error } = {}

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('RelayForge UI error', error, info.componentStack)
  }

  render() {
    if (this.state.error) {
      return (
        <main className="grid min-h-svh place-items-center bg-slate-50 p-6">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-teal-800">RelayForge</p>
            <h1 className="mt-3 text-2xl font-semibold text-slate-950">管理界面遇到错误</h1>
            <p className="mt-3 text-sm leading-6 text-slate-500">当前页面无法继续渲染。请重新加载；若问题持续，请检查浏览器控制台与服务端日志。</p>
            <Button variant="primary" className="mt-6" onClick={() => window.location.reload()}>重新加载</Button>
          </div>
        </main>
      )
    }
    return this.props.children
  }
}
