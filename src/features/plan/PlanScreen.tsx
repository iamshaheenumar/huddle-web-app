'use client'

import Link from 'next/link'
import { CaretRight, Plus } from '@phosphor-icons/react'
import BudgetRing from '@/features/common/BudgetRing'
import { useAppContext } from '@/features/common/queries'
import { CURRENCY, MONTHS } from '@/lib/constants'
import { fmt } from '@/lib/format'
import { fmtGrams } from '@/lib/gold'
import { shortDate } from '@/lib/recurring'
import { isIncome } from '@/lib/transactions'
import { useBudgetCategories, useBudgetSummary } from '@/features/dashboard/queries'
import { isRunning, useRecurring, useRecurringSummary } from '@/features/recurring/queries'
import { debtsSummary, leftInAed, useDebts, useDebtsEnabled } from '@/features/debts/queries'
import { useGoldPrice } from '@/features/debts/goldPrice'
import { Sk } from '@/features/common/Skeleton'

const card = { background: 'var(--card)', border: '1px solid var(--hairline)' }

function SectionHead({ id, title, detail, href, link }: { id: string; title: string; detail?: string; href: string; link: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 px-5 pt-6">
      <h2 id={id} className="text-section font-extrabold" style={{ color: 'var(--ink)' }}>{title}</h2>
      <span className="flex items-baseline gap-3 min-w-0">
        {detail && <span className="text-meta font-semibold tabular-nums truncate" style={{ color: 'var(--muted)' }}>{detail}</span>}
        <Link href={href} className="shrink-0 text-body font-bold py-2" style={{ color: 'var(--primary-text)' }}>{link}</Link>
      </span>
    </div>
  )
}

const usedShare = (consumed: number, allocated: number) =>
  allocated > 0 ? consumed / allocated : consumed > 0 ? Infinity : 0

function Budgets() {
  const categories = useBudgetCategories()
  const summary = useBudgetSummary()
  if (!categories || !summary) return <Sk className="mx-5 mt-6" style={{ height: 180 }} />
  if (summary.totalBudget <= 0) {
    return (
      <section aria-labelledby="plan-budgets">
        <SectionHead id="plan-budgets" title="Budgets" href="/budget/set" link="Set budget" />
        <p className="mx-5 mt-3 rounded-[22px] p-4 text-body font-medium" style={{ ...card, color: 'var(--muted)' }}>No budget set for this month yet.</p>
      </section>
    )
  }
  const sorted = [...categories].sort((a, b) => usedShare(b.consumed, b.allocated_amount) - usedShare(a.consumed, a.allocated_amount))
  return (
    <section aria-labelledby="plan-budgets">
      <SectionHead id="plan-budgets" title="Budgets" detail={`${fmt(summary.totalSpent)} of ${fmt(summary.totalBudget)}`} href="/budget/set" link="Edit" />
      <div className="mx-5 mt-3 rounded-[22px] px-4" style={card}>
        {sorted.map((bc, i) => {
          const share = usedShare(bc.consumed, bc.allocated_amount)
          const over = share > 1
          const left = bc.allocated_amount - bc.consumed
          const line = !bc.allocated_amount
            ? `${fmt(bc.consumed)} spent · no budget`
            : over
              ? `Over by ${fmt(-left)} · ${fmt(bc.consumed)} of ${fmt(bc.allocated_amount)}`
              : `${fmt(left)} left · ${fmt(bc.consumed)} of ${fmt(bc.allocated_amount)}`
          const color = over || !bc.allocated_amount ? 'var(--danger-text)' : share >= 0.8 ? 'var(--warning)' : 'var(--muted)'
          return (
            <Link key={bc.category.id} href={`/categories/${bc.category.id}`} className="flex items-center gap-3 py-3" style={{ borderBottom: i < sorted.length - 1 ? '1px solid var(--hairline)' : 'none' }}>
              <BudgetRing used={Number.isFinite(share) ? share : 2} color={bc.category.color} />
              <div className="flex-1 min-w-0">
                <div className="text-row font-bold truncate" style={{ color: 'var(--ink)' }}>{bc.category.name}</div>
                <div className="text-meta font-bold truncate tabular-nums" style={{ color }}>{line}</div>
              </div>
              <CaretRight size={14} weight="bold" style={{ color: 'var(--icon-subtle)' }} aria-hidden="true" />
            </Link>
          )
        })}
      </div>
    </section>
  )
}

function Recurring() {
  const rules = useRecurring()
  const summary = useRecurringSummary()
  if (!rules || !summary) return <Sk className="mx-5 mt-6" style={{ height: 160 }} />
  const running = rules.filter(isRunning).slice(0, 4)
  const detail = [
    summary.monthlyTotal > 0 && `${CURRENCY} ${fmt(summary.monthlyTotal)} a month`,
    summary.monthlyIncome > 0 && `+${fmt(summary.monthlyIncome)} in`,
  ].filter(Boolean).join(' · ')
  return (
    <section aria-labelledby="plan-recurring">
      <SectionHead id="plan-recurring" title="Recurring" detail={detail || undefined} href="/recurring" link="See all" />
      <div className="mx-5 mt-3 rounded-[22px] px-4" style={card}>
        {running.map(r => {
          const income = isIncome(r)
          return (
            <Link key={r.id} href={`/recurring/${r.id}`} className="flex items-center gap-3 py-3" style={{ borderBottom: '1px solid var(--hairline)' }}>
              <div className="flex-1 min-w-0">
                <div className="text-row font-bold truncate" style={{ color: 'var(--ink)' }}>{r.note || r.categories?.name || (income ? 'Income' : 'Payment')}</div>
                <div className="text-meta font-medium truncate" style={{ color: 'var(--muted)' }}>
                  {r.debt ? `EMI for ${r.debt.name}` : income ? 'Income' : r.categories?.name}{r.next_due_date ? ` · next ${shortDate(r.next_due_date)}` : ''}
                </div>
              </div>
              <span className="text-row font-extrabold tabular-nums" style={{ color: income ? 'var(--income-text)' : 'var(--ink)' }}>{income ? '+' : '−'}{fmt(Number(r.amount))}</span>
            </Link>
          )
        })}
        <Link href="/expense/add?recurring=1" className="flex items-center justify-center gap-1.5 py-3 text-body font-bold" style={{ color: 'var(--primary-text)' }}>
          <Plus size={14} weight="bold" aria-hidden="true" /> Add a recurring payment
        </Link>
      </div>
    </section>
  )
}

function Debts() {
  const debts = useDebts()
  const price = useGoldPrice(debts)
  if (!debts) return <Sk className="mx-5 mt-6" style={{ height: 140 }} />
  const summary = debtsSummary(debts, price)
  const active = debts.filter(d => !d.paidOff)
  return (
    <section aria-labelledby="plan-debts">
      <SectionHead id="plan-debts" title="Debts" detail={active.length ? `${CURRENCY} ${fmt(summary.totalLeft)} left` : undefined} href="/debts" link="See all" />
      <div className="mx-5 mt-3 flex flex-col gap-2">
        {active.slice(0, 4).map(d => {
          const gold = d.unit === 'gold'
          const worth = gold ? leftInAed(d, price) : null
          return (
            <Link key={d.id} href={`/debts/${d.id}`} className="block rounded-[22px] px-4 py-3.5" style={card}>
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-row font-extrabold truncate" style={{ color: 'var(--ink)' }}>{d.name}</span>
                <span className="text-row font-extrabold tabular-nums shrink-0" style={{ color: 'var(--ink)' }}>{gold ? fmtGrams(d.balance.left) : fmt(d.balance.left)} left</span>
              </div>
              {d.percent !== null && (
                <div className="h-1.5 rounded-full mt-2.5 overflow-hidden" style={{ background: 'var(--track)' }}>
                  <div className="h-full rounded-full" style={{ width: `${Math.min(100, d.percent)}%`, background: 'var(--income)' }} />
                </div>
              )}
              <div className="text-meta font-medium mt-2 truncate" style={{ color: 'var(--muted)' }}>
                {[d.percent !== null && `${d.percent}% paid`, gold && `${d.gold_karat}K gold`, worth !== null && `≈ ${CURRENCY} ${fmt(worth)}`].filter(Boolean).join(' · ') || 'Tap to record a payment'}
              </div>
            </Link>
          )
        })}
        <Link href="/debts/new" className="flex items-center justify-center gap-1.5 rounded-[15px] py-3 text-body font-bold" style={{ border: '1.5px dashed var(--primary-line)', color: 'var(--primary-text)' }}>
          <Plus size={14} weight="bold" aria-hidden="true" /> Add debt
        </Link>
      </div>
    </section>
  )
}

// Plan: what's set ahead for the month, in one tab: budgets, recurring payments
// and debts (debts only where that feature is on).
export default function PlanScreen() {
  const { group, month } = useAppContext()
  const debtsOn = useDebtsEnabled()
  return (
    <div className="flex flex-col pb-7">
      <div className="px-5 pt-12">
        <div className="text-meta font-medium truncate" style={{ color: 'var(--muted)' }}>{group ? `${group.name} group · ` : ''}{MONTHS[month - 1]}</div>
        <h1 className="text-title font-extrabold tracking-tight" style={{ color: 'var(--ink)' }}>Plan</h1>
      </div>
      <Budgets />
      <Recurring />
      {debtsOn && <Debts />}
    </div>
  )
}
