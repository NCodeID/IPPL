// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchCashierCheckout } from '@/lib/dashboardApi'
import OrdersPage from './OrdersPage'

vi.mock('@/hooks/useUrlTab', () => ({
  useUrlTab: () => ['monitor', vi.fn()],
}))

vi.mock('@/lib/dashboardApi', () => ({
  fetchCashierCheckout: vi.fn(),
  fetchOrderMonitor: vi.fn(),
  fetchTables: vi.fn(),
  isRequestCanceled: () => false,
}))

vi.mock('@/lib/adminApi', () => ({
  createTable: vi.fn(),
  deleteTable: vi.fn(),
  updateTable: vi.fn(),
}))

vi.mock('@/components/kasir/OrderDetailModal', () => ({
  OrderDetailModal: () => null,
}))

const group = { count: 0, preview_total: 0 }
const emptyCheckout = {
  view: 'all_unpaid',
  summary: { all_unpaid: group, served: group, ready_to_initiate: group },
  data: [],
  meta: {},
}

beforeEach(() => {
  vi.useFakeTimers()
  Object.defineProperty(document, 'hidden', { configurable: true, value: false })
  vi.mocked(fetchCashierCheckout).mockReset().mockResolvedValue(emptyCheckout as never)
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  Object.defineProperty(document, 'hidden', { configurable: true, value: false })
})

describe('sinkronisasi otomatis monitor pesanan admin', () => {
  it('memuat ulang monitor setiap 15 detik', async () => {
    render(<OrdersPage />)
    await act(async () => {
      await Promise.resolve()
    })
    expect(fetchCashierCheckout).toHaveBeenCalledTimes(1)

    await act(async () => {
      vi.advanceTimersByTime(15_000)
      await Promise.resolve()
    })
    expect(fetchCashierCheckout).toHaveBeenCalledTimes(2)
  })

  it('melewati pembaruan saat tab browser tersembunyi', async () => {
    render(<OrdersPage />)
    await act(async () => {
      await Promise.resolve()
    })
    Object.defineProperty(document, 'hidden', { configurable: true, value: true })

    await act(async () => {
      vi.advanceTimersByTime(15_000)
      await Promise.resolve()
    })
    expect(fetchCashierCheckout).toHaveBeenCalledTimes(1)
  })
})
