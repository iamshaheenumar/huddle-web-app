'use client'

import { usePeriodTransactions } from '../queries'
import { filterDays, isFiltered, type TxnFilter } from '../derive'
import DayList from '../dayList/DayList'
import PeriodTransactionsSkeleton from './PeriodTransactionsSkeleton'

export default function PeriodTransactions({ period, filter }: { period?: string; filter: TxnFilter }) {
  const all = usePeriodTransactions(period)
  if (!all) return <PeriodTransactionsSkeleton />
  const days = filterDays(all, filter)

  if (days.length === 0) {
    return (
      <div className="mx-5 mt-4 rounded-[22px] py-[22px] text-center text-body font-medium" style={{ background: 'var(--card)', border: '1px solid var(--hairline)', color: 'var(--muted)' }}>
        {isFiltered(filter) ? 'Nothing this month matches these filters' : 'No transactions this month'}
      </div>
    )
  }

  return <DayList days={days} />
}
