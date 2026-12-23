'use client'

import Link from 'next/link'
import { useParams } from 'next/navigation'
import { useIsMutating } from '@tanstack/react-query'
import ExpenseAddSkeleton from '@/features/expenseAdd/expenseAddSkeleton/ExpenseAddSkeleton'
import { useExpenseAddData } from '@/features/expenseAdd/queries'
import { useAllTransactions } from '@/features/history/queries'
import { DELETE_EXPENSE, type ExpenseDelete } from '@/lib/query/mutations'
import TxnEditForm from './TxnEditForm'

// One transaction: what it is, and the fields that can change.
export default function TxnEditScreen() {
  const { id } = useParams<{ id: string }>()
  const data = useExpenseAddData()
  const rows = useAllTransactions()
  // Deleting from this screen hides the row before the screen navigates away.
  const deleting = useIsMutating({
    mutationKey: DELETE_EXPENSE,
    predicate: m => (m.state.variables as ExpenseDelete | undefined)?.id === id,
  })

  if (!data || !rows || deleting > 0) return <ExpenseAddSkeleton />
  const row = rows.find(r => r.id === id)

  if (!row) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen px-5 text-center" style={{ background: 'var(--background)' }}>
        <p className="text-row font-bold" style={{ color: 'var(--ink)' }}>This transaction isn&apos;t in your group</p>
        <Link href="/history" className="mt-3 text-body font-bold py-2" style={{ color: 'var(--primary-text)' }}>Back to History</Link>
      </div>
    )
  }

  // Keyed so a fresh copy of the row (after a sync) resets the form.
  return <TxnEditForm key={`${row.id}:${row.amount}:${row.expense_date}:${row.category_id}:${row.paid_by}:${row.note}`} data={data} row={row} />
}
