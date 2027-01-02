import type { ReactNode } from 'react'
import { Outlet } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { canAccess, type AccessRule } from '@/lib/rbac'
import Forbidden from '@/pages/Forbidden'

interface AccessGuardProps {
  rule: AccessRule
  children?: ReactNode
}

export default function AccessGuard({ rule, children }: AccessGuardProps) {
  const { user } = useAuth()

  if (!canAccess(user, rule)) {
    return <Forbidden />
  }

  return children ? <>{children}</> : <Outlet />
}
