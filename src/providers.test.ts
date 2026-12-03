import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { HttpError } from '@kiosko/sdk';
import { scrub } from './providers/common.ts';
import { coingeckoQuotes, coinCurrency } from './providers/coingecko.ts';
import { ecbQuotes } from './providers/ecb.ts';
import { finnhubQuotes } from './providers/finnhub.ts';
import { quoteEvery, twelveCurve, twelveQuotes } from './providers/twelvedata.ts';
import { yahooQuotes } from './providers/yahoo.ts';
import { fakeHttp, fixture, forgetAll, item, KEYLESS } from './test-helpers.ts';

beforeEach(forgetAll);

const DEC2 = Date.parse('2026-12-02T18:00:00Z');

test('ECB (recorded): a pair against the working day before, a cross through the euro, the month as its curve', async () => {
  const http = fakeHttp(KEYLESS);
  const latest = fixture('frankfurter/latest-eur.json');
  const series = fixture('frankfurter/series-eur.json');
  const days = Object.keys(series.rates).sort();
  const before = days.filter((d) => d < latest.date).pop()!;
  const a = await ecbQuotes([item('EUR/USD'), item('USD/JPY'), item('GBP/EUR'), item('ABC/XYZ')], { http, now: DEC2 });
  const [eurusd, usdjpy, gbpeur] = a.quotes;
  assert.equal(eurusd!.price, latest.rates.USD);
  assert.equal(eurusd!.previousClose, series.rates[before].USD);
  assert.ok(Math.abs(usdjpy!.price - latest.rates.JPY / latest.rates.USD) < 1e-9);
  assert.ok(Math.abs(gbpeur!.price - 1 / latest.rates.GBP) < 1e-9);
  assert.equal(eurusd!.currency, undefined, 'a rate is a ratio, not money');
  assert.equal(eurusd!.span, 'month');
  assert.ok(eurusd!.curve!.length >= days.length - 1);
  assert.deepEqual(a.problems.map((p) => [p.key, p.code]), [['ABC/XYZ', 'not-found']]);
  assert.equal(a.rates!.perEuro.EUR, 1);
  // Two requests, and none again for hours.
  assert.equal(http.calls.length, 2);
  await ecbQuotes([item('EUR/USD')], { http, now: DEC2 + 30 * 60_000 });
  assert.equal(http.calls.length, 2);
});

test('CoinGecko (recorded): price and 24 h change, one curve per read, in the currency asked', async () => {
  const http = fakeHttp(KEYLESS);
  const now = 1_796_251_300_000;
  const prices = fixture('coingecko/simple-price.json');
  const coins = [item('BTC'), item('ETH'), item('dogewhatever', { kind: 'crypto' })];
  const a = await coingeckoQuotes(coins, 'eur', { http, now });
  const btc = a.quotes.find((q) => q.key === 'BTC')!;
  assert.equal(btc.price, prices.bitcoin.eur);
  assert.ok(Math.abs(btc.changePct! - prices.bitcoin.eur_24h_change) < 1e-9);
  assert.equal(btc.currency, 'EUR');
  assert.equal(btc.span, '24h');
  assert.ok(btc.curve!.length > 100 && btc.curve!.length <= 160, 'the 24 h thinned for a panel');
  assert.equal(a.quotes.find((q) => q.key === 'ETH')!.curve, undefined, 'one curve per read: Ethereum’s comes next time');
  assert.deepEqual(a.problems.map((p) => [p.key, p.code]), [['dogewhatever', 'not-found']]);
  assert.deepEqual(http.calls.map((u) => new URL(u).pathname), ['/api/v3/simple/price', '/api/v3/coins/bitcoin/market_chart']);
  await coingeckoQuotes(coins, 'eur', { http, now: now + 30_000 });
  assert.equal(http.calls.filter((u) => u.includes('simple/price')).length, 1, 'prices at most once a minute');
  assert.deepEqual([coinCurrency('auto', 'es-ES'), coinCurrency('auto', 'zh-Hant'), coinCurrency('auto', 'en'), coinCurrency('gbp', 'es')], ['eur', 'twd', 'usd', 'gbp']);
});

test('Yahoo (recorded): a stock with its exchange’s calendar, an index without currency, and a paced client', async () => {
  const http = fakeHttp(KEYLESS);
  const a = await yahooQuotes([item('SAN.MC'), item('^GSPC')], { http, now: DEC2 });
  const san = a.quotes[0]!;
  const raw = fixture('yahoo/chart-san-mc.json').chart.result[0].meta;
  assert.deepEqual([san.price, san.previousClose, san.currency, san.kind, san.market?.exchange, san.market?.phase], [raw.regularMarketPrice, raw.chartPreviousClose, 'EUR', 'stock', 'bme', 'closed']);
  assert.equal(new Date(san.market!.opens!).toISOString(), '2026-12-03T08:00:00.000Z');
  assert.ok(san.curve!.length > 50);
  const gspc = a.quotes[1]!;
  assert.deepEqual([gspc.kind, gspc.currency, gspc.market?.exchange], ['index', undefined, 'nyse']);
  // Madrid closed: asked again in 15 minutes; New York open (13:00 there): in 2.
  await yahooQuotes([item('SAN.MC'), item('^GSPC')], { http, now: DEC2 + 5 * 60_000 });
  assert.deepEqual(http.calls.slice(2).map((u) => decodeURIComponent(new URL(u).pathname.split('/').pop()!)), ['^GSPC']);
});

test('Yahoo: four requests per read at most, the oldest first; an unknown symbol is said', async () => {
  const http = fakeHttp([...KEYLESS, [/chart\/NOPE/, { chart: { result: null, error: { code: 'Not Found', description: 'No data found, symbol may be delisted' } } }]]);
  const items = ['SAN.MC', '^GSPC', 'AAPL', '^IBEX', 'NOPE'].map((s) => item(s));
  await yahooQuotes(items, { http, now: DEC2 });
  assert.equal(http.calls.length, 4);
  const b = await yahooQuotes(items, { http, now: DEC2 + 60_000 });
  assert.equal(http.calls.length, 5);
  assert.deepEqual(b.problems.map((p) => [p.key, p.code]), [['NOPE', 'not-found']]);
});

test('Twelve Data (documented shape): a batch with a quote, an index and an unknown symbol', async () => {
  const http = fakeHttp([[/twelvedata\.com\/quote/, fixture('twelvedata/quote-batch.json')], [/time_series/, fixture('twelvedata/time-series-aapl.json')]]);
  const a = await twelveQuotes([item('AAPL'), item('SPX', { kind: 'index' }), item('NOPE')], 'k3y', { http, now: DEC2 });
  const [aapl, spx] = a.quotes;
  assert.deepEqual([aapl!.price, aapl!.previousClose, aapl!.currency, aapl!.name, aapl!.market?.exchange], [231.54, 228.98, 'USD', 'Apple Inc', 'nyse']);
  assert.deepEqual([spx!.kind, spx!.currency], ['index', undefined]);
  assert.deepEqual(a.problems.map((p) => [p.key, p.code]), [['NOPE', 'not-found']]);
  assert.equal(new URL(http.calls[0]!).searchParams.get('symbol'), 'AAPL,SPX,NOPE');
});

test('Twelve Data: the day’s curve in the exchange’s own time, only the last session', () => {
  const curve = twelveCurve(fixture('twelvedata/time-series-aapl.json'));
  assert.equal(curve.length, 78);
  assert.equal(new Date(curve[0]!.t).toISOString(), '2026-12-02T14:30:00.000Z', '09:30 in New York');
  assert.ok(curve.every((p, i) => i === 0 || p.t > curve[i - 1]!.t));
});

test('Twelve Data: the day’s 800 credits and 8 a minute are never passed; a bad key is said', async () => {
  assert.equal(quoteEvery(1), 144_000, 'one symbol: every 2.4 minutes, 600 credits a day for quotes');
  assert.equal(quoteEvery(0), 2 * 60_000);
  assert.equal(quoteEvery(10), 1_440_000, 'ten symbols: each every 24 minutes, 600 credits a day');
  const http = fakeHttp([[/twelvedata\.com\/quote/, (url: string) => Object.fromEntries((new URL(url).searchParams.get('symbol') ?? '').split(',').map((s) => [s, { symbol: s, close: '10', previous_close: '9', currency: 'USD', timestamp: 1796241600 }]))]]);
  const many = Array.from({ length: 12 }, (_, i) => item(`S${i}`));
  await twelveQuotes(many, 'k3y', { http, now: DEC2 });
  assert.equal(new URL(http.calls[0]!).searchParams.get('symbol')!.split(',').length, 8);
  forgetAll();
  const bad = fakeHttp([[/twelvedata/, fixture('twelvedata/error-401.json')]]);
  const b = await twelveQuotes([item('AAPL')], 'wrong', { http: bad, now: DEC2 });
  assert.deepEqual(b.problems.map((p) => p.code), ['no-key']);
  const none = await twelveQuotes([item('AAPL')], '', { http: bad, now: DEC2 });
  assert.deepEqual(none.problems.map((p) => p.code), ['no-key']);
  assert.equal(bad.calls.length, 1, 'without a key nothing is asked');
});

test('Finnhub (documented shape): a quote, an unknown symbol, and a curve drawn from the quotes seen', async () => {
  let price = 231.54;
  const open = Date.parse('2026-12-02T15:00:00Z');
  let t = open / 1000;
  const http = fakeHttp([[/symbol=AAPL/, () => ({ ...fixture('finnhub/quote-aapl.json'), c: price, t: (t += 61) })], [/symbol=ZZZZ/, fixture('finnhub/quote-unknown.json')]]);
  const a = await finnhubQuotes([item('AAPL'), item('ZZZZ')], 'k3y', { http, now: open });
  assert.deepEqual([a.quotes[0]!.price, a.quotes[0]!.currency, a.quotes[0]!.previousClose], [231.54, 'USD', 228.98]);
  assert.deepEqual(a.problems.map((p) => [p.key, p.code]), [['ZZZZ', 'not-found']]);
  price = 232.1;
  const b = await finnhubQuotes([item('AAPL')], 'k3y', { http, now: open + 61_000 });
  assert.deepEqual(b.quotes[0]!.curve?.map((p) => p.v), [231.54, 232.1], 'the free plan has no candles: the quotes seen today');
});

test('a rate limit backs off until the provider says, and keeps the last good answer', async () => {
  let limited = false;
  const http = fakeHttp([[/simple\/price/, () => (limited ? new HttpError('HTTP 429 from api.coingecko.com: rate-limited', { status: 429, url: 'x', retryAt: DEC2 + 10 * 60_000 }) : fixture('coingecko/simple-price.json'))], [/market_chart/, fixture('coingecko/chart-bitcoin-eur-1d.json')]]);
  await coingeckoQuotes([item('BTC')], 'eur', { http, now: DEC2 });
  limited = true;
  const b = await coingeckoQuotes([item('BTC')], 'eur', { http, now: DEC2 + 2 * 60_000 });
  assert.equal(b.quotes.length, 1, 'the last price stays');
  const calls = http.calls.length;
  await coingeckoQuotes([item('BTC')], 'eur', { http, now: DEC2 + 5 * 60_000 });
  assert.equal(http.calls.filter((u) => u.includes('simple/price')).length, calls - 1, 'nothing asked before it said');
});

test('keys never in what is said about a failure', () => {
  assert.equal(scrub('HTTP 500 from https://api.twelvedata.com/quote?symbol=A&apikey=SECRET123'), 'HTTP 500 from https://api.twelvedata.com/quote?symbol=A&apikey=…');
  assert.ok(!scrub('https://finnhub.io/api/v1/quote?symbol=A&token=abc').includes('abc'));
});
