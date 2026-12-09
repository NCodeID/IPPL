import { PageHeader } from '@/components/PageHeader'
import { WorkspaceTabs } from '@/components/WorkspaceTabs'
import { useUrlTab, type WorkspaceTabItem } from '@/hooks/useUrlTab'

const ORDERS_TABS: readonly WorkspaceTabItem[] = [
  { id: 'monitor', label: 'Monitor pesanan' },
  { id: 'checkout', label: 'Checkout kasir' },
]

export default function OrdersPage() {
  const [activeTab, setActiveTab] = useUrlTab(ORDERS_TABS)

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pesanan & Checkout"
        subtitle="Pantau antrean pesanan aktif dan kelola transaksi checkout kasir."
      />

      <WorkspaceTabs
        tabs={ORDERS_TABS}
        activeTab={activeTab}
        onChange={setActiveTab}
        ariaLabel="Tab pesanan dan checkout"
      />

      {activeTab === 'monitor' ? (
        <section
          role="tabpanel"
          id="tabpanel-monitor"
          aria-labelledby="tab-monitor"
          className="overflow-hidden rounded-lg border border-border bg-card"
        >
          <div className="border-b border-border bg-secondary/50 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-foreground">Monitor pesanan aktif</h2>
          </div>
          <div className="p-6">
            <p className="text-sm text-muted-foreground">
              Pantau seluruh pesanan yang sedang diproses di dapur maupun siap diantar ke meja
              pelanggan.
            </p>
          </div>
        </section>
      ) : null}

      {activeTab === 'checkout' ? (
        <section
          role="tabpanel"
          id="tabpanel-checkout"
          aria-labelledby="tab-checkout"
          className="overflow-hidden rounded-lg border border-border bg-card"
        >
          <div className="border-b border-border bg-secondary/50 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-foreground">Checkout kasir</h2>
          </div>
          <div className="p-6">
            <p className="text-sm text-muted-foreground">
              Proses pembayaran tunai atau QRIS untuk pesanan dine-in dan takeaway yang siap
              diselesaikan.
            </p>
          </div>
        </section>
      ) : null}
    </div>
  )
}
