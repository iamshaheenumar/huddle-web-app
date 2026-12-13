'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { CheckCircle, NotePencil, PlusCircle } from '@phosphor-icons/react'
import BottomSheet from '@/features/common/BottomSheet'
import { todayDate } from '@/features/dashboard/dates'
import type { ExpenseAddData } from '@/features/expenseAdd/queries'
import { CURRENCY, MONTHS } from '@/lib/constants'
import { DEBT_CATEGORY, roundMoney } from '@/lib/debts'
import { fmt } from '@/lib/format'
import { groupAmount } from '@/lib/amount'
import { persistNow } from '@/lib/query/client'
import { ADD_DEBT_ENTRY, ADD_EXPENSE, type DebtEntryDraft, type ExpenseDraft } from '@/lib/query/mutations'
import { AmountChip, AmountInput, DateChips, ErrorText, FieldLabel, PayerChips, PrimaryButton } from '../debtUi/DebtUi'
import type { DebtView } from '../queries'
import type { GoldPrice } from '@/lib/gold'
import GoldPaymentSheet from './GoldPaymentSheet'

type Props = { debt: DebtView; data: ExpenseAddData; price: GoldPrice | null | undefined; onClose: () => void }

// A payment by hand: in money, or on a gold debt in gold or cash.
export default function RecordPaymentSheet(props: Props) {
  return props.debt.unit === 'gold' ? <GoldPaymentSheet {...props} /> : <MoneyPaymentSheet {...props} />
}

// On a debt that counts as spending it's an expense tagged with the debt, so
// it also shows on Home and in History; otherwise it's a 'payment' entry that
// only lowers the balance.
function MoneyPaymentSheet({ debt, data, onClose }: Props) {
  const queryClient = useQueryClient()
  const addExpense = useMutation<void, Error, ExpenseDraft>({ mutationKey: ADD_EXPENSE })
  const addEntry = useMutation<void, Error, DebtEntryDraft>({ mutationKey: ADD_DEBT_ENTRY })
  const [amount, setAmount] = useState('')
  const [paidBy, setPaidBy] = useState(data.currentUserId)
  const [date, setDate] = useState(todayDate())
  const [note, setNote] = useState('')

  const left = debt.balance.left
  const value = parseFloat(amount)
  const valid = value > 0
  const tooMuch = valid && value > left
  const lastPayment = debt.activity.find(a => a.type === 'payment')
  const category = debt.categories ?? (debt.pending ? DEBT_CATEGORY : null)
  // Payments filed under a category need one; a synced debt always has it unless it was removed.
  const missingCategory = debt.counts_as_spending && !debt.category_id && !debt.pending
  const ready = valid && !tooMuch && !missingCategory
  const month = MONTHS[Number(date.slice(5, 7)) - 1]

  function save() {
    if (!ready) return
    const createdAt = new Date().toISOString()
    const payer = data.members.find(m => m.id === paidBy)
    const amountValue = roundMoney(value)
    if (debt.counts_as_spending) {
      addExpense.mutate({
        id: crypto.randomUUID(),
        group_id: debt.group_id,
        // Null until a debt made offline has synced; filled in when the payment is sent.
        category_id: debt.category_id,
        paid_by: paidBy,
        amount: amountValue,
        // History shows the note, so a payment is named after its debt.
        note: note.trim() || debt.name,
        expense_date: date,
        created_at: createdAt,
        debt_id: debt.id,
        profiles: payer ? { display_name: payer.display_name, avatar_color: payer.avatar_color } : null,
        categories: category,
      })
    } else {
      addEntry.mutate({
        id: crypto.randomUUID(),
        debt_id: debt.id,
        group_id: debt.group_id,
        type: 'payment',
        amount: amountValue,
        entry_date: date,
        paid_by: paidBy,
        note: note.trim() || null,
        created_at: createdAt,
      })
    }
    persistNow(queryClient)
    onClose()
  }

  const after = valid && !tooMuch ? roundMoney(left - value) : null

  return (
    <BottomSheet open onClose={onClose} labelledBy="record-payment-title">
      <div className="pt-4">
        <h2 id="record-payment-title" className="text-section font-extrabold" style={{ color: 'var(--ink)' }}>Pay towards {debt.name}</h2>
        <p className="text-meta font-medium" style={{ color: 'var(--muted)' }}>{CURRENCY} {fmt(left)} left</p>
      </div>

      <div className="pt-5">
        <AmountInput id="payment-amount" label="Amount" value={amount} onChange={setAmount} autoFocus />
        <div className="flex gap-2 flex-wrap justify-center mt-3">
          {lastPayment && lastPayment.amount <= left && <AmountChip label={`Last time: ${fmt(lastPayment.amount)}`} onClick={() => setAmount(String(lastPayment.amount))} />}
          <AmountChip label={`Pay off: ${fmt(left)}`} onClick={() => setAmount(String(left))} />
        </div>
      </div>

      <div className="pt-5">
        <FieldLabel>Paid by</FieldLabel>
        <PayerChips label="Paid by" members={data.members} currentUserId={data.currentUserId} value={paidBy} onChange={setPaidBy} />
      </div>

      <div className="pt-4">
        <FieldLabel>Date</FieldLabel>
        <DateChips label="Date" value={date} onChange={setDate} />
      </div>

      <div className="pt-4">
        <div className="flex items-center gap-3 rounded-[15px] px-4 py-3" style={{ background: 'var(--card)', border: '1px solid var(--hairline)' }}>
          <NotePencil size={18} style={{ color: 'var(--muted)' }} />
          <input type="text" aria-label="Note" placeholder="Note (optional)" value={note} onChange={e => setNote(e.target.value)} className="flex-1 text-input font-semibold bg-transparent outline-none" style={{ color: 'var(--ink)' }} />
        </div>
      </div>

      <div className="pt-3 flex flex-col gap-1.5 text-meta font-semibold">
        <p style={{ color: 'var(--ink-2)' }}>
          {debt.counts_as_spending
            ? `Counts in ${month}’s spending${category ? ` under ${category.name}` : ''}.`
            : 'Kept outside your budget: it only lowers what’s left.'}
        </p>
        {after !== null && (
          <p className="flex items-center gap-1.5" style={{ color: 'var(--income-text)' }}>
            <CheckCircle size={15} weight="fill" />
            {after > 0 ? `Leaves ${CURRENCY} ${fmt(after)} to pay` : 'Pays it off'}
          </p>
        )}
      </div>

      {tooMuch && <div className="pt-3"><ErrorText>That’s more than the {CURRENCY} {fmt(left)} left. If you owe more, add a charge with Update balance first.</ErrorText></div>}
      {missingCategory && (
        <div className="pt-3">
          <ErrorText>
            This debt has no category for its payments. <Link href={`/debts/${debt.id}/edit`} className="underline">Choose one</Link> first.
          </ErrorText>
        </div>
      )}

      <div className="pt-5">
        <PrimaryButton ready={ready} onClick={save} icon={<PlusCircle size={18} weight="fill" />}>
          {!valid ? 'Enter an amount' : tooMuch ? 'More than what’s left' : `Record ${CURRENCY} ${groupAmount(amount)} payment`}
        </PrimaryButton>
      </div>
    </BottomSheet>
  )
}
