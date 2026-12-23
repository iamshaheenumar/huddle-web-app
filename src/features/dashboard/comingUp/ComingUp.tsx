'use client'

import Link from 'next/link'
import { CURRENCY } from '@/lib/constants'
import { fmt } from '@/lib/format'
import { isIncome } from '@/lib/transactions'
import { isRunning, useRecurring, useRecurringCatchUp } from '@/features/recurring/queries'
import { todayDate } from '../dates'

const WINDOW_DAYS = 7
const MAX_ROWS = 3

const addDays = (date: string, n: number) => {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
const parts = (date: string) => {
  const d = new Date(`${date}T00:00:00Z`)
  return { mon: d.toLocaleDateString('en-AE', { month: 'short', timeZone: 'UTC' }).toUpperCase(), day: d.getUTCDate() }
}

// Home: recurring payments, income and EMIs due in the next week, in one card
// (it replaces the separate Recurring and Debts cards). Everything else is on Plan.
export default function ComingUp() {
  useRecurringCatchUp()
  const rules = useRecurring()
  if (!rules) return null
  const today = todayDate()
  const until = addDays(today, WINDOW_DAYS)
  const due = rules
    .filter(r => isRunning(r) && r.next_due_date! >= today && r.next_due_date! <= until)
    .sort((a, b) => a.next_due_date!.localeCompare(b.next_due_date!))
  if (due.length === 0) return null
  const out = due.filter(r => !isIncome(r)).reduce((s, r) => s + Number(r.amount), 0)

  return (
    <>
      <div className="flex items-baseline justify-between gap-3 px-5 pt-6">
        <span className="text-section font-extrabold" style={{ color: 'var(--ink)' }}>Coming up</span>
        <span className="text-meta font-semibold tabular-nums truncate" style={{ color: 'var(--muted)' }}>
          Next {WINDOW_DAYS} days{out > 0 ? ` · ${CURRENCY} ${fmt(out)}` : ''}
        </span>
      </div>
      <div className="mx-5 mt-3 rounded-[22px] px-4" style={{ background: 'var(--card)', border: '1px solid var(--hairline)' }}>
        {due.slice(0, MAX_ROWS).map(r => {
          const { mon, day } = parts(r.next_due_date!)
          const income = isIncome(r)
          const name = r.note || r.categories?.name || (income ? 'Income' : 'Payment')
          const detail = r.debt ? `EMI · ${CURRENCY} ${fmt(r.debt.left)} left on ${r.debt.name}` : income ? 'Recurring income' : `Recurring · ${r.categories?.name ?? 'Payment'}`
          return (
            <Link key={r.id} href={`/recurring/${r.id}`} className="flex items-center gap-3 py-3" style={{ borderBottom: '1px solid var(--hairline)' }}>
              <div className="w-10 shrink-0 text-center">
                <div className="text-label font-bold" style={{ color: 'var(--muted)' }}>{mon}</div>
                <div className="text-section font-extrabold leading-tight tabular-nums" style={{ color: 'var(--ink)' }}>{day}</div>
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-row font-bold truncate" style={{ color: 'var(--ink)' }}>{name}</div>
                <div className="text-meta font-medium truncate" style={{ color: 'var(--muted)' }}>{detail}</div>
              </div>
              <span className="text-row font-extrabold tabular-nums" style={{ color: income ? 'var(--income-text)' : 'var(--ink)' }}>
                {income ? '+' : '−'}{fmt(Number(r.amount))}
              </span>
            </Link>
          )
        })}
        <Link href="/plan" className="flex justify-center py-3 text-body font-bold" style={{ color: 'var(--primary-text)' }}>
          {due.length > MAX_ROWS ? `${due.length - MAX_ROWS} more, plus all recurring and debts` : 'All recurring and debts'}
        </Link>
      </div>
    </>
  )
}
