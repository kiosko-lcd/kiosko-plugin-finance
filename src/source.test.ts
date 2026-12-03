import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { readMarkets } from './source.ts';
import { fakeHttp, fixture, forgetAll, KEYLESS, line } from './test-helpers.ts';

beforeEach(forgetAll);
const DEC2 = Date.parse('2026-12-02T18:00:00Z');
const opts = (symbols: unknown[], more: Record<string, unknown> = {}) => ({ symbols, stocks: 'none' as const, twelveDataKey: '', finnhubKey: '', coinsIn: 'auto', risesIn: 'auto' as const, ...more });

test('each line to its provider, in the watchlist’s order; stocks without a provider say so', async () => {
  const http = fakeHttp(KEYLESS);
  const d = await readMarkets(opts([line('BTC'), line('AAPL'), line('EUR/USD', { priceAbove: 1.2 })]), { http, now: DEC2, locale: 'es' });
  assert.deepEqual(d.quotes.map((q) => [q.key, q.provider]), [['BTC', 'coingecko'], ['EUR/USD', 'ecb']]);
  assert.deepEqual(d.problems.map((p) => [p.key, p.code]), [['AAPL', 'no-provider']]);
  assert.equal(d.quotes[0]!.currency, 'EUR', 'Spanish: coins in euros');
  assert.equal(d.watch[2]!.priceAbove, 1.2);
  assert.ok(d.rates?.perEuro.USD);
  assert.ok(!http.calls.some((u) => u.includes('yahoo') || u.includes('twelvedata') || u.includes('finnhub')));
});

test('stocks from the provider picked: Yahoo, knowing its caveats', async () => {
  const http = fakeHttp(KEYLESS);
  const d = await readMarkets(opts([line('SAN.MC'), line('^IBEX')], { stocks: 'yahoo' }), { http, now: DEC2, locale: 'es' });
  assert.deepEqual(d.quotes.map((q) => [q.key, q.provider, q.kind]), [['SAN.MC', 'yahoo', 'stock'], ['^IBEX', 'yahoo', 'index']]);
  assert.equal(d.quotes[0]!.price, fixture('yahoo/chart-san-mc.json').chart.result[0].meta.regularMarketPrice);
});

test('an empty watchlist still brings the rates (a portfolio converts with them), and nothing else', async () => {
  const http = fakeHttp(KEYLESS);
  const d = await readMarkets(opts([]), { http, now: DEC2, locale: 'en' });
  assert.deepEqual([d.quotes.length, d.problems.length], [0, 0]);
  assert.ok(d.rates);
  assert.deepEqual(http.calls.map((u) => new URL(u).pathname), ['/v1/latest']);
});

test('two profiles with the same symbols share the answers: the providers are asked once', async () => {
  const http = fakeHttp(KEYLESS);
  const symbols = [line('BTC'), line('EUR/USD')];
  await readMarkets(opts(symbols), { http, now: DEC2, locale: 'en' });
  const first = http.calls.length;
  await readMarkets(opts(symbols), { http, now: DEC2 + 5_000, locale: 'en' });
  assert.equal(http.calls.length, first);
});
