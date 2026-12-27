import { AxiosError, type AxiosResponse } from 'axios'
import { describe, expect, it } from 'vitest'
import { loginSchema, parseLoginApiError } from './auth'
import { orderFormSchema } from './kasir'

const firstError = (result: { success: boolean; error?: { issues: { message: string }[] } }) =>
  result.success ? null : result.error?.issues[0].message

describe('form login', () => {
  it.each([
    ['', 'rahasia', 'Email wajib diisi.'],
    ['bukan-email', 'rahasia', 'Format email tidak valid. Contoh: contoh@pos.com'],
    ['kasir@pos.com', '', 'Password wajib diisi.'],
    ['kasir@pos.com', 'a'.repeat(129), 'Password maksimal 128 karakter.'],
  ])('email "%s" ditolak dengan pesan yang sesuai', (email, password, message) => {
    expect(firstError(loginSchema.safeParse({ email, password }))).toBe(message)
  })

  it('menerima password tepat 128 karakter', () => {
    const result = loginSchema.safeParse({ email: 'kasir@pos.com', password: 'a'.repeat(128) })
    expect(result.success).toBe(true)
  })
})

describe('pesan gagal login', () => {
  const error = (status: number, data: unknown = {}) =>
    new AxiosError('gagal', 'ERR', undefined, null, { status, data } as AxiosResponse)

  it('server tidak bisa dihubungi', () => {
    expect(parseLoginApiError(new Error('x')).rootError).toMatch(/Tidak dapat terhubung/)
  })

  it('akun nonaktif memakai pesan dari server', () => {
    const parsed = parseLoginApiError(error(403, { message: 'Akun tidak dapat dipakai.' }))
    expect(parsed.rootError).toBe('Akun tidak dapat dipakai.')
  })

  it('terlalu banyak percobaan', () => {
    expect(parseLoginApiError(error(429)).rootError).toMatch(/Terlalu banyak percobaan/)
  })

  it('kesalahan isian ditempel ke kolomnya', () => {
    const parsed = parseLoginApiError(error(422, { errors: { email: ['Email salah.'] } }))
    expect(parsed.fieldErrors).toEqual({ email: 'Email salah.' })
  })
})

describe('form pesanan', () => {
  const order = { customerName: 'Andi', note: '', items: [{ productId: 1, quantity: 1 }] }

  it('menerima batas bawah dan atas', () => {
    expect(orderFormSchema.safeParse(order).success).toBe(true)
    const max = {
      customerName: 'a'.repeat(80),
      note: 'a'.repeat(500),
      items: [{ productId: 1, quantity: 99 }],
    }
    expect(orderFormSchema.safeParse(max).success).toBe(true)
  })

  it.each([
    ['nama hanya spasi', { customerName: '   ' }],
    ['nama 81 karakter', { customerName: 'a'.repeat(81) }],
    ['catatan 501 karakter', { note: 'a'.repeat(501) }],
    ['keranjang kosong', { items: [] }],
    ['jumlah 0', { items: [{ productId: 1, quantity: 0 }] }],
    ['jumlah 100', { items: [{ productId: 1, quantity: 100 }] }],
  ])('menolak %s', (_nama, change) => {
    expect(orderFormSchema.safeParse({ ...order, ...change }).success).toBe(false)
  })
})
