
import { apiRequest } from '@/services/api'
import type {
  KitchenOrdersResponse,
  KitchenStatusResponse,
} from '@/types/kitchenApi'

export function getKitchenOrders() {
  return apiRequest<KitchenOrdersResponse>('/api/kitchen/orders')
}

export function acceptKitchenOrder(id: number) {
  return apiRequest<KitchenStatusResponse>(
    `/api/kitchen/orders/${id}/accept`,
    { method: 'POST' },
  )
}

export function completeKitchenOrder(id: number) {
  return apiRequest<KitchenStatusResponse>(
    `/api/kitchen/orders/${id}/ready`,
    { method: 'POST' },
  )
}
