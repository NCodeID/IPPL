// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PeriodFilter } from './PeriodFilter'

afterEach(cleanup)

function renderFilter() {
  const onChange = vi.fn()
  render(<PeriodFilter value={{ period: 'today' }} onChange={onChange} label="Periode" />)
  return onChange
}

const apply = (start: string, end: string) => {
  fireEvent.click(screen.getByRole('button', { name: 'Custom' }))
  fireEvent.change(screen.getByLabelText('Tanggal awal'), { target: { value: start } })
  fireEvent.change(screen.getByLabelText('Tanggal akhir'), { target: { value: end } })
  fireEvent.click(screen.getByRole('button', { name: 'Terapkan' }))
}

describe('PeriodFilter', () => {
  it('pilihan cepat langsung diterapkan', () => {
    const onChange = renderFilter()
    fireEvent.click(screen.getByRole('button', { name: '7 hari' }))
    expect(onChange).toHaveBeenCalledWith({ period: '7days' })
  })

  it.each([
    ['', '2026-12-01', 'Isi tanggal awal dan tanggal akhir.'],
    ['2026-12-02', '2026-12-01', 'Tanggal akhir harus setelah atau sama dengan tanggal awal.'],
  ])('rentang "%s" s.d. "%s" ditolak', (start, end, message) => {
    const onChange = renderFilter()
    apply(start, end)
    expect(screen.getByRole('alert').textContent).toBe(message)
    expect(onChange).not.toHaveBeenCalled()
  })

  it('menerima tanggal awal sama dengan tanggal akhir', () => {
    const onChange = renderFilter()
    apply('2026-12-01', '2026-12-01')
    expect(onChange).toHaveBeenCalledWith({
      period: 'custom',
      start_date: '2026-12-01',
      end_date: '2026-12-01',
    })
  })
})
