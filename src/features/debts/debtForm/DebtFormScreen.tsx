'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { useIsMutating, useMutation, useQueryClient } from '@tanstack/react-query'
import { CalendarCheck, CheckCircle, LinkSimpleBreak, Plus, Trash } from '@phosphor-icons/react'
import AddCategorySheet from '@/features/common/AddCategorySheet'
import BottomSheet from '@/features/common/BottomSheet'
import CategoryIcon from '@/features/common/CategoryIcon'
import ConfirmSheet from '@/features/common/ConfirmSheet'
import Segmented from '@/features/common/Segmented'
import Toggle from '@/features/common/Toggle'
import { todayDate } from '@/features/dashboard/dates'
import type { RecurringRow } from '@/features/recurring/queries'
import ExpenseAddSkeleton from '@/features/expenseAdd/expenseAddSkeleton/ExpenseAddSkeleton'
import { useExpenseAddData, type ExpenseAddData } from '@/features/expenseAdd/queries'
import { cleanAmount, groupAmount } from '@/lib/amount'
import { CURRENCY } from '@/lib/constants'
import { DEBT_CATEGORY, DEBT_TYPE_LABEL, DEBT_TYPES, roundMoney } from '@/lib/debts'
import { goldValue, type GoldKarat } from '@/lib/gold'
import { fmt } from '@/lib/format'
import { persistNow } from '@/lib/query/client'
import {
  ADD_DEBT, ADD_RECURRING, DELETE_DEBT, DELETE_RECURRING, LINK_RECURRING, UPDATE_DEBT,
  type DebtDelete, type DebtDraft, type DebtFields, type DebtUpdate, type RecurringDelete, type RecurringDraft, type RecurringLink,
} from '@/lib/query/mutations'
import { emiPlan, longDate, occurrence, scheduleLabel } from '@/lib/recurring'
import type { Category, DebtType, DebtUnit } from '@/types'
import {
  AmountInput, BackButton, CountField, DateField, DebtIcon, ErrorText, FieldLabel, GoldPriceLine, HeaderTitle, KaratChips, MoneyField, PayerChips, PrimaryButton, debtAmount,
} from '../debtUi/DebtUi'
import { useGoldPriceWhen } from '../goldPrice'
import { RuleOption, ruleTitle } from '../emiSheet/EmiSheet'
import { newEmi, planFor, useEmis, useLinkableRules } from '../emi'
import { useDebts, type DebtView } from '../queries'

// /debts/new, and /debts/[id]/edit when there's an id.
export default function DebtFormScreen() {
  const { id } = useParams<{ id?: string }>()
  const data = useExpenseAddData()
  const debts = useDebts()
  const emis = useEmis()
  // Deleting from this screen hides the form before the screen navigates away.
  const deleting = useIsMutating({
    mutationKey: DELETE_DEBT,
    predicate: m => !!id && (m.state.variables as DebtDelete | undefined)?.id === id,
  })

  if (!data || (id && (!debts || !emis)) || deleting > 0) return <ExpenseAddSkeleton />
  const editing = id ? debts?.find(d => d.id === id) : undefined

  if (id && !editing) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen px-5 text-center" style={{ background: 'var(--background)' }}>
        <p className="text-row font-bold" style={{ color: 'var(--ink)' }}>This debt isn&apos;t in your group</p>
        <Link href="/debts" className="mt-3 text-body font-bold" style={{ color: 'var(--primary-text)' }}>Back to debts</Link>
      </div>
    )
  }

  return <DebtForm key={`${data.groupId}:${editing?.id ?? 'new'}`} data={data} editing={editing} emi={editing && emis?.get(editing.id)} />
}

const display = (c: Pick<Category, 'name' | 'icon' | 'color' | 'bg_color'>) => ({ name: c.name, icon: c.icon, color: c.color, bg_color: c.bg_color })
const isDebtCategory = (c: Category) => c.name.trim().toLowerCase() === DEBT_CATEGORY.name.toLowerCase()

const chipOn: React.CSSProperties = { background: 'var(--inverse)', color: 'var(--on-inverse)', fontWeight: 700 }
const chipOff: React.CSSProperties = { background: 'var(--card)', color: 'var(--ink)', border: '1px solid var(--line)', fontWeight: 600 }
const field: React.CSSProperties = { background: 'var(--card)', border: '1px solid var(--hairline)', color: 'var(--ink)' }

type PayMode = 'emi' | 'manual'

function DebtForm({ data, editing, emi }: { data: ExpenseAddData; editing?: DebtView; emi?: RecurringRow }) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const addDebt = useMutation<void, Error, DebtDraft>({ mutationKey: ADD_DEBT })
  const updateDebt = useMutation<void, Error, DebtUpdate>({ mutationKey: UPDATE_DEBT })
  const deleteDebt = useMutation<void, Error, DebtDelete>({ mutationKey: DELETE_DEBT })
  const addRecurring = useMutation<void, Error, RecurringDraft>({ mutationKey: ADD_RECURRING })
  const linkRecurring = useMutation<void, Error, RecurringLink>({ mutationKey: LINK_RECURRING })
  const deleteRecurring = useMutation<void, Error, RecurringDelete>({ mutationKey: DELETE_RECURRING })
  const linkable = useLinkableRules() ?? []
  const today = todayDate()

  const [categories, setCategories] = useState<Category[]>(data.categories)
  const [addingCategory, setAddingCategory] = useState(false)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [name, setName] = useState(editing?.name ?? '')
  const [lender, setLender] = useState(editing?.lender ?? '')
  const [type, setType] = useState<DebtType>(editing?.type ?? 'loan')
  // Owed in money or in gold. Set when the debt is added; it can't change after.
  const [unit, setUnit] = useState<DebtUnit>(editing?.unit ?? 'aed')
  const [karat, setKarat] = useState<GoldKarat>((editing?.gold_karat as GoldKarat | null | undefined) ?? 22)
  const gold = unit === 'gold'
  const price = useGoldPriceWhen(gold)
  const [opening, setOpening] = useState(editing ? String(editing.opening_balance) : '')
  const [full, setFull] = useState(editing?.original_amount ? String(editing.original_amount) : '')
  const [counts, setCounts] = useState(editing?.counts_as_spending ?? true)
  // Until the user flips the switch, a new credit card defaults to outside the
  // budget: what was bought on the card is usually logged already.
  const [countsTouched, setCountsTouched] = useState(!!editing)
  const [categoryId, setCategoryId] = useState<string | null>(editing?.category_id ?? null)
  // New debts only: a loan is usually a fixed EMI, anything else paid as you go,
  // until the user chooses.
  const [payMode, setPayMode] = useState<PayMode>('emi')
  const [payTouched, setPayTouched] = useState(false)
  const [emiAmount, setEmiAmount] = useState('')
  const [emisLeft, setEmisLeft] = useState('')
  const [emiStart, setEmiStart] = useState(occurrence(today, 'monthly', 1))
  const [emiPaidBy, setEmiPaidBy] = useState(data.currentUserId)
  // An existing recurring payment to use as the EMI.
  const [linkedId, setLinkedId] = useState<string | null>(null)
  const [choosingRule, setChoosingRule] = useState(false)
  // Left to pay fills in as EMI × EMIs left until the user types it.
  const [openingTouched, setOpeningTouched] = useState(!!editing)
  const [stopEmi, setStopEmi] = useState(true)

  // "Loans & EMIs": the group's own once it exists, else made by the server on save.
  const debtCategory = categories.find(isDebtCategory)
  // An unsynced debt still gets the server's category; a synced one whose category was deleted needs a pick.
  const serverPicks = !debtCategory && (!editing || !!editing.pending)
  const chosenId = categoryId ?? debtCategory?.id ?? null
  const chosen = categories.find(c => c.id === chosenId)
  const ordered = debtCategory ? [debtCategory, ...categories.filter(c => c !== debtCategory)] : categories

  // A gold debt is paid by hand, in gold or cash: it has no EMI.
  const emiMode = !editing && !gold && payMode === 'emi'
  const linked = emiMode ? linkable.find(r => r.id === linkedId) : undefined
  const emiValue = linked ? Number(linked.amount) : parseFloat(emiAmount)
  const countValue = parseInt(emisLeft, 10)
  const autoOpening = emiMode && emiValue > 0 && countValue > 0 ? roundMoney(emiValue * countValue) : null
  const openingRaw = !openingTouched && autoOpening !== null ? String(autoOpening) : opening
  const openingValue = parseFloat(openingRaw)
  // An EMI's payments are expenses, so they always count.
  const countsAsSpending = emiMode || !!emi || counts
  const plan = !emiMode || !(emiValue > 0) || !(openingValue > 0)
    ? null
    : linked ? (linked.next_due_date ? emiPlan(linked, openingValue) : null) : planFor(emiValue, emiStart, openingValue)
  // A card has no fixed amount borrowed to measure progress against.
  const fullValue = full && type !== 'credit_card' ? parseFloat(full) : null
  const trimmedName = name.trim()
  const fullTooSmall = fullValue !== null && openingValue > 0 && fullValue < openingValue
  const needsCategory = countsAsSpending && !chosenId && !serverPicks
  const reason = !trimmedName
    ? 'Name the debt'
    : emiMode && !linked && !(emiValue > 0)
      ? 'Enter the EMI amount'
      : emiMode && !linked && emiStart < today
        ? 'The next EMI can’t be in the past'
        : !(openingValue > 0)
          ? emiMode ? 'Enter EMIs left or what’s left to pay' : gold ? 'Enter the grams left to pay' : 'Enter what’s left to pay'
          : fullTooSmall
            ? 'Check the full amount'
            : needsCategory
              ? 'Choose a category'
              : null

  function pickType(t: DebtType) {
    setType(t)
    if (!countsTouched) setCounts(t !== 'credit_card')
    if (!payTouched) setPayMode(t === 'loan' ? 'emi' : 'manual')
  }

  function pickUnit(u: DebtUnit) {
    setUnit(u)
    // Gold is rarely a bank loan and never a card.
    if (u === 'gold' && (type === 'loan' || type === 'credit_card')) setType('personal')
    setOpening('')
    setFull('')
    setOpeningTouched(false)
  }

  function typeOpening(raw: string) {
    setOpening(raw)
    // Clearing it goes back to EMI × EMIs left.
    setOpeningTouched(raw !== '')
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
      counts_as_spending: countsAsSpending,
      category_id: chosenId,
      unit,
      gold_karat: gold ? karat : null,
    }
    if (editing) {
      updateDebt.mutate({ debt, updated_at: now, categories: chosen ? display(chosen) : null })
      persistNow(queryClient)
      router.back()
    } else {
      const categories = chosen ? display(chosen) : DEBT_CATEGORY
      addDebt.mutate({ debt, created_at: now, categories })
      // Queued after the debt, so the server has it when the EMI arrives.
      if (linked) {
        linkRecurring.mutate({ id: linked.id, debt_id: debt.id })
      } else if (emiMode) {
        addRecurring.mutate(newEmi({
          debtId: debt.id,
          groupId: debt.group_id,
          name: debt.name,
          categoryId: chosenId,
          categories,
          amount: emiValue,
          start: emiStart,
          paidBy: emiPaidBy,
          payer: data.members.find(m => m.id === emiPaidBy),
          left: debt.opening_balance,
          today,
        }))
      }
      persistNow(queryClient)
      router.replace(`/debts/${debt.id}`)
    }
  }

  function remove() {
    if (!editing) return
    if (emi && stopEmi) deleteRecurring.mutate({ id: emi.id })
    deleteDebt.mutate({ id: editing.id })
    persistNow(queryClient)
    router.replace('/debts')
  }

  const spendingChanged = editing && countsAsSpending !== editing.counts_as_spending && editing.activity.some(a => a.type === 'payment')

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

      {!editing && (
        <div className="px-5 pt-6">
          <Segmented
            label="Owed in"
            options={[{ value: 'aed', label: 'Money' }, { value: 'gold', label: 'Gold' }]}
            value={unit}
            onChange={pickUnit}
            track="var(--track)"
          />
        </div>
      )}

      <div className="px-5 pt-6">
        <AmountInput
          id="debt-left"
          label={gold
            ? editing ? 'Grams left to pay when you added it' : 'Grams of gold left to pay'
            : editing ? 'Left to pay when you added it' : 'Left to pay'}
          value={openingRaw}
          onChange={typeOpening}
          autoFocus={!editing}
          grams={gold}
        />
        {gold && (
          <p className="text-meta font-medium text-center mt-2" style={{ color: 'var(--muted)' }}>
            {openingValue > 0 && price
              ? <>Worth about {CURRENCY} {fmt(goldValue(openingValue, karat, price)!)} today · <GoldPriceLine karat={karat} price={price} /></>
              : <GoldPriceLine karat={karat} price={price} />}
          </p>
        )}
        {emiMode && autoOpening !== null && (!openingTouched ? (
          <p className="text-meta font-medium text-center mt-2" style={{ color: 'var(--muted)' }}>
            {fmt(emiValue)} × {countValue} {countValue === 1 ? 'EMI' : 'EMIs'}
          </p>
        ) : autoOpening !== openingValue && (
          <p className="text-meta font-medium text-center mt-2" style={{ color: 'var(--muted)' }}>
            EMI × EMIs left is {fmt(autoOpening)}.{' '}
            <button type="button" onClick={() => typeOpening('')} className="font-bold" style={{ color: 'var(--primary-text)' }}>Use that</button>
          </p>
        ))}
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
          placeholder={gold ? 'e.g. Borrowed gold' : 'e.g. Car loan'}
          value={name}
          onChange={e => setName(e.target.value)}
          className="w-full rounded-[15px] px-4 py-3.5 text-input font-semibold outline-none"
          style={field}
        />
      </div>

      {gold && (
        <div className="px-5 pt-5">
          <FieldLabel>Karat</FieldLabel>
          <KaratChips value={karat} onChange={setKarat} />
        </div>
      )}

      <div className="px-5 pt-5">
        <FieldLabel>Type</FieldLabel>
        <div role="radiogroup" aria-label="Type" className="grid grid-cols-2 gap-2">
          {DEBT_TYPES.filter(t => !gold || t !== 'credit_card' || type === t).map(t => {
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

      {!editing && !gold && (
        <div className="px-5 pt-5">
          <FieldLabel>How do you pay it?</FieldLabel>
          <Segmented
            label="How do you pay it?"
            options={[{ value: 'emi', label: 'Fixed EMI' }, { value: 'manual', label: 'Pay as you go' }]}
            value={payMode}
            onChange={m => { setPayMode(m); setPayTouched(true) }}
            track="var(--track)"
          />
          {emiMode && (
            <div className="mt-3.5 flex flex-col gap-3.5">
              {linked ? (
                <div className="flex items-center gap-2">
                  <div className="flex-1 min-w-0 flex flex-col">
                    <RuleOption rule={linked} selected onSelect={() => setChoosingRule(true)} />
                  </div>
                  <button type="button" onClick={() => setLinkedId(null)} aria-label={`Don’t use ${ruleTitle(linked)}`} className="w-11 h-11 shrink-0 rounded-[14px] flex items-center justify-center" style={{ background: 'var(--card)', border: '1px solid var(--line)', color: 'var(--ink-2)' }}>
                    <LinkSimpleBreak size={17} weight="bold" />
                  </button>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <FieldLabel htmlFor="emi-amount">EMI amount</FieldLabel>
                      <MoneyField id="emi-amount" value={emiAmount} onChange={setEmiAmount} />
                    </div>
                    <div>
                      <FieldLabel htmlFor="emi-count">EMIs left</FieldLabel>
                      <CountField id="emi-count" value={emisLeft} onChange={setEmisLeft} />
                    </div>
                  </div>
                  <div>
                    <FieldLabel htmlFor="emi-start">Next EMI</FieldLabel>
                    <DateField id="emi-start" value={emiStart} onChange={setEmiStart} min={today} />
                  </div>
                  <div>
                    <FieldLabel>Paid by</FieldLabel>
                    <PayerChips label="EMI paid by" members={data.members} currentUserId={data.currentUserId} value={emiPaidBy} onChange={setEmiPaidBy} />
                  </div>
                </>
              )}
              {linked && (
                <div>
                  <FieldLabel htmlFor="emi-count">EMIs left</FieldLabel>
                  <CountField id="emi-count" value={emisLeft} onChange={setEmisLeft} />
                </div>
              )}
              <p className="flex items-start gap-1.5 text-meta font-semibold" style={{ color: 'var(--ink-2)' }}>
                <CalendarCheck size={15} weight="fill" className="shrink-0 mt-px" style={{ color: 'var(--primary-text)' }} />
                <span>
                  {linked ? scheduleLabel(linked.frequency, linked.start_date) : scheduleLabel('monthly', emiStart)}
                  {plan && plan.count > 0 && plan.lastDate && (plan.leftAfter > 0
                    ? ` · it ends before this is paid off`
                    : ` · last on ${longDate(plan.lastDate)}`)}
                  {!linked && emiStart === today && '. The first one is logged today.'}
                </span>
              </p>
              {!linked && linkable.length > 0 && (
                <button type="button" onClick={() => setChoosingRule(true)} className="self-start text-meta font-bold" style={{ color: 'var(--primary-text)' }}>
                  Already a recurring payment? Use it
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {type !== 'credit_card' && <div className="px-5 pt-5">
        <FieldLabel htmlFor="debt-full">{gold ? 'Full grams borrowed' : 'Full amount borrowed'}</FieldLabel>
        <div className="flex items-center gap-2 rounded-[15px] px-4 py-3.5" style={field}>
          {!gold && <span className="text-input font-bold" style={{ color: 'var(--muted)' }}>{CURRENCY}</span>}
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
          {gold && <span className="text-input font-bold" style={{ color: 'var(--muted)' }}>g</span>}
        </div>
        <p className="text-meta font-medium mt-1.5" style={{ color: 'var(--muted)' }}>Shows how much you’ve paid off so far.</p>
        {fullTooSmall && <div className="mt-2"><ErrorText>The full amount can’t be less than what’s left to pay.</ErrorText></div>}
      </div>}

      {!emiMode && <div className="px-5 pt-5">
        <div className="flex items-start gap-3 rounded-[15px] px-4 py-3.5" style={{ background: 'var(--card)', border: '1px solid var(--hairline)' }}>
          <div className="flex-1 min-w-0">
            <p className="text-body font-bold" style={{ color: 'var(--ink)' }}>{gold ? 'Count cash payments as spending' : 'Count payments as spending'}</p>
            <p className="text-meta font-medium mt-0.5" style={{ color: 'var(--muted)' }}>
              {gold
                ? countsAsSpending
                  ? 'Cash you pay shows on Home and in History, in your budget. Gold you give back never does.'
                  : 'Payments only lower what’s left, whether in gold or cash.'
                : emi
                ? 'Its EMI is logged as spending, so this stays on.'
                : countsAsSpending
                  ? 'Payments show on Home and in History, in your budget.'
                  : 'Payments only lower what’s left. Best for cards whose purchases you already log.'}
            </p>
          </div>
          <Toggle label={gold ? 'Count cash payments as spending' : 'Count payments as spending'} checked={countsAsSpending} disabled={!!emi} onChange={v => { setCounts(v); setCountsTouched(true) }} />
        </div>
        {spendingChanged && (
          <p className="text-meta font-medium mt-1.5" style={{ color: 'var(--muted)' }}>Payments already recorded stay as they are.</p>
        )}
      </div>}

      {countsAsSpending && (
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
          {reason ?? (editing ? 'Save changes' : `Add ${trimmedName} · ${debtAmount(unit, openingValue)} to pay`)}
        </PrimaryButton>
      </div>

      <ConfirmSheet
        open={confirmingDelete}
        onClose={() => setConfirmingDelete(false)}
        onConfirm={remove}
        title={`Delete ${editing?.name ?? 'this debt'}?`}
        description="Payments that counted as spending stay in History. Its charges and corrections are removed."
        confirmLabel="Delete debt"
      >
        {emi && (
          <div className="flex items-center gap-3 rounded-[16px] px-4 py-3 text-left" style={{ background: 'var(--card)', border: '1px solid var(--hairline)' }}>
            <div className="flex-1 min-w-0">
              <p className="text-body font-bold" style={{ color: 'var(--ink)' }}>Stop its EMI too</p>
              <p className="text-meta font-medium mt-0.5" style={{ color: 'var(--muted)' }}>
                {stopEmi ? 'No more EMIs are logged.' : `It carries on as a recurring payment of ${CURRENCY} ${fmt(Number(emi.amount))}.`}
              </p>
            </div>
            <Toggle label="Stop its EMI too" checked={stopEmi} onChange={setStopEmi} />
          </div>
        )}
      </ConfirmSheet>

      <BottomSheet open={choosingRule} onClose={() => setChoosingRule(false)} labelledBy="choose-rule-title">
        <div className="pt-4">
          <h2 id="choose-rule-title" className="text-section font-extrabold" style={{ color: 'var(--ink)' }}>Use a recurring payment</h2>
          <p className="text-meta font-medium" style={{ color: 'var(--muted)' }}>Its next payments go towards this debt and stop once it’s paid off.</p>
        </div>
        <div role="radiogroup" aria-label="Recurring payment" className="pt-4 pb-2 flex flex-col gap-2">
          {linkable.map(r => (
            <RuleOption key={r.id} rule={r} selected={r.id === linkedId} onSelect={() => { setLinkedId(r.id); setChoosingRule(false) }} />
          ))}
        </div>
      </BottomSheet>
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
