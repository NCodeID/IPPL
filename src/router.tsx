import { lazy, Suspense, type ReactNode } from 'react'
import { createBrowserRouter, Navigate } from 'react-router-dom'
import AccessGuard from '@/components/AccessGuard'
import ProtectedRoute from '@/components/ProtectedRoute'
import { ROUTE_ACCESS_BY_PATH } from '@/config/navigation'
import Login from '@/pages/Login'

const AppLayout = lazy(() => import('@/layouts/AppLayout'))
const Dashboard = lazy(() => import('@/pages/Dashboard'))
const OrdersPage = lazy(() => import('@/pages/modules/OrdersPage'))
const FinancePage = lazy(() => import('@/pages/modules/FinancePage'))
const SalesReportsPage = lazy(() => import('@/pages/modules/SalesReportsPage'))
const PurchaseRequestsPage = lazy(() => import('@/pages/modules/PurchaseRequestsPage'))
const CatalogPage = lazy(() => import('@/pages/modules/CatalogPage'))
const UsersPage = lazy(() => import('@/pages/modules/UsersPage'))
const NotFound = lazy(() => import('@/pages/NotFound'))

const routeFallback = (
  <div className="flex min-h-full items-center justify-center py-20 text-sm text-muted-foreground">
    Memuat…
  </div>
)

function withSuspense(node: ReactNode) {
  return <Suspense fallback={routeFallback}>{node}</Suspense>
}

let didPreloadApp = false

export function preloadAuthenticatedApp(): void {
  if (didPreloadApp || typeof window === 'undefined') return
  didPreloadApp = true
  void import('@/layouts/AppLayout')
  void import('@/pages/Dashboard')
}

export const router = createBrowserRouter([
  { path: '/login', element: <Login /> },
  {
    element: <ProtectedRoute />,
    children: [
      {
        element: withSuspense(<AppLayout />),
        children: [
          { path: '/', element: <Navigate to="/dashboard" replace /> },
          {
            path: '/dashboard',
            element: (
              <AccessGuard rule={ROUTE_ACCESS_BY_PATH['/dashboard']}>
                {withSuspense(<Dashboard />)}
              </AccessGuard>
            ),
          },
          {
            path: '/orders',
            element: (
              <AccessGuard rule={ROUTE_ACCESS_BY_PATH['/orders']}>
                {withSuspense(<OrdersPage />)}
              </AccessGuard>
            ),
          },
          {
            path: '/finance',
            element: (
              <AccessGuard rule={ROUTE_ACCESS_BY_PATH['/finance']}>
                {withSuspense(<FinancePage />)}
              </AccessGuard>
            ),
          },
          {
            path: '/sales-reports',
            element: (
              <AccessGuard rule={ROUTE_ACCESS_BY_PATH['/sales-reports']}>
                {withSuspense(<SalesReportsPage />)}
              </AccessGuard>
            ),
          },
          {
            path: '/purchase-requests',
            element: (
              <AccessGuard rule={ROUTE_ACCESS_BY_PATH['/purchase-requests']}>
                {withSuspense(<PurchaseRequestsPage />)}
              </AccessGuard>
            ),
          },
          {
            path: '/catalog',
            element: (
              <AccessGuard rule={ROUTE_ACCESS_BY_PATH['/catalog']}>
                {withSuspense(<CatalogPage />)}
              </AccessGuard>
            ),
          },
          {
            path: '/users',
            element: (
              <AccessGuard rule={ROUTE_ACCESS_BY_PATH['/users']}>
                {withSuspense(<UsersPage />)}
              </AccessGuard>
            ),
          },
          { path: '*', element: withSuspense(<NotFound />) },
        ],
      },
    ],
  },
])
