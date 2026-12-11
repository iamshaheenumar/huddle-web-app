import { DebtsGate } from '@/features/debts/debtUi/DebtUi'
import DebtsScreen from '@/features/debts/debtsScreen/DebtsScreen'

// Static shell: the screen reads debts from the client cache.
export default function DebtsPage() {
  return (
    <DebtsGate>
      <DebtsScreen />
    </DebtsGate>
  )
}
