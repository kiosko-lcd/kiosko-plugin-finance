/**
 * Currencies: the European Central Bank's euro reference rates, through
 * Frankfurter (https://frankfurter.dev, no key). The ECB publishes them once
 * per working day, around 16:00 Central European Time: a pair is that day's
 * rate against the working day before, with the last month as its curve. Any
 * pair of the ECB's currencies works (USD/JPY is worked out through the euro).
 *
 * Two requests at most every few hours: the latest rates and the month.
 */
import { zoned } from '../exchanges.ts';
import { currencyPair, ECB_CURRENCIES } from '../symbols.ts';
import type { Point, Rates } from '../types.ts';
import { changeOf, problemOf, Remembered, type Answer, type Env, type Item } from './common.ts';

export const FRANKFURTER = 'https://api.frankfurter.dev/v1';
/** New rates come once a day; asking every two hours catches them the same afternoon (a 304 most times). */
const LATEST_EVERY = 2 * 3_600_000;
const SERIES_EVERY = 6 * 3_600_000;
const BACKOFF = 15 * 60_000;

interface Latest {
  base: string;
  date: string;
  rates: Record<string, number>;
}
interface Series {
  rates: Record<string, Record<string, number>>;
}

const memory = new Remembered<unknown>();
export const forgetEcb = () => memory.clear();

/** When a day's reference rates are from: 16:00 in Frankfurt. */
const fixingTime = (date: string) => {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return zoned('Europe/Berlin', y, m, d, 16 * 60);
};

const dayBefore = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);

async function remembered<T>(env: Env, key: string, url: string, every: number): Promise<T | undefined> {
  if (memory.due(key, env.now, every)) {
    try {
      const { data } = await env.http.json<T>(url, { ...(env.signal ? { signal: env.signal } : {}) });
      memory.set(key, env.now, data);
    } catch (err) {
      memory.fail(key, env.now, err, BACKOFF);
    }
  }
  return memory.value(key) as T | undefined;
}

/** The latest rates, euro based: for the pairs, and for converting a portfolio. */
export async function ecbRates(env: Env): Promise<Rates | undefined> {
  const latest = await remembered<Latest>(env, 'latest', `${FRANKFURTER}/latest?base=EUR`, LATEST_EVERY);
  if (!latest?.rates) return undefined;
  return { date: latest.date, perEuro: { ...latest.rates, EUR: 1 } };
}

export async function ecbQuotes(items: Item[], env: Env): Promise<Answer & { rates?: Rates }> {
  const answer: Answer & { rates?: Rates } = { quotes: [], problems: [] };
  const rates = await ecbRates(env);
  if (rates) answer.rates = rates;
  if (!items.length) return answer;
  if (!rates) {
    const err = memory.error('latest');
    for (const it of items) answer.problems.push(problemOf(err ?? new Error('no rates yet'), 'ecb', it.symbol));
    return answer;
  }
  // The month of every currency at once (a few kilobytes): one request shared by every pair and profile.
  const series = await remembered<Series>(env, `series:${rates.date}`, `${FRANKFURTER}/${dayBefore(rates.date, 35)}..?base=EUR`, SERIES_EVERY);
  const days = Object.keys(series?.rates ?? {}).sort();

  for (const it of items) {
    const pair = currencyPair(it.symbol);
    if (!pair || !ECB_CURRENCIES.has(pair[0]) || !ECB_CURRENCIES.has(pair[1])) {
      answer.problems.push({ key: it.symbol, provider: 'ecb', code: 'not-found', detail: `not a pair of the ECB's currencies: ${it.symbol}` });
      continue;
    }
    const [from, to] = pair;
    const rateOn = (r: Record<string, number> | undefined) => {
      const a = from === 'EUR' ? 1 : r?.[from];
      const b = to === 'EUR' ? 1 : r?.[to];
      return a && b ? b / a : undefined;
    };
    const price = rateOn(rates.perEuro);
    if (price === undefined) {
      answer.problems.push({ key: it.symbol, provider: 'ecb', code: 'not-found', detail: `no rate for ${from}/${to}` });
      continue;
    }
    // The working day before the latest one.
    const before = days.filter((d) => d < rates.date).pop();
    const curve: Point[] = days.map((d) => ({ t: fixingTime(d), v: rateOn(series!.rates[d]) ?? NaN })).filter((p) => Number.isFinite(p.v));
    if (!days.includes(rates.date)) curve.push({ t: fixingTime(rates.date), v: price });
    answer.quotes.push({
      key: it.symbol,
      name: it.name || `${from}/${to}`,
      kind: 'currency',
      price,
      ...changeOf(price, before ? rateOn(series!.rates[before]) : undefined),
      asOf: fixingTime(rates.date),
      provider: 'ecb',
      curve,
      span: 'month',
    });
  }
  return answer;
}
