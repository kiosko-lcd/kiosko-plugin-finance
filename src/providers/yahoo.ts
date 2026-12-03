/**
 * Stocks and indices from Yahoo Finance's chart API: no key, most of the
 * world's exchanges, the day's curve in the same answer. But it is not an
 * official API: Yahoo can change it or turn it off without notice, its terms
 * don't allow this use, and many markets come 15 to 20 minutes late. Kiosko
 * asks for it only when the user picks it, knowing that.
 *
 * One request per symbol, every 2 minutes while its market is open and every
 * 15 when it isn't, and no more than a few per read.
 */
import { exchangeById, exchangeOf, marketState } from '../exchanges.ts';
import { defaultName } from '../symbols.ts';
import type { MarketState, Point, Quote } from '../types.ts';
import { changeOf, num, problemOf, Remembered, thin, type Answer, type Env, type Item } from './common.ts';

export const YAHOO = 'https://query1.finance.yahoo.com/v8/finance/chart';
const OPEN_EVERY = 2 * 60_000;
const CLOSED_EVERY = 15 * 60_000;
const BACKOFF = 5 * 60_000;
/** Requests per read, at most: the rest wait for the next one. */
const PER_READ = 4;

interface Period {
  start: number;
  end: number;
}
export interface YahooChart {
  chart: {
    result?: {
      meta: {
        symbol: string;
        currency?: string;
        exchangeName?: string;
        instrumentType?: string;
        regularMarketPrice?: number;
        chartPreviousClose?: number;
        previousClose?: number;
        regularMarketTime?: number;
        shortName?: string;
        longName?: string;
        currentTradingPeriod?: { pre?: Period; regular?: Period; post?: Period };
      };
      timestamp?: number[];
      indicators?: { quote?: { close?: (number | null)[] }[] };
    }[];
    error?: { code?: string; description?: string } | null;
  };
}

const memory = new Remembered<Quote>();
export const forgetYahoo = () => memory.clear();

/** Where the market is, from the calendar when Kiosko knows the exchange (holidays, lunch breaks), else from Yahoo's periods. */
function stateOf(meta: NonNullable<YahooChart['chart']['result']>[number]['meta'], now: number): MarketState | undefined {
  const ex = exchangeOf(meta.symbol, meta.exchangeName);
  const known = ex ? exchangeById(ex) : undefined;
  if (known) return marketState(known, now);
  const p = meta.currentTradingPeriod;
  const s = now / 1000;
  const within = (x?: Period) => !!x && x.end > x.start && s >= x.start && s < x.end;
  if (within(p?.regular)) return { phase: 'open', until: p!.regular!.end * 1000 };
  if (within(p?.pre)) return { phase: 'pre', until: p!.pre!.end * 1000 };
  if (within(p?.post)) return { phase: 'post', until: p!.post!.end * 1000 };
  return p ? { phase: 'closed' } : undefined;
}

/** A chart answer as a quote (exported for the tests, which feed it recorded answers). */
export function yahooQuote(it: Item, body: YahooChart, now: number): Quote | null {
  const r = body.chart.result?.[0];
  const meta = r?.meta;
  const price = num(meta?.regularMarketPrice);
  if (!r || !meta || price === undefined) return null;
  const index = meta.instrumentType === 'INDEX' || it.kind === 'index';
  const closes = r.indicators?.quote?.[0]?.close ?? [];
  const curve: Point[] = [];
  (r.timestamp ?? []).forEach((t, i) => {
    const v = closes[i];
    if (typeof v === 'number' && Number.isFinite(v)) curve.push({ t: t * 1000, v });
  });
  const market = stateOf(meta, now);
  return {
    key: it.symbol,
    name: it.name || meta.shortName || meta.longName || defaultName(it.symbol, it.kind),
    kind: index ? 'index' : it.kind,
    price,
    ...changeOf(price, num(meta.chartPreviousClose) ?? num(meta.previousClose)),
    // An index is in points, whatever currency Yahoo files it under.
    ...(meta.currency && !index ? { currency: meta.currency.toUpperCase() } : {}),
    asOf: (meta.regularMarketTime ?? now / 1000) * 1000,
    receivedAt: now,
    provider: 'yahoo',
    ...(curve.length ? { curve: thin(curve) } : {}),
    span: 'day',
    ...(market ? { market } : {}),
  };
}

export async function yahooQuotes(items: Item[], env: Env): Promise<Answer> {
  const answer: Answer = { quotes: [], problems: [] };
  const due = items
    .filter((it) => {
      const last = memory.value(it.symbol);
      const open = last?.market ? last.market.phase !== 'closed' : true;
      return memory.due(it.symbol, env.now, open ? OPEN_EVERY : CLOSED_EVERY);
    })
    .sort((a, b) => memory.age(b.symbol, env.now) - memory.age(a.symbol, env.now))
    .slice(0, PER_READ);
  for (const it of due) {
    try {
      const { data } = await env.http.json<YahooChart>(`${YAHOO}/${encodeURIComponent(it.symbol)}?range=1d&interval=5m`, { ...(env.signal ? { signal: env.signal } : {}) });
      const q = yahooQuote(it, data, env.now);
      if (q) memory.set(it.symbol, env.now, q);
      else memory.fail(it.symbol, env.now, Object.assign(new Error(data.chart.error?.description ?? 'no such symbol'), { notFound: true }), CLOSED_EVERY);
    } catch (err) {
      memory.fail(it.symbol, env.now, err, BACKOFF);
    }
  }
  for (const it of items) {
    const q = memory.value(it.symbol);
    if (q) {
      // The market moves on between requests: its state is worked out again now.
      const known = q.market?.exchange ? exchangeById(q.market.exchange) : undefined;
      answer.quotes.push(known ? { ...q, market: marketState(known, env.now) } : q);
      continue;
    }
    const err = memory.error(it.symbol);
    if (err) answer.problems.push((err as { notFound?: boolean }).notFound ? { key: it.symbol, provider: 'yahoo', code: 'not-found', detail: (err as Error).message } : problemOf(err, 'yahoo', it.symbol));
  }
  return answer;
}
