'use client';

/**
 * Payment rows for Home and برنامه: one item, or the installments of one
 * provider on one day. A tap on the row opens its options; the button pays.
 */
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import {
  ActionSheet,
  Amount,
  AmountField,
  Avatar,
  Badge,
  Button,
  DateField,
  Field,
  List,
  ListRow,
  PickerField,
  PickerSheet,
  Sheet,
} from '@/design-system';
import { CreditCard, FileText, Landmark, Zap } from '@/design-system/icons';
import { useData } from '@/features/portfolio/PortfolioProvider';
import { dayLabel } from '@/features/dashboard/utils/hero-trend';
import { formatJalaali, todayJalaali } from '@/shared/utils/jalali';
import type { Payments } from '../hooks/use-payments';
import { installmentsLeftLabel, titleInGroup, type PaymentEntry } from '../utils/payment-list';
import { daysLeftLabel, type TimelineItem } from '../utils/timeline';
import { DeadlineAmount } from './DeadlineAmount';

const KIND_META = {
  check: { icon: <FileText />, tone: 'peach' as const, hub: '/deadlines/checks' },
  installment: { icon: <Landmark />, tone: 'sky' as const, hub: '/deadlines/loans' },
  subscription: { icon: <Zap />, tone: 'lemon' as const, hub: '/deadlines/subscriptions' },
};

type Group = Extract<PaymentEntry, { type: 'group' }>;

export interface PaymentRowsProps {
  entries: PaymentEntry[];
  payments: Payments;
  /** Say when it is due (Home). Off when the day is a header above (برنامه). */
  showDue?: boolean;
}

export function PaymentRows({ entries, payments, showDue = false }: PaymentRowsProps) {
  const [menuFor, setMenuFor] = useState<TimelineItem | null>(null);
  const [openGroup, setOpenGroup] = useState<Group | null>(null);
  const { walletFor, walletName, shortage, toToman, pay, busyKey } = payments;

  const lack = (items: TimelineItem[]) => items.reduce((s, i) => s + (shortage.get(i.key) ?? 0), 0);
  const line = (items: TimelineItem[], extra: string | null) => {
    const first = items[0]!;
    const wallets = [...new Set(items.map((i) => walletName(walletFor(i))))];
    const wallet = wallets.length === 1 ? wallets[0] : null;
    const missing = lack(items);
    const text = [showDue ? null : wallet, extra].filter(Boolean).join(' · ');
    return (
      <>
        {(showDue || text) && (
          <span className="truncate text-caption text-fg-subtle">
            {showDue && <span className={first.daysLeft < 0 ? 'text-negative-ink' : undefined}>{daysLeftLabel(first.daysLeft)}</span>}
            {showDue && text ? ' · ' : ''}
            {text}
          </span>
        )}
        {missing > 0 && (
          <span className="flex items-baseline gap-1 truncate text-caption text-warning-ink">
            {showDue && wallet} <Amount value={missing} size="xs" short tone="inherit" /> کم دارد
          </span>
        )}
      </>
    );
  };

  return (
    <>
      <List>
        {entries.map((entry) => {
          if (entry.type === 'group') {
            const lasts = entry.items.filter((i) => i.installmentsLeft === 1).length;
            const count = `${entry.items.length.toLocaleString('fa-IR')} قسط`;
            return (
              <PaymentRow
                key={entry.key}
                icon={<Avatar tone="lilac" fallback={<CreditCard />} />}
                title={entry.title}
                openLabel={`قسط‌های ${entry.title}`}
                onOpen={() => setOpenGroup(entry)}
                badge={lasts > 0 ? <Badge tone="positive">{lasts === entry.items.length ? 'قسط آخر' : `${lasts.toLocaleString('fa-IR')} قسط آخر`}</Badge> : null}
                details={line(entry.items, count)}
                amount={<Amount value={entry.items.reduce((s, i) => s + toToman(i), 0)} size="sm" short />}
                button={
                  <Button size="sm" variant="soft" aria-label={`پرداخت همه ${entry.title}`} loading={busyKey === entry.key} onClick={() => setOpenGroup(entry)}>
                    پرداخت همه
                  </Button>
                }
              />
            );
          }
          const { item } = entry;
          const last = item.installmentsLeft === 1;
          const extra = [item.partial ? 'بخشی پرداخت شده' : null, last ? null : installmentsLeftLabel(item.installmentsLeft)].filter(Boolean).join(' · ');
          return (
            <PaymentRow
              key={entry.key}
              icon={<Avatar tone={KIND_META[item.kind].tone} fallback={KIND_META[item.kind].icon} />}
              title={item.title}
              badge={last ? <Badge tone="positive">قسط آخر</Badge> : null}
              openLabel={`گزینه‌های ${item.title}`}
              onOpen={() => setMenuFor(item)}
              details={line([item], extra)}
              amount={<ItemAmount item={item} />}
              button={
                <Button
                  size="sm"
                  variant="soft"
                  loading={busyKey === item.key}
                  aria-label={`پرداخت ${item.title}`}
                  onClick={() => void pay(item, walletFor(item))}
                >
                  پرداخت
                </Button>
              }
            />
          );
        })}
      </List>
      <PaymentMenu item={menuFor} onClose={() => setMenuFor(null)} payments={payments} />
      <GroupSheet group={openGroup} onClose={() => setOpenGroup(null)} payments={payments} />
    </>
  );
}

function PaymentRow({
  icon,
  title,
  badge,
  openLabel,
  onOpen,
  details,
  amount,
  button,
}: {
  icon: ReactNode;
  title: string;
  badge?: ReactNode;
  openLabel: string;
  onOpen: () => void;
  details: ReactNode;
  amount: ReactNode;
  button: ReactNode;
}) {
  return (
    <li>
      <div className="flex items-center gap-3 px-4 py-3">
        <button type="button" aria-label={openLabel} onClick={onOpen} className="ds-focus flex min-w-0 flex-1 items-center gap-3 rounded-control text-start">
          {icon}
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="flex min-w-0 items-center gap-1.5">
              <span className="truncate text-callout font-medium text-fg">{title}</span>
              {badge}
            </span>
            {details}
          </span>
        </button>
        {amount}
        {button}
      </div>
    </li>
  );
}

function ItemAmount({ item }: { item: TimelineItem }) {
  const { assets } = useData();
  if (!item.assetId) return <DeadlineAmount value={item.amount} currency={item.currency} short />;
  return (
    <span className="tabular text-callout">
      {item.amount.toLocaleString('fa-IR', { maximumFractionDigits: 6 })} {assets.find((a) => a.id === item.assetId)?.unit}
    </span>
  );
}

/** Every installment of the group, then one button for all. */
function GroupSheet({ group, onClose, payments }: { group: Group | null; onClose: () => void; payments: Payments }) {
  const { walletFor, walletName, toToman, payAll, busyKey } = payments;
  // Keep the last group while the sheet slides out.
  const [shown, setShown] = useState(group);
  if (group && group !== shown) setShown(group);
  if (!shown) return null;
  const wallets = [...new Set(shown.items.map((i) => walletName(walletFor(i))).filter(Boolean))];
  return (
    <Sheet
      open={group !== null}
      onOpenChange={(o) => !o && onClose()}
      title={shown.title}
      description={[dayLabel(shown.items[0]!.due), wallets.join('، ')].filter(Boolean).join(' · ')}
      footer={
        <Button
          fullWidth
          size="lg"
          loading={busyKey === shown.key}
          onClick={async () => {
            await payAll(shown.key, shown.title, shown.items, walletFor);
            onClose();
          }}
        >
          پرداخت همه
        </Button>
      }
    >
      <div className="space-y-4">
        <Amount value={shown.items.reduce((s, i) => s + toToman(i), 0)} size="lg" compact />
        <List>
          {shown.items.map((i) => (
            <ListRow
              key={i.key}
              leading={<Avatar size="sm" tone="sky" fallback={<Landmark />} />}
              title={titleInGroup(i.title)}
              subtitle={i.installmentsLeft === 1 ? <Badge tone="positive">قسط آخر</Badge> : installmentsLeftLabel(i.installmentsLeft)}
              trailing={<DeadlineAmount value={i.amount} currency={i.currency} short />}
            />
          ))}
        </List>
      </div>
    </Sheet>
  );
}

/** Less common ways to pay one item: other wallet, other day, part of it. */
function PaymentMenu({ item, onClose, payments }: { item: TimelineItem | null; onClose: () => void; payments: Payments }) {
  const router = useRouter();
  const { wallets } = useData();
  const { walletFor, walletName, pay } = payments;
  const [walletPickFor, setWalletPickFor] = useState<TimelineItem | null>(null);
  const [formFor, setFormFor] = useState<TimelineItem | null>(null);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState('');
  const [wallet, setWallet] = useState<string | null>(null);
  const canSplit = formFor?.kind === 'installment';
  const tooMuch = !!formFor && Number(amount) > formFor.amount;

  return (
    <>
      <ActionSheet
        open={item !== null}
        onOpenChange={(o) => !o && onClose()}
        title={item?.title}
        actions={
          item
            ? [
                {
                  key: 'full',
                  label: item.assetId ? 'پرداخت کامل' : `پرداخت از ${walletName(walletFor(item)) ?? '—'}`,
                  onSelect: () => void pay(item, walletFor(item)),
                },
                ...(item.assetId ? [] : [{ key: 'other', label: 'پرداخت از کیف پول دیگر…', onSelect: () => setWalletPickFor(item) }]),
                {
                  key: 'custom',
                  label: item.kind === 'installment' ? 'مبلغ یا تاریخ دیگر…' : 'تاریخ دیگر…',
                  onSelect: () => {
                    setAmount(String(item.amount));
                    setDate(formatJalaali(todayJalaali()));
                    setWallet(walletFor(item));
                    setFormFor(item);
                  },
                },
                { key: 'details', label: 'جزئیات و ویرایش', onSelect: () => router.push(KIND_META[item.kind].hub) },
              ]
            : []
        }
      />

      <PickerSheet
        open={walletPickFor !== null}
        onOpenChange={(o) => !o && setWalletPickFor(null)}
        title="پرداخت از"
        options={wallets.map((w) => ({ value: w.id, label: w.name, description: w.currency }))}
        value={null}
        onValueChange={(id) => {
          const target = walletPickFor;
          setWalletPickFor(null);
          if (target) void pay(target, id);
        }}
      />

      <Sheet
        open={formFor !== null}
        onOpenChange={(o) => !o && setFormFor(null)}
        title={`پرداخت ${formFor?.title ?? ''}`}
        footer={
          <Button
            fullWidth
            size="lg"
            disabled={!(Number(amount) > 0) || tooMuch}
            onClick={() => {
              const target = formFor;
              setFormFor(null);
              if (target) void pay(target, wallet, canSplit ? Number(amount) : undefined, date);
            }}
          >
            ثبت پرداخت
          </Button>
        }
      >
        <div className="space-y-4">
          {canSplit && (
            <Field label="مبلغ" error={tooMuch ? 'بیشتر از باقی‌مانده است' : undefined}>
              <AmountField value={amount} onValueChange={setAmount} autoFocus />
            </Field>
          )}
          {formFor && !formFor.assetId && (
            <Field label="از کیف پول">
              <PickerField title="کیف پول" options={wallets.map((w) => ({ value: w.id, label: w.name }))} value={wallet} onValueChange={setWallet} />
            </Field>
          )}
          <Field label="روز پرداخت">
            <DateField value={date} onValueChange={setDate} />
          </Field>
        </div>
      </Sheet>
    </>
  );
}
