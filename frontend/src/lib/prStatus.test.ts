import { describe, expect, it } from 'vitest'
import { getPrStatusMeta } from './prStatus'

describe('getPrStatusMeta', () => {
  // Semua nilai enum kolom purchase_requests.status di backend
  it.each(['pending', 'approved', 'rejected', 'funds_released', 'pending_settlement', 'completed'])(
    'punya label Indonesia untuk status %s',
    (status) => {
      const meta = getPrStatusMeta(status)
      expect(meta.label).not.toBe(status)
      expect(meta.variant).toBeTruthy()
    },
  )

  it('tidak crash untuk status yang belum dikenal', () => {
    expect(getPrStatusMeta('arsip')).toEqual({ label: 'arsip', variant: 'neutral' })
  })
})
