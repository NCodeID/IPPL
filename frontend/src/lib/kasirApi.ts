import { isAxiosError } from 'axios'
import type { PaginationMeta, TableItem } from '@/lib/dashboardApi'
import { http } from '@/lib/http'

export interface CatalogCategory {
  id: number
  name: string
}

export interface CatalogProduct {
  id: number
  name: string
  description: string | null
  price: number
  image_url: string | null
  category: {
    id: number | null
    name: string | null
  }
  is_available: boolean
  is_orderable: boolean
  unavailable_reason: string | null
}

export interface ProductsResponse {
  data: CatalogProduct[]
  meta: PaginationMeta
}

export type CreateOrderPayload =
  | {
      order_type: 'takeaway'
      customer_name: string
      note?: string
      items: { product_id: number; quantity: number }[]
    }
  | {
      order_type: 'dine_in'
      customer_name: string
      table_id: number
      hold_token?: string
      note?: string
      items: { product_id: number; quantity: number }[]
    }

export interface CreatedOrderData {
  id: number
  order_number: string
  customer_name: string
  order_type: 'dine_in' | 'takeaway'
  status: string
  total: number
}

export interface OrderDetailItem {
  menu_name: string | null
  unit_price: number
  quantity: number
  subtotal: number
}

export interface OrderDetail {
  id: number
  customer_name: string
  order_number: string
  order_type: string
  total_menu: number
  total_item: number
  note: string
  items: OrderDetailItem[]
  bill: {
    subtotal: number
    discount: number
    service_charge: number
    service_rate: number
    tax: number
    tax_rate: number
    total: number
  }
}

export interface TablesSummary {
  total_tables: number
  occupied_tables: number
  available_tables: number
  data_integrity_issues: number
}

export interface TableHoldData {
  hold_token: string
  expires_at: string
}

export interface CashPaymentResult {
  payment: {
    id: number
    reference: string
    method: 'cash'
    currency: string
    status: string
    amount: number
    tendered_amount: number
    change_amount: number
    paid_at: string | null
  }
  order: {
    id: number
    order_number: string
    status: string
    completed_at: string | null
  }
}

export interface QrisPaymentResult {
  payment: {
    id: number
    reference: string
    method: 'qris'
    currency: string
    status: string
    amount: number
    paid_at: string | null
  }
  order: {
    id: number
    order_number: string
    status: string
    completed_at: string | null
  }
  quote: {
    kind: string
    subtotal: number
    discount: number
    service_charge: number
    tax: number
    total: number
  }
  fee: {
    status: string
    amount: number | null
  }
  reconciliation_required: boolean
  checkout?: {
    snap_token: string
    redirect_url: string
  }
}

export interface PaymentReceiptData {
  order: {
    id: number
    order_number: string
    customer_name: string
    order_type: 'dine_in' | 'takeaway'
    created_at: string | null
    completed_at: string | null
    table: { id: number; number: number } | null
  }
  items: {
    product_id: number
    product_name: string | null
    category_name: string | null
    unit_price: number
    quantity: number
    subtotal: number
  }[]
  totals: {
    currency: string
    subtotal: number
    discount: number
    service_charge: number
    tax: number
    total: number
  }
  payment: {
    id: number
    reference: string
    status: string
    amount: number
    method: {
      id: number
      name: string
      type: string
      is_active: boolean
    }
    cashier: { id: number; name: string } | null
    created_at: string | null
    paid_at: string | null
    tendered_amount: number | null
    change_amount: number | null
  }
  fee: {
    status: string
    amount: number | null
  }
}

export function extractApiErrorMessage(err: unknown, fallback: string): string {
  if (!isAxiosError(err)) return fallback
  const data = err.response?.data as
    | { message?: unknown; errors?: Record<string, string[] | string> }
    | undefined
  if (!data) return fallback
  if (data.errors && typeof data.errors === 'object') {
    for (const messages of Object.values(data.errors)) {
      if (Array.isArray(messages) && typeof messages[0] === 'string' && messages[0].trim()) {
        return messages[0]
      }
      if (typeof messages === 'string' && messages.trim()) {
        return messages
      }
    }
  }
  if (typeof data.message === 'string' && data.message.trim()) {
    return data.message
  }
  return fallback
}

export function calculateBillPreview(subtotal: number, discount = 0) {
  const safeDiscount = Math.min(discount, subtotal)
  const service_charge = Math.floor((subtotal * 5 + 50) / 100)
  const tax = Math.floor(((subtotal + service_charge) * 10 + 50) / 100)
  const total = subtotal - safeDiscount + service_charge + tax
  return { subtotal, discount: safeDiscount, service_charge, tax, total }
}

export async function fetchCategories(signal?: AbortSignal): Promise<CatalogCategory[]> {
  const { data } = await http.get<{ data: CatalogCategory[] }>('/api/categories', { signal })
  return data.data
}

export interface MenuRecommendation {
  product: CatalogProduct
  basis: { id: number; name: string }
  confidence: number
  support: number
  lift: number
}

export async function fetchMenuRecommendation(
  productIds: number[],
  signal?: AbortSignal,
): Promise<MenuRecommendation | null> {
  const { data } = await http.get<{ data: MenuRecommendation | null }>(
    '/api/menu-recommendations',
    {
      params: { product_ids: productIds },
      signal,
    },
  )
  return data.data
}

export async function fetchProducts(
  params: { search?: string; category_id?: number; page?: number; per_page?: number },
  signal?: AbortSignal,
): Promise<ProductsResponse> {
  const { data } = await http.get<ProductsResponse>('/api/products', { params, signal })
  return data
}

export async function createOrder(payload: CreateOrderPayload): Promise<CreatedOrderData> {
  const { data } = await http.post<{ data: CreatedOrderData }>('/api/orders', payload)
  return data.data
}

export async function fetchOrderDetail(orderId: number, signal?: AbortSignal): Promise<OrderDetail> {
  const { data } = await http.get<{ data: OrderDetail }>(`/api/orders/${orderId}`, { signal })
  return data.data
}

export async function serveOrder(orderId: number): Promise<{ id: number; status: 'served' }> {
  const { data } = await http.post<{ data: { id: number; status: 'served' } }>(
    `/api/orders/${orderId}/serve`,
  )
  return data.data
}

export async function fetchTablesSummary(signal?: AbortSignal): Promise<TablesSummary> {
  const { data } = await http.get<TablesSummary>('/api/tables/summary', { signal })
  return data
}

export async function fetchTableDetail(tableId: number, signal?: AbortSignal): Promise<TableItem> {
  const { data } = await http.get<TableItem>(`/api/tables/${tableId}`, { signal })
  return data
}

export async function acquireTableHold(tableId: number): Promise<TableHoldData> {
  const { data } = await http.post<{ data: TableHoldData }>(`/api/tables/${tableId}/hold`)
  return data.data
}

export async function renewTableHold(
  tableId: number,
  holdToken: string,
): Promise<{ expires_at: string }> {
  const { data } = await http.patch<{ data: { expires_at: string } }>(
    `/api/tables/${tableId}/hold`,
    { hold_token: holdToken },
  )
  return data.data
}

export async function releaseTableHold(tableId: number, holdToken: string): Promise<void> {
  await http.delete(`/api/tables/${tableId}/hold`, {
    data: { hold_token: holdToken },
  })
}

export async function payOrderCash(
  orderId: number,
  tenderedAmount: number,
): Promise<CashPaymentResult> {
  const { data } = await http.post<{ data: CashPaymentResult }>(
    `/api/orders/${orderId}/payments`,
    { method: 'cash', tendered_amount: Math.trunc(tenderedAmount) },
  )
  return data.data
}

export async function initiateOrderQris(orderId: number): Promise<QrisPaymentResult> {
  const { data } = await http.post<{ data: QrisPaymentResult }>(
    `/api/orders/${orderId}/payments`,
    { method: 'qris' },
  )
  return data.data
}

export async function fetchOrderPaymentStatus(
  orderId: number,
  paymentId: number,
  signal?: AbortSignal,
): Promise<QrisPaymentResult> {
  const { data } = await http.get<{ data: QrisPaymentResult }>(
    `/api/orders/${orderId}/payments/${paymentId}`,
    { signal },
  )
  return data.data
}

export async function reconcileOrderQris(
  orderId: number,
  paymentId: number,
): Promise<QrisPaymentResult> {
  const { data } = await http.post<{ data: QrisPaymentResult }>(
    `/api/orders/${orderId}/payments/${paymentId}/reconcile`,
  )
  return data.data
}

export async function fetchPaymentReceipt(
  paymentId: number,
  signal?: AbortSignal,
): Promise<PaymentReceiptData> {
  const { data } = await http.get<{ data: PaymentReceiptData }>(
    `/api/payments/${paymentId}/receipt`,
    { signal },
  )
  return data.data
}
