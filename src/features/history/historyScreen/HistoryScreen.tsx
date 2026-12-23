'use client'

import { useState } from 'react'
import { useSearchParams } from 'next/navigation'
import HistoryHeader from '../historyHeader/HistoryHeader'
import MonthTabs from '../monthTabs/MonthTabs'
import PeriodHeroCard from '../periodHeroCard/PeriodHeroCard'
import PeriodCashFlow from '../periodCashFlow/PeriodCashFlow'
import ViewTabs from '../viewTabs/ViewTabs'
import PeriodTransactions from '../periodTransactions/PeriodTransactions'
import CategoryBreakdown from '../categoryBreakdown/CategoryBreakdown'
import MemberSpend from '../memberSpend/MemberSpend'
import EarlierMonths from '../earlierMonths/EarlierMonths'
import HistorySearch from '../historySearch/HistorySearch'
import TxnFilters from '../txnFilters/TxnFilters'
import SpendCalendar from '../spendCalendar/SpendCalendar'
import SearchResults from '../searchResults/SearchResults'
import { NO_FILTER, type TxnFilter } from '../derive'
import { parseView } from '../links'

// Reads the selected month and tab from the URL; every section reads the
// client query cache and shows its own skeleton until it has data. The search
// and filters are kept here, so they survive switching months.
export default function HistoryScreen() {
  const params = useSearchParams()
  const period = params.get('period') ?? undefined
  const view = parseView(params.get('view') ?? undefined)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<TxnFilter>(NO_FILTER)
  const searching = query.trim().length > 0

  return (
    <div className="flex flex-col min-h-screen pb-24" style={{ background: 'var(--background)' }}>
      <HistoryHeader period={period} />
      <HistorySearch value={query} onChange={setQuery} />
      {(searching || view === 'transactions') && <TxnFilters value={filter} onChange={setFilter} />}
      {searching ? (
        <SearchResults query={query.trim()} filter={filter} />
      ) : (
        <>
          <MonthTabs period={period} view={view} />
          <PeriodHeroCard period={period} />
          <PeriodCashFlow period={period} />
          <ViewTabs period={period} view={view} />
          {view === 'transactions' && <SpendCalendar period={period} />}
          {view === 'transactions' && <PeriodTransactions period={period} filter={filter} />}
          {view === 'categories' && <CategoryBreakdown period={period} />}
          {view === 'members' && <MemberSpend period={period} />}
          <EarlierMonths period={period} view={view} />
        </>
      )}
    </div>
  )
}
