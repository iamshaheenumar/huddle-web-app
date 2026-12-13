'use client'

import { useCallback, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { useIsMutating, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  ArrowsClockwise, CalendarCheck, CaretRight, CheckCircle, Coins, Flag, HandCoins, PencilSimple, Plus, PlusCircle, Prohibit, SlidersHorizontal, Trash, TrendUp,
} from '@phosphor-icons/react'
import CategoryIcon from '@/features/common/CategoryIcon'
import ConfirmSheet from '@/features/common/ConfirmSheet'
import SyncingBadge from '@/features/common/SyncingBadge'
import Toggle from '@/features/common/Toggle'
import type { RecurringRow } from '@/features/recurring/queries'
import { Sk } from '@/features/common/Skeleton'
import { HERO_FILL, HERO_PANEL, HERO_SOFT, HERO_TRACK } from '@/features/common/heroCard'
import { dayLabel } from '@/features/dashboard/dates'
import { useExpenseAddData, type ExpenseAddData } from '@/features/expenseAdd/queries'
import { CURRENCY } from '@/lib/constants'
import { DEBT_CATEGORY, DEBT_TYPE_LABEL } from '@/lib/debts'
import { fmtGrams, goldValue, type GoldPrice } from '@/lib/gold'
import { fmt } from '@/lib/format'
import { persistNow } from '@/lib/query/client'
import {
  DELETE_DEBT, DELETE_DEBT_ENTRY, DELETE_EXPENSE, TOGGLE_RECURRING,
  type DebtDelete, type DebtEntryDelete, type ExpenseDelete, type RecurringToggle,
} from '@/lib/query/mutations'
import { monthYear, scheduleLabel, shortDate } from '@/lib/recurring'
import { BackButton, GoldPriceLine, HeaderTitle, iconButton } from '../debtUi/DebtUi'
import { useGoldPrice } from '../goldPrice'
import RecordPaymentSheet from '../recordPayment/RecordPaymentSheet'
import UpdateBalanceSheet from '../updateBalance/UpdateBalanceSheet'
import EmiSheet from '../emiSheet/EmiSheet'
import { emiStatus, useEmis, type EmiStatus } from '../emi'
import { useDebts, type DebtActivity, type DebtView } from '../queries'

export default function DebtDetailScreen() {
  const { id } = useParams<{ id: string }>()
  const debts = useDebts()
  const emis = useEmis()
  const data = useExpenseAddData()
  const price = useGoldPrice(debts)
  // Deleting from the edit screen hides the debt before it navigates away.
  const deleting = useIsMutating({
    mutationKey: DELETE_DEBT,
    predicate: m => (m.state.variables as DebtDelete | undefined)?.id === id,
  })

  if (!debts || !emis || !data || deleting > 0) return <DetailSkeleton />
  const debt = debts.find(d => d.id === id)
  if (!debt) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen px-5 text-center" style={{ background: 'var(--background)' }}>
        <p className="text-row font-bold" style={{ color: 'var(--ink)' }}>This debt isn&apos;t in your group</p>
        <Link href="/debts" className="mt-3 text-body font-bold" style={{ color: 'var(--primary-text)' }}>Back to debts</Link>
      </div>
    )
  }
  return <DebtDetail debt={debt} data={data} emi={emis.get(debt.id)} price={price} />
}

const TYPE_LABEL: Record<DebtActivity['type'], string> = {
  payment: 'Payment',
  charge: 'Charge',
  correction: 'Correction',
}

// What an activity row does to the balance: payments take off, charges add.
// In grams on a gold debt.
function signedEffect(a: DebtActivity, gold: boolean) {
  const n = a.type === 'payment' ? -a.amount : a.amount
  return `${n > 0 ? '+' : '−'}${gold ? fmtGrams(Math.abs(n)) : fmt(Math.abs(n))}`
}

function DebtDetail({ debt, data, emi, price }: { debt: DebtView; data: ExpenseAddData; emi: RecurringRow | undefined; price: GoldPrice | null | undefined }) {
  const queryClient = useQueryClient()
  const deleteExpense = useMutation<void, Error, ExpenseDelete>({ mutationKey: DELETE_EXPENSE })
  const deleteEntry = useMutation<void, Error, DebtEntryDelete>({ mutationKey: DELETE_DEBT_ENTRY })
  const [paying, setPaying] = useState(false)
  const [updating, setUpdating] = useState(false)
  const [settingUpEmi, setSettingUpEmi] = useState(false)
  const [removing, setRemoving] = useState<DebtActivity | null>(null)
  const closeConfirm = useCallback(() => setRemoving(null), [])

  const { balance, paidOff, percent } = debt
  const gold = debt.unit === 'gold'
  const karat = debt.gold_karat ?? 24
  // An amount in the debt's unit: grams on a gold debt.
  const n = (x: number) => gold ? fmtGrams(x) : fmt(x)
  const worth = gold ? goldValue(Math.max(0, balance.left), karat, price) : null
  const names = new Map(data.members.map(m => [m.id, m.id === data.currentUserId ? 'You' : m.display_name.split(' ')[0]]))
  const category = debt.categories ?? (debt.pending && !debt.category_id ? DEBT_CATEGORY : null)
  const original = debt.original_amount
  const status = emiStatus(debt, emi)
  // EMIs left and the month it's paid off, when the EMI alone clears it.
  const payoff = status?.plan && status.plan.leftAfter === 0 && status.plan.lastDate ? status.plan : null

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
    if (gold && a.type === 'payment') return a.cash !== null ? 'Paid in cash' : 'Paid in gold'
    if (a.type === 'payment' && a.source === 'entry') return 'Payment outside budget'
    if (a.emi) return 'EMI'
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
          {!gold && <span className="text-body font-bold" style={{ color: HERO_SOFT }}>{CURRENCY}</span>}
          <span className="text-figure font-extrabold tracking-[-.5px] leading-none tabular-nums">{gold ? fmtGrams(Math.max(0, balance.left)) : fmt(Math.max(0, balance.left))}</span>
          {gold && <span className="text-body font-bold" style={{ color: HERO_SOFT }}>of {karat}K gold</span>}
        </div>
        {gold && !paidOff && (
          <div className="mt-1 text-meta font-bold tabular-nums" style={{ color: HERO_SOFT }}>
            {worth !== null ? `Worth about ${CURRENCY} ${fmt(worth)} today` : 'Value unavailable until the gold price loads'}
          </div>
        )}
        {percent !== null && (
          <div className="mt-3 h-1.5 rounded-full overflow-hidden" style={{ background: HERO_TRACK }} role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label="Paid">
            <div className="h-full rounded-full" style={{ width: `${percent}%`, background: '#fff' }} />
          </div>
        )}
        <div className="flex flex-wrap gap-x-[18px] gap-y-1 mt-3 text-meta font-bold">
          <span>
            {original !== null
              ? `Paid ${n(Math.max(0, original - Math.max(0, balance.left)))} of ${n(original)}`
              : `Paid ${n(balance.paid)} so far`}
          </span>
          {balance.charged > 0 && <span style={{ color: HERO_SOFT }}>+{n(balance.charged)} in charges</span>}
          {balance.left < 0 && <span style={{ color: HERO_SOFT }}>Overpaid by {n(-balance.left)}</span>}
        </div>
        {payoff && (
          <div className="grid grid-cols-2 gap-2 mt-3.5">
            <div className="rounded-[14px] px-3 py-2.5" style={{ background: HERO_PANEL }}>
              <div className="text-row font-extrabold tabular-nums">{payoff.count}</div>
              <div className="text-label font-semibold" style={{ color: HERO_SOFT }}>{payoff.count === 1 ? 'EMI left' : 'EMIs left'}</div>
            </div>
            <div className="rounded-[14px] px-3 py-2.5" style={{ background: HERO_PANEL }}>
              <div className="text-row font-extrabold">{monthYear(payoff.lastDate!)}</div>
              <div className="text-label font-semibold" style={{ color: HERO_SOFT }}>paid off</div>
            </div>
          </div>
        )}
      </div>

      {status && <EmiCard status={status} debt={debt} names={names} />}

      {gold && (
        <div className="mx-5 mt-3 flex items-center gap-3 rounded-[18px] px-3.5 py-3" style={{ background: 'var(--card)', border: '1px solid var(--hairline)' }}>
          <span className="flex items-center justify-center rounded-[11px] flex-shrink-0" style={{ width: 36, height: 36, background: 'var(--warning-soft)', color: 'var(--warning)' }}>
            <Coins size={18} weight="fill" />
          </span>
          <div className="flex-1 min-w-0">
            <div className="text-body font-bold" style={{ color: 'var(--ink)' }}>Valued at today’s gold price</div>
            <div className="text-meta font-medium" style={{ color: 'var(--muted)' }}><GoldPriceLine karat={karat} price={price} /></div>
          </div>
        </div>
      )}

      <div className="mx-5 mt-3 flex items-center gap-3 rounded-[18px] px-3.5 py-3" style={{ background: 'var(--card)', border: '1px solid var(--hairline)' }}>
        {debt.counts_as_spending && category
          ? <CategoryIcon icon={category.icon} color={category.color} bg_color={category.bg_color} size={36} iconSize={18} radius={11} />
          : <span className="flex items-center justify-center rounded-[11px]" style={{ width: 36, height: 36, background: 'var(--subtle)', color: 'var(--muted)' }}><Prohibit size={18} weight="bold" /></span>}
        <div className="flex-1 min-w-0">
          <div className="text-body font-bold" style={{ color: 'var(--ink)' }}>
            {debt.counts_as_spending ? (gold ? 'Cash payments count as spending' : 'Payments count as spending') : 'Kept outside your budget'}
          </div>
          <div className="text-meta font-medium truncate" style={{ color: 'var(--muted)' }}>
            {debt.counts_as_spending
              ? gold ? `Under ${category?.name ?? 'a category'}. Gold you give back doesn’t count.` : `Filed under ${category?.name ?? 'a category'}, and shown in History`
              : 'Payments lower the balance only'}
          </div>
        </div>
      </div>

      {!status && !paidOff && debt.counts_as_spending && !gold && (
        <button type="button" onClick={() => setSettingUpEmi(true)} className="mx-5 mt-3 flex items-center justify-center gap-2 rounded-[15px] py-3 text-body font-extrabold" style={{ border: '1.5px dashed var(--primary-line)', color: 'var(--primary-text)' }}>
          <Plus size={15} weight="bold" /> Pay by EMI
        </button>
      )}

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
                  {dayLabel(a.date)}{a.paidBy && ` · ${names.get(a.paidBy) ?? 'Former member'}`}{a.cash !== null && ` · ${CURRENCY} ${fmt(a.cash)}`}
                </span>
                {a.pending && <SyncingBadge />}
              </div>
            </div>
            <span className="text-body font-extrabold tabular-nums" style={{ color: 'var(--ink)' }}>{signedEffect(a, gold)}</span>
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
            <div className="text-label font-semibold" style={{ color: 'var(--muted)' }}>{dayLabel(debt.created_at.slice(0, 10))} · {n(debt.opening_balance)} to pay</div>
          </div>
        </li>
      </ul>
      {debt.activity.length === 0 && (
        <p className="px-6 pt-2.5 text-label font-semibold" style={{ color: 'var(--muted)' }}>Payments you record show up here.</p>
      )}

      {paying && <RecordPaymentSheet debt={debt} data={data} price={price} onClose={() => setPaying(false)} />}
      {updating && <UpdateBalanceSheet debt={debt} onClose={() => setUpdating(false)} />}
      {settingUpEmi && <EmiSheet debt={debt} data={data} onClose={() => setSettingUpEmi(false)} />}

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
            <span className="text-row font-extrabold tabular-nums" style={{ color: 'var(--ink)' }}>{signedEffect(removing, gold)}</span>
          </div>
        )}
      </ConfirmSheet>
    </div>
  )
}

// The debt's EMI: amount, schedule and payer, its pause switch, and when the next one is.
function EmiCard({ status, debt, names }: { status: EmiStatus; debt: DebtView; names: Map<string, string> }) {
  const queryClient = useQueryClient()
  const toggle = useMutation<void, Error, RecurringToggle>({ mutationKey: TOGGLE_RECURRING })
  const { rule, running, paused, next } = status
  const ended = !paused && !running
  const payer = names.get(rule.paid_by) ?? 'a former member'

  function setActive(is_active: boolean) {
    toggle.mutate({ id: rule.id, is_active })
    persistNow(queryClient)
  }

  const line = debt.paidOff
    ? 'Stopped · the debt is paid off'
    : next
      ? <>Next on <b style={{ color: 'var(--ink)' }}>{shortDate(next)}</b> · ends when paid off</>
      : paused
        ? 'Paused · no EMIs until you resume'
        : 'Ended · edit it to start again'

  return (
    <div className="mx-5 mt-3 rounded-[18px] px-3.5" style={{ background: 'var(--card)', border: '1px solid var(--hairline)' }}>
      <div className="flex items-center gap-3 py-3" style={{ borderBottom: '1px solid var(--hairline)' }}>
        <span className="flex items-center justify-center rounded-[11px] flex-shrink-0" style={{ width: 36, height: 36, background: running ? 'var(--primary-soft)' : 'var(--subtle)', color: running ? 'var(--primary-text)' : 'var(--muted)' }}>
          <ArrowsClockwise size={18} weight="bold" />
        </span>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-body font-bold truncate" style={{ color: 'var(--ink)' }}>EMI · {CURRENCY} {fmt(Number(rule.amount))}</span>
            {rule.pending && <SyncingBadge />}
          </div>
          <div className="text-meta font-medium truncate" style={{ color: 'var(--muted)' }}>{scheduleLabel(rule.frequency, rule.start_date)} · paid by {payer}</div>
        </div>
        <Toggle checked={running} disabled={ended} onChange={setActive} label={running ? 'Pause the EMI' : 'Resume the EMI'} />
      </div>
      <Link href={`/recurring/${rule.id}`} className="flex items-center gap-2 py-3 text-meta font-semibold" style={{ color: 'var(--ink-2)' }}>
        <CalendarCheck size={16} weight="fill" className="shrink-0" style={{ color: running ? 'var(--primary-text)' : 'var(--muted)' }} />
        <span className="flex-1 min-w-0 truncate">{line}</span>
        <span className="shrink-0 flex items-center gap-0.5 font-bold" style={{ color: 'var(--primary-text)' }}>
          Edit <CaretRight size={12} weight="bold" aria-hidden="true" />
        </span>
      </Link>
    </div>
  )
}

function ActivityIcon({ activity: a }: { activity: DebtActivity }) {
  const Icon = a.emi ? ArrowsClockwise : a.type === 'payment' ? HandCoins : a.type === 'charge' ? TrendUp : SlidersHorizontal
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
