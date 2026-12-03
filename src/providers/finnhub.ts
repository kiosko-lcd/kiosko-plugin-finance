/**
 * Stocks from Finnhub (https://finnhub.io), with the user's free key: 60
 * calls a minute, quotes of US stocks (other exchanges and indices need a
 * paid plan). The free plan has no intraday candles, so the day's curve is
 * drawn from the quotes Kiosko itself saw since the market opened (or since
 * Kiosko started): it fills in as the day goes on.
 *
 * A quote per symbol every minute while its market is open, every 15 when
 * it isn't.
 */
import { exchangeById, exchangeOf, localDate, marketState } from '../exchanges.ts';
import { defaultName } from '../symbols.ts';
import type { Point, Quote } from '../types.ts';
import { changeOf, num, problemOf, Remembered, type Answer, type Env, type Item } from './common.ts';

export const FINNHUB = 'https://finnhub.io/api/v1';
const OPEN_EVERY = 60_000;
const CLOSED_EVERY = 15 * 60_000;
const BACKOFF = 5 * 60_000;
const PER_READ = 20;

/** Finnhub's quote: current, change, percent change, high, low, open, previous close, time (s). */
export interface FinnhubQuote {
  c?: number;
  d?: number | null;
  dp?: number | null;
  h?: number;
  l?: number;
  o?: number;
  pc?: number;
  t?: number;
  error?: string;
}

const memory = new Remembered<Quote>();
/** The day's prices seen, by symbol: the curve the free plan doesn't give. */
const seen = new Map<string, { day: string; points: Point[] }>();
export const forgetFinnhub = () => {
  memory.clear();
  seen.clear();
};

/** One Finnhub quote as Kiosko's (exported for the tests). Finnhub answers an unknown symbol with zeros. */
export function finnhubQuote(it: Item, q: FinnhubQuote, now: number): Quote | null {
  const price = num(q.c);
  if (price === undefined || (price === 0 && !q.t)) return null;
  const ex = exchangeOf(it.symbol);
  const known = ex ? exchangeById(ex) : undefined;
  return {
    key: it.symbol,
    name: it.name || defaultName(it.symbol, it.kind),
    kind: it.kind,
    price,
    ...changeOf(price, num(q.pc)),
    // Finnhub doesn't say the currency; its free plan is US stocks, in dollars.
    ...(ex === 'nyse' && it.kind !== 'index' ? { currency: 'USD' } : {}),
    asOf: (q.t ?? now / 1000) * 1000,
    receivedAt: now,
    provider: 'finnhub',
    span: 'day',
    ...(known ? { market: marketState(known, now) } : {}),
  };
}

function remember(q: Quote): void {
  const known = q.market?.exchange ? exchangeById(q.market.exchange) : undefined;
  const day = known ? localDate(known, q.asOf) : new Date(q.asOf).toISOString().slice(0, 10);
  const s = seen.get(q.key);
  const points = s && s.day === day ? s.points : [];
  if (!points.length || points[points.length - 1]!.t < q.asOf) points.push({ t: q.asOf, v: q.price });
  if (points.length > 400) points.splice(0, points.length - 400);
  seen.set(q.key, { day, points });
}

export async function finnhubQuotes(items: Item[], key: string, env: Env): Promise<Answer> {
  const answer: Answer = { quotes: [], problems: [] };
  if (!key) {
    for (const it of items) answer.problems.push({ key: it.symbol, provider: 'finnhub', code: 'no-key' });
    return answer;
  }
  const due = items
    .filter((it) => memory.due(it.symbol, env.now, memory.value(it.symbol)?.market?.phase === 'closed' ? CLOSED_EVERY : OPEN_EVERY))
    .sort((a, b) => memory.age(b.symbol, env.now) - memory.age(a.symbol, env.now))
    .slice(0, PER_READ);
  for (const it of due) {
    try {
      const { data } = await env.http.json<FinnhubQuote>(`${FINNHUB}/quote?symbol=${encodeURIComponent(it.symbol)}&token=${encodeURIComponent(key)}`, { ...(env.signal ? { signal: env.signal } : {}) });
      const q = data.error ? null : finnhubQuote(it, data, env.now);
      if (q) {
        memory.set(it.symbol, env.now, q);
        remember(q);
      } else memory.fail(it.symbol, env.now, Object.assign(new Error(data.error ?? 'no such symbol'), { notFound: !data.error }), CLOSED_EVERY);
    } catch (err) {
      memory.fail(it.symbol, env.now, err, BACKOFF);
    }
  }
  for (const it of items) {
    const q = memory.value(it.symbol);
    if (q) {
      const known = q.market?.exchange ? exchangeById(q.market.exchange) : undefined;
      const curve = seen.get(it.symbol)?.points;
      answer.quotes.push({ ...q, ...(known ? { market: marketState(known, env.now) } : {}), ...(curve && curve.length > 1 ? { curve: [...curve] } : {}) });
      continue;
    }
    const err = memory.error(it.symbol) as (Error & { notFound?: boolean }) | undefined;
    if (err) answer.problems.push(err.notFound ? { key: it.symbol, provider: 'finnhub', code: 'not-found', detail: err.message } : problemOf(err, 'finnhub', it.symbol));
  }
  return answer;
}
