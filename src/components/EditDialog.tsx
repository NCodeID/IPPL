import { useState } from 'react'
import { toast } from 'sonner'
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
import { extractApiErrorMessage } from '@/lib/kasirApi'

export interface EditField {
  key: string
  label: string
  value: string | boolean
  type?: 'text' | 'email' | 'number' | 'checkbox'
  required?: boolean
  disabled?: boolean
  hint?: string
  min?: number
  max?: number
}

export type EditValues = Record<string, string | boolean>

interface EditDialogProps {
  title: string
  fields: EditField[]
  onSave: (values: EditValues) => Promise<string>
  onClose: () => void
}

/**
 * Dialog ubah data sederhana. Pasang hanya saat dibuka, supaya isian selalu mulai dari data terbaru.
 * `onSave` mengembalikan pesan sukses; kalau gagal, pesan server ditampilkan di dialog.
 */
export function EditDialog({ title, fields, onSave, onClose }: EditDialogProps) {
  const [values, setValues] = useState<EditValues>(() =>
    Object.fromEntries(fields.map((field) => [field.key, field.value])),
  )
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (saving) return
    setSaving(true)
    setError(null)
    try {
      toast.success(await onSave(values))
      onClose()
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Gagal menyimpan perubahan.'))
      setSaving(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-3">
          {fields.map((field) =>
            field.type === 'checkbox' ? (
              <label key={field.key} className="flex items-center gap-2 text-xs text-foreground">
                <Checkbox
                  checked={values[field.key] === true}
                  onCheckedChange={(checked) =>
                    setValues((prev) => ({ ...prev, [field.key]: checked === true }))
                  }
                />
                {field.label}
              </label>
            ) : (
              <div key={field.key} className="space-y-1">
                <Label htmlFor={`edit-${field.key}`} className="text-xs">
                  {field.label}
                </Label>
                <Input
                  id={`edit-${field.key}`}
                  type={field.type ?? 'text'}
                  required={field.required}
                  disabled={field.disabled}
                  min={field.min}
                  max={field.max}
                  value={String(values[field.key])}
                  onChange={(e) => setValues((prev) => ({ ...prev, [field.key]: e.target.value }))}
                  className="h-9 bg-card text-sm"
                />
                {field.hint ? (
                  <p className="text-[11px] text-muted-foreground">{field.hint}</p>
                ) : null}
              </div>
            ),
          )}
          {error ? (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={saving}
              onClick={onClose}
              className="h-9 cursor-pointer px-4 text-xs"
            >
              Batal
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={saving}
              className="h-9 cursor-pointer bg-primary px-4 text-xs font-semibold text-primary-foreground"
            >
              {saving ? 'Menyimpan...' : 'Simpan'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
