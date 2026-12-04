
export interface KitchenApiOrderItem {
  product: {
    id: number
    name: string
  }
  quantity: number
}

export interface KitchenApiOrder {
  id: number
  order_number: string
  customer_name: string
  order_type: 'dine_in' | 'takeaway'
  status: 'pending' | 'cooking'
  created_at: string
  note: string | null
  chef_id: number | null
  table: {
    id: number
    number: number
  } | null
  items: KitchenApiOrderItem[]
}

export interface KitchenOrdersResponse {
  counts: {
    total: number
    by_status: {
      pending: number
      cooking: number
    }
  }
  data: KitchenApiOrder[]
}

export interface KitchenStatusResponse {
  data: {
    id: number
    status: 'cooking' | 'ready'
    chef_id: number | null
  }
}
