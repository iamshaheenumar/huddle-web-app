'use client'

import Link from 'next/link'
import { CaretRight } from '@phosphor-icons/react'
import CategoryIcon from '@/features/common/CategoryIcon'
import MemberAvatar from '@/features/common/MemberAvatar'
import SyncingBadge from '@/features/common/SyncingBadge'
import IncomeIcon from '@/features/common/IncomeIcon'
import { INCOME_COLOR, isIncome, signedAmount, signedNet } from '@/lib/transactions'
import { ApplePayTag } from '@/features/autolog/entryPoints/EntryPoints'
import { DebtTag } from '@/features/debts/entryPoints/EntryPoints'
import type { HistoryDay } from '../types'

// expense_date is a plain YYYY-MM-DD; format it in UTC so the viewer's zone can't shift the day.
const dayLabel = (date: string, withYear: boolean) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString('en-AE', { weekday: 'short', day: 'numeric', month: 'short', ...(withYear && { year: 'numeric' }), timeZone: 'UTC' })

// Day groups of transactions, each row opening the transaction. Each day has an
// id (day-YYYY-MM-DD) so the calendar can jump to it.
export default function DayList({ days, withYear = false }: { days: HistoryDay[]; withYear?: boolean }) {
  return (
    <div className="flex flex-col gap-4 px-5 mt-4">
      {days.map(d => (
        <section key={d.date} id={`day-${d.date}`} aria-label={dayLabel(d.date, true)} style={{ scrollMarginTop: 16 }}>
          <div className="flex items-center justify-between px-1">
            <span className="text-body font-extrabold" style={{ color: 'var(--ink)' }}>{dayLabel(d.date, withYear)}</span>
            <span className="text-meta font-bold tabular-nums" style={{ color: 'var(--muted)' }}>{signedNet(d.total)}</span>
          </div>
          <div className="mt-2 rounded-[22px] px-4 overflow-hidden" style={{ background: 'var(--card)', border: '1px solid var(--hairline)' }}>
            {d.transactions.map((t, i) => {
              const payer = t.payerName.split(' ')[0]
              const income = isIncome(t)
              return (
                <Link
                  key={t.id}
                  href={`/transactions/${t.id}`}
                  className="flex items-center gap-3 py-[13px]"
                  style={{ borderBottom: i < d.transactions.length - 1 ? '1px solid var(--hairline)' : 'none' }}
                >
                  {income
                    ? <IncomeIcon size={40} iconSize={20} radius={12} />
                    : t.category && <CategoryIcon icon={t.category.icon} color={t.category.color} bg_color={t.category.bg_color} size={40} iconSize={20} radius={12} />}
                  <div className="flex-1 min-w-0">
                    <div className="text-row font-bold truncate" style={{ color: 'var(--ink)' }}>{t.note || t.categoryName}</div>
                    <div className="flex items-center gap-1.5 mt-[3px] min-w-0">
                      <MemberAvatar name={payer} color={t.payerColor} size={16} fontSize={9} />
                      <span className="text-meta font-medium truncate" style={{ color: 'var(--muted)' }}>{payer} · {t.categoryName}</span>
                      {t.debt && <DebtTag />}
                      {t.applePay && <ApplePayTag />}
                      {t.pending && <SyncingBadge />}
                    </div>
                  </div>
                  <span className="text-row font-extrabold tabular-nums" style={{ color: income ? INCOME_COLOR : 'var(--ink)' }}>{signedAmount(t)}</span>
                  <CaretRight size={14} weight="bold" className="shrink-0 -ml-1" style={{ color: 'var(--icon-subtle)' }} aria-hidden="true" />
                </Link>
              )
            })}
          </div>
        </section>
      ))}
    </div>
  )
}
