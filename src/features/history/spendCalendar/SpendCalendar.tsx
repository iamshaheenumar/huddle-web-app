'use client'

import { CURRENCY, MONTHS } from '@/lib/constants'
import { fmt } from '@/lib/format'
import { todayDate } from '@/features/dashboard/dates'
import { usePeriodDailySpend } from '../queries'

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S']
const pad = (n: number) => String(n).padStart(2, '0')

// Tints of the primary colour, mixed into the card so they work in dark mode too.
const SHADES = [
  'var(--subtle)',
  'color-mix(in srgb, var(--primary) 18%, var(--card))',
  'color-mix(in srgb, var(--primary) 38%, var(--card))',
  'color-mix(in srgb, var(--primary) 62%, var(--card))',
  'var(--primary)',
]

// The month as a calendar, each day shaded by what was spent. A day with spend
// jumps to its transactions below.
export default function SpendCalendar({ period }: { period?: string }) {
  const data = usePeriodDailySpend(period)
  if (!data) return null
  const { period: p, byDate } = data
  const today = todayDate()
  const prefix = `${p.year}-${pad(p.month)}`
  const daysInMonth = new Date(Date.UTC(p.year, p.month, 0)).getUTCDate()
  // Monday first.
  const lead = (new Date(Date.UTC(p.year, p.month - 1, 1)).getUTCDay() + 6) % 7
  const max = Math.max(0, ...byDate.values())
  const total = [...byDate.values()].reduce((s, v) => s + v, 0)
  const busiest = [...byDate.entries()].reduce<{ day: number; amount: number } | null>(
    (best, [date, amount]) => (!best || amount > best.amount ? { day: Number(date.slice(8)), amount } : best), null)

  const cells = Array.from({ length: daysInMonth }, (_, i) => {
    const day = i + 1
    const date = `${prefix}-${pad(day)}`
    const spent = byDate.get(date) ?? 0
    const level = spent <= 0 || max <= 0 ? 0 : Math.max(1, Math.ceil((spent / max) * 4))
    return { day, date, spent, level, future: date > today, isToday: date === today }
  })

  return (
    <section aria-labelledby="spend-calendar" className="mx-5 mt-4 rounded-[22px] p-4" style={{ background: 'var(--card)', border: '1px solid var(--hairline)' }}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="spend-calendar" className="text-body font-extrabold" style={{ color: 'var(--ink)' }}>Daily spend</h2>
        <span className="text-meta font-semibold tabular-nums truncate" style={{ color: 'var(--muted)' }}>
          {busiest ? `Busiest: ${busiest.day} ${MONTHS[p.month - 1].slice(0, 3)} · ${fmt(busiest.amount)}` : `Nothing spent in ${MONTHS[p.month - 1]}`}
        </span>
      </div>
      <div className="grid grid-cols-7 gap-1.5 mt-3 text-label font-bold text-center" style={{ color: 'var(--muted)' }} aria-hidden="true">
        {WEEKDAYS.map((d, i) => <span key={i}>{d}</span>)}
      </div>
      <div className="grid grid-cols-7 gap-1.5 mt-1.5">
        {Array.from({ length: lead }, (_, i) => <span key={`lead-${i}`} aria-hidden="true" />)}
        {cells.map(c => {
          const style: React.CSSProperties = c.future
            ? { border: '1px dashed var(--line)', color: 'var(--icon-subtle)' }
            : { background: SHADES[c.level], color: c.level === 4 ? '#fff' : 'var(--ink)' }
          if (c.isToday) style.boxShadow = 'inset 0 0 0 2px var(--ink)'
          const label = `${c.day} ${MONTHS[p.month - 1]}${c.future ? '' : `, ${CURRENCY} ${fmt(c.spent)} spent`}`
          const className = 'h-9 rounded-[9px] flex items-center justify-center text-meta font-bold tabular-nums'
          return c.spent > 0
            ? <a key={c.date} href={`#day-${c.date}`} aria-label={label} className={className} style={style}>{c.day}</a>
            : <span key={c.date} aria-label={label} className={className} style={style}>{c.day}</span>
        })}
      </div>
      <div className="flex items-center justify-between mt-3 text-label font-semibold" style={{ color: 'var(--muted)' }}>
        <span className="tabular-nums">{CURRENCY} {fmt(total)} spent</span>
        <span className="flex items-center gap-1" aria-hidden="true">
          Less
          {SHADES.map((s, i) => <span key={i} className="rounded-[3px]" style={{ width: 11, height: 11, background: s }} />)}
          More
        </span>
      </div>
    </section>
  )
}
