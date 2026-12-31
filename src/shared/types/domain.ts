import type { User } from '@supabase/supabase-js';

export type CurrencyMode = 'TOMAN' | 'USD';

export const CURRENCIES = ['IRT', 'USD', 'TRY', 'EUR'] as const;
export type Currency = (typeof CURRENCIES)[number];

export const RATE_CURRENCIES = ['USD', 'TRY', 'EUR'] as const;
export type RateCurrency = (typeof RATE_CURRENCIES)[number];

export type TransactionType =
  | 'BUY'
  | 'SELL'
  | 'TRANSFER'
  | 'INCOME'
  | 'EXPENSE';

export type CategoryKind = 'asset' | 'income' | 'expense';
export type LoanType = 'expense' | 'loan';
export type LoanIntervalPeriod = 'day' | 'week' | 'month' | 'year';
export type NotificationReportInterval = 'daily' | 'weekly';
export type NotificationDeliveryKind =
  | 'daily_report'
  | 'loan_reminder'
  | 'category_cap_alert'
  | 'push_reminder'
  | 'expense_reminder'
  | 'backup'
  | 'monthly_review'
  | 'spend_anomaly';
/** asset = one asset; basket = a hand-picked set of assets (one % for all). */
export type GoalScope = 'asset' | 'basket';
export type GoalTargetKind = 'quantity' | 'allocation_percent';

export interface Category {
  id: string;
  user_id: string;
  name: string;
  color: string;
  kind: CategoryKind;
  parent_id: string | null;
  /**
   * Asset categories only. False = "total wealth only": its assets are kept
   * out of the investment portfolio (goals, allocation, net worth) and show
   * only in total wealth. It is the default for `Asset.include_in_balance`
   * of the assets in the category. Omitted = in the portfolio.
   */
  in_portfolio?: boolean;
  /**
   * Asset categories only, and only when `in_portfolio` is false. True =
   * "ignored": the assets kept out of the portfolio count in no total, not
   * even total wealth (e.g. a stake with no market price).
   */
  ignore_in_wealth?: boolean;
  order_index?: number;
  created_at?: string;
}

export interface CategorySpendingCap {
  id: string;
  user_id: string;
  category_id: string;
  monthly_limit_toman: number;
  created_at: string;
  updated_at: string;
}

export interface Asset {
  id: string;
  user_id: string;
  category_id: string | null;
  name: string;
  unit: string;
  /** UI-only display precision for asset quantities. */
  decimal_places: number;
  price_toman: number;
  price_usd: number;
  icon_url: string | null;
  /**
   * Slug from the user's price source catalog (`price_sources`) used to auto-fetch
   * prices. Nullable = manual-priced asset. Unknown slugs degrade gracefully in UI.
   */
  price_source_id: string | null;
  /**
   * Reporting-only flag:
   * - true: include this asset in profit/loss calculations
   * - false: exclude from P/L, but still include in portfolio value (unless
   *   `include_in_balance` is also false).
   */
  include_in_profit_loss: boolean;
  /**
   * When false, current value is excluded from dashboard total balance and
   * allocation chart; per-asset screens still show full stats. Omitted = included.
   */
  include_in_balance?: boolean;
  order_index?: number;
  created_at?: string;
  /** Set when archived: hidden from lists and pickers, not in any total. */
  archived_at?: string | null;
}

export interface Wallet {
  id: string;
  user_id: string;
  name: string;
  currency: Currency;
  initial_balance: number;
  icon_url: string | null;
  archived_at: string | null;
  /** Optional payment destination — digits only when stored. */
  card_number?: string | null;
  account_number?: string | null;
  /** Optional Sheba / IBAN — stored uppercase without spaces. */
  iban?: string | null;
  /** Optional account holder name for transfers. */
  account_owner_name?: string | null;
  order_index?: number;
  created_at: string;
}

export interface WalletSavingsPot {
  id: string;
  user_id: string;
  wallet_id: string;
  name: string;
  color: string;
  target_amount: number | null;
  current_amount: number;
  archived_at: string | null;
  order_index: number;
  created_at: string;
  updated_at: string;
}

export type SubscriptionStatus = 'active' | 'cancelled';

export interface Subscription {
  id: string;
  user_id: string;
  platform: string;
  amount: number;
  currency: Currency;
  interval_number: number;
  interval_period: LoanIntervalPeriod;
  next_due_date_string: string;
  wallet_id: string | null;
  category_id: string | null;
  /** Copied to the transaction when paid. */
  tags?: string[];
  status: SubscriptionStatus;
  cancelled_at: string | null;
  reminder_days_before: number[];
  note: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface SubscriptionPayment {
  id: string;
  user_id: string;
  subscription_id: string;
  due_date_string: string;
  amount: number;
  currency: Currency;
  transaction_id: string;
  paid_at: string;
  created_at: string;
}

export interface Person {
  id: string;
  user_id: string;
  name: string;
  /** Balance with this person is kept in this currency. Missing = IRT. */
  currency?: Currency;
  /** Opening balance in `currency`. > 0: person owes the user; < 0: the user owes. */
  initial_balance?: number;
  order_index?: number;
  created_at: string;
  updated_at: string;
}

export interface CurrencyRate {
  id: string;
  user_id: string;
  currency: RateCurrency;
  toman_per_unit: number;
  updated_at: string;
}

/** User override for transforming fetched provider quotes before save. */
export type PriceSourceUsdFactor = 'none' | 'multiply' | 'divide';

export interface PriceSourceSetting {
  user_id: string;
  slug: string;
  /** Multiplier applied first: stored = raw × conversion_rate ×/÷ USD (optional). */
  conversion_rate: number;
  /** After conversion_rate: multiply or divide by app USD/Toman rate; none = skip. */
  usd_factor: PriceSourceUsdFactor;
  updated_at: string;
}

/** User-scoped row in `price_sources` — the dynamic catalog backing auto-fetch. */
export interface PriceSourceRecord {
  user_id: string;
  slug: string;
  provider: 'abantether' | 'zarpay';
  label: string;
  fetch_key: string | null;
  updates_rate: RateCurrency | null;
  deprecated: boolean;
  is_builtin: boolean;
  created_at?: string;
  updated_at?: string;
}

/**
 * End-of-day price snapshot per user × asset × Jalali date.
 *
 * `source` priority (higher wins on the same key):
 *   manual (user explicit) > trade (derived from a BUY/SELL) > auto (reserved)
 *
 * `date_string` is canonical zero-padded Jalali "YYYY/MM/DD" — lexicographic
 * comparison is chronological; reports rely on that invariant.
 */
export type DailyPriceSource = 'manual' | 'trade' | 'auto';

export interface DailyPrice {
  user_id: string;
  asset_id: string;
  date_string: string;
  price_toman: number;
  price_usd: number;
  source: DailyPriceSource;
  created_at?: string;
  updated_at?: string;
}

export interface Goal {
  id: string;
  user_id: string;
  scope: GoalScope;
  asset_id: string | null;
  /** Basket goals only: its name and its assets (2 or more). */
  name?: string | null;
  asset_ids?: string[] | null;
  target_kind: GoalTargetKind;
  target_quantity: number | null;
  target_percent: number | null;
  created_at?: string;
  updated_at?: string;
}

export interface Transaction {
  id: string;
  user_id: string;
  type: TransactionType;
  date_string: string;
  note: string | null;
  created_at: string;

  // Polymorphic endpoints — exactly one side per type per CHECK constraint.
  source_wallet_id: string | null;
  source_asset_id: string | null;
  source_person_id: string | null;
  target_wallet_id: string | null;
  target_asset_id: string | null;
  target_person_id: string | null;
  source_amount: number | null;
  target_amount: number | null;
  category_id: string | null;

  // Legacy columns, still populated for BUY/SELL so asset PnL keeps working.
  // Retired in a later PR once calculate-asset-stats is rewritten.
  asset_id: string | null;
  amount: number | null;
  price_toman: number | null;
  usd_rate: number | null;

  /**
   * Cashflow snapshot captured AT THE MOMENT the tx was written. Populated
   * for BUY/SELL/INCOME/EXPENSE; always NULL for TRANSFER (neutral).
   *
   * Reports SUM these columns directly — never reconvert via today's rate.
   * This is the only way to survive IRT inflation without rewriting
   * history each time the toman/USD rate moves.
   *
   * NULL = legacy row not backfillable (no currency rate at migration
   * time). Reports must surface the unpriced count rather than silently
   * treating it as 0.
   */
  amount_toman_at_time: number | null;
  amount_usd_at_time: number | null;
  /** Links paired rows (e.g. convert SELL + BUY). */
  operation_id?: string | null;
  /** Free tags: for whom / which project (e.g. سپیده، عروسی). */
  tags?: string[] | null;
  /** Loan money received or paid back: not income, not spending. */
  is_loan_flow?: boolean | null;
}

export interface Loan {
  id: string;
  user_id: string;
  title: string;
  type: LoanType;
  category_id: string | null;
  /** Copied to the transaction when paid. */
  tags?: string[];
  currency: Currency;
  /**
   * When set, installment/total amounts are quantity in this asset's unit.
   * Settle debits the same asset 1:1 (no wallet FX). `currency` kept for
   * NOT NULL legacy rows; ignore it when `asset_id` is present.
   */
  asset_id: string | null;
  installment_amount: number;
  total_amount: number | null;
  loan_start_date_string: string;
  first_due_date_string: string;
  repeat_count: number;
  interval_number: number;
  interval_period: LoanIntervalPeriod;
  auto_income_on_create: boolean;
  auto_income_wallet_id: string | null;
  /** Account that normally pays this loan's installments (null = the installments account). */
  default_wallet_id?: string | null;
  description: string | null;
  /** Days before due date to send Telegram advance reminders (empty = due-day only). */
  reminder_days_before: number[];
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface TelegramConnection {
  user_id: string;
  telegram_chat_id: number;
  telegram_user_id: number | null;
  telegram_username: string | null;
  is_active: boolean;
  linked_at: string;
  bot_flow?: Record<string, unknown> | null;
}

export interface NotificationSettings {
  user_id: string;
  /** Per notification: { telegram, push } switches (see notification-prefs.ts). */
  channels: Record<string, { telegram?: boolean; push?: boolean }>;
  report_interval: NotificationReportInterval;
  report_day_of_week: number;
  show_portfolio_irt: boolean;
  show_portfolio_usd: boolean;
  show_cashflow_irt: boolean;
  show_cashflow_usd: boolean;
  updated_at: string;
}

export interface NotificationDelivery {
  id: string;
  user_id: string;
  kind: NotificationDeliveryKind;
  dedup_key: string;
  sent_at: string;
}

export type CheckStatus = 'pending' | 'cleared' | 'bounced' | 'cancelled';

export interface Check {
  id: string;
  user_id: string;
  title: string;
  bank_name: string | null;
  check_number: string | null;
  amount: number;
  currency: Currency;
  due_date_string: string;
  wallet_id: string | null;
  category_id: string | null;
  /** Copied to the transaction when paid. */
  tags?: string[];
  status: CheckStatus;
  /** Guarantee cheque (ضمانت): never a due payment. Missing = false. */
  is_guarantee?: boolean;
  cleared_at: string | null;
  paid_transaction_id: string | null;
  note: string | null;
  /** Days before the due date to remind (Telegram + push). */
  reminder_days_before?: number[];
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface LoanInstallment {
  id: string;
  user_id: string;
  loan_id: string;
  due_date_string: string;
  amount: number;
  paid_amount: number;
  sequence_no: number;
  is_paid: boolean;
  paid_at: string | null;
  paid_transaction_id: string | null;
  note: string | null;
  created_at: string;
  updated_at: string;
}

export interface AssetStats {
  totalAmount: number;
  totalCostToman: number;
  totalCostUsd: number;
  avgBuyPriceToman: number;
  avgBuyPriceUsd: number;
  currentValueToman: number;
  currentValueUsd: number;
  profitLossToman: number;
  profitLossUsd: number;
  profitLossPercent: number;
  realizedProfitToman: number;
  realizedProfitUsd: number;
  unrealizedProfitToman: number;
  unrealizedProfitUsd: number;
  /** Sum of all acquisitions ever (cost of every buy / income). */
  investedToman: number;
  investedUsd: number;
  /** Sum of all disposal proceeds ever (sells / asset expenses / transfers out). */
  proceedsToman: number;
  proceedsUsd: number;
  /** First acquisition date of the current open position (after the last zero). */
  activeSinceDate: string | null;
  /** Unit price used for the current value. */
  currentPriceToman: number;
  currentPriceUsd: number;
  /** live = cached asset price; trade = newest BUY/SELL price (no live price); none = no price. */
  currentPriceSource: 'live' | 'trade' | 'none';
  /** Date of the trade price when `currentPriceSource === 'trade'`. */
  currentPriceDate: string | null;
}

export type AuthUser = User;
