import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import Pencil from 'lucide-react/icons/pencil'
import Plus from 'lucide-react/icons/plus'
import Trash2 from 'lucide-react/icons/trash-2'
import { Skeleton } from '@/components/Skeleton'
import { StatusBadge } from '@/components/StatusBadge'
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
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  adjustIngredientStock,
  createIngredient,
  deleteIngredient,
  fetchUnits,
  updateIngredient,
  type IngredientItem,
  type UnitItem,
} from '@/lib/adminApi'
import { isRequestCanceled } from '@/lib/dashboardApi'
import { formatNumber, formatRupiah } from '@/lib/format'
import { extractApiErrorMessage } from '@/lib/kasirApi'

interface IngredientManagerProps {
  ingredients: IngredientItem[]
  loading: boolean
  onChanged: () => void
}

interface IngredientForm {
  target: IngredientItem | null
  name: string
  unitId: string
  cost: string
  stock: string
  isActive: boolean
}

/** Kelola bahan baku dan stok (UC-10), dipakai halaman Admin dan dashboard Gudang. */
export function IngredientManager({ ingredients, loading, onChanged }: IngredientManagerProps) {
  const [units, setUnits] = useState<UnitItem[]>([])
  const [search, setSearch] = useState('')
  const [form, setForm] = useState<IngredientForm | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<IngredientItem | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    fetchUnits(controller.signal)
      .then(setUnits)
      .catch((err) => {
        if (!isRequestCanceled(err)) toast.error(extractApiErrorMessage(err, 'Gagal memuat satuan.'))
      })
    return () => controller.abort()
  }, [])

  const openForm = (target: IngredientItem | null) => {
    setFormError(null)
    setForm({
      target,
      name: target?.name ?? '',
      unitId: String(target?.unit_id ?? units[0]?.id ?? ''),
      cost: target ? String(target.unit_cost) : '',
      stock: target ? String(target.stock) : '0',
      isActive: target?.is_active ?? true,
    })
  }

  const run = async (action: () => Promise<string>, fallback: string) => {
    if (busy) return
    setBusy(true)
    try {
      toast.success(await action())
      setForm(null)
      onChanged()
    } catch (err) {
      const message = extractApiErrorMessage(err, fallback)
      setFormError(message)
      toast.error(message)
    } finally {
      setBusy(false)
    }
  }

  const handleSave = (event: React.FormEvent) => {
    event.preventDefault()
    if (!form) return
    const { target } = form
    const payload = {
      name: form.name.trim(),
      unit_id: Number(form.unitId),
      unit_cost: Number(form.cost),
    }

    void run(async () => {
      if (!target) {
        await createIngredient({ ...payload, stock: Number(form.stock) })
        return `Bahan "${payload.name}" berhasil ditambahkan.`
      }
      // Stok hanya dikirim kalau diubah, supaya tidak menimpa pengurangan stok dari pesanan baru.
      const stockChanged = Number(form.stock) !== target.stock
      await updateIngredient(target.id, {
        ...payload,
        is_active: form.isActive,
        ...(stockChanged ? { stock: Number(form.stock) } : {}),
      })
      return `Bahan "${payload.name}" berhasil diperbarui.`
    }, 'Gagal menyimpan bahan baku.')
  }

  const keyword = search.trim().toLowerCase()
  const rows = keyword
    ? ingredients.filter((ing) => ing.name.toLowerCase().includes(keyword))
    : ingredients

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-4">
        <Input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari bahan baku..."
          aria-label="Cari bahan baku"
          className="h-9 max-w-xs bg-card text-sm"
        />
        <div className="flex items-center gap-3">
          <span className="text-xs text-muted-foreground">{rows.length} bahan</span>
          <Button
            type="button"
            size="sm"
            disabled={units.length === 0}
            onClick={() => openForm(null)}
            className="h-9 cursor-pointer gap-1.5 rounded-md bg-primary px-3 text-xs font-semibold text-primary-foreground hover:bg-brand-hover"
          >
            <Plus className="size-3.5" aria-hidden="true" />
            <span>Tambah Bahan</span>
          </Button>
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border border-border bg-card">
        {loading && ingredients.length === 0 ? (
          <div className="space-y-2 p-5">
            <Skeleton className="h-10 w-full" />
          </div>
        ) : rows.length === 0 ? (
          <p className="p-8 text-center text-sm text-muted-foreground">Belum ada bahan baku.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-secondary/45 text-xs font-medium text-muted-foreground">
                <tr>
                  <th className="px-5 py-2.5">Bahan baku</th>
                  <th className="px-4 py-2.5 text-right">Harga/satuan</th>
                  <th className="px-4 py-2.5 text-right">Stok</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-5 py-2.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((ing) => (
                  <tr key={ing.id} className="hover:bg-secondary/35">
                    <td className="px-5 py-3 font-medium text-foreground">{ing.name}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">
                      {formatRupiah(ing.unit_cost)} / {ing.unit?.code ?? 'unit'}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums text-foreground">
                      {formatNumber(ing.stock)} {ing.unit?.code ?? ''}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge
                        variant={ing.is_active ? 'success' : 'neutral'}
                        label={ing.is_active ? 'Aktif' : 'Nonaktif'}
                      />
                    </td>
                    <td className="px-5 py-3 text-right">
                      <div className="inline-flex items-center justify-end gap-1">
                        {[-1, 1].map((delta) => (
                          <Button
                            key={delta}
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={busy}
                            onClick={() =>
                              void run(
                                async () => (await adjustIngredientStock(ing.id, delta)).message,
                                'Gagal menyesuaikan stok.',
                              )
                            }
                            aria-label={`${delta > 0 ? 'Tambah' : 'Kurangi'} stok ${ing.name}`}
                            className="h-7 cursor-pointer px-2 text-xs"
                          >
                            {delta > 0 ? '+1' : '-1'}
                          </Button>
                        ))}
                        <button
                          type="button"
                          onClick={() => openForm(ing)}
                          aria-label={`Edit ${ing.name}`}
                          className="inline-flex size-7 cursor-pointer items-center justify-center rounded border border-border bg-card text-muted-foreground hover:bg-secondary"
                        >
                          <Pencil className="size-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setConfirmDelete(ing)}
                          aria-label={`Hapus ${ing.name}`}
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
          </div>
        )}
      </div>

      <Dialog open={form !== null} onOpenChange={(open) => !open && !busy && setForm(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{form?.target ? 'Edit Bahan Baku' : 'Tambah Bahan Baku'}</DialogTitle>
          </DialogHeader>
          {form ? (
            <form onSubmit={handleSave} className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="ing-name" className="text-xs">
                  Nama bahan
                </Label>
                <Input
                  id="ing-name"
                  required
                  maxLength={255}
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="h-9 bg-card text-sm"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="ing-unit" className="text-xs">
                  Satuan
                </Label>
                <select
                  id="ing-unit"
                  required
                  value={form.unitId}
                  onChange={(e) => setForm({ ...form, unitId: e.target.value })}
                  className="h-9 w-full rounded-md border border-input bg-card px-2.5 text-sm"
                >
                  {units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.code})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="ing-cost" className="text-xs">
                    Harga satuan (Rp)
                  </Label>
                  <Input
                    id="ing-cost"
                    required
                    type="number"
                    min={0}
                    step={1}
                    value={form.cost}
                    onChange={(e) => setForm({ ...form, cost: e.target.value })}
                    className="h-9 bg-card text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="ing-stock" className="text-xs">
                    Stok
                  </Label>
                  <Input
                    id="ing-stock"
                    required
                    type="number"
                    min={0}
                    step="0.01"
                    value={form.stock}
                    onChange={(e) => setForm({ ...form, stock: e.target.value })}
                    className="h-9 bg-card text-sm"
                  />
                </div>
              </div>
              {form.target ? (
                <label className="flex items-center gap-2 text-xs text-foreground">
                  <Checkbox
                    checked={form.isActive}
                    onCheckedChange={(checked) => setForm({ ...form, isActive: checked === true })}
                  />
                  Bahan aktif
                </label>
              ) : null}
              {formError ? (
                <p role="alert" className="text-xs text-destructive">
                  {formError}
                </p>
              ) : null}
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setForm(null)}
                  className="h-9 cursor-pointer px-4 text-xs"
                >
                  Batal
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={busy}
                  className="h-9 cursor-pointer bg-primary px-4 text-xs font-semibold text-primary-foreground"
                >
                  {busy ? 'Menyimpan...' : 'Simpan'}
                </Button>
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={confirmDelete !== null}
        onOpenChange={(open) => !open && setConfirmDelete(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Hapus bahan baku?</AlertDialogTitle>
            <AlertDialogDescription>
              Yakin ingin menghapus <strong>{confirmDelete?.name}</strong>? Bahan yang dipakai resep
              atau purchase request akan dinonaktifkan, tidak dihapus.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Batal</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                const target = confirmDelete
                if (!target) return
                void run(
                  async () => (await deleteIngredient(target.id)).message,
                  'Gagal menghapus bahan baku.',
                )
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
