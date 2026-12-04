-- Tags on cheques, loans and subscriptions. When one is paid, its tags are
-- copied to the payment transaction (and to the loan receipt transaction).
alter table public.checks add column if not exists tags text[] not null default '{}';
alter table public.loans add column if not exists tags text[] not null default '{}';
alter table public.subscriptions add column if not exists tags text[] not null default '{}';
