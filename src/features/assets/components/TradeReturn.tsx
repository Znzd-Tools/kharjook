import { Amount, Delta, Disclosure, Text } from '@/design-system';
import { toPersianDigits } from '@/shared/utils/format-display-number';
import { annualized, type TradePerformance } from '../utils/trade-performance';

const currencies = ['TOMAN', 'USD'] as const;

function Returns({ values }: { values: TradePerformance['result'] }) {
  return currencies.map((currency) => {
    const row = values[currency];
    return (
      <div key={currency} className="flex flex-wrap items-center justify-between gap-1">
        {row ? (
          <>
            <Amount value={row.value} currency={currency} size="sm" compact signed tone="auto" />
            <Delta value={row.percent} pill />
          </>
        ) : (
          <Text variant="caption" tone="subtle">
            {currency === 'USD' ? 'بازده دلاری' : 'بازده تومانی'} نامشخص
          </Text>
        )}
      </div>
    );
  });
}

export function TradeReturn({ trade }: { trade?: TradePerformance }) {
  if (!trade) return null;
  const { days, result, holding, sale, partial } = trade;
  return (
    <li className="px-4">
      <div className="space-y-1.5 py-3">
        <div className="flex flex-wrap items-center justify-between gap-1 text-caption text-fg-muted">
          <span>{sale ? 'سود و زیان محقق‌شده' : 'بازده فرضی نگهداری کل خرید'}</span>
          {days !== null && days >= 0 && (
            <span>{days === 0 ? 'امروز' : toPersianDigits(String(days)) + ' روز پیش'}</span>
          )}
        </div>
        <Returns values={result} />
        {partial && (
          <Text variant="caption" tone="warning">
            {result.TOMAN ? 'فقط برای موجودی قابل محاسبه در زمان فروش' : 'موجودی پیش از فروش ثبت نشده است.'}
          </Text>
        )}
        {sale && (holding.TOMAN || holding.USD) && (
          <Disclosure title="اگر نمی‌فروختم؟">
            <div className="space-y-1.5">
              <Text variant="caption" tone="subtle">ارزش فعلی مقدار فروخته‌شده منهای مبلغ فروش</Text>
              <Returns values={holding} />
            </div>
          </Disclosure>
        )}
        {!sale && days !== null && days >= 30 && (holding.TOMAN || holding.USD) && (
          <Disclosure title="بازده سالانه‌شده">
            {currencies.map((currency) => {
              const row = holding[currency];
              const rate = row && annualized(row.percent, days);
              return rate !== null && (
                <div key={currency} className="flex flex-wrap justify-between gap-1 text-caption text-fg-muted">
                  {currency === 'USD' ? 'دلاری' : 'تومانی'}
                  <Delta value={rate} />
                </div>
              );
            })}
          </Disclosure>
        )}
      </div>
    </li>
  );
}
