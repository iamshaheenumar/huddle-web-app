import { DebtsGate } from '@/features/debts/debtUi/DebtUi'
import DebtFormScreen from '@/features/debts/debtForm/DebtFormScreen'

// Rendered statically on first visit, like the debt's own page.
export async function generateStaticParams() {
  return []
}

export default function EditDebtPage() {
  return (
    <DebtsGate>
      <DebtFormScreen />
    </DebtsGate>
  )
}
