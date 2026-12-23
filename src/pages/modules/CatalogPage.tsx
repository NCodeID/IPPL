import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import AlertTriangle from 'lucide-react/icons/alert-triangle'
import CheckCircle2 from 'lucide-react/icons/check-circle-2'
import Pencil from 'lucide-react/icons/pencil'
import Plus from 'lucide-react/icons/plus'
import RefreshCw from 'lucide-react/icons/refresh-cw'
import Search from 'lucide-react/icons/search'
import Trash2 from 'lucide-react/icons/trash-2'
import { PageHeader } from '@/components/PageHeader'
import { Skeleton } from '@/components/Skeleton'
import { StatusBadge } from '@/components/StatusBadge'
import { WorkspaceTabs } from '@/components/WorkspaceTabs'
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useUrlTab, type WorkspaceTabItem } from '@/hooks/useUrlTab'
import {
  adjustIngredientStock,
  createCategory,
  createIngredient,
  createProduct,
  deleteCategory,
  deleteIngredient,
  deleteProduct,
  fetchIngredients,
  fetchProductDetail,
  fetchUnits,
  syncProductRecipes,
  updateCategory,
  updateIngredient,
  updateProduct,
  type IngredientItem,
  type ProductDetail,
  type UnitItem,
} from '@/lib/adminApi'
import { isRequestCanceled } from '@/lib/dashboardApi'
import { formatNumber, formatRupiah } from '@/lib/format'
import {
  extractApiErrorMessage,
  fetchCategories,
  fetchProducts,
  type CatalogCategory,
  type CatalogProduct,
  type ProductsResponse,
} from '@/lib/kasirApi'

const CATALOG_TABS: readonly WorkspaceTabItem[] = [
  { id: 'products', label: 'Produk' },
  { id: 'categories', label: 'Kategori' },
  { id: 'ingredients', label: 'Bahan Baku' },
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
const checkIcon = <CheckCircle2 className="size-4 shrink-0 text-status-success" aria-hidden="true" />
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
  const [notice, setNotice] = useState<string | null>(null)
  const [productsRes, setProductsRes] = useState<ProductsResponse | null>(null)

  // Units & Ingredients
  const [units, setUnits] = useState<UnitItem[]>([])
  const [ingredients, setIngredients] = useState<IngredientItem[]>([])
  const [ingLoading, setIngLoading] = useState(false)
  const [ingSearch, setIngSearch] = useState('')

  // Product modal
  const [productModalOpen, setProductModalOpen] = useState(false)
  const [editingProduct, setEditingProduct] = useState<CatalogProduct | null>(null)
  const [prodName, setProdName] = useState('')
  const [prodCategoryId, setProdCategoryId] = useState<number | ''>('')
  const [prodPrice, setProdPrice] = useState('')
  const [prodDesc, setProdDesc] = useState('')
  const [prodSaving, setProdSaving] = useState(false)

  // Recipe modal
  const [recipeProduct, setRecipeProduct] = useState<ProductDetail | null>(null)
  const [recipeRows, setRecipeRows] = useState<{ ingredient_id: number; quantity_required: string }[]>([])
  const [recipeLoading, setRecipeLoading] = useState(false)
  const [recipeSaving, setRecipeSaving] = useState(false)

  // Category CRUD
  const [newCategoryName, setNewCategoryName] = useState('')
  const [editingCatId, setEditingCatId] = useState<number | null>(null)
  const [editingCatName, setEditingCatName] = useState('')
  const [catBusy, setCatBusy] = useState(false)

  // Ingredient form
  const [ingFormOpen, setIngFormOpen] = useState(false)
  const [editingIng, setEditingIng] = useState<IngredientItem | null>(null)
  const [ingName, setIngName] = useState('')
  const [ingUnitId, setIngUnitId] = useState<number | ''>('')
  const [ingCost, setIngCost] = useState('')
  const [ingStock, setIngStock] = useState('')
  const [ingBusy, setIngBusy] = useState(false)

  const [confirmDelete, setConfirmDelete] = useState<
    | { kind: 'product'; item: CatalogProduct }
    | { kind: 'category'; item: CatalogCategory }
    | { kind: 'ingredient'; item: IngredientItem }
    | null
  >(null)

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

  useEffect(() => {
    const controller = new AbortController()
    setIngLoading(true)
    Promise.all([
      fetchUnits(controller.signal),
      fetchIngredients({ search: ingSearch.trim() || undefined, per_page: 100 }, controller.signal),
    ])
      .then(([u, ingRes]) => {
        if (controller.signal.aborted) return
        setUnits(u)
        setIngredients(ingRes.data)
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setIngLoading(false)
      })
    return () => controller.abort()
  }, [ingSearch, refreshTick])

  const openCreateProduct = () => {
    setEditingProduct(null)
    setProdName('')
    setProdCategoryId(categories[0]?.id ?? '')
    setProdPrice('')
    setProdDesc('')
    setProductModalOpen(true)
  }

  const openEditProduct = (product: CatalogProduct) => {
    setEditingProduct(product)
    setProdName(product.name)
    setProdCategoryId(product.category.id ?? categories[0]?.id ?? '')
    setProdPrice(String(product.price))
    setProdDesc(product.description ?? '')
    setProductModalOpen(true)
  }

  const handleSaveProduct = async (event: React.FormEvent) => {
    event.preventDefault()
    if (prodSaving || !prodCategoryId) return
    setProdSaving(true)
    setErrorMessage(null)
    setNotice(null)
    try {
      const priceNum = Number.parseInt(prodPrice.replace(/\D/g, ''), 10)
      if (Number.isNaN(priceNum) || priceNum < 0) {
        setErrorMessage('Harga produk tidak valid.')
        setProdSaving(false)
        return
      }
      if (editingProduct) {
        await updateProduct(editingProduct.id, {
          category_id: Number(prodCategoryId),
          name: prodName.trim(),
          description: prodDesc.trim() || null,
          price: priceNum,
        })
        setNotice(`Produk "${prodName.trim()}" berhasil diperbarui.`)
      } else {
        await createProduct({
          category_id: Number(prodCategoryId),
          name: prodName.trim(),
          description: prodDesc.trim() || null,
          price: priceNum,
        })
        setNotice(`Produk "${prodName.trim()}" berhasil ditambahkan.`)
      }
      setProductModalOpen(false)
      triggerRefresh()
    } catch (err) {
      setErrorMessage(extractApiErrorMessage(err, 'Gagal menyimpan produk.'))
    } finally {
      setProdSaving(false)
    }
  }

  const handleDeleteProduct = async (product: CatalogProduct) => {
    setErrorMessage(null)
    setNotice(null)
    try {
      const res = await deleteProduct(product.id)
      setNotice(res.message)
      toast.success(res.message)
      triggerRefresh()
    } catch (err) {
      setErrorMessage(extractApiErrorMessage(err, 'Gagal menghapus produk.'))
    }
  }

  const openRecipeModal = async (product: CatalogProduct) => {
    setRecipeLoading(true)
    setErrorMessage(null)
    try {
      const detail = await fetchProductDetail(product.id)
      setRecipeProduct(detail)
      setRecipeRows(
        detail.recipes.map((r) => ({
          ingredient_id: r.ingredient_id,
          quantity_required: String(r.quantity_required),
        })),
      )
    } catch (err) {
      setErrorMessage(extractApiErrorMessage(err, 'Gagal memuat resep produk.'))
    } finally {
      setRecipeLoading(false)
    }
  }

  const handleSaveRecipes = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!recipeProduct || recipeSaving) return
    setRecipeSaving(true)
    setErrorMessage(null)
    setNotice(null)
    try {
      const payload = recipeRows
        .filter((r) => r.ingredient_id > 0 && Number.parseFloat(r.quantity_required) > 0)
        .map((r) => ({
          ingredient_id: r.ingredient_id,
          quantity_required: Number.parseFloat(r.quantity_required),
        }))
      const res = await syncProductRecipes(recipeProduct.id, payload)
      setNotice(res.message)
      toast.success(res.message)
      setRecipeProduct(null)
      triggerRefresh()
    } catch (err) {
      setErrorMessage(extractApiErrorMessage(err, 'Gagal menyimpan resep produk.'))
    } finally {
      setRecipeSaving(false)
    }
  }

  const handleCreateCategory = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!newCategoryName.trim() || catBusy) return
    setCatBusy(true)
    setErrorMessage(null)
    setNotice(null)
    try {
      const created = await createCategory({ name: newCategoryName.trim() })
      setNewCategoryName('')
      setNotice(`Kategori "${created.name}" berhasil ditambahkan.`)
      triggerRefresh()
    } catch (err) {
      setErrorMessage(extractApiErrorMessage(err, 'Gagal menambahkan kategori.'))
    } finally {
      setCatBusy(false)
    }
  }

  const handleRenameCategory = async (catId: number) => {
    if (!editingCatName.trim() || catBusy) return
    setCatBusy(true)
    setErrorMessage(null)
    setNotice(null)
    try {
      const updated = await updateCategory(catId, { name: editingCatName.trim() })
      setEditingCatId(null)
      setNotice(`Kategori diubah menjadi "${updated.name}".`)
      triggerRefresh()
    } catch (err) {
      setErrorMessage(extractApiErrorMessage(err, 'Gagal memperbarui kategori.'))
    } finally {
      setCatBusy(false)
    }
  }

  const handleDeleteCategory = async (cat: CatalogCategory) => {
    if (catBusy) return
    setCatBusy(true)
    setErrorMessage(null)
    setNotice(null)
    try {
      const res = await deleteCategory(cat.id)
      setNotice(res.message)
      triggerRefresh()
    } catch (err) {
      setErrorMessage(extractApiErrorMessage(err, 'Gagal menghapus kategori.'))
    } finally {
      setCatBusy(false)
    }
  }

  const openCreateIngredient = () => {
    setEditingIng(null)
    setIngName('')
    setIngUnitId(units[0]?.id ?? '')
    setIngCost('')
    setIngStock('0')
    setIngFormOpen(true)
  }

  const openEditIngredient = (ing: IngredientItem) => {
    setEditingIng(ing)
    setIngName(ing.name)
    setIngUnitId(ing.unit_id)
    setIngCost(String(ing.unit_cost))
    setIngStock(String(ing.stock))
    setIngFormOpen(true)
  }

  const handleSaveIngredient = async (event: React.FormEvent) => {
    event.preventDefault()
    if (ingBusy || !ingUnitId) return
    setIngBusy(true)
    setErrorMessage(null)
    setNotice(null)
    try {
      const costNum = Number.parseInt(ingCost.replace(/\D/g, ''), 10) || 0
      const stockNum = Number.parseFloat(ingStock) || 0
      if (editingIng) {
        await updateIngredient(editingIng.id, {
          unit_id: Number(ingUnitId),
          name: ingName.trim(),
          unit_cost: costNum,
          stock: stockNum,
        })
        setNotice(`Bahan "${ingName.trim()}" berhasil diperbarui.`)
      } else {
        await createIngredient({
          unit_id: Number(ingUnitId),
          name: ingName.trim(),
          unit_cost: costNum,
          stock: stockNum,
        })
        setNotice(`Bahan "${ingName.trim()}" berhasil ditambahkan.`)
      }
      setIngFormOpen(false)
      triggerRefresh()
    } catch (err) {
      setErrorMessage(extractApiErrorMessage(err, 'Gagal menyimpan bahan baku.'))
    } finally {
      setIngBusy(false)
    }
  }

  const handleAdjustStock = async (ing: IngredientItem, delta: number) => {
    if (ingBusy) return
    setIngBusy(true)
    setErrorMessage(null)
    try {
      const res = await adjustIngredientStock(ing.id, delta)
      setIngredients((prev) => prev.map((item) => (item.id === ing.id ? res.data : item)))
    } catch (err) {
      setErrorMessage(extractApiErrorMessage(err, 'Gagal menyesuaikan stok.'))
    } finally {
      setIngBusy(false)
    }
  }

  const handleDeleteIngredient = async (ing: IngredientItem) => {
    if (ingBusy) return
    setIngBusy(true)
    setErrorMessage(null)
    setNotice(null)
    try {
      const res = await deleteIngredient(ing.id)
      setNotice(res.message)
      triggerRefresh()
    } catch (err) {
      setErrorMessage(extractApiErrorMessage(err, 'Gagal menghapus bahan baku.'))
    } finally {
      setIngBusy(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Menu & Kategori"
        subtitle="Kelola daftar produk makanan, minuman, resep bahan baku, dan kategori aktif."
        actions={
          <>
            {activeTab === 'products' ? (
              <Button
                type="button"
                size="sm"
                onClick={openCreateProduct}
                className="h-8 cursor-pointer gap-1.5 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground hover:bg-brand-hover"
              >
                <Plus className="size-3.5" aria-hidden="true" />
                <span>Tambah Produk</span>
              </Button>
            ) : activeTab === 'ingredients' ? (
              <Button
                type="button"
                size="sm"
                onClick={openCreateIngredient}
                className="h-8 cursor-pointer gap-1.5 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground hover:bg-brand-hover"
              >
                <Plus className="size-3.5" aria-hidden="true" />
                <span>Tambah Bahan</span>
              </Button>
            ) : null}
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
          </>
        }
      />

      <WorkspaceTabs
        tabs={CATALOG_TABS}
        activeTab={activeTab}
        onChange={setActiveTab}
        ariaLabel="Tab menu dan kategori"
      />

      {notice ? (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-status-success/30 bg-status-success-bg px-4 py-2.5 text-xs font-medium text-status-success">
          <div className="flex items-center gap-2">
            {checkIcon}
            <span>{notice}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="cursor-pointer text-xs underline"
          >
            Tutup
          </button>
        </div>
      ) : null}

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
          className="space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-4">
            <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
              <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2">
                {searchIcon}
              </span>
              <Input
                type="search"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Cari nama atau deskripsi produk..."
                aria-label="Cari produk"
                className="h-9 bg-card pl-9 text-sm"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setSelectedCategoryId(null)
                  setPage(1)
                }}
                className={
                  selectedCategoryId === null
                    ? 'cursor-pointer rounded-md bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground'
                    : 'cursor-pointer rounded-md border border-border bg-card px-2.5 py-1 text-xs font-medium text-muted-foreground hover:bg-secondary'
                }
              >
                Semua ({categories.length})
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setSelectedCategoryId(cat.id)
                    setPage(1)
                  }}
                  className={
                    selectedCategoryId === cat.id
                      ? 'cursor-pointer rounded-md bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground'
                      : 'cursor-pointer rounded-md border border-border bg-card px-2.5 py-1 text-xs font-medium text-muted-foreground hover:bg-secondary'
                  }
                >
                  {cat.name}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-hidden rounded-lg border border-border bg-card">
            {loading && !productsRes ? (
              <div className="space-y-3 p-5">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : !productsRes || productsRes.data.length === 0 ? (
              <p className="px-5 py-12 text-center text-sm text-muted-foreground">
                Tidak ada produk sesuai filter saat ini.
              </p>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-border bg-secondary/45 text-xs font-medium text-muted-foreground">
                      <tr>
                        <th className="px-5 py-2.5">Menu</th>
                        <th className="px-4 py-2.5">Kategori</th>
                        <th className="px-4 py-2.5 text-right">Harga</th>
                        <th className="px-4 py-2.5">Status order</th>
                        <th className="px-5 py-2.5 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {productsRes.data.map((product) => (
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
                          <td className="px-4 py-3">
                            {product.is_orderable ? (
                              <StatusBadge variant="success" label="Siap dipesan" />
                            ) : (
                              <StatusBadge
                                variant="warning"
                                label={
                                  UNAVAILABLE_REASON_LABEL[product.unavailable_reason ?? ''] ??
                                  'Tidak tersedia'
                                }
                              />
                            )}
                          </td>
                          <td className="px-5 py-3 text-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => void openRecipeModal(product)}
                                className="h-7 cursor-pointer rounded px-2 text-xs"
                              >
                                Resep
                              </Button>
                              <button
                                type="button"
                                onClick={() => openEditProduct(product)}
                                aria-label={`Edit ${product.name}`}
                                className="inline-flex size-7 cursor-pointer items-center justify-center rounded border border-border bg-card text-muted-foreground hover:bg-secondary hover:text-foreground"
                              >
                                <Pencil className="size-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDelete({ kind: 'product', item: product })}
                                aria-label={`Hapus ${product.name}`}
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

                {productsRes.meta.last_page > 1 ? (
                  <div className="flex items-center justify-between border-t border-border px-5 py-3 text-xs text-muted-foreground">
                    <span className="tabular-nums">
                      Halaman {productsRes.meta.current_page} dari {productsRes.meta.last_page} (
                      {productsRes.meta.total} menu)
                    </span>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={page <= 1}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                        className="h-7 cursor-pointer rounded px-2.5 text-xs"
                      >
                        Sebelumnya
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={page >= productsRes.meta.last_page}
                        onClick={() => setPage((p) => p + 1)}
                        className="h-7 cursor-pointer rounded px-2.5 text-xs"
                      >
                        Berikutnya
                      </Button>
                    </div>
                  </div>
                ) : null}
              </>
            )}
          </div>
        </section>
      ) : null}

      {activeTab === 'categories' ? (
        <section
          role="tabpanel"
          id="tabpanel-categories"
          aria-labelledby="tab-categories"
          className="space-y-4"
        >
          <form
            onSubmit={handleCreateCategory}
            className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card p-4"
          >
            <Input
              type="text"
              value={newCategoryName}
              onChange={(e) => setNewCategoryName(e.target.value)}
              placeholder="Nama kategori baru (cth. Dessert)"
              aria-label="Nama kategori baru"
              className="h-9 max-w-xs bg-card text-sm"
            />
            <Button
              type="submit"
              size="sm"
              disabled={catBusy || !newCategoryName.trim()}
              className="h-9 cursor-pointer gap-1.5 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-brand-hover"
            >
              <Plus className="size-3.5" aria-hidden="true" />
              <span>Tambah Kategori</span>
            </Button>
          </form>

          <div className="overflow-hidden rounded-lg border border-border bg-card">
            <div className="border-b border-border bg-secondary/45 px-5 py-3.5">
              <h2 className="text-sm font-semibold text-foreground">
                Kategori aktif ({categories.length})
              </h2>
            </div>
            {categories.length === 0 ? (
              <p className="p-8 text-center text-sm text-muted-foreground">
                Belum ada kategori aktif terdaftar.
              </p>
            ) : (
              <div className="divide-y divide-border">
                {categories.map((cat) => (
                  <div
                    key={cat.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
                  >
                    {editingCatId === cat.id ? (
                      <div className="flex flex-1 items-center gap-2">
                        <Input
                          value={editingCatName}
                          onChange={(e) => setEditingCatName(e.target.value)}
                          className="h-8 max-w-xs bg-card text-sm"
                        />
                        <Button
                          type="button"
                          size="sm"
                          disabled={catBusy}
                          onClick={() => void handleRenameCategory(cat.id)}
                          className="h-8 cursor-pointer rounded bg-primary px-3 text-xs text-primary-foreground"
                        >
                          Simpan
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setEditingCatId(null)}
                          className="h-8 cursor-pointer rounded px-3 text-xs"
                        >
                          Batal
                        </Button>
                      </div>
                    ) : (
                      <>
                        <p className="text-sm font-medium text-foreground">{cat.name}</p>
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setSelectedCategoryId(cat.id)
                              setPage(1)
                              setActiveTab('products')
                            }}
                            className="h-7 cursor-pointer rounded px-2.5 text-xs"
                          >
                            Lihat produk
                          </Button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingCatId(cat.id)
                              setEditingCatName(cat.name)
                            }}
                            aria-label={`Ubah nama ${cat.name}`}
                            className="inline-flex size-7 cursor-pointer items-center justify-center rounded border border-border bg-card text-muted-foreground hover:bg-secondary hover:text-foreground"
                          >
                            <Pencil className="size-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            disabled={catBusy}
                            onClick={() => setConfirmDelete({ kind: 'category', item: cat })}
                            aria-label={`Hapus kategori ${cat.name}`}
                            className="inline-flex size-7 cursor-pointer items-center justify-center rounded border border-border bg-card text-muted-foreground hover:bg-status-error-bg hover:text-destructive"
                          >
                            <Trash2 className="size-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      ) : null}

      {activeTab === 'ingredients' ? (
        <section
          role="tabpanel"
          id="tabpanel-ingredients"
          aria-labelledby="tab-ingredients"
          className="space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-4">
            <Input
              type="search"
              value={ingSearch}
              onChange={(e) => setIngSearch(e.target.value)}
              placeholder="Cari bahan baku..."
              aria-label="Cari bahan baku"
              className="h-9 max-w-xs bg-card text-sm"
            />
            <span className="text-xs text-muted-foreground">{ingredients.length} bahan</span>
          </div>

          {ingFormOpen ? (
            <form
              onSubmit={handleSaveIngredient}
              className="grid gap-3 rounded-lg border border-border bg-card p-4 sm:grid-cols-5"
            >
              <Input
                required
                value={ingName}
                onChange={(e) => setIngName(e.target.value)}
                placeholder="Nama bahan"
                className="h-9 bg-card text-sm sm:col-span-2"
              />
              <select
                value={ingUnitId}
                onChange={(e) => setIngUnitId(Number(e.target.value))}
                className="h-9 rounded-md border border-input bg-card px-2.5 text-sm"
              >
                {units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.code})
                  </option>
                ))}
              </select>
              <Input
                type="number"
                min={0}
                value={ingCost}
                onChange={(e) => setIngCost(e.target.value)}
                placeholder="Harga satuan"
                className="h-9 bg-card text-sm"
              />
              <div className="flex items-center gap-2">
                <Input
                  type="number"
                  step="0.01"
                  min={0}
                  value={ingStock}
                  onChange={(e) => setIngStock(e.target.value)}
                  placeholder="Stok"
                  className="h-9 bg-card text-sm"
                />
                <Button
                  type="submit"
                  size="sm"
                  disabled={ingBusy}
                  className="h-9 cursor-pointer bg-primary px-3 text-xs font-semibold text-primary-foreground"
                >
                  Simpan
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setIngFormOpen(false)}
                  className="h-9 cursor-pointer px-2.5 text-xs"
                >
                  Batal
                </Button>
              </div>
            </form>
          ) : null}

          <div className="overflow-hidden rounded-lg border border-border bg-card">
            {ingLoading && ingredients.length === 0 ? (
              <div className="space-y-2 p-5">
                <Skeleton className="h-10 w-full" />
              </div>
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
                    {ingredients.map((ing) => (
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
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={ingBusy}
                              onClick={() => void handleAdjustStock(ing, -1)}
                              className="h-7 cursor-pointer px-2 text-xs"
                            >
                              -1
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={ingBusy}
                              onClick={() => void handleAdjustStock(ing, 1)}
                              className="h-7 cursor-pointer px-2 text-xs"
                            >
                              +1
                            </Button>
                            <button
                              type="button"
                              onClick={() => openEditIngredient(ing)}
                              aria-label={`Edit ${ing.name}`}
                              className="inline-flex size-7 cursor-pointer items-center justify-center rounded border border-border bg-card text-muted-foreground hover:bg-secondary"
                            >
                              <Pencil className="size-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              disabled={ingBusy}
                              onClick={() => setConfirmDelete({ kind: 'ingredient', item: ing })}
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
        </section>
      ) : null}

      {/* Product Create/Edit Modal */}
      <Dialog
        open={productModalOpen}
        onOpenChange={(open) => {
          if (!open && !prodSaving) setProductModalOpen(false)
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editingProduct ? 'Edit Produk' : 'Tambah Produk'}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveProduct} className="space-y-4">
            <div className="space-y-3">
              <div className="space-y-1">
                <Label className="text-xs">Nama produk</Label>
                <Input
                  required
                  value={prodName}
                  onChange={(e) => setProdName(e.target.value)}
                  className="h-9 bg-card text-sm"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Kategori</Label>
                <Select
                  value={prodCategoryId ? String(prodCategoryId) : undefined}
                  onValueChange={(val) => setProdCategoryId(Number(val))}
                >
                  <SelectTrigger className="h-9 w-full bg-card text-sm">
                    <SelectValue placeholder="Pilih kategori" />
                  </SelectTrigger>
                  <SelectContent>
                    {categories.map((c) => (
                      <SelectItem key={c.id} value={String(c.id)}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Harga (Rp)</Label>
                <Input
                  required
                  type="number"
                  min={0}
                  value={prodPrice}
                  onChange={(e) => setProdPrice(e.target.value)}
                  className="h-9 bg-card text-sm"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Deskripsi (opsional)</Label>
                <Input
                  value={prodDesc}
                  onChange={(e) => setProdDesc(e.target.value)}
                  className="h-9 bg-card text-sm"
                />
              </div>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setProductModalOpen(false)}
                className="h-9 cursor-pointer px-4 text-xs"
              >
                Batal
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={prodSaving}
                className="h-9 cursor-pointer bg-primary px-4 text-xs font-semibold text-primary-foreground"
              >
                {prodSaving ? 'Menyimpan...' : 'Simpan'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Recipe Modal */}
      <Dialog
        open={recipeLoading || recipeProduct !== null}
        onOpenChange={(open) => {
          if (!open && !recipeSaving) setRecipeProduct(null)
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Resep — {recipeProduct?.name ?? 'Memuat...'}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveRecipes} className="space-y-4">
            {recipeLoading ? (
              <Skeleton className="h-24 w-full" />
            ) : (
              <div className="max-h-72 space-y-2 overflow-y-auto">
                {recipeRows.map((row, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <select
                      value={row.ingredient_id}
                      onChange={(e) => {
                        const val = Number(e.target.value)
                        setRecipeRows((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, ingredient_id: val } : r)),
                        )
                      }}
                      className="h-8 flex-1 rounded-md border border-input bg-card px-2 text-xs"
                    >
                      {ingredients.map((ing) => (
                        <option key={ing.id} value={ing.id}>
                          {ing.name} ({ing.unit?.code ?? ''})
                        </option>
                      ))}
                    </select>
                    <Input
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={row.quantity_required}
                      onChange={(e) => {
                        const val = e.target.value
                        setRecipeRows((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, quantity_required: val } : r)),
                        )
                      }}
                      className="h-8 w-24 bg-card text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => setRecipeRows((prev) => prev.filter((_, i) => i !== idx))}
                      className="inline-flex size-8 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-status-error-bg hover:text-destructive"
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={ingredients.length === 0}
                  onClick={() =>
                    setRecipeRows((prev) => [
                      ...prev,
                      { ingredient_id: ingredients[0]?.id ?? 0, quantity_required: '1' },
                    ])
                  }
                  className="h-8 cursor-pointer gap-1 text-xs"
                >
                  <Plus className="size-3.5" aria-hidden="true" />
                  <span>Tambah bahan</span>
                </Button>
              </div>
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setRecipeProduct(null)}
                className="h-9 cursor-pointer px-4 text-xs"
              >
                Batal
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={recipeSaving || recipeLoading}
                className="h-9 cursor-pointer bg-primary px-4 text-xs font-semibold text-primary-foreground"
              >
                {recipeSaving ? 'Menyimpan...' : 'Simpan Resep'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={confirmDelete !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmDelete(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Konfirmasi penghapusan</AlertDialogTitle>
            <AlertDialogDescription>
              Yakin ingin menghapus <strong>{confirmDelete?.item.name}</strong>? Item yang sudah
              memiliki riwayat transaksi akan dinonaktifkan.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Batal</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (!confirmDelete) return
                if (confirmDelete.kind === 'product') void handleDeleteProduct(confirmDelete.item)
                else if (confirmDelete.kind === 'category')
                  void handleDeleteCategory(confirmDelete.item)
                else void handleDeleteIngredient(confirmDelete.item)
                setConfirmDelete(null)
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
