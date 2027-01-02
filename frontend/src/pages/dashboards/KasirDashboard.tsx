import { useCallback, useEffect, useState } from 'react'
import RefreshCw from 'lucide-react/icons/refresh-cw'
import { KasirCheckoutTab } from '@/components/kasir/KasirCheckoutTab'
import { KasirHistoryTab } from '@/components/kasir/KasirHistoryTab'
import { KasirNewOrderTab } from '@/components/kasir/KasirNewOrderTab'
import { KasirOrdersTab } from '@/components/kasir/KasirOrdersTab'
import { KasirTablesTab } from '@/components/kasir/KasirTablesTab'
import { OrderDetailModal } from '@/components/kasir/OrderDetailModal'
import { ReceiptModal } from '@/components/kasir/ReceiptModal'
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

  // Silent 15-second sync for table status and takeaway order monitoring.
  useEffect(() => {
    if (activeTab !== 'tables' && activeTab !== 'orders') return
    const timer = window.setInterval(() => {
      if (document.hidden || detailOrderId !== null || receiptPaymentId !== null) return
      triggerRefresh()
    }, 15_000)

    return () => window.clearInterval(timer)
  }, [activeTab, detailOrderId, receiptPaymentId, triggerRefresh])

  return (
    <div className="lg:grid lg:grid-cols-[240px_1fr] lg:gap-6">
      <aside className="mb-4 lg:sticky lg:top-4 lg:mb-0 lg:h-fit lg:self-start">
        <div className="rounded-2xl border border-border bg-card p-3">
          <h1 className="px-3 pt-1 text-lg font-semibold leading-tight tracking-[-0.02em] text-foreground">
            Terminal kasir
          </h1>
          <p className="px-3 pb-2 pt-1 text-xs text-muted-foreground">Pilih area kerja</p>
          <nav className="mt-1 space-y-1" aria-label="Workspace kasir">
            {KASIR_TABS.map((tab) => {
              const isActive = tab.id === activeTab
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={
                    isActive
                      ? 'flex w-full cursor-pointer items-center rounded-sm bg-primary px-3 py-2.5 text-left text-sm font-semibold text-primary-foreground'
                      : 'flex w-full cursor-pointer items-center rounded-xl px-3 py-2.5 text-left text-sm font-medium text-muted-foreground hover:bg-secondary hover:text-foreground'
                  }
                >
                  {tab.label}
                </button>
              )
            })}
          </nav>
          {activeTab !== 'new-order' ? (
            <div className="mt-3 border-t border-border pt-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={tabLoading}
                aria-busy={tabLoading}
                onClick={triggerRefresh}
                className="h-8 w-full cursor-pointer gap-1.5 rounded-lg border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-secondary"
              >
                <span className={tabLoading ? 'inline-flex animate-spin' : 'inline-flex'}>
                  <RefreshCw className="size-3.5" aria-hidden="true" />
                </span>
                <span>Muat ulang</span>
              </Button>
            </div>
          ) : null}
        </div>
      </aside>

      <div className="space-y-5">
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
      </div>

      <OrderDetailModal orderId={detailOrderId} onClose={() => setDetailOrderId(null)} />
      <ReceiptModal paymentId={receiptPaymentId} onClose={() => setReceiptPaymentId(null)} />
    </div>
  )
}
