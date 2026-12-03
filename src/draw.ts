/**
 * Drawing the widgets share, and the words they share: providers, market
 * phases, what is wrong. Everything is sized from the box; a figure is never
 * cut: a line that is short of room takes shorter forms or leaves a piece
 * out whole.
 */
import type { Graphics, Localized, RenderContext, Theme } from '@kiosko/sdk';
import { L } from './i18n.ts';
import { SOURCE } from './source.ts';
import type { FinanceData, MarketPhase, Point, Problem, ProviderId, Quote, WatchItem } from './types.ts';

export type Ctx = RenderContext<any, any>;
export type Box = { x: number; y: number; w: number; h: number };

/** The smallest text drawn, in px of the box: readable on a panel across the desk. */
export const MIN_PX = 11;
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** The source's data, if it has come. */
export const marketsOf = (sources: Record<string, unknown> | undefined) => sources?.[SOURCE] as FinanceData | undefined;

/** Paints inside the box only. */
export function clipped(g: Graphics, box: Box, paint: () => void): void {
  g.save();
  g.beginPath();
  g.rect(box.x, box.y, box.w, box.h);
  g.clip();
  try {
    paint();
  } finally {
    g.restore();
  }
}

/** The largest size, up to `font.size`, at which `text` fits in `maxW` (never under `min`). */
export function fitText(ctx: Pick<Ctx, 'kit'>, g: Graphics, text: string, maxW: number, font: { size: number; family: string }, min = MIN_PX): number {
  const w = ctx.kit.measureTracked(g, text, { ...font, size: 100 });
  let size = w > 0 ? Math.min(font.size, Math.floor((100 * maxW) / w)) : font.size;
  while (size > min && ctx.kit.measureTracked(g, text, { ...font, size }) > maxW) size--;
  return Math.max(min, size);
}

export const widthOf = (ctx: Pick<Ctx, 'kit'>, g: Graphics, text: string, font: { size: number; family: string }) => ctx.kit.measureTracked(g, text, font);

export interface Piece {
  long: string;
  short?: string;
}

/**
 * As many whole pieces as fit in `w`, joined by " · ", most important first: all of them long, else all
 * of them short, else without the last one, and so on. A figure is never cut: a piece that doesn't fit is
 * left out whole. Empty when not even the first fits.
 */
export function fitPieces(g: Graphics, ctx: Pick<Ctx, 'kit'>, pieces: Piece[], w: number, font: { size: number; family: string }): string {
  const fits = (s: string) => ctx.kit.measureTracked(g, s, font) <= w;
  for (let n = pieces.length; n > 0; n--) {
    const take = pieces.slice(0, n);
    const long = take.map((p) => p.long).join(' · ');
    if (fits(long)) return long;
    const short = take.map((p) => p.short ?? p.long).join(' · ');
    if (fits(short)) return short;
  }
  return '';
}

/** Chinese lines need the height Kiosko paints small CJK text at. */
export const lineHeight = (locale: string, size: number) => Math.round(/^zh/i.test(locale) ? Math.max(size * 1.45, 19) : size * 1.36);

/** A small triangle pointing up or down (or a dash for no change), its centre at (x, y). */
export function arrow(g: Graphics, x: number, y: number, size: number, change: number | undefined, color: string): void {
  g.fillStyle = color;
  g.beginPath();
  const h = size * 0.5;
  if (!change) {
    g.rect(x - h, y - size * 0.08, size, size * 0.16);
  } else if (change > 0) {
    g.moveTo(x - h, y + h * 0.75);
    g.lineTo(x + h, y + h * 0.75);
    g.lineTo(x, y - h * 0.85);
  } else {
    g.moveTo(x - h, y - h * 0.75);
    g.lineTo(x + h, y - h * 0.75);
    g.lineTo(x, y + h * 0.85);
  }
  g.closePath();
  g.fill();
}

const hexToRgb = (hex: string): [number, number, number] => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  const n = m ? parseInt(m[1]!, 16) : 0x888888;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
export const rgba = (hex: string, a: number) => `rgba(${hexToRgb(hex).join(',')},${a})`;

/**
 * The day's prices as a line over a soft fill, in the colour of the day's direction, with the close it is
 * compared with as a dotted line when it falls inside the range.
 */
export function drawCurve(g: Graphics, box: Box, points: Point[], color: string, theme: Theme, reference?: number, dim = false): void {
  if (points.length < 2 || box.w < 8 || box.h < 6) return;
  let lo = Infinity;
  let hi = -Infinity;
  for (const p of points) {
    lo = Math.min(lo, p.v);
    hi = Math.max(hi, p.v);
  }
  if (reference !== undefined && reference > 0) {
    // Keep the reference in view when it is close; far away, let the curve use the height.
    const span = hi - lo || Math.abs(hi) * 0.01 || 1;
    if (reference >= lo - span * 0.6 && reference <= hi + span * 0.6) {
      lo = Math.min(lo, reference);
      hi = Math.max(hi, reference);
    }
  }
  const span = hi - lo || Math.abs(hi) * 0.001 || 1;
  const t0 = points[0]!.t;
  const t1 = points[points.length - 1]!.t;
  const x = (t: number) => box.x + (t1 > t0 ? ((t - t0) / (t1 - t0)) * box.w : box.w / 2);
  const y = (v: number) => box.y + 2 + (1 - (v - lo) / span) * (box.h - 4);
  const alpha = dim ? 0.55 : 1;
  g.save();
  // The fill.
  const fill = g.createLinearGradient(0, box.y, 0, box.y + box.h);
  fill.addColorStop(0, rgba(color, 0.28 * alpha));
  fill.addColorStop(1, rgba(color, 0));
  g.beginPath();
  g.moveTo(x(points[0]!.t), box.y + box.h);
  for (const p of points) g.lineTo(x(p.t), y(p.v));
  g.lineTo(x(t1), box.y + box.h);
  g.closePath();
  g.fillStyle = fill;
  g.fill();
  // The reference.
  if (reference !== undefined && reference >= lo && reference <= hi) {
    g.strokeStyle = rgba(theme.colors.inkDim, 0.7 * alpha);
    g.lineWidth = 1;
    g.setLineDash([3, 4]);
    g.beginPath();
    g.moveTo(box.x, Math.round(y(reference)) + 0.5);
    g.lineTo(box.x + box.w, Math.round(y(reference)) + 0.5);
    g.stroke();
    g.setLineDash([]);
  }
  // The line.
  g.strokeStyle = rgba(color, alpha);
  g.lineWidth = clamp(box.h / 45, 1.5, 3);
  g.lineJoin = 'round';
  g.beginPath();
  points.forEach((p, i) => (i ? g.lineTo(x(p.t), y(p.v)) : g.moveTo(x(p.t), y(p.v))));
  g.stroke();
  // Where it is now.
  const last = points[points.length - 1]!;
  g.fillStyle = rgba(color, alpha);
  g.beginPath();
  g.arc(x(last.t), y(last.v), clamp(box.h / 30, 2, 4), 0, Math.PI * 2);
  g.fill();
  g.restore();
}

// ---------- Words ----------

export const PROVIDER_NAME: Record<ProviderId, string> = { ecb: 'ECB', coingecko: 'CoinGecko', yahoo: 'Yahoo', twelvedata: 'Twelve Data', finnhub: 'Finnhub' };

export const PHASE: Record<MarketPhase | 'holiday', Localized> = {
  open: L('Open', 'Abierto', 'Geöffnet', '交易中', '交易中'),
  pre: L('Pre-market', 'Preapertura', 'Vorbörse', '盘前', '盤前'),
  post: L('After hours', 'Fuera de hora', 'Nachbörse', '盘后', '盤後'),
  break: L('Lunch break', 'Pausa', 'Mittagspause', '午间休市', '午間休市'),
  closed: L('Closed', 'Cerrado', 'Geschlossen', '休市', '休市'),
  holiday: L('Holiday', 'Festivo', 'Feiertag', '假日休市', '假日休市'),
};

export const SPAN: Record<Quote['span'], Localized> = {
  day: L('today', 'hoy', 'heute', '今日', '今日'),
  '24h': L('24 h', '24 h', '24 Std.', '24 小时', '24 小時'),
  month: L('vs. yesterday', 'frente a ayer', 'ggü. gestern', '较前一日', '較前一日'),
};

export const T = {
  ecbRate: L('ECB reference rate', 'Cambio de referencia del BCE', 'EZB-Referenzkurs', '欧洲央行参考汇率', '歐洲央行參考匯率'),
  ecbShort: L('ECB', 'BCE', 'EZB', '欧洲央行', '歐洲央行'),
  late: L('delayed', 'con retraso', 'verzögert', '延迟', '延遲'),
  waiting: L('Waiting for prices…', 'Esperando cotizaciones…', 'Warte auf Kurse…', '等待行情…', '等待行情…'),
  addSymbols: L('Add symbols in Settings → Data sources → Markets', 'Añade valores en Ajustes → Fuentes de datos → Mercados', 'Füge Symbole hinzu unter Einstellungen → Datenquellen → Märkte', '在 设置 → 数据源 → 行情 中添加代码', '在 設定 → 資料來源 → 行情 中加入代號'),
  notInList: L('Not in your watchlist', 'No está en tus valores', 'Nicht in deiner Watchlist', '不在你的自选列表中', '不在你的自選清單中'),
  above: L('above', 'por encima de', 'über', '高于', '高於'),
  below: L('below', 'por debajo de', 'unter', '低于', '低於'),
  moved: L('moved', 'se ha movido', 'bewegt', '波动', '波動'),
};

/** What is wrong with a symbol, said so the user knows what to do. */
export function problemText(ctx: Pick<Ctx, 't'>, p: Problem): string {
  const who = p.provider ? PROVIDER_NAME[p.provider] : '';
  switch (p.code) {
    case 'no-provider':
      return ctx.t(L('Pick a provider for stocks in Settings → Data sources → Markets', 'Elige un proveedor de bolsa en Ajustes → Fuentes de datos → Mercados', 'Wähle einen Börsenanbieter unter Einstellungen → Datenquellen → Märkte', '在 设置 → 数据源 → 行情 中选择股票数据源', '在 設定 → 資料來源 → 行情 中選擇股票資料來源'));
    case 'no-key':
      return ctx.t(L(`Add your ${who} key in Settings → Data sources → Markets`, `Pon tu clave de ${who} en Ajustes → Fuentes de datos → Mercados`, `Trage deinen ${who}-Schlüssel ein unter Einstellungen → Datenquellen → Märkte`, `在 设置 → 数据源 → 行情 中填写 ${who} 密钥`, `在 設定 → 資料來源 → 行情 中填寫 ${who} 金鑰`));
    case 'not-found':
      return ctx.t(L(`${who} doesn’t know ${p.key ?? 'it'}`, `${who} no conoce ${p.key ?? 'el valor'}`, `${who} kennt ${p.key ?? 'es'} nicht`, `${who} 找不到 ${p.key ?? '该代码'}`, `${who} 找不到 ${p.key ?? '該代號'}`));
    case 'rate-limited':
      return ctx.t(L(`${who} asked to wait a while`, `${who} ha pedido esperar un rato`, `${who} bittet zu warten`, `${who} 要求稍后再试`, `${who} 要求稍後再試`));
    default:
      return ctx.t(L(`Can’t reach ${who}`, `No se puede contactar con ${who}`, `${who} ist nicht erreichbar`, `无法连接 ${who}`, `無法連線 ${who}`));
  }
}

/** A message in the middle of the box, wrapped and fitted (no figures in it to cut). */
export function message(g: Graphics, ctx: Ctx, text: string, color?: string): void {
  const { box, kit, theme } = ctx;
  const size = clamp(Math.round(Math.min(box.h * 0.16, box.w / 16)), MIN_PX, 20);
  const font = { size, family: theme.fonts.sans, color: color ?? theme.colors.inkDim };
  const lh = lineHeight(ctx.locale, size);
  const lines = kit.wrapLines(g, text, box.w - 16, Math.max(1, Math.floor((box.h - 8) / lh)), font);
  let y = box.y + (box.h - lines.length * lh) / 2 + size * 0.95;
  for (const line of lines) {
    kit.drawTracked(g, line, box.x + 8, y, font);
    y += lh;
  }
}

/** When a price is from, as the footer says it: the time today, else the date. */
export function whenText(ctx: Pick<Ctx, 'fmt' | 'locale' | 'now'>, at: number): string {
  const sameDay = new Date(at).toDateString() === new Date(ctx.now).toDateString();
  if (sameDay) return ctx.fmt.time(at);
  try {
    return new Intl.DateTimeFormat(ctx.locale, { day: 'numeric', month: 'short' }).format(at);
  } catch {
    return new Date(at).toISOString().slice(5, 10);
  }
}

/** A price already more than 3 minutes old when it arrived, with its market open: the provider is late. */
export const isLate = (q: Quote) => q.market?.phase === 'open' && q.receivedAt !== undefined && q.receivedAt - q.asOf > 3 * 60_000;

/** The watchlist line of a quote (its thresholds). */
export const lineOf = (data: FinanceData | undefined, key: string): WatchItem | undefined => data?.watch.find((w) => w.symbol === key);

/** What a quote's thresholds say now: nothing, amber or red, and why. */
export function signalOf(q: Quote, w: WatchItem | undefined): { level: 'warn' | 'alert'; kind: 'above' | 'below' | 'moved'; value: number } | null {
  if (!w) return null;
  if (w.priceAbove > 0 && q.price >= w.priceAbove) return { level: 'warn', kind: 'above', value: w.priceAbove };
  if (w.priceBelow > 0 && q.price <= w.priceBelow) return { level: 'warn', kind: 'below', value: w.priceBelow };
  const move = Math.abs(q.changePct ?? 0);
  if (w.moveAlert > 0 && move >= w.moveAlert) return { level: 'alert', kind: 'moved', value: w.moveAlert };
  if (w.moveWarn > 0 && move >= w.moveWarn) return { level: 'warn', kind: 'moved', value: w.moveWarn };
  return null;
}

/** It needs the user: a price level crossed, or the day's move past the red threshold. */
export const needsYou = (q: Quote, w: WatchItem | undefined) => {
  const s = signalOf(q, w);
  return !!s && (s.kind !== 'moved' || s.level === 'alert');
};

/** Nothing moves now: its market is closed, or it is a once-a-day rate. Coins never rest. */
export const resting = (q: Quote) => q.kind !== 'crypto' && (q.kind === 'currency' || q.market?.phase === 'closed');

/**
 * A name made to fit, with "…" if it must be shortened, but never through a number in it: "IBEX 35"
 * becomes "IBEX…", not "IBEX 3…".
 */
export function truncName(ctx: Pick<Ctx, 'kit'>, g: Graphics, name: string, maxW: number, font: { size: number; family: string }): string {
  const cut = ctx.kit.truncate(g, name, maxW, font);
  if (!cut.endsWith('…') || cut === name) return cut;
  const kept = cut.slice(0, -1);
  if (!/\d$/.test(kept) || !/\d/.test(name.charAt(kept.length))) return cut;
  const before = kept.replace(/[\d.,'’\s]+$/, '').trimEnd();
  return before ? `${before}…` : '…';
}
