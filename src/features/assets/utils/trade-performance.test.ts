import { describe, expect, it } from 'vitest';
import { buy, sell, testAsset } from '@/test/fixtures';
import { calculateAssetStats } from '@/shared/utils/calculate-asset-stats';
import { annualized, assetTradeHistory } from './trade-performance';

describe('asset trade returns', () => {
  it('keeps the original purchase hypothetical even after closing, with independent FX', () => {
    const entry = { ...buy('1403/01/01', 2, 800), usd_rate: 50 };
    const rows = [entry, sell('1403/01/10', 2, 900)];
    const { stats, performance } = assetTradeHistory(testAsset, rows, 'USD', 100, '1403/02/01');
    expect(stats).toEqual(calculateAssetStats(testAsset, rows, 'USD', 100));
    expect(stats.totalAmount).toBe(0);
    expect(performance.get(entry.id)).toMatchObject({
      days: 31,
      result: { TOMAN: { value: 400, percent: 25 }, USD: { value: -12, percent: -37.5 } },
    });
  });

  it('locks weighted sale cost at execution and separately compares holding to today', () => {
    const sale = sell('1403/01/03', 2, 750);
    const rows = [buy('1403/01/04', 1, 2000), sale, buy('1403/01/01', 3, 400),
      { ...buy('1403/01/02', 1, 800), usd_rate: 200 }];
    const { performance } = assetTradeHistory(testAsset, rows, 'TOMAN', 100, '1403/02/01');
    expect(performance.get(sale.id)).toMatchObject({
      partial: false,
      result: { TOMAN: { value: 500, percent: 50 }, USD: { value: 7, percent: 87.5 } },
      holding: { TOMAN: { value: 500 }, USD: { value: 5 } },
    });
  });

  it('limits realized return to held units, with snapshot and side quantity fallback', () => {
    const entry = { ...buy('1403/01/01', 1, 500), amount: null, usd_rate: null, amount_usd_at_time: 6 };
    const sale = sell('1403/01/02', 3, 700);
    const { performance } = assetTradeHistory(testAsset, [entry, sale], 'TOMAN', 100, '1403/01/03');
    expect(performance.get(sale.id)).toMatchObject({
      partial: true, result: { TOMAN: { value: 200 }, USD: { value: 1 } },
    });
  });

  it('does not present missing prices or cost as a zero or total loss', () => {
    const sale = { ...sell('1403/01/01', 1, 800), usd_rate: null };
    const { performance } = assetTradeHistory(
      { ...testAsset, price_toman: 0, price_usd: 0 }, [sale], 'USD', 0, '1403/01/01'
    );
    expect(performance.get(sale.id)).toMatchObject({
      result: { TOMAN: null, USD: null }, holding: { TOMAN: null, USD: null },
    });
  });

  it('annualizes compound returns only after 30 days', () => {
    expect(annualized(10, 29)).toBeNull();
    expect(annualized(21, 730)).toBeCloseTo(10);
  });
});
