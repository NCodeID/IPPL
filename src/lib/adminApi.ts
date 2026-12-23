import type { PaginationMeta } from '@/lib/dashboardApi'
import type { DashboardPeriod } from '@/lib/format'
import { http } from '@/lib/http'

export interface SalesReportDetailItem {
  product_name: string | null
  quantity: number
  unit_price: number
  subtotal: number
}

export interface SalesReportDetail {
  id: number
  order_number: string
  status: string
  payment_method_type: string | null
  payment_method_name: string | null
  completed_at: string | null
  table_number: number | null
  order_type: 'dine_in' | 'takeaway'
  cashier: { id: number; name: string } | null
  items: SalesReportDetailItem[]
  bill: {
    subtotal: number
    discount: number
    service_charge: number
    tax_base: number
    tax: number
    tax_rate: number
    total: number
  }
  total_menu: number
  total_pcs: number
}

export interface BestSellerDetail {
  product: {
    id: number
    name: string
    category: string | null
    price: number
  }
  rank: number | null
  badge: string | null
  sales: {
    total_quantity: number
    quantity_percent: number
    total_revenue: number
    revenue_percent: number
    average_daily: number
    average_daily_change_percent: number | null
  }
  profitability: {
    price: number
    hpp: number
    gross_profit: number
    margin_percent: number
    cost_ratio: number
  }
  peak_hours: {
    label: string
    slot: string
    quantity: number
    percent: number
  }[]
  period_start: string
  period_end: string
}

export interface PurchaseRequestDetailItem {
  id: number
  ingredient: {
    id: number
    name: string
    unit: string | null
    unit_code: string | null
  } | null
  estimated_quantity: number
  estimated_price: number
  estimated_subtotal: number
  actual_quantity: number | null
  actual_price: number | null
  actual_subtotal: number | null
}

export interface PurchaseRequestDetail {
  id: number
  request_number: string
  status: 'pending' | 'approved' | 'rejected'
  note: string | null
  requester: { id: number; name: string; role: string | null } | null
  approver: { id: number; name: string; role: string | null } | null
  items_count: number
  items: PurchaseRequestDetailItem[]
  estimated_total: number
  actual_total: number
  difference: number
  created_at: string | null
  approved_at: string | null
}

export interface PurchaseRequestActionResult {
  message: string
  data: {
    id: number
    request_number: string
    status: 'approved' | 'rejected'
    approved_by: { id: number; name: string } | null
    approved_at: string | null
  }
}

export async function fetchSalesReportDetail(
  orderId: number,
  signal?: AbortSignal,
): Promise<SalesReportDetail> {
  const { data } = await http.get<{ data: SalesReportDetail }>(`/api/sales-reports/${orderId}`, {
    signal,
  })
  return data.data
}

export async function fetchBestSellerDetail(
  productId: number,
  params: { period?: DashboardPeriod },
  signal?: AbortSignal,
): Promise<BestSellerDetail> {
  const { data } = await http.get<{ data: BestSellerDetail }>(`/api/best-sellers/${productId}`, {
    params,
    signal,
  })
  return data.data
}

export async function fetchPurchaseRequestDetail(
  prId: number,
  signal?: AbortSignal,
): Promise<PurchaseRequestDetail> {
  const { data } = await http.get<{ data: PurchaseRequestDetail }>(
    `/api/purchase-requests/${prId}`,
    { signal },
  )
  return data.data
}

export async function approvePurchaseRequest(
  prId: number,
  note?: string,
): Promise<PurchaseRequestActionResult> {
  const trimmed = note?.trim()
  const { data } = await http.post<PurchaseRequestActionResult>(
    `/api/purchase-requests/${prId}/approve`,
    trimmed ? { note: trimmed } : {},
  )
  return data
}

export async function rejectPurchaseRequest(
  prId: number,
  note: string,
): Promise<PurchaseRequestActionResult> {
  const { data } = await http.post<PurchaseRequestActionResult>(
    `/api/purchase-requests/${prId}/reject`,
    { note: note.trim() },
  )
  return data
}

export interface SettlementSummary {
  pending_settlement_count: number
  completed_this_month: number
  with_difference_count: number
  total_actual_this_month: number
  active_pr_count: number
}

export interface SettlementListItem {
  id: number
  request_number: string
  requester: { id: number; name: string; role: string | null } | null
  status: 'pending_settlement' | 'completed'
  estimated_total: number
  actual_total: number
  difference: number
  difference_label: string
  created_at: string | null
  updated_at: string | null
}

export interface SettlementListResponse {
  summary: SettlementSummary
  data: SettlementListItem[]
  meta: PaginationMeta
}

export interface SettlementDetail {
  id: number
  request_number: string
  status: 'pending_settlement' | 'completed'
  note: string | null
  requester: { id: number; name: string; role: string | null } | null
  approver: { id: number; name: string; role: string | null } | null
  reconciliation: {
    estimated_total: number
    actual_total: number
    difference: number
    difference_label: string
  }
  items_count: number
  items: PurchaseRequestDetailItem[]
  created_at: string | null
  approved_at: string | null
  updated_at: string | null
}

export interface RbacPermission {
  id: number
  name: string
  description?: string | null
}

export interface RbacPermissionDetail extends RbacPermission {
  roles?: { id: number; name: string }[]
}

export interface RbacRole {
  id: number
  name: string
  permissions?: RbacPermission[]
}

export interface PaginatedLaravelResponse<T> {
  data: T[]
  current_page: number
  last_page: number
  per_page: number
  total: number
}

export interface RegisterUserPayload {
  name: string
  email: string
  password: string
  password_confirmation: string
  role_id?: number
}

export interface RegisteredUserResponse {
  user: {
    id: number
    name: string
    email: string
    role?: { id: number; name: string } | null
  }
}

export async function fetchSettlementList(
  params: {
    status?: 'all' | 'pending_settlement' | 'completed'
    search?: string
    page?: number
    per_page?: number
  },
  signal?: AbortSignal,
): Promise<SettlementListResponse> {
  const { data } = await http.get<SettlementListResponse>('/api/settlements', { params, signal })
  return data
}

export async function fetchSettlementDetail(
  prId: number,
  signal?: AbortSignal,
): Promise<SettlementDetail> {
  const { data } = await http.get<{ data: SettlementDetail }>(`/api/settlements/${prId}`, {
    signal,
  })
  return data.data
}

export async function completeSettlement(
  prId: number,
  note?: string,
): Promise<{ message: string }> {
  const trimmed = note?.trim()
  const { data } = await http.post<{ message: string }>(
    `/api/settlements/${prId}/complete`,
    trimmed ? { note: trimmed } : {},
  )
  return data
}

export async function requestSettlementRevision(
  prId: number,
  note: string,
): Promise<{ message: string }> {
  const { data } = await http.post<{ message: string }>(`/api/settlements/${prId}/revision`, {
    note: note.trim(),
  })
  return data
}

export async function fetchRoles(
  params: { search?: string; per_page?: number },
  signal?: AbortSignal,
): Promise<PaginatedLaravelResponse<RbacRole>> {
  const { data } = await http.get<PaginatedLaravelResponse<RbacRole>>('/api/roles', {
    params,
    signal,
  })
  return data
}

export async function createRole(name: string): Promise<RbacRole> {
  const { data } = await http.post<RbacRole>('/api/roles', { name: name.trim() })
  return data
}

export async function updateRole(
  roleId: number,
  payload: { name?: string; permissions?: number[] },
): Promise<RbacRole> {
  const { data } = await http.put<RbacRole>(`/api/roles/${roleId}`, payload)
  return data
}

export async function deleteRole(roleId: number): Promise<void> {
  await http.delete(`/api/roles/${roleId}`)
}

export async function fetchPermissions(
  params: { search?: string; per_page?: number },
  signal?: AbortSignal,
): Promise<PaginatedLaravelResponse<RbacPermission>> {
  const { data } = await http.get<PaginatedLaravelResponse<RbacPermission>>('/api/permissions', {
    params,
    signal,
  })
  return data
}

export async function fetchPermissionDetail(
  permissionId: number,
  signal?: AbortSignal,
): Promise<RbacPermissionDetail> {
  const { data } = await http.get<RbacPermissionDetail>(`/api/permissions/${permissionId}`, {
    signal,
  })
  return data
}

export async function registerUser(payload: RegisterUserPayload): Promise<RegisteredUserResponse> {
  const { data } = await http.post<RegisteredUserResponse>('/api/register', payload)
  return data
}
