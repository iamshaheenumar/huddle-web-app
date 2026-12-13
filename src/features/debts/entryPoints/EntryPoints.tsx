'use client'

import Link from 'next/link'
import { Bank, CaretRight, HandCoins } from '@phosphor-icons/react'
import { CURRENCY } from '@/lib/constants'
import { fmt } from '@/lib/format'
import { shortDate } from '@/lib/recurring'
import { debtsSummary, useDebts, useDebtsEnabled } from '../queries'
import { nextEmi, useEmis } from '../emi'
import { useGoldPrice } from '../goldPrice'

// You tab: the way in to Debts, with what's left across the group's debts.
export function ProfileDebts() {
  const enabled = useDebtsEnabled()
  const debts = useDebts({ enabled })
  const price = useGoldPrice(debts)
  if (!enabled) return null

  const summary = debts ? debtsSummary(debts, price) : null
  const line = !summary
    ? ' '
    : summary.activeCount > 0
      ? `${CURRENCY} ${fmt(summary.totalLeft)} left on ${summary.activeCount} ${summary.activeCount === 1 ? 'debt' : 'debts'}`
      : summary.paidOffCount > 0
        ? 'All paid off'
        : 'Track loans and credit cards'

  return (
    <section aria-labelledby="money" className="mb-4 flex flex-col gap-2">
      <h2 id="money" className="text-meta font-extrabold uppercase tracking-wider mt-2 mx-1" style={{ color: 'var(--ink-2)' }}>
        Money
      </h2>
      <Link href="/debts" className="flex items-center gap-3.5 rounded-[22px] py-3.5 pl-4 pr-3.5" style={{ background: 'var(--card)', border: '1px solid var(--hairline)', color: 'var(--ink)' }}>
        <span className="w-11 h-11 shrink-0 rounded-[14px] flex items-center justify-center" style={{ background: '#E0F3F4', color: '#1FA0A6' }}>
          <Bank size={22} weight="fill" aria-hidden="true" />
        </span>
        <span className="flex-1 min-w-0">
          <span className="block text-row font-extrabold">Debts</span>
          <span className="block text-body font-medium mt-0.5 truncate" style={{ color: 'var(--ink-2)' }}>{line}</span>
        </span>
        <CaretRight size={16} weight="bold" className="shrink-0" style={{ color: 'var(--icon-subtle)' }} aria-hidden="true" />
      </Link>
    </section>
  )
}

// Home: under the Recurring card, once the group has a debt that isn't paid off.
export function HomeDebts() {
  const enabled = useDebtsEnabled()
  const debts = useDebts({ enabled })
  const emis = useEmis()
  const price = useGoldPrice(debts)
  if (!enabled || !debts) return null
  const summary = debtsSummary(debts, price)
  if (summary.activeCount === 0) return null

  const next = nextEmi(debts, emis)
  const details = [
    next && `Next: ${next.debt.name} EMI on ${shortDate(next.date)}`,
    `${summary.activeCount} active`,
  ].filter(Boolean).join(' · ')

  return (
    <Link
      href="/debts"
      className="mx-5 mt-3 flex items-center gap-3 rounded-[18px] px-3.5 py-3"
      style={{ background: 'var(--card)', border: '1px solid var(--hairline)' }}
    >
      <div className="flex items-center justify-center flex-shrink-0 rounded-[12px]" style={{ width: 38, height: 38, background: '#FCF3E0', color: '#C27C0E' }}>
        <HandCoins size={19} weight="bold" aria-hidden="true" />
      </div>
      <div className="flex-1 min-w-0">
        <div className="text-body font-bold truncate" style={{ color: 'var(--ink)' }}>Debts · {CURRENCY} {fmt(summary.totalLeft)} left</div>
        <div className="text-meta font-medium mt-0.5 truncate" style={{ color: 'var(--muted)' }}>{details}</div>
      </div>
      <CaretRight size={16} weight="bold" style={{ color: 'var(--icon-subtle)' }} aria-hidden="true" />
    </Link>
  )
}

// Marks a transaction row that's a payment towards a debt.
export function DebtTag() {
  return (
    <span className="inline-flex items-center gap-0.5 shrink-0 rounded-full px-1.5 py-px text-label font-bold" style={{ background: 'var(--subtle)', color: 'var(--ink-2)' }}>
      <Bank size={10} weight="fill" aria-hidden="true" />
      Debt
    </span>
  )
}
