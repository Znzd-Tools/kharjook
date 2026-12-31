'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react';
import { supabase } from '@/shared/lib/supabase/client';
import { cacheClear, cacheGet, cacheSet } from '@/shared/lib/cache/idb-cache';
import { useToast } from '@/shared/components/Toast';
import {
  fetchProviderQuotesDetailed,
  mergeById,
  mergeCurrencyRates,
  mergeDailyPrices,
  mergeGlobalUsdDollarQuotes,
  persistCurrencyRate,
  persistProviderQuotes,
} from '@/features/prices/utils/provider-refresh';
import {
  applyConversionRatesToQuotes,
  buildConversionConfigMap,
} from '@/features/prices/utils/conversion-rate';
import {
  catalogToApiSources,
  ensureDefaultPriceSources,
  recordsToCatalog,
} from '@/features/prices/utils/price-source-catalog';
import type {
  Asset,
  AuthUser,
  Category,
  CategorySpendingCap,
  Check,
  CurrencyMode,
  CurrencyRate,
  DailyPrice,
  Goal,
  Loan,
  LoanInstallment,
  Person,
  PriceSourceRecord,
  PriceSourceSetting,
  Subscription,
  Transaction,
  Wallet,
} from '@/shared/types/domain';
import type { PriceSource } from '@/features/prices/constants/price-sources';

const USD_RATE_SOURCE_SLUG = 'abantether.usdt';
// A partial series can turn a missing trade into fictitious profit. Check the
// exact count and stable keys before publishing a new portfolio snapshot.
async function completeRows<T>(
  page: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: unknown; count: number | null }>,
  key: (row: T) => string,
) {
  const size = 200;
  const first = await page(0, size - 1);
  if (first.error) throw first.error;
  const rows = [...(first.data ?? [])] as T[];
  const count = first.count;
  if (count == null) throw new Error('Missing portfolio row count');
  // Limit simultaneous requests when a user has many years of daily prices.
  for (let start = size; start < count; start += 4 * size) {
    const pages = await Promise.all(Array.from({ length: Math.min(4, Math.ceil((count - start) / size)) }, (_, i) =>
      page(start + i * size, start + (i + 1) * size - 1)));
    for (const result of pages) {
      if (result.error) throw result.error;
      rows.push(...(result.data ?? []) as T[]);
    }
  }
  if (rows.length !== count || new Set(rows.map(key)).size !== count) throw new Error('Incomplete portfolio page');
  return rows;
}

interface AuthValue {
  user: AuthUser | null;
  isLoadingAuth: boolean;
  logout: () => Promise<void>;
}

interface DataValue {
  categories: Category[];
  assets: Asset[];
  transactions: Transaction[];
  wallets: Wallet[];
  currencyRates: CurrencyRate[];
  persons: Person[];
  /**
   * End-of-day snapshots used by the reports feature to compute unrealized
   * P/L at a past period's end. See `DailyPrice` for the write-priority rules.
   */
  dailyPrices: DailyPrice[];
  goals: Goal[];
  /**
   * Archived wallets and assets: not in `wallets` / `assets`, not in any
   * total. Used for names of old transactions and the archive screen.
   */
  archivedWallets: Wallet[];
  archivedAssets: Asset[];
  priceSourceSettings: PriceSourceSetting[];
  /** User's price source catalog — drives auto-fetch slugs/keys/labels. */
  priceSources: PriceSourceRecord[];
  priceSourceCatalog: PriceSource[];
  isLoadingData: boolean;
  /** True when the last data fetch failed. */
  dataFetchError: boolean;
  /** False while background pages of transactions are still loading. */
  transactionsFullyLoaded: boolean;
  /**
   * True when the numbers on screen are final: fresh server data (with every
   * transaction page and fresh prices) is in. Before that, amounts show a
   * shimmer: the device cache is old and would change under the user. Later
   * refreshes replace the data in one step, so they keep the old numbers
   * until the new ones are ready. A failed fetch (offline) also counts as
   * settled: the cached data shows.
   */
  isDataSettled: boolean;
  hasSnapshot: boolean;
  spendingCaps: CategorySpendingCap[];
  checks: Check[];
  activeSubscriptions: Subscription[];
  upcomingDeadlines: Array<
    LoanInstallment & { loanTitle?: string; loanCurrency?: Loan['currency']; loanAssetId?: string | null; loanWalletId?: string | null }
  >;
  setCategories: Dispatch<SetStateAction<Category[]>>;
  setAssets: Dispatch<SetStateAction<Asset[]>>;
  setTransactions: Dispatch<SetStateAction<Transaction[]>>;
  setWallets: Dispatch<SetStateAction<Wallet[]>>;
  setCurrencyRates: Dispatch<SetStateAction<CurrencyRate[]>>;
  setPersons: Dispatch<SetStateAction<Person[]>>;
  setDailyPrices: Dispatch<SetStateAction<DailyPrice[]>>;
  setGoals: Dispatch<SetStateAction<Goal[]>>;
  setPriceSourceSettings: Dispatch<SetStateAction<PriceSourceSetting[]>>;
  setPriceSources: Dispatch<SetStateAction<PriceSourceRecord[]>>;
  refresh: () => Promise<void>;
  refreshAll: () => Promise<boolean>;
}

interface UIValue {
  currencyMode: CurrencyMode;
  /** Zero means no USD quote. Never persist a made-up conversion. */
  usdRate: number;
  usdRateIsSet: boolean;
  setCurrencyMode: Dispatch<SetStateAction<CurrencyMode>>;
  toggleCurrency: () => void;
}

const AuthContext = createContext<AuthValue | null>(null);
const DataContext = createContext<DataValue | null>(null);
const UIContext = createContext<UIValue | null>(null);


const CURRENCY_MODE_KEY = 'kj_currency_mode';
/** Bump when the cached shape changes; old snapshots are then ignored. */
const PORTFOLIO_CACHE_VERSION = 'portfolio-v1';

interface PortfolioSnapshot {
  savedAt: number;
  categories: Category[];
  assets: Asset[];
  transactions: Transaction[];
  wallets: Wallet[];
  currencyRates: CurrencyRate[];
  persons: Person[];
  dailyPrices: DailyPrice[];
  goals: Goal[];
  priceSourceSettings: PriceSourceSetting[];
  priceSources: PriceSourceRecord[];
  spendingCaps: CategorySpendingCap[];
  checks: Check[];
  activeSubscriptions: Subscription[];
  upcomingDeadlines: Array<LoanInstallment & { loanTitle?: string; loanCurrency?: Loan['currency']; loanAssetId?: string | null; loanWalletId?: string | null }>;
}

export interface PortfolioProviderProps {
  initialUser: AuthUser | null;
  children: ReactNode;
}

export function PortfolioProvider({
  initialUser,
  children,
}: PortfolioProviderProps) {
  const [user, setUser] = useState<AuthUser | null>(initialUser);
  const [isLoadingAuth, setIsLoadingAuth] = useState(false);

  const [categories, setCategories] = useState<Category[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [currencyRates, setCurrencyRates] = useState<CurrencyRate[]>([]);
  const [persons, setPersons] = useState<Person[]>([]);
  const [dailyPrices, setDailyPrices] = useState<DailyPrice[]>([]);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [archivedWallets, setArchivedWallets] = useState<Wallet[]>([]);
  const [archivedAssets, setArchivedAssets] = useState<Asset[]>([]);
  const [priceSourceSettings, setPriceSourceSettings] = useState<PriceSourceSetting[]>([]);
  const [priceSources, setPriceSources] = useState<PriceSourceRecord[]>([]);
  const [isLoadingData, setIsLoadingData] = useState(false);
  const [dataFetchError, setDataFetchError] = useState(false);
  const [transactionsFullyLoaded, setTransactionsFullyLoaded] = useState(true);
  const [cachedFor, setCachedFor] = useState<string>();
  const [hasFreshData, setHasFreshData] = useState(false);
  const [spendingCaps, setSpendingCaps] = useState<CategorySpendingCap[]>([]);
  const [checks, setChecks] = useState<Check[]>([]);
  const [activeSubscriptions, setActiveSubscriptions] = useState<Subscription[]>([]);
  const [upcomingDeadlines, setUpcomingDeadlines] = useState<
    Array<LoanInstallment & { loanTitle?: string; loanCurrency?: Loan['currency']; loanAssetId?: string | null; loanWalletId?: string | null }>
  >([]);

  const [currencyMode, setCurrencyModeState] = useState<CurrencyMode>('TOMAN');

  // Remember the display currency on this device. Read after mount so the
  // first client render matches the server (TOMAN).
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(CURRENCY_MODE_KEY);
      if (saved === 'USD' || saved === 'TOMAN') setCurrencyModeState(saved);
    } catch {
      // storage blocked: keep default
    }
  }, []);

  const setCurrencyMode = useCallback<Dispatch<SetStateAction<CurrencyMode>>>((next) => {
    setCurrencyModeState((prev) => {
      const value = typeof next === 'function' ? next(prev) : next;
      try {
        window.localStorage.setItem(CURRENCY_MODE_KEY, value);
      } catch {
        // storage blocked: still works for this session
      }
      return value;
    });
  }, []);

  const toast = useToast();
  const fetchSeq = useRef(0);
  /** True once server data has been applied (cache must not overwrite it). */
  const freshLoaded = useRef(false);
  const cacheWrite = useRef<Promise<unknown>>(Promise.resolve());
  const signingOut = useRef(false);

  const refreshInternal = useCallback(async (includeExternal: boolean) => {
    if (!user || signingOut.current) return;
    const seq = ++fetchSeq.current;
    setIsLoadingData(true);
    setDataFetchError(false);
    try {
      const [
        catRes,
        astRes,
        txRes,
        walRes,
        rateRes,
        perRes,
        dpRes,
        goalRes,
        pssRes,
        psRes,
        capsRes,
        checksRes,
        subsRes,
        instRes,
        archWalRes,
        archAstRes,
      ] = await Promise.all([
        supabase
          .from('categories')
          .select('*')
          .order('order_index', { ascending: true, nullsFirst: false })
          .order('created_at', { ascending: true }),
        supabase
          .from('assets')
          .select('*')
          .is('archived_at', null)
          .order('order_index', { ascending: true, nullsFirst: false })
          .order('created_at', { ascending: true }),
        completeRows<Transaction>((from, to) =>
          supabase.from('transactions').select('*', { count: 'exact' })
            .order('created_at', { ascending: false }).order('id', { ascending: false }).range(from, to),
          tx => tx.id),
        supabase
          .from('wallets')
          .select('*')
          .is('archived_at', null)
          .order('order_index', { ascending: true, nullsFirst: false })
          .order('created_at', { ascending: true }),
        supabase.from('currency_rates').select('*'),
        supabase
          .from('persons')
          .select('*')
          .order('order_index', { ascending: true, nullsFirst: false })
          .order('created_at', { ascending: true }),
        completeRows<DailyPrice>((from, to) =>
          supabase.from('daily_prices').select('*', { count: 'exact' })
            .order('date_string', { ascending: false }).order('asset_id').range(from, to),
          p => p.asset_id + '/' + p.date_string),
        supabase
          .from('goals')
          .select('*')
          .order('created_at', { ascending: true }),
        supabase.from('price_source_settings').select('*'),
        supabase
          .from('price_sources')
          .select('*')
          .order('is_builtin', { ascending: false })
          .order('slug', { ascending: true }),
        supabase.from('category_spending_caps').select('*'),
        supabase
          .from('checks')
          .select('*')
          .is('deleted_at', null)
          .order('due_date_string', { ascending: true }),
        supabase
          .from('subscriptions')
          .select('*')
          .is('deleted_at', null)
          .eq('status', 'active')
          .order('next_due_date_string', { ascending: true }),
        completeRows<LoanInstallment>((from, to) =>
          supabase.from('loan_installments').select('*', { count: 'exact' }).eq('is_paid', false)
            .order('due_date_string').order('id').range(from, to),
          i => i.id),
        supabase.from('wallets').select('*').not('archived_at', 'is', null).order('archived_at', { ascending: false }),
        supabase.from('assets').select('*').not('archived_at', 'is', null).order('archived_at', { ascending: false }),
      ]);

      if (seq !== fetchSeq.current) return;

      if (catRes.error) throw catRes.error;
      if (astRes.error) throw astRes.error;
      if (walRes.error) throw walRes.error;
      if (rateRes.error) throw rateRes.error;
      if (perRes.error) throw perRes.error;
      if (goalRes.error) throw goalRes.error;
      if (pssRes.error) throw pssRes.error;
      if (psRes.error) throw psRes.error;
      if (capsRes.error) throw capsRes.error;
      if (checksRes.error) throw checksRes.error;
      if (subsRes.error) throw subsRes.error;
      if (archWalRes.error) throw archWalRes.error;
      if (archAstRes.error) throw archAstRes.error;

      const nextCategories = (catRes.data as Category[]) || [];
      let nextAssets = (astRes.data as Asset[]) || [];
      const nextTransactions = txRes;
      const nextWallets = (walRes.data as Wallet[]) || [];
      let nextCurrencyRates = (rateRes.data as CurrencyRate[]) || [];
      const nextPersons = (perRes.data as Person[]) || [];
      let nextDailyPrices = dpRes;
      const nextGoals = (goalRes.data as Goal[]) || [];
      let nextPriceSourceSettings = (pssRes.data as PriceSourceSetting[]) || [];
      let nextPriceSources = (psRes.data as PriceSourceRecord[]) || [];
      const nextSpendingCaps = (capsRes.data as CategorySpendingCap[]) || [];
      const nextChecks = (checksRes.data as Check[]) || [];
      const nextActiveSubscriptions = (subsRes.data as Subscription[]) || [];
      const installments = instRes;

      let nextUpcomingDeadlines: Array<
        LoanInstallment & { loanTitle?: string; loanCurrency?: Loan['currency']; loanAssetId?: string | null; loanWalletId?: string | null }
      > = [];
      if (installments.length > 0) {
        const loanIds = Array.from(new Set(installments.map((item) => item.loan_id)));
        const { data: loansData, error: loanError } = await supabase
          .from('loans')
          .select('id,title,currency,asset_id,default_wallet_id,auto_income_wallet_id')
          .in('id', loanIds)
          .is('deleted_at', null);
        if (seq !== fetchSeq.current) return;
        if (loanError) throw loanError;
        const loanMap = new Map(
          ((loansData ?? []) as Pick<Loan, 'id' | 'title' | 'currency' | 'asset_id' | 'default_wallet_id' | 'auto_income_wallet_id'>[]).map((loan) => [
            loan.id,
            loan,
          ])
        );
        // Installments of a deleted loan stay in the table; never show them.
        nextUpcomingDeadlines = installments.filter((item) => loanMap.has(item.loan_id)).map((item) => ({
          ...item,
          loanTitle: loanMap.get(item.loan_id)?.title,
          loanAssetId: loanMap.get(item.loan_id)?.asset_id,
          loanWalletId: loanMap.get(item.loan_id)?.default_wallet_id ?? loanMap.get(item.loan_id)?.auto_income_wallet_id,
          loanCurrency: loanMap.get(item.loan_id)?.currency,
        }));
      }

      if (nextPriceSources.length === 0) {
        const seeded = await ensureDefaultPriceSources(user.id);
        if (seeded.length > 0) {
          nextPriceSources = seeded;
          const { data: freshSettings } = await supabase
            .from('price_source_settings')
            .select('*');
          if (freshSettings) {
            nextPriceSourceSettings = freshSettings as PriceSourceSetting[];
          }
        }
      }

      const priceSourceCatalog = recordsToCatalog(nextPriceSources);
      const conversionConfigs = buildConversionConfigMap(nextPriceSourceSettings);

      let quotesComplete = false;
      if (includeExternal) {
        try {
          const providerSlugs = Array.from(
            new Set(
              [USD_RATE_SOURCE_SLUG, ...nextAssets.map((asset) => asset.price_source_id)].filter(
                (slug): slug is string => !!slug
              )
            )
          );

          if (providerSlugs.length > 0) {
            const result = await fetchProviderQuotesDetailed(
              providerSlugs,
              catalogToApiSources(priceSourceCatalog)
            );
            const quotesRaw = result.quotes;
            quotesComplete = !result.failedProviders.length && !result.unresolvedSlugs.length && !result.unknownRequestedSlugs.length;
            const usdQuote = quotesRaw.find((quote) => quote.slug === USD_RATE_SOURCE_SLUG);
            const effectiveUsdRate =
              usdQuote?.priceToman && usdQuote.priceToman > 0
                ? usdQuote.priceToman
                : Number(
                    nextCurrencyRates.find((rate) => rate.currency === 'USD')
                      ?.toman_per_unit ?? 0
                  );

            if (!usdQuote || !(usdQuote.priceToman > 0)) quotesComplete = false;
            if (usdQuote && usdQuote.priceToman > 0) {
              const freshRates = await persistCurrencyRate(
                user.id,
                'USD',
                usdQuote.priceToman
              );
              nextCurrencyRates = mergeCurrencyRates(nextCurrencyRates, freshRates);
            }

            if (effectiveUsdRate > 0) {
              const quotes = applyConversionRatesToQuotes(
                mergeGlobalUsdDollarQuotes(quotesRaw, nextAssets, effectiveUsdRate),
                conversionConfigs,
                effectiveUsdRate
              );
              const persisted = await persistProviderQuotes({
                userId: user.id,
                assets: nextAssets,
                dailyPrices: nextDailyPrices,
                usdRate: effectiveUsdRate,
                quotes,
              });
              nextAssets = mergeById(nextAssets, persisted.assets);
              nextDailyPrices = mergeDailyPrices(
                nextDailyPrices,
                persisted.dailyPrices
              );
            }
          }
        } catch (error) {
          quotesComplete = false;
          console.error('external price sync failed', error);
        }
      }

      if (seq !== fetchSeq.current) return;
      setCategories(nextCategories);
      setAssets(nextAssets);
      setTransactions(nextTransactions);
      setWallets(nextWallets);
      setCurrencyRates(nextCurrencyRates);
      setPersons(nextPersons);
      setDailyPrices(nextDailyPrices);
      setGoals(nextGoals);
      setArchivedWallets((archWalRes.data as Wallet[]) ?? []);
      setArchivedAssets((archAstRes.data as Asset[]) ?? []);
      setPriceSourceSettings(nextPriceSourceSettings);
      setPriceSources(nextPriceSources);
      setSpendingCaps(nextSpendingCaps);
      setChecks(nextChecks);
      setActiveSubscriptions(nextActiveSubscriptions);
      setUpcomingDeadlines(nextUpcomingDeadlines);
      freshLoaded.current = true;
      setHasFreshData(true);

      setTransactionsFullyLoaded(true);
      return quotesComplete;
    } catch (error) {
      if (seq !== fetchSeq.current) return;
      console.error('Error fetching data:', error);
      setDataFetchError(true);
      toast.error('خطا در دریافت اطلاعات از سرور.');
    } finally {
      if (seq === fetchSeq.current) {
        setIsLoadingData(false);
      }
    }
  }, [user, toast]);

  // ── Device cache (S28): open instantly with the last data, then refresh.
  const cacheKey = user ? `${PORTFOLIO_CACHE_VERSION}:${user.id}` : null;

  useEffect(() => {
    if (!cacheKey) return;
    freshLoaded.current = false;
    let cancelled = false;
    void cacheGet<PortfolioSnapshot>(cacheKey).then((snap) => {
      // Never overwrite data that already came from the server.
      if (cancelled || !snap || freshLoaded.current) return;
      setCachedFor(cacheKey);
      setCategories(snap.categories);
      setAssets(snap.assets);
      setTransactions(snap.transactions);
      setWallets(snap.wallets);
      setCurrencyRates(snap.currencyRates);
      setPersons(snap.persons);
      setDailyPrices(snap.dailyPrices);
      setGoals(snap.goals);
      setPriceSourceSettings(snap.priceSourceSettings);
      setPriceSources(snap.priceSources);
      setSpendingCaps(snap.spendingCaps);
      setChecks(snap.checks);
      setActiveSubscriptions(snap.activeSubscriptions);
      setUpcomingDeadlines(snap.upcomingDeadlines);
    });
    return () => {
      cancelled = true;
    };
  }, [cacheKey]);

  // Save a snapshot after a full fresh load and after later changes.
  useEffect(() => {
    if (!cacheKey || !freshLoaded.current || !transactionsFullyLoaded || isLoadingData) return;
    const id = window.setTimeout(() => {
      if (!freshLoaded.current || signingOut.current) return;
      const snap: PortfolioSnapshot = {
        savedAt: Date.now(),
        categories, assets, transactions, wallets, currencyRates, persons, dailyPrices, goals,
        priceSourceSettings, priceSources, spendingCaps, checks, activeSubscriptions, upcomingDeadlines,
      };
      cacheWrite.current = cacheWrite.current.then(() => cacheSet(cacheKey, snap));
    }, 800);
    return () => window.clearTimeout(id);
  }, [
    cacheKey, transactionsFullyLoaded, isLoadingData, categories, assets, transactions, wallets, currencyRates, persons,
    dailyPrices, goals, priceSourceSettings, priceSources, spendingCaps, checks, activeSubscriptions, upcomingDeadlines,
  ]);

  const refresh = useCallback(async () => {
    await refreshInternal(false);
  }, [refreshInternal]);

  const refreshAll = useCallback(async () => {
    return (await refreshInternal(true)) === true;
  }, [refreshInternal]);

  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (event === 'SIGNED_OUT') {
        setUser(null);
        return;
      }

      const nextUser = session?.user ?? null;
      if (nextUser) {
        setUser((prev) => (prev?.id === nextUser.id ? prev : nextUser));
        return;
      }

      // Refresh races can emit a null session while cookies still hold a valid user.
      if (
        event === 'TOKEN_REFRESHED' ||
        event === 'INITIAL_SESSION' ||
        event === 'SIGNED_IN'
      ) {
        const {
          data: { user: recovered },
        } = await supabase.auth.getUser();
        if (recovered) {
          setUser((prev) => (prev?.id === recovered.id ? prev : recovered));
        }
      }
    });
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!user) return;

    const recoverSession = async () => {
      const {
        data: { user: freshUser },
        error,
      } = await supabase.auth.getUser();
      if (freshUser) {
        setUser((prev) => (prev?.id === freshUser.id ? prev : freshUser));
        return;
      }
      if (!error) return;

      try {
        await fetch(window.location.origin, {
          method: 'HEAD',
          credentials: 'include',
          cache: 'no-store',
        });
        const retry = await supabase.auth.getUser();
        if (retry.data.user) {
          setUser((prev) =>
            prev?.id === retry.data.user!.id ? prev : retry.data.user
          );
        }
      } catch {
        // Ignore transient network failures during background recovery.
      }
    };

    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void recoverSession();
      }
    };

    document.addEventListener('visibilitychange', onVisible);
    const intervalId = window.setInterval(() => {
      void recoverSession();
    }, 5 * 60 * 1000);

    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.clearInterval(intervalId);
    };
  }, [user]);

  useEffect(() => {
    if (user) {
      void refresh();
    } else {
      ++fetchSeq.current;
      setHasFreshData(false);
      setCachedFor(undefined);
      setCategories([]);
      setAssets([]);
      setTransactions([]);
      setWallets([]);
      setCurrencyRates([]);
      setPersons([]);
      setDailyPrices([]);
      setGoals([]);
      setArchivedWallets([]);
      setArchivedAssets([]);
      setPriceSourceSettings([]);
      setPriceSources([]);
      setSpendingCaps([]);
      setChecks([]);
      setActiveSubscriptions([]);
      setUpcomingDeadlines([]);
      setDataFetchError(false);
      setTransactionsFullyLoaded(true);
    }
  }, [user, refresh]);

  const logout = useCallback(async () => {
    setIsLoadingAuth(true);
    // Invalidate outstanding reads and drain any IndexedDB put before clearing.
    // Otherwise the delayed snapshot can recreate local data after logout.
    signingOut.current = true;
    freshLoaded.current = false;
    ++fetchSeq.current;
    try {
      await cacheWrite.current;
      await cacheClear();
      await supabase.auth.signOut();
    } finally {
      signingOut.current = false;
      setIsLoadingAuth(false);
    }
  }, []);

  const toggleCurrency = useCallback(() => {
    setCurrencyMode((prev) => (prev === 'USD' ? 'TOMAN' : 'USD'));
  }, [setCurrencyMode]);

  const authValue = useMemo<AuthValue>(
    () => ({ user, isLoadingAuth, logout }),
    [user, isLoadingAuth, logout]
  );

  const priceSourceCatalog = useMemo(
    () => recordsToCatalog(priceSources),
    [priceSources]
  );

  const dataValue = useMemo<DataValue>(
    () => ({
      categories,
      assets,
      transactions,
      wallets,
      currencyRates,
      persons,
      dailyPrices,
      goals,
      archivedWallets,
      archivedAssets,
      priceSourceSettings,
      priceSources,
      priceSourceCatalog,
      isLoadingData,
      dataFetchError,
      transactionsFullyLoaded,
      hasSnapshot: hasFreshData || cachedFor === cacheKey,
      isDataSettled: dataFetchError || (hasFreshData && transactionsFullyLoaded),
      spendingCaps,
      checks,
      activeSubscriptions,
      upcomingDeadlines,
      setCategories,
      setAssets,
      setTransactions,
      setWallets,
      setCurrencyRates,
      setPersons,
      setDailyPrices,
      setGoals,
      setPriceSourceSettings,
      setPriceSources,
      refresh,
      refreshAll,
    }),
    [
      hasFreshData,
      cachedFor,
      cacheKey,
      categories,
      assets,
      transactions,
      wallets,
      currencyRates,
      persons,
      dailyPrices,
      goals,
      archivedWallets,
      archivedAssets,
      priceSourceSettings,
      priceSources,
      priceSourceCatalog,
      isLoadingData,
      dataFetchError,
      transactionsFullyLoaded,
      spendingCaps,
      checks,
      activeSubscriptions,
      upcomingDeadlines,
      refresh,
      refreshAll,
    ]
  );

  const uiValue = useMemo<UIValue>(() => {
    const stored = currencyRates.find((r) => r.currency === 'USD');
    const storedNum = stored ? Number(stored.toman_per_unit) : 0;
    const isSet = Number.isFinite(storedNum) && storedNum > 0;
    return {
      currencyMode: isSet ? currencyMode : 'TOMAN',
      usdRate: isSet ? storedNum : 0,
      usdRateIsSet: isSet,
      setCurrencyMode,
      toggleCurrency,
    };
  }, [currencyMode, currencyRates, toggleCurrency, setCurrencyMode]);

  return (
    <AuthContext.Provider value={authValue}>
      <UIContext.Provider value={uiValue}>
        <DataContext.Provider value={dataValue}>{children}</DataContext.Provider>
      </UIContext.Provider>
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside PortfolioProvider');
  return ctx;
}

export function useData(): DataValue {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData must be used inside PortfolioProvider');
  return ctx;
}

export function useUI(): UIValue {
  const ctx = useContext(UIContext);
  if (!ctx) throw new Error('useUI must be used inside PortfolioProvider');
  return ctx;
}
