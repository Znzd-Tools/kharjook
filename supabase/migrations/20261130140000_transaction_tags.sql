-- Tags on transactions: "for whom" / "which project" (e.g. سپیده, عروسی),
-- next to the category ("what"). Free text, several per transaction.
ALTER TABLE public.transactions ADD COLUMN IF NOT EXISTS tags text[] NOT NULL DEFAULT '{}';
CREATE INDEX IF NOT EXISTS transactions_tags_gin ON public.transactions USING gin (tags);
