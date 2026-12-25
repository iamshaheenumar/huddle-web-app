'use client'

import { usePathname } from 'next/navigation'
import { hidesBottomNav } from './navPaths'

// The scrolling page area; reserves room for the bottom nav only where it shows.
// min-h-0 lets it shrink to the screen and scroll, instead of growing with its
// content and leaving the whole document to scroll (which breaks sticky bars).
export default function AppContent({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  return (
    <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain" style={{ paddingBottom: hidesBottomNav(pathname) ? 0 : 80, paddingTop: 'env(safe-area-inset-top)' }}>
      {children}
    </div>
  )
}
