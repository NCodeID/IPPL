import ShieldAlert from 'lucide-react/icons/shield-alert'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/contexts/AuthContext'
import { getUserRole, ROLE_LABELS } from '@/lib/rbac'

interface ForbiddenProps {
  message?: string
}

const shieldIcon = <ShieldAlert className="size-5 text-muted-foreground" aria-hidden="true" />

export default function Forbidden({ message }: ForbiddenProps) {
  const { user } = useAuth()
  const role = getUserRole(user)
  const roleLabel = role ? ROLE_LABELS[role] : null

  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4">
      <div className="w-full max-w-md rounded-lg border border-border bg-card p-8 text-center">
        <div className="mx-auto flex size-11 items-center justify-center rounded-[4px] border border-border bg-background">
          {shieldIcon}
        </div>
        <h1 className="mt-5 text-xl font-semibold tracking-[-0.02em] text-foreground">
          Akses ditolak
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          {message ?? 'Akun Anda tidak memiliki izin untuk membuka halaman ini.'}
        </p>
        {roleLabel ? (
          <p className="mt-3 text-xs text-ink-muted">
            Peran aktif: <span className="font-medium text-foreground">{roleLabel}</span>
          </p>
        ) : null}
        <div className="mt-6">
          <Button
            asChild
            className="h-10 rounded-[4px] bg-primary px-5 text-sm font-medium text-primary-foreground hover:bg-brand-hover"
          >
            <Link to="/dashboard">Kembali ke Dashboard</Link>
          </Button>
        </div>
      </div>
    </div>
  )
}
