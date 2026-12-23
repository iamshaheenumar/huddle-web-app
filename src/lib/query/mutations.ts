'use client'

import { useMutationState, type QueryClient } from '@tanstack/react-query'
import { createClient } from '@/lib/supabase/client'
import { revalidateAppData } from '@/lib/actions'
import type { DebtEntryType, DebtType, DebtUnit, EndType, Frequency, TxnKind } from '@/types'

export const ADD_EXPENSE = ['expense', 'add'] as const
export const DELETE_EXPENSE = ['expense', 'delete'] as const
export const UPDATE_EXPENSE = ['expense', 'update'] as const
export const ADD_RECURRING = ['recurring', 'add'] as const
export const UPDATE_RECURRING = ['recurring', 'update'] as const
export const TOGGLE_RECURRING = ['recurring', 'toggle'] as const
export const DELETE_RECURRING = ['recurring', 'delete'] as const
export const LINK_RECURRING = ['recurring', 'link'] as const
export const ADD_DEBT = ['debt', 'add'] as const
export const UPDATE_DEBT = ['debt', 'update'] as const
export const DELETE_DEBT = ['debt', 'delete'] as const
export const ADD_DEBT_ENTRY = ['debt', 'addEntry'] as const
export const DELETE_DEBT_ENTRY = ['debt', 'deleteEntry'] as const

// A new expense as queued while (possibly) offline. The id is generated on the
// device so a retried insert can't create a duplicate.
export type ExpenseDraft = {
  id: string
  group_id: string
  // Missing on drafts queued before income existed: those are expenses.
  kind?: TxnKind
  // null for income. Also null for a payment towards a debt that hasn't synced
  // yet: it takes the debt's category when it's sent.
  category_id: string | null
  paid_by: string
  amount: number
  note: string | null
  expense_date: string
  created_at: string
  recurring_id?: string | null
  // A payment towards this debt.
  debt_id?: string | null
  // On a cash payment towards a gold debt: the grams it settled.
  debt_grams?: number | null
  // Display-only joins so the row renders before it syncs; never sent to the server.
  profiles: { display_name: string; avatar_color: string } | null
  categories: { name: string; icon: string; color: string; bg_color: string } | null
}

export type ExpenseDelete = { id: string }

// An edit to a logged transaction, as sent to update_expense(). The server
// keeps the amount of an Apple Pay entry or a gold debt payment, and ignores the
// category of income.
export type ExpenseUpdate = {
  id: string
  category_id: string | null
  paid_by: string
  amount: number
  note: string | null
  expense_date: string
  // Display-only joins so lists show the edit before it syncs; never sent.
  profiles: { display_name: string; avatar_color: string } | null
  categories: { name: string; icon: string; color: string; bg_color: string } | null
}

type CategoryDisplay = { name: string; icon: string; color: string; bg_color: string }

// A recurring payment's editable fields, as sent to create/update_recurring_expense().
export type RecurringRule = {
  id: string
  group_id: string
  // Missing on rules queued before income existed: the server treats those as expenses.
  kind?: TxnKind
  // null for income
  category_id: string | null
  paid_by: string
  amount: number
  note: string | null
  frequency: Frequency
  start_date: string
  end_type: EndType
  end_date: string | null
  max_occurrences: number | null
  // Makes a new rule this debt's EMI. Not changed by an edit.
  debt_id?: string | null
}

// A new recurring payment. `firstExpense` is today's payment when it starts
// today or earlier; the server creates it with this same id, so the queued row
// hands over to the real one without a duplicate.
export type RecurringDraft = {
  rule: RecurringRule
  created_at: string
  // Display-only, never sent.
  categories: CategoryDisplay | null
  firstExpense: ExpenseDraft | null
}

export type RecurringUpdate = { rule: RecurringRule; categories: CategoryDisplay | null }
export type RecurringToggle = { id: string; is_active: boolean }
export type RecurringDelete = { id: string }
// Makes an existing recurring payment a debt's EMI (or, with null, a plain one again).
export type RecurringLink = { id: string; debt_id: string | null }

// A debt's editable fields, as sent to create_debt() or saved by an edit.
// category_id null on a new debt: create_debt() uses the group's "Loans & EMIs".
export type DebtFields = {
  id: string
  group_id: string
  name: string
  lender: string | null
  type: DebtType
  opening_balance: number
  original_amount: number | null
  counts_as_spending: boolean
  category_id: string | null
  // Missing on debts queued before gold debts existed: those are AED.
  // A gold debt's amounts are grams of gold_karat gold. The unit never changes.
  unit?: DebtUnit
  gold_karat?: number | null
}

export type DebtDraft = {
  debt: DebtFields
  created_at: string
  // Display-only, never sent.
  categories: CategoryDisplay | null
}
export type DebtUpdate = { debt: DebtFields; updated_at: string; categories: CategoryDisplay | null }
export type DebtDelete = { id: string }

// A charge, a correction, or a payment on a debt kept outside the budget.
export type DebtEntryDraft = {
  id: string
  debt_id: string
  group_id: string
  type: DebtEntryType
  amount: number
  entry_date: string
  paid_by: string | null
  note: string | null
  created_at: string
  // On a gold debt kept outside the budget: AED paid in cash for these grams.
  cash_amount?: number | null
}
export type DebtEntryDelete = { id: string }

// The category a debt files its payments under, once the debt is on the server.
async function debtCategory(debtId: string): Promise<string> {
  const { data, error } = await createClient().from('debts').select('category_id').eq('id', debtId).maybeSingle()
  if (error) throw error
  const id = (data as { category_id: string | null } | null)?.category_id
  if (!id) throw new Error('That debt has no category for its payments')
  return id
}

// Registered on the client before the persisted cache is restored, so queued
// mutations saved in a previous session can run again without their component.
export function registerMutationDefaults(queryClient: QueryClient) {
  // Keeps the mutation pending until fresh data has landed, so its optimistic
  // row hands over to the server row without flickering out in between.
  const refreshAfterWrite = () =>
    queryClient.invalidateQueries({ queryKey: ['expenses'] })

  queryClient.setMutationDefaults(ADD_EXPENSE, {
    mutationFn: async (d: ExpenseDraft) => {
      const category_id = d.category_id ?? (d.debt_id && d.kind !== 'income' ? await debtCategory(d.debt_id) : null)
      // kind is only sent for income; expenses rely on the column default.
      const row = { id: d.id, group_id: d.group_id, ...(d.kind === 'income' && { kind: d.kind }), category_id, paid_by: d.paid_by, amount: d.amount, note: d.note, expense_date: d.expense_date, created_at: d.created_at, ...(d.debt_id && { debt_id: d.debt_id }), ...(d.debt_id && d.debt_grams && { debt_grams: d.debt_grams }) }
      const { error } = await createClient().from('expenses').insert(row as never)
      // 23505: an earlier attempt already inserted this id.
      if (error && error.code !== '23505') throw error
    },
    onSuccess: () => { revalidateAppData().catch(() => {}) },
    onSettled: refreshAfterWrite,
    // Writes run one at a time, in order, so a queued delete never overtakes its add.
    scope: { id: 'expenses' },
    retry: 3,
  })

  const refreshAfterRecurringWrite = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['recurring'] }),
      queryClient.invalidateQueries({ queryKey: ['expenses'] }),
    ])

  // Recurring writes share the expenses scope: creating a rule also creates its
  // first payment, and a later delete of that payment must not overtake it.
  const recurringWrite = {
    onSuccess: () => { revalidateAppData().catch(() => {}) },
    onSettled: refreshAfterRecurringWrite,
    scope: { id: 'expenses' },
    retry: 3,
  }

  queryClient.setMutationDefaults(ADD_RECURRING, {
    mutationFn: async ({ rule, firstExpense }: RecurringDraft) => {
      const { error } = await createClient().rpc('create_recurring_expense', {
        p_rule: rule,
        p_first_expense_id: firstExpense?.id ?? null,
        p_first_created_at: firstExpense?.created_at ?? null,
      } as never)
      if (error) throw error
    },
    ...recurringWrite,
  })

  queryClient.setMutationDefaults(UPDATE_RECURRING, {
    mutationFn: async ({ rule }: RecurringUpdate) => {
      const { error } = await createClient().rpc('update_recurring_expense', { p_rule: rule } as never)
      if (error) throw error
    },
    ...recurringWrite,
  })

  queryClient.setMutationDefaults(TOGGLE_RECURRING, {
    mutationFn: async ({ id, is_active }: RecurringToggle) => {
      const { error } = await createClient().rpc('set_recurring_active', { p_id: id, p_active: is_active } as never)
      if (error) throw error
    },
    ...recurringWrite,
  })

  queryClient.setMutationDefaults(LINK_RECURRING, {
    mutationFn: async ({ id, debt_id }: RecurringLink) => {
      const { error } = await createClient().from('recurring_expenses').update({ debt_id } as never).eq('id', id)
      if (error) throw error
    },
    ...recurringWrite,
    onSettled: () => Promise.all([refreshAfterRecurringWrite(), queryClient.invalidateQueries({ queryKey: ['debts'] })]),
  })

  queryClient.setMutationDefaults(DELETE_RECURRING, {
    mutationFn: async ({ id }: RecurringDelete) => {
      // Past payments stay: their recurring_id is set to null.
      const { error } = await createClient().from('recurring_expenses').delete().eq('id', id)
      if (error) throw error
    },
    ...recurringWrite,
  })

  const refreshAfterDebtWrite = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['debts'] }),
      queryClient.invalidateQueries({ queryKey: ['expenses'] }),
      // The first debt creates the group's "Loans & EMIs" category.
      queryClient.invalidateQueries({ queryKey: ['categories'] }),
    ])

  // Debt writes share the expenses scope so they run in the order they were
  // made: a payment queued offline never reaches the server before its debt.
  const debtWrite = {
    onSuccess: () => { revalidateAppData().catch(() => {}) },
    onSettled: refreshAfterDebtWrite,
    scope: { id: 'expenses' },
    retry: 3,
  }

  queryClient.setMutationDefaults(ADD_DEBT, {
    mutationFn: async ({ debt }: DebtDraft) => {
      // Ids come from the device, so a retry is a no-op on the server.
      const { error } = await createClient().rpc('create_debt', { p_debt: debt } as never)
      if (error) throw error
    },
    ...debtWrite,
  })

  queryClient.setMutationDefaults(UPDATE_DEBT, {
    mutationFn: async ({ debt: d, updated_at }: DebtUpdate) => {
      // A debt never moves to another group. A null category is one the server
      // hadn't assigned yet when the edit was made: keep the server's.
      const fields = { name: d.name, lender: d.lender, type: d.type, opening_balance: d.opening_balance, original_amount: d.original_amount, counts_as_spending: d.counts_as_spending, ...(d.category_id && { category_id: d.category_id }), ...(d.unit === 'gold' && d.gold_karat && { gold_karat: d.gold_karat }), updated_at }
      const { error } = await createClient().from('debts').update(fields as never).eq('id', d.id)
      if (error) throw error
    },
    ...debtWrite,
  })

  queryClient.setMutationDefaults(DELETE_DEBT, {
    mutationFn: async ({ id }: DebtDelete) => {
      // Its payments stay in History, unlinked; its entries go with it.
      const { error } = await createClient().from('debts').delete().eq('id', id)
      if (error) throw error
    },
    ...debtWrite,
  })

  queryClient.setMutationDefaults(ADD_DEBT_ENTRY, {
    mutationFn: async (d: DebtEntryDraft) => {
      const { error } = await createClient().from('debt_entries').insert(d as never)
      // 23505: an earlier attempt already inserted this id.
      if (error && error.code !== '23505') throw error
    },
    ...debtWrite,
  })

  queryClient.setMutationDefaults(DELETE_DEBT_ENTRY, {
    mutationFn: async ({ id }: DebtEntryDelete) => {
      const { error } = await createClient().from('debt_entries').delete().eq('id', id)
      if (error) throw error
    },
    ...debtWrite,
  })

  queryClient.setMutationDefaults(UPDATE_EXPENSE, {
    mutationFn: async (u: ExpenseUpdate) => {
      const { error } = await createClient().rpc('update_expense', {
        p_id: u.id,
        p_category_id: u.category_id,
        p_paid_by: u.paid_by,
        p_amount: u.amount,
        p_note: u.note,
        p_expense_date: u.expense_date,
      } as never)
      if (error) throw error
    },
    onSuccess: () => { revalidateAppData().catch(() => {}) },
    // A changed amount or date moves debt balances too.
    onSettled: () => Promise.all([refreshAfterWrite(), queryClient.invalidateQueries({ queryKey: ['debts'] })]),
    // After the add it edits, and before any later delete.
    scope: { id: 'expenses' },
    retry: 3,
  })

  queryClient.setMutationDefaults(DELETE_EXPENSE, {
    mutationFn: async ({ id }: ExpenseDelete) => {
      // Deleting nothing counts as done: a retry may find it already gone.
      const { error } = await createClient().from('expenses').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => { revalidateAppData().catch(() => {}) },
    onSettled: refreshAfterWrite,
    scope: { id: 'expenses' },
    retry: 3,
  })
}

// Expense writes that haven't reached the server yet, for overlaying on cached lists.
export function usePendingExpenseWrites() {
  const expenseAdds = useMutationState({
    filters: { mutationKey: ADD_EXPENSE, status: 'pending' },
    select: m => m.state.variables as ExpenseDraft,
  })
  // A new recurring payment's first payment shows like any queued expense.
  const recurringFirsts = useMutationState({
    filters: { mutationKey: ADD_RECURRING, status: 'pending' },
    select: m => (m.state.variables as RecurringDraft).firstExpense,
  })
  const adds = [...expenseAdds, ...recurringFirsts.filter((e): e is ExpenseDraft => e !== null)]
  const deletes = useMutationState({
    filters: { mutationKey: DELETE_EXPENSE, status: 'pending' },
    select: m => (m.state.variables as ExpenseDelete).id,
  })
  // In the order they were made, so the latest edit of a row wins.
  const edits = useMutationState({
    filters: { mutationKey: UPDATE_EXPENSE, status: 'pending' },
    select: m => m.state.variables as ExpenseUpdate,
  })
  const updates = new Map(edits.map(u => [u.id, u]))
  return { adds, deletedIds: new Set(deletes), updates }
}

// A row with a queued edit laid over it, display joins included. The joined
// category carries its id too, which rows that don't need it ignore.
export function applyExpenseUpdate<T extends { id: string }>(row: T, u: ExpenseUpdate | undefined): T {
  if (!u) return row
  const r = row as T & { category_id?: string | null; categories?: Record<string, unknown> | null; profiles?: unknown }
  const categories = u.category_id && u.categories ? { ...u.categories, id: u.category_id } : r.categories ?? null
  return {
    ...row,
    category_id: u.category_id ?? r.category_id ?? null,
    paid_by: u.paid_by,
    amount: u.amount,
    note: u.note,
    expense_date: u.expense_date,
    categories,
    ...('profiles' in r && u.profiles ? { profiles: u.profiles } : {}),
  } as unknown as T
}

// Merges queued adds into a fetched list (newest first) and hides queued deletes.
// Rows not yet on the server are marked `pending`.
export function applyPendingExpenses<T extends { id: string; created_at: string }>(
  rows: T[],
  adds: T[],
  deletedIds: Set<string>,
  updates?: Map<string, ExpenseUpdate>,
): (T & { pending?: boolean })[] {
  const fetched = new Set(rows.map(r => r.id))
  const queued = adds.filter(a => !fetched.has(a.id)).map(a => ({ ...a, pending: true }))
  return [...queued, ...rows]
    .filter(r => !deletedIds.has(r.id))
    .map(r => {
      const u = updates?.get(r.id)
      return u ? { ...applyExpenseUpdate(r, u), pending: true } : r
    })
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
}
