import assert from 'node:assert/strict';
import { test } from 'node:test';
import { themeById } from '@kiosko/sdk';
import { renderWidget, widgetState } from '@kiosko/sdk/testing';
import { risesInFor, trendColors } from './colors.ts';
import { DEMO_POSITIONS, demoData } from './demo.ts';
import { truncName } from './draw.ts';
import { list } from './list.ts';
import { bookOf, convert, currencyFor, portfolio } from './portfolio.ts';
import { quote } from './quote.ts';
import { SOURCE } from './source.ts';
import { nextText, status } from './status.ts';
import { gridOf, pagesOf, ticker } from './ticker.ts';
import type { FinanceData } from './types.ts';
import * as kit from '@loksly/lcd-canvas-kit';
import { createCanvas } from '@napi-rs/canvas';
import { createFormatters } from '@kiosko/sdk';

/** A Thursday at 16:42 in Madrid: New York and Madrid open. */
const NOW = Date.parse('2026-11-05T16:42:00+01:00');
const SATURDAY = Date.parse('2026-11-07T12:00:00+01:00');
const data = (now = NOW, edit: (d: FinanceData) => void = () => {}) => {
  const d = demoData(now);
  edit(d);
  return { [SOURCE]: d };
};
const SIZES = [
  { w: 170, h: 90 },
  { w: 200, h: 80 },
  { w: 320, h: 240 },
  { w: 480, h: 240 },
  { w: 480, h: 480 },
  { w: 300, h: 520 },
  { w: 960, h: 40 },
  { w: 1880, h: 440 },
  { w: 420, h: 1850 },
];
const LOCALES = ['en', 'es', 'de', 'zh-Hans', 'zh-Hant'];
/** A figure cut short: a digit right before the ellipsis, or the ellipsis right before a digit. */
const CUT = /\d…|…\d/;

test('no figure is ever cut, in any widget, at any size, in any language', () => {
  const cases: [typeof quote | typeof list | typeof ticker | typeof status | typeof portfolio, Record<string, unknown>][] = [
    [quote, { symbol: 'BTC', showCurve: true }],
    [quote, { symbol: '^IBEX', showCurve: true }],
    [quote, { symbol: 'EUR/USD', showCurve: false }],
    [list, { rows: 0, layout: 'auto', symbols: [], sort: 'watchlist', showCurve: true }],
    [list, { rows: 0, layout: 'detailed', symbols: [], sort: 'moves', showCurve: true }],
    [ticker, { symbols: [], pageMs: 8000 }],
    [status, { rows: 0, exchanges: ['nyse', 'lse', 'xetra', 'bme', 'tse', 'hkex'] }],
    [portfolio, { positions: DEMO_POSITIONS, currency: 'auto', showAmounts: true }],
    [portfolio, { positions: DEMO_POSITIONS, currency: 'EUR', showAmounts: false }],
  ];
  const bad: string[] = [];
  for (const [w, options] of cases)
    for (const size of SIZES)
      for (const locale of LOCALES) {
        const r = renderWidget(w as never, { size, locale, now: NOW, options, sources: data() });
        if (r.error) bad.push(`${w.id} ${size.w}x${size.h} ${locale}: threw ${r.error}`);
        if (r.outside) bad.push(`${w.id} ${size.w}x${size.h} ${locale}: ${r.outside} px outside`);
        for (const text of r.texts) if (CUT.test(text)) bad.push(`${w.id} ${size.w}x${size.h} ${locale}: "${text}"`);
      }
  assert.deepEqual(bad, []);
});

test('the quote shows its whole price, its change and where it comes from', () => {
  const r = renderWidget(quote, { size: { w: 480, h: 240 }, locale: 'en', now: NOW, options: { symbol: 'AAPL', showCurve: true }, sources: data() });
  assert.ok(r.texts.includes('$231.54'));
  assert.ok(r.texts.some((t) => t.startsWith('+1.12%')));
  assert.ok(r.texts.some((t) => t.startsWith('Open · ')), 'the market and the time; the provider where there is room');
  const wide = renderWidget(quote, { size: { w: 900, h: 240 }, locale: 'en', now: NOW, options: { symbol: 'AAPL', showCurve: false }, sources: data() });
  assert.ok(wide.texts.some((t) => t.includes('Open') && t.includes('Twelve Data')), wide.texts.join(' | '));
  const strip = renderWidget(quote, { size: { w: 600, h: 40 }, locale: 'en', now: NOW, options: { symbol: 'AAPL', showCurve: true }, sources: data() });
  assert.deepEqual(strip.texts.slice(0, 2), ['+1.12%', '$231.54'], 'a thin strip: one line');
  const small = renderWidget(quote, { size: { w: 170, h: 90 }, locale: 'es', now: NOW, options: { symbol: 'BTC', showCurve: true }, sources: data() });
  assert.ok(small.texts.some((t) => /59\.208|59 208|59208/.test(t.replace(/\s/g, ' '))), small.texts.join(' | '));
});

/** A theme as Kiosko before 0.2.24 hands it: no rise and fall colours of its own. */
function older(id: string) {
  const t = themeById(id);
  const { up: _up, down: _down, ...colors } = t.colors as typeof t.colors & { up?: string; down?: string };
  return { ...t, colors } as typeof t;
}

test('rises in green, or in red where that is the custom (or the user says), on Kiosko before 0.2.24', () => {
  assert.deepEqual(['en', 'es', 'zh-Hans', 'zh-Hant', 'ja', 'ko-KR'].map((l) => risesInFor('auto', l)), ['green', 'green', 'red', 'red', 'red', 'red']);
  assert.equal(risesInFor('green', 'zh-Hans'), 'green');
  const midnight = older('midnight');
  const en = trendColors(midnight, 'auto', 'en');
  const zh = trendColors(midnight, 'auto', 'zh-Hant');
  assert.deepEqual([zh.up, zh.down], [en.down, en.up]);
  // Never the theme's status colours, which mean the same everywhere.
  assert.ok(![midnight.colors.ok, midnight.colors.alert].includes(en.up));
  // A one-ink theme: the arrows say it.
  const ink = trendColors(older('ink'), 'auto', 'en');
  assert.equal(ink.up, ink.down);
});

test('rises and falls: the theme\'s own on Kiosko 0.2.24 and later, unless the widget says otherwise', () => {
  const midnight = themeById('midnight');
  // As Kiosko hands it to a widget where rises are green, and where they are red (swapped).
  const west = { ...midnight, colors: { ...midnight.colors, up: '#2FB872', down: '#E5484D' } };
  const east = { ...midnight, colors: { ...midnight.colors, up: '#E5484D', down: '#2FB872' } };
  assert.deepEqual(trendColors(west, 'auto', 'en'), { up: '#2FB872', down: '#E5484D', flat: midnight.colors.inkDim });
  // `auto` follows Kiosko's setting, whatever the widget's language.
  assert.deepEqual([trendColors(east, 'auto', 'en').up, trendColors(west, 'auto', 'zh-Hant').up], ['#E5484D', '#2FB872']);
  // The widget's own choice wins, picked by hue.
  for (const t of [west, east]) {
    assert.deepEqual([trendColors(t, 'green', 'zh-Hans').up, trendColors(t, 'green', 'zh-Hans').down], ['#2FB872', '#E5484D']);
    assert.deepEqual([trendColors(t, 'red', 'en').up, trendColors(t, 'red', 'en').down], ['#E5484D', '#2FB872']);
  }
  // A one-ink theme from Kiosko: the ink both ways.
  const ink = themeById('ink');
  const oneInk = { ...ink, colors: { ...ink.colors, up: ink.colors.ink, down: ink.colors.ink } };
  assert.equal(trendColors(oneInk, 'red', 'en').up, ink.colors.ink);
});

test('thresholds: a price level crossed or a red day’s move keeps the tile; amber alone doesn’t', () => {
  const above = data(NOW, (d) => (d.watch.find((w) => w.symbol === 'AAPL')!.priceAbove = 230));
  assert.equal(widgetState(quote, 'urgent', { now: NOW, options: { symbol: 'AAPL', showCurve: true }, sources: above }), true);
  const amber = data(NOW, (d) => (d.watch.find((w) => w.symbol === 'AAPL')!.moveWarn = 1));
  assert.equal(widgetState(quote, 'urgent', { now: NOW, options: { symbol: 'AAPL', showCurve: true }, sources: amber }), false);
  const red = data(NOW, (d) => (d.watch.find((w) => w.symbol === 'AAPL')!.moveAlert = 1));
  assert.equal(widgetState(quote, 'urgent', { now: NOW, options: { symbol: 'AAPL', showCurve: true }, sources: red }), true);
  assert.equal(widgetState(list, 'urgent', { now: NOW, options: { rows: 0, layout: 'auto', symbols: [], sort: 'watchlist', showCurve: true }, sources: red }), true);
  const r = renderWidget(quote, { size: { w: 480, h: 240 }, locale: 'en', now: NOW, options: { symbol: 'AAPL', showCurve: true }, sources: above });
  assert.ok(r.texts.includes('above 230.00'), r.texts.join(' | '));
});

test('resting with the market closed or for a daily rate; a coin never rests', () => {
  const q = (symbol: string, now: number) => widgetState(quote, 'idle', { now, options: { symbol, showCurve: true }, sources: data(now) });
  assert.deepEqual([q('AAPL', NOW), q('AAPL', SATURDAY), q('EUR/USD', NOW), q('BTC', SATURDAY)], [false, true, true, false]);
  assert.equal(widgetState(status, 'idle', { now: SATURDAY, options: { rows: 0, exchanges: [] } }), true);
  assert.equal(widgetState(status, 'idle', { now: NOW, options: { rows: 0, exchanges: [] } }), false);
});

test('empty only when there is nothing to show; a missing setting is said instead', () => {
  assert.equal(widgetState(quote, 'empty', { now: NOW, options: { symbol: 'TSLA', showCurve: true }, sources: data() }), true);
  assert.equal(widgetState(quote, 'empty', { now: NOW, options: { symbol: 'AAPL', showCurve: true }, sources: data() }), false);
  assert.equal(widgetState(list, 'empty', { now: NOW, options: { rows: 0, layout: 'auto', symbols: ['NOTHING*'], sort: 'watchlist', showCurve: true }, sources: data() }), true);
  const noProvider = data(NOW, (d) => {
    d.quotes = d.quotes.filter((q) => q.key !== 'AAPL');
    d.problems = [{ key: 'AAPL', code: 'no-provider' }];
  });
  const r = renderWidget(quote, { size: { w: 480, h: 240 }, locale: 'en', now: NOW, options: { symbol: 'AAPL', showCurve: true }, sources: noProvider });
  assert.ok(r.texts.join(' ').includes('Pick a provider'), r.texts.join(' | '));
});

test('the portfolio: converted through the euro, today’s move, the gain since bought; amounts hidden on request', () => {
  const d = demoData(NOW);
  const book = bookOf(d, DEMO_POSITIONS, 'EUR');
  const usd = d.rates!.perEuro.USD!;
  const expected = (40 * 231.54) / usd + 1200 * 9.874 + (0.15 * 59_208) / usd + (2.5 * 1658.58) / usd;
  assert.ok(Math.abs(book.total - expected) < 0.01);
  assert.equal(book.held[0]!.q.key, 'SAN.MC', 'biggest first');
  assert.ok(book.gain! > 0 && book.gainPct! > 0);
  assert.equal(convert(10, 'USD', 'TWD', d.rates), undefined, 'no Taiwan dollar at the ECB');
  assert.deepEqual([currencyFor('auto', 'zh-Hant', d.rates), currencyFor('auto', 'zh-Hans', d.rates), currencyFor('auto', 'es', d.rates), currencyFor('GBP', 'es', d.rates)], ['USD', 'CNY', 'EUR', 'GBP']);
  const hidden = renderWidget(portfolio, { size: { w: 480, h: 260 }, locale: 'en', now: NOW, options: { positions: DEMO_POSITIONS, currency: 'EUR', showAmounts: false }, sources: data() });
  assert.ok(!hidden.texts.some((t) => /€|\$/.test(t)), hidden.texts.join(' | '));
  const shown = renderWidget(portfolio, { size: { w: 480, h: 260 }, locale: 'en', now: NOW, options: { positions: DEMO_POSITIONS, currency: 'EUR', showAmounts: true }, sources: data() });
  assert.ok(shown.texts.some((t) => t.startsWith('€32,')), shown.texts.join(' | '));
  assert.deepEqual(DEMO_POSITIONS.length, shown.texts.filter((t) => /^\d+%$/.test(t)).length, 'all four, each with its weight');
  const short = renderWidget(portfolio, { size: { w: 480, h: 190 }, locale: 'en', now: NOW, options: { positions: DEMO_POSITIONS, currency: 'EUR', showAmounts: true }, sources: data() });
  assert.ok(short.texts.some((t) => /^\+\d more$/.test(t)), 'positions that don’t fit are counted');
});

test('the ticker: pages that fit the strip, the same page everywhere at the same time', () => {
  assert.deepEqual(pagesOf([100, 100, 100], 250, 20), [[0, 1], [2]]);
  assert.deepEqual(pagesOf([300], 250, 20), [[0]]);
  const at = (now: number) => renderWidget(ticker, { size: { w: 700, h: 48 }, locale: 'en', now, options: { symbols: [], pageMs: 8000 }, sources: data() }).texts.join(' ');
  assert.equal(at(NOW), at(NOW + 1000));
  assert.notEqual(at(NOW), at(NOW + 8000));
});

test('the ticker in a tile taller than a strip: a table of all of them, in the form that reads biggest', () => {
  const widths = Array.from({ length: 6 }, () => ({ nameW: 5, priceW: 4, pctW: 4 }));
  assert.deepEqual({ ...gridOf(widths, 1800, 400), size: 0 }, { cols: 2, stacked: false, size: 0 }, 'a bar: columns');
  assert.equal(gridOf(widths, 400, 1800).stacked, true, 'a column: the figures under the name');
  const all = demoData(NOW).quotes.map((q) => q.name);
  for (const size of [{ w: 1880, h: 440 }, { w: 460, h: 460 }, { w: 300, h: 220 }, { w: 420, h: 1850 }]) {
    const { texts } = renderWidget(ticker, { size, locale: 'en', now: NOW, options: { symbols: [], pageMs: 8000 }, sources: data() });
    assert.deepEqual(all.filter((n) => !texts.includes(n)), [], `${size.w}x${size.h}: ${texts.join(' | ')}`);
  }
});

test('the smallest tile shows the price too; a column, the price of every row', () => {
  const small = renderWidget(quote, { size: { w: 150, h: 48 }, locale: 'en', now: NOW, options: { symbol: 'AAPL', showCurve: true }, sources: data() });
  assert.deepEqual(small.texts, ['$231.54', '+1.12%']);
  const column = renderWidget(list, { size: { w: 420, h: 1850 }, locale: 'en', now: NOW, options: { rows: 0, layout: 'auto', symbols: [], sort: 'watchlist', showCurve: true }, sources: data() });
  assert.ok(column.texts.includes('$231.54') && column.texts.includes('6,412.38'), column.texts.join(' | '));
});

test('market status: until when, or when next, in the user’s own time', () => {
  const ctx = { ...createFormatters({ locale: 'en', timeFormat: '24h', now: NOW }), fmt: createFormatters({ locale: 'en', timeFormat: '24h', now: NOW }), locale: 'en', now: NOW, t: (x: any) => (typeof x === 'string' ? x : x.en) };
  const soon = nextText(ctx as never, { phase: 'open', until: NOW + 48 * 60_000 })!;
  assert.match(soon.long, /^closes in 48 min$/);
  assert.match(nextText(ctx as never, { phase: 'break', until: NOW + 30 * 60_000 })!.long, /^back \d\d:\d\d$/);
  assert.match(nextText(ctx as never, { phase: 'closed', opens: NOW + 2 * 86_400_000 })!.long, /^opens \w{3} \d\d:\d\d$/);
  const r = renderWidget(status, { size: { w: 420, h: 200 }, locale: 'en', now: NOW, options: { rows: 0, exchanges: ['nyse', 'tse'] } });
  assert.ok(r.texts.includes('TSE*') && r.texts.some((t) => t.startsWith('* ')), r.texts.join(' | '));
});

test('a name made to fit never stops inside a number', () => {
  const g = createCanvas(10, 10).getContext('2d');
  const font = { size: 20, family: 'sans-serif' };
  const ctx = { kit } as never;
  // Just room for "IBEX 3…": the cut would land inside the number, so the number goes whole.
  const w = kit.measureTracked(g as never, 'IBEX 3…', font);
  assert.equal(kit.truncate(g as never, 'IBEX 3500', w, font), 'IBEX 3…');
  assert.equal(truncName(ctx, g as never, 'IBEX 3500', w, font), 'IBEX…');
  assert.equal(truncName(ctx, g as never, 'Banco Santander', 60, font).endsWith('…'), true);
});

test('“delayed” is said of a price already old on arrival, not of one asked for a while ago', () => {
  const late = data(NOW, (d) => {
    const q = d.quotes.find((x) => x.key === 'AAPL')!;
    q.asOf = NOW - 16 * 60_000;
    q.receivedAt = NOW - 60_000;
  });
  const r = renderWidget(quote, { size: { w: 900, h: 240 }, locale: 'en', now: NOW, options: { symbol: 'AAPL', showCurve: false }, sources: late });
  assert.ok(r.texts.some((t) => t.includes('(delayed)')), r.texts.join(' | '));
  const slowRefresh = data(NOW, (d) => {
    const q = d.quotes.find((x) => x.key === 'AAPL')!;
    q.asOf = NOW - 6 * 60_000;
    q.receivedAt = NOW - 5 * 60_000;
  });
  const s = renderWidget(quote, { size: { w: 900, h: 240 }, locale: 'en', now: NOW, options: { symbol: 'AAPL', showCurve: false }, sources: slowRefresh });
  assert.ok(!s.texts.some((t) => t.includes('delayed')), s.texts.join(' | '));
});
