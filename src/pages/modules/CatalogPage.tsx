import { PageHeader } from '@/components/PageHeader'
import { WorkspaceTabs } from '@/components/WorkspaceTabs'
import { useUrlTab, type WorkspaceTabItem } from '@/hooks/useUrlTab'

const CATALOG_TABS: readonly WorkspaceTabItem[] = [
  { id: 'products', label: 'Produk' },
  { id: 'categories', label: 'Kategori' },
]

export default function CatalogPage() {
  const [activeTab, setActiveTab] = useUrlTab(CATALOG_TABS)

  return (
    <div className="space-y-6">
      <PageHeader
        title="Menu & Kategori"
        subtitle="Kelola daftar produk makanan, minuman, harga, dan kategori menu."
      />

      <WorkspaceTabs
        tabs={CATALOG_TABS}
        activeTab={activeTab}
        onChange={setActiveTab}
        ariaLabel="Tab menu dan kategori"
      />

      {activeTab === 'products' ? (
        <section
          role="tabpanel"
          id="tabpanel-products"
          aria-labelledby="tab-products"
          className="overflow-hidden rounded-lg border border-border bg-card"
        >
          <div className="border-b border-border bg-secondary/50 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-foreground">Daftar produk</h2>
          </div>
          <div className="p-6">
            <p className="text-sm text-muted-foreground">
              Kelola nama hidangan, harga jual, status ketersediaan, serta kategori masing-masing
              menu.
            </p>
          </div>
        </section>
      ) : null}

      {activeTab === 'categories' ? (
        <section
          role="tabpanel"
          id="tabpanel-categories"
          aria-labelledby="tab-categories"
          className="overflow-hidden rounded-lg border border-border bg-card"
        >
          <div className="border-b border-border bg-secondary/50 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-foreground">Daftar kategori</h2>
          </div>
          <div className="p-6">
            <p className="text-sm text-muted-foreground">
              Atur pengelompokan menu seperti Main Course dan Beverage agar mudah dicari saat
              pemesanan.
            </p>
          </div>
        </section>
      ) : null}
    </div>
  )
}
