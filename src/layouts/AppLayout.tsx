import { useEffect, useState, type ComponentType } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import BarChart3 from 'lucide-react/icons/bar-chart-3'
import ClipboardList from 'lucide-react/icons/clipboard-list'
import LayoutDashboard from 'lucide-react/icons/layout-dashboard'
import LogOut from 'lucide-react/icons/log-out'
import Menu from 'lucide-react/icons/menu'
import PanelLeftClose from 'lucide-react/icons/panel-left-close'
import PanelLeftOpen from 'lucide-react/icons/panel-left-open'
import ReceiptText from 'lucide-react/icons/receipt-text'
import Users from 'lucide-react/icons/users'
import Utensils from 'lucide-react/icons/utensils'
import Wallet from 'lucide-react/icons/wallet'
import X from 'lucide-react/icons/x'
import loginLogoMark from '@/assets/images/login-logo-mark.svg'
import { Button } from '@/components/ui/button'
import { getRouteMeta, getSidebarNavForUser, type NavIconKey } from '@/config/navigation'
import { useAuth } from '@/contexts/AuthContext'
import { formatTodayLabel } from '@/lib/format'
import { getUserRole, hasMultiPageAccess, ROLE_LABELS } from '@/lib/rbac'

const NAV_ICONS: Record<NavIconKey, ComponentType<{ className?: string }>> = {
  dashboard: LayoutDashboard,
  orders: ReceiptText,
  finance: Wallet,
  'sales-reports': BarChart3,
  'purchase-requests': ClipboardList,
  catalog: Utensils,
  users: Users,
}

const brandLogoSquare = (
  <span className="flex size-8 shrink-0 items-center justify-center rounded-md border border-sidebar-border bg-sidebar-accent">
    <img src={loginLogoMark} alt="" width={16} height={15} className="h-[15px] w-4" />
  </span>
)

const collapseIcon = <PanelLeftClose className="size-4" aria-hidden="true" />
const expandIcon = <PanelLeftOpen className="size-4" aria-hidden="true" />
const menuIcon = <Menu className="size-4" aria-hidden="true" />
const closeIcon = <X className="size-4" aria-hidden="true" />
const logoutIcon = <LogOut className="size-4" aria-hidden="true" />

function getInitials(name: string | undefined): string {
  if (!name) return 'RN'
  const parts = name.trim().split(/\s+/)
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase()
}

export default function AppLayout() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  const isMultiPage = hasMultiPageAccess(user)
  const navItems = getSidebarNavForUser(user)
  const role = getUserRole(user)
  const roleLabel = role ? ROLE_LABELS[role] : null
  const currentRouteMeta = getRouteMeta(location.pathname)
  const todayLabel = formatTodayLabel()
  const initials = getInitials(user?.name)

  useEffect(() => {
    setMobileMenuOpen(false)
  }, [location.pathname])

  useEffect(() => {
    if (!mobileMenuOpen) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [mobileMenuOpen])

  async function onLogout() {
    await logout()
    navigate('/login', { replace: true })
  }

  if (!isMultiPage) {
    return (
      <div className="flex min-h-screen flex-col bg-background">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-xs focus:font-medium focus:text-primary-foreground"
        >
          Lewati ke konten utama
        </a>
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-sidebar-border bg-sidebar px-4 text-sidebar-foreground sm:px-6">
          <div className="flex items-center gap-3">
            {brandLogoSquare}
            <span className="text-sm font-semibold tracking-[-0.02em] text-white">RestoNexa</span>
            {roleLabel ? (
              <span className="rounded-full border border-sidebar-border bg-sidebar-accent px-2.5 py-0.5 text-xs font-medium text-brand-mint">
                {roleLabel}
              </span>
            ) : null}
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden text-xs text-sidebar-foreground/70 md:inline">
              {todayLabel}
            </span>
            {user ? (
              <span className="hidden text-sm font-medium text-sidebar-foreground sm:inline">
                {user.name}
              </span>
            ) : null}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onLogout}
              className="h-8 cursor-pointer gap-1.5 rounded-md border-sidebar-border bg-sidebar-accent/70 px-3 text-xs font-medium text-white hover:bg-sidebar-accent hover:text-white"
            >
              {logoutIcon}
              <span>Keluar</span>
            </Button>
          </div>
        </header>

        <main id="main-content" className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto w-full max-w-7xl">
            <Outlet />
          </div>
        </main>
      </div>
    )
  }

  const renderNavLinks = (isMobileDrawer = false) => (
    <nav aria-label="Navigasi utama" className="flex flex-1 flex-col gap-1 p-3">
      {navItems.map((item) => {
        const Icon = NAV_ICONS[item.iconKey]
        const showLabel = isMobileDrawer || !sidebarCollapsed
        if (item.path === '/dashboard' && !isMobileDrawer) {
          return (
            <NavLink
              to={item.path}
              title={!showLabel ? item.label : undefined}
              className={({ isActive }) =>
                [
                  'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors',
                  !showLabel ? 'justify-center px-2' : '',
                  isActive
                    ? 'bg-sidebar-accent text-white'
                    : 'text-sidebar-foreground/75 hover:bg-sidebar-accent/55 hover:text-white',
                ].join(' ')
              }
            >
              {({ isActive }) => (
                <>
                  <Icon
                    className={
                      isActive ? 'size-4 shrink-0 text-brand-mint' : 'size-4 shrink-0 opacity-85'
                    }
                    aria-hidden="true"
                  />
                  {showLabel ? <span className="truncate">{item.label}</span> : null}
                </>
              )}
            </NavLink>
          )
        }
        return (
          <NavLink
            key={item.path}
            to={item.path}
            title={!showLabel ? item.label : undefined}
            className={({ isActive }) =>
              [
                'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors',
                !showLabel ? 'justify-center px-2' : '',
                isActive
                  ? 'bg-sidebar-accent text-white'
                  : 'text-sidebar-foreground/75 hover:bg-sidebar-accent/55 hover:text-white',
              ].join(' ')
            }
          >
            {({ isActive }) => (
              <>
                <Icon
                  className={
                    isActive ? 'size-4 shrink-0 text-brand-mint' : 'size-4 shrink-0 opacity-85'
                  }
                  aria-hidden="true"
                />
                {showLabel ? <span className="truncate">{item.label}</span> : null}
              </>
            )}
          </NavLink>
        )
      })}
    </nav>
  )

  const renderSidebarFooter = (isMobileDrawer = false) => {
    const showDetails = isMobileDrawer || !sidebarCollapsed
    return (
      <div className="border-t border-sidebar-border p-3">
        {showDetails ? (
          <div className="flex flex-col gap-2.5">
            <div className="flex items-center gap-2.5 px-0.5">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-sidebar-border bg-sidebar-accent text-xs font-semibold text-brand-mint">
                {initials}
              </span>
              <div className="min-w-0">
                {user ? (
                  <p className="truncate text-xs font-semibold text-white">{user.name}</p>
                ) : null}
                {roleLabel ? (
                  <p className="text-[11px] font-medium text-brand-mint">{roleLabel}</p>
                ) : null}
              </div>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="flex h-8.5 w-full cursor-pointer items-center justify-center gap-1.5 rounded-md border border-sidebar-border bg-sidebar-accent/45 text-xs font-medium text-sidebar-foreground transition-colors hover:bg-sidebar-accent hover:text-white"
            >
              {logoutIcon}
              <span>Keluar</span>
            </button>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-1">
            <button
              type="button"
              onClick={() => setSidebarCollapsed(false)}
              aria-label="Perluas sidebar"
              title="Perluas sidebar"
              className="flex w-full cursor-pointer items-center justify-center rounded-md py-2 text-sidebar-foreground/80 transition-colors hover:bg-sidebar-accent hover:text-white"
            >
              {expandIcon}
            </button>
            <button
              type="button"
              onClick={onLogout}
              aria-label="Keluar"
              title="Keluar"
              className="flex w-full cursor-pointer items-center justify-center rounded-md py-2 text-sidebar-foreground/80 transition-colors hover:bg-sidebar-accent hover:text-white"
            >
              {logoutIcon}
            </button>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="flex min-h-screen bg-background">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-xs focus:font-medium focus:text-primary-foreground"
      >
        Lewati ke konten utama
      </a>

      {/* Desktop sidebar */}
      <aside
        className={[
          'sticky top-0 hidden h-screen shrink-0 flex-col overflow-hidden border-r border-sidebar-border bg-sidebar text-sidebar-foreground transition-[width] duration-150 lg:flex',
          sidebarCollapsed ? 'w-[72px]' : 'w-60',
        ].join(' ')}
      >
        <div
          className={[
            'flex h-14 shrink-0 items-center border-b border-sidebar-border px-3',
            sidebarCollapsed ? 'justify-center' : 'justify-between',
          ].join(' ')}
        >
          {sidebarCollapsed ? (
            brandLogoSquare
          ) : (
            <div className="flex items-center gap-2.5 pl-1">
              {brandLogoSquare}
              <span className="text-sm font-semibold tracking-[-0.02em] text-white">
                RestoNexa
              </span>
            </div>
          )}

          {!sidebarCollapsed ? (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(true)}
              aria-label="Perkecil sidebar"
              className="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-sidebar-foreground/75 transition-colors hover:bg-sidebar-accent hover:text-white"
            >
              {collapseIcon}
            </button>
          ) : null}
        </div>

        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">{renderNavLinks(false)}</div>
        {renderSidebarFooter(false)}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileMenuOpen ? (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/40"
            aria-hidden="true"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-50 flex w-64 max-w-[80vw] flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground">
            <div className="flex h-14 items-center justify-between border-b border-sidebar-border px-4">
              <div className="flex items-center gap-2.5">
                {brandLogoSquare}
                <span className="text-sm font-semibold tracking-[-0.02em] text-white">
                  RestoNexa
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Tutup menu"
                className="inline-flex size-8 cursor-pointer items-center justify-center rounded-md text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-white"
              >
                {closeIcon}
              </button>
            </div>
            {renderNavLinks(true)}
            {renderSidebarFooter(true)}
          </aside>
        </div>
      ) : null}

      {/* Main area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-border bg-card px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Buka menu navigasi"
              className="inline-flex size-8 cursor-pointer items-center justify-center rounded-md border border-border text-foreground hover:bg-secondary lg:hidden"
            >
              {menuIcon}
            </button>
            <span className="text-sm font-medium text-foreground">
              {currentRouteMeta?.label ?? 'RestoNexa'}
            </span>
          </div>

          <span className="hidden text-xs font-medium text-ink-muted sm:inline">{todayLabel}</span>
        </header>

        <main id="main-content" className="flex-1 bg-background">
          <div className="mx-auto w-full max-w-6xl px-5 py-6 sm:px-8">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  )
}
