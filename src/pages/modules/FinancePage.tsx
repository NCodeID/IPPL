import { PageHeader } from '@/components/PageHeader'
import { WorkspaceTabs } from '@/components/WorkspaceTabs'
import { useUrlTab, type WorkspaceTabItem } from '@/hooks/useUrlTab'

const FINANCE_TABS: readonly WorkspaceTabItem[] = [
  { id: 'cash', label: 'Ringkasan & transaksi kas' },
  { id: 'payments', label: 'Riwayat pembayaran' },
]

export default function FinancePage() {
  const [activeTab, setActiveTab] = useUrlTab(FINANCE_TABS)

  return (
    <div className="space-y-6">
      <PageHeader
        title="Keuangan"
        subtitle="Ringkasan arus kas, daftar transaksi kas, dan riwayat pembayaran."
      />

      <WorkspaceTabs
        tabs={FINANCE_TABS}
        activeTab={activeTab}
        onChange={setActiveTab}
        ariaLabel="Tab keuangan"
      />

      {activeTab === 'cash' ? (
        <section
          role="tabpanel"
          id="tabpanel-cash"
          aria-labelledby="tab-cash"
          className="overflow-hidden rounded-lg border border-border bg-card"
        >
          <div className="border-b border-border bg-secondary/50 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-foreground">Ringkasan & transaksi kas</h2>
          </div>
          <div className="p-6">
            <p className="text-sm text-muted-foreground">
              Pantau total kas masuk, kas keluar, dan rincian mutasi kas harian berdasarkan kategori.
            </p>
          </div>
        </section>
      ) : null}

      {activeTab === 'payments' ? (
        <section
          role="tabpanel"
          id="tabpanel-payments"
          aria-labelledby="tab-payments"
          className="overflow-hidden rounded-lg border border-border bg-card"
        >
          <div className="border-b border-border bg-secondary/50 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-foreground">Riwayat pembayaran</h2>
          </div>
          <div className="p-6">
            <p className="text-sm text-muted-foreground">
              Telusuri seluruh pembayaran tunai dan QRIS yang telah diproses beserta detail struknya.
            </p>
          </div>
        </section>
      ) : null}
    </div>
  )
}
