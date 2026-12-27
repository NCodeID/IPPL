export type DashboardPeriod = 'today' | '7days' | 'this_month'

const rupiahFormatter = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
})

const numberFormatter = new Intl.NumberFormat('id-ID')

const shortDateTimeFormatter = new Intl.DateTimeFormat('id-ID', {
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
})

const shortTimeFormatter = new Intl.DateTimeFormat('id-ID', {
  hour: '2-digit',
  minute: '2-digit',
})

const todayLabelFormatter = new Intl.DateTimeFormat('id-ID', {
  weekday: 'long',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})

export function formatRupiah(amount: number): string {
  return rupiahFormatter.format(amount)
}

export function formatNumber(value: number): string {
  return numberFormatter.format(value)
}

export function formatShortDateTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return shortDateTimeFormatter.format(date)
}

export function formatShortTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return shortTimeFormatter.format(date)
}

export function formatTodayLabel(): string {
  return todayLabelFormatter.format(new Date())
}

function toLocalYmd(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/** Periode laporan: pilihan cepat, atau rentang tanggal sendiri. */
export interface ReportPeriod {
  period: DashboardPeriod | 'custom'
  start_date?: string
  end_date?: string
}

export function getPeriodRange(period: DashboardPeriod): { dateFrom: string; dateTo: string } {
  const now = new Date()
  const dateTo = toLocalYmd(now)

  if (period === 'today') {
    return { dateFrom: dateTo, dateTo }
  }

  if (period === '7days') {
    const start = new Date(now)
    start.setDate(start.getDate() - 6)
    return { dateFrom: toLocalYmd(start), dateTo }
  }

  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1)
  return { dateFrom: toLocalYmd(startOfMonth), dateTo }
}
