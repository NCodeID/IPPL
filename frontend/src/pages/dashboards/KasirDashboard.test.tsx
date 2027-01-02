// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import KasirDashboard from './KasirDashboard'

vi.mock('@/hooks/useUrlTab', () => ({
  useUrlTab: () => ['tables', vi.fn()],
}))

vi.mock('@/components/kasir/KasirTablesTab', () => ({
  KasirTablesTab: ({ refreshTick }: { refreshTick: number }) => (
    <div data-testid="tables-tick">{refreshTick}</div>
  ),
}))

vi.mock('@/components/kasir/KasirCheckoutTab', () => ({ KasirCheckoutTab: () => null }))
vi.mock('@/components/kasir/KasirHistoryTab', () => ({ KasirHistoryTab: () => null }))
vi.mock('@/components/kasir/KasirNewOrderTab', () => ({ KasirNewOrderTab: () => null }))
vi.mock('@/components/kasir/KasirOrdersTab', () => ({ KasirOrdersTab: () => null }))
vi.mock('@/components/kasir/OrderDetailModal', () => ({ OrderDetailModal: () => null }))
vi.mock('@/components/kasir/ReceiptModal', () => ({ ReceiptModal: () => null }))

beforeEach(() => {
  vi.useFakeTimers()
  Object.defineProperty(document, 'hidden', { configurable: true, value: false })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  Object.defineProperty(document, 'hidden', { configurable: true, value: false })
})

describe('sinkronisasi otomatis terminal kasir', () => {
  it('memuat ulang tab meja setiap 15 detik', () => {
    render(<KasirDashboard />)

    expect(screen.getByTestId('tables-tick').textContent).toBe('0')
    act(() => {
      vi.advanceTimersByTime(15_000)
    })
    expect(screen.getByTestId('tables-tick').textContent).toBe('1')
  })

  it('melewati pembaruan saat tab browser tersembunyi', () => {
    render(<KasirDashboard />)
    Object.defineProperty(document, 'hidden', { configurable: true, value: true })

    act(() => {
      vi.advanceTimersByTime(15_000)
    })
    expect(screen.getByTestId('tables-tick').textContent).toBe('0')
  })
})
