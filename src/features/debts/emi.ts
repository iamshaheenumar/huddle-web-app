'use client'

import { isRunning, useRecurring, type RecurringRow } from '@/features/recurring/queries'
import type { Payer } from '@/features/expenseAdd/queries'
import { roundMoney } from '@/lib/debts'
import { createsFirstPayment, emiPlan, type Schedule } from '@/lib/recurring'
import type { RecurringDraft, RecurringRule } from '@/lib/query/mutations'
import { isIncome } from '@/lib/transactions'
import type { DebtView } from './queries'

type CategoryDisplay = { name: string; icon: string; color: string; bg_color: string }

// A debt's EMI is the recurring payment linked to it (recurring_expenses.debt_id).
// Kept apart from queries.ts because the recurring list itself reads debts.

// Each debt's EMI by debt id; undefined until recurring payments have loaded.
export function useEmis(): Map<string, RecurringRow> | undefined {
  const rules = useRecurring()
  return rules && new Map(rules.filter(r => r.debt_id).map(r => [r.debt_id!, r]))
}

// Recurring payments that could become a debt's EMI: spending that isn't one already.
export function useLinkableRules(): RecurringRow[] | undefined {
  return useRecurring()?.filter(r => !isIncome(r) && !r.debt_id)
}

export type EmiStatus = {
  rule: RecurringRow
  running: boolean
  paused: boolean
  // When the next one is logged, while it's running.
  next: string | null
  // EMIs still to pay and the last one's date, while running and not paid off.
  plan: ReturnType<typeof emiPlan> | null
}

export function emiStatus(debt: DebtView, rule: RecurringRow | undefined): EmiStatus | null {
  if (!rule) return null
  const running = isRunning(rule)
  return {
    rule,
    running,
    paused: !rule.is_active,
    next: running ? rule.next_due_date : null,
    plan: running && !debt.paidOff ? emiPlan(rule, debt.balance.left) : null,
  }
}

// The soonest EMI still to come across the debts, for "Next: Car loan EMI on 5 Jan".
export function nextEmi(debts: DebtView[], emis: Map<string, RecurringRow> | undefined) {
  let best: { debt: DebtView; date: string } | null = null
  for (const d of debts) {
    const s = emiStatus(d, emis?.get(d.id))
    if (s?.next && !d.paidOff && (!best || s.next < best.date)) best = { debt: d, date: s.next }
  }
  return best
}

// A new monthly EMI, as a recurring payment linked to the debt. It ends when the
// debt is paid off, so it has no end of its own. A category_id of null takes the
// debt's on the server (create_recurring_expense()).
export function newEmi(p: {
  debtId: string
  groupId: string
  name: string
  categoryId: string | null
  categories: CategoryDisplay
  amount: number
  start: string
  paidBy: string
  payer: Payer | undefined
  left: number
  today: string
}): RecurringDraft {
  const createdAt = new Date().toISOString()
  const rule: RecurringRule = {
    id: crypto.randomUUID(),
    group_id: p.groupId,
    kind: 'expense',
    category_id: p.categoryId,
    paid_by: p.paidBy,
    amount: roundMoney(p.amount),
    // History names each EMI after its debt.
    note: p.name,
    frequency: 'monthly',
    start_date: p.start,
    end_type: 'never',
    end_date: null,
    max_occurrences: null,
    debt_id: p.debtId,
  }
  // Starting today logs the first EMI now, as any recurring payment does; it's at most what's left.
  const firstExpense = createsFirstPayment(rule, p.today) && p.left > 0
    ? {
        id: crypto.randomUUID(),
        group_id: p.groupId,
        kind: 'expense' as const,
        category_id: p.categoryId,
        paid_by: p.paidBy,
        amount: roundMoney(Math.min(p.amount, p.left)),
        note: p.name,
        expense_date: p.start,
        created_at: createdAt,
        recurring_id: rule.id,
        debt_id: p.debtId,
        profiles: p.payer ? { display_name: p.payer.display_name, avatar_color: p.payer.avatar_color } : null,
        categories: p.categories,
      }
    : null
  return { rule, created_at: createdAt, categories: p.categories, firstExpense }
}

// How long a new monthly EMI of `amount` from `start` takes to clear `left`.
export function planFor(amount: number, start: string, left: number) {
  const schedule: Schedule = { frequency: 'monthly', start_date: start, end_type: 'never', end_date: null, max_occurrences: null }
  return emiPlan({ ...schedule, amount, next_index: 0, occurrences_created: 0 }, left)
}
