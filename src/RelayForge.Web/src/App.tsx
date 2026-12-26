import { Compass, LoaderCircle } from 'lucide-react'
import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router-dom'
import { RequireAuth } from './app/auth'
import { AppLayout } from './components/layout'
import { Card, LinkButton } from './components/ui'

const LoginPage = lazy(() => import('./features/auth/LoginPage'))
const DashboardPage = lazy(() => import('./features/dashboard/DashboardPage'))
const ProvidersPage = lazy(() => import('./features/providers/ProvidersPage'))
const ProviderWizardPage = lazy(() => import('./features/providers/ProviderWizardPage'))
const ProviderDetailPage = lazy(() => import('./features/providers/ProviderDetailPage'))
const ApiKeysPage = lazy(() => import('./features/api-keys/ApiKeysPage'))
const BillingAccountsPage = lazy(() => import('./features/billing/BillingAccountsPage'))
const LedgerPage = lazy(() => import('./features/billing/LedgerPage'))
const UsagePage = lazy(() => import('./features/usage/UsagePage'))
const IntegrationDocsPage = lazy(() => import('./features/docs/IntegrationDocsPage'))

export default function App() {
  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route element={<RequireAuth><AppLayout /></RequireAuth>}>
          <Route index element={<DashboardPage />} />
          <Route path="providers" element={<ProvidersPage />} />
          <Route path="providers/new" element={<ProviderWizardPage />} />
          <Route path="providers/:id" element={<ProviderDetailPage />} />
          <Route path="api-keys" element={<ApiKeysPage />} />
          <Route path="docs" element={<IntegrationDocsPage />} />
          <Route path="billing/accounts" element={<BillingAccountsPage />} />
          <Route path="billing/ledger" element={<LedgerPage />} />
          <Route path="usage" element={<UsagePage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </Suspense>
  )
}

function RouteFallback() {
  return <div className="grid min-h-[60svh] place-items-center" role="status"><div className="flex items-center gap-2 text-sm text-slate-500"><LoaderCircle className="size-4 animate-spin" aria-hidden="true" />正在加载管理页面…</div></div>
}

function NotFoundPage() {
  return (
    <Card className="mx-auto mt-16 max-w-lg p-8 text-center">
      <Compass className="mx-auto size-8 text-slate-400" aria-hidden="true" />
      <h1 className="mt-4 text-xl font-semibold text-slate-950">页面不存在</h1>
      <p className="mt-2 text-sm leading-6 text-slate-500">该管理路由不存在，或已被移动。</p>
      <LinkButton to="/" variant="primary" className="mt-6">返回网关概览</LinkButton>
    </Card>
  )
}
