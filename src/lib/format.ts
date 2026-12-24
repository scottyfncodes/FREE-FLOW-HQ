export const usd = (n: number | null | undefined, cents = true) =>
  n === null || n === undefined ? '—' : n.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 })
/** A price ready to edit: 2.4 reads as 2.40, and fractions of a cent are kept. */
export const amount = (n: number | null | undefined) => (n === null || n === undefined ? '' : /\.\d{3,}$/.test(String(n)) ? String(n) : n.toFixed(2))
/** Whole dollars unless there are cents worth showing. */
export const usdShort = (n: number) => usd(n, !Number.isInteger(n))
export const num = (n: number | null | undefined, digits = 2) => (n === null || n === undefined ? '—' : n.toLocaleString('en-US', { maximumFractionDigits: digits }))
export const pct = (n: number | null | undefined) => (n === null || n === undefined ? '—' : `${num(n, 1)}%`)
export const today = (tz: string, at = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at)
export const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10)
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400000)
const f = (d: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...o }).format(new Date(`${d}T12:00:00Z`))
export const date = (d: string | null | undefined) => (d ? f(d, { month: 'short', day: 'numeric', year: 'numeric' }) : '—')
export const shortDate = (d: string) => f(d, { weekday: 'short', month: 'short', day: 'numeric' })
export const longDate = (d: string) => f(d, { weekday: 'long', month: 'long', day: 'numeric' })
export const month = (d: string) => f(d, { month: 'short' })
export const time = (t: string | null) => { if (!t) return ''; const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'AM' : 'PM'}` }
export const stamp = (at: Date | string, tz: string) => new Intl.DateTimeFormat('en-US', { timeZone: tz, month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(at))
export const dayOf = (at: Date | string, tz: string) => today(tz, new Date(at))
export function relative(d: string, now: string) {
  const n = daysBetween(now, d)
  return n === 0 ? 'today' : n === 1 ? 'tomorrow' : n === -1 ? 'yesterday' : n < 0 ? `${-n} days ago` : n < 7 ? `in ${n} days` : `on ${date(d)}`
}
export const phone = (p: string | null) => { const d = (p ?? '').replace(/\D/g, '').replace(/^1(?=\d{10}$)/, ''); return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : p ?? '' }
export const tel = (p: string) => p.replace(/[^\d+]/g, '')
export const address = (p: { street?: string | null; city?: string | null; state?: string | null; zip?: string | null } | null | undefined) =>
  !p?.street ? '' : [p.street, [p.city, [p.state, p.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ')].filter(Boolean).join(', ')
export const mapUrl = (a: string) => `https://maps.apple.com/?q=${encodeURIComponent(a)}`
export const first = (name: string) => name.trim().split(/\s+/)[0]
export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`
