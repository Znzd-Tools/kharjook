-- Notification cleanup (2026-12-04)
--  * Per-expense alert removed completely: rows, enum value, today-total RPC.
--  * "Prices updated" message folded into the morning summary: rows, enum value.
--  * Missing kinds added: backup, monthly_review (code used them; inserts failed,
--    so dedup did not work) and the new spend_anomaly.
--  * Settings: drop the removed keys; morning summary push takes over the
--    old price-update push switch.

delete from public.notification_deliveries where kind::text in ('expense_alert', 'price_update');

alter type public.notification_delivery_kind rename to notification_delivery_kind_old;
create type public.notification_delivery_kind as enum (
  'daily_report',
  'loan_reminder',
  'category_cap_alert',
  'push_reminder',
  'expense_reminder',
  'backup',
  'monthly_review',
  'spend_anomaly'
);
alter table public.notification_deliveries
  alter column kind type public.notification_delivery_kind using kind::text::public.notification_delivery_kind;
drop type public.notification_delivery_kind_old;

drop function if exists public.get_today_expense_total_toman(uuid, text);

update public.notification_settings
set channels = case
    when coalesce((channels -> 'price_update' ->> 'push')::boolean, false)
      then jsonb_set(channels - 'price_update' - 'expense_alert', '{report,push}', 'true'::jsonb, true)
    else channels - 'price_update' - 'expense_alert'
  end
where channels ? 'price_update' or channels ? 'expense_alert';
