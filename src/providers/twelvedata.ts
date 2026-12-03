/**
 * Stocks and indices from Twelve Data (https://twelvedata.com), with the
 * user's free key: 800 credits a day and 8 a minute, one credit per symbol
 * asked. So quotes come every 2 minutes per symbol at best, slower the more
 * symbols there are (never past the day's budget), every hour with the
 * market closed; and each symbol's curve of the day, one per read and each
 * every half hour while its market is open. What the free plan covers (and
 * how late) depends on the exchange: see Twelve Data's coverage.
 */
import { exchangeById, exchangeOf, marketState, zoned } from '../exchanges.ts';
import { defaultName } from '../symbols.ts';
import type { MarketState, Point, Quote } from '../types.ts';
import { changeOf, num, problemOf, Remembered, thin, type Answer, type Env, type Item } from './common.ts';

export const TWELVE = 'https://api.twelvedata.com';
const DAY_CREDITS = 800;
const MINUTE_CREDITS = 8;
const CURVE_EVERY = 30 * 60_000;
const CLOSED_EVERY = 60 * 60_000;
const BACKOFF = 10 * 60_000;

export interface TwelveQuote {
  symbol?: string;
  name?: string;
  exchange?: string;
  currency?: string;
  timestamp?: number;
  close?: string;
  previous_close?: string;
  is_market_open?: boolean;
  type?: string;
  code?: number;
  message?: string;
  status?: string;
}
export interface TwelveSeries {
  meta?: { symbol?: string; exchange_timezone?: string };
  values?: { datetime: string; close: string }[];
  code?: number;
  message?: string;
  status?: string;
}

const quotes = new Remembered<Quote>();
const curves = new Remembered<Point[]>();
/** Credits spent: by day (the provider's, UTC) and by minute. */
const spent = { day: '', dayCount: 0, minute: 0, minuteCount: 0 };
export const forgetTwelve = () => {
  quotes.clear();
  curves.clear();
  Object.assign(spent, { day: '', dayCount: 0, minute: 0, minuteCount: 0 });
};

function credits(now: number): { left: number } {
  const day = new Date(now).toISOString().slice(0, 10);
  if (spent.day !== day) Object.assign(spent, { day, dayCount: 0 });
  const minute = Math.floor(now / 60_000);
  if (spent.minute !== minute) Object.assign(spent, { minute, minuteCount: 0 });
  return { left: Math.min(DAY_CREDITS - spent.dayCount, MINUTE_CREDITS - spent.minuteCount) };
}
function spend(n: number): void {
  spent.dayCount += n;
  spent.minuteCount += n;
}

/** How often each symbol's quote may come so the day's credits last the day: 2 minutes at best. */
export function quoteEvery(symbols: number): number {
  // Curves take some credits too: plan quotes for 600 of the 800.
  return Math.max(2 * 60_000, Math.ceil((symbols * 86_400_000) / 600));
}

function marketOf(symbol: string, exchange: string | undefined, open: boolean | undefined, now: number): MarketState | undefined {
  const ex = exchangeOf(symbol, exchange);
  const known = ex ? exchangeById(ex) : undefined;
  if (known) return marketState(known, now);
  return open === undefined ? undefined : { phase: open ? 'open' : 'closed' };
}

/** One quote of Twelve Data's as Kiosko's (exported for the tests). */
export function twelveQuote(it: Item, q: TwelveQuote, now: number): Quote | null {
  const price = num(q.close);
  if (price === undefined || q.status === 'error') return null;
  const index = it.kind === 'index' || /index/i.test(q.type ?? '');
  const market = marketOf(it.symbol, q.exchange, q.is_market_open, now);
  return {
    key: it.symbol,
    name: it.name || q.name || defaultName(it.symbol, it.kind),
    kind: index ? 'index' : it.kind,
    price,
    ...changeOf(price, num(q.previous_close)),
    ...(q.currency && !index ? { currency: q.currency.toUpperCase() } : {}),
    asOf: (q.timestamp ?? now / 1000) * 1000,
    receivedAt: now,
    provider: 'twelvedata',
    span: 'day',
    ...(market ? { market } : {}),
  };
}

/** A day's 5-minute closes, newest first and in the exchange's own time, as points (exported for the tests). */
export function twelveCurve(s: TwelveSeries): Point[] {
  const tz = s.meta?.exchange_timezone ?? 'UTC';
  const out: Point[] = [];
  for (const v of s.values ?? []) {
    const m = /^(\d{4})-(\d{2})-(\d{2})(?: (\d{2}):(\d{2}))?/.exec(v.datetime);
    const close = num(v.close);
    if (!m || close === undefined) continue;
    out.push({ t: zoned(tz, +m[1]!, +m[2]!, +m[3]!, +(m[4] ?? 0) * 60 + +(m[5] ?? 0)), v: close });
  }
  out.sort((a, b) => a.t - b.t);
  // Only the last trading day of what came.
  const lastDay = out.length ? new Date(out[out.length - 1]!.t).toISOString().slice(0, 10) : '';
  return thin(out.filter((p) => new Date(p.t).toISOString().slice(0, 10) === lastDay));
}

export async function twelveQuotes(items: Item[], key: string, env: Env): Promise<Answer> {
  const answer: Answer = { quotes: [], problems: [] };
  if (!key) {
    for (const it of items) answer.problems.push({ key: it.symbol, provider: 'twelvedata', code: 'no-key' });
    return answer;
  }
  const req = { ...(env.signal ? { signal: env.signal } : {}) };
  const every = quoteEvery(items.length);
  const isOpen = (it: Item) => quotes.value(it.symbol)?.market?.phase !== 'closed';
  const due = items.filter((it) => quotes.due(it.symbol, env.now, isOpen(it) ? every : Math.max(every, CLOSED_EVERY)));
  const batch = due.slice(0, Math.max(0, credits(env.now).left));
  if (batch.length) {
    spend(batch.length);
    try {
      const url = `${TWELVE}/quote?symbol=${batch.map((b) => encodeURIComponent(b.symbol)).join(',')}&apikey=${encodeURIComponent(key)}`;
      const { data } = await env.http.json<TwelveQuote | Record<string, TwelveQuote>>(url, req);
      // One symbol answers with the quote itself; several, with a quote per symbol.
      const single = batch.length === 1 || (data as TwelveQuote).status === 'error';
      if (single && (data as TwelveQuote).status === 'error') throw Object.assign(new Error((data as TwelveQuote).message ?? 'error'), { status: (data as TwelveQuote).code });
      for (const it of batch) {
        const q = single ? (data as TwelveQuote) : (data as Record<string, TwelveQuote>)[it.symbol];
        const got = q ? twelveQuote(it, q, env.now) : null;
        if (got) quotes.set(it.symbol, env.now, got);
        else quotes.fail(it.symbol, env.now, Object.assign(new Error(q?.message ?? 'no such symbol'), { notFound: true, status: q?.code }), CLOSED_EVERY);
      }
    } catch (err) {
      for (const it of batch) quotes.fail(it.symbol, env.now, err, BACKOFF);
    }
  }
  // The curve that has waited longest, for a symbol whose market is open, if a credit is left.
  const curveFor = items.filter((it) => isOpen(it) && quotes.value(it.symbol) && curves.due(it.symbol, env.now, CURVE_EVERY)).sort((a, b) => curves.age(b.symbol, env.now) - curves.age(a.symbol, env.now))[0];
  if (curveFor && credits(env.now).left > 0) {
    spend(1);
    try {
      const { data } = await env.http.json<TwelveSeries>(`${TWELVE}/time_series?symbol=${encodeURIComponent(curveFor.symbol)}&interval=5min&outputsize=200&apikey=${encodeURIComponent(key)}`, req);
      if (data.status === 'error') throw new Error(data.message ?? 'error');
      curves.set(curveFor.symbol, env.now, twelveCurve(data));
    } catch (err) {
      curves.fail(curveFor.symbol, env.now, err, BACKOFF);
    }
  }
  for (const it of items) {
    const q = quotes.value(it.symbol);
    if (q) {
      const known = q.market?.exchange ? exchangeById(q.market.exchange) : undefined;
      const curve = curves.value(it.symbol);
      answer.quotes.push({ ...q, ...(known ? { market: marketState(known, env.now) } : {}), ...(curve?.length ? { curve } : {}) });
      continue;
    }
    const err = quotes.error(it.symbol) as (Error & { notFound?: boolean; status?: number }) | undefined;
    if (!err) continue;
    if (err.status === 401 || err.status === 403) answer.problems.push({ key: it.symbol, provider: 'twelvedata', code: 'no-key', detail: err.message });
    else if (err.status === 429) answer.problems.push({ key: it.symbol, provider: 'twelvedata', code: 'rate-limited', detail: err.message });
    else answer.problems.push(err.notFound ? { key: it.symbol, provider: 'twelvedata', code: 'not-found', detail: err.message } : problemOf(err, 'twelvedata', it.symbol));
  }
  return answer;
}
