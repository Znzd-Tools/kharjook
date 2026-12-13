import { formatJalaali, jalaaliFromGregorian } from '@/shared/utils/jalali';

/**
 * TSETMC (Tehran Stock Exchange) fund price provider.
 *
 * Unofficial, undocumented API — field names come from community clients.
 * Every response is validated; a wrong shape throws a clear error so we never
 * save a zero or NaN price.
 *
 *  - `source.fetchKey` is the instrument's InsCode.
 *  - All TSETMC prices are in RIAL. Kharjook stores TOMAN, so we divide by 10.
 *  - The asset value is the CLOSING price (`pClosing`), never the NAV.
 *  - NAV (`pRedTran`) and the bubble % are only logged: `ProviderQuote` has no
 *    place to store extra data.
 *  - The quote carries the trade date (`dEven`) as a Jalali string so the daily
 *    snapshot is saved on the day of the trade, not on "today".
 */

export const TSETMC_BASE_URL = 'https://cdn.tsetmc.com/api';
export const TSETMC_TIMEOUT_MS = 5_000;
const RIAL_PER_TOMAN = 10;

export interface TsetmcSource {
  slug: string;
  /** InsCode of the instrument. */
  fetchKey: string;
}

export interface TsetmcQuote {
  slug: string;
  provider: 'tsetmc';
  priceToman: number;
  fetchedAt: string;
  /** Jalali `YYYY/MM/DD` of the trade (from `dEven`). */
  tradeDate: string;
}

export interface TsetmcFailure {
  slug: string;
  error: string;
}

export interface TsetmcResult {
  quotes: TsetmcQuote[];
  failures: TsetmcFailure[];
}

async function getJson(path: string): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TSETMC_TIMEOUT_MS);
  try {
    const response = await fetch(`${TSETMC_BASE_URL}/${path}`, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
      headers: { accept: 'application/json' },
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} ${response.statusText}`.trim());
    }
    const text = await response.text();
    try {
      return JSON.parse(text) as unknown;
    } catch {
      throw new Error(`non-JSON response: ${text.slice(0, 120)}`);
    }
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(`timeout after ${TSETMC_TIMEOUT_MS} ms`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function positiveNumber(value: unknown): number | null {
  const n = typeof value === 'string' && value.trim() === '' ? NaN : Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** `20261213` (or the number) → Jalali `YYYY/MM/DD`; null when invalid. */
export function tradeDateToJalali(dEven: unknown): string | null {
  const text = String(dEven ?? '');
  if (!/^\d{8}$/.test(text)) return null;
  const gy = Number(text.slice(0, 4));
  const gm = Number(text.slice(4, 6));
  const gd = Number(text.slice(6, 8));
  if (gm < 1 || gm > 12 || gd < 1 || gd > 31) return null;
  const check = new Date(Date.UTC(gy, gm - 1, gd));
  if (check.getUTCMonth() !== gm - 1 || check.getUTCDate() !== gd) return null;
  return formatJalaali(jalaaliFromGregorian(gy, gm, gd));
}

/** Validates `GetClosingPriceInfo`; returns closing price (rial) and Jalali date. */
export function parseClosingPriceInfo(
  payload: unknown,
  insCode: string
): { pClosingRial: number; tradeDate: string } {
  const info = asRecord(asRecord(payload)?.closingPriceInfo);
  if (!info) {
    throw new Error(`unexpected response for ${insCode}: closingPriceInfo is missing`);
  }
  const pClosing = positiveNumber(info.pClosing);
  if (pClosing === null) {
    throw new Error(`unexpected response for ${insCode}: pClosing is not a positive number`);
  }
  const tradeDate = tradeDateToJalali(info.dEven);
  if (!tradeDate) {
    throw new Error(`unexpected response for ${insCode}: dEven is not a valid YYYYMMDD date`);
  }
  return { pClosingRial: pClosing, tradeDate };
}

/** NAV per unit (rial) from `GetETFByInsCode`; null when absent or invalid. */
export function parseNav(payload: unknown): number | null {
  return positiveNumber(asRecord(asRecord(payload)?.etf)?.pRedTran);
}

async function fetchOne(source: TsetmcSource): Promise<TsetmcQuote> {
  const insCode = source.fetchKey.trim();
  if (!/^\d+$/.test(insCode)) {
    throw new Error(`fetch key "${source.fetchKey}" is not a numeric InsCode`);
  }

  // NAV is optional: its failure must not block the closing price.
  const [closingRes, navRes] = await Promise.allSettled([
    getJson(`ClosingPrice/GetClosingPriceInfo/${insCode}`),
    getJson(`Fund/GetETFByInsCode/${insCode}`),
  ]);
  if (closingRes.status === 'rejected') throw closingRes.reason;

  const { pClosingRial, tradeDate } = parseClosingPriceInfo(closingRes.value, insCode);
  const navRial = navRes.status === 'fulfilled' ? parseNav(navRes.value) : null;

  if (navRial !== null) {
    const bubble = ((pClosingRial - navRial) / navRial) * 100;
    console.info(
      `tsetmc ${source.slug}: close=${pClosingRial / RIAL_PER_TOMAN} nav=${navRial / RIAL_PER_TOMAN} toman bubble=${bubble.toFixed(2)}% date=${tradeDate}`
    );
  } else {
    console.info(`tsetmc ${source.slug}: close=${pClosingRial / RIAL_PER_TOMAN} toman, NAV not available, date=${tradeDate}`);
  }

  return {
    slug: source.slug,
    provider: 'tsetmc',
    priceToman: pClosingRial / RIAL_PER_TOMAN,
    fetchedAt: new Date().toISOString(),
    tradeDate,
  };
}

/** One failed source never stops the others. */
export async function fetchTsetmcQuotes(sources: TsetmcSource[]): Promise<TsetmcResult> {
  const unique = Array.from(new Map(sources.map((s) => [s.slug, s])).values());
  const settled = await Promise.allSettled(unique.map(fetchOne));

  const quotes: TsetmcQuote[] = [];
  const failures: TsetmcFailure[] = [];
  settled.forEach((result, i) => {
    if (result.status === 'fulfilled') {
      quotes.push(result.value);
      return;
    }
    const error = result.reason instanceof Error ? result.reason.message : String(result.reason);
    console.warn(`tsetmc ${unique[i].slug}: ${error}`);
    failures.push({ slug: unique[i].slug, error });
  });
  return { quotes, failures };
}
