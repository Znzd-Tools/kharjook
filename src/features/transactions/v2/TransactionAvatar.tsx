import { Avatar } from '@/design-system';
import { ArrowLeftRight, Coins, RefreshCw } from '@/design-system/icons';
import type { Transaction } from '@/shared/types/domain';
import { categoryIcon } from './category-icon';

const TINTS = ['peach', 'mint', 'sky', 'lemon', 'lilac', 'rose'] as const;

/** Same category = same color everywhere. */
function tintFor(id: string | null) {
  if (!id) return 'lilac' as const;
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return TINTS[h % TINTS.length]!;
}

/** Icon of one transaction row, by type or category. */
export function TransactionAvatar({ tx, categoryName, convert = false }: { tx: Transaction; categoryName?: string | null; convert?: boolean }) {
  if (convert) return <Avatar tone="lilac" fallback={<RefreshCw />} />;
  if (tx.type === 'TRANSFER') return <Avatar tone="sky" fallback={<ArrowLeftRight />} />;
  if (tx.type === 'BUY' || tx.type === 'SELL') return <Avatar tone="lemon" fallback={<Coins />} />;
  return <Avatar tone={tintFor(tx.category_id)} fallback={categoryIcon(categoryName ?? '')} />;
}
