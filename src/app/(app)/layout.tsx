import AppContent from '@/features/common/AppContent'
import BottomNav from '@/features/common/BottomNav'
import QueryProvider from '@/features/common/QueryProvider'

// Reads nothing on the server so pages can be static shells: the proxy guards
// auth and data comes from the client query cache. The column is exactly one
// screen tall and the page scrolls inside it (AppContent), so a sticky bar
// such as Add expense's keypad and save button stays on screen.
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <QueryProvider>
      <div className="flex flex-col items-center min-h-screen" style={{ background: 'var(--gutter)' }}>
        <div
          className="relative flex flex-col w-full"
          style={{ maxWidth: 430, height: '100svh', background: 'var(--background)', overflow: 'hidden' }}
        >
          <AppContent>{children}</AppContent>
          <div className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full" style={{ maxWidth: 430 }}>
            <BottomNav />
          </div>
        </div>
      </div>
    </QueryProvider>
  )
}
