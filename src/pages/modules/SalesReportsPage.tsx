import { PageHeader } from '@/components/PageHeader'
import { WorkspaceTabs } from '@/components/WorkspaceTabs'
import { useUrlTab, type WorkspaceTabItem } from '@/hooks/useUrlTab'

const SALES_TABS: readonly WorkspaceTabItem[] = [
  { id: 'reports', label: 'Laporan penjualan' },
  { id: 'best-sellers', label: 'Produk terlaris' },
]

export default function SalesReportsPage() {
  const [activeTab, setActiveTab] = useUrlTab(SALES_TABS)

  return (
    <div className="space-y-6">
      <PageHeader
        title="Laporan Penjualan"
        subtitle="Rekap transaksi penjualan per periode dan performa menu terlaris."
      />

      <WorkspaceTabs
        tabs={SALES_TABS}
        activeTab={activeTab}
        onChange={setActiveTab}
        ariaLabel="Tab laporan penjualan"
      />

      {activeTab === 'reports' ? (
        <section
          role="tabpanel"
          id="tabpanel-reports"
          aria-labelledby="tab-reports"
          className="overflow-hidden rounded-lg border border-border bg-card"
        >
          <div className="border-b border-border bg-secondary/50 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-foreground">Daftar laporan penjualan</h2>
          </div>
          <div className="p-6">
            <p className="text-sm text-muted-foreground">
              Tinjau ringkasan omzet, pajak PB1, biaya layanan, dan rincian per pesanan.
            </p>
          </div>
        </section>
      ) : null}

      {activeTab === 'best-sellers' ? (
        <section
          role="tabpanel"
          id="tabpanel-best-sellers"
          aria-labelledby="tab-best-sellers"
          className="overflow-hidden rounded-lg border border-border bg-card"
        >
          <div className="border-b border-border bg-secondary/50 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-foreground">Produk terlaris</h2>
          </div>
          <div className="p-6">
            <p className="text-sm text-muted-foreground">
              Lihat peringkat hidangan dan minuman dengan volume penjualan tertinggi di RestoNexa.
            </p>
          </div>
        </section>
      ) : null}
    </div>
  )
}
