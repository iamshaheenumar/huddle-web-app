-- ============================================================
-- Huddle Finance App — Reset Schema
-- DANGER: drops all app tables/functions and their data.
-- Run this in the Supabase SQL Editor, then run schema.sql.
-- ============================================================

-- Ignore the error when pg_cron or the job isn't there.
do $$ begin perform cron.unschedule('process-recurring-expenses'); exception when others then null; end $$;

-- Auto-log keys live in Vault, which dropping the table doesn't clear.
do $$ begin delete from vault.secrets where id in (select key_secret_id from public.autolog_connections); exception when others then null; end $$;

drop table if exists
  public.gold_prices,
  public.debt_entries,
  public.debts,
  public.autolog_inbox,
  public.merchant_rules,
  public.autolog_connections,
  public.user_feature_flags,
  public.feature_flags,
  public.app_admins,
  public.expenses,
  public.recurring_expenses,
  public.group_email_invites,
  public.group_invites,
  public.budget_categories,
  public.budgets,
  public.categories,
  public.group_members,
  public.groups,
  public.profiles
cascade;

drop trigger if exists on_auth_user_created on auth.users;
drop function if exists public.handle_new_user();
drop function if exists public.create_debt(jsonb);
drop function if exists public.debt_balances(uuid);
drop function if exists public.debt_left(uuid);
drop function if exists public.check_debt_group();
drop function if exists public.debts_keep_unit();
drop function if exists public.create_group(text);
drop function if exists public.user_group_ids();
drop function if exists public.join_group_by_code(text);
drop function if exists public.get_invite_preview(text);
drop function if exists public.switch_active_group(uuid);
drop function if exists public.set_recurring_active(uuid, boolean);
drop function if exists public.update_recurring_expense(jsonb);
drop function if exists public.create_recurring_expense(jsonb, uuid, timestamptz);
drop function if exists public.catch_up_recurring(uuid);
drop function if exists public.process_recurring_expenses(uuid, date);
drop function if exists public.recurring_first_index_on_or_after(date, text, date);
drop function if exists public.recurring_next_due(date, text, integer, text, date, integer, integer);
drop function if exists public.recurring_occurrence(date, text, integer);
drop function if exists public.recurring_today();
drop function if exists public.autolog_undo(uuid);
drop function if exists public.autolog_dismiss(uuid);
drop function if exists public.autolog_review(uuid, uuid, boolean);
drop function if exists public.autolog_review(uuid, uuid, boolean, numeric);
drop function if exists public.autolog_ingest(text, numeric, text, text, text, timestamptz);
drop function if exists public.autolog_disconnect();
drop function if exists public.autolog_update_settings(text, boolean, uuid);
drop function if exists public.autolog_create_key(uuid);
drop function if exists public.autolog_reveal_key();
drop function if exists public.autolog_forget_key_secret();
drop function if exists public.autolog_merchant_key(text);
drop function if exists public.admin_set_user_flag(uuid, text, boolean);
drop function if exists public.admin_find_users(text);
drop function if exists public.admin_list_flag_users(text);
drop function if exists public.admin_set_flag_global(text, boolean);
drop function if exists public.admin_list_flags();
drop function if exists public.assert_app_admin();
drop function if exists public.is_app_admin();
drop function if exists public.my_features();
drop function if exists public.has_feature(uuid, text);
