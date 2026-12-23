import TxnEditScreen from '@/features/txnEdit/TxnEditScreen'

// The shell is the same for every transaction (the screen reads the id and its
// data on the client), so each path is rendered statically on first visit.
export async function generateStaticParams() {
  return []
}

export default function TransactionPage() {
  return <TxnEditScreen />
}
