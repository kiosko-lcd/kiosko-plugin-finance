/**
 * `finance/ticker`: the watchlist as a strip for the long bar panels: name,
 * price and the day's change, one after another, as many as fit; when they
 * don't all fit, they take turns a page at a time, every screen on the same
 * page at the same time (the page comes from the clock).
 */
import { defineWidget, matchFilter, t, type Graphics } from '@kiosko/sdk';
import { colorOf, trendColors } from './colors.ts';
import { demoData } from './demo.ts';
import { arrow, clamp, clipped, lineOf, marketsOf, message, needsYou, problemText, resting, signalOf, T, widthOf, type Ctx } from './draw.ts';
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
