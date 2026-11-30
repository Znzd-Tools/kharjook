-- Group goals (an allocation % for an asset category) are removed: sets
-- ("basket" goals) cover them. Drop the scope, its index and goals.category_id.
DELETE FROM public.goals WHERE scope = 'asset_group';
DROP INDEX IF EXISTS public.goals_category_kind_unique;

ALTER TABLE public.goals DROP CONSTRAINT IF EXISTS goals_scope_target_check;
ALTER TABLE public.goals DROP CONSTRAINT IF EXISTS goals_scope_check;
ALTER TABLE public.goals DROP CONSTRAINT IF EXISTS goals_category_id_fkey;
ALTER TABLE public.goals DROP COLUMN IF EXISTS category_id;

ALTER TABLE public.goals ADD CONSTRAINT goals_scope_check CHECK (scope = ANY (ARRAY['asset'::text, 'basket'::text]));
ALTER TABLE public.goals ADD CONSTRAINT goals_scope_target_check CHECK (
  (
    scope = 'asset' AND asset_id IS NOT NULL AND asset_ids IS NULL AND (
      (target_kind = 'quantity' AND target_quantity IS NOT NULL AND target_quantity > 0 AND target_percent IS NULL)
      OR (target_kind = 'allocation_percent' AND target_percent IS NOT NULL AND target_percent > 0 AND target_percent <= 100 AND target_quantity IS NULL)
    )
  )
  OR (
    scope = 'basket' AND asset_id IS NULL
    AND asset_ids IS NOT NULL AND cardinality(asset_ids) >= 2
    AND name IS NOT NULL AND char_length(trim(name)) > 0
    AND target_kind = 'allocation_percent' AND target_percent IS NOT NULL AND target_percent > 0 AND target_percent <= 100 AND target_quantity IS NULL
  )
);
