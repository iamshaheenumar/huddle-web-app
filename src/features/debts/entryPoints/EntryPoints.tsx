'use client'

import Link from 'next/link'
import { Bank, CaretRight } from '@phosphor-icons/react'
import { CURRENCY } from '@/lib/constants'
import { fmt } from '@/lib/format'
import { debtsSummary, useDebts, useDebtsEnabled } from '../queries'

// You tab: the way in to Debts, with what's left across the group's debts.
export function ProfileDebts() {
  const enabled = useDebtsEnabled()
  const debts = useDebts({ enabled })
  if (!enabled) return null

  const summary = debts ? debtsSummary(debts) : null
  const line = !summary
    ? ' '
    : summary.activeCount > 0
      ? `${CURRENCY} ${fmt(summary.totalLeft)} left on ${summary.activeCount} ${summary.activeCount === 1 ? 'debt' : 'debts'}`
      : summary.paidOffCount > 0
        ? 'All paid off'
        : 'Track loans and cards, and what’s left to pay.'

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
