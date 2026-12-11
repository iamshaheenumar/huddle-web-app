import { DebtsGate } from '@/features/debts/debtUi/DebtUi'
import DebtDetailScreen from '@/features/debts/debtDetail/DebtDetailScreen'

// The shell is the same for every debt (the screen reads the id and its data
// on the client), so each path is rendered statically on first visit.
export async function generateStaticParams() {
  return []
}

export default function DebtPage() {
  return (
    <DebtsGate>
      <DebtDetailScreen />
    </DebtsGate>
  )
}
