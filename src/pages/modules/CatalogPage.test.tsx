// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { updateCategory } from '@/lib/adminApi'
import { fetchCategories, fetchProducts } from '@/lib/kasirApi'
import CatalogPage from './CatalogPage'

vi.mock('@/lib/adminApi', () => ({
  createCategory: vi.fn(),
  createProduct: vi.fn(),
  deleteCategory: vi.fn(),
  deleteProduct: vi.fn(),
  fetchIngredients: vi.fn(() => Promise.resolve({ data: [] })),
  fetchProductDetail: vi.fn(),
  syncProductRecipes: vi.fn(),
  updateCategory: vi.fn(),
  updateProduct: vi.fn(),
}))

vi.mock('@/lib/dashboardApi', () => ({ isRequestCanceled: () => false }))

vi.mock('@/lib/kasirApi', () => ({
  extractApiErrorMessage: (_err: unknown, fallback: string) => fallback,
  fetchCategories: vi.fn(),
  fetchProducts: vi.fn(),
}))

describe('CatalogPage, ubah kategori', () => {
  beforeEach(() => {
    vi.mocked(fetchCategories).mockResolvedValue([{ id: 1, name: 'Makanan' }] as never)
    vi.mocked(fetchProducts).mockResolvedValue({ data: [], meta: {} } as never)
  })
  afterEach(cleanup)

  it('menampilkan pesan bila nama dikosongkan dan tidak menyimpan', async () => {
    render(
      <MemoryRouter initialEntries={['/?tab=categories']}>
        <CatalogPage />
      </MemoryRouter>,
    )
    await screen.findByText('Makanan')
    fireEvent.click(screen.getByRole('button', { name: /ubah|edit/i }))
    fireEvent.change(screen.getByDisplayValue('Makanan'), { target: { value: '   ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Simpan' }))

    expect(await screen.findByText('Nama kategori wajib diisi.')).toBeTruthy()
    expect(updateCategory).not.toHaveBeenCalled()
  })
})
