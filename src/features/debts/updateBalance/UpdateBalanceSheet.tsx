'use client'

import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { CheckCircle, NotePencil } from '@phosphor-icons/react'
import BottomSheet from '@/features/common/BottomSheet'
import Segmented from '@/features/common/Segmented'
import { todayDate } from '@/features/dashboard/dates'
import { groupAmount } from '@/lib/amount'
import { CURRENCY } from '@/lib/constants'
import { roundMoney } from '@/lib/debts'
import { fmt } from '@/lib/format'
import { persistNow } from '@/lib/query/client'
import { ADD_DEBT_ENTRY, type DebtEntryDraft } from '@/lib/query/mutations'
import { fmtGrams } from '@/lib/gold'
import { AmountChip, AmountInput, DateChips, FieldLabel, PrimaryButton, debtAmount } from '../debtUi/DebtUi'
import type { DebtView } from '../queries'

type Mode = 'charge' | 'set'

// Changes the balance without a payment, so the budget isn't touched: a charge
// (interest, a fee, borrowed more), or what the lender says is owed, saved as a
// correction for the difference.
export default function UpdateBalanceSheet({ debt, onClose }: { debt: DebtView; onClose: () => void }) {
  const queryClient = useQueryClient()
  const addEntry = useMutation<void, Error, DebtEntryDraft>({ mutationKey: ADD_DEBT_ENTRY })
  const [mode, setMode] = useState<Mode>('charge')
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(todayDate())
  const [note, setNote] = useState('')

  const left = debt.balance.left
  // A gold debt's balance is in grams.
  const gold = debt.unit === 'gold'
  const value = parseFloat(amount)
  // A charge must add something; "what I owe" may be 0 (paid off).
  const typed = mode === 'charge' ? value > 0 : amount !== '' && value >= 0
  const change = typed ? roundMoney(mode === 'charge' ? value : value - left) : 0
  const ready = typed && change !== 0
  const after = roundMoney(left + change)

  function switchMode(next: Mode) {
    setMode(next)
    setAmount('')
  }

  function save() {
    if (!ready) return
    addEntry.mutate({
      id: crypto.randomUUID(),
      debt_id: debt.id,
      group_id: debt.group_id,
      type: mode === 'charge' ? 'charge' : 'correction',
      amount: change,
      entry_date: mode === 'charge' ? date : todayDate(),
      paid_by: null,
      note: note.trim() || null,
      created_at: new Date().toISOString(),
    })
    persistNow(queryClient)
    onClose()
  }

  const label = !typed
    ? 'Enter an amount'
    : change === 0
      ? 'That’s what’s left already'
      : mode === 'charge'
        ? gold ? `Add ${groupAmount(amount)} g` : `Add ${CURRENCY} ${groupAmount(amount)} charge`
        : after <= 0 ? 'Mark as paid off' : gold ? `Set to ${groupAmount(amount)} g` : `Set to ${CURRENCY} ${groupAmount(amount)}`

  return (
    <BottomSheet open onClose={onClose} labelledBy="update-balance-title">
      <div className="pt-4">
        <h2 id="update-balance-title" className="text-section font-extrabold" style={{ color: 'var(--ink)' }}>Update balance</h2>
        <p className="text-meta font-medium" style={{ color: 'var(--muted)' }}>{debtAmount(debt.unit, Math.max(0, left))} left now. This doesn’t count as spending.</p>
      </div>

      <div className="pt-4">
        <Segmented
          label="How"
          options={[{ value: 'charge', label: gold ? 'Borrowed more' : 'Add a charge' }, { value: 'set', label: 'Set what I owe' }]}
          value={mode}
          onChange={switchMode}
          track="var(--track)"
        />
      </div>

      <div className="pt-5">
        <AmountInput
          id="balance-amount"
          label={gold
            ? mode === 'charge' ? 'More gold borrowed, in grams' : 'Grams the lender says you owe'
            : mode === 'charge' ? 'Interest, a fee, or more borrowed' : 'What the lender says you owe'}
          value={amount}
          onChange={setAmount}
          autoFocus
          grams={gold}
        />
        {mode === 'set' && left > 0 && (
          <div className="flex justify-center mt-3">
            <AmountChip label="It’s paid off: 0" onClick={() => setAmount('0')} />
          </div>
        )}
      </div>

      {mode === 'charge' && (
        <div className="pt-5">
          <FieldLabel>Date</FieldLabel>
          <DateChips label="Date" value={date} onChange={setDate} />
        </div>
      )}

      <div className="pt-4">
        <div className="flex items-center gap-3 rounded-[15px] px-4 py-3" style={{ background: 'var(--card)', border: '1px solid var(--hairline)' }}>
          <NotePencil size={18} style={{ color: 'var(--muted)' }} />
          <input
            type="text"
            aria-label="Note"
            placeholder={mode === 'charge' ? 'What for? (optional)' : 'e.g. December statement (optional)'}
            value={note}
            onChange={e => setNote(e.target.value)}
            className="flex-1 text-input font-semibold bg-transparent outline-none"
            style={{ color: 'var(--ink)' }}
          />
        </div>
      </div>

      {ready && (
        <p className="pt-3 flex items-center gap-1.5 text-meta font-semibold" style={{ color: 'var(--ink-2)' }}>
          <CheckCircle size={15} weight="fill" style={{ color: 'var(--primary-text)' }} />
          {after <= 0
            ? 'Marks it as paid off'
            : `New balance ${debtAmount(debt.unit, after)}${mode === 'set' ? ` (${change > 0 ? '+' : '−'}${gold ? fmtGrams(Math.abs(change)) : fmt(Math.abs(change))})` : ''}`}
        </p>
      )}

      <div className="pt-5">
        <PrimaryButton ready={ready} onClick={save}>{label}</PrimaryButton>
      </div>
    </BottomSheet>
  )
}
