import { AutologGate } from '@/features/autolog/autologUi/AutologUi'
import SettingsView from '@/features/autolog/settingsView/SettingsView'

// Static shell: settings load on the client, for users with the auto-log flag.
export default function ApplePaySettingsPage() {
  return (
    <AutologGate>
      <SettingsView />
    </AutologGate>
  )
}
