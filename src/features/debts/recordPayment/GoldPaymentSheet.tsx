'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { CheckCircle, NotePencil, PlusCircle } from '@phosphor-icons/react'
import BottomSheet from '@/features/common/BottomSheet'
import Segmented from '@/features/common/Segmented'
import { todayDate } from '@/features/dashboard/dates'
import type { ExpenseAddData } from '@/features/expenseAdd/queries'
import { CURRENCY, MONTHS } from '@/lib/constants'
import { DEBT_CATEGORY, roundMoney } from '@/lib/debts'
import { fmt } from '@/lib/format'
import { groupAmount } from '@/lib/amount'
import { fmtGrams, fmtRate, perGram, priceAge, roundGrams, type GoldPrice } from '@/lib/gold'
import { persistNow } from '@/lib/query/client'
import { ADD_DEBT_ENTRY, ADD_EXPENSE, type DebtEntryDraft, type ExpenseDraft } from '@/lib/query/mutations'
import { AmountChip, AmountInput, DateChips, ErrorText, FieldLabel, MoneyField, PayerChips, PrimaryButton } from '../debtUi/DebtUi'
import type { DebtView } from '../queries'

type Method = 'gold' | 'cash'

// A payment towards a gold debt, picked each time:
// - in gold: a 'payment' entry in grams, always outside the budget;
// - in cash: the AED paid, turned into grams at today's price or a rate the
//   user agreed. On a debt that counts as spending it's an expense with
//   debt_grams (so it's in History and the budget); otherwise a 'payment'
//   entry in grams with cash_amount.
export default function GoldPaymentSheet({ debt, data, price, onClose }: { debt: DebtView; data: ExpenseAddData; price: GoldPrice | null | undefined; onClose: () => void }) {
  const queryClient = useQueryClient()
  const addExpense = useMutation<void, Error, ExpenseDraft>({ mutationKey: ADD_EXPENSE })
  const addEntry = useMutation<void, Error, DebtEntryDraft>({ mutationKey: ADD_DEBT_ENTRY })
  const [method, setMethod] = useState<Method>('gold')
  const [grams, setGrams] = useState('')
  const [cash, setCash] = useState('')
  // Empty: today's price.
  const [rate, setRate] = useState('')
  const [paidBy, setPaidBy] = useState(data.currentUserId)
  const [date, setDate] = useState(todayDate())
  const [note, setNote] = useState('')

  const karat = debt.gold_karat ?? 24
  const left = debt.balance.left
  const live = price ? perGram(price, karat) : null
  const rateValue = rate !== '' ? parseFloat(rate) : live
  const cashValue = parseFloat(cash)
  const byCash = method === 'cash'
  // What a cash payment settles; within 0.01 g of what's left counts as paying it off.
  let settled = byCash
    ? (cashValue > 0 && rateValue && rateValue > 0 ? roundGrams(cashValue / rateValue) : NaN)
    : parseFloat(grams)
  if (byCash && Math.abs(settled - left) <= 0.01) settled = left
  const valid = settled > 0
  const tooMuch = valid && settled > left
  const needsRate = byCash && !(rateValue && rateValue > 0)
  const counts = byCash && debt.counts_as_spending
  const category = debt.categories ?? (debt.pending ? DEBT_CATEGORY : null)
  const missingCategory = counts && !debt.category_id && !debt.pending
  const ready = valid && !tooMuch && !missingCategory
  const month = MONTHS[Number(date.slice(5, 7)) - 1]
  const lastGold = debt.activity.find(a => a.type === 'payment' && a.cash === null)
  const lastCash = debt.activity.find(a => a.type === 'payment' && a.cash !== null)

  function switchMethod(m: Method) {
    setMethod(m)
    setGrams('')
    setCash('')
  }

  function save() {
    if (!ready) return
    const createdAt = new Date().toISOString()
    const payer = data.members.find(m => m.id === paidBy)
    const gramsValue = roundGrams(settled)
    if (counts) {
      addExpense.mutate({
        id: crypto.randomUUID(),
        group_id: debt.group_id,
        category_id: debt.category_id,
        paid_by: paidBy,
        amount: roundMoney(cashValue),
        debt_grams: gramsValue,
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
        amount: gramsValue,
        ...(byCash && { cash_amount: roundMoney(cashValue) }),
        entry_date: date,
        paid_by: paidBy,
        note: note.trim() || null,
        created_at: createdAt,
      })
    }
    persistNow(queryClient)
    onClose()
  }

  const after = valid && !tooMuch ? roundGrams(left - settled) : null

  return (
    <BottomSheet open onClose={onClose} labelledBy="record-payment-title">
      <div className="pt-4">
        <h2 id="record-payment-title" className="text-section font-extrabold" style={{ color: 'var(--ink)' }}>Pay towards {debt.name}</h2>
        <p className="text-meta font-medium" style={{ color: 'var(--muted)' }}>{fmtGrams(left)} of {karat}K gold left</p>
      </div>

      <div className="pt-4">
        <Segmented
          label="Paid in"
          options={[{ value: 'gold', label: 'In gold' }, { value: 'cash', label: 'In cash' }]}
          value={method}
          onChange={switchMethod}
          track="var(--track)"
        />
      </div>

      {byCash ? (
        <div className="pt-5">
          <AmountInput id="payment-cash" label="Cash paid" value={cash} onChange={setCash} autoFocus />
          <div className="flex gap-2 flex-wrap justify-center mt-3">
            {lastCash?.cash && <AmountChip label={`Last time: ${fmt(lastCash.cash)}`} onClick={() => setCash(String(lastCash.cash))} />}
            {rateValue && rateValue > 0 ? <AmountChip label={`Pay off: ${fmt(roundMoney(left * rateValue))}`} onClick={() => setCash(String(roundMoney(left * rateValue)))} /> : null}
          </div>
          <div className="pt-4">
            <FieldLabel htmlFor="payment-rate">Rate for 1 g of {karat}K</FieldLabel>
            <MoneyField id="payment-rate" value={rate} onChange={setRate} placeholder={live ? fmtRate(live) : 'Agreed rate'} />
            <p className="text-meta font-medium mt-1.5" style={{ color: 'var(--muted)' }}>
              {live && price
                ? `Today’s price, updated ${priceAge(price.pricedAt)}. Change it if you agreed another rate.`
                : price === undefined ? 'Getting today’s price…' : 'Today’s price is unavailable. Enter the rate you agreed.'}
            </p>
          </div>
        </div>
      ) : (
        <div className="pt-5">
          <AmountInput id="payment-grams" label="Gold given back" value={grams} onChange={setGrams} autoFocus grams />
          <div className="flex gap-2 flex-wrap justify-center mt-3">
            {lastGold && lastGold.amount <= left && <AmountChip label={`Last time: ${fmtGrams(lastGold.amount)}`} onClick={() => setGrams(String(lastGold.amount))} />}
            <AmountChip label={`Pay off: ${fmtGrams(left)}`} onClick={() => setGrams(String(left))} />
          </div>
        </div>
      )}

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
          {counts
            ? `Counts in ${month}’s spending${category ? ` under ${category.name}` : ''}.`
            : 'Kept outside your budget: it only lowers what’s left.'}
        </p>
        {byCash && valid && rateValue && (
          <p style={{ color: 'var(--ink-2)' }}>Settles {fmtGrams(settled)} at {CURRENCY} {fmtRate(rateValue)} a gram of {karat}K.</p>
        )}
        {after !== null && (
          <p className="flex items-center gap-1.5" style={{ color: 'var(--income-text)' }}>
            <CheckCircle size={15} weight="fill" />
            {after > 0 ? `Leaves ${fmtGrams(after)} to pay` : 'Pays it off'}
          </p>
        )}
      </div>

      {tooMuch && <div className="pt-3"><ErrorText>That’s more than the {fmtGrams(left)} left. If you owe more, use Update balance first.</ErrorText></div>}
      {missingCategory && (
        <div className="pt-3">
          <ErrorText>
            This debt has no category for its payments. <Link href={`/debts/${debt.id}/edit`} className="underline">Choose one</Link> first.
          </ErrorText>
        </div>
      )}

      <div className="pt-5">
        <PrimaryButton ready={ready} onClick={save} icon={<PlusCircle size={18} weight="fill" />}>
          {needsRate
            ? 'Enter the rate'
            : !valid
              ? byCash ? 'Enter the cash paid' : 'Enter the grams'
              : tooMuch
                ? 'More than what’s left'
                : byCash ? `Record ${CURRENCY} ${groupAmount(cash)} payment` : `Record ${groupAmount(grams)} g payment`}
        </PrimaryButton>
      </div>
    </BottomSheet>
  )
}
