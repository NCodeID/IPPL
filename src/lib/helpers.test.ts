import { afterEach, describe, expect, it, vi } from 'vitest'
import { formatRupiah, formatShortTime, getPeriodRange } from './format'
import { canAccess } from './rbac'
import { getOrderStatusMeta } from './orderStatus'
import { matchesSearch } from './search'
import { safeExternalUrl } from './url'
import type { AuthUser } from './auth'

afterEach(() => vi.useRealTimers())

describe('periode laporan', () => {
  it.each([
    ['today', '2026-03-02'],
    ['7days', '2026-02-24'],
    ['this_month', '2026-03-01'],
  ] as const)('%s dimulai dari %s', (period, dateFrom) => {
    vi.useFakeTimers({ now: new Date(2026, 2, 2, 10) })
    expect(getPeriodRange(period)).toEqual({ dateFrom, dateTo: '2026-03-02' })
  })
})

describe('format', () => {
  it('menulis rupiah tanpa desimal', () => {
    expect(formatRupiah(184800).replace(/\s/g, ' ')).toBe('Rp 184.800')
  })

  it.each([null, undefined, '', 'bukan tanggal'])('waktu %s ditampilkan sebagai strip', (value) => {
    expect(formatShortTime(value)).toBe('—')
  })
})

describe('pencarian', () => {
  it('mengabaikan huruf besar/kecil dan spasi di ujung', () => {
    expect(matchesSearch('  BUDI ', 'ORD-1', 'Budi Santoso')).toBe(true)
  })

  it('kata kosong cocok dengan semua data', () => {
    expect(matchesSearch('', null)).toBe(true)
  })

  it('tidak cocok kalau tidak ada nilai yang memuat kata itu', () => {
    expect(matchesSearch('sari', 'ORD-1', null, undefined)).toBe(false)
  })
})

describe('tautan luar', () => {
  it('menerima https', () => {
    expect(safeExternalUrl('https://app.sandbox.midtrans.com/x')).toBe(
      'https://app.sandbox.midtrans.com/x',
    )
  })

  it.each(['javascript:alert(1)', 'data:text/html,x', 'bukan url', '', null])(
    'menolak %s',
    (value) => {
      expect(safeExternalUrl(value)).toBeNull()
    },
  )
})

describe('hak akses di UI', () => {
  const user = {
    role: { name: 'kasir', permissions: [{ name: 'manage_orders' }] },
  } as unknown as AuthUser

  it('menolak pengguna yang belum login', () => {
    expect(canAccess(null, {})).toBe(false)
  })

  it('memeriksa role dan permission', () => {
    expect(canAccess(user, { roles: ['kasir'], permissions: ['manage_orders'] })).toBe(true)
    expect(canAccess(user, { roles: ['admin'] })).toBe(false)
    expect(canAccess(user, { permissions: ['manage_users'] })).toBe(false)
  })

  it('bisa mewajibkan semua permission', () => {
    const rule = { permissions: ['manage_orders', 'manage_users'] } as const
    expect(canAccess(user, rule)).toBe(true)
    expect(canAccess(user, { ...rule, requireAllPermissions: true })).toBe(false)
  })
})

describe('label status pesanan', () => {
  it('berbahasa Indonesia, dan status asing tidak membuat crash', () => {
    expect(getOrderStatusMeta('served').label).toBe('Siap bayar')
    expect(getOrderStatusMeta('arsip')).toEqual({ label: 'arsip', variant: 'neutral' })
  })
})
