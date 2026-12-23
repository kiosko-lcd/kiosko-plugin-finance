/**
 * `finance/list`: several quotes, a row each: name, a small curve when there
 * is room, price and the day's change. Names give way when room is short;
 * figures never are cut: the curve goes first, then the price takes its short
 * form, then the price goes, and the change stays.
 */
import { defineWidget, drawEmpty, drawMore, listLayout, listOptions, matchFilter, t, type Graphics } from '@kiosko/sdk';
import { colorOf, trendColors } from './colors.ts';
import { demoData } from './demo.ts';
import { arrow, clamp, drawCurve, lineOf, marketsOf, message, needsYou, problemText, resting, signalOf, T, truncName, widthOf, type Box, type Ctx } from './draw.ts';
import * as fmt from './format.ts';
import { L } from './i18n.ts';
import { SOURCE } from './source.ts';
import type { FinanceData, Quote } from './types.ts';

export const listOpts = t.object({
  ...listOptions({ layouts: ['one-line', 'detailed'] }),
  symbols: t.filter({
    label: L('Symbols', 'Valores', 'Symbole', '代码', '代號'),
    choices: { source: SOURCE, list: 'symbols' },
    help: L('Which of your watchlist; empty: all of it.', 'Cuáles de tus valores; vacío: todos.', 'Welche aus deiner Watchlist; leer: alle.', '显示自选列表中的哪些；留空：全部。', '顯示自選清單中的哪些；留空：全部。'),
  }),
  sort: t.enum(['watchlist', 'moves'] as const, {
    default: 'watchlist',
    label: L('Order', 'Orden', 'Reihenfolge', '排序', '排序'),
    labels: { watchlist: L('As in the watchlist', 'Como en tus valores', 'Wie in der Watchlist', '按自选列表顺序', '依自選清單順序'), moves: L('Biggest moves first', 'Los que más se mueven primero', 'Größte Bewegungen zuerst', '涨跌幅大的在前', '漲跌幅大的在前') },
  }),
  showCurve: t.boolean({ default: true, label: L('Small curves', 'Curvas pequeñas', 'Kleine Verläufe', '小走势图', '小走勢圖') }),
});
type Opts = { rows: number; layout: 'auto' | 'one-line' | 'detailed'; symbols: string[]; sort: 'watchlist' | 'moves'; showCurve: boolean };

/** The quotes the list shows, in its order. */
export function itemsOf(data: FinanceData | undefined, o: Pick<Opts, 'symbols' | 'sort'>): Quote[] {
  const items = (data?.quotes ?? []).filter((q) => matchFilter([q.key, q.name], o.symbols ?? []));
  return o.sort === 'moves' ? [...items].sort((a, b) => Math.abs(b.changePct ?? 0) - Math.abs(a.changePct ?? 0)) : items;
}

function paintRow(g: Graphics, ctx: Ctx, q: Quote, data: FinanceData, row: Box, layout: 'one-line' | 'detailed', textSize: number, detailSize: number, showCurve: boolean): void {
  const { kit, theme } = ctx;
  const c = theme.colors;
  const fam = theme.fonts;
  const trend = trendColors(theme, data.risesIn, ctx.locale);
  const color = colorOf(trend, q.change);
  const signal = signalOf(q, lineOf(data, q.key));
  const gap = Math.max(6, Math.round(textSize * 0.6));
  const font = { size: textSize, family: fam.sansBold };
  const pctText = q.changePct === undefined ? '—' : fmt.pct(ctx.locale, q.changePct);
  const aw = textSize * 0.8;
  const pctW = widthOf(ctx, g, pctText, font) + aw + 4;
  // The price: long, short, or left out whole.
  let priceText = fmt.price(ctx.locale, q);
  const minName = Math.min(row.w * 0.25, textSize * 4);
  // On two lines the change is under the price, not beside it.
  const beside = (layout === 'one-line' ? pctW + gap : 0) + gap + minName;
  if (widthOf(ctx, g, priceText, font) + beside > row.w) priceText = fmt.priceShort(ctx.locale, q);
  if (widthOf(ctx, g, priceText, font) + beside > row.w) priceText = '';
  const priceW = priceText ? widthOf(ctx, g, priceText, font) : 0;

  if (signal) {
    g.fillStyle = signal.level === 'alert' ? c.alert : c.warn;
    g.fillRect(row.x, row.y + row.h * 0.18, 3, row.h * 0.64);
  }
  const lx = row.x + (signal ? 8 : 0);
  const right = row.x + row.w;
  if (layout === 'one-line') {
    const base = row.y + row.h / 2 + textSize * 0.36;
    kit.drawTracked(g, pctText, right, base, { ...font, color, align: 'right' });
    arrow(g, right - pctW + aw / 2, base - textSize * 0.34, aw * 0.85, q.change, color);
    if (priceText) kit.drawTracked(g, priceText, right - pctW - gap, base, { ...font, color: resting(q) ? c.inkDim : c.ink, align: 'right' });
    const nameRight = right - pctW - gap - (priceText ? priceW + gap : 0);
    // The small curve, between the name and the price, where there is room for both.
    let nameW = nameRight - lx;
    const curveW = Math.min(row.w * 0.22, nameW - Math.max(minName, textSize * 5));
    if (showCurve && q.curve && q.curve.length > 1 && curveW >= 36 && row.h >= 18) {
      drawCurve(g, { x: nameRight - curveW, y: row.y + row.h * 0.18, w: curveW - gap / 2, h: row.h * 0.64 }, q.curve, color, theme, undefined, resting(q));
      nameW -= curveW;
    }
    const nameFont = { size: textSize, family: fam.sans, color: c.ink };
    kit.drawTracked(g, truncName(ctx, g, q.name, Math.max(0, nameW - gap / 2), nameFont), lx, base, nameFont);
    return;
  }
  // Detailed: the name and price above, the symbol and change below.
  const lh = row.h / 2;
  const base1 = row.y + lh * 0.5 + textSize * 0.42;
  const base2 = row.y + lh + lh * 0.5 + detailSize * 0.42;
  const dfont = { size: detailSize, family: fam.sans };
  if (priceText) kit.drawTracked(g, priceText, right, base1, { ...font, color: resting(q) ? c.inkDim : c.ink, align: 'right' });
  const nameFont = { size: textSize, family: fam.sansBold, color: c.ink };
  kit.drawTracked(g, truncName(ctx, g, q.name, Math.max(0, right - lx - priceW - gap), nameFont), lx, base1, nameFont);
  const changeText = q.changePct === undefined ? '—' : widthOf(ctx, g, `${fmt.change(ctx.locale, q, q.change ?? 0)}  ${pctText}`, dfont) + aw + 4 <= row.w * 0.6 ? `${fmt.change(ctx.locale, q, q.change ?? 0)}  ${pctText}` : pctText;
  const cw = widthOf(ctx, g, changeText, dfont);
  kit.drawTracked(g, changeText, right, base2, { ...dfont, color, align: 'right' });
  arrow(g, right - cw - 4 - aw / 2, base2 - detailSize * 0.34, aw * 0.8, q.change, color);
  const sub = q.name.toUpperCase() === q.key.toUpperCase() ? '' : q.key;
  const left = right - cw - aw - 10;
  if (showCurve && q.curve && q.curve.length > 1 && left - lx > detailSize * 8) {
    const subW = sub ? widthOf(ctx, g, sub, dfont) + gap : 0;
    const curveW = Math.min(left - lx - subW, row.w * 0.3);
    if (curveW >= 30) drawCurve(g, { x: left - curveW, y: row.y + lh + 2, w: curveW - 4, h: lh - 4 }, q.curve, color, theme, undefined, resting(q));
  }
  if (sub) kit.drawTracked(g, truncName(ctx, g, sub, Math.max(0, left - lx - (showCurve ? row.w * 0.3 : 0)), dfont), lx, base2, { ...dfont, color: c.inkDim });
}

/** The largest size, up to `max`, at which every name fits whole with its figures (and curve); never under what a small tile gets. */
function rowsSize(g: Graphics, ctx: Ctx, data: Quote[], w: number, layout: 'one-line' | 'detailed', max: number, showCurve: boolean): number {
  const { sans, sansBold } = ctx.theme.fonts;
  const em = (text: string, family: string) => widthOf(ctx, g, text, { size: 100, family }) / 100;
  const widest = Math.max(...data.map((q) => {
    const words = Math.min(9, em(q.name, layout === 'one-line' ? sans : sansBold)) + em(fmt.price(ctx.locale, q), sansBold);
    return layout === 'one-line' ? words + em(q.changePct === undefined ? '—' : fmt.pct(ctx.locale, q.changePct), sansBold) + 2.6 : words + 0.8;
  }));
  return Math.round(clamp((w * (layout === 'one-line' && showCurve ? 0.78 : 0.97)) / widest, Math.min(max, 22), max));
}

export const list = defineWidget<typeof listOpts, undefined>({
  id: 'list',
  name: L('Quotes', 'Cotizaciones', 'Kurse', '行情列表', '行情列表'),
  description: L(
    'Several of your watchlist, a row each: name, a small curve, price and the day’s change. The ones past a threshold get an amber or red mark; one that needs you keeps the tile.',
    'Varios de tus valores, uno por fila: nombre, una curva pequeña, precio y cambio del día. Los que cruzan un umbral llevan una marca ámbar o roja; uno que te necesita se queda la tesela.',
    'Mehrere aus deiner Watchlist, je eine Zeile: Name, kleiner Verlauf, Kurs und Tagesänderung. Die über einer Schwelle bekommen eine bernsteinfarbene oder rote Markierung; eines, das dich braucht, behält die Kachel.',
    '自选列表中的多项，每行一项：名称、小走势图、价格和当日涨跌。越过阈值的会有琥珀色或红色标记；需要你注意时占用方块。',
    '自選清單中的多項，每行一項：名稱、小走勢圖、價格和當日漲跌。越過門檻的會有琥珀色或紅色標記；需要你注意時占用方塊。',
  ),
  icon: 'list',
  category: 'info',
  tags: ['finance', 'stocks', 'watchlist', 'quotes', 'currency', 'crypto'],
  size: { min: { w: 200, h: 80 }, preferred: { w: 480, h: 300 } },
  sources: [SOURCE],
  options: listOpts,
  redraw: 'minute',
  render(g, ctx) {
    const c = ctx as unknown as Ctx;
    const o = ctx.options as Opts;
    const data = marketsOf(ctx.sources);
    if (!data) return message(g, c, c.t(T.waiting));
    if (!data.watch.length) return message(g, c, c.t(T.addSymbols));
    const items = itemsOf(data, o);
    if (!items.length) {
      const problem = data.problems.find((p) => !p.key || matchFilter(p.key, o.symbols ?? []));
      if (problem) return message(g, c, problemText(c, problem), ctx.theme.colors.warn);
      return drawEmpty(g, ctx, ctx.t(T.waiting));
    }
    // A long bar: two columns of rows, unless a number of rows was asked for.
    const { box } = ctx;
    const cols = !o.rows && items.length > 3 && box.w >= 800 && box.w > box.h * 3 ? 2 : 1;
    const gap = cols > 1 ? Math.round(box.w * 0.03) : 0;
    const colW = (box.w - gap) / cols;
    const plan = listLayout({ ...box, w: colW }, Math.ceil(items.length / cols), o, {
      sizes: { 'one-line': { min: 22, max: 48 }, detailed: { min: 42, max: 84 } },
      // Two lines only where each still reads big; a long bar reads better one line each.
      auto: (box, n) => (box.h / n >= 72 && box.w >= 260 && box.w < box.h * 3 ? 'detailed' : 'one-line'),
    });
    const shown = items.slice(0, cols * plan.shown);
    const textSize = Math.max(11, rowsSize(g, c, shown, colW, plan.layout, plan.textSize, o.showCurve));
    const detailSize = clamp(plan.detailSize, 11, Math.max(16, Math.round(Math.min(textSize * 0.75, colW / 26))));
    shown.forEach((q, i) => {
      const row = plan.rows[i % plan.shown]!;
      paintRow(g, c, q, data, { ...row, x: row.x + Math.floor(i / plan.shown) * (colW + gap) }, plan.layout, textSize, detailSize, o.showCurve);
    });
    drawMore(g, ctx, { ...plan, hidden: items.length - shown.length }, {});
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
