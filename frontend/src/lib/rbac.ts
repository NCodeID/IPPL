import type { AuthUser } from '@/lib/auth'

export type RoleName = 'admin' | 'akuntan' | 'kasir' | 'dapur' | 'runner' | 'gudang'

export type PermissionName =
  | 'manage_users'
  | 'manage_roles'
  | 'manage_permissions'
  | 'manage_categories'
  | 'manage_products'
  | 'manage_units'
  | 'manage_ingredients'
  | 'manage_tables'
  | 'view_tables'
  | 'manage_orders'
  | 'manage_purchase_requests'
  | 'manage_payments'
  | 'manage_payment_methods'
  | 'manage_cash_transactions'

export interface AccessRule {
  roles?: readonly RoleName[]
  permissions?: readonly PermissionName[]
  requireAllPermissions?: boolean
}

export const ALL_ROLES: readonly RoleName[] = [
  'admin',
  'akuntan',
  'kasir',
  'dapur',
  'runner',
  'gudang',
]

export const MULTI_PAGE_ROLES: ReadonlySet<RoleName> = new Set(['admin', 'akuntan'])

export const ROLE_LABELS: Record<RoleName, string> = {
  admin: 'Admin',
  akuntan: 'Akuntan',
  kasir: 'Kasir',
  dapur: 'Dapur',
  runner: 'Runner',
  gudang: 'Gudang',
}

const KNOWN_ROLE_SET: ReadonlySet<string> = new Set(ALL_ROLES)

export function isKnownRole(value: string | undefined | null): value is RoleName {
  return typeof value === 'string' && KNOWN_ROLE_SET.has(value)
}

export function getUserRole(user: AuthUser | null | undefined): RoleName | null {
  const roleName = user?.role?.name
  return isKnownRole(roleName) ? roleName : null
}

export function hasMultiPageAccess(user: AuthUser | null | undefined): boolean {
  const role = getUserRole(user)
  return role !== null && MULTI_PAGE_ROLES.has(role)
}

export function getUserPermissions(user: AuthUser | null | undefined): Set<string> {
  const perms = user?.role?.permissions
  if (!Array.isArray(perms) || perms.length === 0) {
    return new Set()
  }
  return new Set(perms.map((permission) => permission.name))
}

export function canAccess(user: AuthUser | null | undefined, rule: AccessRule): boolean {
  if (!user) return false

  const role = getUserRole(user)
  if (!role) return false

  if (rule.roles && rule.roles.length > 0 && !rule.roles.includes(role)) {
    return false
  }

  if (rule.permissions && rule.permissions.length > 0) {
    const userPermissions = getUserPermissions(user)
    if (rule.requireAllPermissions) {
      return rule.permissions.every((permission) => userPermissions.has(permission))
    }
    return rule.permissions.some((permission) => userPermissions.has(permission))
  }

  return true
}
