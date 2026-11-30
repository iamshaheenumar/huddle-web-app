export const CATEGORIES = [
  { name: 'Groceries', icon: 'ShoppingCart', color: '#2E9E6B', bg_color: '#E6F4EC' },
  { name: 'Eating out', icon: 'ForkKnife', color: '#E5683E', bg_color: '#FBE8E1' },
  { name: 'Bills & Utilities', icon: 'Lightning', color: '#3B6FF6', bg_color: '#E9F0FE' },
  { name: 'Transport', icon: 'Car', color: '#1FA0A6', bg_color: '#E0F3F4' },
  { name: 'Shopping', icon: 'ShoppingBag', color: '#8A5CF0', bg_color: '#EFE9FD' },
] as const

export const MEMBER_COLORS = [
  '#3B6FF6',
  '#2E9E6B',
  '#E5683E',
  '#8A5CF0',
  '#1FA0A6',
  '#E5A020',
]

export const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

export const CURRENCY = 'AED'

// iCloud link to the shared "Log to Huddle" shortcut used by Apple Pay auto-log.
// null until the shortcut is published; setup then says the link isn't ready.
export const APPLE_PAY_SHORTCUT_URL: string | null = null

// The name the shortcut is saved under; setup runs it by name for the test.
export const APPLE_PAY_SHORTCUT_NAME = 'Log to Huddle'
