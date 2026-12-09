import { lazy, Suspense, type ReactNode } from 'react'
import { createBrowserRouter } from 'react-router-dom'
import ProtectedRoute from '@/components/ProtectedRoute'
import Login from '@/pages/Login'

const AppLayout = lazy(() => import('@/layouts/AppLayout'))
const Home = lazy(() => import('@/pages/Home'))
const About = lazy(() => import('@/pages/About'))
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
  void import('@/pages/Home')
}

export const router = createBrowserRouter([
  { path: '/login', element: <Login /> },
  {
    element: <ProtectedRoute />,
    children: [
      {
        element: withSuspense(<AppLayout />),
        children: [
          { path: '/', element: withSuspense(<Home />) },
          { path: '/about', element: withSuspense(<About />) },
          { path: '*', element: withSuspense(<NotFound />) },
        ],
      },
    ],
  },
])
