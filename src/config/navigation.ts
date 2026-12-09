import type { AuthUser } from '@/lib/auth'
import { ALL_ROLES, canAccess, hasMultiPageAccess, type AccessRule } from '@/lib/rbac'

export type NavIconKey =
  | 'dashboard'
  | 'orders'
  | 'finance'
  | 'sales-reports'
  | 'purchase-requests'
  | 'catalog'
  | 'users'

export interface AppRouteConfig {
  path: string
  label: string
  subtitle: string
  iconKey: NavIconKey
  access: AccessRule
}

export const APP_ROUTES: readonly AppRouteConfig[] = [
  {
    path: '/dashboard',
    label: 'Ringkasan',
    subtitle: 'Gambaran operasional dan metrik utama RestoNexa.',
    iconKey: 'dashboard',
    access: { roles: ALL_ROLES },
  },
  {
    path: '/orders',
    label: 'Pesanan & Checkout',
    subtitle: 'Monitor antrean pesanan aktif dan transaksi checkout kasir.',
    iconKey: 'orders',
    access: { roles: ['admin'], permissions: ['manage_orders', 'manage_payments'] },
  },
  {
    path: '/finance',
    label: 'Keuangan',
    subtitle: 'Ringkasan arus kas, transaksi kas, dan riwayat pembayaran.',
    iconKey: 'finance',
    access: {
      roles: ['admin', 'akuntan'],
      permissions: ['manage_payments', 'manage_cash_transactions'],
    },
  },
  {
    path: '/sales-reports',
    label: 'Laporan Penjualan',
    subtitle: 'Rekap penjualan harian dan performa produk terlaris.',
    iconKey: 'sales-reports',
    access: { roles: ['admin', 'akuntan'], permissions: ['manage_payments'] },
  },
  {
    path: '/purchase-requests',
    label: 'Purchase Request',
    subtitle: 'Persetujuan pengajuan bahan baku dan penyelesaian settlement.',
    iconKey: 'purchase-requests',
    access: { roles: ['admin', 'akuntan'], permissions: ['manage_purchase_requests'] },
  },
  {
    path: '/catalog',
    label: 'Menu & Kategori',
    subtitle: 'Kelola daftar produk makanan, minuman, dan kategori menu.',
    iconKey: 'catalog',
    access: { roles: ['admin'], permissions: ['manage_products', 'manage_categories'] },
  },
  {
    path: '/users',
    label: 'User & Hak Akses',
    subtitle: 'Pengaturan akun pengguna, peran, dan izin akses sistem.',
    iconKey: 'users',
    access: { roles: ['admin'], permissions: ['manage_users', 'manage_roles'] },
  },
]

export const ROUTE_ACCESS_BY_PATH: Record<string, AccessRule> = Object.fromEntries(
  APP_ROUTES.map((route) => [route.path, route.access]),
)

export function getSidebarNavForUser(user: AuthUser | null | undefined): AppRouteConfig[] {
  if (!hasMultiPageAccess(user)) {
    return []
  }
  return APP_ROUTES.filter((route) => canAccess(user, route.access))
}

export function getRouteMeta(pathname: string): AppRouteConfig | undefined {
  return APP_ROUTES.find((route) => route.path === pathname)
}

export function canAccessPath(user: AuthUser | null | undefined, pathname: string): boolean {
  const rule = ROUTE_ACCESS_BY_PATH[pathname]
  if (!rule) return false
  return canAccess(user, rule)
}
