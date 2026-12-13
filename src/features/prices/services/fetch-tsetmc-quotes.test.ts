import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  fetchTsetmcQuotes,
  parseClosingPriceInfo,
  tradeDateToJalali,
} from '@/features/prices/services/fetch-tsetmc-quotes';
import closingFixture from './__fixtures__/tsetmc-closing.json';
import etfFixture from './__fixtures__/tsetmc-etf.json';

type Route = (url: string, init?: RequestInit) => Promise<Response> | Response;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function stubFetch(route: Route) {
  const mock = vi.fn((url: string | URL | Request, init?: RequestInit) =>
    Promise.resolve(route(String(url), init))
  );
  vi.stubGlobal('fetch', mock);
  return mock;
}

const withClosing = (pClosing: unknown, dEven: unknown = 20261213) => ({
  closingPriceInfo: { ...closingFixture.closingPriceInfo, pClosing, dEven },
});

const SOURCE = { slug: 'tsetmc.testetf', fetchKey: '11111111111111111' };

beforeEach(() => {
  vi.spyOn(console, 'info').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('fetchTsetmcQuotes', () => {
  it('returns the closing price with the trade date and logs NAV and bubble', async () => {
    const fetchMock = stubFetch((url) =>
      url.includes('GetClosingPriceInfo') ? json(closingFixture) : json(etfFixture)
    );

    const { quotes, failures } = await fetchTsetmcQuotes([SOURCE]);

    expect(failures).toEqual([]);
    expect(quotes).toHaveLength(1);
    expect(quotes[0]).toMatchObject({
      slug: 'tsetmc.testetf',
      provider: 'tsetmc',
      tradeDate: '1405/09/22',
    });
    expect(fetchMock).toHaveBeenCalledWith(
      'https://cdn.tsetmc.com/api/ClosingPrice/GetClosingPriceInfo/11111111111111111',
      expect.objectContaining({
        headers: { accept: 'application/json' },
        signal: expect.any(AbortSignal),
      })
    );
    // bubble = (123450 - 120000) / 120000 * 100 = 2.875 → "2.88" (or "2.87")
    expect(console.info).toHaveBeenCalledWith(expect.stringMatching(/bubble=2\.8[78]%/));
  });

  it('converts rial to toman (divides by 10) and uses pClosing, not NAV or last trade', async () => {
    stubFetch((url) =>
      url.includes('GetClosingPriceInfo') ? json(closingFixture) : json(etfFixture)
    );
    const { quotes } = await fetchTsetmcQuotes([SOURCE]);
    expect(quotes[0].priceToman).toBe(12345); // 123450 rial, not 12000 (NAV) or 12300 (pDrCotVal)
  });

  it('still saves the price when NAV is missing', async () => {
    stubFetch((url) =>
      url.includes('GetClosingPriceInfo') ? json(closingFixture) : json({ etf: {} })
    );
    const { quotes, failures } = await fetchTsetmcQuotes([SOURCE]);
    expect(failures).toEqual([]);
    expect(quotes[0].priceToman).toBe(12345);
    expect(console.info).toHaveBeenCalledWith(expect.stringContaining('NAV not available'));
  });

  it('still saves the price when the NAV endpoint fails', async () => {
    stubFetch((url) =>
      url.includes('GetClosingPriceInfo') ? json(closingFixture) : json({}, 500)
    );
    const { quotes, failures } = await fetchTsetmcQuotes([SOURCE]);
    expect(failures).toEqual([]);
    expect(quotes).toHaveLength(1);
  });

  it('reports an HTTP error as a failure', async () => {
    stubFetch(() => new Response('blocked', { status: 403, statusText: 'Forbidden' }));
    const { quotes, failures } = await fetchTsetmcQuotes([SOURCE]);
    expect(quotes).toEqual([]);
    expect(failures).toEqual([{ slug: SOURCE.slug, error: 'HTTP 403 Forbidden' }]);
    expect(console.warn).toHaveBeenCalled();
  });

  it('aborts after 5 s and reports a timeout', async () => {
    vi.useFakeTimers();
    stubFetch(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const err = new Error('aborted');
            err.name = 'AbortError';
            reject(err);
          });
        })
    );
    const pending = fetchTsetmcQuotes([SOURCE]);
    await vi.advanceTimersByTimeAsync(5_000);
    const { quotes, failures } = await pending;
    expect(quotes).toEqual([]);
    expect(failures[0].error).toBe('timeout after 5000 ms');
  });

  it.each([
    ['empty object', {}],
    ['pClosing is zero', withClosing(0)],
    ['pClosing is NaN text', withClosing('abc')],
    ['pClosing is empty text', withClosing('')],
    ['dEven is not a date', withClosing(100, 'x')],
    ['dEven is an impossible date', withClosing(100, 20261340)],
  ])('throws a clear error and saves nothing when the shape is wrong: %s', async (_name, body) => {
    stubFetch(() => json(body));
    const { quotes, failures } = await fetchTsetmcQuotes([SOURCE]);
    expect(quotes).toEqual([]);
    expect(failures[0].error).toMatch(/unexpected response for 11111111111111111/);
  });

  it('reports non-JSON bodies as a failure', async () => {
    stubFetch(() => new Response('<html>blocked</html>', { status: 200 }));
    const { quotes, failures } = await fetchTsetmcQuotes([SOURCE]);
    expect(quotes).toEqual([]);
    expect(failures[0].error).toMatch(/non-JSON response/);
  });

  it('rejects a fetch key that is not an InsCode without calling the network', async () => {
    const fetchMock = stubFetch(() => json(closingFixture));
    const { failures } = await fetchTsetmcQuotes([{ slug: 'tsetmc.bad', fetchKey: 'FOOLAD' }]);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(failures[0].error).toMatch(/not a numeric InsCode/);
  });

  it('keeps the good assets when one asset fails', async () => {
    stubFetch((url) => {
      if (url.includes('/22222222222222222')) return json({}, 500);
      return url.includes('GetClosingPriceInfo') ? json(closingFixture) : json(etfFixture);
    });
    const { quotes, failures } = await fetchTsetmcQuotes([
      { slug: 'tsetmc.a', fetchKey: '11111111111111111' },
      { slug: 'tsetmc.b', fetchKey: '22222222222222222' },
      { slug: 'tsetmc.c', fetchKey: '33333333333333333' },
    ]);
    expect(quotes.map((q) => q.slug)).toEqual(['tsetmc.a', 'tsetmc.c']);
    expect(failures.map((f) => f.slug)).toEqual(['tsetmc.b']);
  });
});

describe('helpers', () => {
  it('converts dEven to a Jalali date', () => {
    expect(tradeDateToJalali(20261213)).toBe('1405/09/22');
    expect(tradeDateToJalali('20260321')).toBe('1405/01/01');
    expect(tradeDateToJalali(2026)).toBeNull();
  });

  it('parseClosingPriceInfo returns rial price and Jalali date', () => {
    expect(parseClosingPriceInfo(closingFixture, '1')).toEqual({
      pClosingRial: 123450,
      tradeDate: '1405/09/22',
    });
  });
});
