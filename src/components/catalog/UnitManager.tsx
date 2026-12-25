import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import Pencil from 'lucide-react/icons/pencil'
import Plus from 'lucide-react/icons/plus'
import Trash2 from 'lucide-react/icons/trash-2'
import { Skeleton } from '@/components/Skeleton'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { createUnit, deleteUnit, fetchUnits, updateUnit, type UnitItem } from '@/lib/adminApi'
import { isRequestCanceled } from '@/lib/dashboardApi'
import { extractApiErrorMessage } from '@/lib/kasirApi'

const EMPTY_FORM = { id: null as number | null, code: '', name: '' }

/** Kelola satuan bahan baku (UC-09). */
export function UnitManager() {
  const [units, setUnits] = useState<UnitItem[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshTick, setRefreshTick] = useState(0)
  const [form, setForm] = useState(EMPTY_FORM)
  const [error, setError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<UnitItem | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    fetchUnits(controller.signal)
      .then(setUnits)
      .catch((err) => {
        if (!isRequestCanceled(err))
          setError(extractApiErrorMessage(err, 'Gagal memuat daftar satuan.'))
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [refreshTick])

  const run = async (action: () => Promise<{ message: string }>, fallback: string) => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      toast.success((await action()).message)
      setForm(EMPTY_FORM)
      setRefreshTick((tick) => tick + 1)
    } catch (err) {
      const message = extractApiErrorMessage(err, fallback)
      setError(message)
      toast.error(message)
    } finally {
      setBusy(false)
    }
  }

  const handleSave = (event: React.FormEvent) => {
    event.preventDefault()
    const payload = { code: form.code.trim(), name: form.name.trim() }
    void run(
      () => (form.id === null ? createUnit(payload) : updateUnit(form.id, payload)),
      'Gagal menyimpan satuan.',
    )
  }

  return (
    <div className="space-y-4">
      <form
        onSubmit={handleSave}
        className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card p-4"
      >
        <Input
          required
          maxLength={20}
          value={form.code}
          onChange={(e) => setForm({ ...form, code: e.target.value })}
          placeholder="Kode (cth. kg)"
          aria-label="Kode satuan"
          className="h-9 w-36 bg-card text-sm"
        />
        <Input
          required
          maxLength={100}
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          placeholder="Nama (cth. Kilogram)"
          aria-label="Nama satuan"
          className="h-9 w-56 bg-card text-sm"
        />
        <Button
          type="submit"
          size="sm"
          disabled={busy}
          className="h-9 cursor-pointer gap-1.5 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-brand-hover"
        >
          {form.id === null ? <Plus className="size-3.5" aria-hidden="true" /> : null}
          <span>{form.id === null ? 'Tambah Satuan' : 'Simpan Perubahan'}</span>
        </Button>
        {form.id !== null ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setForm(EMPTY_FORM)
              setError(null)
            }}
            className="h-9 cursor-pointer px-3 text-xs"
          >
            Batal
          </Button>
        ) : null}
      </form>

      {error ? (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-status-error-bg px-4 py-3 text-xs text-destructive"
        >
          {error}
        </p>
      ) : null}

      <div className="overflow-hidden rounded-lg border border-border bg-card">
        {loading ? (
          <div className="space-y-2 p-5">
            <Skeleton className="h-10 w-full" />
          </div>
        ) : units.length === 0 ? (
          <p className="p-8 text-center text-sm text-muted-foreground">Belum ada satuan.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-secondary/45 text-xs font-medium text-muted-foreground">
              <tr>
                <th className="px-5 py-2.5">Kode</th>
                <th className="px-4 py-2.5">Nama</th>
                <th className="px-5 py-2.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {units.map((unit) => (
                <tr key={unit.id} className="hover:bg-secondary/35">
                  <td className="px-5 py-3 font-semibold text-foreground">{unit.code}</td>
                  <td className="px-4 py-3 text-foreground">{unit.name}</td>
                  <td className="px-5 py-3 text-right">
                    <div className="inline-flex items-center justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setForm(unit)
                          setError(null)
                        }}
                        aria-label={`Edit satuan ${unit.name}`}
                        className="inline-flex size-7 cursor-pointer items-center justify-center rounded border border-border bg-card text-muted-foreground hover:bg-secondary"
                      >
                        <Pencil className="size-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setConfirmDelete(unit)}
                        aria-label={`Hapus satuan ${unit.name}`}
                        className="inline-flex size-7 cursor-pointer items-center justify-center rounded border border-border bg-card text-muted-foreground hover:bg-status-error-bg hover:text-destructive"
                      >
                        <Trash2 className="size-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <AlertDialog
        open={confirmDelete !== null}
        onOpenChange={(open) => !open && setConfirmDelete(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Hapus satuan?</AlertDialogTitle>
            <AlertDialogDescription>
              Yakin ingin menghapus satuan <strong>{confirmDelete?.name}</strong>? Satuan yang masih
              dipakai bahan baku tidak bisa dihapus.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Batal</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                const target = confirmDelete
                if (target) void run(() => deleteUnit(target.id), 'Gagal menghapus satuan.')
              }}
            >
              Hapus
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
