'use client'

import { useState } from 'react'
import Link from 'next/link'
import { CaretRight, Plus } from '@phosphor-icons/react'
import Segmented from '@/features/common/Segmented'
import SyncingBadge from '@/features/common/SyncingBadge'
import { Sk } from '@/features/common/Skeleton'
import { HERO_FILL, HERO_SOFT } from '@/features/common/heroCard'
import { useAppContext } from '@/features/common/queries'
import { CURRENCY, MONTHS } from '@/lib/constants'
import { fmt } from '@/lib/format'
import { shortDate } from '@/lib/recurring'
import { fmtGrams, type GoldPrice } from '@/lib/gold'
import { BackButton, DebtIcon, HeaderTitle } from '../debtUi/DebtUi'
import { debtsSummary, leftInAed, useDebts, type DebtView } from '../queries'
import { useGoldPrice } from '../goldPrice'
import { emiStatus, nextEmi, useEmis } from '../emi'
import type { RecurringRow } from '@/features/recurring/queries'

type Filter = 'active' | 'paid'

export default function DebtsScreen() {
  const { group } = useAppContext()
  const debts = useDebts()
  const emis = useEmis()
  const price = useGoldPrice(debts)
  const [filter, setFilter] = useState<Filter>('active')

  return (
    <div className="flex flex-col min-h-screen pb-[calc(env(safe-area-inset-bottom)+24px)]" style={{ background: 'var(--background)' }}>
      <div className="flex items-center justify-between px-5 pt-12">
        <BackButton fallback="/profile" />
        <HeaderTitle title="Debts" subtitle={group ? `in ${group.name}` : null} />
        <Link href="/debts/new" aria-label="Add debt" className="w-11 h-11 rounded-[14px] flex items-center justify-center text-white" style={{ background: 'var(--primary)', boxShadow: '0 10px 18px -8px rgba(59,111,246,.7)' }}>
          <Plus size={17} weight="bold" />
        </Link>
      </div>
      {debts ? <DebtsBody debts={debts} emis={emis} price={price} filter={filter} onFilter={setFilter} /> : <DebtsSkeleton />}
    </div>
  )
}

function DebtsBody({ debts, emis, price, filter, onFilter }: { debts: DebtView[]; emis: Map<string, RecurringRow> | undefined; price: GoldPrice | null | undefined; filter: Filter; onFilter: (f: Filter) => void }) {
  const summary = debtsSummary(debts, price)
  const next = nextEmi(debts, emis)
  const visible = debts.filter(d => (filter === 'active') !== d.paidOff)
  const month = MONTHS[new Date().getMonth()].slice(0, 3)

  if (debts.length === 0) {
    return (
      <div className="mx-5 mt-6 rounded-[22px] px-5 py-7 text-center" style={{ background: 'var(--card)', border: '1px solid var(--hairline)' }}>
        <div className="flex justify-center"><DebtIcon type="loan" size={48} iconSize={24} radius={15} /></div>
        <p className="text-row font-extrabold mt-3" style={{ color: 'var(--ink)' }}>Track what you owe</p>
        <p className="text-body font-medium mt-1" style={{ color: 'var(--muted)' }}>Add a loan, a credit card or money borrowed from someone, then record payments as you make them.</p>
        <Link href="/debts/new" className="inline-flex items-center gap-2 mt-4 rounded-[15px] px-5 py-3 text-body font-extrabold text-white" style={{ background: 'var(--primary)' }}>
          <Plus size={16} weight="bold" /> Add a debt
        </Link>
      </div>
    )
  }

  return (
    <>
      <div className="mx-5 mt-[18px] rounded-3xl px-5 py-[18px] text-white" style={{ background: HERO_FILL }}>
        <div className="text-meta font-bold" style={{ color: HERO_SOFT }}>Left to pay</div>
        <div className="flex items-baseline gap-1.5 mt-1">
          <span className="text-body font-bold" style={{ color: HERO_SOFT }}>{CURRENCY}</span>
          <span className="text-figure font-extrabold tracking-[-.5px] leading-none tabular-nums">{fmt(summary.totalLeft)}</span>
        </div>
        <div className="flex flex-wrap gap-x-[18px] gap-y-1 mt-3.5 text-meta font-bold">
          <span>{summary.activeCount} active</span>
          {summary.paidThisMonth > 0 && <span style={{ color: HERO_SOFT }}>{fmt(summary.paidThisMonth)} paid in {month}</span>}
          {next && <span style={{ color: HERO_SOFT }}>Next: {shortDate(next.date)}</span>}
          {summary.paidOffCount > 0 && <span style={{ color: HERO_SOFT }}>{summary.paidOffCount} paid off</span>}
        </div>
        {summary.unpricedGold > 0 && (
          <div className="mt-2 text-label font-semibold" style={{ color: HERO_SOFT }}>
            Not counting {summary.unpricedGold === 1 ? 'a gold debt' : `${summary.unpricedGold} gold debts`}: the gold price is unavailable right now.
          </div>
        )}
      </div>

      <div className="mx-5 mt-4">
        <Segmented
          label="Show"
          options={[{ value: 'active', label: `Active · ${summary.activeCount}` }, { value: 'paid', label: `Paid off · ${summary.paidOffCount}` }]}
          value={filter}
          onChange={onFilter}
          track="var(--track)"
        />
      </div>

      <div className="mx-5 mt-3 rounded-[20px] px-4 py-1" style={{ background: 'var(--card)', border: '1px solid var(--hairline)' }}>
        {visible.length === 0 ? (
          <p className="py-[22px] text-center text-body font-medium" style={{ color: 'var(--muted)' }}>
            {filter === 'active' ? 'Nothing left to pay.' : 'Nothing paid off yet.'}
          </p>
        ) : visible.map((d, i) => <DebtListRow key={d.id} debt={d} emi={emis?.get(d.id)} price={price} isLast={i === visible.length - 1} />)}
      </div>

      {filter === 'active' && (
        <Link href="/debts/new" className="mx-5 mt-3 flex items-center justify-center gap-2 rounded-[15px] py-3 text-body font-extrabold" style={{ border: '1.5px dashed var(--primary-line)', color: 'var(--primary-text)' }}>
          <Plus size={15} weight="bold" /> Add debt
        </Link>
      )}
    </>
  )
}

function DebtListRow({ debt, emi, price, isLast }: { debt: DebtView; emi: RecurringRow | undefined; price: GoldPrice | null | undefined; isLast: boolean }) {
  const { balance, paidOff, percent } = debt
  const gold = debt.unit === 'gold'
  const worth = gold ? leftInAed(debt, price) : null
  const status = emiStatus(debt, emi)
  const when = balance.lastPaymentOn ? `paid ${shortDate(balance.lastPaymentOn)}` : 'no payments yet'
  // "EMI 2,150 · next 5 Jan", or how it's paid and when it last was.
  const meta = status
    ? `EMI ${fmt(Number(status.rule.amount))} · ${status.next ? `next ${shortDate(status.next)}` : status.paused ? 'paused' : 'ended'}`
    : gold
      ? `${debt.gold_karat}K gold · ${when}`
      : `${debt.counts_as_spending ? 'Pay as you go' : 'Outside budget'} · ${when}`
  const emisLeft = status?.plan && status.plan.leftAfter === 0 ? status.plan.count : null
  const progress = [percent !== null && `${percent}% paid`, emisLeft && `${emisLeft} ${emisLeft === 1 ? 'EMI' : 'EMIs'} left`].filter(Boolean).join(' · ')
  return (
    <Link href={`/debts/${debt.id}`} className="block py-3" style={{ borderBottom: isLast ? 'none' : '1px solid var(--hairline)' }}>
      <div className="flex items-center gap-3">
        <DebtIcon type={debt.type} muted={paidOff} />
        <div className="flex-1 min-w-0">
          <div className="text-body font-bold truncate" style={{ color: paidOff ? 'var(--muted)' : 'var(--ink)' }}>{debt.name}</div>
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-label font-semibold truncate" style={{ color: 'var(--muted)' }}>
              {paidOff ? (balance.lastPaymentOn ? `Paid off ${shortDate(balance.lastPaymentOn)}` : 'Paid off') : meta}
            </span>
            {debt.pending && <SyncingBadge />}
          </div>
        </div>
        {!paidOff && (
          <div className="flex flex-col items-end">
            <span className="text-body font-extrabold tabular-nums" style={{ color: 'var(--ink)' }}>{gold ? fmtGrams(balance.left) : fmt(balance.left)}</span>
            <span className="text-label font-semibold tabular-nums" style={{ color: 'var(--muted)' }}>{gold ? (worth !== null ? `≈ ${CURRENCY} ${fmt(worth)}` : 'left') : 'left'}</span>
          </div>
        )}
        <CaretRight size={14} weight="bold" style={{ color: 'var(--icon-subtle)' }} aria-hidden="true" />
      </div>
      {!paidOff && progress && (
        <div className="mt-2 pl-12">
          {percent !== null && (
            <div className="h-[5px] rounded-full overflow-hidden mb-1" style={{ background: 'var(--track)' }} role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label={`${debt.name} paid`}>
              <div className="h-full rounded-full" style={{ width: `${percent}%`, background: 'var(--primary)' }} />
            </div>
          )}
          <div className="text-label font-semibold" style={{ color: 'var(--muted)' }}>{progress}</div>
        </div>
      )}
    </Link>
  )
}

function DebtsSkeleton() {
  return (
    <>
      <Sk className="mx-5 mt-[18px] rounded-[22px]" style={{ height: 118 }} />
      <Sk className="mx-5 mt-4 rounded-[12px]" style={{ height: 38 }} />
      <div className="mx-5 mt-3 rounded-[20px] py-1 px-4" style={{ background: 'var(--card)', border: '1px solid var(--hairline)' }}>
        {[0, 1, 2].map(i => (
          <div key={i} className="flex items-center gap-3 py-[13px]" style={{ borderBottom: i < 2 ? '1px solid var(--hairline)' : 'none' }}>
            <Sk className="rounded-[11px] flex-shrink-0" style={{ width: 36, height: 36 }} />
            <div className="flex-1 flex flex-col gap-2">
              <Sk style={{ width: '50%', height: 14 }} />
              <Sk style={{ width: '40%', height: 11 }} />
            </div>
            <Sk style={{ width: 52, height: 14 }} />
          </div>
        ))}
      </div>
    </>
  )
}
