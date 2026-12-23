import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import AlertTriangle from 'lucide-react/icons/alert-triangle'
import CheckCircle2 from 'lucide-react/icons/check-circle-2'
import Minus from 'lucide-react/icons/minus'
import Plus from 'lucide-react/icons/plus'
import Search from 'lucide-react/icons/search'
import Trash2 from 'lucide-react/icons/trash-2'
import { Skeleton } from '@/components/Skeleton'
import { StatusBadge } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { fetchTables, isRequestCanceled, type TableItem } from '@/lib/dashboardApi'
import { formatRupiah, formatShortTime } from '@/lib/format'
import {
  acquireTableHold,
  calculateBillPreview,
  createOrder,
  extractApiErrorMessage,
  fetchCategories,
  fetchProducts,
  releaseTableHold,
  renewTableHold,
  type CatalogCategory,
  type CatalogProduct,
  type CreateOrderPayload,
} from '@/lib/kasirApi'
import { MAX_CART_QUANTITY, orderFormSchema } from '@/schemas/kasir'

interface KasirNewOrderTabProps {
  requiresHold?: boolean
  monitorButtonLabel?: string
  preselectedTable: TableItem | null
  onClearPreselectedTable: () => void
  onOrderCreated: () => void
  onGoToMonitor: () => void
}

interface CartItem {
  product: CatalogProduct
  quantity: number
}

interface ActiveHold {
  tableId: number
  tableNumber: number
  holdToken: string
  expiresAt: string
}

const UNAVAILABLE_REASON_LABEL: Record<string, string> = {
  insufficient_stock: 'Stok tidak cukup',
  not_available: 'Tidak tersedia',
  recipe_missing: 'Resep belum diatur',
  recipe_invalid: 'Resep tidak valid',
  ingredient_inactive: 'Bahan nonaktif',
  product_inactive: 'Menu nonaktif',
  category_inactive: 'Kategori nonaktif',
}

const alertIcon = <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
const checkIcon = <CheckCircle2 className="size-4 shrink-0 text-status-success" aria-hidden="true" />
const searchIcon = <Search className="size-4 text-muted-foreground" aria-hidden="true" />
const plusIcon = <Plus className="size-3.5" aria-hidden="true" />
const minusIcon = <Minus className="size-3.5" aria-hidden="true" />
const trashIcon = <Trash2 className="size-3.5" aria-hidden="true" />

interface ProductCardProps {
  product: CatalogProduct
  qty: number
  onAdd: (product: CatalogProduct) => void
  onIncrement: (productId: number) => void
  onDecrement: (productId: number) => void
}

const ProductCard = memo(function ProductCard({
  product,
  qty,
  onAdd,
  onIncrement,
  onDecrement,
}: ProductCardProps) {
  const disabledReason = !product.is_orderable
    ? (UNAVAILABLE_REASON_LABEL[product.unavailable_reason ?? ''] ?? 'Tidak tersedia')
    : null

  return (
    <div
      className={
        product.is_orderable
          ? 'flex flex-col justify-between rounded-lg border border-border bg-card p-3.5 transition-colors hover:border-brand-accent/50'
          : 'flex flex-col justify-between rounded-lg border border-border bg-secondary/35 p-3.5 opacity-75'
      }
    >
      <div>
        <div className="flex items-start justify-between gap-2">
          <p className="text-sm font-semibold text-foreground">{product.name}</p>
          {product.category.name ? (
            <span className="shrink-0 rounded bg-secondary px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
              {product.category.name}
            </span>
          ) : null}
        </div>
        <p className="mt-1 text-sm font-semibold tabular-nums text-primary">
          {formatRupiah(product.price)}
        </p>
      </div>

      <div className="mt-3 flex items-center justify-between gap-2">
        {disabledReason ? (
          <StatusBadge variant="error" label={disabledReason} />
        ) : qty > 0 ? (
          <div className="flex w-full items-center justify-between rounded-md border border-primary/40 bg-secondary/60 px-2 py-1">
            <button
              type="button"
              onClick={() => onDecrement(product.id)}
              aria-label={`Kurangi ${product.name}`}
              className="inline-flex size-6 cursor-pointer items-center justify-center rounded bg-card text-foreground hover:bg-secondary"
            >
              {minusIcon}
            </button>
            <span className="text-xs font-semibold tabular-nums text-foreground">{qty}</span>
            <button
              type="button"
              onClick={() => onIncrement(product.id)}
              aria-label={`Tambah ${product.name}`}
              className="inline-flex size-6 cursor-pointer items-center justify-center rounded bg-primary text-primary-foreground hover:bg-brand-hover"
            >
              {plusIcon}
            </button>
          </div>
        ) : (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => onAdd(product)}
            className="h-8 w-full cursor-pointer gap-1 rounded-md border-border bg-card text-xs font-medium text-foreground hover:bg-secondary"
          >
            {plusIcon}
            <span>Tambah</span>
          </Button>
        )}
      </div>
    </div>
  )
})

interface CartItemRowProps {
  item: CartItem
  onRemove: (productId: number) => void
}

const CartItemRow = memo(function CartItemRow({ item, onRemove }: CartItemRowProps) {
  return (
    <li className="flex items-center justify-between gap-2 rounded-md border border-border bg-secondary/25 px-3 py-2 text-xs">
      <div className="min-w-0">
        <p className="truncate font-medium text-foreground">{item.product.name}</p>
        <p className="tabular-nums text-muted-foreground">
          {item.quantity} × {formatRupiah(item.product.price)}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <span className="font-semibold tabular-nums text-foreground">
          {formatRupiah(item.product.price * item.quantity)}
        </span>
        <button
          type="button"
          onClick={() => onRemove(item.product.id)}
          aria-label={`Hapus ${item.product.name}`}
          className="inline-flex size-6 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-status-error-bg hover:text-destructive"
        >
          {trashIcon}
        </button>
      </div>
    </li>
  )
})

export function KasirNewOrderTab({
  requiresHold = true,
  monitorButtonLabel = 'Lihat di Monitor',
  preselectedTable,
  onClearPreselectedTable,
  onOrderCreated,
  onGoToMonitor,
}: KasirNewOrderTabProps) {
  const [categories, setCategories] = useState<CatalogCategory[]>([])
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(null)
  const [searchInput, setSearchInput] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [products, setProducts] = useState<CatalogProduct[]>([])
  const [productsLoading, setProductsLoading] = useState(true)
  const [catalogError, setCatalogError] = useState<string | null>(null)

  const [orderType, setOrderType] = useState<'takeaway' | 'dine_in'>('takeaway')
  const [availableTables, setAvailableTables] = useState<TableItem[]>([])
  const [tablesLoading, setTablesLoading] = useState(false)
  const [selectedTable, setSelectedTable] = useState<{ id: number; number: number } | null>(null)
  const [activeHold, setActiveHold] = useState<ActiveHold | null>(null)
  const [holdBusy, setHoldBusy] = useState(false)
  const [holdError, setHoldError] = useState<string | null>(null)

  const activeHoldRef = useRef<ActiveHold | null>(null)
  useEffect(() => {
    activeHoldRef.current = activeHold
  }, [activeHold])

  const preselectHandledRef = useRef<number | null>(null)
  const tablesAbortRef = useRef<AbortController | null>(null)

  const [cart, setCart] = useState<CartItem[]>([])
  const [customerName, setCustomerName] = useState('')
  const [note, setNote] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [createdOrderNumber, setCreatedOrderNumber] = useState<string | null>(null)

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim())
    }, 250)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  useEffect(() => {
    const controller = new AbortController()
    fetchCategories(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setCategories(data)
      })
      .catch(() => {})
    return () => controller.abort()
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    setProductsLoading(true)
    setCatalogError(null)

    fetchProducts(
      {
        search: debouncedSearch || undefined,
        category_id: selectedCategoryId ?? undefined,
        per_page: 50,
      },
      controller.signal,
    )
      .then((res) => {
        if (!controller.signal.aborted) setProducts(res.data)
      })
      .catch((err) => {
        if (!controller.signal.aborted && !isRequestCanceled(err)) {
          setCatalogError(extractApiErrorMessage(err, 'Gagal memuat daftar menu.'))
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setProductsLoading(false)
      })

    return () => controller.abort()
  }, [debouncedSearch, selectedCategoryId])

  const loadAvailableTables = useCallback(() => {
    tablesAbortRef.current?.abort()
    const controller = new AbortController()
    tablesAbortRef.current = controller
    setTablesLoading(true)
    fetchTables({ status: 'available', per_page: 50 }, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) setAvailableTables(res.data)
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setTablesLoading(false)
      })
  }, [])

  useEffect(() => {
    if (orderType !== 'dine_in') return
    loadAvailableTables()
  }, [orderType, loadAvailableTables])

  useEffect(() => {
    return () => tablesAbortRef.current?.abort()
  }, [])

  // Auto-renew hold every 2 minutes
  useEffect(() => {
    if (!activeHold) return
    const timer = window.setInterval(() => {
      renewTableHold(activeHold.tableId, activeHold.holdToken)
        .then((res) => {
          setActiveHold((prev) =>
            prev && prev.holdToken === activeHold.holdToken
              ? { ...prev, expiresAt: res.expires_at }
              : prev,
          )
        })
        .catch(() => {
          setHoldError('Hold meja kedaluwarsa. Pilih meja kembali.')
          setActiveHold(null)
        })
    }, 120_000)

    return () => window.clearInterval(timer)
  }, [activeHold])

  // Best-effort release on unmount
  useEffect(() => {
    return () => {
      const current = activeHoldRef.current
      if (current) {
        releaseTableHold(current.tableId, current.holdToken).catch(() => {})
      }
    }
  }, [])

  const handleSelectTable = useCallback(
    async (table: TableItem) => {
      if (!requiresHold) {
        setHoldError(null)
        setSelectedTable({ id: table.id, number: table.number })
        return
      }
      if (holdBusy) return
      if (activeHoldRef.current?.tableId === table.id) return

      setHoldBusy(true)
      setHoldError(null)
      try {
        if (activeHoldRef.current) {
          await releaseTableHold(
            activeHoldRef.current.tableId,
            activeHoldRef.current.holdToken,
          ).catch(() => {})
          setActiveHold(null)
        }
        const hold = await acquireTableHold(table.id)
        setActiveHold({
          tableId: table.id,
          tableNumber: table.number,
          holdToken: hold.hold_token,
          expiresAt: hold.expires_at,
        })
      } catch (err) {
        setHoldError(extractApiErrorMessage(err, `Meja ${table.number} tidak dapat di-hold.`))
      } finally {
        setHoldBusy(false)
      }
    },
    [holdBusy, requiresHold],
  )

  useEffect(() => {
    if (!preselectedTable) {
      preselectHandledRef.current = null
      return
    }
    if (preselectHandledRef.current === preselectedTable.id) return
    preselectHandledRef.current = preselectedTable.id
    setOrderType('dine_in')
    void handleSelectTable(preselectedTable).finally(() => {
      onClearPreselectedTable()
    })
  }, [preselectedTable, handleSelectTable, onClearPreselectedTable])

  const handleSwitchOrderType = async (nextType: 'takeaway' | 'dine_in') => {
    if (nextType === orderType) return
    setSubmitError(null)
    if (nextType === 'takeaway') {
      setSelectedTable(null)
      if (activeHold) {
        const holdToRelease = activeHold
        setActiveHold(null)
        releaseTableHold(holdToRelease.tableId, holdToRelease.holdToken).catch(() => {})
      }
    }
    setOrderType(nextType)
  }

  const handleReleaseHold = async () => {
    if (!activeHold || holdBusy) return
    const holdToRelease = activeHold
    setHoldBusy(true)
    setActiveHold(null)
    try {
      await releaseTableHold(holdToRelease.tableId, holdToRelease.holdToken)
      loadAvailableTables()
    } catch {
      // Ignore if already expired
    } finally {
      setHoldBusy(false)
    }
  }

  const handleManualRenewHold = async () => {
    if (!activeHold || holdBusy) return
    setHoldBusy(true)
    setHoldError(null)
    try {
      const res = await renewTableHold(activeHold.tableId, activeHold.holdToken)
      setActiveHold((prev) => (prev ? { ...prev, expiresAt: res.expires_at } : prev))
    } catch (err) {
      setHoldError(extractApiErrorMessage(err, 'Gagal memperpanjang hold meja.'))
      setActiveHold(null)
    } finally {
      setHoldBusy(false)
    }
  }

  const cartQtyMap = useMemo(() => {
    const map = new Map<number, number>()
    for (const item of cart) {
      map.set(item.product.id, item.quantity)
    }
    return map
  }, [cart])

  const addToCart = useCallback((product: CatalogProduct) => {
    if (!product.is_orderable) return
    setCreatedOrderNumber(null)
    setCart((prev) => {
      const existing = prev.find((item) => item.product.id === product.id)
      if (existing) {
        return prev.map((item) =>
          item.product.id === product.id
            ? { ...item, quantity: Math.min(item.quantity + 1, MAX_CART_QUANTITY) }
            : item,
        )
      }
      return [...prev, { product, quantity: 1 }]
    })
  }, [])

  const updateCartQty = useCallback((productId: number, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) =>
          item.product.id === productId
            ? {
                ...item,
                quantity: Math.min(Math.max(item.quantity + delta, 0), MAX_CART_QUANTITY),
              }
            : item,
        )
        .filter((item) => item.quantity > 0),
    )
  }, [])

  const removeFromCart = useCallback((productId: number) => {
    setCart((prev) => prev.filter((item) => item.product.id !== productId))
  }, [])

  const handleIncrement = useCallback(
    (productId: number) => updateCartQty(productId, 1),
    [updateCartQty],
  )
  const handleDecrement = useCallback(
    (productId: number) => updateCartQty(productId, -1),
    [updateCartQty],
  )

  const cartSubtotal = useMemo(
    () => cart.reduce((sum, item) => sum + item.product.price * item.quantity, 0),
    [cart],
  )
  const billPreview = useMemo(() => calculateBillPreview(cartSubtotal), [cartSubtotal])

  const handleSubmitOrder = async (event: React.FormEvent) => {
    event.preventDefault()
    if (submitting) return

    const parsed = orderFormSchema.safeParse({
      customerName,
      note,
      items: cart.map((item) => ({ productId: item.product.id, quantity: item.quantity })),
    })
    if (!parsed.success) {
      setSubmitError(parsed.error.issues[0]?.message ?? 'Data pesanan tidak valid.')
      return
    }
    if (orderType === 'dine_in' && requiresHold && !activeHold) {
      setSubmitError('Pilih dan hold meja terlebih dahulu untuk pesanan dine-in.')
      return
    }
    if (orderType === 'dine_in' && !requiresHold && !selectedTable) {
      setSubmitError('Pilih meja terlebih dahulu untuk pesanan dine-in.')
      return
    }

    setSubmitting(true)
    setSubmitError(null)
    try {
      const form = parsed.data
      const itemsPayload = form.items.map((item) => ({
        product_id: item.productId,
        quantity: item.quantity,
      }))

      const payload: CreateOrderPayload =
        orderType === 'dine_in' && requiresHold && activeHold
          ? {
              order_type: 'dine_in',
              customer_name: form.customerName,
              table_id: activeHold.tableId,
              hold_token: activeHold.holdToken,
              ...(form.note ? { note: form.note } : {}),
              items: itemsPayload,
            }
          : orderType === 'dine_in' && !requiresHold && selectedTable
            ? {
                order_type: 'dine_in',
                customer_name: form.customerName,
                table_id: selectedTable.id,
                ...(form.note ? { note: form.note } : {}),
                items: itemsPayload,
              }
            : {
                order_type: 'takeaway',
                customer_name: form.customerName,
                ...(form.note ? { note: form.note } : {}),
                items: itemsPayload,
              }

      const created = await createOrder(payload)
      // Backend deletes the hold atomically on dine-in order creation.
      activeHoldRef.current = null
      setActiveHold(null)
      setSelectedTable(null)
      setCart([])
      setCustomerName('')
      setNote('')
      setCreatedOrderNumber(created.order_number)
      onOrderCreated()
      if (orderType === 'dine_in') {
        loadAvailableTables()
      }
    } catch (err) {
      setSubmitError(extractApiErrorMessage(err, 'Gagal mengirim pesanan ke dapur.'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      role="tabpanel"
      id="tabpanel-new-order"
      aria-labelledby="tab-new-order"
      className="space-y-4"
    >
      {createdOrderNumber ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-status-success/30 bg-status-success-bg px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            {checkIcon}
            <p className="text-sm font-medium text-foreground">
              Pesanan <strong className="tabular-nums">{createdOrderNumber}</strong> berhasil
              dikirim ke dapur.
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={onGoToMonitor}
            className="h-8 cursor-pointer rounded-md bg-primary px-3 text-xs font-semibold text-primary-foreground hover:bg-brand-hover"
          >
            {monitorButtonLabel}
          </Button>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Menu Catalog */}
        <section className="flex flex-col overflow-hidden rounded-lg border border-border bg-card lg:col-span-7">
          <div className="space-y-3 border-b border-border p-4">
            <div className="relative">
              <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2">
                {searchIcon}
              </span>
              <Input
                type="search"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Cari menu makanan atau minuman..."
                aria-label="Cari menu"
                className="h-9 bg-card pl-9 text-sm"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedCategoryId(null)}
                aria-pressed={selectedCategoryId === null}
                className={
                  selectedCategoryId === null
                    ? 'cursor-pointer rounded-md bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground'
                    : 'cursor-pointer rounded-md border border-border bg-card px-3 py-1 text-xs font-medium text-muted-foreground hover:bg-secondary hover:text-foreground'
                }
              >
                Semua Menu
              </button>
              {categories.map((cat) => {
                const active = selectedCategoryId === cat.id
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedCategoryId(cat.id)}
                    aria-pressed={active}
                    className={
                      active
                        ? 'cursor-pointer rounded-md bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground'
                        : 'cursor-pointer rounded-md border border-border bg-card px-3 py-1 text-xs font-medium text-muted-foreground hover:bg-secondary hover:text-foreground'
                    }
                  >
                    {cat.name}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="flex-1 p-4">
            {catalogError ? (
              <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-status-error-bg px-4 py-3 text-xs text-destructive">
                {alertIcon}
                <span>{catalogError}</span>
              </div>
            ) : productsLoading ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <Skeleton className="h-24 w-full" />
                <Skeleton className="h-24 w-full" />
                <Skeleton className="h-24 w-full" />
                <Skeleton className="h-24 w-full" />
              </div>
            ) : products.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">
                Tidak ada menu yang sesuai dengan filter saat ini.
              </p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {products.map((product) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    qty={cartQtyMap.get(product.id) ?? 0}
                    onAdd={addToCart}
                    onIncrement={handleIncrement}
                    onDecrement={handleDecrement}
                  />
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Right: Order Form & Cart */}
        <section className="flex flex-col overflow-hidden rounded-lg border border-border bg-card lg:col-span-5">
          <div className="bg-primary px-5 py-3.5 text-primary-foreground">
            <p className="text-xs font-medium text-[#D5E6DC]">Pesanan baru</p>
            <p className="mt-0.5 text-2xl font-semibold tabular-nums tracking-[-0.02em] text-white">
              {formatRupiah(billPreview.total)}
            </p>
          </div>

          <form onSubmit={handleSubmitOrder} className="flex flex-1 flex-col justify-between gap-4 p-5">
            <div className="space-y-4">
              {/* Order type */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => void handleSwitchOrderType('takeaway')}
                  aria-pressed={orderType === 'takeaway'}
                  className={
                    orderType === 'takeaway'
                      ? 'cursor-pointer rounded-md border border-primary bg-secondary py-2 text-xs font-semibold text-primary'
                      : 'cursor-pointer rounded-md border border-border bg-card py-2 text-xs font-medium text-muted-foreground hover:bg-secondary/50'
                  }
                >
                  Takeaway
                </button>
                <button
                  type="button"
                  onClick={() => void handleSwitchOrderType('dine_in')}
                  aria-pressed={orderType === 'dine_in'}
                  className={
                    orderType === 'dine_in'
                      ? 'cursor-pointer rounded-md border border-primary bg-secondary py-2 text-xs font-semibold text-primary'
                      : 'cursor-pointer rounded-md border border-border bg-card py-2 text-xs font-medium text-muted-foreground hover:bg-secondary/50'
                  }
                >
                  Dine-in
                </button>
              </div>

              {/* Dine-in table selection + hold */}
              {orderType === 'dine_in' ? (
                <div className="space-y-2 rounded-lg border border-border bg-secondary/25 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-foreground">
                      {requiresHold
                        ? activeHold
                          ? `Meja ${activeHold.tableNumber} di-hold`
                          : 'Pilih meja tersedia'
                        : selectedTable
                          ? `Meja ${selectedTable.number} dipilih`
                          : 'Pilih meja tersedia'}
                    </span>
                    {requiresHold && activeHold ? (
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] tabular-nums text-muted-foreground">
                          s.d. {formatShortTime(activeHold.expiresAt)}
                        </span>
                        <button
                          type="button"
                          disabled={holdBusy}
                          onClick={handleManualRenewHold}
                          className="cursor-pointer rounded border border-border bg-card px-2 py-0.5 text-[11px] font-medium text-primary hover:bg-secondary"
                        >
                          Perpanjang
                        </button>
                        <button
                          type="button"
                          disabled={holdBusy}
                          onClick={handleReleaseHold}
                          className="cursor-pointer rounded border border-border bg-card px-2 py-0.5 text-[11px] font-medium text-destructive hover:bg-status-error-bg"
                        >
                          Lepas
                        </button>
                      </div>
                    ) : !requiresHold && selectedTable ? (
                      <button
                        type="button"
                        onClick={() => setSelectedTable(null)}
                        className="cursor-pointer rounded border border-border bg-card px-2 py-0.5 text-[11px] font-medium text-muted-foreground hover:bg-secondary hover:text-foreground"
                      >
                        Ganti meja
                      </button>
                    ) : null}
                  </div>

                  {holdError ? (
                    <p className="text-xs text-destructive">{holdError}</p>
                  ) : null}

                  {tablesLoading ? (
                    <Skeleton className="h-9 w-full" />
                  ) : availableTables.length === 0 && !activeHold ? (
                    <p className="text-xs text-muted-foreground">Tidak ada meja tersedia.</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {availableTables.map((table) => {
                        const isHeld = activeHold?.tableId === table.id
                        return (
                          <button
                            key={table.id}
                            type="button"
                            disabled={holdBusy}
                            onClick={() => void handleSelectTable(table)}
                            className={
                              isHeld
                                ? 'cursor-pointer rounded-md border border-primary bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground'
                                : 'cursor-pointer rounded-md border border-border bg-card px-2.5 py-1 text-xs font-medium text-foreground hover:bg-secondary'
                            }
                          >
                            Meja {table.number} ({table.capacity}p)
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>
              ) : null}

              {/* Customer & note */}
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="kasir-customer-name" className="text-xs font-medium">
                    Nama pelanggan
                  </Label>
                  <Input
                    id="kasir-customer-name"
                    value={customerName}
                    onChange={(event) => {
                      setCustomerName(event.target.value)
                      setSubmitError(null)
                    }}
                    placeholder="cth. Budi"
                    className="h-9 bg-card text-sm"
                    maxLength={80}
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="kasir-order-note" className="text-xs font-medium">
                    Catatan (opsional)
                  </Label>
                  <Input
                    id="kasir-order-note"
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    placeholder="cth. Tidak pedas"
                    className="h-9 bg-card text-sm"
                    maxLength={500}
                  />
                </div>
              </div>

              {/* Cart items */}
              <div className="space-y-2 border-t border-border pt-3">
                <p className="text-xs font-medium text-muted-foreground">
                  Keranjang ({cart.reduce((sum, item) => sum + item.quantity, 0)} item)
                </p>
                {cart.length === 0 ? (
                  <p className="rounded-md border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                    Belum ada menu dipilih.
                  </p>
                ) : (
                  <ul className="max-h-44 space-y-2 overflow-y-auto pr-1">
                    {cart.map((item) => (
                      <CartItemRow key={item.product.id} item={item} onRemove={removeFromCart} />
                    ))}
                  </ul>
                )}
              </div>

              <dl className="space-y-1 border-t border-border pt-3 text-xs">
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Subtotal</dt>
                  <dd className="tabular-nums text-foreground">
                    {formatRupiah(billPreview.subtotal)}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Biaya Layanan (5%)</dt>
                  <dd className="tabular-nums text-foreground">
                    {formatRupiah(billPreview.service_charge)}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Pajak PB1 (10%)</dt>
                  <dd className="tabular-nums text-foreground">{formatRupiah(billPreview.tax)}</dd>
                </div>
                <div className="flex justify-between border-t border-border pt-1.5 text-sm font-semibold">
                  <dt className="text-foreground">Estimasi Total</dt>
                  <dd className="tabular-nums text-primary">{formatRupiah(billPreview.total)}</dd>
                </div>
              </dl>

              {submitError ? (
                <div
                  role="alert"
                  className="rounded-md border border-destructive/30 bg-status-error-bg px-3 py-2 text-xs text-destructive"
                >
                  {submitError}
                </div>
              ) : null}
            </div>

            <Button
              type="submit"
              disabled={submitting || cart.length === 0 || (orderType === 'dine_in' && !activeHold)}
              className="h-11 w-full cursor-pointer rounded-md bg-primary text-sm font-semibold text-primary-foreground hover:bg-brand-hover"
            >
              {submitting ? 'Mengirim ke dapur...' : 'Buat & Kirim ke Dapur'}
            </Button>
          </form>
        </section>
      </div>
    </div>
  )
}
