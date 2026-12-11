'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { useIsMutating, useMutation, useQueryClient } from '@tanstack/react-query'
import { CheckCircle, Plus, Trash } from '@phosphor-icons/react'
import AddCategorySheet from '@/features/common/AddCategorySheet'
import CategoryIcon from '@/features/common/CategoryIcon'
import ConfirmSheet from '@/features/common/ConfirmSheet'
import Toggle from '@/features/common/Toggle'
import ExpenseAddSkeleton from '@/features/expenseAdd/expenseAddSkeleton/ExpenseAddSkeleton'
import { useExpenseAddData, type ExpenseAddData } from '@/features/expenseAdd/queries'
import { cleanAmount, groupAmount } from '@/lib/amount'
import { CURRENCY } from '@/lib/constants'
import { DEBT_CATEGORY, DEBT_TYPE_LABEL, DEBT_TYPES, roundMoney } from '@/lib/debts'
import { persistNow } from '@/lib/query/client'
import {
  ADD_DEBT, DELETE_DEBT, UPDATE_DEBT,
  type DebtDelete, type DebtDraft, type DebtFields, type DebtUpdate,
} from '@/lib/query/mutations'
import type { Category, DebtType } from '@/types'
import { AmountInput, BackButton, DebtIcon, ErrorText, FieldLabel, HeaderTitle, PrimaryButton } from '../debtUi/DebtUi'
import { useDebts, type DebtView } from '../queries'

// /debts/new, and /debts/[id]/edit when there's an id.
export default function DebtFormScreen() {
  const { id } = useParams<{ id?: string }>()
  const data = useExpenseAddData()
  const debts = useDebts()
  // Deleting from this screen hides the form before the screen navigates away.
  const deleting = useIsMutating({
    mutationKey: DELETE_DEBT,
    predicate: m => !!id && (m.state.variables as DebtDelete | undefined)?.id === id,
  })

  if (!data || (id && !debts) || deleting > 0) return <ExpenseAddSkeleton />
  const editing = id ? debts?.find(d => d.id === id) : undefined

  if (id && !editing) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen px-5 text-center" style={{ background: 'var(--background)' }}>
        <p className="text-row font-bold" style={{ color: 'var(--ink)' }}>This debt isn&apos;t in your group</p>
        <Link href="/debts" className="mt-3 text-body font-bold" style={{ color: 'var(--primary-text)' }}>Back to debts</Link>
      </div>
    )
  }

  return <DebtForm key={`${data.groupId}:${editing?.id ?? 'new'}`} data={data} editing={editing} />
}

const display = (c: Pick<Category, 'name' | 'icon' | 'color' | 'bg_color'>) => ({ name: c.name, icon: c.icon, color: c.color, bg_color: c.bg_color })
const isDebtCategory = (c: Category) => c.name.trim().toLowerCase() === DEBT_CATEGORY.name.toLowerCase()

const chipOn: React.CSSProperties = { background: 'var(--inverse)', color: 'var(--on-inverse)', fontWeight: 700 }
const chipOff: React.CSSProperties = { background: 'var(--card)', color: 'var(--ink)', border: '1px solid var(--line)', fontWeight: 600 }
const field: React.CSSProperties = { background: 'var(--card)', border: '1px solid var(--hairline)', color: 'var(--ink)' }

function DebtForm({ data, editing }: { data: ExpenseAddData; editing?: DebtView }) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const addDebt = useMutation<void, Error, DebtDraft>({ mutationKey: ADD_DEBT })
  const updateDebt = useMutation<void, Error, DebtUpdate>({ mutationKey: UPDATE_DEBT })
  const deleteDebt = useMutation<void, Error, DebtDelete>({ mutationKey: DELETE_DEBT })

  const [categories, setCategories] = useState<Category[]>(data.categories)
  const [addingCategory, setAddingCategory] = useState(false)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [name, setName] = useState(editing?.name ?? '')
  const [lender, setLender] = useState(editing?.lender ?? '')
  const [type, setType] = useState<DebtType>(editing?.type ?? 'loan')
  const [opening, setOpening] = useState(editing ? String(editing.opening_balance) : '')
  const [full, setFull] = useState(editing?.original_amount ? String(editing.original_amount) : '')
  const [counts, setCounts] = useState(editing?.counts_as_spending ?? true)
  // Until the user flips the switch, a new credit card defaults to outside the
  // budget: what was bought on the card is usually logged already.
  const [countsTouched, setCountsTouched] = useState(!!editing)
  const [categoryId, setCategoryId] = useState<string | null>(editing?.category_id ?? null)

  // "Loans & EMIs": the group's own once it exists, else made by the server on save.
  const debtCategory = categories.find(isDebtCategory)
  // An unsynced debt still gets the server's category; a synced one whose category was deleted needs a pick.
  const serverPicks = !debtCategory && (!editing || !!editing.pending)
  const chosenId = categoryId ?? debtCategory?.id ?? null
  const chosen = categories.find(c => c.id === chosenId)
  const ordered = debtCategory ? [debtCategory, ...categories.filter(c => c !== debtCategory)] : categories

  const openingValue = parseFloat(opening)
  // A card has no fixed amount borrowed to measure progress against.
  const fullValue = full && type !== 'credit_card' ? parseFloat(full) : null
  const trimmedName = name.trim()
  const fullTooSmall = fullValue !== null && openingValue > 0 && fullValue < openingValue
  const needsCategory = counts && !chosenId && !serverPicks
  const reason = !trimmedName
    ? 'Name the debt'
    : !(openingValue > 0)
      ? 'Enter what’s left to pay'
      : fullTooSmall
        ? 'Check the full amount'
        : needsCategory
          ? 'Choose a category'
          : null

  function pickType(t: DebtType) {
    setType(t)
    if (!countsTouched) setCounts(t !== 'credit_card')
  }

  function save() {
    if (reason) return
    const now = new Date().toISOString()
    const debt: DebtFields = {
      id: editing?.id ?? crypto.randomUUID(),
      group_id: editing?.group_id ?? data.groupId,
      name: trimmedName,
      lender: lender.trim() || null,
      type,
      opening_balance: roundMoney(openingValue),
      original_amount: fullValue ? roundMoney(fullValue) : null,
      counts_as_spending: counts,
      category_id: chosenId,
    }
    if (editing) {
      updateDebt.mutate({ debt, updated_at: now, categories: chosen ? display(chosen) : null })
      persistNow(queryClient)
      router.back()
    } else {
      addDebt.mutate({ debt, created_at: now, categories: chosen ? display(chosen) : DEBT_CATEGORY })
      persistNow(queryClient)
      router.replace(`/debts/${debt.id}`)
    }
  }

  function remove() {
    if (!editing) return
    deleteDebt.mutate({ id: editing.id })
    persistNow(queryClient)
    router.replace('/debts')
  }

  const spendingChanged = editing && counts !== editing.counts_as_spending && editing.activity.some(a => a.type === 'payment')

  return (
    <div className="flex flex-col min-h-screen pb-10" style={{ background: 'var(--background)' }}>
      <div className="flex items-center justify-between px-5 pt-12">
        <BackButton fallback={editing ? `/debts/${editing.id}` : '/debts'} />
        <HeaderTitle title={editing ? 'Edit debt' : 'Add debt'} subtitle={`in ${data.groupName}`} />
        {editing ? (
          <button type="button" onClick={() => setConfirmingDelete(true)} aria-label="Delete debt" className="w-11 h-11 shrink-0 rounded-[14px] flex items-center justify-center" style={{ background: 'var(--danger-soft)', color: 'var(--danger-text)' }}>
            <Trash size={17} weight="bold" />
          </button>
        ) : (
          <div className="w-11 h-11 shrink-0" aria-hidden="true" />
        )}
      </div>

      <div className="px-5 pt-6">
        <AmountInput id="debt-left" label={editing ? 'Left to pay when you added it' : 'Left to pay'} value={opening} onChange={setOpening} autoFocus={!editing} />
        {editing && (
          <p className="text-meta font-medium text-center mt-2" style={{ color: 'var(--muted)' }}>
            To change what’s left now, use Update balance.
          </p>
        )}
      </div>

      <div className="px-5 pt-6">
        <FieldLabel htmlFor="debt-name">What is it?</FieldLabel>
        <input
          id="debt-name"
          type="text"
          autoComplete="off"
          placeholder="e.g. Car loan"
          value={name}
          onChange={e => setName(e.target.value)}
          className="w-full rounded-[15px] px-4 py-3.5 text-input font-semibold outline-none"
          style={field}
        />
      </div>

      <div className="px-5 pt-5">
        <FieldLabel>Type</FieldLabel>
        <div role="radiogroup" aria-label="Type" className="grid grid-cols-2 gap-2">
          {DEBT_TYPES.map(t => {
            const selected = type === t
            return (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => pickType(t)}
                className="flex items-center gap-2.5 rounded-[15px] pl-2 pr-3 min-h-12 text-body transition-colors"
                style={selected ? chipOn : chipOff}
              >
                <DebtIcon type={t} size={32} iconSize={16} radius={10} />
                {DEBT_TYPE_LABEL[t]}
              </button>
            )
          })}
        </div>
      </div>

      <div className="px-5 pt-5">
        <FieldLabel htmlFor="debt-lender">Who do you owe?</FieldLabel>
        <input
          id="debt-lender"
          type="text"
          autoComplete="off"
          placeholder="Bank or person (optional)"
          value={lender}
          onChange={e => setLender(e.target.value)}
          className="w-full rounded-[15px] px-4 py-3.5 text-input font-semibold outline-none"
          style={field}
        />
      </div>

      {type !== 'credit_card' && <div className="px-5 pt-5">
        <FieldLabel htmlFor="debt-full">Full amount borrowed</FieldLabel>
        <div className="flex items-center gap-2 rounded-[15px] px-4 py-3.5" style={field}>
          <span className="text-input font-bold" style={{ color: 'var(--muted)' }}>{CURRENCY}</span>
          <input
            id="debt-full"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            placeholder="Optional"
            value={groupAmount(full)}
            onChange={e => setFull(cleanAmount(e.target.value))}
            className="flex-1 min-w-0 text-input font-semibold tabular-nums bg-transparent outline-none"
            style={{ color: 'var(--ink)' }}
          />
        </div>
        <p className="text-meta font-medium mt-1.5" style={{ color: 'var(--muted)' }}>Shows how much you’ve paid off so far.</p>
        {fullTooSmall && <div className="mt-2"><ErrorText>The full amount can’t be less than what’s left to pay.</ErrorText></div>}
      </div>}

      <div className="px-5 pt-5">
        <div className="flex items-start gap-3 rounded-[15px] px-4 py-3.5" style={{ background: 'var(--card)', border: '1px solid var(--hairline)' }}>
          <div className="flex-1 min-w-0">
            <p className="text-body font-bold" style={{ color: 'var(--ink)' }}>Count payments as spending</p>
            <p className="text-meta font-medium mt-0.5" style={{ color: 'var(--muted)' }}>
              {counts
                ? 'Payments show on Home and in History, in your budget.'
                : 'Payments only lower what’s left. Best for cards whose purchases you already log.'}
            </p>
          </div>
          <Toggle label="Count payments as spending" checked={counts} onChange={v => { setCounts(v); setCountsTouched(true) }} />
        </div>
        {spendingChanged && (
          <p className="text-meta font-medium mt-1.5" style={{ color: 'var(--muted)' }}>Payments already recorded stay as they are.</p>
        )}
      </div>

      {counts && (
        <div className="px-5 pt-5">
          <div className="flex items-baseline justify-between mb-2.5">
            <span className="text-body font-bold" style={{ color: 'var(--ink-2)' }}>Payments go under</span>
          </div>
          <div className="grid grid-cols-4 gap-2">
            {serverPicks && (
              <CategoryTile
                category={DEBT_CATEGORY}
                selected={chosenId === null}
                onClick={() => setCategoryId(null)}
              />
            )}
            {ordered.map(cat => (
              <CategoryTile key={cat.id} category={cat} selected={chosenId === cat.id} onClick={() => setCategoryId(cat.id)} />
            ))}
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
        </div>
      )}

      <AddCategorySheet
        open={addingCategory}
        onClose={() => setAddingCategory(false)}
        groupId={data.groupId}
        existing={categories}
        onCreated={cat => {
          setCategories(prev => [...prev, cat])
          setCategoryId(cat.id)
        }}
      />

      <div className="px-5 pt-7">
        <PrimaryButton ready={!reason} onClick={save} icon={<CheckCircle size={18} weight="fill" />}>
          {reason ?? (editing ? 'Save changes' : `Add ${trimmedName}`)}
        </PrimaryButton>
      </div>

      <ConfirmSheet
        open={confirmingDelete}
        onClose={() => setConfirmingDelete(false)}
        onConfirm={remove}
        title={`Delete ${editing?.name ?? 'this debt'}?`}
        description="Payments that counted as spending stay in History. Its charges and corrections are removed."
        confirmLabel="Delete debt"
      />
    </div>
  )
}

function CategoryTile({ category, selected, onClick }: { category: Pick<Category, 'name' | 'icon' | 'color' | 'bg_color'>; selected: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className="flex flex-col items-center gap-1.5 rounded-[16px] px-1 pt-2.5 pb-2 min-h-20 transition-colors"
      style={selected
        ? { background: `color-mix(in srgb, ${category.color} 16%, var(--card))`, boxShadow: `inset 0 0 0 2px ${category.color}` }
        : { background: 'var(--card)', boxShadow: 'inset 0 0 0 1px var(--hairline)' }}
    >
      <CategoryIcon icon={category.icon} color={category.color} bg_color={selected ? 'var(--card)' : category.bg_color} size={38} iconSize={19} radius={12} />
      <span className="text-meta leading-tight text-center line-clamp-2" style={{ color: 'var(--ink)', fontWeight: selected ? 700 : 600 }}>{category.name}</span>
    </button>
  )
}
