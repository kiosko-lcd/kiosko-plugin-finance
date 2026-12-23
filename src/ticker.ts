/**
 * `finance/ticker`: the watchlist as a strip for the long bar panels: name,
 * price and the day's change, one after another, as many as fit; when they
 * don't all fit, they take turns a page at a time, every screen on the same
 * page at the same time (the page comes from the clock). A tile taller than a
 * strip gets a table of them instead, as big as the tile lets it.
 */
import { defineWidget, matchFilter, t, type Graphics } from '@kiosko/sdk';
import { colorOf, trendColors } from './colors.ts';
import { demoData } from './demo.ts';
import { arrow, clamp, clipped, lineOf, marketsOf, message, MIN_PX, needsYou, problemText, resting, signalOf, T, truncName, widthOf, type Ctx } from './draw.ts';
import * as fmt from './format.ts';
import { L } from './i18n.ts';
import { SOURCE } from './source.ts';
import type { FinanceData, Quote } from './types.ts';

export const tickerOptions = t.object({
  symbols: t.filter({
    label: L('Symbols', 'Valores', 'Symbole', '代码', '代號'),
    choices: { source: SOURCE, list: 'symbols' },
    help: L('Which of your watchlist; empty: all of it.', 'Cuáles de tus valores; vacío: todos.', 'Welche aus deiner Watchlist; leer: alle.', '显示自选列表中的哪些；留空：全部。', '顯示自選清單中的哪些；留空：全部。'),
  }),
  pageMs: t.duration({ default: 8000, label: L('Each page stays', 'Cada página dura', 'Jede Seite bleibt', '每页停留', '每頁停留'), help: L('When they don’t all fit at once.', 'Cuando no caben todos a la vez.', 'Wenn nicht alle auf einmal passen.', '一次放不下全部时。', '一次放不下全部時。') }),
});
type Opts = { symbols: string[]; pageMs: number };

interface Cell {
  q: Quote;
  name: string;
  price: string;
  pct: string;
  w: number;
}

const itemsOf = (data: FinanceData | undefined, o: Opts) => (data?.quotes ?? []).filter((q) => matchFilter([q.key, q.name], o.symbols ?? []));

/** Each quote as wide as it needs: the name and long price, else the symbol and short price, else no price. */
function cellsOf(g: Graphics, ctx: Ctx, items: Quote[], size: number, maxW: number): Cell[] {
  const fam = ctx.theme.fonts;
  const bold = { size, family: fam.sansBold };
  const plain = { size, family: fam.sans };
  const aw = size * 0.8;
  return items.map((q) => {
    const pct = q.changePct === undefined ? '—' : fmt.pct(ctx.locale, q.changePct);
    const widths = (name: string, price: string) => widthOf(ctx, g, name, bold) + (price ? size * 0.5 + widthOf(ctx, g, price, plain) : 0) + size * 0.5 + aw + 4 + widthOf(ctx, g, pct, bold);
    const options: [string, string][] = [
      [q.name, fmt.price(ctx.locale, q)],
      [q.name, fmt.priceShort(ctx.locale, q)],
      [q.key.replace(/^\^/, ''), fmt.priceShort(ctx.locale, q)],
      [q.key.replace(/^\^/, ''), ''],
    ];
    const [name, price] = options.find(([n, p]) => widths(n, p) <= maxW) ?? options[options.length - 1]!;
    return { q, name, price, pct, w: widths(name, price) };
  });
}

/** The cells in pages that fit the width, in order. */
export function pagesOf(widths: number[], maxW: number, gap: number): number[][] {
  const pages: number[][] = [];
  let page: number[] = [];
  let used = 0;
  widths.forEach((w, i) => {
    const need = page.length ? gap + w : w;
    if (page.length && used + need > maxW) {
      pages.push(page);
      page = [];
      used = 0;
    }
    page.push(i);
    used += page.length === 1 ? w : gap + w;
  });
  if (page.length) pages.push(page);
  return pages;
}

/** Taller than this it is a tile, not a strip. */
const STRIP_H = 110;
/** The smallest text of the table, before it goes by pages. */
const TABLE_MIN = 14;

interface Entry {
  q: Quote;
  name: string;
  price: string;
  pct: string;
  /** Widths at size 1: the name, the price, and the arrow with the change. */
  nameW: number;
  priceW: number;
  pctW: number;
}

/** How the table is set: its columns, whether the figures go under the name, and the text's size. */
export interface Grid {
  cols: number;
  stacked: boolean;
  size: number;
}

/** The columns and the form (figures beside the name or under it) that let the text be biggest. */
export function gridOf(widths: { nameW: number; priceW: number; pctW: number }[], w: number, h: number): Grid {
  const widest = (f: (e: (typeof widths)[number]) => number) => Math.max(...widths.map(f));
  const [name, price, pct] = [widest((e) => e.nameW), widest((e) => e.priceW), widest((e) => e.pctW)];
  let best: Grid = { cols: 1, stacked: false, size: 0 };
  for (let cols = 1; cols <= widths.length; cols++) {
    const cw = w / cols;
    const ch = h / Math.ceil(widths.length / cols);
    // Between columns, twice the size; between the pieces of a row, 0.8 of it.
    const between = cols > 1 ? 2 : 0;
    const line = Math.min(ch * 0.52, cw / (name + price + pct + 1.6 + between), 72);
    const two = Math.min(ch * 0.32, cw / (Math.max(name, price + pct + 0.8) + between), 72);
    if (line > best.size) best = { cols, stacked: false, size: line };
    if (two > best.size * 1.1) best = { cols, stacked: true, size: two };
  }
  return { ...best, size: Math.floor(best.size) };
}

function paintTable(g: Graphics, ctx: Ctx, data: FinanceData, items: Quote[], pageMs: number): void {
  const { box, kit, theme } = ctx;
  const { sans, sansBold } = theme.fonts;
  const em = (text: string, family: string) => widthOf(ctx, g, text, { size: 100, family }) / 100;
  const entries = items.map((q): Entry => {
    const key = q.key.replace(/^\^/, '');
    const name = em(q.name, sansBold) <= 8 || em(key, sansBold) >= em(q.name, sansBold) ? q.name : key;
    const price = fmt.price(ctx.locale, q);
    const pct = q.changePct === undefined ? '—' : fmt.pct(ctx.locale, q.changePct);
    return { q, name, price, pct, nameW: Math.min(8, em(name, sansBold)), priceW: em(price, sans), pctW: em(pct, sansBold) + 1 };
  });
  const pad = clamp(Math.round(Math.min(box.w, box.h) * 0.05), 6, 32);
  const w = box.w - 2 * pad;
  const h = box.h - 2 * pad;
  // All of them, or as many per page as still read well.
  let per = entries.length;
  const pageOf = (n: number) => entries.slice(n * per, (n + 1) * per);
  while (per > 1 && gridOf(entries.slice(0, per), w, h).size < TABLE_MIN) per--;
  const pages = Math.ceil(entries.length / per);
  const page = pageOf(Math.floor(ctx.now / pageMs) % pages);
  const grid = gridOf(page, w, h);
  const size = Math.max(MIN_PX, grid.size);
  const gap = grid.cols > 1 ? size * 2 : 0;
  const cw = (w - gap * (grid.cols - 1)) / grid.cols;
  const ch = h / Math.ceil(page.length / grid.cols);
  const trend = trendColors(theme, data.risesIn, ctx.locale);
  const pctCol = Math.max(...page.map((e) => e.pctW)) * size;
  clipped(g, box, () => page.forEach((e, i) => {
    const lines = Math.ceil(page.length / grid.cols);
    const x = box.x + pad + Math.floor(i / lines) * (cw + gap);
    const top = box.y + pad + (i % lines) * ch;
    const color = colorOf(trend, e.q.change);
    const signal = signalOf(e.q, lineOf(data, e.q.key));
    const block = size * (grid.stacked ? 2.4 : 1.2);
    if (signal) {
      g.fillStyle = signal.level === 'alert' ? theme.colors.alert : theme.colors.warn;
      g.fillRect(x - pad * 0.7, top + (ch - block) / 2, Math.max(3, size * 0.12), block);
    }
    const first = top + ch / 2 + size * (grid.stacked ? -0.24 : 0.36);
    const base = grid.stacked ? first + size * 1.25 : first;
    const nameFont = { size, family: sansBold };
    const nameMax = grid.stacked ? cw : cw - pctCol - (e.priceW + 1.2) * size;
    kit.drawTracked(g, truncName(ctx, g, e.name, nameMax, nameFont), x, first, { ...nameFont, color: theme.colors.inkDim });
    const plain = { size, family: sans, color: resting(e.q) ? theme.colors.inkDim : theme.colors.ink };
    if (e.priceW + e.pctW + 0.5 <= cw / size) kit.drawTracked(g, e.price, grid.stacked ? x : x + cw - pctCol - size * 0.8, base, { ...plain, ...(grid.stacked ? {} : { align: 'right' as const }) });
    const pw = kit.drawTracked(g, e.pct, x + cw, base, { size, family: sansBold, color, align: 'right' });
    arrow(g, x + cw - pw - size * 0.55, base - size * 0.34, size * 0.68, e.q.change, color);
  }));
}

export const ticker = defineWidget<typeof tickerOptions, undefined>({
  id: 'ticker',
  name: L('Ticker', 'Cinta', 'Laufband', '行情带', '行情帶'),
  description: L(
    'Your watchlist as a strip for long bar panels: name, price and the day’s change, one after another; a page at a time when they don’t all fit.',
    'Tus valores en una cinta para los paneles alargados: nombre, precio y cambio del día, uno tras otro; por páginas cuando no caben todos.',
    'Deine Watchlist als Streifen für lange Leisten-Panels: Name, Kurs und Tagesänderung hintereinander; seitenweise, wenn nicht alle passen.',
    '把自选列表做成长条行情带，适合长条屏：名称、价格和当日涨跌依次排列；放不下时分页轮换。',
    '把自選清單做成長條行情帶，適合長條面板：名稱、價格和當日漲跌依序排列；放不下時分頁輪換。',
  ),
  icon: 'chart-candlestick',
  category: 'info',
  tags: ['finance', 'ticker', 'stocks', 'strip', 'currency', 'crypto'],
  chrome: 'bare',
  size: { min: { w: 260, h: 28 }, preferred: { w: 960, h: 64 } },
  sources: [SOURCE],
  options: tickerOptions,
  redraw: ({ options }) => ({ everyMs: Math.max(3000, (options as Opts).pageMs || 8000) }),
  render(g, ctx) {
    const c = ctx as unknown as Ctx;
    const o = ctx.options as Opts;
    const { box, kit, theme } = ctx;
    const data = marketsOf(ctx.sources);
    if (!data) return message(g, c, c.t(T.waiting));
    if (!data.watch.length) return message(g, c, c.t(T.addSymbols));
    const items = itemsOf(data, o);
    if (!items.length) {
      const problem = data.problems[0];
      return message(g, c, problem ? problemText(c, problem) : c.t(T.waiting), problem ? theme.colors.warn : undefined);
    }
    if (box.h > STRIP_H) return paintTable(g, c, data, items, Math.max(3000, o.pageMs || 8000));
    // As tall as the strip allows, and small enough for every quote to fit alone in its shortest form.
    let size = clamp(Math.round(box.h * 0.46), 11, 40);
    const shortest = (n: number) => Math.max(...items.map((q) => widthOf(c, g, q.key.replace(/^\^/, ''), { size: n, family: theme.fonts.sansBold }) + n * 1.3 + 4 + widthOf(c, g, q.changePct === undefined ? '—' : fmt.pct(ctx.locale, q.changePct), { size: n, family: theme.fonts.sansBold })));
    while (size > 11 && shortest(size) > box.w - 2 * Math.round(size * 0.6)) size--;
    const pad = Math.round(size * 0.6);
    const gap = Math.round(size * 1.6);
    const maxW = box.w - 2 * pad;
    const cells = cellsOf(g, c, items, size, maxW);
    const pages = pagesOf(cells.map((x) => x.w), maxW, gap);
    const page = pages[Math.floor(ctx.now / Math.max(3000, o.pageMs || 8000)) % pages.length]!;
    const trend = trendColors(theme, data.risesIn, ctx.locale);
    const fam = theme.fonts;
    const base = box.y + box.h / 2 + size * 0.36;
    let x = box.x + pad;
    clipped(g, box, () => page.forEach((i, n) => {
      const cell = cells[i]!;
      const color = colorOf(trend, cell.q.change);
      const signal = signalOf(cell.q, lineOf(data, cell.q.key));
      if (n) {
        g.fillStyle = theme.colors.inkFaint;
        g.beginPath();
        g.arc(x - gap / 2, base - size * 0.32, Math.max(1.5, size * 0.07), 0, Math.PI * 2);
        g.fill();
      }
      if (signal) {
        g.fillStyle = signal.level === 'alert' ? theme.colors.alert : theme.colors.warn;
        g.fillRect(x, box.y + box.h - Math.max(2, box.h * 0.06), cell.w, Math.max(2, box.h * 0.06));
      }
      x += kit.drawTracked(g, cell.name, x, base, { size, family: fam.sansBold, color: theme.colors.inkDim });
      if (cell.price) {
        x += size * 0.5;
        x += kit.drawTracked(g, cell.price, x, base, { size, family: fam.sans, color: resting(cell.q) ? theme.colors.inkDim : theme.colors.ink });
      }
      x += size * 0.5;
      const aw = size * 0.8;
      arrow(g, x + aw / 2, base - size * 0.34, aw * 0.85, cell.q.change, color);
      x += aw + 4;
      x += kit.drawTracked(g, cell.pct, x, base, { size, family: fam.sansBold, color });
      x += gap;
    }));
  },
  urgent: ({ sources, options }) => {
    const data = marketsOf(sources);
    return itemsOf(data, options as Opts).some((q) => needsYou(q, lineOf(data, q.key)));
  },
  idle: ({ sources, options }) => {
    const items = itemsOf(marketsOf(sources), options as Opts);
    return items.length > 0 && items.every(resting);
  },
  empty: ({ sources, options }) => {
    const data = marketsOf(sources);
    return !!data && data.watch.length > 0 && !itemsOf(data, options as Opts).length && !data.problems.length;
  },
  demo: ({ now }) => ({ sources: { [SOURCE]: demoData(now) } }),
});
