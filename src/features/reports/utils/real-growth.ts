import type { Asset, DailyPrice, Transaction } from '@/shared/types/domain';
import { addDays, daysBetweenJalaali, formatJalaali, parseJalaali, type JalaaliDate } from '@/shared/utils/jalali';
import { addIntervalDate } from '@/features/deadlines/utils/schedule';
import { assetNetAmountThroughDate } from '@/features/dashboard/utils/portfolio-history';
import { groupConvertTransactions } from '@/features/transactions/utils/convert-transaction';
import { effectivePriceAt } from './price-history';

export type Flow = { day: number; amount: number };

// End-of-day Modified Dietz. External additions increase capital, not profit.
export function performance(open: number, close: number, days: number, flows: Flow[]) {
  const net = flows.reduce((s, f) => s + f.amount, 0);
  const base = open + flows.reduce((s, f) => s + f.amount * ((days - f.day) / days), 0);
  const gain = close - open - net;
  const nominal = days > 0 && base > 0 ? gain / base : null;
  return { open, close, net, gain, nominal };
}

export function adjustedReturn(nominal: number, annualPercent: number, years: number) {
  if (!Number.isFinite(annualPercent) || annualPercent <= -100 || years <= 0) return null;
  const factor = (1 + annualPercent / 100) ** years;
  return { periodInflation: factor - 1, real: (1 + nominal) / factor - 1 };
}

function sides(tx: Transaction) {
  const incoming = tx.type === 'BUY' || tx.type === 'INCOME';
  return {
    from: tx.source_asset_id ?? (!incoming && tx.type !== 'TRANSFER' ? tx.asset_id : null),
    to: tx.target_asset_id ?? (incoming ? tx.asset_id : null),
  };
}

export function investmentGrowth(input: {
  assets: Asset[];
  transactions: Transaction[];
  prices: DailyPrice[];
  today: JalaaliDate;
  months: number;
  usdAt: (date: string) => number | null;
}) {
  const { assets, transactions, prices, today, months, usdAt } = input;
  const start = addIntervalDate(today, -months, 'month');
  const days = daysBetweenJalaali(start, today);
  const from = formatJalaali(start);
  const end = formatJalaali(today);
  const included = assets.filter((a) => a.include_in_balance !== false && a.include_in_profit_loss !== false);
  const ids = new Set(included.map((a) => a.id));
  const inside = (id: string | null) => !!id && ids.has(id);
  const gold = assets.find(
    (a) => a.price_source_id === 'zarpay.gold' || (/طلا/.test(a.name) && /^(گرم|g)$/i.test(a.unit.trim()))
  );
  const period = transactions.filter((t) => t.date_string > from && t.date_string <= end);
  const internal = new Set<string>();
  for (const { sell, buy } of groupConvertTransactions(period)) {
    if (inside(sides(sell).from) && inside(sides(buy).to) && !sell.target_wallet_id && !buy.source_wallet_id) {
      internal.add(sell.id);
      internal.add(buy.id);
    }
  }
  const dollars: Flow[] = [];
  const tomans: Flow[] = [];
  let missing = 0;
  let estimated = false;
  for (const tx of period) {
    if (internal.has(tx.id)) continue;
    const { from: source, to } = sides(tx);
    const direction = Number(inside(to)) - Number(inside(source));
    if (!direction) continue;
    const qty = Number(tx.amount ?? (direction > 0 ? tx.target_amount : tx.source_amount));
    const toman = Number(tx.amount_toman_at_time) || qty * Number(tx.price_toman);
    const fx = Number(tx.usd_rate) || usdAt(tx.date_string);
    const usd = Number(tx.amount_usd_at_time) || (fx && fx > 0 ? toman / fx : 0);
    if (!(toman > 0 && usd > 0 && qty > 0 && Number(tx.price_toman) > 0)) {
      missing++;
      continue;
    }
    if (!tx.amount_usd_at_time && !tx.usd_rate) estimated = true;
    const day = daysBetweenJalaali(start, parseJalaali(tx.date_string)!);
    dollars.push({ day, amount: direction * usd });
    tomans.push({ day, amount: direction * toman });
  }

  const points = Array.from({ length: 13 }, (_, i) => {
    const date = formatJalaali(addDays(start, Math.round((days * i) / 12)));
    let toman = 0,
      usd = 0;
    let valid = true;
    for (const a of included) {
      const qty = assetNetAmountThroughDate(a.id, transactions, date);
      if (!qty) continue;
      const price = effectivePriceAt(a, date, prices, end, transactions);
      if (!price || qty < 0) {
        valid = false;
        break;
      }
      if (price.sourceDate !== date) estimated = true;
      toman += qty * price.priceToman;
      usd += qty * price.priceUsd;
    }
    const gram = gold && effectivePriceAt(gold, date, prices, end, transactions)?.priceToman;
    return { date, toman, usd, gold: gram ? toman / gram : null, valid };
  });
  const a = points[0]!,
    b = points[12]!;
  const valid = a.valid && b.valid && !missing;
  return {
    points,
    estimated,
    missing,
    from,
    end,
    days,
    usd: valid ? performance(a.usd, b.usd, days, dollars) : null,
    toman: valid ? performance(a.toman, b.toman, days, tomans) : null,
  };
}
