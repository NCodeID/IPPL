import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { formatRupiah } from '@/lib/format'
import {
  fetchMenuRecommendation,
  type CatalogProduct,
  type MenuRecommendation,
} from '@/lib/kasirApi'

interface MenuSuggestionProps {
  productIds: number[]
  onAdd: (product: CatalogProduct) => void
}

/** Satu saran "sering dibeli bersama". Menu yang diabaikan diingat selama komponen terpasang. */
export function MenuSuggestion({ productIds, onAdd }: MenuSuggestionProps) {
  const key = [...productIds].sort((a, b) => a - b).join(',')
  const [result, setResult] = useState<{ key: string; data: MenuRecommendation | null } | null>(
    null,
  )
  const [dismissed, setDismissed] = useState<number[]>([])

  useEffect(() => {
    const controller = new AbortController()
    fetchMenuRecommendation(key.split(',').map(Number), controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setResult({ key, data })
      })
      // Saran hanya tambahan: kalau gagal, pembuatan pesanan tetap jalan tanpa pesan error.
      .catch(() => {})
    return () => controller.abort()
  }, [key])

  const suggestion = result?.key === key ? result.data : null
  if (
    !suggestion ||
    dismissed.includes(suggestion.product.id) ||
    productIds.includes(suggestion.product.id)
  ) {
    return null
  }

  const { product, basis, confidence } = suggestion

  return (
    <div
      role="status"
      className="space-y-2 rounded-md border border-brand-accent/50 bg-secondary/40 px-3 py-2.5 text-xs"
    >
      <div>
        <p className="font-semibold text-foreground">
          Sering dibeli bersama: {product.name} ({Math.round(confidence * 100)}%)
        </p>
        <p className="text-muted-foreground">
          Sering dipesan dengan {basis.name} · {formatRupiah(product.price)}
        </p>
      </div>
      <div className="flex gap-2">
        <Button
          type="button"
          size="sm"
          onClick={() => onAdd(product)}
          aria-label={`Tambah saran ${product.name}`}
          className="h-7 cursor-pointer rounded-md text-xs"
        >
          Tambah
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => setDismissed((previous) => [...previous, product.id])}
          aria-label="Abaikan saran"
          className="h-7 cursor-pointer rounded-md text-xs text-muted-foreground"
        >
          Abaikan
        </Button>
      </div>
    </div>
  )
}
