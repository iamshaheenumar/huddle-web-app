import type { DebtEntryType, DebtType } from '@/types'

// Money maths for debts. balanceOf() mirrors debt_balances() in
// supabase/schema.sql, so the app shows the same numbers the server would,
// including payments and entries still queued on this device.

export const DEBT_TYPES: DebtType[] = ['loan', 'credit_card', 'personal', 'other']

export const DEBT_TYPE_LABEL: Record<DebtType, string> = {
  loan: 'Loan',
  credit_card: 'Credit card',
  personal: 'Personal',
  other: 'Other',
}

// The category create_debt() makes for a group's first debt, shown before it syncs.
export const DEBT_CATEGORY = { name: 'Loans & EMIs', icon: 'Bank', color: '#E5A020', bg_color: '#FCF3E0' }

// Sums of money in numeric(12,2): rounded to fils so float error never shows.
export const roundMoney = (n: number) => Math.round(n * 100) / 100

export type DebtBalance = {
  // Payments since the debt was added: its expenses plus its 'payment' entries.
  paid: number
  charged: number
  // Signed: corrections can raise or lower the balance.
  corrected: number
  left: number
  lastPaymentOn: string | null
}

export function balanceOf(
  openingBalance: number,
  payments: { amount: number; date: string }[],
  entries: { type: DebtEntryType; amount: number; date: string }[],
): DebtBalance {
  let paid = 0
  let charged = 0
  let corrected = 0
  let lastPaymentOn: string | null = null
  const paidOn = (date: string) => { if (!lastPaymentOn || date > lastPaymentOn) lastPaymentOn = date }
  for (const p of payments) {
    paid += Number(p.amount)
    paidOn(p.date)
  }
  for (const e of entries) {
    if (e.type === 'payment') { paid += Number(e.amount); paidOn(e.date) }
    else if (e.type === 'charge') charged += Number(e.amount)
    else corrected += Number(e.amount)
  }
  return {
    paid: roundMoney(paid),
    charged: roundMoney(charged),
    corrected: roundMoney(corrected),
    left: roundMoney(Number(openingBalance) + charged + corrected - paid),
    lastPaymentOn,
  }
}

export const isPaidOff = (b: Pick<DebtBalance, 'left'>) => b.left <= 0

// Share of the full amount paid, 0–100, or null when no full amount was given.
export function percentPaid(originalAmount: number | null, left: number) {
  if (!originalAmount || originalAmount <= 0) return null
  return Math.min(100, Math.max(0, Math.round(((originalAmount - Math.max(0, left)) / originalAmount) * 100)))
}
