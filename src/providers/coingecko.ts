/**
 * Coins: CoinGecko's public API, no key. One request for every coin's
 * price and 24-hour change, at most once a minute; and each coin's last 24
 * hours for its curve, one coin per read and each every ten minutes, so the
 * free API's few calls a minute are never near.
 *
 * A coin trades all day, every day: it has no market hours, and its "day"
 * is the last 24 hours.
 */
import { coinId, defaultName } from '../symbols.ts';
import type { Point } from '../types.ts';
import { changeOf, problemOf, Remembered, thin, type Answer, type Env, type Item } from './common.ts';

export const COINGECKO = 'https://api.coingecko.com/api/v3';
const PRICES_EVERY = 60_000;
const CHART_EVERY = 10 * 60_000;
const BACKOFF = 2 * 60_000;

type Prices = Record<string, Record<string, number>>;
interface Chart {
  prices: [number, number][];
}

const prices = new Remembered<Prices>();
const charts = new Remembered<Point[]>();
export const forgetCoingecko = () => {
  prices.clear();
  charts.clear();
};

/** The currency coins are priced in when the user didn't say: the one of their language's main market. */
export function coinCurrency(choice: string, locale: string): string {
  if (choice && choice !== 'auto') return choice.toLowerCase();
  const l = locale.toLowerCase();
  if (l.startsWith('zh-hant') || l === 'zh-tw') return 'twd';
  if (l.startsWith('zh')) return 'cny';
  if (/^(es|de|fr|it|nl|pt)/.test(l)) return 'eur';
  if (l.startsWith('ja')) return 'jpy';
  if (l === 'en-gb') return 'gbp';
  return 'usd';
}

export async function coingeckoQuotes(items: Item[], vs: string, env: Env): Promise<Answer> {
  const answer: Answer = { quotes: [], problems: [] };
  const ids = new Map<string, Item>();
  for (const it of items) {
    const id = coinId(it.symbol, it.kind);
    if (id) ids.set(id, it);
    else answer.problems.push({ key: it.symbol, provider: 'coingecko', code: 'not-found', detail: `not a coin id: ${it.symbol}` });
  }
  if (!ids.size) return answer;
  const list = [...ids.keys()].sort().join(',');
  const key = `${list}|${vs}`;
  if (prices.due(key, env.now, PRICES_EVERY)) {
    try {
      const url = `${COINGECKO}/simple/price?ids=${encodeURIComponent(list)}&vs_currencies=${vs}&include_24hr_change=true&include_last_updated_at=true`;
      const { data } = await env.http.json<Prices>(url, { ...(env.signal ? { signal: env.signal } : {}) });
      prices.set(key, env.now, data);
    } catch (err) {
      prices.fail(key, env.now, err, BACKOFF);
    }
  }
  const got = prices.value(key);
  // The curve of the coin that has waited longest for one: one request per read at most.
  const stale = [...ids.keys()].filter((id) => charts.due(`${id}|${vs}`, env.now, CHART_EVERY)).sort((a, b) => charts.age(`${b}|${vs}`, env.now) - charts.age(`${a}|${vs}`, env.now))[0];
  if (stale && got) {
    try {
      const { data } = await env.http.json<Chart>(`${COINGECKO}/coins/${encodeURIComponent(stale)}/market_chart?vs_currency=${vs}&days=1`, { ...(env.signal ? { signal: env.signal } : {}) });
      charts.set(`${stale}|${vs}`, env.now, thin((data.prices ?? []).filter((p) => Number.isFinite(p[1])).map(([t, v]) => ({ t, v }))));
    } catch (err) {
      charts.fail(`${stale}|${vs}`, env.now, err, BACKOFF);
    }
  }

  for (const [id, it] of ids) {
    const p = got?.[id];
    const price = p?.[vs];
    if (!p || price === undefined) {
      const err = prices.error(key);
      answer.problems.push(err ? problemOf(err, 'coingecko', it.symbol) : { key: it.symbol, provider: 'coingecko', code: got ? 'not-found' : 'failed', detail: got ? `CoinGecko has no ${id}` : 'no prices yet' });
      continue;
    }
    const pct = p[`${vs}_24h_change`];
    const previous = typeof pct === 'number' && Number.isFinite(pct) ? price / (1 + pct / 100) : undefined;
    const curve = charts.value(`${id}|${vs}`);
    answer.quotes.push({
      key: it.symbol,
      name: it.name || defaultName(it.symbol, 'crypto'),
      kind: 'crypto',
      price,
      ...changeOf(price, previous),
      currency: vs.toUpperCase(),
      asOf: (p.last_updated_at ?? env.now / 1000) * 1000,
      receivedAt: env.now,
      provider: 'coingecko',
      ...(curve?.length ? { curve } : {}),
      span: '24h',
    });
  }
  return answer;
}
