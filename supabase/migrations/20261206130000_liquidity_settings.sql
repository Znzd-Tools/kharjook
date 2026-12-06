-- Settings of the liquidity check (accounts, funding day, budget ...), kept per
-- user so they follow the user to every device. Shape: see LiquiditySettings
-- in src/features/liquidity/utils/liquidity-check.ts. Unknown keys are ignored.
alter table public.user_preferences
  add column if not exists liquidity_settings jsonb not null default '{}'::jsonb;
