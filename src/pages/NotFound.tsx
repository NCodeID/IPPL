import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'

export default function NotFound() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4">
      <div className="w-full max-w-md rounded-lg border border-border bg-card p-8 text-center">
        <p className="text-sm font-medium tabular-nums text-ink-muted">404</p>
        <h1 className="mt-2 text-xl font-semibold tracking-[-0.02em] text-foreground">
          Halaman tidak ditemukan
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Halaman yang Anda cari tidak tersedia atau telah dipindahkan.
        </p>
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
