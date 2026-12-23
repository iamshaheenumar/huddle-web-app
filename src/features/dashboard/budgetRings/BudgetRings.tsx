'use client'

import Link from 'next/link'
import BudgetRing from '@/features/common/BudgetRing'
import { fmt } from '@/lib/format'
import { useBudgetCategories } from '../queries'
import CategoriesSectionSkeleton from '../categoriesSection/CategoriesSectionSkeleton'

// From here a category is "nearly used up".
const NEARLY_USED = 0.8

// Share of the allocation used; an unallocated category with spend sorts as over.
const usedShare = (consumed: number, allocated: number) =>
  allocated > 0 ? consumed / allocated : consumed > 0 ? Infinity : 0

// Home: the four categories closest to (or past) their budget, as rings. The
// full list is on Plan.
export default function BudgetRings() {
  const categories = useBudgetCategories()
  if (!categories) return <CategoriesSectionSkeleton />
  if (categories.length === 0) return null

  const top = [...categories]
    .sort((a, b) => usedShare(b.consumed, b.allocated_amount) - usedShare(a.consumed, a.allocated_amount))
    .slice(0, 4)

  return (
    <>
      <div className="flex items-baseline justify-between px-5 pt-6">
        <span className="text-section font-extrabold" style={{ color: 'var(--ink)' }}>Budgets</span>
        <Link href="/plan" className="text-body font-bold py-2" style={{ color: 'var(--primary-text)' }}>All budgets</Link>
      </div>
      <div className="grid grid-cols-4 gap-2 px-5 mt-1">
        {top.map(bc => {
          const share = usedShare(bc.consumed, bc.allocated_amount)
          const over = share > 1
          const left = bc.allocated_amount - bc.consumed
          const pct = Number.isFinite(share) ? Math.round(share * 100) : null
          const line = !bc.allocated_amount
            ? 'No budget'
            : over ? `Over by ${fmt(-left)}` : `${fmt(left)} left`
          const lineColor = over || !bc.allocated_amount ? 'var(--danger-text)' : share >= NEARLY_USED ? 'var(--warning)' : 'var(--muted)'
          return (
            <Link
              key={bc.category.id}
              href={`/categories/${bc.category.id}`}
              className="flex flex-col items-center gap-1.5 rounded-[20px] px-1 pt-3.5 pb-3 min-w-0"
              style={{ background: 'var(--card)', border: '1px solid var(--hairline)' }}
              aria-label={`${bc.category.name}: ${line}`}
            >
              <BudgetRing used={Number.isFinite(share) ? share : 2} color={bc.category.color} size={52} stroke={6} label={pct !== null ? `${pct}%` : '!'} />
              <span className="text-meta font-bold truncate max-w-full px-1" style={{ color: 'var(--ink)' }}>{bc.category.name}</span>
              <span className="text-label font-bold truncate max-w-full px-1 tabular-nums" style={{ color: lineColor }}>{line}</span>
            </Link>
          )
        })}
      </div>
    </>
  )
}
