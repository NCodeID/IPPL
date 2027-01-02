// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchMenuRecommendation, type CatalogProduct } from '@/lib/kasirApi'
import { MenuSuggestion } from './MenuSuggestion'

vi.mock('@/lib/kasirApi', () => ({ fetchMenuRecommendation: vi.fn() }))

const esTeh: CatalogProduct = {
  id: 4,
  name: 'Es Teh Manis',
  description: null,
  price: 5000,
  image_url: null,
  category: { id: 2, name: 'Beverage' },
  is_available: true,
  is_orderable: true,
  unavailable_reason: null,
}

const saran = {
  product: esTeh,
  basis: { id: 1, name: 'Nasi Goreng' },
  confidence: 0.7512,
  support: 0.2,
  lift: 2,
}

beforeEach(() => {
  vi.mocked(fetchMenuRecommendation).mockReset().mockResolvedValue(saran)
})
afterEach(cleanup)

const judul = /Sering dibeli bersama: Es Teh Manis \(75%\)/

describe('MenuSuggestion', () => {
  it('menampilkan satu saran beserta persentasenya lalu bisa ditambahkan', async () => {
    const onAdd = vi.fn()
    render(<MenuSuggestion productIds={[1]} onAdd={onAdd} />)

    expect(await screen.findByText(judul)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Tambah saran Es Teh Manis' }))

    expect(onAdd).toHaveBeenCalledWith(esTeh)
  })

  it('tombol tidak mengirim form pesanan', async () => {
    const onSubmit = vi.fn()
    render(
      <form onSubmit={onSubmit}>
        <MenuSuggestion productIds={[1]} onAdd={vi.fn()} />
      </form>,
    )

    fireEvent.click(await screen.findByRole('button', { name: 'Tambah saran Es Teh Manis' }))
    fireEvent.click(screen.getByRole('button', { name: 'Abaikan saran' }))

    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('saran yang diabaikan tidak muncul lagi walau isi pesanan berubah', async () => {
    const { rerender } = render(<MenuSuggestion productIds={[1]} onAdd={vi.fn()} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Abaikan saran' }))
    expect(screen.queryByText(judul)).toBeNull()

    rerender(<MenuSuggestion productIds={[1, 2]} onAdd={vi.fn()} />)
    await vi.waitFor(() => expect(fetchMenuRecommendation).toHaveBeenCalledTimes(2))

    expect(screen.queryByText(judul)).toBeNull()
  })

  it('hanya meminta ulang bila kumpulan menu berubah, bukan urutannya', async () => {
    const { rerender } = render(<MenuSuggestion productIds={[2, 1]} onAdd={vi.fn()} />)
    await screen.findByText(judul)

    rerender(<MenuSuggestion productIds={[1, 2]} onAdd={vi.fn()} />)

    expect(fetchMenuRecommendation).toHaveBeenCalledTimes(1)
    expect(vi.mocked(fetchMenuRecommendation).mock.calls[0][0]).toEqual([1, 2])
  })

  it('tidak menyarankan menu yang sudah ada di pesanan', async () => {
    render(<MenuSuggestion productIds={[1, 4]} onAdd={vi.fn()} />)
    await vi.waitFor(() => expect(fetchMenuRecommendation).toHaveBeenCalled())
    await Promise.resolve()

    expect(screen.queryByText(judul)).toBeNull()
  })

  it('tidak menampilkan apa pun bila tidak ada saran', async () => {
    vi.mocked(fetchMenuRecommendation).mockResolvedValue(null)
    const { container } = render(<MenuSuggestion productIds={[1]} onAdd={vi.fn()} />)
    await vi.waitFor(() => expect(fetchMenuRecommendation).toHaveBeenCalled())
    await Promise.resolve()

    expect(container.textContent).toBe('')
  })

  it('tidak menampilkan apa pun bila permintaan gagal', async () => {
    vi.mocked(fetchMenuRecommendation).mockRejectedValue(new Error('putus'))
    const { container } = render(<MenuSuggestion productIds={[1]} onAdd={vi.fn()} />)
    await vi.waitFor(() => expect(fetchMenuRecommendation).toHaveBeenCalled())
    await Promise.resolve()

    expect(container.textContent).toBe('')
  })
})
