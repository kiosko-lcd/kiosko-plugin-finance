/**
 * `finance/quote`: one symbol, big: its price, the day's change with an
 * arrow in the colour of rises or falls, the day's curve, and below, who it
 * comes from, when, and whether its market is open. A price level crossed or
 * a big day's move (the watchlist's thresholds) frames it in amber or red and
 * keeps the tile.
 */
import { defineWidget, t, type Graphics } from '@kiosko/sdk';
import { colorOf, trendColors } from './colors.ts';
import { demoData } from './demo.ts';
import { arrow, clamp, clipped, drawCurve, fitPieces, fitText, isLate, lineHeight, lineOf, marketsOf, message, MIN_PX, needsYou, PHASE, PROVIDER_NAME, problemText, resting, rgba, signalOf, SPAN, T, truncName, whenText, widthOf, type Box, type Ctx, type Piece } from './draw.ts';
import * as fmt from './format.ts';
import { L } from './i18n.ts';
import { SOURCE } from './source.ts';
import type { FinanceData, Quote } from './types.ts';

export const quoteOptions = t.object({
  symbol: t.string({
    label: L('Symbol', 'Símbolo', 'Symbol', '代码', '代號'),
    choices: { source: SOURCE, list: 'symbols' },
    help: L('One of your watchlist (Settings → Data sources → Markets). Empty: the first.', 'Uno de tus valores (Ajustes → Fuentes de datos → Mercados). Vacío: el primero.', 'Eines aus deiner Watchlist (Einstellungen → Datenquellen → Märkte). Leer: das erste.', '自选列表中的一项（设置 → 数据源 → 行情）。留空：第一项。', '自選清單中的一項（設定 → 資料來源 → 行情）。留空：第一項。'),
  }),
  showCurve: t.boolean({ default: true, label: L('The day’s curve', 'La curva del día', 'Der Tagesverlauf', '当日走势', '當日走勢') }),
});
type Opts = { symbol: string; showCurve: boolean };

/** The quote the widget is about, or what to say instead. */
export function pick(data: FinanceData | undefined, symbol: string): { quote: Quote } | { say: 'waiting' | 'add' | 'missing' | 'problem'; problem?: FinanceData['problems'][number] } {
  if (!data) return { say: 'waiting' };
  if (!data.watch.length) return { say: 'add' };
  const key = symbol.trim() || data.watch[0]!.symbol;
  const quote = data.quotes.find((q) => q.key === key) ?? data.quotes.find((q) => q.key.toUpperCase() === key.toUpperCase());
  if (quote) return { quote };
  const problem = data.problems.find((p) => p.key?.toUpperCase() === key.toUpperCase());
  if (problem) return { say: 'problem', problem };
  return { say: data.watch.some((w) => w.symbol.toUpperCase() === key.toUpperCase()) ? 'waiting' : 'missing' };
}

/** The footer's pieces, most important first: the threshold crossed, the market's phase, when, who. */
export function footerPieces(ctx: Pick<Ctx, 't' | 'fmt' | 'locale' | 'now'>, q: Quote): Piece[] {
  const out: Piece[] = [];
  if (q.market) out.push({ long: ctx.t(q.market.holiday ? PHASE.holiday : PHASE[q.market.phase]) });
  if (q.provider === 'ecb') {
    out.push({ long: `${ctx.t(T.ecbRate)} · ${whenText(ctx, q.asOf)}`, short: `${ctx.t(T.ecbShort)} · ${whenText(ctx, q.asOf)}` });
    return out;
  }
  const late = isLate(q);
  out.push({ long: late ? `${whenText(ctx, q.asOf)} (${ctx.t(T.late)})` : whenText(ctx, q.asOf), short: whenText(ctx, q.asOf) });
  out.push({ long: PROVIDER_NAME[q.provider] });
  return out;
}

const phaseColor = (ctx: Ctx, q: Quote) => {
  const c = ctx.theme.colors;
  if (!q.market) return null;
  return q.market.phase === 'open' ? c.accent : q.market.phase === 'closed' ? c.inkFaint : c.warn;
};

/** A strip too short for lines: name, price and change on one line, the curve after them if there is room. */
function paintLine(g: Graphics, ctx: Ctx, q: Quote, data: FinanceData, o: { showCurve: boolean }): void {
  const { box, theme, kit } = ctx;
  const c = theme.colors;
  const fam = theme.fonts;
  const color = colorOf(trendColors(theme, data.risesIn, ctx.locale), q.change);
  const signal = signalOf(q, lineOf(data, q.key));
  const size = clamp(Math.round(box.h * 0.46), MIN_PX, 40);
  const pad = Math.round(size * 0.5);
  const base = box.y + box.h / 2 + size * 0.36;
  const right = box.x + box.w - pad;
  const pctText = q.changePct === undefined ? '—' : fmt.pct(ctx.locale, q.changePct);
  const bold = { size, family: fam.sansBold };
  const aw = size * 0.8;
  const pctW = widthOf(ctx, g, pctText, bold);
  let price = fmt.price(ctx.locale, q);
  if (widthOf(ctx, g, price, bold) + pctW + aw + size * 4 > box.w - 2 * pad) price = fmt.priceShort(ctx.locale, q);
  if (widthOf(ctx, g, price, bold) + pctW + aw + size * 2 > box.w - 2 * pad) price = '';
  if (signal) {
    g.fillStyle = signal.level === 'alert' ? c.alert : c.warn;
    g.fillRect(box.x, box.y, 3, box.h);
  }
  // A short tile rather than a strip: the price over the change.
  if (!price && box.h >= 36) return paintTwoLines(g, ctx, q, pctText, color);
  kit.drawTracked(g, pctText, right, base, { ...bold, color, align: 'right' });
  arrow(g, right - pctW - 4 - aw / 2, base - size * 0.34, aw * 0.85, q.change, color);
  let x = right - pctW - aw - 4 - size * 0.5;
  if (price) x -= kit.drawTracked(g, price, x, base, { ...bold, color: resting(q) ? c.inkDim : c.ink, align: 'right' }) + size * 0.5;
  const nameFont = { size, family: fam.sans, color: c.inkDim };
  const nameMax = x - box.x - pad;
  const name = truncName(ctx, g, q.name, Math.min(nameMax, size * 9), nameFont);
  const nameW = name ? widthOf(ctx, g, name, nameFont) : 0;
  if (name && nameW <= nameMax) kit.drawTracked(g, name, box.x + pad, base, nameFont);
  const curveX = box.x + pad + nameW + size * 0.8;
  if (o.showCurve && q.curve && q.curve.length > 1 && x - curveX >= 40) drawCurve(g, { x: curveX, y: box.y + box.h * 0.18, w: x - curveX, h: box.h * 0.64 }, q.curve, color, theme, undefined, resting(q));
}

/** The smallest tile: the price, and the change under it. */
function paintTwoLines(g: Graphics, ctx: Ctx, q: Quote, pctText: string, color: string): void {
  const { box, theme, kit } = ctx;
  const family = theme.fonts.sansBold;
  const x = box.x + 7;
  const w = box.w - 14;
  let price = fmt.price(ctx.locale, q);
  let size = fitText(ctx, g, price, w, { size: Math.round(box.h * 0.46), family });
  if (widthOf(ctx, g, price, { size, family }) > w) price = fmt.priceShort(ctx.locale, q);
  size = fitText(ctx, g, price, w, { size, family });
  kit.drawTracked(g, price, x, box.y + box.h * 0.44, { size, family, color: resting(q) ? theme.colors.inkDim : theme.colors.ink });
  const small = Math.max(MIN_PX, Math.round(size * 0.75));
  const base = box.y + box.h * 0.9;
  arrow(g, x + small * 0.4, base - small * 0.34, small * 0.7, q.change, color);
  kit.drawTracked(g, pctText, x + small * 0.8 + 4, base, { size: small, family, color });
}

export function paintQuote(g: Graphics, ctx: Ctx, q: Quote, data: FinanceData, o: { showCurve: boolean }): void {
  clipped(g, ctx.box, () => (ctx.box.h < 70 ? paintLine(g, ctx, q, data, o) : paintLines(g, ctx, q, data, o)));
}

function paintLines(g: Graphics, ctx: Ctx, q: Quote, data: FinanceData, o: { showCurve: boolean }): void {
  const { box, theme, kit } = ctx;
  const c = theme.colors;
  const trend = trendColors(theme, data.risesIn, ctx.locale);
  const color = colorOf(trend, q.change);
  const signal = signalOf(q, lineOf(data, q.key));
  const pad = clamp(Math.round(Math.min(box.w, box.h) * 0.07), 6, 18);
  const inner: Box = { x: box.x + pad, y: box.y + pad, w: box.w - 2 * pad, h: box.h - 2 * pad };
  const curve = o.showCurve && q.curve && q.curve.length > 1 ? q.curve : undefined;
  const wide = inner.w >= inner.h * 1.8;
  const textW = wide && curve ? Math.round(inner.w * 0.5) : inner.w;

  // The frame of a threshold crossed.
  if (signal) {
    g.strokeStyle = signal.level === 'alert' ? c.alert : c.warn;
    g.lineWidth = clamp(Math.round(Math.min(box.w, box.h) / 60), 2, 4);
    g.strokeRect(box.x + g.lineWidth / 2, box.y + g.lineWidth / 2, box.w - g.lineWidth, box.h - g.lineWidth);
  }

  // Sizes from the box: the price is the thing.
  const fam = theme.fonts;
  const nameSize = clamp(Math.round(inner.h * (wide ? 0.13 : 0.085)), MIN_PX, 26);
  const priceMax = clamp(Math.round(inner.h * (wide ? 0.34 : curve ? 0.2 : 0.32)), 14, 140);
  let priceText = fmt.price(ctx.locale, q);
  let priceSize = fitText(ctx, g, priceText, textW, { size: priceMax, family: fam.sansBold }, MIN_PX);
  if (widthOf(ctx, g, priceText, { size: priceSize, family: fam.sansBold }) > textW) {
    priceText = fmt.priceShort(ctx.locale, q);
    priceSize = fitText(ctx, g, priceText, textW, { size: priceMax, family: fam.sansBold }, MIN_PX);
  }
  const changeSize = clamp(Math.round(priceSize * 0.38), MIN_PX, 34);
  const footSize = clamp(Math.round(changeSize * 0.8), MIN_PX, 22);
  const nameLh = lineHeight(ctx.locale, nameSize);
  const changeLh = lineHeight(ctx.locale, changeSize);
  const footLh = lineHeight(ctx.locale, footSize);
  const priceLh = Math.round(priceSize * 1.12);
  const textBlock = nameLh + priceLh + changeLh;

  // Where the curve goes: beside the words on wide tiles, under them on the rest.
  let curveBox: Box | null = null;
  let top = inner.y;
  if (curve && wide) {
    curveBox = { x: inner.x + textW + pad, y: inner.y + nameLh * 0.3, w: inner.w - textW - pad, h: inner.h - nameLh * 0.3 };
    top = inner.y + Math.max(0, (inner.h - textBlock - footLh) / 2);
  } else if (curve) {
    const room = inner.h - textBlock - footLh - 6;
    if (room >= 18) curveBox = { x: inner.x, y: inner.y + textBlock + 3, w: inner.w, h: room };
  } else {
    top = inner.y + Math.max(0, (inner.h - textBlock - footLh) / 2);
  }

  // The name, and the threshold crossed at the right: over the curve on wide tiles, after the name on the rest.
  let y = top + nameSize * 0.95;
  let nameW = textW;
  if (signal) {
    const tag = `${ctx.t(signal.kind === 'above' ? T.above : signal.kind === 'below' ? T.below : T.moved)} ${signal.kind === 'moved' ? fmt.pct(ctx.locale, signal.value, 0).replace(/^\+/, '±') : fmt.priceShort(ctx.locale, { ...q, price: signal.value })}`;
    const font = { size: nameSize, family: fam.sansBold };
    const w = widthOf(ctx, g, tag, font);
    const color = signal.level === 'alert' ? c.alert : c.warn;
    if (curveBox && wide && w <= curveBox.w) {
      kit.drawTracked(g, tag, inner.x + inner.w, inner.y + nameSize * 0.95, { ...font, color, align: 'right' });
      curveBox = { ...curveBox, y: curveBox.y + nameLh, h: curveBox.h - nameLh };
    } else if (w <= textW * 0.6) {
      kit.drawTracked(g, tag, inner.x + textW, y, { ...font, color, align: 'right' });
      nameW = textW - w - nameSize;
    }
  }
  const nameFont = { size: nameSize, family: fam.sansBold, color: c.inkDim };
  const withSymbol = q.name.toUpperCase() !== q.key.toUpperCase().replace(/^\^/, '') ? `${q.name} · ${q.key}` : q.name;
  const name = widthOf(ctx, g, withSymbol, nameFont) <= nameW ? withSymbol : truncName(ctx, g, q.name, nameW, nameFont);
  kit.drawTracked(g, name, inner.x, y, nameFont);

  // The price.
  y += priceLh * 0.92;
  kit.drawTracked(g, priceText, inner.x, y, { size: priceSize, family: fam.sansBold, color: c.ink });

  // The change: arrow, percentage, amount, over what.
  y += changeLh;
  const aw = changeSize * 0.9;
  arrow(g, inner.x + aw / 2, y - changeSize * 0.34, aw * 0.9, q.change, color);
  const pieces: Piece[] = q.changePct === undefined ? [{ long: '—' }] : [{ long: fmt.pct(ctx.locale, q.changePct) }, { long: fmt.change(ctx.locale, q, q.change ?? 0) }, { long: ctx.t(SPAN[q.span]) }];
  const changeText = fitPieces(g, ctx, pieces, textW - aw - 6, { size: changeSize, family: fam.sansBold });
  kit.drawTracked(g, changeText, inner.x + aw + 6, y, { size: changeSize, family: fam.sansBold, color });

  // The curve.
  if (curveBox && curve) drawCurve(g, curveBox, curve, color, theme, q.span === 'day' ? q.previousClose : undefined, resting(q));

  // The footer: market, when, who.
  const footY = wide || !curveBox ? Math.min(inner.y + inner.h - footSize * 0.3, y + footLh) : inner.y + inner.h - footSize * 0.3;
  const dot = phaseColor(ctx, q);
  let fx = inner.x;
  if (dot) {
    const r = footSize * 0.28;
    g.fillStyle = dot;
    g.beginPath();
    g.arc(fx + r, footY - footSize * 0.34, r, 0, Math.PI * 2);
    g.fill();
    fx += r * 2 + 6;
  }
  const foot = fitPieces(g, ctx, footerPieces(ctx, q), textW - (fx - inner.x), { size: footSize, family: fam.sans });
  if (foot) kit.drawTracked(g, foot, fx, footY, { size: footSize, family: fam.sans, color: rgba(c.inkDim, 1) });
}

export const quote = defineWidget<typeof quoteOptions, undefined>({
  id: 'quote',
  name: L('Quote', 'Cotización', 'Kurs', '行情', '行情'),
  description: L(
    'One stock, index, currency pair or coin, big: its price, the day’s change with an arrow, the day’s curve, and whether its market is open. Amber or red, and it keeps the tile, when a price level or a day’s move you set is crossed.',
    'Una acción, un índice, un par de divisas o una cripto, en grande: su precio, el cambio del día con flecha, la curva del día y si su mercado está abierto. En ámbar o rojo, y quedándose la tesela, cuando cruza un precio o un movimiento del día que hayas puesto.',
    'Eine Aktie, ein Index, ein Währungspaar oder eine Kryptowährung, groß: Kurs, Tagesänderung mit Pfeil, Tagesverlauf und ob die Börse offen ist. Bernsteinfarben oder rot, und es behält die Kachel, wenn eine Kursmarke oder Tagesbewegung überschritten wird, die du festgelegt hast.',
    '大字显示一只股票、指数、货币对或加密货币：价格、带箭头的当日涨跌、当日走势，以及市场是否开盘。突破你设定的价格或当日涨跌幅时，以琥珀色或红色显示并占用方块。',
    '大字顯示一檔股票、指數、貨幣對或加密貨幣：價格、帶箭頭的當日漲跌、當日走勢，以及市場是否開盤。突破你設定的價格或當日漲跌幅時，以琥珀色或紅色顯示並占用方塊。',
  ),
  icon: 'trending-up',
  category: 'info',
  tags: ['finance', 'stocks', 'quote', 'index', 'currency', 'crypto', 'market'],
  size: { min: { w: 170, h: 90 }, preferred: { w: 480, h: 240 } },
  sources: [SOURCE],
  options: quoteOptions,
  redraw: 'minute',
  render(g, ctx) {
    const c = ctx as unknown as Ctx;
    const data = marketsOf(ctx.sources);
    const got = pick(data, (ctx.options as Opts).symbol);
    if ('quote' in got) return paintQuote(g, c, got.quote, data!, ctx.options as Opts);
    if (got.say === 'problem') return message(g, c, problemText(c, got.problem!), ctx.theme.colors.warn);
    message(g, c, c.t(got.say === 'add' ? T.addSymbols : got.say === 'missing' ? T.notInList : T.waiting));
  },
  urgent: ({ sources, options }) => {
    const data = marketsOf(sources);
    const got = pick(data, (options as Opts).symbol);
    return 'quote' in got && needsYou(got.quote, lineOf(data, got.quote.key));
  },
  idle: ({ sources, options }) => {
    const got = pick(marketsOf(sources), (options as Opts).symbol);
    return 'quote' in got && resting(got.quote);
  },
  empty: ({ sources, options }) => {
    const got = pick(marketsOf(sources), (options as Opts).symbol);
    return 'say' in got && got.say === 'missing';
  },
  demo: ({ now }) => ({ sources: { [SOURCE]: demoData(now) }, options: { symbol: 'AAPL', showCurve: true } }),
});
