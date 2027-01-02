import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { ReportPeriod } from '@/lib/format'

const OPTIONS: readonly { id: ReportPeriod['period']; label: string }[] = [
  { id: 'today', label: 'Hari ini' },
  { id: '7days', label: '7 hari' },
  { id: 'this_month', label: 'Bulan ini' },
  { id: 'custom', label: 'Custom' },
]

interface PeriodFilterProps {
  value: ReportPeriod
  onChange: (value: ReportPeriod) => void
  label: string
}

/** Pilihan periode laporan. Rentang custom baru diterapkan kalau kedua tanggalnya valid. */
export function PeriodFilter({ value, onChange, label }: PeriodFilterProps) {
  const [showCustom, setShowCustom] = useState(value.period === 'custom')
  const [startDate, setStartDate] = useState(value.start_date ?? '')
  const [endDate, setEndDate] = useState(value.end_date ?? '')
  const [error, setError] = useState<string | null>(null)

  const active = showCustom ? 'custom' : value.period

  const handleApply = (event: React.FormEvent) => {
    event.preventDefault()
    if (!startDate || !endDate) {
      setError('Isi tanggal awal dan tanggal akhir.')
    } else if (endDate < startDate) {
      setError('Tanggal akhir harus setelah atau sama dengan tanggal awal.')
    } else {
      setError(null)
      onChange({ period: 'custom', start_date: startDate, end_date: endDate })
    }
  }

  return (
    <div className="flex flex-col items-end gap-1.5">
      <div
        role="group"
        aria-label={label}
        className="inline-flex items-center rounded-lg border border-border bg-card p-1"
      >
        {OPTIONS.map((option) => (
          <button
            key={option.id}
            type="button"
            onClick={() => {
              setError(null)
              setShowCustom(option.id === 'custom')
              if (option.id !== 'custom') onChange({ period: option.id })
            }}
            aria-pressed={option.id === active}
            className={
              option.id === active
                ? 'cursor-pointer rounded-md bg-primary px-3 py-1 text-xs font-medium text-primary-foreground transition-colors'
                : 'cursor-pointer rounded-md px-3 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground'
            }
          >
            {option.label}
          </button>
        ))}
      </div>
      {showCustom ? (
        <form onSubmit={handleApply} noValidate className="flex flex-wrap items-center gap-1.5">
          <Input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            aria-label="Tanggal awal"
            className="h-8 w-36 bg-card text-xs"
          />
          <Input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            aria-label="Tanggal akhir"
            className="h-8 w-36 bg-card text-xs"
          />
          <Button type="submit" size="sm" variant="outline" className="h-8 cursor-pointer text-xs">
            Terapkan
          </Button>
        </form>
      ) : null}
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  )
}
