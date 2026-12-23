'use client'

import { useQuery } from '@tanstack/react-query'
import { createClient } from '@/lib/supabase/client'
import { useAppContext, useGroupMembers } from '@/features/common/queries'
import { applyPendingExpenses, usePendingExpenseWrites, type ExpenseDraft } from '@/lib/query/mutations'
import { isIncome } from '@/lib/transactions'
import { historyContext, periodSummary, periodCategories, earlierMonths, periodMembers, periodTransactions, periodCashFlow, comparePeriods, compareMonths, searchTransactions, dailySpend, type BudgetRow, type BCRow, type ExpRow } from './derive'

// A queued expense in the shape of a fetched history row.
const draftToRow = (d: ExpenseDraft): ExpRow => ({
  id: d.id,
  kind: d.kind ?? 'expense',
  note: d.note,
  amount: d.amount,
  expense_date: d.expense_date,
  created_at: d.created_at,
  category_id: d.category_id,
  paid_by: d.paid_by,
  recurring_id: d.recurring_id ?? null,
  debt_id: d.debt_id ?? null,
  debt_grams: d.debt_grams ?? null,
  categories: d.categories && d.category_id ? { id: d.category_id, ...d.categories } : null,
})

// The group's whole transaction history, income included — fetched once and
// aggregated per period on the client so every section shares one query — plus
// writes queued on this device.
export function useAllTransactions(): ExpRow[] | undefined {
  const { group } = useAppContext()
  const { adds, deletedIds, updates } = usePendingExpenseWrites()
  const { data } = useQuery({
    queryKey: ['expenses', group?.id, 'all'],
    queryFn: async (): Promise<ExpRow[]> => {
      const supabase = createClient()
      // PostgREST caps a single response (1000 rows by default), which would silently
      // drop the oldest months — page through until a short page comes back.
      const PAGE = 1000
      const rows: ExpRow[] = []
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await supabase
          .from('expenses')
          // * rather than naming kind, so this still works on a database the
          // income migration hasn't reached (rows without kind are expenses).
          .select('*, categories(id, name, icon, color, bg_color)')
          .eq('group_id', group!.id)
          .order('expense_date', { ascending: false })
          .order('id')
          .range(from, from + PAGE - 1)
        if (error) throw error
        const page = (data as unknown as ExpRow[]) ?? []
        rows.push(...page)
        if (page.length < PAGE) break
      }
      return rows
    },
    enabled: !!group,
  })
  if (data === undefined) return undefined
  const groupAdds = adds.filter(a => a.group_id === group?.id).map(draftToRow)
  return applyPendingExpenses(data, groupAdds, deletedIds, updates)
}

// Spend only: what budget totals, categories and member spend count.
export function useAllExpenses(): ExpRow[] | undefined {
  return useAllTransactions()?.filter(e => !isIncome(e))
}

export function useAllBudgets() {
  const { group } = useAppContext()
  return useQuery({
    queryKey: ['budgets', group?.id],
    queryFn: async (): Promise<BudgetRow[]> => {
      const { data, error } = await createClient()
        .from('budgets')
        .select('id, month, year, total_amount')
        .eq('group_id', group!.id)
      if (error) throw error
      return (data as unknown as BudgetRow[]) ?? []
    },
    enabled: !!group,
  })
}

function useAllBudgetCategories() {
  const { group } = useAppContext()
  const { data: budgets } = useAllBudgets()
  return useQuery({
    queryKey: ['budgetCategories', 'group', group?.id, budgets?.map(b => b.id).join()],
    queryFn: async (): Promise<BCRow[]> => {
      if (budgets!.length === 0) return []
      const { data, error } = await createClient()
        .from('budget_categories')
        .select('budget_id, allocated_amount, categories(id, name, icon, color, bg_color)')
        .in('budget_id', budgets!.map(b => b.id))
      if (error) throw error
      return (data as unknown as BCRow[]) ?? []
    },
    enabled: !!group && !!budgets,
  })
}

// Derived views below return undefined while their inputs are still loading.

export function useHistoryContext(periodParam?: string) {
  const { data: budgets } = useAllBudgets()
  const expenses = useAllTransactions()
  if (!budgets || !expenses) return undefined
  return historyContext(budgets, expenses, periodParam)
}

export function usePeriodSummary(periodParam?: string) {
  const ctx = useHistoryContext(periodParam)
  const { data: budgets } = useAllBudgets()
  const expenses = useAllExpenses()
  const { data: members } = useGroupMembers()
  if (!ctx || !budgets || !expenses || !members) return undefined
  return periodSummary(ctx, budgets, expenses, members.length)
}

export function usePeriodCategories(periodParam?: string) {
  const ctx = useHistoryContext(periodParam)
  const { data: budgets } = useAllBudgets()
  const { data: allBc } = useAllBudgetCategories()
  const expenses = useAllExpenses()
  const { data: members } = useGroupMembers()
  if (!ctx || !budgets || !allBc || !expenses || !members) return undefined
  return periodCategories(ctx.selected, budgets, allBc, expenses, members)
}

export function useEarlierMonths(periodParam?: string) {
  const ctx = useHistoryContext(periodParam)
  const { data: budgets } = useAllBudgets()
  const transactions = useAllTransactions()
  if (!ctx || !budgets || !transactions) return undefined
  return earlierMonths(ctx, budgets, transactions.filter(e => !isIncome(e)), transactions)
}

export function usePeriodCashFlow(periodParam?: string) {
  const ctx = useHistoryContext(periodParam)
  const transactions = useAllTransactions()
  if (!ctx || !transactions) return undefined
  return { period: ctx.selected, flow: periodCashFlow(ctx.selected, transactions) }
}

export function usePeriodMembers(periodParam?: string) {
  const ctx = useHistoryContext(periodParam)
  const expenses = useAllExpenses()
  const { data: members } = useGroupMembers()
  if (!ctx || !expenses || !members) return undefined
  return periodMembers(ctx.selected, members, expenses)
}

export function usePeriodTransactions(periodParam?: string) {
  const ctx = useHistoryContext(periodParam)
  const expenses = useAllTransactions()
  const { data: members } = useGroupMembers()
  if (!ctx || !expenses || !members) return undefined
  return periodTransactions(ctx.selected, members, expenses)
}

// Matches across every month for the search box; undefined while loading.
export function useSearchTransactions(query: string) {
  const expenses = useAllTransactions()
  const { data: members } = useGroupMembers()
  if (!expenses || !members) return undefined
  return searchTransactions(members, expenses, query)
}

// The selected month's spend per day, for the calendar.
export function usePeriodDailySpend(periodParam?: string) {
  const ctx = useHistoryContext(periodParam)
  const expenses = useAllTransactions()
  if (!ctx || !expenses) return undefined
  return { period: ctx.selected, current: ctx.currentPeriod, byDate: dailySpend(ctx.selected, expenses) }
}

// The pair of months on the compare screen, and every month the pickers offer.
export function useComparePeriods(aParam?: string, bParam?: string) {
  const ctx = useHistoryContext()
  if (!ctx) return undefined
  return comparePeriods(ctx, aParam, bParam)
}

export function useMonthComparison(aParam?: string, bParam?: string) {
  const pair = useComparePeriods(aParam, bParam)
  const { data: budgets } = useAllBudgets()
  const transactions = useAllTransactions()
  const { data: members } = useGroupMembers()
  if (!pair || !budgets || !transactions || !members) return undefined
  return compareMonths(pair.a, pair.b, budgets, transactions, members)
}
