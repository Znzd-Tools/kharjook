import { expect, it } from 'vitest';
import { buy, makeTx, sell, testAsset } from '@/test/fixtures';
import { adjustedReturn, performance, investmentGrowth } from './real-growth';
import { behavior } from './behavior';

it('compounds the manual annual rate for the exact horizon', () => {
  expect(adjustedReturn(0.01, 4, 1)?.real).toBeCloseTo(-0.02884615, 7);
  expect(adjustedReturn(0.02, 4.04, 0.5)?.real).toBeCloseTo(0, 9);
  expect(adjustedReturn(0.01, -100, 1)).toBeNull();
  expect(adjustedReturn(0.01, 0, 1)?.real).toBeCloseTo(0.01);
});
it('weights capital at the end of each flow day and rejects no capital', () => {
  expect(performance(100, 230, 30, [{ day: 15, amount: 100 }]).nominal).toBeCloseTo(0.2);
  expect(performance(0, 200, 30, [{ day: 30, amount: 200 }]).nominal).toBeNull();
  expect(performance(100, 50, 30, [{ day: 30, amount: -50 }]).gain).toBe(0);
});

const today = { jy: 1404, jm: 1, jd: 1 };
const common = { assets: [testAsset], today, months: 12, prices: [], usdAt: () => null };
it('does not attribute savings, wallet movements or outside holdings to investment gains', () => {
  const transactions = [
    buy('1403/01/01', 10, 900),
    buy('1403/05/02', 1, 1000),
    sell('1403/12/15', 1, 1000),
    makeTx({ type: 'INCOME', date_string: '1403/02/01', target_wallet_id: 'w', target_amount: 200000 }),
    makeTx({ type: 'BUY', asset_id: 'car', amount: 2, price_toman: 500000, date_string: '1403/02/01' }),
  ];
  const r = investmentGrowth({
    ...common,
    transactions,
    assets: [testAsset, { ...testAsset, id: 'car', include_in_balance: false }],
  });
  expect(r.usd).toMatchObject({ open: 90, close: 100, net: 0, gain: 10 });
  expect(r.toman?.gain).toBe(1000);
  expect(r.points.at(-1)?.gold).toBe(10);
});
it('keeps a conversion inside the portfolio and rejects unpriced flows', () => {
  const s = { ...sell('1403/03/01', 1, 1000), operation_id: 'pair' };
  const b = { ...buy('1403/03/01', 1, 990), asset_id: 'b', target_asset_id: 'b', operation_id: 'pair' };
  const result = investmentGrowth({
    ...common,
    assets: [testAsset, { ...testAsset, id: 'b' }],
    transactions: [buy('1403/01/01', 1, 1000), s, b],
  });
  expect(result.usd?.net).toBe(0);
  expect(investmentGrowth({ ...common, transactions: [{ ...s, price_toman: null }] }).usd).toBeNull();
});
it('compares equivalent periods across a Jalali year boundary', () => {
  const exp = (date_string: string, amount: number) =>
    makeTx({ type: 'EXPENSE', date_string, amount_toman_at_time: amount, category_id: 'a' });
  const rows = [exp('1403/12/01', 100), exp('1403/12/02', 50), exp('1404/01/01', 130), exp('1404/01/02', 500)];
  expect(behavior(rows, [], today, true).changes[0]?.pct).toBe(30);
  expect(behavior(rows, [], today).total).toBe(130);
  expect(behavior(rows, [], today).changes[0]?.pct).toBeNull();
});
