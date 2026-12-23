/**
 * `finance/portfolio`: what your positions are worth, in one currency, and
 * how they moved today and since you bought them. The positions are options
 * of the widget: they stay in your config on this machine and are never sent
 * anywhere (only the symbols' prices are asked for, through the watchlist).
 * Other currencies are converted with the ECB's reference rates; a position
 * that can't be converted is left out of the total and said so.
 *
 * `showAmounts` off shows percentages only: for a panel others can see.
 */
import { defineWidget, t, type Graphics } from '@kiosko/sdk';
import { colorOf, trendColors } from './colors.ts';
import { DEMO_POSITIONS, demoData } from './demo.ts';
import { arrow, clamp, fitPieces, fitText, lineHeight, marketsOf, message, MIN_PX, resting, T, truncName, widthOf, type Box, type Ctx, type Piece } from './draw.ts';
import * as fmt from './format.ts';
import { L } from './i18n.ts';
import { SOURCE } from './source.ts';
import type { FinanceData, Quote, Rates } from './types.ts';

const CURRENCIES = ['auto', 'EUR', 'USD', 'GBP', 'CHF', 'JPY', 'CNY', 'HKD', 'TWD'] as const;

export const portfolioOptions = t.object({
  positions: t.list(
    t.object({
      symbol: t.string({ label: L('Symbol', 'Símbolo', 'Symbol', '代码', '代號'), choices: { source: SOURCE, list: 'symbols' } }),
      quantity: t.number({ default: 0, min: 0, label: L('How many', 'Cuántas', 'Wie viele', '数量', '數量') }),
      cost: t.number({ default: 0, min: 0, label: L('Bought at (each)', 'Compradas a (cada una)', 'Gekauft zu (je)', '买入价（每股/每枚）', '買入價（每股/每枚）'), help: L('In the symbol’s own currency. 0 = don’t show the gain.', 'En la moneda del valor. 0 = no mostrar la ganancia.', 'In der Währung des Symbols. 0 = Gewinn nicht zeigen.', '以该代码自身的货币计。0 = 不显示盈亏。', '以該代號自身的貨幣計。0 = 不顯示損益。') }),
    }),
    {
      max: 30,
      label: L('Your positions', 'Tus posiciones', 'Deine Positionen', '你的持仓', '你的持倉'),
      help: L('Kept in your config on this machine; never sent anywhere. Each symbol must be in your watchlist.', 'Se guardan en tu configuración, en este equipo; nunca se envían a ningún sitio. Cada símbolo tiene que estar en tus valores.', 'Bleiben in deiner Konfiguration auf diesem Rechner; werden nie irgendwohin gesendet. Jedes Symbol muss in deiner Watchlist sein.', '保存在本机的配置中，绝不会发送到任何地方。每个代码都必须在你的自选列表中。', '儲存在本機的設定中，絕不會傳送到任何地方。每個代號都必須在你的自選清單中。'),
    },
  ),
  currency: t.enum(CURRENCIES, { default: 'auto', label: L('In', 'En', 'In', '计价货币', '計價貨幣'), labels: { auto: L('By your language', 'Según tu idioma', 'Nach deiner Sprache', '按你的语言', '依你的語言') } }),
  showAmounts: t.boolean({ default: true, label: L('Show amounts', 'Mostrar importes', 'Beträge zeigen', '显示金额', '顯示金額'), help: L('Off: percentages only, for a panel others can see.', 'Desactivado: solo porcentajes, para un panel que ven otros.', 'Aus: nur Prozente, für ein Panel, das andere sehen.', '关闭：只显示百分比，适合别人也能看到的屏幕。', '關閉：只顯示百分比，適合別人也看得到的螢幕。') }),
});
type Position = { symbol: string; quantity: number; cost: number };
type Opts = { positions: Position[]; currency: (typeof CURRENCIES)[number]; showAmounts: boolean };

/**
 * The currency to add up in when the user didn't choose: their language's, if the ECB's rates can convert
 * to it (they have no Taiwan dollar), else US dollars.
 */
export function currencyFor(choice: string, locale: string, rates?: Rates): string {
  if (choice && choice !== 'auto') return choice;
  const mine = localCurrency(locale);
  return !rates || rates.perEuro[mine] ? mine : 'USD';
}

function localCurrency(locale: string): string {
  const l = locale.toLowerCase();
  if (l.startsWith('zh-hant') || l === 'zh-tw') return 'TWD';
  if (l.startsWith('zh')) return 'CNY';
  if (/^(es|de|fr|it|nl|pt)/.test(l)) return 'EUR';
  if (l.startsWith('ja')) return 'JPY';
  if (l === 'en-gb') return 'GBP';
  return 'USD';
}

/** An amount from one currency to another through the euro, or undefined when the ECB doesn't have both. */
export function convert(amount: number, from: string, to: string, rates: Rates | undefined): number | undefined {
  if (from === to) return amount;
  const a = rates?.perEuro[from];
  const b = rates?.perEuro[to];
  return a && b ? (amount / a) * b : undefined;
}

export interface Held {
  q: Quote;
  value: number;
  day: number;
  gain?: number;
  cost?: number;
}

export interface Book {
  currency: string;
  held: Held[];
  total: number;
  day: number;
  dayPct?: number;
  gain?: number;
  gainPct?: number;
  /** Positions left out: not in the watchlist or no price yet, and the ones that can't be converted. */
  missing: number;
  unconverted: number;
}

/** The portfolio added up (exported for the tests). */
export function bookOf(data: FinanceData, positions: Position[], currency: string): Book {
  const held: Held[] = [];
  let missing = 0;
  let unconverted = 0;
  for (const p of positions ?? []) {
    if (!p?.symbol || !(p.quantity > 0)) continue;
    const q = data.quotes.find((x) => x.key.toUpperCase() === p.symbol.trim().toUpperCase());
    if (!q) {
      missing++;
      continue;
    }
    const from = q.currency;
    const value = from ? convert(p.quantity * q.price, from, currency, data.rates) : undefined;
    if (value === undefined) {
      unconverted++;
      continue;
    }
    const day = convert(p.quantity * (q.change ?? 0), from!, currency, data.rates) ?? 0;
    const cost = p.cost > 0 ? convert(p.quantity * p.cost, from!, currency, data.rates) : undefined;
    held.push({ q, value, day, ...(cost !== undefined ? { cost, gain: value - cost } : {}) });
  }
  const total = held.reduce((s, h) => s + h.value, 0);
  const day = held.reduce((s, h) => s + h.day, 0);
  const costed = held.filter((h) => h.cost !== undefined);
  const cost = costed.reduce((s, h) => s + h.cost!, 0);
  const gain = costed.reduce((s, h) => s + h.gain!, 0);
  return {
    currency,
    held: held.sort((a, b) => b.value - a.value),
    total,
    day,
    ...(total - day > 0 ? { dayPct: (day / (total - day)) * 100 } : {}),
    ...(costed.length && cost > 0 ? { gain, gainPct: (gain / cost) * 100 } : {}),
    missing,
    unconverted,
  };
}

const TODAY = L('today', 'hoy', 'heute', '今日', '今日');
const SINCE = L('since bought', 'desde la compra', 'seit Kauf', '买入以来', '買入以來');
const MORE = { en: { one: '+{n} more', other: '+{n} more' }, es: { one: '+{n} más', other: '+{n} más' }, de: { one: '+{n} weitere', other: '+{n} weitere' }, 'zh-Hans': { other: '另有 {n} 项' }, 'zh-Hant': { other: '另有 {n} 項' } };
const LEFT_OUT = L('{n} left out', '{n} sin contar', '{n} nicht gezählt', '{n} 项未计入', '{n} 項未計入');

function paint(g: Graphics, ctx: Ctx, data: FinanceData, o: Opts): void {
  const { box, kit, theme } = ctx;
  const c = theme.colors;
  const fam = theme.fonts;
  const book = bookOf(data, o.positions, currencyFor(o.currency, ctx.locale, data.rates));
  if (!book.held.length) {
    if (!o.positions?.some((p) => p?.symbol && p.quantity > 0)) return message(g, ctx, ctx.t(L('Add your positions in this widget’s options', 'Añade tus posiciones en las opciones de este widget', 'Füge deine Positionen in den Optionen dieses Widgets hinzu', '在此小组件的选项中添加持仓', '在此小工具的選項中加入持倉')));
    if (book.unconverted) return message(g, ctx, ctx.t(L(`The ECB’s rates can’t convert them to ${book.currency}: choose another currency`, `Los cambios del BCE no pueden pasarlas a ${book.currency}: elige otra moneda`, `Die EZB-Kurse können sie nicht in ${book.currency} umrechnen: wähle eine andere Währung`, `欧洲央行汇率无法将其换算为 ${book.currency}：请选择其他货币`, `歐洲央行匯率無法將其換算為 ${book.currency}：請選擇其他貨幣`)), theme.colors.warn);
    return message(g, ctx, ctx.t(T.waiting));
  }
  const trend = trendColors(theme, data.risesIn, ctx.locale);
  const pad = clamp(Math.round(Math.min(box.w, box.h) * 0.07), 6, 18);
  const inner: Box = { x: box.x + pad, y: box.y + pad, w: box.w - 2 * pad, h: box.h - 2 * pad };

  // A long bar: the figures on the left, the positions beside them.
  const wide = inner.w > inner.h * 2.6 && inner.w >= 640;
  const gap = wide ? Math.round(inner.w * 0.04) : 0;
  const figW = wide ? Math.round((inner.w - gap) * 0.45) : inner.w;

  // The big figure: the total, or today's percentage when amounts are hidden.
  const big = o.showAmounts ? fmt.money(ctx.locale, book.total, book.currency) : book.dayPct !== undefined ? fmt.pct(ctx.locale, book.dayPct) : '—';
  const bigMax = clamp(Math.round(inner.h * (wide ? 0.42 : 0.3)), 14, 160);
  let bigText = big;
  let bigSize = fitText(ctx, g, bigText, figW, { size: bigMax, family: fam.sansBold });
  if (o.showAmounts && widthOf(ctx, g, bigText, { size: bigSize, family: fam.sansBold }) > figW) {
    bigText = fmt.money(ctx.locale, book.total, book.currency, true);
    bigSize = fitText(ctx, g, bigText, figW, { size: bigMax, family: fam.sansBold });
  }
  const lineSize = clamp(Math.round(Math.min(bigSize * 0.36, Math.max(28, figW / 22))), MIN_PX, 48);
  const lh = lineHeight(ctx.locale, lineSize);
  const figH = bigSize * 0.95 + lh * (book.gain !== undefined ? 2.3 : 1.3);
  let y = inner.y + bigSize * 0.95 + (wide ? Math.max(0, (inner.h - figH) / 2) : 0);
  kit.drawTracked(g, bigText, inner.x, y, { size: bigSize, family: fam.sansBold, color: o.showAmounts ? c.ink : colorOf(trend, book.day) });

  // Today, and since bought: arrow, amount, percentage, whole pieces only.
  const line = (amount: number, pctValue: number | undefined, label: string) => {
    y += lh;
    if (y > inner.y + inner.h) return;
    const color = colorOf(trend, amount);
    const aw = lineSize * 0.8;
    arrow(g, inner.x + aw / 2, y - lineSize * 0.34, aw * 0.85, amount, color);
    const pieces: Piece[] = [];
    if (pctValue !== undefined) pieces.push({ long: fmt.pct(ctx.locale, pctValue) });
    if (o.showAmounts) pieces.unshift({ long: fmt.moneyChange(ctx.locale, amount, book.currency) });
    pieces.push({ long: label });
    const text = fitPieces(g, ctx, pieces, figW - aw - 6, { size: lineSize, family: fam.sansBold });
    if (text) kit.drawTracked(g, text, inner.x + aw + 6, y, { size: lineSize, family: fam.sansBold, color });
  };
  line(book.day, book.dayPct, ctx.t(TODAY));
  if (book.gain !== undefined) line(book.gain, book.gainPct, ctx.t(SINCE));

  // The positions, biggest first, as many as fit: name, weight, today's change.
  const side: Box = wide ? { x: inner.x + figW + gap, y: inner.y, w: inner.w - figW - gap, h: inner.h } : { ...inner, y: y + lineSize * 0.5, h: inner.y + inner.h - y - lineSize * 0.5 };
  const noteH = book.missing + book.unconverted ? lineHeight(ctx.locale, MIN_PX) : 0;
  const n = book.held.length;
  const each = (side.h - noteH) / n;
  // The largest size that shows them all in a line each; where height is to spare (a column), in two lines with
  // the weight as a bar; and where they don't all fit, the size that goes with the figures.
  const base = clamp(Math.round(lineSize * 0.85), MIN_PX, 22);
  const one = Math.floor(Math.min(each / (lineHeight(ctx.locale, 100) / 100), side.w / 17));
  const two = Math.floor(Math.min(each / 4.2, side.w / 12));
  const tall = two > one;
  const all = lineHeight(ctx.locale, 12) <= each;
  const rowSize = clamp(tall ? two : all ? Math.max(12, one) : base, MIN_PX, 56);
  const rowLh = tall ? Math.min(each, rowSize * 5.2) : all ? Math.max(lineHeight(ctx.locale, rowSize), wide ? each : Math.min(each, rowSize * 1.8)) : lineHeight(ctx.locale, rowSize);
  let rows = all ? n : Math.max(0, Math.floor((side.h - noteH) / rowLh));
  // Positions that don't fit are counted, never left out in silence.
  if (rows > 0 && rows < n) rows -= 1;
  const hidden = n - Math.min(rows, n);
  const font = { size: rowSize, family: fam.sans };
  const baseOf = (i: number) => side.y + i * rowLh + (tall ? rowSize * 1.1 : rowLh / 2 + rowSize * 0.36);
  book.held.slice(0, Math.max(0, rows)).forEach((h, i) => {
    const by = baseOf(i);
    const color = colorOf(trend, h.q.change);
    const pctText = h.q.changePct === undefined ? '—' : fmt.pct(ctx.locale, h.q.changePct);
    const weight = book.total > 0 ? fmt.pct(ctx.locale, (h.value / book.total) * 100, 0).replace(/^\+/, '') : '';
    const pw = widthOf(ctx, g, pctText, font);
    kit.drawTracked(g, pctText, side.x + side.w, by, { ...font, color, align: 'right' });
    if (tall) {
      const small = { size: Math.max(MIN_PX, Math.round(rowSize * 0.72)), family: fam.sans, color: c.inkDim };
      if (weight) kit.drawTracked(g, weight, side.x + side.w, by + rowSize * 1.15, { ...small, align: 'right' });
      if (o.showAmounts) kit.drawTracked(g, fmt.money(ctx.locale, h.value, book.currency), side.x, by + rowSize * 1.15, small);
      const barH = Math.max(3, Math.round(rowSize * 0.22));
      g.fillStyle = c.surfaceEdge;
      g.fillRect(side.x, by + rowSize * 1.5, side.w, barH);
      g.fillStyle = c.inkDim;
      g.fillRect(side.x, by + rowSize * 1.5, side.w * (book.total > 0 ? h.value / book.total : 0), barH);
    }
    const ww = weight ? widthOf(ctx, g, weight, font) : 0;
    const roomForWeight = !tall && side.w - pw - ww - rowSize * 5 > 0;
    if (weight && roomForWeight) kit.drawTracked(g, weight, side.x + side.w - pw - rowSize, by, { ...font, color: c.inkDim, align: 'right' });
    const nameW = side.w - pw - rowSize - (roomForWeight ? ww + rowSize : 0);
    kit.drawTracked(g, truncName(ctx, g, h.q.name, nameW, font), side.x, by, { ...font, color: resting(h.q) ? c.inkDim : c.ink });
  });
  if (hidden > 0 && rows > 0) {
    const more = ctx.plural(hidden, MORE);
    if (widthOf(ctx, g, more, font) <= side.w) kit.drawTracked(g, more, side.x, baseOf(rows), { ...font, color: c.inkFaint });
  }
  if (noteH) {
    const note = ctx.t(LEFT_OUT).replace('{n}', String(book.missing + book.unconverted));
    if (widthOf(ctx, g, note, { size: MIN_PX, family: fam.sans }) <= inner.w) kit.drawTracked(g, note, inner.x, inner.y + inner.h - 2, { size: MIN_PX, family: fam.sans, color: c.inkFaint });
  }
}

export const portfolio = defineWidget<typeof portfolioOptions, undefined>({
  id: 'portfolio',
  name: L('Portfolio', 'Cartera', 'Depot', '持仓', '持倉'),
  description: L(
    'What your positions are worth in one currency, how they moved today and since you bought them, biggest first. The positions stay in your config on this machine and are never sent anywhere; amounts can be hidden.',
    'Lo que valen tus posiciones en una moneda, cómo se han movido hoy y desde que las compraste, las mayores primero. Las posiciones se quedan en tu configuración, en este equipo, y nunca se envían; los importes se pueden ocultar.',
    'Was deine Positionen in einer Währung wert sind, wie sie sich heute und seit dem Kauf bewegt haben, die größten zuerst. Die Positionen bleiben in deiner Konfiguration auf diesem Rechner und werden nie gesendet; Beträge lassen sich ausblenden.',
    '你的持仓以一种货币计的总值、今日和买入以来的涨跌，大的在前。持仓保存在本机配置中，绝不会发送；可隐藏金额。',
    '你的持倉以一種貨幣計的總值、今日和買入以來的漲跌，大的在前。持倉儲存在本機設定中，絕不會傳送；可隱藏金額。',
  ),
  icon: 'wallet',
  category: 'info',
  tags: ['finance', 'portfolio', 'stocks', 'crypto', 'investments'],
  size: { min: { w: 200, h: 100 }, preferred: { w: 480, h: 260 } },
  sources: [SOURCE],
  options: portfolioOptions,
  redraw: 'minute',
  render(g, ctx) {
    const c = ctx as unknown as Ctx;
    const data = marketsOf(ctx.sources);
    if (!data) return message(g, c, c.t(T.waiting));
    paint(g, c, data, ctx.options as Opts);
  },
  idle: ({ sources, options }) => {
    const data = marketsOf(sources);
    if (!data) return false;
    const held = bookOf(data, (options as Opts).positions, 'EUR').held;
    return held.length > 0 && held.every((h) => resting(h.q));
  },
  demo: ({ now }) => ({ sources: { [SOURCE]: demoData(now) }, options: { positions: DEMO_POSITIONS, currency: 'auto', showAmounts: true } }),
});
