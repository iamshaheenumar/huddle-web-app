'use client'

import { useCallback, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { useIsMutating, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  CheckCircle, Flag, HandCoins, PencilSimple, PlusCircle, Prohibit, SlidersHorizontal, Trash, TrendUp,
} from '@phosphor-icons/react'
import CategoryIcon from '@/features/common/CategoryIcon'
import ConfirmSheet from '@/features/common/ConfirmSheet'
import SyncingBadge from '@/features/common/SyncingBadge'
import { Sk } from '@/features/common/Skeleton'
import { HERO_FILL, HERO_PANEL, HERO_SOFT, HERO_TRACK } from '@/features/common/heroCard'
import { dayLabel } from '@/features/dashboard/dates'
import { useExpenseAddData, type ExpenseAddData } from '@/features/expenseAdd/queries'
import { CURRENCY } from '@/lib/constants'
import { DEBT_CATEGORY, DEBT_TYPE_LABEL } from '@/lib/debts'
import { fmt } from '@/lib/format'
import { persistNow } from '@/lib/query/client'
import {
  DELETE_DEBT, DELETE_DEBT_ENTRY, DELETE_EXPENSE,
  type DebtDelete, type DebtEntryDelete, type ExpenseDelete,
} from '@/lib/query/mutations'
import { BackButton, HeaderTitle, iconButton } from '../debtUi/DebtUi'
import RecordPaymentSheet from '../recordPayment/RecordPaymentSheet'
import UpdateBalanceSheet from '../updateBalance/UpdateBalanceSheet'
import { useDebts, type DebtActivity, type DebtView } from '../queries'

export default function DebtDetailScreen() {
  const { id } = useParams<{ id: string }>()
  const debts = useDebts()
  const data = useExpenseAddData()
  // Deleting from the edit screen hides the debt before it navigates away.
  const deleting = useIsMutating({
    mutationKey: DELETE_DEBT,
    predicate: m => (m.state.variables as DebtDelete | undefined)?.id === id,
  })

  if (!debts || !data || deleting > 0) return <DetailSkeleton />
  const debt = debts.find(d => d.id === id)
  if (!debt) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen px-5 text-center" style={{ background: 'var(--background)' }}>
        <p className="text-row font-bold" style={{ color: 'var(--ink)' }}>This debt isn&apos;t in your group</p>
        <Link href="/debts" className="mt-3 text-body font-bold" style={{ color: 'var(--primary-text)' }}>Back to debts</Link>
      </div>
    )
  }
  return <DebtDetail debt={debt} data={data} />
}

const TYPE_LABEL: Record<DebtActivity['type'], string> = {
  payment: 'Payment',
  charge: 'Charge',
  correction: 'Correction',
}

// What an activity row does to the balance: payments take off, charges add.
function signedEffect(a: DebtActivity) {
  const n = a.type === 'payment' ? -a.amount : a.amount
  return `${n > 0 ? '+' : '−'}${fmt(Math.abs(n))}`
}

function DebtDetail({ debt, data }: { debt: DebtView; data: ExpenseAddData }) {
  const queryClient = useQueryClient()
  const deleteExpense = useMutation<void, Error, ExpenseDelete>({ mutationKey: DELETE_EXPENSE })
  const deleteEntry = useMutation<void, Error, DebtEntryDelete>({ mutationKey: DELETE_DEBT_ENTRY })
  const [paying, setPaying] = useState(false)
  const [updating, setUpdating] = useState(false)
  const [removing, setRemoving] = useState<DebtActivity | null>(null)
  const closeConfirm = useCallback(() => setRemoving(null), [])

  const { balance, paidOff, percent } = debt
  const names = new Map(data.members.map(m => [m.id, m.id === data.currentUserId ? 'You' : m.display_name.split(' ')[0]]))
  const category = debt.categories ?? (debt.pending && !debt.category_id ? DEBT_CATEGORY : null)
  const original = debt.original_amount

  function handleRemove() {
    if (!removing) return
    if (removing.source === 'expense') deleteExpense.mutate({ id: removing.id })
    else deleteEntry.mutate({ id: removing.id })
    setRemoving(null)
    // Save the queued delete now, in case the app is closed or reloads offline.
    persistNow(queryClient)
  }

  const rowTitle = (a: DebtActivity) => {
    // A payment's note defaults to the debt's name, which says nothing here.
    if (a.note && a.note !== debt.name) return a.note
    if (a.type === 'payment' && a.source === 'entry') return 'Payment outside budget'
    return TYPE_LABEL[a.type]
  }

  return (
    <div className="flex flex-col min-h-screen pb-[calc(env(safe-area-inset-bottom)+24px)]" style={{ background: 'var(--background)' }}>
      <div className="flex items-center justify-between px-5 pt-12">
        <BackButton fallback="/debts" />
        <HeaderTitle title={debt.name} subtitle={debt.lender ?? DEBT_TYPE_LABEL[debt.type]} />
        <Link href={`/debts/${debt.id}/edit`} aria-label={`Edit ${debt.name}`} className="w-11 h-11 rounded-[14px] flex items-center justify-center" style={iconButton}>
          <PencilSimple size={17} weight="bold" />
        </Link>
      </div>

      <div className="mx-5 mt-[18px] rounded-3xl px-5 py-[18px] text-white" style={{ background: HERO_FILL }}>
        <div className="flex items-center justify-between gap-3">
          <div className="text-meta font-bold" style={{ color: HERO_SOFT }}>Left to pay</div>
          {paidOff && (
            <span className="flex items-center gap-1 rounded-full px-2.5 py-1 text-label font-extrabold" style={{ background: HERO_PANEL }}>
              <CheckCircle size={13} weight="fill" /> Paid off
            </span>
          )}
        </div>
        <div className="flex items-baseline gap-1.5 mt-1">
          <span className="text-body font-bold" style={{ color: HERO_SOFT }}>{CURRENCY}</span>
          <span className="text-figure font-extrabold tracking-[-.5px] leading-none tabular-nums">{fmt(Math.max(0, balance.left))}</span>
        </div>
        {percent !== null && (
          <div className="mt-3 h-1.5 rounded-full overflow-hidden" style={{ background: HERO_TRACK }} role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label="Paid">
            <div className="h-full rounded-full" style={{ width: `${percent}%`, background: '#fff' }} />
          </div>
        )}
        <div className="flex flex-wrap gap-x-[18px] gap-y-1 mt-3 text-meta font-bold">
          <span>
            {original !== null
              ? `Paid ${fmt(Math.max(0, original - Math.max(0, balance.left)))} of ${fmt(original)}`
              : `Paid ${fmt(balance.paid)} so far`}
          </span>
          {balance.charged > 0 && <span style={{ color: HERO_SOFT }}>+{fmt(balance.charged)} in charges</span>}
          {balance.left < 0 && <span style={{ color: HERO_SOFT }}>Overpaid by {fmt(-balance.left)}</span>}
        </div>
      </div>

      <div className="mx-5 mt-3 flex items-center gap-3 rounded-[18px] px-3.5 py-3" style={{ background: 'var(--card)', border: '1px solid var(--hairline)' }}>
        {debt.counts_as_spending && category
          ? <CategoryIcon icon={category.icon} color={category.color} bg_color={category.bg_color} size={36} iconSize={18} radius={11} />
          : <span className="flex items-center justify-center rounded-[11px]" style={{ width: 36, height: 36, background: 'var(--subtle)', color: 'var(--muted)' }}><Prohibit size={18} weight="bold" /></span>}
        <div className="flex-1 min-w-0">
          <div className="text-body font-bold" style={{ color: 'var(--ink)' }}>{debt.counts_as_spending ? 'Payments count as spending' : 'Kept outside your budget'}</div>
          <div className="text-meta font-medium truncate" style={{ color: 'var(--muted)' }}>
            {debt.counts_as_spending ? `Filed under ${category?.name ?? 'a category'}, and shown in History` : 'Payments lower the balance only'}
          </div>
        </div>
      </div>

      <div className="mx-5 mt-3 flex gap-2.5">
        {!paidOff && (
          <button type="button" onClick={() => setPaying(true)} className="flex-1 flex items-center justify-center gap-2 rounded-[15px] py-3.5 text-body font-extrabold text-white" style={{ background: 'var(--primary)', boxShadow: '0 12px 20px -10px rgba(59,111,246,.7)' }}>
            <PlusCircle size={17} weight="fill" /> Record payment
          </button>
        )}
        <button type="button" onClick={() => setUpdating(true)} className="flex-1 flex items-center justify-center gap-2 rounded-[15px] py-3.5 text-body font-extrabold" style={iconButton}>
          <SlidersHorizontal size={17} weight="bold" /> Update balance
        </button>
      </div>

      <div className="flex items-center justify-between px-5 pt-6">
        <h2 className="text-row font-extrabold" style={{ color: 'var(--ink)' }}>Activity</h2>
      </div>
      <ul className="mx-5 mt-3 rounded-[20px] px-4 py-1" style={{ background: 'var(--card)', border: '1px solid var(--hairline)' }}>
        {debt.activity.map(a => (
          <li key={a.id} className="flex items-center gap-3 py-3" style={{ borderBottom: '1px solid var(--hairline)' }}>
            <ActivityIcon activity={a} />
            <div className="flex-1 min-w-0">
              <div className="text-body font-bold truncate" style={{ color: 'var(--ink)' }}>{rowTitle(a)}</div>
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-label font-semibold truncate" style={{ color: 'var(--muted)' }}>
                  {dayLabel(a.date)}{a.paidBy && ` · ${names.get(a.paidBy) ?? 'Former member'}`}
                </span>
                {a.pending && <SyncingBadge />}
              </div>
            </div>
            <span className="text-body font-extrabold tabular-nums" style={{ color: 'var(--ink)' }}>{signedEffect(a)}</span>
            <button
              type="button"
              onClick={() => setRemoving(a)}
              aria-label={`Delete ${rowTitle(a).toLowerCase()} on ${dayLabel(a.date)}`}
              className="tap-target flex items-center justify-center rounded-[10px] shrink-0"
              style={{ width: 30, height: 30, color: 'var(--danger-text)', background: 'var(--danger-soft)' }}
            >
              <Trash size={15} weight="bold" />
            </button>
          </li>
        ))}
        <li className="flex items-center gap-3 py-3">
          <span className="flex items-center justify-center rounded-[11px] flex-shrink-0" style={{ width: 36, height: 36, background: 'var(--subtle)', color: 'var(--muted)' }}>
            <Flag size={17} weight="bold" />
          </span>
          <div className="flex-1 min-w-0">
            <div className="text-body font-bold" style={{ color: 'var(--muted)' }}>Added to Huddle</div>
            <div className="text-label font-semibold" style={{ color: 'var(--muted)' }}>{dayLabel(debt.created_at.slice(0, 10))} · {fmt(debt.opening_balance)} to pay</div>
          </div>
        </li>
      </ul>
      {debt.activity.length === 0 && (
        <p className="px-6 pt-2.5 text-label font-semibold" style={{ color: 'var(--muted)' }}>Payments you record show up here.</p>
      )}

      {paying && <RecordPaymentSheet debt={debt} data={data} onClose={() => setPaying(false)} />}
      {updating && <UpdateBalanceSheet debt={debt} onClose={() => setUpdating(false)} />}

      <ConfirmSheet
        open={removing !== null}
        onClose={closeConfirm}
        onConfirm={handleRemove}
        icon={<Trash size={24} weight="bold" />}
        title={removing ? `Delete this ${removing.source === 'entry' && removing.type === 'payment' ? 'payment' : TYPE_LABEL[removing.type].toLowerCase()}?` : ''}
        description={removing?.source === 'expense'
          ? 'It goes back on the debt and comes off that month’s spending for everyone in the group.'
          : 'The balance goes back to what it was without it.'}
        confirmLabel="Delete"
      >
        {removing && (
          <div className="flex items-center gap-3 rounded-[20px] p-3.5" style={{ background: 'var(--card)', border: '1px solid var(--hairline)' }}>
            <ActivityIcon activity={removing} />
            <div className="flex-1 min-w-0 text-left">
              <div className="text-row font-bold truncate" style={{ color: 'var(--ink)' }}>{rowTitle(removing)}</div>
              <div className="text-meta font-medium mt-0.5 truncate" style={{ color: 'var(--muted)' }}>{debt.name} · {dayLabel(removing.date)}</div>
            </div>
            <span className="text-row font-extrabold tabular-nums" style={{ color: 'var(--ink)' }}>{signedEffect(removing)}</span>
          </div>
        )}
      </ConfirmSheet>
    </div>
  )
}

function ActivityIcon({ activity: a }: { activity: DebtActivity }) {
  const Icon = a.type === 'payment' ? HandCoins : a.type === 'charge' ? TrendUp : SlidersHorizontal
  const tone = a.type === 'payment' && a.source === 'expense'
    ? { background: 'var(--primary-soft)', color: 'var(--primary-text)' }
    : a.type === 'charge'
      ? { background: 'var(--warning-soft)', color: 'var(--warning)' }
      : { background: 'var(--subtle)', color: 'var(--ink-2)' }
  return (
    <span className="flex items-center justify-center rounded-[11px] flex-shrink-0" style={{ width: 36, height: 36, ...tone }}>
      <Icon size={17} weight="bold" />
    </span>
  )
}

function DetailSkeleton() {
  return (
    <div className="flex flex-col min-h-screen" style={{ background: 'var(--background)' }}>
      <div className="flex items-center justify-between px-5 pt-12">
        <Sk className="rounded-[14px]" style={{ width: 44, height: 44 }} />
        <Sk style={{ width: 120, height: 18 }} />
        <Sk className="rounded-[14px]" style={{ width: 44, height: 44 }} />
      </div>
      <Sk className="mx-5 mt-[18px] rounded-[22px]" style={{ height: 132 }} />
      <Sk className="mx-5 mt-3 rounded-[18px]" style={{ height: 62 }} />
      <div className="mx-5 mt-3 flex gap-2.5">
        <Sk className="flex-1 rounded-[15px]" style={{ height: 50 }} />
        <Sk className="flex-1 rounded-[15px]" style={{ height: 50 }} />
      </div>
      <Sk className="mx-5 mt-6 rounded-[20px]" style={{ height: 180 }} />
    </div>
  )
}
