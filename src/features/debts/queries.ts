'use client'

import { useMutationState, useQuery } from '@tanstack/react-query'
import { createClient } from '@/lib/supabase/client'
import { FEATURES } from '@/lib/features'
import { balanceOf, isPaidOff, percentPaid, type DebtBalance } from '@/lib/debts'
import { goldValue, type GoldPrice } from '@/lib/gold'
import { todayDate } from '@/features/dashboard/dates'
import { useAppContext, useFeature } from '@/features/common/queries'
import {
  usePendingExpenseWrites,
  type DebtDelete, type DebtDraft, type DebtEntryDelete, type DebtEntryDraft, type DebtUpdate,
} from '@/lib/query/mutations'
import type { Debt, DebtEntry, DebtEntryType } from '@/types'

type CategoryDisplay = { name: string; icon: string; color: string; bg_color: string }

export type DebtRow = Debt & {
  categories: CategoryDisplay | null
  // Changed on this device, not yet synced
  pending?: boolean
}

// A payment that counts as spending: an expense tagged with its debt.
type PaymentRow = { id: string; debt_id: string; group_id: string; amount: number; debt_grams?: number | null; note: string | null; expense_date: string; created_at: string; paid_by: string; recurring_id?: string | null; pending?: boolean }
type EntryRow = Omit<DebtEntry, 'created_by'> & { pending?: boolean }

// One line of a debt's activity, newest first.
export type DebtActivity = {
  id: string
  // 'expense' rows are deleted as expenses (they're in History too); 'entry' rows as debt entries.
  source: 'expense' | 'entry'
  type: DebtEntryType
  date: string
  created_at: string
  // As entered, in the debt's unit (grams for a gold debt): positive, except
  // a correction that lowered the balance.
  amount: number
  // A gold debt's payment made in cash: the AED paid.
  cash: number | null
  paidBy: string | null
  note: string | null
  // Logged by the debt's EMI
  emi?: boolean
  pending?: boolean
}

export type DebtView = DebtRow & {
  unit: 'aed' | 'gold'
  balance: DebtBalance
  paidOff: boolean
  // Share of the full amount paid, when one was given.
  percent: number | null
  activity: DebtActivity[]
}

export function useDebtsEnabled() {
  return useFeature(FEATURES.debts)
}

type PendingWrite = { action: string; vars: unknown; at: number }

// Replays queued debt writes, oldest first, over the fetched debts and entries
// so screens show them straight away (and offline).
function applyPendingDebts(debts: DebtRow[], entries: EntryRow[], writes: PendingWrite[], groupId: string) {
  let ds = debts
  let es = entries
  for (const { action, vars, at } of [...writes].sort((a, b) => a.at - b.at)) {
    if (action === 'add') {
      const d = vars as DebtDraft
      if (d.debt.group_id !== groupId || ds.some(r => r.id === d.debt.id)) continue
      ds = [...ds, { ...d.debt, created_by: null, created_at: d.created_at, updated_at: d.created_at, categories: d.categories, pending: true }]
    } else if (action === 'update') {
      const u = vars as DebtUpdate
      ds = ds.map(r => r.id === u.debt.id
        ? { ...r, ...u.debt, category_id: u.debt.category_id ?? r.category_id, categories: u.categories ?? r.categories, updated_at: new Date(at).toISOString(), pending: true }
        : r)
    } else if (action === 'delete') {
      const { id } = vars as DebtDelete
      ds = ds.filter(r => r.id !== id)
    } else if (action === 'addEntry') {
      const e = vars as DebtEntryDraft
      if (e.group_id !== groupId || es.some(r => r.id === e.id)) continue
      es = [...es, { ...e, pending: true }]
    } else if (action === 'deleteEntry') {
      const { id } = vars as DebtEntryDelete
      es = es.filter(r => r.id !== id)
    }
  }
  return { debts: ds, entries: es }
}

function viewOf(debt: DebtRow, payments: PaymentRow[], entries: EntryRow[]): DebtView {
  const gold = debt.unit === 'gold'
  // A cash payment towards a gold debt takes off the grams it settled.
  const paymentAmount = (p: PaymentRow) => gold ? Number(p.debt_grams ?? 0) : Number(p.amount)
  const balance = balanceOf(
    debt.opening_balance,
    payments.map(p => ({ amount: paymentAmount(p), date: p.expense_date })),
    entries.map(e => ({ type: e.type, amount: e.amount, date: e.entry_date })),
  )
  const activity: DebtActivity[] = [
    ...payments.map(p => ({ id: p.id, source: 'expense' as const, type: 'payment' as const, date: p.expense_date, created_at: p.created_at, amount: paymentAmount(p), cash: gold ? Number(p.amount) : null, paidBy: p.paid_by, note: p.note, emi: !!p.recurring_id, pending: p.pending })),
    ...entries.map(e => ({ id: e.id, source: 'entry' as const, type: e.type, date: e.entry_date, created_at: e.created_at, amount: Number(e.amount), cash: gold && e.cash_amount != null ? Number(e.cash_amount) : null, paidBy: e.paid_by, note: e.note, pending: e.pending })),
  ].sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at))
  return {
    ...debt,
    unit: gold ? 'gold' : 'aed',
    opening_balance: Number(debt.opening_balance),
    original_amount: debt.original_amount === null ? null : Number(debt.original_amount),
    balance,
    paidOff: isPaidOff(balance),
    percent: percentPaid(debt.original_amount === null ? null : Number(debt.original_amount), balance.left),
    activity,
  }
}

// The group's debts with what's left on each, including writes still queued on
// this device. Unpaid first, then paid off; oldest first within each.
// `enabled: false` fetches nothing, for places shown to users without the flag.
export function useDebts({ enabled = true }: { enabled?: boolean } = {}): DebtView[] | undefined {
  const { group } = useAppContext()
  const groupId = enabled ? group?.id : undefined
  const debtWrites = useMutationState({
    filters: { mutationKey: ['debt'], status: 'pending' },
    select: m => ({ action: String(m.options.mutationKey?.[1]), vars: m.state.variables, at: m.state.submittedAt }),
  })
  const { adds, deletedIds, updates } = usePendingExpenseWrites()

  const debts = useQuery({
    queryKey: ['debts', groupId, 'list'],
    queryFn: async (): Promise<DebtRow[]> => {
      const { data, error } = await createClient()
        .from('debts')
        .select('*, categories(name, icon, color, bg_color)')
        .eq('group_id', groupId!)
        .order('created_at', { ascending: true })
      if (error) throw error
      return (data as unknown as DebtRow[]) ?? []
    },
    enabled: !!groupId,
  })
  const entries = useQuery({
    queryKey: ['debts', groupId, 'entries'],
    queryFn: async (): Promise<EntryRow[]> => {
      const { data, error } = await createClient()
        .from('debt_entries')
        .select('id, debt_id, group_id, type, amount, cash_amount, entry_date, paid_by, note, created_at')
        .eq('group_id', groupId!)
      if (error) throw error
      return (data as unknown as EntryRow[]) ?? []
    },
    enabled: !!groupId,
  })
  // Keyed under 'expenses' so adding or deleting any expense refreshes it.
  const payments = useQuery({
    queryKey: ['expenses', groupId, 'debtPayments'],
    queryFn: async (): Promise<PaymentRow[]> => {
      const { data, error } = await createClient()
        .from('expenses')
        .select('id, debt_id, group_id, amount, debt_grams, note, expense_date, created_at, paid_by, recurring_id')
        .eq('group_id', groupId!)
        .not('debt_id', 'is', null)
      if (error) throw error
      return (data as unknown as PaymentRow[]) ?? []
    },
    enabled: !!groupId,
  })

  if (!groupId || debts.data === undefined || entries.data === undefined || payments.data === undefined) return undefined

  const merged = applyPendingDebts(debts.data, entries.data, debtWrites, groupId)
  const fetchedPayments = new Set(payments.data.map(p => p.id))
  const allPayments: PaymentRow[] = [
    ...payments.data,
    ...adds
      .filter(a => a.debt_id && a.group_id === groupId && a.kind !== 'income' && !fetchedPayments.has(a.id))
      .map(a => ({ id: a.id, debt_id: a.debt_id!, group_id: a.group_id, amount: a.amount, debt_grams: a.debt_grams, note: a.note, expense_date: a.expense_date, created_at: a.created_at, paid_by: a.paid_by, recurring_id: a.recurring_id, pending: true })),
  ].filter(p => !deletedIds.has(p.id))
    // A queued edit's amount and date count before it syncs; the debt link never changes.
    .map(p => {
      const u = updates.get(p.id)
      return u ? { ...p, amount: u.amount, expense_date: u.expense_date, paid_by: u.paid_by, note: u.note, pending: true } : p
    })

  return merged.debts
    .map(d => viewOf(d, allPayments.filter(p => p.debt_id === d.id), merged.entries.filter(e => e.debt_id === d.id)))
    .sort((a, b) => Number(a.paidOff) - Number(b.paidOff) || a.created_at.localeCompare(b.created_at))
}

export type DebtsSummary = {
  activeCount: number
  paidOffCount: number
  // In AED, with gold debts at the latest gold price.
  totalLeft: number
  // Active gold debts left out of totalLeft for want of a gold price.
  unpricedGold: number
  // Money paid this month towards any debt (a payment in gold isn't money).
  paidThisMonth: number
}

// What's left on a debt in AED: a gold debt at the latest price, or null without one.
export function leftInAed(debt: DebtView, price: GoldPrice | null | undefined) {
  return debt.unit === 'gold' ? goldValue(debt.balance.left, debt.gold_karat ?? 24, price) : debt.balance.left
}

export function debtsSummary(views: DebtView[], price?: GoldPrice | null): DebtsSummary {
  const month = todayDate().slice(0, 7)
  const active = views.filter(v => !v.paidOff)
  const values = active.map(v => leftInAed(v, price))
  return {
    activeCount: active.length,
    paidOffCount: views.length - active.length,
    totalLeft: values.reduce<number>((sum, n) => sum + (n ?? 0), 0),
    unpricedGold: values.filter(n => n === null).length,
    paidThisMonth: views.reduce((sum, v) =>
      sum + v.activity
        .filter(a => a.type === 'payment' && a.date.startsWith(month))
        .reduce((s, a) => s + (v.unit === 'gold' ? a.cash ?? 0 : a.amount), 0), 0),
  }
}
