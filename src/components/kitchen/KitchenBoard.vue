
<script setup lang="ts">
import type { KitchenOrder } from '@/types/kitchen'
import OrderCard from './OrderCard.vue'

defineProps<{
  orders: KitchenOrder[]
}>()

const emit = defineEmits<{
  accept: [id: number]
  complete: [id: number]
}>()

function slotStyle(index: number) {
  return {
    gridColumn: String((index % 3) + 1),
    gridRow: String(Math.floor(index / 3) + 1),
  }
}
</script>


<template>
  <section class="kds-board" aria-label="Papan pesanan dapur">
    <p v-if="orders.length === 0" class="kds-empty">
      Tidak ada pesanan saat ini
    </p>

    <OrderCard
      v-for="(order, index) in orders"
      :key="order.id"
      :order="order"
      :style="slotStyle(index)"
      @accept="emit('accept', $event)"
      @complete="emit('complete', $event)"
    />
  </section>
</template>

