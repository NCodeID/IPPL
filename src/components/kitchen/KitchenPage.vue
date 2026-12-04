
<script setup lang="ts">
import { useKitchenBoard } from '@/composables/useKitchenBoard'
import KitchenBoard from './KitchenBoard.vue'
import KitchenSidebar from './KitchenSidebar.vue'
import KitchenTopbar from './KitchenTopbar.vue'

const {
  visibleOrders,
  isConnected,
  acceptOrder,
  completeOrder,
  isLoading,
  error,
  refreshOrders,
} = useKitchenBoard()
</script>

<template>
  <div class="kds-stage">
    <div class="kds-frame">
      <KitchenSidebar :is-connected="isConnected" :is-loading="isLoading" />

      <div class="kds-main">
        <KitchenTopbar />

        <div v-if="error" class="kds-api-error" role="alert">
          <span>{{ error }}</span>
          <button type="button" @click="refreshOrders">
            Coba Lagi
          </button>
        </div>

        <p v-if="isLoading" class="kds-api-loading">
          Memuat pesanan...
        </p>

        <KitchenBoard
          v-else
          :orders="visibleOrders"
          @accept="acceptOrder"
          @complete="completeOrder"
        />
      </div>
    </div>
  </div>
</template>
