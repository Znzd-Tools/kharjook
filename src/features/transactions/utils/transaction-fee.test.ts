import { describe, expect, it } from 'vitest';
import type { Category, Transaction } from '@/shared/types/domain';
import { USD_RATE, wallets } from '@/test/golden/ledger.fixture';
import { groupConvertTransactions } from './convert-transaction';
import { feeForm, feeSuggestions, feeWalletOf, findFeeCategory, withFees } from './transaction-fee';
import { buildInitialForm, buildPayload } from './transaction-form-logic';
import type { FormState } from './transaction-form-types';

const form = (p: Partial<FormState>): FormState => ({ ...buildInitialForm(undefined, { defaultType: p.type }, USD_RATE), ...p });
const fee = (source_amount: number, date_string: string, source_wallet_id = 'w-irt') =>
  ({ id: `${source_amount}${date_string}`, type: 'EXPENSE', category_id: 'c-fee', source_amount, date_string, source_wallet_id }) as Transaction;

describe('transaction fee', () => {
  it('is taken from the Toman wallet that pays, or that gets the money of a sale', () => {
    expect(feeWalletOf(form({ type: 'TRANSFER', sourceKind: 'wallet', sourceId: 'w-irt', targetKind: 'wallet', targetId: 'w-cash' }), wallets)?.id).toBe('w-irt');
    expect(feeWalletOf(form({ type: 'SELL', sourceKind: 'asset', sourceId: 'gold', targetKind: 'wallet', targetId: 'w-cash' }), wallets)?.id).toBe('w-cash');
    expect(feeWalletOf(form({ type: 'EXPENSE', sourceKind: 'wallet', sourceId: 'w-usd' }), wallets)).toBeNull();
    expect(feeWalletOf(form({ type: 'EXPENSE', sourceKind: 'asset', sourceId: 'gold' }), wallets)).toBeNull();
  });

  it('suggests my two usual recent fees and the common ones, smallest first', () => {
    const rows = [
      fee(1100, '1405/08/01'), fee(1100, '1405/08/02'), fee(1100, '1405/08/03'),
      fee(33000, '1405/08/01'), fee(33000, '1405/08/02'),
      fee(700, '1405/08/02'), // once only
      fee(900, '1405/01/01'), fee(900, '1405/01/02'), fee(900, '1405/01/03'), // old
      fee(1, '1405/08/01', 'w-usd'), fee(1, '1405/08/02', 'w-usd'), // dollars
    ];
    expect(feeSuggestions(rows, wallets, 'c-fee', '1405/07/01')).toEqual([1100, 2150, 6000, 33000]);
    expect(feeSuggestions(rows, wallets, undefined, '1405/07/01')).toEqual([2150, 6000]);
  });

  it('builds a clean expense row from a purchase', () => {
    const buy = form({ type: 'BUY', targetKind: 'asset', targetId: 'gold', targetAmount: '2', sourceKind: 'wallet', sourceId: 'w-irt', sourceAmount: '18000000', priceToman: '9000000', note: 'x' });
    const row = buildPayload(feeForm(buy, wallets[0]!, 6000, 'c-fee'), 'u1', wallets, [], USD_RATE);
    expect(row).toMatchObject({
      type: 'EXPENSE', date_string: buy.date, source_wallet_id: 'w-irt', source_amount: 6000, category_id: 'c-fee',
      target_asset_id: null, target_amount: null, asset_id: null, amount: null, price_toman: null, note: null,
      amount_toman_at_time: 6000, amount_usd_at_time: 0.06,
    });
  });

  it('goes with its transaction on delete, and is never read as a convert', () => {
    const buy = { id: 'b', type: 'BUY', operation_id: null, date_string: '1405/08/01' } as Transaction;
    const its = { ...fee(6000, '1405/08/01'), operation_id: 'b' } as Transaction;
    const other = fee(6000, '1405/08/02');
    expect(withFees([buy], [buy, its, other])).toEqual([buy, its]);
    expect(withFees([buy, its], [buy, its, other])).toEqual([buy, its]);
    expect(withFees([its], [buy, its, other])).toEqual([its]);
    expect(groupConvertTransactions([buy, its, other])).toEqual([]);
  });

  it('finds the fee category among expense categories only', () => {
    const cats = [{ id: 'a', name: 'کارمزد', kind: 'income' }, { id: 'b', name: ' کارمزد ', kind: 'expense' }] as Category[];
    expect(findFeeCategory(cats)?.id).toBe('b');
  });
});
