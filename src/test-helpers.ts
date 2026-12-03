/** An HTTP client that answers with the recorded fixtures and counts what it was asked. */
import { readFileSync } from 'node:fs';
import { HttpError, type HttpClient } from '@kiosko/sdk';
import { forgetCoingecko } from './providers/coingecko.ts';
import type { Item } from './providers/common.ts';
import { forgetEcb } from './providers/ecb.ts';
import { forgetFinnhub } from './providers/finnhub.ts';
import { forgetTwelve } from './providers/twelvedata.ts';
import { forgetYahoo } from './providers/yahoo.ts';
import { kindOf } from './symbols.ts';
import type { WatchItem } from './types.ts';

export const fixture = <T = any>(path: string): T => JSON.parse(readFileSync(new URL(`./fixtures/${path}`, import.meta.url), 'utf8')) as T;

type Route = [RegExp, unknown | ((url: string) => unknown)];

export function fakeHttp(routes: Route[]): HttpClient & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    async json<T>(url: string) {
      calls.push(url);
      for (const [re, body] of routes) {
        if (!re.test(url)) continue;
        const b = typeof body === 'function' ? (body as (u: string) => unknown)(url) : body;
        if (b instanceof Error) throw b;
        return { data: b as T, status: 200, fresh: true, headers: new Headers() };
      }
      throw new HttpError(`HTTP 404 from ${new URL(url).host}`, { status: 404, url });
    },
    async text() {
      throw new Error('not used');
    },
    resting: () => undefined,
  };
}

/** The recorded answers of the three keyless providers. */
export const KEYLESS: Route[] = [
  [/frankfurter\.dev\/v1\/latest/, fixture('frankfurter/latest-eur.json')],
  [/frankfurter\.dev\/v1\/\d{4}-\d{2}-\d{2}\.\./, fixture('frankfurter/series-eur.json')],
  [/coingecko\.com\/api\/v3\/simple\/price/, fixture('coingecko/simple-price.json')],
  [/coingecko\.com\/api\/v3\/coins\/bitcoin\/market_chart/, fixture('coingecko/chart-bitcoin-eur-1d.json')],
  [/finance\/chart\/SAN\.MC/, fixture('yahoo/chart-san-mc.json')],
  [/finance\/chart\/%5EGSPC/, fixture('yahoo/chart-gspc.json')],
  [/finance\/chart\/AAPL/, fixture('yahoo/chart-aapl.json')],
  [/finance\/chart\/%5EIBEX/, fixture('yahoo/chart-ibex.json')],
];

/** Every provider's memory emptied: each test starts as if Kiosko had just started. */
export function forgetAll(): void {
  forgetEcb();
  forgetCoingecko();
  forgetYahoo();
  forgetTwelve();
  forgetFinnhub();
}

export function line(symbol: string, extra: Partial<WatchItem> = {}): WatchItem {
  return { symbol, name: '', kind: 'auto', priceAbove: 0, priceBelow: 0, moveWarn: 0, moveAlert: 0, ...extra };
}
export const item = (symbol: string, extra: Partial<WatchItem> = {}): Item => {
  const w = line(symbol, extra);
  return { ...w, kind: kindOf(w) };
};
