import { PageHeader } from '@/components/PageHeader'
import { WorkspaceTabs } from '@/components/WorkspaceTabs'
import { useUrlTab, type WorkspaceTabItem } from '@/hooks/useUrlTab'

const PURCHASE_TABS: readonly WorkspaceTabItem[] = [
  { id: 'requests', label: 'Purchase request' },
  { id: 'settlements', label: 'Settlement' },
]

export default function PurchaseRequestsPage() {
  const [activeTab, setActiveTab] = useUrlTab(PURCHASE_TABS)

  return (
    <div className="space-y-6">
      <PageHeader
        title="Purchase Request"
        subtitle="Tinjau pengajuan pembelian bahan baku dan verifikasi penyelesaian settlement."
      />

      <WorkspaceTabs
        tabs={PURCHASE_TABS}
        activeTab={activeTab}
        onChange={setActiveTab}
        ariaLabel="Tab purchase request"
      />

      {activeTab === 'requests' ? (
        <section
          role="tabpanel"
          id="tabpanel-requests"
          aria-labelledby="tab-requests"
          className="overflow-hidden rounded-lg border border-border bg-card"
        >
          <div className="border-b border-border bg-secondary/50 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-foreground">Persetujuan purchase request</h2>
          </div>
          <div className="p-6">
            <p className="text-sm text-muted-foreground">
              Setujui atau tolak pengajuan pembelian bahan baku dari tim gudang.
            </p>
          </div>
        </section>
      ) : null}

      {activeTab === 'settlements' ? (
        <section
          role="tabpanel"
          id="tabpanel-settlements"
          aria-labelledby="tab-settlements"
          className="overflow-hidden rounded-lg border border-border bg-card"
        >
          <div className="border-b border-border bg-secondary/50 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-foreground">Penyelesaian settlement</h2>
          </div>
          <div className="p-6">
            <p className="text-sm text-muted-foreground">
              Verifikasi bukti nota pembelian, selesaikan settlement, atau minta revisi jika nominal
              belum sesuai.
            </p>
          </div>
        </section>
      ) : null}
    </div>
  )
}
