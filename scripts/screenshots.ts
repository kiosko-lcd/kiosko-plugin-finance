/**
 * The pictures of the README and the store (docs/*.png), painted by Kiosko's
 * own compositor with the sample data (invented figures, not quotes), at the
 * sizes panels have. A Thursday at 16:42 in Madrid: New York and Madrid open.
 *
 *   node --conditions=source scripts/screenshots.ts [out folder]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { Registry, composeWidget, normalize } from '@kiosko/core';
import { risesRed, themeById, withTrend } from '@kiosko/sdk';
import core from '@kiosko/plugin-core';
import { DEMO_POSITIONS, demoData } from '../src/demo.ts';
import plugin from '../src/index.ts';
import { SOURCE } from '../src/source.ts';

const out = process.argv[2] ? new URL(`file://${process.argv[2].replace(/\/?$/, '/')}`) : new URL('../docs/', import.meta.url);
mkdirSync(out, { recursive: true });
const registry = new Registry();
registry.add(core);
registry.add(plugin);
const now = Date.parse('2026-11-05T16:42:00+01:00');
const theme = themeById('midnight');
const sources = { [SOURCE]: demoData(now) };
const withAlert = { [SOURCE]: { ...demoData(now), watch: demoData(now).watch.map((w) => (w.symbol === 'AAPL' ? { ...w, priceAbove: 230 } : w)) } };

const shots: [string, string, number, number, Record<string, unknown>?, Record<string, unknown>?, string?][] = [
  ['quote.png', 'quote', 480, 240, { symbol: 'AAPL', showCurve: true }],
  ['quote-bar.png', 'quote', 1880, 440, { symbol: '^GSPC', showCurve: true }],
  ['quote-square.png', 'quote', 480, 480, { symbol: 'BTC', showCurve: true }],
  ['quote-small.png', 'quote', 320, 240, { symbol: 'SAN.MC', showCurve: true }],
  ['quote-zh.png', 'quote', 480, 240, { symbol: '^GSPC', showCurve: true }, undefined, 'zh-Hans'],
  ['quote-alert.png', 'quote', 480, 240, { symbol: 'AAPL', showCurve: true }, withAlert],
  ['list.png', 'list', 480, 300, {}],
  ['list-bar.png', 'list', 900, 440, {}],
  ['list-small.png', 'list', 320, 240, {}],
  ['ticker.png', 'ticker', 1880, 64, {}],
  ['status.png', 'status', 420, 200, { exchanges: ['nyse', 'lse', 'xetra', 'bme', 'tse'] }],
  ['portfolio.png', 'portfolio', 480, 260, { positions: DEMO_POSITIONS, currency: 'EUR', showAmounts: true }],
];
for (const [file, w, width, height, options, src, locale] of shots) {
  const def = plugin.widgets!.find((x) => x.id === w)!;
  const cfg = normalize({ locale: locale ?? 'en', theme: 'midnight', location: { latitude: 40.4168, longitude: -3.7038, name: 'Madrid' } });
  const r = composeWidget({ cfg, registry, theme: withTrend(theme, risesRed('auto', cfg.locale)), type: `finance/${w}`, width, height, now, options, sources: src ?? sources, data: {}, ...(def.chrome === 'bare' ? {} : { title: typeof def.name === 'string' ? def.name : (def.name.en ?? '') }) });
  writeFileSync(new URL(file, out), r.canvas.toBuffer('image/png'));
  console.log(file);
}
