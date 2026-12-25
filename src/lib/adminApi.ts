import type { PrStatus } from '@/lib/prStatus'
import type { PaginationMeta, TableItem } from '@/lib/dashboardApi'
import type { ReportPeriod } from '@/lib/format'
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
  status: PrStatus
  revision_requested: boolean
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
  params: ReportPeriod,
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
  revision_requested: boolean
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
  revision_requested: boolean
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

// --- Users CRUD ---

export interface ManagedUser {
  id: number
  name: string
  email: string
  role_id: number | null
  is_active: boolean
  role?: { id: number; name: string } | null
  created_at?: string | null
}

export async function fetchUsers(
  params: {
    search?: string
    role_id?: number
    is_active?: boolean
    page?: number
    per_page?: number
  },
  signal?: AbortSignal,
): Promise<PaginatedLaravelResponse<ManagedUser>> {
  const { data } = await http.get<PaginatedLaravelResponse<ManagedUser>>('/api/users', {
    params,
    signal,
  })
  return data
}

export async function updateUser(
  userId: number,
  payload: {
    name?: string
    email?: string
    role_id?: number | null
    is_active?: boolean
    password?: string
    password_confirmation?: string
  },
): Promise<ManagedUser> {
  const { data } = await http.put<{ data: ManagedUser }>(`/api/users/${userId}`, payload)
  return data.data
}

// --- Permissions CRUD ---

export async function createPermission(payload: {
  name: string
  description?: string
}): Promise<RbacPermission> {
  const { data } = await http.post<RbacPermission>('/api/permissions', {
    name: payload.name.trim(),
    ...(payload.description?.trim() ? { description: payload.description.trim() } : {}),
  })
  return data
}

export async function updatePermission(
  permissionId: number,
  payload: { name?: string; description?: string | null },
): Promise<RbacPermission> {
  const { data } = await http.put<RbacPermission>(`/api/permissions/${permissionId}`, payload)
  return data
}

export async function deletePermission(permissionId: number): Promise<{ message: string }> {
  const { data } = await http.delete<{ message: string }>(`/api/permissions/${permissionId}`)
  return data
}

// --- Categories CRUD ---

export interface ManagedCategory {
  id: number
  name: string
  is_active: boolean
}

export async function createCategory(payload: {
  name: string
  is_active?: boolean
}): Promise<ManagedCategory> {
  const { data } = await http.post<{ data: ManagedCategory }>('/api/categories', payload)
  return data.data
}

export async function updateCategory(
  categoryId: number,
  payload: { name?: string; is_active?: boolean },
): Promise<ManagedCategory> {
  const { data } = await http.put<{ data: ManagedCategory }>(
    `/api/categories/${categoryId}`,
    payload,
  )
  return data.data
}

export async function deleteCategory(categoryId: number): Promise<{ message: string }> {
  const { data } = await http.delete<{ message: string }>(`/api/categories/${categoryId}`)
  return data
}

// --- Units & Ingredients CRUD ---

export interface UnitItem {
  id: number
  code: string
  name: string
}

export interface IngredientItem {
  id: number
  name: string
  unit_id: number
  unit: UnitItem | null
  unit_cost: number
  stock: number
  is_active: boolean
}

export async function fetchUnits(signal?: AbortSignal): Promise<UnitItem[]> {
  const { data } = await http.get<{ data: UnitItem[] }>('/api/units', { signal })
  return data.data
}

export async function createUnit(payload: { code: string; name: string }) {
  const { data } = await http.post<{ message: string; data: UnitItem }>('/api/units', payload)
  return data
}

export async function updateUnit(unitId: number, payload: { code: string; name: string }) {
  const { data } = await http.put<{ message: string; data: UnitItem }>(
    `/api/units/${unitId}`,
    payload,
  )
  return data
}

export async function deleteUnit(unitId: number) {
  const { data } = await http.delete<{ message: string }>(`/api/units/${unitId}`)
  return data
}

export async function fetchIngredients(
  params: { search?: string; active_only?: boolean; page?: number; per_page?: number },
  signal?: AbortSignal,
): Promise<{ data: IngredientItem[]; meta: PaginationMeta }> {
  const { data } = await http.get<{ data: IngredientItem[]; meta: PaginationMeta }>(
    '/api/ingredients',
    { params, signal },
  )
  return data
}

export async function createIngredient(payload: {
  unit_id: number
  name: string
  unit_cost: number
  stock: number
  is_active?: boolean
}): Promise<IngredientItem> {
  const { data } = await http.post<{ data: IngredientItem }>('/api/ingredients', payload)
  return data.data
}

export async function updateIngredient(
  ingredientId: number,
  payload: {
    unit_id?: number
    name?: string
    unit_cost?: number
    stock?: number
    is_active?: boolean
  },
): Promise<IngredientItem> {
  const { data } = await http.put<{ data: IngredientItem }>(
    `/api/ingredients/${ingredientId}`,
    payload,
  )
  return data.data
}

export async function adjustIngredientStock(
  ingredientId: number,
  delta: number,
): Promise<{ message: string; data: IngredientItem }> {
  const { data } = await http.post<{ message: string; data: IngredientItem }>(
    `/api/ingredients/${ingredientId}/adjust-stock`,
    { delta },
  )
  return data
}

export async function deleteIngredient(
  ingredientId: number,
): Promise<{ message: string; deactivated: boolean }> {
  const { data } = await http.delete<{ message: string; deactivated: boolean }>(
    `/api/ingredients/${ingredientId}`,
  )
  return data
}

// --- Products & Recipes CRUD ---

export interface ProductRecipeRow {
  id: number
  ingredient_id: number
  ingredient_name: string | null
  unit_code: string | null
  quantity_required: number
}

export interface ProductDetail {
  id: number
  category_id: number
  name: string
  description: string | null
  price: number
  image_url: string | null
  is_available: boolean
  is_active: boolean
  category: { id: number; name: string } | null
  recipes: ProductRecipeRow[]
}

export async function fetchProductDetail(
  productId: number,
  signal?: AbortSignal,
): Promise<ProductDetail> {
  const { data } = await http.get<{ data: ProductDetail }>(`/api/products/${productId}`, { signal })
  return data.data
}

export async function createProduct(payload: {
  category_id: number
  name: string
  description?: string | null
  price: number
  is_available?: boolean
  recipes?: { ingredient_id: number; quantity_required: number }[]
}): Promise<ProductDetail> {
  const { data } = await http.post<{ data: ProductDetail }>('/api/products', payload)
  return data.data
}

export async function updateProduct(
  productId: number,
  payload: {
    category_id?: number
    name?: string
    description?: string | null
    price?: number
    is_available?: boolean
    is_active?: boolean
  },
): Promise<ProductDetail> {
  const { data } = await http.put<{ data: ProductDetail }>(`/api/products/${productId}`, payload)
  return data.data
}

export async function syncProductRecipes(
  productId: number,
  recipes: { ingredient_id: number; quantity_required: number }[],
): Promise<{ message: string; data: ProductDetail }> {
  const { data } = await http.put<{ message: string; data: ProductDetail }>(
    `/api/products/${productId}/recipes`,
    { recipes },
  )
  return data
}

export async function deleteProduct(
  productId: number,
): Promise<{ message: string; deactivated: boolean }> {
  const { data } = await http.delete<{ message: string; deactivated: boolean }>(
    `/api/products/${productId}`,
  )
  return data
}

// --- Gudang PR & Settlement Writes ---

export async function createPurchaseRequest(payload: {
  note?: string
  items: { ingredient_id: number; estimated_quantity: number; estimated_price: number }[]
}): Promise<{ message: string; data: { id: number; request_number: string; status: string } }> {
  const { data } = await http.post<{
    message: string
    data: { id: number; request_number: string; status: string }
  }>('/api/purchase-requests', payload)
  return data
}

export async function submitPurchaseRequestSettlement(
  prId: number,
  payload: {
    note?: string
    items: { id: number; actual_quantity: number; actual_price: number }[]
  },
): Promise<{ message: string; data: { id: number; request_number: string; status: string } }> {
  const { data } = await http.post<{
    message: string
    data: { id: number; request_number: string; status: string }
  }>(`/api/purchase-requests/${prId}/submit-settlement`, payload)
  return data
}

// --- Manual Cash Transactions ---

export interface CashCategoryItem {
  id: number
  name: string
  type: 'in' | 'out'
  is_active: boolean
}

export async function fetchCashCategories(signal?: AbortSignal): Promise<CashCategoryItem[]> {
  const { data } = await http.get<{ data: CashCategoryItem[] }>('/api/finance/categories', {
    signal,
  })
  return data.data
}

export async function createCashTransaction(payload: {
  cash_category_id: number
  amount: number
  description: string
  transacted_at?: string
}): Promise<{ message: string }> {
  const { data } = await http.post<{ message: string }>('/api/finance/transactions', payload)
  return data
}

// --- Tables CRUD ---

export async function createTable(payload: {
  number: number
  capacity: number
}): Promise<{ message: string; data: TableItem }> {
  const { data } = await http.post<{ message: string; data: TableItem }>('/api/tables', payload)
  return data
}

export async function updateTable(
  tableId: number,
  payload: { number?: number; capacity?: number; is_active?: boolean },
): Promise<{ message: string; data: TableItem }> {
  const { data } = await http.put<{ message: string; data: TableItem }>(
    `/api/tables/${tableId}`,
    payload,
  )
  return data
}

export async function deleteTable(
  tableId: number,
): Promise<{ message: string; deactivated: boolean }> {
  const { data } = await http.delete<{ message: string; deactivated: boolean }>(
    `/api/tables/${tableId}`,
  )
  return data
}
