// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchCashierCheckout } from '@/lib/dashboardApi'
import { initiateOrderQris, payOrderCash, reconcileOrderQris } from '@/lib/kasirApi'
import { KasirCheckoutTab } from './KasirCheckoutTab'

vi.mock('@/lib/dashboardApi', () => ({
  fetchCashierCheckout: vi.fn(),
  isRequestCanceled: () => false,
}))

vi.mock('@/lib/kasirApi', () => ({
  extractApiErrorMessage: (_err: unknown, fallback: string) => fallback,
  fetchOrderDetail: vi.fn(() => new Promise(() => {})),
  fetchOrderPaymentStatus: vi.fn(),
  initiateOrderQris: vi.fn(),
  payOrderCash: vi.fn(),
  reconcileOrderQris: vi.fn(),
}))

const order = {
  id: 7,
  order_number: 'ORD-UJI',
  customer_name: 'Andi',
  order_type: 'takeaway',
  status: 'served',
  table: null,
  created_at: null,
  bill_preview: { subtotal: 160000, discount: 0, service_charge: 8000, tax: 16800, total: 184800 },
  payment_in_progress: false,
  can_initiate_payment: true,
}

const group = { count: 1, preview_total: 184800 }
const list = (data: unknown[]) =>
  ({
    view: 'served',
    summary: { all_unpaid: group, served: group, ready_to_initiate: group },
    data,
    meta: {},
  }) as never

const result = (method: 'cash' | 'qris', status: string) =>
  ({
    payment: {
      id: 1,
      reference: 'REF-1',
      method,
      status,
      amount: 184800,
      tendered_amount: 200000,
      change_amount: 15200,
    },
    order: { id: 7, order_number: 'ORD-UJI', status: 'completed' },
    checkout: null,
  }) as never

function renderTab() {
  render(
    <KasirCheckoutTab
      refreshTick={0}
      initialSelectedOrderId={null}
      onClearInitialOrder={vi.fn()}
      onOpenOrderDetail={vi.fn()}
      onOpenReceipt={vi.fn()}
      onLoadingChange={vi.fn()}
    />,
  )
}

beforeEach(() => {
  // Setelah lunas, pesanan hilang dari daftar pada pemuatan berikutnya.
  vi.mocked(fetchCashierCheckout)
    .mockReset()
    .mockResolvedValueOnce(list([order]))
    .mockResolvedValue(list([]))
})
afterEach(cleanup)

describe('checkout kasir', () => {
  it('uang kurang membuat tombol bayar mati', async () => {
    renderTab()
    const input = await screen.findByLabelText('Uang diterima (Rp)')
    fireEvent.change(input, { target: { value: '184799' } })

    const button = screen.getByRole('button', { name: 'Selesaikan pembayaran tunai' })
    expect((button as HTMLButtonElement).disabled).toBe(true)
    expect(payOrderCash).not.toHaveBeenCalled()
  })

  it('pembayaran tunai menampilkan konfirmasi dan kembalian', async () => {
    vi.mocked(payOrderCash).mockResolvedValue(result('cash', 'success'))
    renderTab()
    const input = await screen.findByLabelText('Uang diterima (Rp)')
    fireEvent.change(input, { target: { value: '200000' } })
    fireEvent.click(screen.getByRole('button', { name: 'Selesaikan pembayaran tunai' }))

    expect(await screen.findByText(/Pembayaran Tunai Berhasil/)).toBeTruthy()
    expect(document.body.textContent).toContain('15.200')
    expect(payOrderCash).toHaveBeenCalledWith(7, 200000)
  })

  it('konfirmasi QRIS tetap tampil setelah pesanan hilang dari daftar', async () => {
    vi.mocked(initiateOrderQris).mockResolvedValue(result('qris', 'pending'))
    vi.mocked(reconcileOrderQris).mockResolvedValue(result('qris', 'success'))
    renderTab()
    await screen.findByLabelText('Uang diterima (Rp)')
    fireEvent.click(screen.getByRole('button', { name: 'QRIS' }))
    fireEvent.click(screen.getByRole('button', { name: 'Buat kode pembayaran QRIS' }))
    fireEvent.click(await screen.findByRole('button', { name: /Rekonsiliasi Status/ }))

    expect(await screen.findByText('Belum ada pesanan berstatus Siap Bayar')).toBeTruthy()
    expect(screen.getByText(/Pembayaran QRIS Berhasil/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Lihat & Cetak Struk' })).toBeTruthy()
  })
})
