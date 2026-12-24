'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ArrowsClockwise, CalendarBlank, CaretLeft, CaretRight, FloppyDisk, Lightning, Lock, NotePencil, Plus, Trash } from '@phosphor-icons/react'
import CategoryIcon from '@/features/common/CategoryIcon'
import IncomeIcon from '@/features/common/IncomeIcon'
import AddCategorySheet from '@/features/common/AddCategorySheet'
import ConfirmSheet from '@/features/common/ConfirmSheet'
import { DELETE_EXPENSE, UPDATE_EXPENSE, type ExpenseDelete, type ExpenseUpdate } from '@/lib/query/mutations'
import { persistNow } from '@/lib/query/client'
import { CURRENCY } from '@/lib/constants'
import { cleanAmount, groupAmount } from '@/lib/amount'
import { INCOME_COLOR, isIncome } from '@/lib/transactions'
import { useDebts, useDebtsEnabled } from '@/features/debts/queries'
import type { ExpenseAddData } from '@/features/expenseAdd/queries'
import type { ExpRow } from '@/features/history/derive'
import type { Category } from '@/types'

type Props = { data: ExpenseAddData; row: ExpRow }

// expense_date is a plain YYYY-MM-DD; format it in UTC so the viewer's zone can't shift the day.
const dateLabel = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString('en-AE', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

const sameAmount = (a: string, b: number) => Math.round(parseFloat(a || '0') * 100) === Math.round(Number(b) * 100)

export default function TxnEditForm({ data, row }: Props) {
  const router = useRouter()
  const queryClient = useQueryClient()
  // Run from the mutation defaults, so they're queued while offline and survive this screen closing.
  const updateExpense = useMutation<void, Error, ExpenseUpdate>({ mutationKey: UPDATE_EXPENSE })
  const deleteExpense = useMutation<void, Error, ExpenseDelete>({ mutationKey: DELETE_EXPENSE })

  const { members, groupId } = data
  const income = isIncome(row)
  const applePay = row.source === 'apple_pay'
  const goldPayment = row.debt_grams != null
  // The amount is what was paid (Apple Pay) or tied to the grams it settled (gold).
  const amountLocked = applePay || goldPayment

  const [categories, setCategories] = useState<Category[]>(data.categories)
  const [addingCategory, setAddingCategory] = useState(false)
  const [amount, setAmount] = useState(String(Number(row.amount)))
  const [categoryId, setCategoryId] = useState<string | null>(row.category_id)
  const [paidBy, setPaidBy] = useState(row.paid_by)
  const [note, setNote] = useState(row.note ?? '')
  const [date, setDate] = useState(row.expense_date)
  const [confirmingDelete, setConfirmingDelete] = useState(false)

  const debts = useDebts({ enabled: useDebtsEnabled() })
  const debt = row.debt_id ? debts?.find(d => d.id === row.debt_id) : undefined

  const category = categories.find(c => c.id === categoryId)
  const parsed = parseFloat(amount)
  const validAmount = amountLocked || (!isNaN(parsed) && parsed > 0)
  const changed = !sameAmount(amount, row.amount)
    || (!income && categoryId !== row.category_id)
    || paidBy !== row.paid_by
    || note.trim() !== (row.note ?? '')
    || date !== row.expense_date
  const ready = changed && validAmount && !!date && (income || !!category)
  const learnsShop = applePay && !income && categoryId !== row.category_id && !!(row.note ?? '').trim()

  const saveLabel = !changed
    ? 'No changes to save'
    : !validAmount
      ? 'Enter an amount'
      : !income && !category
        ? 'Choose a category'
        : 'Save changes'

  async function handleSave() {
    if (!ready) return
    const payer = members.find(m => m.id === paidBy)
    updateExpense.mutate({
      id: row.id,
      category_id: income ? null : categoryId,
      paid_by: paidBy,
      amount: amountLocked ? Number(row.amount) : Math.round(parsed * 100) / 100,
      note: note.trim() || null,
      expense_date: date,
      profiles: payer ? { display_name: payer.display_name, avatar_color: payer.avatar_color } : null,
      categories: category ? { name: category.name, icon: category.icon, color: category.color, bg_color: category.bg_color } : null,
    })
    // Save the queued edit now, in case the app is closed or reloads offline.
    await persistNow(queryClient)
    router.back()
  }

  async function handleDelete() {
    deleteExpense.mutate({ id: row.id })
    setConfirmingDelete(false)
    await persistNow(queryClient)
    router.back()
  }

  const shownAmount = groupAmount(amount)
  const title = row.note || (income ? 'Income' : row.categories?.name) || 'Transaction'

  return (
    <div className="flex flex-col min-h-screen" style={{ background: 'var(--background)' }}>
      <div className="flex items-center justify-between px-5 pt-12">
        <button onClick={() => router.back()} aria-label="Back" className="w-11 h-11 rounded-[14px] flex items-center justify-center" style={{ background: 'var(--card)', border: '1px solid var(--line)', color: 'var(--ink)' }}>
          <CaretLeft size={16} weight="bold" />
        </button>
        <h1 className="text-section font-extrabold" style={{ color: 'var(--ink)' }}>{income ? 'Income' : 'Expense'}</h1>
        <button onClick={() => setConfirmingDelete(true)} aria-label="Delete transaction" className="w-11 h-11 rounded-[14px] flex items-center justify-center" style={{ background: 'var(--danger-soft)', color: 'var(--danger-text)' }}>
          <Trash size={17} weight="bold" />
        </button>
      </div>

      {/* What it is */}
      <div className="flex flex-col items-center px-5 pt-5 text-center">
        {income
          ? <IncomeIcon size={52} iconSize={26} radius={16} />
          : category && <CategoryIcon icon={category.icon} color={category.color} bg_color={category.bg_color} size={52} iconSize={26} radius={16} />}
        <div className="text-section font-extrabold mt-3 max-w-full truncate" style={{ color: 'var(--ink)' }}>{title}</div>
        <label htmlFor="amount" className="sr-only">Amount</label>
        <div className="flex items-baseline justify-center gap-2 mt-2">
          <span className="text-title font-bold shrink-0" style={{ color: 'var(--muted)' }}>{income ? `+ ${CURRENCY}` : CURRENCY}</span>
          <input
            id="amount"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            placeholder="0"
            value={shownAmount}
            readOnly={amountLocked}
            aria-describedby={amountLocked ? 'amount-locked' : undefined}
            onChange={e => setAmount(cleanAmount(e.target.value))}
            className="text-display font-extrabold tracking-tight leading-none tabular-nums bg-transparent outline-none min-w-0 text-center"
            style={{ color: income ? INCOME_COLOR : 'var(--ink)', width: `${Math.max(1, shownAmount.length) + 0.5}ch`, maxWidth: '100%' }}
          />
        </div>
        {amountLocked && (
          <p id="amount-locked" className="flex items-center gap-1 mt-2 text-meta font-semibold" style={{ color: 'var(--muted)' }}>
            <Lock size={12} weight="bold" aria-hidden="true" />
            {applePay ? 'The amount is what Apple Pay logged' : 'The amount is set by the grams it paid off'}
          </p>
        )}
        {(applePay || debt || row.recurring_id) && (
          <div className="flex flex-wrap justify-center gap-1.5 mt-3">
            {applePay && (
              <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-label font-bold" style={{ background: 'var(--subtle)', color: 'var(--ink-2)' }}>
                <Lightning size={11} weight="fill" aria-hidden="true" />Logged by Apple Pay
              </span>
            )}
            {debt && (
              <span className="inline-flex items-center rounded-full px-2.5 py-1 text-label font-bold" style={{ background: 'var(--subtle)', color: 'var(--ink-2)' }}>
                Payment towards {debt.name}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Category (expenses only) */}
      {!income && (
        <div className="px-5 pt-6">
          <div className="text-body font-bold mb-2.5" style={{ color: 'var(--ink-2)' }}>Category</div>
          <div className="grid grid-cols-4 gap-2">
            {categories.map(cat => {
              const selected = categoryId === cat.id
              return (
                <button
                  key={cat.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setCategoryId(cat.id)}
                  className="flex flex-col items-center gap-1.5 rounded-[16px] px-1 pt-2.5 pb-2 min-h-20 transition-colors"
                  style={selected
                    ? { background: `color-mix(in srgb, ${cat.color} 16%, var(--card))`, boxShadow: `inset 0 0 0 2px ${cat.color}` }
                    : { background: 'var(--card)', boxShadow: 'inset 0 0 0 1px var(--hairline)' }}
                >
                  <CategoryIcon icon={cat.icon} color={cat.color} bg_color={selected ? 'var(--card)' : cat.bg_color} size={38} iconSize={19} radius={12} />
                  {/* A long single word (Entertainment) steps down a size so it stays inside its tile. */}
                <span className={`${cat.name.length > 11 ? 'text-label tracking-tight' : 'text-meta'} leading-tight text-center line-clamp-2 max-w-full break-words`} style={{ color: 'var(--ink)', fontWeight: selected ? 700 : 600 }}>{cat.name}</span>
                </button>
              )
            })}
            <button
              type="button"
              onClick={() => setAddingCategory(true)}
              className="flex flex-col items-center gap-1.5 rounded-[16px] px-1 pt-2.5 pb-2 min-h-20"
              style={{ color: 'var(--primary-text)', boxShadow: 'inset 0 0 0 1.5px var(--primary-line)' }}
            >
              <span className="flex items-center justify-center rounded-[12px]" style={{ width: 38, height: 38, background: 'var(--primary-soft)' }}>
                <Plus size={18} weight="bold" />
              </span>
              <span className="text-meta font-bold leading-tight">New</span>
            </button>
          </div>
          {learnsShop && (
            <p className="mt-2.5 text-meta font-semibold" style={{ color: 'var(--muted)' }}>
              Next time you pay at {row.note}, Huddle files it under {category?.name ?? 'this category'}.
            </p>
          )}
        </div>
      )}
      <AddCategorySheet
        open={addingCategory}
        onClose={() => setAddingCategory(false)}
        groupId={groupId}
        existing={categories}
        onCreated={cat => {
          setCategories(prev => [...prev, cat])
          setCategoryId(cat.id)
        }}
      />

      {/* Paid by / Received by */}
      <div className="px-5 pt-5">
        <div className="text-body font-bold mb-2.5" style={{ color: 'var(--ink-2)' }}>{income ? 'Received by' : 'Paid by'}</div>
        <div className="flex gap-2 flex-wrap">
          {members.map(m => {
            const selected = paidBy === m.id
            const name = m.id === data.currentUserId ? 'You' : m.display_name.split(' ')[0]
            return (
              <button
                key={m.id}
                type="button"
                aria-pressed={selected}
                onClick={() => setPaidBy(m.id)}
                className="flex items-center gap-2 rounded-full min-h-11 pl-1 pr-3.5 text-body transition-colors"
                style={selected
                  ? { background: 'var(--primary)', color: '#fff', fontWeight: 700 }
                  : { background: 'var(--card)', color: 'var(--ink)', border: '1px solid var(--line)', fontWeight: 600 }}
              >
                <span className="rounded-full flex items-center justify-center font-extrabold flex-shrink-0 text-meta"
                  style={{ width: 32, height: 32, background: selected ? 'rgba(255,255,255,.22)' : m.avatar_color, color: '#fff' }}>
                  {m.display_name.charAt(0).toUpperCase()}
                </span>
                {name}
              </button>
            )
          })}
        </div>
      </div>

      {/* Note + Date */}
      <div className="px-5 pt-5 flex flex-col gap-2.5">
        <div className="flex items-center gap-3 rounded-[15px] px-4 py-3.5" style={{ background: 'var(--card)', border: '1px solid var(--hairline)' }}>
          <NotePencil size={18} style={{ color: 'var(--muted)' }} aria-hidden="true" />
          <input
            type="text"
            aria-label="Note"
            placeholder="What was it for? (optional)"
            value={note}
            onChange={e => setNote(e.target.value)}
            className="flex-1 text-input font-semibold bg-transparent outline-none min-w-0"
            style={{ color: 'var(--ink)' }}
          />
        </div>
        {/* The native picker sits invisibly over the row so it opens on tap. */}
        <label
          className="relative flex items-center gap-3 rounded-[15px] px-4 min-h-12 cursor-pointer focus-within:outline-2 focus-within:outline-offset-2"
          style={{ background: 'var(--card)', border: '1px solid var(--hairline)', color: 'var(--ink)', outlineColor: 'var(--focus-ring)' }}
        >
          <CalendarBlank size={18} style={{ color: 'var(--muted)' }} aria-hidden="true" />
          <span className="flex-1 text-row font-semibold">{date ? dateLabel(date) : 'Pick a date'}</span>
          <CaretRight size={14} weight="bold" style={{ color: 'var(--icon-subtle)' }} aria-hidden="true" />
          <input
            type="date"
            aria-label="Date"
            value={date}
            onChange={e => e.target.value && setDate(e.target.value)}
            className="absolute inset-0 opacity-0 cursor-pointer text-input"
          />
        </label>
      </div>

      {row.recurring_id && (
        <Link
          href={`/recurring/${row.recurring_id}`}
          className="mx-5 mt-4 flex items-center gap-3 rounded-[15px] px-4 py-3"
          style={{ background: 'var(--card)', border: '1px solid var(--hairline)', color: 'var(--ink)' }}
        >
          <ArrowsClockwise size={18} weight="bold" style={{ color: 'var(--primary-text)' }} aria-hidden="true" />
          <span className="flex-1 min-w-0">
            <span className="block text-body font-bold">Part of a recurring {income ? 'income' : 'payment'}</span>
            <span className="block text-meta font-medium mt-0.5" style={{ color: 'var(--muted)' }}>Changes here are for this one only. Edit the repeating one for future ones.</span>
          </span>
          <CaretRight size={14} weight="bold" style={{ color: 'var(--icon-subtle)' }} aria-hidden="true" />
        </Link>
      )}

      <ConfirmSheet
        open={confirmingDelete}
        onClose={() => setConfirmingDelete(false)}
        onConfirm={handleDelete}
        icon={<Trash size={24} weight="bold" />}
        title="Delete transaction?"
        description="It'll be removed from the totals for everyone in the group. This can't be undone."
        confirmLabel="Delete"
      />

      <div className="sticky bottom-0 px-5 mt-auto pt-6 pb-[calc(env(safe-area-inset-bottom)+16px)]" style={{ background: 'linear-gradient(180deg,rgba(246,243,238,0),var(--background) 38%)' }}>
        <button
          onClick={handleSave}
          disabled={!ready}
          className="w-full flex items-center justify-center gap-2.5 rounded-[17px] py-4 text-row font-extrabold transition-colors disabled:cursor-not-allowed"
          style={ready
            ? { background: 'var(--primary)', color: '#fff', boxShadow: '0 14px 24px -10px rgba(59,111,246,.7)' }
            : { background: 'var(--disabled)', color: 'var(--disabled-ink)' }}
        >
          {ready && <FloppyDisk size={18} weight="fill" />}
          <span className="truncate">{saveLabel}</span>
        </button>
      </div>
    </div>
  )
}
