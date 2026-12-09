import { useCallback, useState } from 'react'
import RefreshCw from 'lucide-react/icons/refresh-cw'
import { KasirCheckoutTab } from '@/components/kasir/KasirCheckoutTab'
import { KasirHistoryTab } from '@/components/kasir/KasirHistoryTab'
import { KasirNewOrderTab } from '@/components/kasir/KasirNewOrderTab'
import { KasirOrdersTab } from '@/components/kasir/KasirOrdersTab'
import { KasirTablesTab } from '@/components/kasir/KasirTablesTab'
import { OrderDetailModal } from '@/components/kasir/OrderDetailModal'
import { ReceiptModal } from '@/components/kasir/ReceiptModal'
import { PageHeader } from '@/components/PageHeader'
import { WorkspaceTabs } from '@/components/WorkspaceTabs'
import { Button } from '@/components/ui/button'
import { useUrlTab, type WorkspaceTabItem } from '@/hooks/useUrlTab'
import type { TableItem } from '@/lib/dashboardApi'

const KASIR_TABS: readonly WorkspaceTabItem[] = [
  { id: 'checkout', label: 'Checkout & Pembayaran' },
  { id: 'new-order', label: 'Buat Pesanan' },
  { id: 'tables', label: 'Meja & Hold' },
  { id: 'orders', label: 'Monitor & Antar' },
  { id: 'history', label: 'Riwayat & Struk' },
]

export default function KasirDashboard() {
  const [activeTab, setActiveTab] = useUrlTab(KASIR_TABS)
  const [refreshTick, setRefreshTick] = useState(0)
  const [tabLoading, setTabLoading] = useState(false)

  const [initialCheckoutOrderId, setInitialCheckoutOrderId] = useState<number | null>(null)
  const [preselectedTable, setPreselectedTable] = useState<TableItem | null>(null)
  const [detailOrderId, setDetailOrderId] = useState<number | null>(null)
  const [receiptPaymentId, setReceiptPaymentId] = useState<number | null>(null)

  const triggerRefresh = useCallback(() => {
    setRefreshTick((prev) => prev + 1)
  }, [])

  const handleClearInitialOrder = useCallback(() => {
    setInitialCheckoutOrderId(null)
  }, [])

  const handleClearPreselectedTable = useCallback(() => {
    setPreselectedTable(null)
  }, [])

  const handleStartOrderForTable = useCallback(
    (table: TableItem) => {
      setPreselectedTable(table)
      setActiveTab('new-order')
    },
    [setActiveTab],
  )

  const handleGoToCheckoutOrder = useCallback(
    (orderId: number) => {
      setInitialCheckoutOrderId(orderId)
      setActiveTab('checkout')
    },
    [setActiveTab],
  )

  const handleGoToMonitor = useCallback(() => {
    setActiveTab('orders')
  }, [setActiveTab])

  const handleOrderCreated = useCallback(() => {
    setRefreshTick((prev) => prev + 1)
  }, [])

  return (
    <div className="space-y-6">
      <PageHeader
        title="Terminal kasir"
        subtitle="Buat pesanan baru, kelola hold meja, proses pembayaran Tunai atau QRIS, dan cetak struk."
        actions={
          activeTab !== 'new-order' ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={tabLoading}
              onClick={triggerRefresh}
              className="h-8 cursor-pointer gap-1.5 rounded-lg border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-secondary"
            >
              <span className={tabLoading ? 'inline-flex animate-spin' : 'inline-flex'}>
                <RefreshCw className="size-3.5" aria-hidden="true" />
              </span>
              <span>Muat ulang</span>
            </Button>
          ) : null
        }
      />

      <WorkspaceTabs
        tabs={KASIR_TABS}
        activeTab={activeTab}
        onChange={setActiveTab}
        ariaLabel="Workspace kasir"
      />

      {activeTab === 'checkout' ? (
        <KasirCheckoutTab
          refreshTick={refreshTick}
          initialSelectedOrderId={initialCheckoutOrderId}
          onClearInitialOrder={handleClearInitialOrder}
          onOpenOrderDetail={setDetailOrderId}
          onOpenReceipt={setReceiptPaymentId}
          onLoadingChange={setTabLoading}
        />
      ) : null}

      {activeTab === 'new-order' ? (
        <KasirNewOrderTab
          preselectedTable={preselectedTable}
          onClearPreselectedTable={handleClearPreselectedTable}
          onOrderCreated={handleOrderCreated}
          onGoToMonitor={handleGoToMonitor}
        />
      ) : null}

      {activeTab === 'tables' ? (
        <KasirTablesTab
          refreshTick={refreshTick}
          onStartOrderForTable={handleStartOrderForTable}
          onOpenOrderDetail={setDetailOrderId}
          onGoToCheckoutOrder={handleGoToCheckoutOrder}
          onLoadingChange={setTabLoading}
        />
      ) : null}

      {activeTab === 'orders' ? (
        <KasirOrdersTab
          refreshTick={refreshTick}
          onOpenOrderDetail={setDetailOrderId}
          onGoToCheckoutOrder={handleGoToCheckoutOrder}
          onLoadingChange={setTabLoading}
        />
      ) : null}

      {activeTab === 'history' ? (
        <KasirHistoryTab
          refreshTick={refreshTick}
          onOpenReceipt={setReceiptPaymentId}
          onLoadingChange={setTabLoading}
        />
      ) : null}

      <OrderDetailModal orderId={detailOrderId} onClose={() => setDetailOrderId(null)} />
      <ReceiptModal paymentId={receiptPaymentId} onClose={() => setReceiptPaymentId(null)} />
    </div>
  )
}
