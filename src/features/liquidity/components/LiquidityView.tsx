'use client';

import { useMemo, useState } from 'react';
import {
  Amount,
  AmountField,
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
import { formatJalaali, formatJalaaliHuman, parseJalaali, todayJalaali } from '@/shared/utils/jalali';
import { useLiquiditySettings } from '../hooks/use-liquidity-settings';
import {
  computeLiquidity,
  defaultIncomes,
  nextSalaryDate,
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

  const suggestion = useMemo(
    () => (walletOk(stored.dailyWalletId) ? suggestDailyBudget({ today, dailyWalletId: stored.dailyWalletId!, transactions }) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [today, stored.dailyWalletId, transactions, irtWallets]
  );
  const budget = stored.dailyBudget14d ?? suggestion;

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

  if (!ready || isLoading || !isDataSettled) {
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

  if (!walletsReady) {
    return (
      <div className="space-y-3 px-(--ds-gutter) pt-1">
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
        <div className="space-y-3 rounded-card bg-panel p-4">
          <Text variant="title">بودجه‌ی روزمره</Text>
          <Text variant="callout" tone="muted">
            برای ۸ هفته‌ی گذشته داده‌ی کافی از خرج حساب روزمره نیست. خرج روزمره‌ات برای هر ۱۴ روز چقدر است؟
          </Text>
          <AmountField aria-label="بودجه‌ی ۱۴ روزه" value={budgetDraft} onValueChange={setBudgetDraft} />
          <Button disabled={!(Number(budgetDraft) > 0)} onClick={() => update({ dailyBudget14d: Number(budgetDraft) })}>
            ثبت بودجه
          </Button>
        </div>
      </div>
    );
  }

  if (!result) return null;
  const r = result;

  const hasLaterReserve = r.usdtReserveLater > 0;

  return (
    <div className="space-y-4 px-(--ds-gutter) pt-1 pb-6">
      {/* Main card */}
      <section className="space-y-3 rounded-card bg-panel p-4" aria-label="چک نقدینگی">
        <div>
          <Text variant="title">چک نقدینگی · {human(r.today)}</Text>
          <Text variant="caption" tone="muted">
            تا حقوق بعدی: {human(r.nextSalaryDate)} ({n(r.daysToSalary)} روز)
          </Text>
        </div>

        {r.usdtToSell === 0 ? (
          <Text variant="headline">امروز لازم نیست تتر نقد کنی</Text>
        ) : (
          <div className="space-y-2">
            <Text variant="headline">امروز {tether(r.usdtToSell)} نقد کن</Text>
            <div className="flex items-center justify-between gap-3">
              <Text variant="callout">{tether(r.usdtForInstallments)} → حساب اقساط</Text>
              <Toman value={r.installmentsTopUp} />
            </div>
            <div className="flex items-center justify-between gap-3">
              <Text variant="callout">{tether(r.usdtForDaily)} → حساب روزمره</Text>
              <Toman value={r.dailyTopUp} />
            </div>
          </div>
        )}

        <div className="space-y-1 border-t border-divider pt-3">
          <Text variant="callout" weight="semibold" tone={r.usdtFree < 0 ? 'negative' : 'default'}>
            تا حقوق بعدی: {tether(r.usdtFree)} آزاد
          </Text>
          <Text variant="caption" tone="muted">
            بدهی تتری بعد از آن: {tether(r.usdtDebtAfter)}
          </Text>
          {hasLaterReserve && (
            <Text variant="caption" tone="subtle">
              {tether(r.usdtReserveLater)} برای خرج روزمره‌ی دوره‌های بعدی کنار گذاشته شد. امروز نقد نمی‌شود.
            </Text>
          )}
        </div>

        {r.warnings.length > 0 && (
          <div className="space-y-2">
            {r.warnings.map((w, i) => (
              <Banner key={`${w.kind}-${i}`} tone="warning">
                {warningText(w)}
              </Banner>
            ))}
          </div>
        )}
      </section>

      {/* Details */}
      <Section title="جزئیات">
        <div className="space-y-1 rounded-card bg-panel p-3">
          <Disclosure title="تعهدهای حساب اقساط" summary={`${n(r.timeline.length)} مورد`}>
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
          </Disclosure>

          <Disclosure title="تنظیمات">
            <div className="space-y-3">
              {walletPickers}
              <div className="grid grid-cols-2 gap-3">
                <NumberSetting label="روز انتقال ماهانه" value={settings.fundingDay} min={1} max={31} onChange={(v) => update({ fundingDay: v })} />
                <NumberSetting label="انتقال چک، چند روز قبل" value={settings.chequeLeadDays} min={0} max={30} onChange={(v) => update({ chequeLeadDays: v })} />
                <NumberSetting label="تأخیر حقوق (روز)" value={settings.salaryLagDays} min={0} max={30} onChange={(v) => update({ salaryLagDays: v })} />
                <NumberSetting label="حاشیه‌ی قیمت (٪)" value={settings.bufferPercent} min={0} max={20} onChange={(v) => update({ bufferPercent: v })} />
              </div>
            </div>
          </Disclosure>
        </div>
      </Section>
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
