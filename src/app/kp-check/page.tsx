'use client'

// TEMPORARY page for checking PR #12 at phone size. Never merged; the branch is deleted after the check.
import { Suspense, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { QueryClientProvider } from '@tanstack/react-query'
import { makeQueryClient } from '@/lib/query/client'
import ExpenseAddForm from '@/features/expenseAdd/expenseAddForm/ExpenseAddForm'
import TxnEditForm from '@/features/txnEdit/TxnEditForm'
import type { Category } from '@/types'

const CATS: [string, string, string, string][] = [
  ['Eating out', 'ForkKnife', '#E5683E', '#FBE8E1'], ['Groceries', 'ShoppingCart', '#2E9E6B', '#E6F4EC'],
  ['Bills & Utilities', 'Lightning', '#3B6FF6', '#E9F0FE'], ['Transport', 'Car', '#1FA0A6', '#E0F3F4'],
  ['Ezan', 'Baby', '#3B9BE5', '#E3F1FB'], ['Shopping', 'ShoppingBag', '#8A5CF0', '#EFE9FD'],
  ['Other', 'Briefcase', '#5B5FD6', '#ECECFB'], ['Entertainment', 'DeviceMobile', '#E5683E', '#FBE8E1'],
  ['Medical', 'Pill', '#A0714F', '#F3EBE4'], ['EMI', 'Heartbeat', '#E0457B', '#FCE6EE'],
  ['Loans & EMIs', 'Bank', '#E5A020', '#FCF3E0'], ['Income', 'Briefcase', '#2E9E6B', '#E6F4EC'],
  ['Remittance', 'House', '#E5A020', '#FCF3E0'],
]
const categories: Category[] = CATS.map(([name, icon, color, bg], i) => ({ id: `c${i}`, name, icon, color, bg_color: bg, is_default: true, group_id: null, created_by: null }))
const data = {
  groupId: 'g1', groupName: 'Home', currentUserId: 'u1', categories,
  members: [{ id: 'u1', display_name: 'Shaheen', avatar_color: '#3B6FF6' }, { id: 'u2', display_name: 'Partner', avatar_color: '#2E9E6B' }],
}
const row = { id: 't1', kind: 'expense' as const, note: 'Carrefour', amount: 142.5, expense_date: '2026-12-24', created_at: '2026-12-24T10:00:00Z', category_id: 'c1', paid_by: 'u1', source: 'manual' as const, debt_id: null, debt_grams: null, recurring_id: null, categories: { id: 'c1', name: 'Groceries', icon: 'ShoppingCart', color: '#2E9E6B', bg_color: '#E6F4EC' } }

function Check() {
  const params = useSearchParams()
  const old = params.get('layout') === 'old'
  const screen = params.get('screen') ?? 'add'
  const [client] = useState(makeQueryClient)
  // The (app) layout and AppContent as on main (old) or on PR #12 (new).
  return (
    <QueryClientProvider client={client}>
      <div className="flex flex-col items-center min-h-screen" style={{ background: 'var(--gutter)' }}>
        <div className="relative flex flex-col w-full" style={old
          ? { maxWidth: 430, minHeight: '100svh', background: 'var(--background)', overflow: 'hidden' }
          : { maxWidth: 430, height: '100svh', background: 'var(--background)', overflow: 'hidden' }}>
          <div id="page-area" className={old ? 'flex-1 overflow-y-auto' : 'flex-1 min-h-0 overflow-y-auto overscroll-contain'} style={{ paddingBottom: 0, paddingTop: 'env(safe-area-inset-top)' }}>
            {screen === 'edit' ? <TxnEditForm data={data} row={row} /> : <ExpenseAddForm data={data} startIncome={screen === 'income'} />}
          </div>
        </div>
      </div>
    </QueryClientProvider>
  )
}

export default function Page() {
  return <Suspense><Check /></Suspense>
}
