"use client";

/**
 * Dashboard v2 (UX plan §9). Ten blocks, each answers one question.
 * Every v1 widget lives on as a block or inside one (§9.4). Numbers come
 * from the same code as v1 (useHomeStats, PnL summary, timeline).
 */
import { DailyBrief, PrimaryActions, RecentEntries } from './DailyBrief';
import { useCashflowRows } from '@/features/dashboard/hooks/use-cashflow-rows';
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type ReactNode } from "react";
import {
  usePrivacy, setPrivacy,
  AreaChart,
  Amount,
  Avatar,
  Badge,
  BarChart,
  Button,
  Disclosure,
  Card,
  Chip,
  ChipGroup,
  Delta,
  DonutChart,
  IconButton,
  List,
  ListRow,
  ProgressBar,
  Section,
  SegmentedControl,
  Sheet,
  Switch,
  Text,
  formatMoney,
  toast,
} from "@/design-system";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpLeft,
  ChevronDown,
  Coins,
  Eye,
  EyeOff,
  FileText,
  Landmark,
  Percent,
  RefreshCw,
  Settings,
  Zap,
} from "@/design-system/icons";
import {
  addDays,
  formatJalaali,
  formatJalaaliHuman,
  parseJalaali,
  todayJalaali,
} from "@/shared/utils/jalali";
import { clampPeriodToToday, currentPeriod } from "@/shared/utils/period";
import { useData, useUI } from "@/features/portfolio/PortfolioProvider";
import { useRateHistories } from "@/features/rates/hooks/use-rate-histories";
import { useHomeStats } from "@/features/dashboard/hooks/use-home-stats";
import {
  portfolioTotalTomanAtDate,
} from "@/features/dashboard/utils/portfolio-history";
import { buildYearCashflowByMonth } from "@/features/dashboard/utils/year-cashflow";
import { RANGE_DAYS, dayLabel, heroTrend, trendChangePct, type TrendRange } from "@/features/dashboard/utils/hero-trend";
import { useSnapshots } from "@/features/portfolio-history/components/NetWorthTrend";
import { useSellTargets } from "@/features/sell-targets/hooks/use-sell-targets";
import { useAssetPlaces } from "@/features/asset-places/hooks/use-asset-places";
import { ShortcutsBlock } from "./ShortcutsBlock";
import { activeProfitPctUsd, isReached, isStopLoss } from "@/features/sell-targets/utils/sell-targets";
import { computeAssetPnl } from "@/features/reports/utils/asset-pnl";
import {
  avgMonthlyExpense,
  idleCash,
  monthProgress,
  runwayMonths,
  savingsRate,
  spendVsLastMonth,
  stalePriceAssets,
  todayMarketMove,
  topMovers,
} from "@/features/dashboard/utils/insights";
import { CapSheet } from "@/features/categories/components/CapSheet";
import { GoalsDriftWidget } from "@/features/dashboard/components/GoalsDriftWidget";
import { buildCapStatuses } from "@/features/categories/utils/category-spending-caps";
import {
  buildTimeline,
  daysLeftLabel,
} from "@/features/deadlines/utils/timeline";
import { useSettleDeadline } from "@/features/deadlines/hooks/use-settle-deadline";
import {
  rankEndpoints,
  frequentPatterns,
} from "@/features/transactions/utils/usage-stats";
import { PortfolioPnlCard } from "@/features/pnl/components/PortfolioPnlCard";
import { UnplacedAssetsCard } from "@/features/asset-places/components/UnplacedAssetsCard";
import { buildPnlSummary } from "@/features/pnl/utils/pnl-summary";
import { netWorthChangeThisMonth } from "@/features/pnl/utils/net-worth-change";
import { BLOCKS, moveBlock, type BlockKey } from "./blocks";
import { useDashboardLayout } from "./use-dashboard-layout";
import { DeadlineAmount } from "@/features/deadlines/v2/DeadlineAmount";

export function HomeV2() {
  const router = useRouter();
  const data = useData();
  const transactions = useCashflowRows();
  const {
    assets,
    wallets,
    currencyRates,
    dailyPrices,
    spendingCaps,
    categories,
    goals,
    checks,
    activeSubscriptions,
    upcomingDeadlines,
    dataFetchError,
    refreshAll,
  } = data;
  const { currencyMode, usdRate, usdRateIsSet, toggleCurrency } = useUI();
  const rateHistories = useRateHistories();
  const stats = useHomeStats();
  const hidden = usePrivacy();
  const { layout, save } = useDashboardLayout();
  const [editOpen, setEditOpen] = useState(false);
  const [wealthOpen, setWealthOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [allocView, setAllocView] = useState<"groups" | "assets">("groups");
  const [range, setRange] = useState<TrendRange>("1m");
  const snapshots = useSnapshots();
  const { targets: sellTargets } = useSellTargets();
  const { placements } = useAssetPlaces();
  const [capFor, setCapFor] = useState<string | null>(null);
  const { pay, busyKey } = useSettleDeadline();

  const today = useMemo(() => todayJalaali(), []);
  const todayStr = formatJalaali(today);
  const usd = currencyMode === "USD";
  const toDisplay = (toman: number) =>
    usd ? (usdRate > 0 ? toman / usdRate : 0) : toman;
  const cur = usd ? "USD" : "TOMAN";

  /* ----------------------------- numbers ----------------------------- */

  // Donut segments. Color follows the entity, never the rank: a group uses
  // its category color; an asset uses the chart palette by its list order.
  const allocSegments = useMemo(() => {
    const pctNote = (p: number | null | undefined) =>
      p ? `هدف ${Number(p).toLocaleString("fa-IR", { maximumFractionDigits: 1 })}٪` : undefined;
    if (allocView === "groups") {
      return stats.mainDistribution.map((d) => ({
        key: d.id,
        label: d.name,
        value: d.valueToman,
        color: d.id === "__uncat__" ? "var(--color-chart-other)" : categories.find((c) => c.id === d.id)?.color,
      }));
    }
    const order = new Map(assets.map((a, i) => [a.id, i]));
    return stats.subDistribution.map((d) => ({
      key: d.id,
      label: d.name,
      value: d.valueToman,
      color: `var(--color-chart-${((order.get(d.id) ?? 0) % 8) + 1})`,
      note: pctNote(goals.find((g) => g.scope === "asset" && g.asset_id === d.id && g.target_kind === "allocation_percent")?.target_percent),
    }));
  }, [allocView, stats.mainDistribution, stats.subDistribution, categories, goals, assets]);

  // Hero trend: stored daily snapshots, ending at the live total.
  const trend = useMemo(() => {
    const liveToman = stats.totalPortfolioToman;
    const live = { date: todayStr, toman: liveToman, usd: usdRate > 0 ? liveToman / usdRate : 0 };
    const from = formatJalaali(addDays(today, -RANGE_DAYS[range]));
    const pts = snapshots ? heroTrend(snapshots, range, usd ? "USD" : "TOMAN", live, from) : [];
    if (pts.length >= 2) return pts;
    // Reconstruct only if the stored snapshots do not cover the selected range.
    return Array.from({ length: 10 }, (_, i) => {
      const date = formatJalaali(addDays(today, -Math.round(RANGE_DAYS[range] * (9-i) / 9)));
      if (date === todayStr) return { key: date, label: "امروز", value: usd ? live.usd : live.toman };
      const fx = usd ? rateHistories.USD.at(date) : 1;
      const total = portfolioTotalTomanAtDate(assets, transactions, wallets, dailyPrices, currencyRates, todayStr, date);
      return { key: date, label: dayLabel(date), value: !total.missingPriceCount && fx && fx > 0 ? total.totalToman / fx : NaN };
    }).filter(p => Number.isFinite(p.value));
  }, [snapshots, range, usd, stats.totalPortfolioToman, usdRate, today, todayStr, rateHistories, assets, transactions, wallets, dailyPrices, currencyRates]);
  const trendPct = trendChangePct(trend);
  const startLabel = trend[0]?.label;

  // Today = price moves of what you hold, fresh prices only.
  const todayChange = useMemo(
    () => todayMarketMove(assets, transactions, dailyPrices, usdRate, today),
    [assets, transactions, dailyPrices, usdRate, today],
  );

  const pnl = useMemo(
    () => buildPnlSummary(assets, transactions, dailyPrices, usdRate, todayStr),
    [assets, transactions, dailyPrices, usdRate, todayStr],
  );
  const timeline = useMemo(
    () =>
      buildTimeline(
        {
          checks,
          subscriptions: activeSubscriptions,
          installments: upcomingDeadlines,
        },
        today,
      ),
    [checks, activeSubscriptions, upcomingDeadlines, today],
  );
  const caps = useMemo(
    () =>
      buildCapStatuses({
        caps: spendingCaps,
        categories,
        transactions,
        period: clampPeriodToToday(currentPeriod("month")),
      }),
    [spendingCaps, categories, transactions],
  );
  const avgExpense = useMemo(
    () => avgMonthlyExpense(transactions, today),
    [transactions, today],
  );
  const pace = useMemo(
    () => spendVsLastMonth(transactions, today),
    [transactions, today],
  );
  const worth = useMemo(
    () =>
      netWorthChangeThisMonth(
        { assets, transactions, wallets, dailyPrices, currencyRates },
        today,
      ),
    [assets, transactions, wallets, dailyPrices, currencyRates, today],
  );
  const movers = useMemo(
    () => topMovers(assets, transactions, dailyPrices, usdRate, today),
    [assets, transactions, dailyPrices, usdRate, today],
  );
  const yearFlow = useMemo(
    () =>
      buildYearCashflowByMonth(
        transactions,
        wallets,
        currencyRates,
        "TOMAN",
        usdRate,
        rateHistories,
      ),
    [transactions, wallets, currencyRates, usdRate, rateHistories],
  );
  const frequent = useMemo(
    () => frequentPatterns(transactions, formatJalaali(addDays(today, -120))),
    [transactions, today],
  );

  const assetsToman = Math.max(0, stats.totalPortfolioToman - stats.cashToman);
  // Most-spent category this month that has no cap yet (S26).
  const topNoCap = useMemo(() => {
    const from = formatJalaali(
      clampPeriodToToday(currentPeriod("month")).start,
    );
    const sums = new Map<string, number>();
    for (const t of transactions) {
      if (
        t.type !== "EXPENSE" ||
        !t.category_id ||
        t.date_string < from ||
        t.amount_toman_at_time == null
      )
        continue;
      sums.set(
        t.category_id,
        (sums.get(t.category_id) ?? 0) + Number(t.amount_toman_at_time),
      );
    }
    const capped = new Set(spendingCaps.map((c) => c.category_id));
    return (
      [...sums.entries()]
        .filter(([id]) => !capped.has(id))
        .sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
    );
  }, [transactions, spendingCaps]);
  const runway = runwayMonths(stats.cashToman, avgExpense);
  const rate = savingsRate(stats.monthIncomeToman, stats.monthExpenseToman);
  const idle = idleCash(stats.cashToman, avgExpense);
  const overdue = timeline.filter((i) => i.bucket === "overdue");
  const soon = timeline
    .filter((i) => i.bucket === "overdue" || i.bucket === "week")
    .slice(0, 3);
  const defaultWallet =
    rankEndpoints(transactions, "EXPENSE", "source", ["wallet"])[0]?.id ??
    wallets[0]?.id ??
    null;

  const attention: {
    key: string;
    icon: ReactNode;
    text: string;
    href: string;
    tone: "warning" | "negative";
  }[] = [];
  if (!usdRateIsSet)
    attention.push({
      key: "usd",
      icon: <Percent />,
      text: "نرخ دلار ثبت نشده",
      href: "/manage/rates",
      tone: "warning",
    });
  if (stats.walletsMissingRate.length > 0)
    attention.push({
      key: "wrate",
      icon: <Percent />,
      text: `نرخ ارز ${stats.walletsMissingRate.map((w) => w.currency).join("، ")} ثبت نشده`,
      href: "/manage/rates",
      tone: "warning",
    });
  if (pnl.missingPriceCount > 0)
    attention.push({
      key: "price",
      icon: <Coins />,
      text: `${pnl.missingPriceCount.toLocaleString("fa-IR")} دارایی قیمت ندارد`,
      href: "/prices",
      tone: "warning",
    });
  const stale = stalePriceAssets(
    assets,
    transactions,
    dailyPrices,
    usdRate,
    today,
  );
  if (stale.length > 0)
    attention.push({
      key: "stale",
      icon: <Coins />,
      text: `قیمت ${stale
        .slice(0, 2)
        .map((a) => a.name)
        .join("، ")}${stale.length > 2 ? " و …" : ""} قدیمی است`,
      href: "/prices",
      tone: "warning",
    });
  // Dollar sell targets / stop losses reached now (live prices).
  const reachedTargets = sellTargets.filter((t) => {
    const a = assets.find((x) => x.id === t.asset_id);
    if (!a) return false;
    const p = computeAssetPnl(a, transactions, dailyPrices, usdRate, todayStr);
    if (!(p.holdings > 0)) return false;
    return isReached(t.kind, Number(t.value), {
      priceUsd: Number(a.price_usd) > 0 ? Number(a.price_usd) : null,
      profitPctUsd: activeProfitPctUsd(p.active),
    });
  });
  if (reachedTargets.length > 0) {
    const names = [...new Set(reachedTargets.map((t) => assets.find((a) => a.id === t.asset_id)?.name ?? ""))];
    const stops = reachedTargets.some((t) => isStopLoss(t.kind));
    attention.push({
      key: "sell",
      icon: <Coins />,
      text: `${names.slice(0, 2).join("، ")}${names.length > 2 ? " و …" : ""} به ${stops ? "هدف یا حد ضرر" : "هدف فروش"} رسید`,
      href: names.length > 1 ? "/manage/sell-targets" : `/assets/${reachedTargets[0]!.asset_id}`,
      tone: stops ? "negative" : "warning",
    });
  }
  if (overdue.length > 0)
    attention.push({
      key: "overdue",
      icon: <AlertTriangle />,
      text: `${overdue.length.toLocaleString("fa-IR")} سررسید گذشته`,
      href: "/deadlines",
      tone: "negative",
    });
  for (const c of caps.filter((c) => c.level === "over").slice(0, 2))
    attention.push({
      key: `cap-${c.categoryId}`,
      icon: <AlertTriangle />,
      text: `هزینه «${c.categoryName}» از سقف گذشت`,
      href: "/manage/categories",
      tone: "negative",
    });

  // Assets kept out of the portfolio (car, deposit ...) show as total wealth.
  const hasOutside = stats.outsidePortfolioToman > 0;

  /* ------------------------------ blocks ------------------------------ */

  if (data.isDataSettled && !dataFetchError && !wallets.length && !assets.length && !transactions.length && !timeline.length) {
    return <div className="space-y-5 px-(--ds-gutter) py-6">
      <h1 className="text-headline font-extrabold">از کجا شروع کنیم؟</h1>
      <p className="text-callout text-fg-muted">اول موجودی یکی از حساب‌هایت را وارد کن. بعد از اولین ثبت، خلاصه خرج و پس‌اندازت همین‌جا می‌آید.</p>
      <Button fullWidth nativeButton={false} render={<Link href="/manage/wallets" />}>ساخت اولین کیف پول</Button>
      <Button fullWidth variant="secondary" nativeButton={false} render={<Link href="/manage/assets" />}>افزودن دارایی</Button>
      {!usdRateIsSet && <Link className="ds-focus block text-accent" href="/manage/rates">ثبت نرخ دلار برای گزارش دلاری</Link>}
    </div>;
  }
  const blocks: Record<BlockKey, ReactNode> = {
    brief: <DailyBrief next={timeline.find(item => item.daysLeft >= 0) ?? timeline[0]} />,
    actions: <PrimaryActions />,
    recent: <RecentEntries />,
    hero: (
      <Card variant="hero" padding="md" className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <p className="text-caption text-fg-on-hero-muted">
            {hasOutside ? "سبد سرمایه‌گذاری" : "ارزش کل دارایی"}
          </p>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => usdRateIsSet ? toggleCurrency() : router.push("/manage/rates")}
              aria-label="تغییر واحد"
              className="ds-focus rounded-full bg-white/30 px-2.5 py-1 text-micro font-semibold backdrop-blur-sm"
            >
              {usd ? "دلار" : "تومان"}
            </button>
            <IconButton
              size="sm"
              aria-label={hidden ? "نمایش مبالغ" : "پنهان کردن مبالغ"}
              icon={hidden ? <EyeOff /> : <Eye />}
              className="text-fg-on-hero hover:bg-white/30"
              onClick={() => setPrivacy(!hidden)}
            />
          </div>
        </div>
        <Amount
          value={toDisplay(stats.totalPortfolioToman)}
          currency={cur}
          size="hero"
          compact={Math.abs(toDisplay(stats.totalPortfolioToman)) >= 1e10}
          tone="inherit"
          hidden={hidden}
        />
        <div className="flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-2 text-caption text-fg-on-hero-muted">
            <span className="rounded-full bg-white/30 px-2 py-0.5 font-semibold text-fg-on-hero">
              <Amount
                value={toDisplay(todayChange)}
                currency={cur}
                size="xs"
                compact
                signed
                tone="inherit"
                hidden={hidden}
              />
            </span>
            امروز
          </span>
          {trendPct != null && (
            <span className="text-caption text-fg-on-hero-muted">
              <span className="font-semibold text-fg-on-hero tabular" dir="ltr">
                {hidden ? "••" : `${trendPct >= 0 ? "+" : "−"}${Math.abs(trendPct).toLocaleString("fa-IR", { maximumFractionDigits: 1 })}٪`}
              </span>{" "}
              از {startLabel}
            </span>
          )}
        </div>
        <AreaChart
          data={trend}
          tone="on-hero"
          height={58}
          aria-label="روند ارزش سبد"
          formatValue={(v) => <Amount value={v} currency={cur} size="xs" compact hidden={hidden} />}
        />
        <div role="group" aria-label="بازه‌ی نمودار" className="flex justify-center gap-1">
          {(["1m", "3m", "1y"] as const).map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={range === r}
              onClick={() => setRange(r)}
              className={`ds-focus rounded-full px-3 py-1 text-micro font-semibold transition-colors ${range === r ? "bg-white/40 text-fg-on-hero" : "text-fg-on-hero-muted hover:bg-white/20"}`}
            >
              {r === "1m" ? "۱ ماه" : r === "3m" ? "۳ ماه" : "۱ سال"}
            </button>
          ))}
        </div>
        <div className="space-y-1.5">
          <div
            className="flex h-2 overflow-hidden rounded-full bg-white/25"
            aria-hidden
          >
            <span
              className="h-full bg-fg-on-hero/70"
              style={{
                width: `${stats.totalPortfolioToman > 0 ? (assetsToman / stats.totalPortfolioToman) * 100 : 0}%`,
              }}
            />
          </div>
          <div className="flex justify-between text-micro text-fg-on-hero-muted">
            <span>
              دارایی{" "}
              <Amount
                value={toDisplay(assetsToman)}
                currency={cur}
                size="xs"
                compact
                tone="inherit"
                hidden={hidden}
              />
            </span>
            <span>
              نقد{" "}
              <Amount
                value={toDisplay(stats.cashToman)}
                currency={cur}
                size="xs"
                compact
                tone="inherit"
                hidden={hidden}
              />
            </span>
          </div>
        </div>
        {hasOutside && (
          <button
            type="button"
            onClick={() => setWealthOpen(true)}
            className="ds-focus flex w-full items-center justify-between gap-3 rounded-control bg-white/20 px-3 py-2 text-caption text-fg-on-hero"
          >
            <span>دارایی کل (با دارایی‌های خارج از سبد)</span>
            <Amount
              value={toDisplay(stats.totalWealthToman)}
              currency={cur}
              size="sm"
              compact
              tone="inherit"
              hidden={hidden}
            />
          </button>
        )}
      </Card>
    ),

    attention:
      attention.length > 0 ? (
        <Section title="نیاز به توجه">
          <List>
            {attention.map((a) => (
              <ListRow
                key={a.key}
                size="sm"
                render={<Link href={a.href} />}
                leading={
                  <Avatar
                    size="sm"
                    tone={a.tone === "negative" ? "rose" : "lemon"}
                    fallback={a.icon}
                  />
                }
                title={a.text}
              />
            ))}
          </List>
        </Section>
      ) : null,

    places: <UnplacedAssetsCard />,

    shortcuts: (
      <ShortcutsBlock
        keys={layout.shortcuts}
        onChange={(shortcuts) => save({ ...layout, shortcuts })}
        badges={{
          places: [...placements.values()].filter((p) => p.unplaced > 0 || p.over > 0).length,
          deadlines: overdue.length,
          calendar: overdue.length,
        }}
      />
    ),
    pnl: <PortfolioPnlCard />,

    month: (
      <Section
        title="این ماه"
        action={
          <Button
            size="sm"
            variant="link"
            render={<Link href="/reports/cashflow" />}
            nativeButton={false}
          >
            گزارش
          </Button>
        }
      >
        <div className="space-y-4 rounded-card bg-panel p-4">
          <div className="grid grid-cols-2 gap-3">
            <MiniStat
              icon={<ArrowDownLeft />}
              tint="mint"
              label="درآمد"
              value={
                <Amount
                  value={toDisplay(stats.monthIncomeToman)}
                  currency={cur}
                  compact
                  size="sm"
                  hidden={hidden}
                />
              }
            />
            <MiniStat
              icon={<ArrowUpLeft />}
              tint="rose"
              label="هزینه"
              value={
                <Amount
                  value={toDisplay(stats.monthExpenseToman)}
                  currency={cur}
                  compact
                  size="sm"
                  hidden={hidden}
                />
              }
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-caption">
            <span className="text-fg-muted">
              پس‌انداز ماه{" "}
              <Amount
                value={toDisplay(stats.monthBalanceToman)}
                currency={cur}
                size="xs"
                compact
                tone="auto"
                signed
                hidden={hidden}
              />
            </span>
            {rate != null && (
              <Badge tone={rate >= 0 ? "positive" : "negative"}>
                پس‌انداز {Math.round(rate).toLocaleString("fa-IR")}٪
              </Badge>
            )}
          </div>
          {pace.change != null && (
            <p className="text-caption text-fg-subtle">
              تا امروز{" "}
              {Math.abs(Math.round(pace.change)).toLocaleString("fa-IR")}٪{" "}
              {pace.change <= 0 ? "کمتر" : "بیشتر"} از ماه قبل تا همین روز خرج
              کرده‌ای.
            </p>
          )}
          {stats.maxExpenseToman && (
            <p className="text-caption text-fg-subtle">
              بیشترین هزینه:{" "}
              <span className="text-fg">{stats.maxExpenseToman.name}</span>{" "}
              <Amount
                value={toDisplay(stats.maxExpenseToman.value)}
                currency={cur}
                size="xs"
                compact
                hidden={hidden}
              />
            </p>
          )}
          {caps.slice(0, 3).map((c) => (
            <button
              key={c.categoryId}
              type="button"
              className="ds-focus block w-full rounded text-start"
              aria-label={`سقف ${c.categoryName}`}
              onClick={() => setCapFor(c.categoryId)}
            >
              <ProgressBar
                tone="auto"
                value={c.spentToman}
                max={c.limitToman}
                marker={c.limitToman * monthProgress(today)}
                label={c.categoryName}
                valueLabel={`${Math.round(c.percent).toLocaleString("fa-IR")}٪`}
              />
            </button>
          ))}
          {topNoCap && (
            <Button
              size="sm"
              variant="link"
              onClick={() => setCapFor(topNoCap)}
            >
              + سقف ماهانه برای «
              {categories.find((c) => c.id === topNoCap)?.name}»
            </Button>
          )}
        </div>
      </Section>
    ),

    networth: (
      <Section title="تغییر ارزش این ماه">
        <div className="space-y-2 rounded-card bg-panel p-4">
          <Amount
            value={toDisplay(worth.change)}
            currency={cur}
            size="md"
            compact
            tone="auto"
            signed
            hidden={hidden}
          />
          <p className="text-caption text-fg-subtle">
            <Amount
              value={toDisplay(worth.saving)}
              currency={cur}
              size="xs"
              compact
              signed
              hidden={hidden}
            />{" "}
            از پس‌انداز{" "}
            {worth.loan !== 0 && (
              <>
                ،{" "}
                <Amount
                  value={toDisplay(worth.loan)}
                  currency={cur}
                  size="xs"
                  compact
                  signed
                  hidden={hidden}
                />{" "}
                از وام{" "}
              </>
            )}
            و{" "}
            <Amount
              value={toDisplay(worth.marketAndOther)}
              currency={cur}
              size="xs"
              compact
              signed
              hidden={hidden}
            />{" "}
            از تغییر قیمت و سایر
          </p>
        </div>
      </Section>
    ),

    upcoming:
      soon.length > 0 ? (
        <Section
          title="۷ روز آینده"
          action={
            <Button
              size="sm"
              variant="link"
              render={<Link href="/deadlines" />}
              nativeButton={false}
            >
              برنامه
            </Button>
          }
        >
          <List>
            {soon.map((item) => (
              <ListRow
                key={item.key}
                chevron={false}
                leading={
                  <Avatar
                    tone={
                      item.kind === "check"
                        ? "peach"
                        : item.kind === "installment"
                          ? "sky"
                          : "lemon"
                    }
                    fallback={
                      item.kind === "check" ? (
                        <FileText />
                      ) : item.kind === "installment" ? (
                        <Landmark />
                      ) : (
                        <Zap />
                      )
                    }
                  />
                }
                title={item.title}
                subtitle={
                  <span className="inline-flex items-center gap-1.5">
                    <Badge
                      tone={
                        item.daysLeft < 0
                          ? "negative"
                          : item.daysLeft <= 2
                            ? "warning"
                            : "neutral"
                      }
                    >
                      {daysLeftLabel(item.daysLeft)}
                    </Badge>
                    {formatJalaaliHuman(parseJalaali(item.due)!)}
                  </span>
                }
                trailing={
                  <Button
                    size="sm"
                    variant="soft"
                    loading={busyKey === item.key}
                    aria-label={`پرداخت ${item.title}`}
                    onClick={() =>
                      void pay(item, item.walletId ?? defaultWallet)
                    }
                  >
                    پرداخت
                  </Button>
                }
                trailingSubtitle={
                  item.assetId ? <span>{hidden ? "••••" : item.amount.toLocaleString("fa-IR", { maximumFractionDigits: 6 })} {assets.find(a => a.id === item.assetId)?.unit}</span> :
                  <DeadlineAmount
                    value={item.amount}
                    currency={item.currency}
                    size="xs"
                    hidden={hidden}
                  />
                }
              />
            ))}
          </List>
        </Section>
      ) : null,

    portfolio: (
      <Section title="ترکیب سبد">
        <Disclosure title="نمودار و هدف‌ها">
        <div className="space-y-4 rounded-card bg-panel p-4">
          <SegmentedControl
            aria-label="نمای ترکیب"
            size="sm"
            value={allocView}
            onValueChange={setAllocView}
            options={[
              { value: "groups", label: "گروه‌ها" },
              { value: "assets", label: "دارایی‌ها" },
            ]}
          />
          <DonutChart
            aria-label={allocView === "groups" ? "ترکیب سبد به تفکیک گروه" : "ترکیب سبد به تفکیک دارایی"}
            segments={allocSegments}
            center={
              <>
                <span className="text-micro text-fg-subtle">{allocView === "groups" ? "گروه‌ها" : "دارایی‌ها"}</span>
                <Amount value={toDisplay(assetsToman)} currency={cur} size="sm" compact hidden={hidden} />
              </>
            }
            formatValue={(v) => <Amount value={toDisplay(v)} currency={cur} size="xs" compact hidden={hidden} />}
          />
          {runway != null && (
            <p className="text-caption text-fg-subtle">
              با نقدی فعلی حدود{" "}
              <span className="font-semibold text-fg">
                {runway.toLocaleString("fa-IR", { maximumFractionDigits: 1 })}{" "}
                ماه
              </span>{" "}
              هزینه پوشش داده می‌شود.
              {idle > 0 && (
                <>
                  {" "}
                  <Amount
                    value={toDisplay(idle)}
                    currency={cur}
                    size="xs"
                    compact
                    hidden={hidden}
                  />{" "}
                  بیش از ۳ ماه هزینه، نقد مانده است.
                </>
              )}
            </p>
          )}
        </div>
        <GoalsDriftWidget />
        </Disclosure>
      </Section>
    ),

    movers:
      movers.length > 0 ? (
        <Section
          title="بیشترین تغییر قیمت امروز"
          action={
            <Button
              size="sm"
              variant="link"
              render={<Link href="/prices" />}
              nativeButton={false}
            >
              قیمت‌ها
            </Button>
          }
        >
        <Disclosure title="فهرست تغییرات">
          <List>
            {movers.map((m) => (
              <ListRow
                key={m.asset.id}
                size="sm"
                render={<Link href={`/assets/${m.asset.id}`} />}
                leading={
                  <Avatar
                    size="sm"
                    src={m.asset.icon_url}
                    tone="lemon"
                    fallback={<Coins />}
                  />
                }
                title={m.asset.name}
                trailing={<Delta value={m.changePct} pill />}
                trailingSubtitle={
                  <Amount value={m.priceToman} size="xs" compact />
                }
              />
            ))}
          </List>
        </Disclosure>
        </Section>
      ) : null,

    cashflow: (
      <Section
        title="جریان نقدی امسال"
        action={
          <Button
            size="sm"
            variant="link"
            render={<Link href="/reports/cashflow" />}
            nativeButton={false}
          >
            گزارش
          </Button>
        }
      >
        <Disclosure title="نمودار ماهانه">
        <div className="rounded-card bg-panel p-4">
          <BarChart
            mode="signed"
            aria-label="درآمد منهای هزینه هر ماه امسال"
            data={yearFlow.map((p) => ({
              key: String(p.month),
              label: p.label,
              value: p.income - p.expense,
            }))}
            formatValue={(v) =>
              hidden
                ? "••••"
                : formatMoney(v, { compact: true, signed: true }).text
            }
          />
        </div>
        </Disclosure>
      </Section>
    ),

    quickadd:
      frequent.length > 0 ? (
        <Section title="ثبت سریع">
          <ChipGroup
            aria-label="ثبت‌های پرتکرار"
            value={[]}
            onValueChange={() => {}}
          >
            {frequent.map((p) => {
              const cat =
                categories.find((c) => c.id === p.categoryId)?.name ?? "";
              const wallet =
                p.endpoint.kind === "wallet"
                  ? (wallets.find((w) => w.id === p.endpoint.id)?.name ?? "")
                  : "";
              const text =
                `${p.type === "INCOME" ? "درآمد " : ""}${p.amount} ${cat} ${wallet}`.trim();
              return (
                <Chip
                  key={p.key}
                  value={p.key}
                  onPressedChange={() =>
                    router.push(
                      `/transactions/new?text=${encodeURIComponent(text)}`,
                    )
                  }
                >
                  {cat} · <Amount value={p.amount} compact size="xs" />
                </Chip>
              );
            })}
          </ChipGroup>
        </Section>
      ) : null,
  };

  return (
    <div className="space-y-6 px-(--ds-gutter) pt-1 pb-8">
      {layout.hidden.includes("hero") && <Button variant="link" onClick={() => setPrivacy(!hidden)}>{hidden ? "نمایش مبالغ" : "پنهان کردن مبالغ"}</Button>}
      {layout.order
        .filter((k) => !layout.hidden.includes(k))
        .map((k) => (blocks[k] ? <div key={k}>{blocks[k]}</div> : null))}

      <p className="text-center text-caption text-fg-muted">
        {dataFetchError ? "اتصال به سرور برقرار نشد. اطلاعات ممکن است قدیمی باشد." : !usdRateIsSet ? <Link className="text-accent" href="/manage/rates">برای نمایش دلاری، نرخ دلار را وارد کن</Link> :
          "آخرین ثبت نرخ دلار " + new Date(currencyRates.find(c => c.currency === "USD")!.updated_at).toLocaleString("fa-IR", { dateStyle: "short", timeStyle: "short" })}
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button
          variant="ghost"
          size="sm"
          startIcon={<RefreshCw />}
          loading={refreshing}
          onClick={async () => {
            setRefreshing(true);
            const complete = await refreshAll();
            setRefreshing(false);
            if (complete) toast.success("قیمت‌ها به‌روز شد");
            else toast.warning("به‌روزرسانی کامل نشد. تاریخ قیمت‌ها را بررسی کن.");
          }}
        >
          به‌روزرسانی قیمت‌ها
        </Button>
        <Button
          variant="ghost"
          size="sm"
          startIcon={<Settings />}
          onClick={() => setEditOpen(true)}
        >
          ویرایش خانه
        </Button>
      </div>

      <CapSheet
        categoryId={capFor}
        onOpenChange={(o) => !o && setCapFor(null)}
      />

      <Sheet
        open={wealthOpen}
        onOpenChange={setWealthOpen}
        title="دارایی کل"
        description="سبد سرمایه‌گذاری به‌علاوه‌ی دارایی‌هایی که خارج از سبد هستند. بدهی‌ها کم نشده‌اند. اهداف و درصدها فقط روی سبد حساب می‌شوند."
      >
        <List>
          <ListRow
            chevron={false}
            title="سبد سرمایه‌گذاری"
            subtitle="دارایی‌های سبد و نقد"
            trailing={
              <Amount
                value={toDisplay(stats.totalPortfolioToman)}
                currency={cur}
                size="sm"
                hidden={hidden}
              />
            }
          />
          {stats.outsideGroups.map((g) => (
            <ListRow
              key={g.id}
              chevron={false}
              title={g.name}
              subtitle="خارج از سبد"
              trailing={
                <Amount
                  value={toDisplay(g.valueToman)}
                  currency={cur}
                  size="sm"
                  hidden={hidden}
                />
              }
            />
          ))}
          <ListRow
            chevron={false}
            title="دارایی کل"
            trailing={
              <Amount
                value={toDisplay(stats.totalWealthToman)}
                currency={cur}
                size="md"
                hidden={hidden}
              />
            }
          />
        </List>
        {stats.ignoredAssetsCount > 0 && (
          <p className="mt-3 text-caption text-fg-muted">
            {stats.ignoredAssetsCount.toLocaleString("fa-IR")} دارایی «نادیده» است و در هیچ جمعی
            نیامده.
          </p>
        )}
        <p className="mt-3 text-caption text-fg-muted">
          برای تغییر، در «مدیریت دسته‌بندی‌ها» برای هر دسته‌ی دارایی یکی از سه حالت «سبد»، «فقط
          دارایی کل» یا «نادیده» را انتخاب کن.
        </p>
      </Sheet>

      <Sheet
        open={editOpen}
        onOpenChange={setEditOpen}
        title="ویرایش خانه"
        description="ترتیب و نمایش بخش‌ها. چیزی حذف نمی‌شود؛ فقط پنهان."
      >
        <ul className="divide-y divide-line">
            {layout.order.map((k, i) => {
            const meta = BLOCKS.find((b) => b.key === k)!;
            const visible = !layout.hidden.includes(k);
            return (
              <li key={k} className="flex items-center gap-2 py-2">
                <Switch
                  className="flex-1"
                  label={meta.label}
                  checked={visible}
                  onCheckedChange={(on) =>
                    save({
                      ...layout,
                      hidden: on
                        ? layout.hidden.filter((h) => h !== k)
                        : [...layout.hidden, k],
                    })
                  }
                />
                <IconButton
                  size="sm"
                  aria-label={`بالا بردن ${meta.label}`}
                  icon={<ChevronDown className="rotate-180" />}
                  disabled={i === 0}
                  onClick={() => save(moveBlock(layout, k, -1))}
                />
                <IconButton
                  size="sm"
                  aria-label={`پایین بردن ${meta.label}`}
                  icon={<ChevronDown />}
                  disabled={i === layout.order.length - 1}
                  onClick={() => save(moveBlock(layout, k, 1))}
                />
              </li>
            );
          })}
        </ul>
      </Sheet>
    </div>
  );
}

function MiniStat({
  icon,
  tint,
  label,
  value,
}: {
  icon: ReactNode;
  tint: "mint" | "rose";
  label: string;
  value: ReactNode;
}) {
  return (
    <div className="flex items-center gap-3 rounded-card bg-sunken p-3">
      <Avatar size="sm" tone={tint} fallback={icon} />
      <div className="min-w-0">
        <Text variant="micro" tone="subtle" render={<p />}>
          {label}
        </Text>
        {value}
      </div>
    </div>
  );
}
