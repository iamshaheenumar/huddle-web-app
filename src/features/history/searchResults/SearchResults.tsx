'use client'

import { useSearchTransactions } from '../queries'
import { filterDays, type TxnFilter } from '../derive'
import DayList from '../dayList/DayList'
import PeriodTransactionsSkeleton from '../periodTransactions/PeriodTransactionsSkeleton'

// Matches from every month, newest first, with the filters applied.
export default function SearchResults({ query, filter }: { query: string; filter: TxnFilter }) {
  const all = useSearchTransactions(query)
  if (!all) return <PeriodTransactionsSkeleton />
  const days = filterDays(all, filter)
  const count = days.reduce((n, d) => n + d.transactions.length, 0)

  return (
    <>
      <p className="px-6 mt-4 text-meta font-semibold" role="status" style={{ color: 'var(--muted)' }}>
        {count === 0 ? 'No transactions match' : count === 1 ? '1 transaction' : `${count} transactions`}
      </p>
      {count > 0 && <DayList days={days} withYear />}
    </>
  )
}
