import { useCallback, useEffect, useState } from 'react'
import AlertTriangle from 'lucide-react/icons/alert-triangle'
import RefreshCw from 'lucide-react/icons/refresh-cw'
import Search from 'lucide-react/icons/search'
import { PageHeader } from '@/components/PageHeader'
import { Skeleton } from '@/components/Skeleton'
import { StatusBadge } from '@/components/StatusBadge'
import { WorkspaceTabs } from '@/components/WorkspaceTabs'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useUrlTab, type WorkspaceTabItem } from '@/hooks/useUrlTab'
import { isRequestCanceled } from '@/lib/dashboardApi'
import { formatRupiah } from '@/lib/format'
import {
  extractApiErrorMessage,
  fetchCategories,
  fetchProducts,
  type CatalogCategory,
  type ProductsResponse,
} from '@/lib/kasirApi'

const CATALOG_TABS: readonly WorkspaceTabItem[] = [
  { id: 'products', label: 'Produk' },
  { id: 'categories', label: 'Kategori' },
]

const UNAVAILABLE_REASON_LABEL: Record<string, string> = {
  insufficient_stock: 'Stok bahan kurang',
  not_available: 'Tidak tersedia',
  recipe_missing: 'Resep belum diatur',
  recipe_invalid: 'Resep tidak valid',
  ingredient_inactive: 'Bahan nonaktif',
  product_inactive: 'Menu nonaktif',
  category_inactive: 'Kategori nonaktif',
}

const alertIcon = <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
const searchIcon = <Search className="size-4 text-muted-foreground" aria-hidden="true" />

export default function CatalogPage() {
  const [activeTab, setActiveTab] = useUrlTab(CATALOG_TABS)
  const [refreshTick, setRefreshTick] = useState(0)

  const [categories, setCategories] = useState<CatalogCategory[]>([])
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(null)
  const [searchInput, setSearchInput] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [page, setPage] = useState(1)

  const [loading, setLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [productsRes, setProductsRes] = useState<ProductsResponse | null>(null)

  const triggerRefresh = useCallback(() => {
    setRefreshTick((prev) => prev + 1)
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim())
      setPage(1)
    }, 250)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setErrorMessage(null)

    Promise.all([
      fetchCategories(controller.signal),
      fetchProducts(
        {
          search: debouncedSearch || undefined,
          category_id: selectedCategoryId ?? undefined,
          page,
          per_page: 20,
        },
        controller.signal,
      ),
    ])
      .then(([cats, prods]) => {
        if (controller.signal.aborted) return
        setCategories(cats)
        setProductsRes(prods)
      })
      .catch((err) => {
        if (!controller.signal.aborted && !isRequestCanceled(err)) {
          setErrorMessage(extractApiErrorMessage(err, 'Gagal memuat katalog menu & kategori.'))
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })

    return () => controller.abort()
  }, [debouncedSearch, selectedCategoryId, page, refreshTick])

  const handleOpenCategoryProducts = (categoryId: number) => {
    setSelectedCategoryId(categoryId)
    setPage(1)
    setActiveTab('products')
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Menu & Kategori"
        subtitle="Pantau daftar produk makanan, minuman, harga jual, ketersediaan stok, dan kategori aktif."
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={loading}
            onClick={triggerRefresh}
            className="h-8 cursor-pointer gap-1.5 rounded-lg border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-secondary"
          >
            <span className={loading ? 'inline-flex animate-spin' : 'inline-flex'}>
              <RefreshCw className="size-3.5" aria-hidden="true" />
            </span>
            <span>Muat ulang</span>
          </Button>
        }
      />

      <WorkspaceTabs
        tabs={CATALOG_TABS}
        activeTab={activeTab}
        onChange={setActiveTab}
        ariaLabel="Tab menu dan kategori"
      />

      {errorMessage ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-status-error-bg px-4 py-3 text-sm text-destructive"
        >
          <div className="flex items-center gap-2">
            {alertIcon}
            <span>{errorMessage}</span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={triggerRefresh}
            className="h-7 cursor-pointer rounded-md border-destructive/30 bg-card px-2.5 text-xs font-medium text-destructive"
          >
            Coba lagi
          </Button>
        </div>
      ) : null}

      {activeTab === 'products' ? (
        <section
          role="tabpanel"
          id="tabpanel-products"
          aria-labelledby="tab-products"
          className="overflow-hidden rounded-lg border border-border bg-card"
        >
          <div className="space-y-3 border-b border-border px-5 py-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative w-full sm:max-w-sm">
                <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2">
                  {searchIcon}
                </span>
                <Input
                  type="search"
                  value={searchInput}
                  onChange={(event) => setSearchInput(event.target.value)}
                  placeholder="Cari nama atau deskripsi produk..."
                  aria-label="Cari produk"
                  className="h-9 bg-card pl-9 text-xs"
                />
              </div>
              <span className="text-xs tabular-nums text-muted-foreground">
                {productsRes?.meta.total ?? 0} produk aktif
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setSelectedCategoryId(null)
                  setPage(1)
                }}
                aria-pressed={selectedCategoryId === null}
                className={
                  selectedCategoryId === null
                    ? 'cursor-pointer rounded-md bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground'
                    : 'cursor-pointer rounded-md border border-border bg-card px-3 py-1 text-xs font-medium text-muted-foreground hover:bg-secondary hover:text-foreground'
                }
              >
                Semua kategori
              </button>
              {categories.map((cat) => {
                const active = selectedCategoryId === cat.id
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setSelectedCategoryId(cat.id)
                      setPage(1)
                    }}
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

          {loading && !productsRes ? (
            <div className="space-y-3 p-5">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : !productsRes || productsRes.data.length === 0 ? (
            <p className="p-8 text-center text-sm text-muted-foreground">
              Tidak ada produk yang cocok dengan filter saat ini.
            </p>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border bg-secondary/45 text-xs font-medium text-muted-foreground">
                    <tr>
                      <th className="px-5 py-2.5">Produk</th>
                      <th className="px-4 py-2.5">Kategori</th>
                      <th className="px-4 py-2.5 text-right">Harga</th>
                      <th className="px-5 py-2.5 text-right">Status Order</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {productsRes.data.map((product) => {
                      const reasonLabel = !product.is_orderable
                        ? (UNAVAILABLE_REASON_LABEL[product.unavailable_reason ?? ''] ??
                          'Tidak tersedia')
                        : 'Siap dipesan'
                      return (
                        <tr key={product.id} className="hover:bg-secondary/35">
                          <td className="px-5 py-3">
                            <p className="font-medium text-foreground">{product.name}</p>
                            {product.description ? (
                              <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">
                                {product.description}
                              </p>
                            ) : null}
                          </td>
                          <td className="px-4 py-3 text-xs text-muted-foreground">
                            {product.category.name ?? '—'}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold tabular-nums text-foreground">
                            {formatRupiah(product.price)}
                          </td>
                          <td className="px-5 py-3 text-right">
                            <StatusBadge
                              variant={product.is_orderable ? 'success' : 'error'}
                              label={reasonLabel}
                            />
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>

              {productsRes.meta.last_page > 1 ? (
                <div className="flex items-center justify-between border-t border-border px-5 py-3 text-xs text-muted-foreground">
                  <span className="tabular-nums">
                    Halaman {productsRes.meta.current_page} dari {productsRes.meta.last_page}
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={page <= 1 || loading}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="h-7 cursor-pointer rounded border-border bg-card px-2.5 text-xs"
                    >
                      Sebelumnya
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={page >= productsRes.meta.last_page || loading}
                      onClick={() => setPage((p) => p + 1)}
                      className="h-7 cursor-pointer rounded border-border bg-card px-2.5 text-xs"
                    >
                      Berikutnya
                    </Button>
                  </div>
                </div>
              ) : null}
            </>
          )}
        </section>
      ) : null}

      {activeTab === 'categories' ? (
        <section
          role="tabpanel"
          id="tabpanel-categories"
          aria-labelledby="tab-categories"
          className="overflow-hidden rounded-lg border border-border bg-card"
        >
          <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
            <h2 className="text-sm font-semibold text-foreground">
              Daftar kategori aktif ({categories.length})
            </h2>
          </div>

          {loading && categories.length === 0 ? (
            <div className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-3">
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-20 w-full" />
            </div>
          ) : categories.length === 0 ? (
            <p className="p-8 text-center text-sm text-muted-foreground">
              Belum ada kategori aktif terdaftar.
            </p>
          ) : (
            <div className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-3">
              {categories.map((cat) => (
                <div
                  key={cat.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-border bg-background/60 p-4"
                >
                  <div>
                    <p className="text-sm font-semibold text-foreground">{cat.name}</p>
                    <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">
                      ID #{cat.id}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleOpenCategoryProducts(cat.id)}
                    className="h-7 cursor-pointer rounded border-border bg-card px-2.5 text-xs font-medium text-primary hover:bg-secondary"
                  >
                    Lihat produk
                  </Button>
                </div>
              ))}
            </div>
          )}
        </section>
      ) : null}
    </div>
  )
}
