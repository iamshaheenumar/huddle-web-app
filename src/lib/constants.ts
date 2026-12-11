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

// Where the Apple Pay auto-log automation in Shortcuts sends each payment.
// Setup shows it with the site's own origin in front.
export const AUTOLOG_PATH = '/api/autolog'
