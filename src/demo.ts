/**
 * Sample figures for the gallery, the editor before anything is set up, the
 * web demo and the screenshots. They are invented, not quotes: market data
 * is licensed, and a picture of the panel must not pass for a price. The
 * curves are drawn by a seeded walk, the same every time for the same day.
 */
import { exchangeById, marketState } from './exchanges.ts';
import type { FinanceData, Kind, MarketState, Point, Quote, WatchItem } from './types.ts';

function walk(seed: number, n: number, from: number, to: number, wobble: number): number[] {
  let s = seed;
  const rnd = () => {
    s = (s * 1_103_515_245 + 12_345) % 2_147_483_648;
    return s / 2_147_483_648;
  };
  const out: number[] = [];
  let v = 0;
  for (let i = 0; i < n; i++) {
    v += (rnd() - 0.5) * 2;
    out.push(v);
  }
  // Bent so it starts at `from` and ends at `to`, with its own wiggles on the way.
  const first = out[0]!;
  const last = out[n - 1]!;
  return out.map((x, i) => from + ((to - from) * i) / (n - 1) + (x - first - ((last - first) * i) / (n - 1)) * wobble);
}

interface Sample {
  symbol: string;
  name: string;
  kind: Kind;
  price: number;
  prev: number;
  currency?: string;
  exchange?: string;
  span: Quote['span'];
  seed: number;
}

const SAMPLES: Sample[] = [
  { symbol: '^GSPC', name: 'S&P 500', kind: 'index', price: 6412.38, prev: 6358.9, exchange: 'nyse', span: 'day', seed: 7 },
  { symbol: '^IBEX', name: 'IBEX 35', kind: 'index', price: 15_832.1, prev: 15_881.4, exchange: 'bme', span: 'day', seed: 11 },
  { symbol: 'AAPL', name: 'Apple', kind: 'stock', price: 231.54, prev: 228.98, currency: 'USD', exchange: 'nyse', span: 'day', seed: 23 },
  { symbol: 'SAN.MC', name: 'Santander', kind: 'stock', price: 9.874, prev: 9.916, currency: 'EUR', exchange: 'bme', span: 'day', seed: 31 },
  { symbol: 'EUR/USD', name: 'EUR/USD', kind: 'currency', price: 1.0856, prev: 1.0907, span: 'month', seed: 43 },
  { symbol: 'BTC', name: 'Bitcoin', kind: 'crypto', price: 59_208, prev: 59_765, currency: 'USD', span: '24h', seed: 53 },
  { symbol: 'ETH', name: 'Ethereum', kind: 'crypto', price: 1658.58, prev: 1654.98, currency: 'USD', span: '24h', seed: 59 },
];

function curveOf(s: Sample, now: number, market: MarketState | undefined): Point[] {
  const minute = 60_000;
  if (s.span === 'month') {
    const days = 23;
    const vs = walk(s.seed, days, s.prev * 1.012, s.price, s.price * 0.0016);
    vs[days - 2] = s.prev;
    return vs.map((v, i) => ({ t: now - (days - 1 - i) * 86_400_000, v }));
  }
  if (s.span === '24h') {
    const n = 145;
    return walk(s.seed, n, s.prev, s.price, s.price * 0.0021).map((v, i) => ({ t: now - (n - 1 - i) * 10 * minute, v }));
  }
  // A session so far: from the open to now, or the whole day when it has closed.
  const n = market?.phase === 'open' ? 52 : 79;
  return walk(s.seed, n, s.prev * (1 + (s.price > s.prev ? 0.001 : -0.001)), s.price, s.price * 0.0012).map((v, i) => ({ t: now - (n - 1 - i) * 5 * minute, v }));
}

export function demoQuotes(now: number): Quote[] {
  return SAMPLES.map((s) => {
    const ex = s.exchange ? exchangeById(s.exchange) : undefined;
    const market = ex ? marketState(ex, now) : undefined;
    return {
      key: s.symbol,
      name: s.name,
      kind: s.kind,
      price: s.price,
      previousClose: s.prev,
      change: s.price - s.prev,
      changePct: ((s.price - s.prev) / s.prev) * 100,
      ...(s.currency ? { currency: s.currency } : {}),
      asOf: s.kind === 'currency' ? now - 3 * 3_600_000 : now - 60_000,
      receivedAt: now,
      provider: s.kind === 'currency' ? 'ecb' : s.kind === 'crypto' ? 'coingecko' : 'twelvedata',
      curve: curveOf(s, now, market),
      span: s.span,
      ...(market ? { market } : {}),
    };
  });
}

const line = (symbol: string, extra: Partial<WatchItem> = {}): WatchItem => ({ symbol, name: '', kind: 'auto', priceAbove: 0, priceBelow: 0, moveWarn: 0, moveAlert: 0, ...extra });

export function demoData(now: number): FinanceData {
  return {
    quotes: demoQuotes(now),
    watch: SAMPLES.map((s) => line(s.symbol)),
    problems: [],
    risesIn: 'auto',
    stocks: 'twelvedata',
    rates: { date: new Date(now).toISOString().slice(0, 10), perEuro: { EUR: 1, USD: 1.0856, GBP: 0.83385, JPY: 175.17, CNY: 7.2306, CHF: 0.9311, HKD: 8.4471 } },
    at: now,
    sample: true,
  };
}

/** A sample portfolio for the gallery: a few positions of the sample watchlist. */
export const DEMO_POSITIONS = [
  { symbol: 'AAPL', quantity: 40, cost: 182.3 },
  { symbol: 'SAN.MC', quantity: 1200, cost: 6.42 },
  { symbol: 'BTC', quantity: 0.15, cost: 41_200 },
  { symbol: 'ETH', quantity: 2.5, cost: 1980 },
];
