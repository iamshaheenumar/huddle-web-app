'use client'

import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ArrowsClockwise, CalendarCheck, LinkSimple } from '@phosphor-icons/react'
import BottomSheet from '@/features/common/BottomSheet'
import CategoryIcon from '@/features/common/CategoryIcon'
import Segmented from '@/features/common/Segmented'
import { todayDate } from '@/features/dashboard/dates'
import type { ExpenseAddData } from '@/features/expenseAdd/queries'
import type { RecurringRow } from '@/features/recurring/queries'
import { groupAmount } from '@/lib/amount'
import { CURRENCY } from '@/lib/constants'
import { DEBT_CATEGORY } from '@/lib/debts'
import { fmt } from '@/lib/format'
import { persistNow } from '@/lib/query/client'
import { ADD_RECURRING, LINK_RECURRING, type RecurringDraft, type RecurringLink } from '@/lib/query/mutations'
import { FREQUENCY_LABEL, longDate, occurrence, scheduleLabel, shortDate } from '@/lib/recurring'
import { AmountInput, DateField, ErrorText, FieldLabel, PayerChips, PrimaryButton } from '../debtUi/DebtUi'
import { newEmi, planFor, useLinkableRules } from '../emi'
import type { DebtView } from '../queries'

type Mode = 'new' | 'link'

// Sets up a debt's EMI: a new monthly payment, or a recurring payment that's already there.
export default function EmiSheet({ debt, data, onClose }: { debt: DebtView; data: ExpenseAddData; onClose: () => void }) {
  const queryClient = useQueryClient()
  const addRecurring = useMutation<void, Error, RecurringDraft>({ mutationKey: ADD_RECURRING })
  const link = useMutation<void, Error, RecurringLink>({ mutationKey: LINK_RECURRING })
  const linkable = useLinkableRules() ?? []
  const today = todayDate()

  const [mode, setMode] = useState<Mode>('new')
  const [amount, setAmount] = useState('')
  const [start, setStart] = useState(occurrence(today, 'monthly', 1))
  const [paidBy, setPaidBy] = useState(data.currentUserId)
  const [ruleId, setRuleId] = useState<string | null>(null)

  const left = debt.balance.left
  const value = parseFloat(amount)
  // An EMI's payments are filed under a category; a synced debt has one unless it was removed.
  const missingCategory = !debt.category_id && !debt.pending
  const plan = value > 0 ? planFor(value, start, left) : null
  const picked = linkable.find(r => r.id === ruleId)
  const ready = !missingCategory && (mode === 'new' ? value > 0 && start >= today : !!picked)

  function save() {
    if (!ready) return
    if (mode === 'new') {
      addRecurring.mutate(newEmi({
        debtId: debt.id,
        groupId: debt.group_id,
        name: debt.name,
        categoryId: debt.category_id,
        categories: debt.categories ?? DEBT_CATEGORY,
        amount: value,
        start,
        paidBy,
        payer: data.members.find(m => m.id === paidBy),
        left,
        today,
      }))
    } else if (picked) {
      link.mutate({ id: picked.id, debt_id: debt.id })
    }
    persistNow(queryClient)
    onClose()
  }

  const label = mode === 'link'
    ? picked ? `Use ${ruleTitle(picked)} as the EMI` : 'Choose a recurring payment'
    : !(value > 0) ? 'Enter the EMI amount' : `Set up ${CURRENCY} ${groupAmount(amount)} EMI`

  return (
    <BottomSheet open onClose={onClose} labelledBy="emi-title">
      <div className="pt-4">
        <h2 id="emi-title" className="text-section font-extrabold" style={{ color: 'var(--ink)' }}>Pay {debt.name} by EMI</h2>
        <p className="text-meta font-medium" style={{ color: 'var(--muted)' }}>Logged on each due date until it’s paid off. {CURRENCY} {fmt(left)} left.</p>
      </div>

      {linkable.length > 0 && (
        <div className="pt-4">
          <Segmented
            label="EMI"
            options={[{ value: 'new', label: 'New EMI' }, { value: 'link', label: 'Already recurring' }]}
            value={mode}
            onChange={setMode}
            track="var(--track)"
          />
        </div>
      )}

      {mode === 'new' ? (
        <>
          <div className="pt-5">
            <AmountInput id="emi-amount" label="EMI amount" value={amount} onChange={setAmount} autoFocus />
          </div>
          <div className="pt-5">
            <FieldLabel htmlFor="emi-start">Next EMI</FieldLabel>
            <DateField id="emi-start" value={start} onChange={setStart} min={today} />
          </div>
          <div className="pt-4">
            <FieldLabel>Paid by</FieldLabel>
            <PayerChips label="Paid by" members={data.members} currentUserId={data.currentUserId} value={paidBy} onChange={setPaidBy} />
          </div>
          <p className="pt-3 flex items-start gap-1.5 text-meta font-semibold" style={{ color: 'var(--ink-2)' }}>
            <CalendarCheck size={15} weight="fill" className="shrink-0 mt-px" style={{ color: 'var(--primary-text)' }} />
            <span>
              {scheduleLabel('monthly', start)}
              {plan && plan.count > 0 && plan.lastDate && ` · ${plan.count} ${plan.count === 1 ? 'EMI' : 'EMIs'}, last on ${longDate(plan.lastDate)}`}
              {start === today && '. The first one is logged today.'}
            </span>
          </p>
        </>
      ) : (
        <div className="pt-4 flex flex-col gap-2" role="radiogroup" aria-label="Recurring payment">
          {linkable.map(r => (
            <RuleOption key={r.id} rule={r} selected={r.id === ruleId} onSelect={() => setRuleId(r.id)} />
          ))}
          <p className="pt-1 flex items-start gap-1.5 text-meta font-semibold" style={{ color: 'var(--ink-2)' }}>
            <LinkSimple size={15} weight="bold" className="shrink-0 mt-px" style={{ color: 'var(--primary-text)' }} />
            Its next payments go towards this debt and stop once it’s paid off. Past ones stay as they are.
          </p>
        </div>
      )}

      {missingCategory && (
        <div className="pt-3"><ErrorText>This debt has no category for its payments. Choose one on its edit screen first.</ErrorText></div>
      )}

      <div className="pt-5">
        <PrimaryButton ready={ready} onClick={save} icon={<ArrowsClockwise size={18} weight="bold" />}>{label}</PrimaryButton>
      </div>
    </BottomSheet>
  )
}

export const ruleTitle = (r: RecurringRow) => r.note || r.categories?.name || 'Payment'

// One recurring payment to pick, as a radio.
export function RuleOption({ rule: r, selected, onSelect }: { rule: RecurringRow; selected: boolean; onSelect: () => void }) {
  const when = r.next_due_date ? `due ${shortDate(r.next_due_date)}` : r.is_active ? 'ended' : 'paused'
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className="flex items-center gap-3 rounded-[16px] px-3.5 py-3 text-left transition-colors"
      style={selected
        ? { background: 'var(--primary-soft)', boxShadow: 'inset 0 0 0 2px var(--primary)' }
        : { background: 'var(--card)', boxShadow: 'inset 0 0 0 1px var(--hairline)' }}
    >
      {r.categories && <CategoryIcon icon={r.categories.icon} color={r.categories.color} bg_color={r.categories.bg_color} size={34} iconSize={17} radius={10} />}
      <span className="flex-1 min-w-0">
        <span className="block text-body font-bold truncate" style={{ color: 'var(--ink)' }}>{ruleTitle(r)}</span>
        <span className="block text-label font-semibold truncate" style={{ color: 'var(--muted)' }}>{FREQUENCY_LABEL[r.frequency]} · {when}</span>
      </span>
      <span className="text-body font-extrabold tabular-nums" style={{ color: 'var(--ink)' }}>{fmt(Number(r.amount))}</span>
    </button>
  )
}
