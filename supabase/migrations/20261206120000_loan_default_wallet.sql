-- The account that normally pays a loan's installments. Read by the liquidity
-- check to know where each installment's money has to be. Null = the
-- installments account.
alter table public.loans
  add column if not exists default_wallet_id uuid references public.wallets (id) on delete set null;
