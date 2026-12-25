import type { PrStatus } from '@/lib/prStatus'
import { isAxiosError } from 'axios'
import type { DashboardPeriod } from '@/lib/format'
import { http } from '@/lib/http'

export interface PaginationMeta {
  current_page: number
  last_page: number
  per_page: number
  total: number
}

export interface SalesReportSummary {
  net_sales: number
  net_sales_change_percent: number | null
  total_transactions: number
  average_per_receipt: number
  total_discount: number
  discount_order_count: number
  total_tax: number
  period_start: string
  period_end: string
}

export interface SalesReportRow {
  id: number
  order_number: string
  completed_at: string | null
  table_number: number | null
  order_type: 'dine_in' | 'takeaway'
  cashier: { id: number; name: string } | null
  subtotal: number
  discount: number
  tax: number
  total: number
  payment_amount: number
  payment_method_type: string | null
  payment_method_name: string | null
}

export interface SalesReportResponse {
  summary: SalesReportSummary
  filtered_count: number
  data: SalesReportRow[]
  meta: PaginationMeta
}

export interface BestSellerRow {
  rank: number
  product: {
    id: number
    name: string
    price: number
    category: string | null
  } | null
  total_quantity: number
  quantity_percent: number
  total_revenue: number
  revenue_percent: number
  badge: string | null
}

export interface BestSellerResponse {
  summary: {
    total_quantity: number
    total_revenue: number
    average_per_day: number
    active_category_count: number
  }
  data: BestSellerRow[]
}

export interface FinanceSummaryData {
  currency: string
  date_from: string
  date_to: string
  recorded_success: {
    cash: { count: number; amount: number }
    qris: { count: number; amount: number }
  }
  accepted_sales: {
    cash: { count: number; amount: number }
    qris: { count: number; amount: number }
    total: { count: number; amount: number }
  }
  ledger: {
    income: number
    expenses: number
    known_net: number
    linked_gross_income: number
    recorded_provider_fee_expense: number
  }
  net: {
    status: 'PROVISIONAL' | 'RECORDED'
    final_fee_adjusted: number | null
  }
}

export interface FinanceTransactionRow {
  id: number
  amount: number
  transacted_at: string | null
  category: {
    id: number
    name: string
    type: 'in' | 'out'
    is_active: boolean
  }
  link_kind: string | null
  payment: { id: number; reference: string; status: string } | null
}

export interface FinanceTransactionsResponse {
  data: FinanceTransactionRow[]
  meta?: PaginationMeta
}

export interface PaymentHistoryRow {
  id: number
  reference: string
  status: 'pending' | 'success' | 'failed' | 'expired'
  amount: number
  method: {
    id: number
    name: string
    type: string
    is_active: boolean
  }
  order: {
    id: number
    order_number: string
    status: string
    order_type: 'dine_in' | 'takeaway'
  }
  cashier: { id: number; name: string } | null
  created_at: string | null
  paid_at: string | null
  integrity: 'CONSISTENT' | 'CONFLICT' | 'NOT_SETTLED'
}

export interface PaymentHistoryResponse {
  data: PaymentHistoryRow[]
  meta?: PaginationMeta
}

export interface TableItem {
  id: number
  number: number
  capacity: number
  is_active: boolean
  status: 'available' | 'processing' | 'occupied'
  display_status: 'available' | 'occupied'
  customer_name: string | null
  order: {
    id: number
    order_number: string
    customer_name: string | null
    order_type: 'dine_in' | 'takeaway'
    order_status: string
    note: string | null
  } | null
  active_orders_count: number
}

export interface TablesResponse {
  data: TableItem[]
  meta: PaginationMeta
}

export interface CheckoutSummaryGroup {
  count: number
  preview_total: number
}

export interface CheckoutOrderItem {
  id: number
  order_number: string
  customer_name: string | null
  order_type: 'dine_in' | 'takeaway'
  status: string
  table: { id: number; number: number } | null
  created_at: string | null
  bill_preview: {
    subtotal: number
    discount: number
    service_charge: number
    service_rate?: number
    tax: number
    tax_rate?: number
    total: number
  }
  payment_in_progress: boolean
  can_initiate_payment: boolean
}

export interface CashierCheckoutResponse {
  view: 'all_unpaid' | 'served'
  summary: {
    all_unpaid: CheckoutSummaryGroup
    served: CheckoutSummaryGroup
    ready_to_initiate: CheckoutSummaryGroup
  }
  data: CheckoutOrderItem[]
  meta: PaginationMeta
}

export interface PurchaseRequestRow {
  id: number
  request_number: string
  requester: { id: number; name: string; role: string | null } | null
  status: PrStatus
  note: string | null
  items_count: number
  estimated_total: number
  created_at: string | null
  approved_at: string | null
}

export interface PurchaseRequestsResponse {
  summary: {
    pending_count: number
    approved_this_month: number
    rejected_this_month: number
    pending_estimated_total: number
  }
  data: PurchaseRequestRow[]
  meta: PaginationMeta
}

export interface SettlementRow {
  id: number
  request_number: string
  status?: string
  settlement_status?: string
  estimated_total?: number
  actual_total?: number | null
  created_at?: string | null
}

export interface SettlementsResponse {
  data: SettlementRow[]
  meta?: PaginationMeta
}

export interface KitchenOrderTicket {
  id: number
  order_number: string
  customer_name: string
  order_type: 'dine_in' | 'takeaway'
  status: 'pending' | 'cooking'
  created_at: string | null
  note: string | null
  chef_id: number | null
  table: { id: number; number: number } | null
  items: {
    product: { id: number; name: string | null }
    quantity: number
  }[]
}

export interface KitchenOrdersResponse {
  counts: {
    total: number
    by_status: {
      pending: number
      cooking: number
    }
  }
  data: KitchenOrderTicket[]
  meta: PaginationMeta
}

export interface OrderMonitorRow {
  id: number
  order_number: string
  table_number: number | null
  customer_name: string
  status: string
  items_count: number
  created_at: string | null
}

export interface OrderMonitorResponse {
  counts: {
    total: number
    by_status: Record<string, number>
  }
  data: OrderMonitorRow[]
  meta?: PaginationMeta
}

export function isRequestCanceled(err: unknown): boolean {
  return (
    (isAxiosError(err) && err.code === 'ERR_CANCELED') ||
    (err instanceof DOMException && err.name === 'AbortError')
  )
}

export async function fetchSalesReports(
  params: {
    period?: DashboardPeriod
    start_date?: string
    end_date?: string
    search?: string
    payment_method?: 'cash' | 'qris' | 'transfer' | 'card'
    page?: number
    per_page?: number
  },
  signal?: AbortSignal,
): Promise<SalesReportResponse> {
  const { data } = await http.get<SalesReportResponse>('/api/sales-reports', { params, signal })
  return data
}

export async function fetchBestSellers(
  params: {
    period?: DashboardPeriod
    start_date?: string
    end_date?: string
    search?: string
    category_id?: number
    sort?: 'quantity' | 'revenue' | 'contribution'
    page?: number
    per_page?: number
  },
  signal?: AbortSignal,
): Promise<BestSellerResponse> {
  const { data } = await http.get<BestSellerResponse>('/api/best-sellers', { params, signal })
  return data
}

export async function fetchFinanceSummary(
  params: { date_from?: string; date_to?: string },
  signal?: AbortSignal,
): Promise<FinanceSummaryData> {
  const { data } = await http.get<{ data: FinanceSummaryData }>('/api/finance/summary', {
    params,
    signal,
  })
  return data.data
}

export async function fetchFinanceTransactions(
  params: { date_from?: string; date_to?: string; direction?: 'in' | 'out'; per_page?: number },
  signal?: AbortSignal,
): Promise<FinanceTransactionsResponse> {
  const { data } = await http.get<FinanceTransactionsResponse>('/api/finance/transactions', {
    params,
    signal,
  })
  return data
}

export async function fetchPaymentHistory(
  params: {
    status?: 'pending' | 'success' | 'failed' | 'expired'
    method?: 'cash' | 'qris' | 'transfer' | 'card'
    order_id?: number
    date_from?: string
    date_to?: string
    page?: number
    per_page?: number
  },
  signal?: AbortSignal,
): Promise<PaymentHistoryResponse> {
  const { data } = await http.get<PaymentHistoryResponse>('/api/payments/history', {
    params,
    signal,
  })
  return data
}

export async function fetchTables(
  params: {
    status?: 'available' | 'processing' | 'occupied'
    per_page?: number
    include_inactive?: 1
  },
  signal?: AbortSignal,
): Promise<TablesResponse> {
  const { data } = await http.get<TablesResponse>('/api/tables', { params, signal })
  return data
}

export async function fetchCashierCheckout(
  params: { view?: 'all_unpaid' | 'served'; per_page?: number },
  signal?: AbortSignal,
): Promise<CashierCheckoutResponse> {
  const { data } = await http.get<CashierCheckoutResponse>('/api/cashier/checkout', {
    params,
    signal,
  })
  return data
}

export async function fetchPurchaseRequests(
  params: {
    status?: 'all' | 'pending' | 'approved' | 'rejected'
    search?: string
    page?: number
    per_page?: number
  },
  signal?: AbortSignal,
): Promise<PurchaseRequestsResponse> {
  const { data } = await http.get<PurchaseRequestsResponse>('/api/purchase-requests', {
    params,
    signal,
  })
  return data
}

export async function fetchSettlements(
  params: { per_page?: number },
  signal?: AbortSignal,
): Promise<SettlementsResponse> {
  const { data } = await http.get<SettlementsResponse>('/api/settlements', { params, signal })
  return data
}

export async function fetchKitchenOrders(
  params: { per_page?: number },
  signal?: AbortSignal,
): Promise<KitchenOrdersResponse> {
  const { data } = await http.get<KitchenOrdersResponse>('/api/kitchen/orders', { params, signal })
  return data
}

export async function acceptKitchenOrder(orderId: number): Promise<void> {
  await http.post(`/api/kitchen/orders/${orderId}/accept`)
}

export async function markKitchenOrderReady(orderId: number): Promise<void> {
  await http.post(`/api/kitchen/orders/${orderId}/ready`)
}

export async function fetchOrderMonitor(
  params: { status?: string; per_page?: number },
  signal?: AbortSignal,
): Promise<OrderMonitorResponse> {
  const { data } = await http.get<OrderMonitorResponse>('/api/orders/monitor', { params, signal })
  return data
}
