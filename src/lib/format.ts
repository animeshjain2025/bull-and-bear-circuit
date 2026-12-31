export const fmt = (n: number, d = 0): string =>
  n.toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d })

export const inr = (n: number, d = 0): string => (n < 0 ? '-' : '') + '₹' + fmt(Math.abs(n), d)

export const pct = (n: number, d = 1): string => (n > 0 ? '+' : '') + n.toFixed(d) + '%'

export const dstr = (date: string): string =>
  new Date(date + 'T00:00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })

export const dshort = (date: string): string =>
  new Date(date + 'T00:00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })

export const todayStr = (): string => {
  const d = new Date()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}
