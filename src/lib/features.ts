// Keys of rows in public.feature_flags. A flag is on for a user when their
// override says so, else when it's on for everyone (see my_features() in
// supabase/schema.sql). Flags are switched on /admin/flags.
export const FEATURES = {
  applePayAutolog: 'apple_pay_autolog',
  debts: 'debts',
} as const

export type FeatureKey = (typeof FEATURES)[keyof typeof FEATURES]
