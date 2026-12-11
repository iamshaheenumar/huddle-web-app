import { DebtsGate } from '@/features/debts/debtUi/DebtUi'
import DebtFormScreen from '@/features/debts/debtForm/DebtFormScreen'

export default function NewDebtPage() {
  return (
    <DebtsGate>
      <DebtFormScreen />
    </DebtsGate>
  )
}
