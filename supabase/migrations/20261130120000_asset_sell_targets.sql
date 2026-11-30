-- Sell targets on assets. Dollar only: price in USD or active profit/loss % in USD.
-- A target warns once when it is reached (armed → false) and arms again when
-- the value moves 3% back. Checked by the morning and evening jobs.
CREATE TABLE IF NOT EXISTS public.asset_sell_targets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  asset_id uuid NOT NULL REFERENCES public.assets (id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('price_above', 'profit_pct', 'price_below', 'loss_pct')),
  value numeric NOT NULL CHECK (value > 0),
  note text,
  armed boolean NOT NULL DEFAULT true,
  triggered_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS asset_sell_targets_user_idx ON public.asset_sell_targets (user_id);
CREATE INDEX IF NOT EXISTS asset_sell_targets_asset_idx ON public.asset_sell_targets (asset_id);

ALTER TABLE public.asset_sell_targets ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS asset_sell_targets_all_own ON public.asset_sell_targets;
CREATE POLICY asset_sell_targets_all_own ON public.asset_sell_targets
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
