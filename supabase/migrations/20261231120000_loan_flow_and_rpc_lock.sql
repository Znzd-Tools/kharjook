-- 1) Loan money is not income, and paying a loan back is not spending.
--    Loans of type 'expense' (buy now, pay later) stay normal expenses.
ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS is_loan_flow boolean NOT NULL DEFAULT false;

-- Money received from a loan: written by the loan form as "وام: <title>".
UPDATE public.transactions
SET is_loan_flow = true
WHERE type = 'INCOME'
  AND category_id IS NULL
  AND note LIKE 'وام: %';

-- Loan payments: the linked row, plus earlier partial payments (only the last
-- one is linked), which carry the loan title and no category.
UPDATE public.transactions t
SET is_loan_flow = true
FROM public.loans l
WHERE l.type = 'loan'
  AND l.user_id = t.user_id
  AND t.type = 'EXPENSE'
  AND t.category_id IS NULL
  AND (
    t.note = l.title
    OR EXISTS (
      SELECT 1 FROM public.loan_installments i
      WHERE i.loan_id = l.id AND i.paid_transaction_id = t.id
    )
  );

-- 2) These SECURITY DEFINER functions are for the server (service role) only;
--    `anon` could still call them, with any user id.
DO $$
DECLARE f regprocedure;
BEGIN
  FOR f IN
    SELECT p.oid::regprocedure
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN (
        'get_period_cashflow_toman',
        'get_today_expense_total_toman',
        'get_category_expense_toman_for_period',
        'goals_drop_deleted_asset'
      )
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;
