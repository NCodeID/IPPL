
import type { KitchenOrder } from '@/types/kitchen'
import type { KitchenApiOrder } from '@/types/kitchenApi'

export function mapKitchenOrder(order: KitchenApiOrder): KitchenOrder {
  const isDineIn = order.order_type === 'dine_in'

  return {
    id: order.id,
    orderNumber: order.order_number,
    displayName: isDineIn && order.table
      ? `Meja ${String(order.table.number).padStart(2, '0')} - ${order.customer_name}`
      : order.customer_name,
    serviceType: order.order_type,
    status: order.status,
    orderedAt: order.created_at,
    orderedAtLabel: new Date(order.created_at).toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
    }),
    items: order.items.map((item, index) => ({
      id: index + 1,
      menuName: item.product.name,
      quantity: item.quantity,
      modifiers: [],
    })),
    customerNote: order.note ?? undefined,
    tags: [],
  }
}
