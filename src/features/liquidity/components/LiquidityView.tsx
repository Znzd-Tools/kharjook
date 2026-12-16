'use client';

import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/shared/lib/supabase/client';
import {
  Amount,
  AmountField,
  AreaChart,
  Banner,
  Button,
  DateField,
  Disclosure,
  EmptyState,
  Field,
  IconButton,
  Input,
  List,
  ListRow,
  PickerField,
  Section,
  SegmentedControl,
  Skeleton,
  Text,
  toPersianDigits,
} from '@/design-system';
import { Coins, Plus, RefreshCw, Trash2 } from '@/design-system/icons';
import { useData, useUI } from '@/features/portfolio/PortfolioProvider';
import { calculateAssetStats } from '@/shared/utils/calculate-asset-stats';
import { useMoneyPlanData } from '@/features/money-plan/hooks/use-money-plan-data';
import { JALALI_MONTHS, formatJalaali, formatJalaaliHuman, parseJalaali, todayJalaali } from '@/shared/utils/jalali';
import { Spendable } from './Spendable';
import { useLiquiditySettings } from '../hooks/use-liquidity-settings';
import {
  computeLiquidity,
  defaultIncomes,
  nextSalaryDate,
  budgetCategoryIds,
  suggestDailyBudget,
  type ExpectedIncome,
  type IncomeDestination,
  type LiquidityWarning,
} from '../utils/liquidity-check';

const USDT_SOURCE_SLUG = 'abantether.usdt';

const human = (d: string) => {
  const p = parseJalaali(d);
  return p ? formatJalaaliHuman(p) : d;
};
/** «۱۵ آذر» */
const short = (d: string) => {
  const p = parseJalaali(d);
  return p ? `${toPersianDigits(String(p.jd))} ${JALALI_MONTHS[p.jm - 1]}` : d;
};
const n = (v: number) => toPersianDigits(Math.round(v).toLocaleString('en-US'));
const tether = (v: number) => `${n(v)} تتر`;
/** Toman in millions with one decimal. */
const Toman = ({ value }: { value: number }) => <Amount value={value} size="xs" compact fractionDigits={1} />;


const DEST_OPTIONS: { value: IncomeDestination; label: string }[] = [
  { value: 'usdt', label: 'تتر' },
  { value: 'installments', label: 'اقساط' },
  { value: 'daily', label: 'روزمره' },
];

function warningText(w: LiquidityWarning): string {
  switch (w.kind) {
    case 'foreign-short':
      return `«${w.title}» به ${w.currency} است و موجودی حسابش ${n(w.short)} ${w.currency} کم دارد. تبدیل نمی‌کنم.`;
    case 'foreign-no-wallet':
      return `«${w.title}» به ${w.currency} است ولی حساب ${w.currency} برایش مشخص نیست.`;
    case 'wallet-currency':
      return `«${w.title}» به تومان است ولی حساب پرداختش ارز دیگری دارد. حساب نشد.`;
    case 'other-asset':
      return `«${w.title}» به ${w.assetName} است. در این چک حساب نشد.`;
    case 'no-default-wallet':
      return `قسط «${w.title}» حساب پرداخت ندارد. فرض شد از حساب اقساط می‌رود.`;
    case 'usdt-negative':
      return `تتر آزاد منفی است: ${tether(w.amount)}. تا حقوق بعدی تتر کم می‌آوری.`;
    case 'no-usdt-price':
      return 'قیمت تتر نامعلوم است. تبدیل به تتر انجام نشد.';
  }
}

/** Liquidity check: how much USDT to sell today, split between the installments and the daily accounts. Read-only. */
export function LiquidityView() {
  const { wallets, transactions, checks, activeSubscriptions, assets, categories, isDataSettled } = useData();
  const { usdRate } = useUI();
  const { loans, installments, isLoading } = useMoneyPlanData();
  const [budgetDraft, setBudgetDraft] = useState('');
  // Transactions that paid a subscription: deadlines, so not day-to-day spending.
  const [subPayTxIds, setSubPayTxIds] = useState<string[] | null>(null);
  useEffect(() => {
    let live = true;
    void supabase
      .from('subscription_payments')
      .select('transaction_id')
      .then(({ data }) => {
        if (live) setSubPayTxIds((data ?? []).map((r) => r.transaction_id as string));
      });
    return () => {
      live = false;
    };
  }, []);
  const { stored, settings, update, ready } = useLiquiditySettings();
  const today = useMemo(() => formatJalaali(todayJalaali()), []);
  const [override, setOverride] = useState<ExpectedIncome[] | null>(null);

  const usdt = useMemo(
    () => assets.find((a) => a.price_source_id === USDT_SOURCE_SLUG) ?? assets.find((a) => a.unit.toUpperCase() === 'USDT') ?? null,
    [assets]
  );
  const irtWallets = useMemo(() => wallets.filter((w) => !w.archived_at && w.currency === 'IRT'), [wallets]);
  const walletOptions = useMemo(() => irtWallets.map((w) => ({ value: w.id, label: w.name })), [irtWallets]);
  const walletOk = (id: string | undefined) => !!id && irtWallets.some((w) => w.id === id);
  const walletsReady = walletOk(stored.installmentsWalletId) && walletOk(stored.dailyWalletId) && stored.installmentsWalletId !== stored.dailyWalletId;

  // Paid installments, cheques and subscriptions are counted as deadlines, never as day-to-day spending.
  const deadlineTxIds = useMemo(() => {
    const ids = new Set<string>();
    for (const i of installments) if (i.paid_transaction_id) ids.add(i.paid_transaction_id);
    for (const c of checks) if (c.paid_transaction_id) ids.add(c.paid_transaction_id);
    for (const id of subPayTxIds ?? []) ids.add(id);
    return ids;
  }, [installments, checks, subPayTxIds]);

  const categoryIds = useMemo(() => budgetCategoryIds(categories), [categories]);

  const suggestion = useMemo(
    () =>
      walletOk(stored.dailyWalletId) && subPayTxIds
        ? suggestDailyBudget({ today, dailyWalletId: stored.dailyWalletId!, transactions, deadlineTxIds, categoryIds })
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [today, stored.dailyWalletId, transactions, irtWallets, deadlineTxIds, categoryIds, subPayTxIds]
  );
  // The user confirms the budget: a suggestion is never used on its own.
  const budget = stored.dailyBudget14d ?? null;

  const defaults = useMemo(
    () =>
      defaultIncomes({
        today,
        nextSalary: nextSalaryDate(today, settings.salaryLagDays),
        transactions,
        categories,
        usdtAssetId: usdt?.id ?? null,
      }),
    [today, settings.salaryLagDays, transactions, categories, usdt]
  );
  const incomes = override ?? defaults;

  const result = useMemo(() => {
    if (!walletsReady || budget == null) return null;
    return computeLiquidity({
      today,
      settings: { ...settings, installmentsWalletId: stored.installmentsWalletId!, dailyWalletId: stored.dailyWalletId!, dailyBudget14d: budget },
      usdtPrice: Number(usdt?.price_toman) || 0,
      usdtAssetId: usdt?.id ?? null,
      usdtHoldings: usdt ? calculateAssetStats(usdt, transactions, 'TOMAN', usdRate).totalAmount : 0,
      wallets,
      transactions,
      checks,
      loans,
      installments,
      subscriptions: activeSubscriptions,
      incomes,
      assets,
    });
  }, [walletsReady, budget, today, settings, stored.installmentsWalletId, stored.dailyWalletId, usdt, usdRate, wallets, transactions, checks, loans, installments, activeSubscriptions, incomes, assets]);

  if (!ready || isLoading || !isDataSettled || subPayTxIds === null) {
    return (
      <div className="space-y-3 px-(--ds-gutter) pt-1">
        <Skeleton className="h-56 rounded-card" />
        <Skeleton className="h-32 rounded-card" />
      </div>
    );
  }

  const walletName = (id: string) => wallets.find((w) => w.id === id)?.name ?? '—';
  const patchIncome = (id: string, patch: Partial<ExpectedIncome>) =>
    setOverride(incomes.map((i) => (i.id === id ? { ...i, ...patch } : i)));

  const walletPickers = (
    <div className="space-y-3">
      <Field label="حساب اقساط">
        <PickerField title="حساب اقساط" options={walletOptions} value={stored.installmentsWalletId ?? null} onValueChange={(v) => update({ installmentsWalletId: v })} />
      </Field>
      <Field label="حساب روزمره">
        <PickerField title="حساب روزمره" options={walletOptions} value={stored.dailyWalletId ?? null} onValueChange={(v) => update({ dailyWalletId: v })} />
      </Field>
    </div>
  );

  const spendable = (
    <Spendable settings={settings} incomes={incomes}>
      <div className="mt-3">
        <NumberSetting label="تأخیر حقوق از اول ماه میلادی (روز)" value={settings.salaryLagDays} min={0} max={30} onChange={(v) => update({ salaryLagDays: v })} />
      </div>
    </Spendable>
  );
  if (!walletsReady) {
    return (
      <div className="space-y-3 px-(--ds-gutter) pt-1">
        {spendable}
        <div className="space-y-3 rounded-card bg-panel p-4">
          <Text variant="title">چک نقدینگی</Text>
          <Text variant="callout" tone="muted">
            دو حساب تومانی را مشخص کن تا بدانم تتر را به کدام حساب بفرستی.
          </Text>
          {walletPickers}
          {stored.installmentsWalletId && stored.installmentsWalletId === stored.dailyWalletId && (
            <Banner tone="warning">حساب اقساط و حساب روزمره باید دو حساب جدا باشند.</Banner>
          )}
        </div>
      </div>
    );
  }

  if (budget == null) {
    return (
      <div className="space-y-3 px-(--ds-gutter) pt-1">
        {spendable}
        <div className="space-y-3 rounded-card bg-panel p-4">
          <Text variant="title">بودجه‌ی روزمره</Text>
          <Text variant="callout" tone="muted">
            خرج روزمره‌ات برای هر ۱۴ روز چقدر است؟ فقط خوراک، خانه، ماشین، رفت‌وآمد، سلامت و زیبایی، خرید شخصی، تفریح و مالی. هرچه با قسط پرداخت شده جدا حساب می‌شود.
          </Text>
          {suggestion != null ? (
            <div className="space-y-2 rounded-card bg-sunken p-3">
              <Text variant="caption" tone="muted">
                پیشنهاد: میانگین ۳ ماه اخیر در همین دسته‌ها، بدون پرداخت‌های قسطی
              </Text>
              <Toman value={suggestion} />
              <Button size="sm" onClick={() => update({ dailyBudget14d: suggestion })}>
                بگذار همین
              </Button>
            </div>
          ) : (
            <Text variant="caption" tone="subtle">
              برای پیشنهاد، داده‌ی ۳ ماه اخیر کافی نیست.
            </Text>
          )}
          <Field label="یا خودت وارد کن">
            <AmountField aria-label="بودجه‌ی ۱۴ روزه" value={budgetDraft} onValueChange={setBudgetDraft} />
          </Field>
          <Button disabled={!(Number(budgetDraft) > 0)} onClick={() => update({ dailyBudget14d: Number(budgetDraft) })}>
            ثبت بودجه
          </Button>
        </div>
      </div>
    );
  }

  if (!result) return null;
  const r = result;
  const price = Number(usdt?.price_toman) || 0;
  const days = n(r.daysToSalary);
  const lowest = r.installmentsLowest;
  // A due period with nothing to do needs no "done" button.
  const cashOutNow = r.cashOutDue && (r.usdtToSell > 0 || r.transferToDaily > 0);
  const urgentInstallments = !r.cashOutDue && r.usdtToSell > 0;
  const chart = r.installmentsPath.map((p) => ({
    key: p.date,
    label: `${short(p.date)}${p.events[0] ? ` · ${p.events[0].title}` : ''}`,
    value: p.balance,
  }));

  return (
    <div className="space-y-5 px-(--ds-gutter) pt-1 pb-8">
      {spendable}
      {/* 1. The answer */}
      <section className="space-y-4 rounded-card bg-panel p-4" aria-label="چک نقدینگی">
        <div className="flex items-center justify-between gap-2">
          <Text variant="callout" weight="semibold" tone="muted">
            چک نقدینگی · {short(r.today)}
          </Text>
          <span className="rounded-full bg-sunken px-2.5 py-1 text-caption text-fg-muted">
            {days} روز تا حقوق · {short(r.nextSalaryDate)}
          </span>
        </div>

        {cashOutNow ? (
          <div className="space-y-1">
            <Text variant="callout" tone="muted">
              {r.today === r.period.start
                ? 'امروز روز نقد کردن است'
                : `روز نقد این دوره ${short(r.period.start)} بود و هنوز انجامش ندادی`}
            </Text>
            {r.usdtToSell > 0 ? (
              <>
                <Text variant="display">{tether(r.usdtToSell)}</Text>
                <Text variant="callout" tone="muted">
                  نقد کن. این پول خرج روزمره را تا {short(r.period.end)} و اقساط را تا {short(r.horizonEnd)} پوشش می‌دهد.
                </Text>
              </>
            ) : (
              <Text variant="display">تتر نقد نکن، فقط انتقال بده</Text>
            )}
          </div>
        ) : urgentInstallments ? (
          <div className="space-y-1">
            <Text variant="callout" tone="muted">
              حساب اقساط برای پرداخت‌های تا حقوق کم دارد. همین الان نقد کن
            </Text>
            <Text variant="display">{tether(r.usdtToSell)}</Text>
            <Text variant="callout" tone="muted">
              فقط برای حساب اقساط. خرج روزمره تا {short(r.nextCashOutDate)} صبر می‌کند.
            </Text>
          </div>
        ) : (
          <div className="space-y-1">
            <Text variant="display">تا {short(r.nextCashOutDate)} لازم نیست تتر نقد کنی</Text>
            <Text variant="callout" tone="muted">
              {r.nextCashOutDate === r.nextSalaryDate
                ? `روز نقد بعدی روز حقوق است. همان روز دوباره حساب می‌شود.`
                : `روز نقد بعدی ${short(r.nextCashOutDate)} است: حدود ${tether(r.dailyPeriods[1]?.usdt ?? 0)} برای حساب روزمره (تخمین).`}
            </Text>
          </div>
        )}

        {cashOutNow && r.transferToDaily > 0 && (
          <div className="space-y-1 rounded-card bg-sunken p-3">
            <Text variant="caption" tone="muted">
              {r.usdtToSell > 0 ? 'قبل از نقد کردن، ' : ''}از حساب اقساط به حساب روزمره منتقل کن
            </Text>
            <Toman value={r.transferToDaily} />
            <Text variant="micro" tone="subtle">
              از {walletName(stored.installmentsWalletId!)} به {walletName(stored.dailyWalletId!)}. این پول اضافه‌ی حساب اقساط است و تا حقوق لازمش ندارد.
            </Text>
          </div>
        )}

        {r.usdtToSell > 0 && (
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1 rounded-card bg-sunken p-3">
              <Text variant="caption" tone="muted">
                بفرست به حساب اقساط
              </Text>
              <Text variant="title">{tether(r.usdtForInstallments)}</Text>
              <Toman value={r.installmentsTopUp} />
              <Text variant="micro" tone="subtle">
                {r.timeline.length > 0 ? `برای ${n(r.timeline.length)} پرداخت تا ${short(r.timeline[r.timeline.length - 1]!.date)}` : ''}
              </Text>
            </div>
            <div className="space-y-1 rounded-card bg-sunken p-3">
              <Text variant="caption" tone="muted">
                بفرست به حساب روزمره
              </Text>
              <Text variant="title">{tether(r.usdtForDaily)}</Text>
              <Toman value={r.dailyTopUp} />
              <Text variant="micro" tone="subtle">
                {cashOutNow
                  ? `بودجه‌ی دوره‌ی ${short(r.period.start)} تا ${short(r.period.end)}${r.transferToDaily > 0 ? '. بقیه با انتقال از حساب اقساط' : ''}`
                  : `تا ${short(r.nextCashOutDate)} چیزی لازم نیست`}
              </Text>
            </div>
          </div>
        )}
        {price > 0 && r.usdtToSell > 0 && (
          <Text variant="caption" tone="subtle">
            با قیمت تتر {n(price)} تومان و {toPersianDigits(String(settings.bufferPercent))}٪ حاشیه.
          </Text>
        )}

        {cashOutNow && (
          <Button fullWidth onClick={() => update({ cashedOutPeriodStart: r.period.start })}>
            انجام دادم
          </Button>
        )}
        {!r.cashOutDue && (
          <div className="space-y-2 border-t border-divider pt-3">
            <div className="flex items-baseline justify-between gap-3">
              <Text variant="callout" tone="muted">
                خرج روزمره تا {short(r.period.end)}
              </Text>
              <Text variant="callout" weight="semibold">
                روزی <Toman value={r.dailyPace.perDay} />
              </Text>
            </div>
            <Text variant="caption" tone="subtle">
              <Toman value={Math.max(0, r.dailyPace.left)} /> مانده برای {n(r.dailyPace.daysLeft)} روز. طبق برنامه باید <Toman value={r.dailyPace.expectedLeft} /> می‌ماند.
            </Text>
            {r.dailyPace.over > 0 && (
              <Banner tone="warning">
                از برنامه جلوتری. تتر بیشتری نقد نمی‌شود: تا {short(r.period.end)} با همین پول بگذران.
              </Banner>
            )}
            <Button variant="ghost" size="sm" onClick={() => update({ cashedOutPeriodStart: null })}>
              هنوز نقد نکرده‌ام
            </Button>
          </div>
        )}
      </section>

      {/* 2. Accounts: now vs should be */}
      <Section title="حساب‌ها: الان و باید" description="موجودی لازم برای گذشتن از دوره‌ی خودش">
        <div className="space-y-2">
          <AccountGauge
            title="حساب اقساط"
            period={`تا ${short(r.horizonEnd)} (کل دوره)`}
            now={r.installmentsBalance}
            needed={r.installmentsNeeded}
            spareLabel={r.transferToDaily > 0 ? 'اضافه دارد، برو به روزمره' : 'اضافه دارد'}
          />
          <AccountGauge
            title="حساب روزمره"
            period={`دوره‌ی ${short(r.period.start)} تا ${short(r.period.end)}`}
            now={r.dailyBalance}
            needed={r.cashOutDue ? r.dailyNeeded : r.dailyBalance - r.dailyPace.left + r.dailyPace.expectedLeft}
            gapLabel={r.cashOutDue ? 'کم‌داری' : 'جلوتر از برنامه'}
            neededLabel={r.cashOutDue ? 'باید' : 'طبق برنامه'}
          />
          <div className="flex items-baseline justify-between gap-3 rounded-card bg-panel p-4">
            <Text variant="callout" tone="muted">
              تتر داری
            </Text>
            <span className="flex items-baseline gap-2">
              <Text variant="callout" weight="semibold">
                {tether(r.usdtBalanceToday)}
              </Text>
              {price > 0 && <Toman value={r.usdtBalanceToday * price} />}
            </span>
          </div>
        </div>
      </Section>

      {/* 2b. Cash-out schedule */}
      <Section title="برنامه‌ی نقد کردن" description="روز حقوق و هر ۱۴ روز بعد از آن. بین این روزها لازم نیست تتر نقد کنی.">
        <List>
          {r.dailyPeriods.map((p, i) => {
            const inst = i === 0 ? r.usdtForInstallments : 0;
            const total = inst + p.usdt;
            if (i === 0 && !r.cashOutDue) {
              return (
                <ListRow
                  key={p.start}
                  title={short(p.start)}
                  subtitle={`دوره‌ی ${short(p.start)} تا ${short(p.end)}`}
                  trailing={
                    <Text variant="callout" tone="muted">
                      انجام شد
                    </Text>
                  }
                />
              );
            }
            return (
              <ListRow
                key={p.start}
                title={i === 0 ? (p.start === r.today ? `امروز، ${short(p.start)}` : `${short(p.start)} (انجام نشده)`) : short(p.start)}
                subtitle={
                  i === 0
                    ? `${tether(inst)} حساب اقساط (کل دوره) + ${tether(p.usdt)} روزمره (${short(p.start)} تا ${short(p.end)})${
                        r.transferToDaily > 0 ? ` + انتقال ${n(r.transferToDaily / 1_000_000)} میلیون تومان از حساب اقساط به روزمره` : ''
                      }`
                    : `${tether(p.usdt)} فقط حساب روزمره، برای ${p.start === p.end ? short(p.start) : `${short(p.start)} تا ${short(p.end)}`}`
                }
                trailing={
                  <Text variant="callout" weight="semibold">
                    {total > 0 ? tether(total) : 'لازم نیست'}
                  </Text>
                }
              />
            );
          })}
          <ListRow
            title={`${short(r.nextSalaryDate)}، حقوق`}
            subtitle="از اینجا دوره‌ی بعدی شروع می‌شود و چک نقدینگی دوباره حساب می‌کند"
            trailing={<Text variant="caption" tone="subtle">—</Text>}
          />
        </List>
        <Text variant="caption" tone="subtle" className="px-1 pt-2">
          عدد دوره‌های بعدی تخمین امروز است. روز خودش دوباره این صفحه را باز کن تا با موجودی و قیمت همان روز حساب شود.
        </Text>
      </Section>

      {/* 3. Chart */}
      <Section
        title="حساب اقساط تا حقوق بعدی"
        description={`موجودی هر روز، اگر امروز ${tether(r.usdtForInstallments)} بفرستی${r.transferToDaily > 0 ? ' و انتقال به روزمره را انجام بدهی' : ''}`}
      >
        <div className="space-y-3 rounded-card bg-panel p-4">
          <div className="pt-7">
            <AreaChart
              aria-label="موجودی حساب اقساط روز به روز"
              data={chart}
              height={130}
              tone="accent"
              formatValue={(v) => <Amount value={v} size="xs" compact fractionDigits={1} />}
            />
          </div>
          <div className="flex items-center justify-between text-caption text-fg-subtle">
            <span>{short(r.nextSalaryDate)} (حقوق)</span>
            <span>{short(r.today)} (امروز)</span>
          </div>
          <Text variant="caption" tone="muted">
            {lowest.balance < r.installmentsBalance * 0.05 || lowest.balance < 1_000_000
              ? `کمترین موجودی ${short(lowest.date)} است و تقریباً صفر می‌شود. پس این مبلغ همان حداقل لازم است.`
              : `کمترین موجودی ${short(lowest.date)} است: حدود ${n(lowest.balance / 1_000_000)} میلیون تومان.`}
          </Text>
        </div>
      </Section>

      {/* 4. After */}
      <Section title="بعد از این، چقدر تتر آزاد داری؟">
        <div className="space-y-2 rounded-card bg-panel p-4">
          <div className="flex items-baseline justify-between gap-3">
            <Text variant="callout" tone="muted">
              تتر آزاد تا {short(r.nextSalaryDate)}
            </Text>
            <Text variant="title" tone={r.usdtFree < 0 ? 'negative' : 'default'}>
              {tether(r.usdtFree)}
            </Text>
          </div>
          <Text variant="caption" tone="subtle">
            {tether(r.usdtBalanceToday)} داری − {tether(r.usdtToSell)} امروز نقد می‌شود
            {r.usdtReserveLater > 0 ? ` − ${tether(r.usdtReserveLater)} خرج روزمره‌ی دوره‌های بعدی (نقد نمی‌شود)` : ''}
            {r.usdtDueInHorizon > 0 ? ` − ${tether(r.usdtDueInHorizon)} قسط تتری` : ''}
          </Text>
          <div className="flex items-baseline justify-between gap-3 border-t border-divider pt-2">
            <Text variant="caption" tone="muted">
              بدهی تتری بعد از حقوق
            </Text>
            <Text variant="callout">{tether(r.usdtDebtAfter)}</Text>
          </div>
        </div>
      </Section>

      {r.warnings.length > 0 && (
        <div className="space-y-2">
          {r.warnings.map((w, i) => (
            <Banner key={`${w.kind}-${i}`} tone="warning">
              {warningText(w)}
            </Banner>
          ))}
        </div>
      )}

      {/* Details */}
      <Section title="جزئیات">
        <div className="space-y-1 rounded-card bg-panel p-3">
          <Disclosure defaultOpen title="تعهدهای حساب اقساط" summary={`${n(r.timeline.length)} مورد`}>
            {r.timeline.length === 0 ? (
              <EmptyState icon={<Coins />} title="تعهدی تا حقوق بعدی نیست" />
            ) : (
              <List variant="plain">
                {r.timeline.map((t) => (
                  <ListRow
                    key={t.key}
                    size="sm"
                    title={t.title}
                    subtitle={`${human(t.date)} · ${t.via.kind === 'direct' ? 'مستقیم' : `انتقال به ${walletName(t.via.walletId)}`}`}
                    trailing={<Toman value={t.amount} />}
                  />
                ))}
              </List>
            )}
          </Disclosure>

          <Disclosure title="پولشان از قبل آماده است" summary={`${n(r.funded.length)} مورد`}>
            {r.funded.length === 0 ? (
              <Text variant="caption" tone="subtle">
                موردی نیست.
              </Text>
            ) : (
              <List variant="plain">
                {r.funded.map((f) => (
                  <ListRow key={f.key} size="sm" title={f.title} subtitle={`${human(f.date)} · در ${walletName(f.walletId)}`} trailing={<Toman value={f.amount} />} />
                ))}
              </List>
            )}
          </Disclosure>

          <Disclosure title="درآمدهای مورد انتظار" summary={`${n(incomes.length)} مورد`}>
            <div className="space-y-3">
              {incomes.map((inc) => (
                <div key={inc.id} className="space-y-2 rounded-card bg-sunken p-3">
                  <div className="flex items-center gap-2">
                    <Input aria-label="عنوان درآمد" value={inc.label} onChange={(e) => patchIncome(inc.id, { label: e.target.value })} />
                    <IconButton aria-label="حذف درآمد" size="sm" icon={<Trash2 />} onClick={() => setOverride(incomes.filter((i) => i.id !== inc.id))} />
                  </div>
                  <AmountField
                    aria-label="مبلغ درآمد"
                    value={String(inc.amount)}
                    onValueChange={(v) => patchIncome(inc.id, { amount: Number(v) || 0 })}
                    unitLabel={inc.currency === 'usdt' ? 'تتر' : undefined}
                    showWords={inc.currency !== 'usdt'}
                  />
                  <DateField value={inc.date} onValueChange={(v) => patchIncome(inc.id, { date: v })} quickChips={false} />
                  <SegmentedControl
                    aria-label="مقصد درآمد"
                    size="sm"
                    fullWidth
                    options={DEST_OPTIONS}
                    value={inc.destination}
                    onValueChange={(d) => patchIncome(inc.id, { destination: d, currency: d === 'usdt' ? 'usdt' : 'irt' })}
                  />
                </div>
              ))}
              <div className="flex items-center justify-between gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  startIcon={<Plus />}
                  onClick={() =>
                    setOverride([...incomes, { id: `custom-${Date.now()}`, label: 'درآمد', currency: 'irt', amount: 0, date: today, destination: 'daily' }])
                  }
                >
                  درآمد
                </Button>
                {override && (
                  <Button variant="ghost" size="sm" startIcon={<RefreshCw />} onClick={() => setOverride(null)}>
                    بازگشت به پیش‌فرض
                  </Button>
                )}
              </div>
              <Text variant="caption" tone="subtle">
                این تغییرها ذخیره نمی‌شوند و با بستن صفحه برمی‌گردند.
              </Text>
            </div>
          </Disclosure>

          <Disclosure title="بودجه‌ی ۱۴روزه‌ی روزمره" summary={<Toman value={budget} />}>
            <Field label="خرج روزمره برای هر ۱۴ روز">
              <AmountField aria-label="بودجه‌ی ۱۴ روزه" value={String(budget)} onValueChange={(v) => update({ dailyBudget14d: Number(v) || 0 })} />
            </Field>
            {suggestion != null && Math.round(suggestion) !== Math.round(budget) && (
              <div className="mt-2 flex items-center justify-between gap-2 rounded-card bg-sunken p-3">
                <span className="flex items-center gap-1 text-caption text-fg-muted">
                  پیشنهاد (میانگین ۳ ماه، دسته‌های روزمره، بدون قسط): <Toman value={suggestion} />
                </span>
                <Button size="sm" variant="secondary" onClick={() => update({ dailyBudget14d: suggestion })}>
                  بگذار همین
                </Button>
              </div>
            )}
          </Disclosure>

          <Disclosure title="تنظیمات">
            <div className="space-y-3">
              {walletPickers}
              <div className="grid grid-cols-2 gap-3">
                <NumberSetting label="روز انتقال ماهانه" value={settings.fundingDay} min={1} max={31} onChange={(v) => update({ fundingDay: v })} />
                <NumberSetting label="انتقال چک، چند روز قبل" value={settings.chequeLeadDays} min={0} max={30} onChange={(v) => update({ chequeLeadDays: v })} />
                <NumberSetting label="حاشیه‌ی قیمت (٪)" value={settings.bufferPercent} min={0} max={20} onChange={(v) => update({ bufferPercent: v })} />
              </div>
            </div>
          </Disclosure>
        </div>
      </Section>
    </div>
  );
}

/** One account: what it holds now, what it should hold, and the gap. */
function AccountGauge({
  title,
  period,
  now,
  needed,
  spareLabel = 'اضافه دارد',
  gapLabel = 'کم‌داری',
  neededLabel = 'باید',
}: {
  title: string;
  period: string;
  now: number;
  needed: number;
  spareLabel?: string;
  gapLabel?: string;
  neededLabel?: string;
}) {
  const ratio = needed > 0 ? Math.min(1, now / needed) : 1;
  const gap = Math.max(0, needed - now);
  // Under 1,000 Toman is rounding noise, not money to move.
  const spare = now - needed >= 1000 ? now - needed : 0;
  return (
    <div className="space-y-2 rounded-card bg-panel p-4">
      <div className="flex items-baseline justify-between gap-3">
        <Text variant="callout" weight="semibold">
          {title}
        </Text>
        <Text variant="caption" tone="subtle">
          {period}
        </Text>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-sunken" role="img" aria-label={`${title}: ${Math.round(ratio * 100)}٪ پر است`}>
        <div className="h-full rounded-full bg-accent" style={{ width: `${ratio * 100}%` }} />
      </div>
      <div className="flex items-center justify-between gap-2 text-caption">
        <span className="flex items-center gap-1 text-fg-muted">
          الان <Toman value={now} />
        </span>
        <span className="flex items-center gap-1 text-fg-muted">
          {neededLabel} <Toman value={needed} />
        </span>
        <span className={gap > 0 ? 'flex items-center gap-1 text-fg' : 'text-fg-subtle'}>
          {gap > 0 ? (
            <>
              {gapLabel} <Toman value={gap} />
            </>
          ) : spare > 0 ? (
            <>
              {spareLabel} <Toman value={spare} />
            </>
          ) : (
            'کافی است'
          )}
        </span>
      </div>
    </div>
  );
}

function NumberSetting({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <Field label={label}>
      <Input
        value={String(value)}
        inputMode="numeric"
        dir="ltr"
        onChange={(e) => {
          const v = Number(e.target.value.replace(/\D/g, ''));
          if (Number.isFinite(v)) onChange(Math.min(max, Math.max(min, v)));
        }}
      />
    </Field>
  );
}
