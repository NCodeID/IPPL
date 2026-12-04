
import { computed, onMounted, ref } from 'vue'
import type { KitchenOrder } from '@/types/kitchen'
import {
  getKitchenOrders,
  acceptKitchenOrder,
  completeKitchenOrder,
} from '@/services/kitchenService'
import { mapKitchenOrder } from '@/services/kitchenMapper'

export function useKitchenBoard() {
  const orders = ref<KitchenOrder[]>([])
  const isLoading = ref(false)
  const isConnected = ref(false)
  const error = ref<string | null>(null)

  const visibleOrders = computed(() =>
    orders.value.filter((order) => order.status !== 'ready'),
  )

  async function refreshOrders() {
    isLoading.value = true
    error.value = null

    try {
      const response = await getKitchenOrders()
      orders.value = response.data.map(mapKitchenOrder)
      isConnected.value = true
    } catch (err) {
      isConnected.value = false
      orders.value = []
      error.value =
        err instanceof Error ? err.message : 'Gagal memuat pesanan'
    } finally {
      isLoading.value = false
    }
  }

  async function acceptOrder(id: number) {
    const order = orders.value.find((entry) => entry.id === id)

    if (!order || order.status !== 'pending') return

    error.value = null

    try {
      await acceptKitchenOrder(id)
      order.status = 'cooking'
    } catch (err) {
      error.value =
        err instanceof Error ? err.message : 'Gagal menerima pesanan'
    }
  }

  async function completeOrder(id: number) {
    const order = orders.value.find((entry) => entry.id === id)

    if (!order || order.status !== 'cooking') return

    error.value = null

    try {
      await completeKitchenOrder(id)
      order.status = 'ready'
    } catch (err) {
      error.value =
        err instanceof Error ? err.message : 'Gagal menyelesaikan pesanan'
    }
  }

  onMounted(() => {
    void refreshOrders()
  })

  return {
    orders,
    visibleOrders,
    isLoading,
    error,
    isConnected,
    refreshOrders,
    acceptOrder,
    completeOrder,
  }
}
