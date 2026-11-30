import { AutologGate } from '@/features/autolog/autologUi/AutologUi'
import SetupFlow from '@/features/autolog/setupFlow/SetupFlow'

// Static shell: setup runs on the client, for users with the auto-log flag.
export default function ApplePaySetupPage() {
  return (
    <AutologGate>
      <SetupFlow />
    </AutologGate>
  )
}
