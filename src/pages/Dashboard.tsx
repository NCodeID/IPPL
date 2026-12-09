import { lazy, Suspense, type ComponentType, type LazyExoticComponent } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { getUserRole, type RoleName } from '@/lib/rbac'
import Forbidden from '@/pages/Forbidden'

const ROLE_DASHBOARDS: Record<RoleName, LazyExoticComponent<ComponentType>> = {
  admin: lazy(() => import('@/pages/dashboards/AdminDashboard')),
  akuntan: lazy(() => import('@/pages/dashboards/AkuntanDashboard')),
  kasir: lazy(() => import('@/pages/dashboards/KasirDashboard')),
  dapur: lazy(() => import('@/pages/dashboards/DapurDashboard')),
  runner: lazy(() => import('@/pages/dashboards/RunnerDashboard')),
  gudang: lazy(() => import('@/pages/dashboards/GudangDashboard')),
}

const dashboardFallback = (
  <div className="flex min-h-[40vh] items-center justify-center text-sm text-ink-muted">
    Memuat dashboard…
  </div>
)

export default function Dashboard() {
  const { user } = useAuth()
  const role = getUserRole(user)

  if (!role) {
    return (
      <Forbidden message="Peran akun Anda belum dikenali. Hubungi admin untuk mengatur hak akses." />
    )
  }

  const RoleDashboard = ROLE_DASHBOARDS[role]

  return (
    <Suspense fallback={dashboardFallback}>
      <RoleDashboard />
    </Suspense>
  )
}
