/**
 * Rules for a set of allocation goals:
 *  - set ("basket") goals together ≤ 100%
 *  - asset goals together ≤ 100%
 *  - asset goals inside one set ≤ that set's goal
 *  - an asset is in at most one set
 *  - one goal per asset and kind
 */
import type { Asset, Goal } from '@/shared/types/domain';

/** Asset ids of a basket goal (empty for other goals). */
export const basketAssetIds = (g: Pick<Goal, 'scope' | 'asset_ids'>): string[] => (g.scope === 'basket' ? (g.asset_ids ?? []) : []);

export function validateGoalSet(goals: Goal[], assets: Pick<Asset, 'id' | 'name'>[]): string[] {
  const assetName = new Map(assets.map((a) => [a.id, a.name]));
  const pct = (g: Goal) => Number(g.target_percent ?? 0);
  const baskets = goals.filter((g) => g.scope === 'basket');
  const items = goals.filter((g) => g.scope === 'asset' && g.target_kind === 'allocation_percent');
  const issues: string[] = [];
  const f = (n: number) => `${n.toLocaleString('fa-IR', { maximumFractionDigits: 1 })}٪`;

  for (const b of baskets) {
    if (basketAssetIds(b).length < 2) issues.push(`مجموعه‌ی «${b.name ?? ''}» باید حداقل دو دارایی داشته باشد.`);
  }

  const setSum = baskets.reduce((s, g) => s + pct(g), 0);
  if (setSum > 100.0001) issues.push(`جمع هدف مجموعه‌ها ${f(setSum)} است و نباید از ۱۰۰٪ بیشتر شود.`);
  const itemSum = items.reduce((s, g) => s + pct(g), 0);
  if (itemSum > 100.0001) issues.push(`جمع هدف دارایی‌ها ${f(itemSum)} است و نباید از ۱۰۰٪ بیشتر شود.`);

  // An asset belongs to one set at most.
  const basketOf = new Map<string, Goal>();
  for (const b of baskets) {
    for (const id of basketAssetIds(b)) {
      const other = basketOf.get(id);
      if (other) issues.push(`«${assetName.get(id) ?? 'دارایی'}» در دو مجموعه هست («${other.name ?? ''}» و «${b.name ?? ''}»).`);
      basketOf.set(id, b);
    }
  }

  const byBasket = new Map<string, number>();
  for (const g of items) {
    const b = g.asset_id ? basketOf.get(g.asset_id) : undefined;
    if (b) byBasket.set(b.id, (byBasket.get(b.id) ?? 0) + pct(g));
  }
  for (const b of baskets) {
    const sum = byBasket.get(b.id) ?? 0;
    if (sum > pct(b) + 0.0001) issues.push(`در مجموعه‌ی «${b.name ?? ''}»، جمع هدف دارایی‌ها ${f(sum)} از هدف مجموعه (${f(pct(b))}) بیشتر است.`);
  }

  const seen = new Set<string>();
  for (const g of goals) {
    if (g.scope !== 'asset') continue;
    const k = `${g.asset_id}|${g.target_kind}`;
    if (seen.has(k)) {
      issues.push('برای یک دارایی دو هدف از یک نوع ثبت شده است.');
      break;
    }
    seen.add(k);
  }
  return issues;
}
