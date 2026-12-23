/**
 * `finance/status`: which exchanges are open now and until when, or when
 * they open next, in the user's own time. Worked out on this machine from
 * each exchange's hours and the holidays that follow a rule (exchanges.ts):
 * no network. The exchanges whose holidays are set by their government each
 * year are marked with an asterisk.
 */
import { defineWidget, drawMore, listLayout, listOptions, t, type Graphics } from '@kiosko/sdk';
import { clamp, fitPieces, lineHeight, MIN_PX, PHASE, truncName, widthOf, type Box, type Ctx, type Piece } from './draw.ts';
import { defaultExchanges, EXCHANGE_IDS, exchangeById, marketState, type Exchange } from './exchanges.ts';
import { L } from './i18n.ts';
import type { MarketState } from './types.ts';

export const statusOptions = t.object({
  ...listOptions(),
  exchanges: t.list(
    t.enum(EXCHANGE_IDS as [string, ...string[]], {
      label: L('Exchange', 'Bolsa', 'Börse', '交易所', '交易所'),
      labels: Object.fromEntries(EXCHANGE_IDS.map((id) => [id, exchangeById(id)!.short])),
    }),
    { max: 9, label: L('Exchanges', 'Bolsas', 'Börsen', '交易所', '交易所'), help: L('Empty: the ones of your part of the world.', 'Vacío: las de tu zona del mundo.', 'Leer: die deiner Weltgegend.', '留空：显示你所在地区的交易所。', '留空：顯示你所在地區的交易所。') },
  ),
});
type Opts = { rows: number; exchanges: string[] };

const W = {
  closesAt: L('closes {t}', 'cierra a las {t}', 'schließt {t}', '{t} 收盘', '{t} 收盤'),
  closesIn: L('closes in {d}', 'cierra en {d}', 'schließt in {d}', '{d} 后收盘', '{d} 後收盤'),
  opensAt: L('opens {t}', 'abre a las {t}', 'öffnet {t}', '{t} 开盘', '{t} 開盤'),
  opensIn: L('opens in {d}', 'abre en {d}', 'öffnet in {d}', '{d} 后开盘', '{d} 後開盤'),
  backAt: L('back {t}', 'vuelve a las {t}', 'zurück {t}', '{t} 复市', '{t} 復市'),
  until: L('until {t}', 'hasta las {t}', 'bis {t}', '至 {t}', '至 {t}'),
  noHolidays: L('* public holidays not included', '* sin sus festivos', '* ohne Feiertage', '* 未计入公众假期', '* 未計入國定假日'),
};

const fill = (s: string, v: Record<string, string>) => s.replace(/\{(\w)\}/g, (_, k: string) => v[k] ?? '');

/** "15:30", or "Mon 15:30" when it isn't today. */
function at(ctx: Pick<Ctx, 'fmt' | 'locale' | 'now'>, t: number): string {
  const time = ctx.fmt.time(t);
  if (new Date(t).toDateString() === new Date(ctx.now).toDateString()) return time;
  try {
    return `${new Intl.DateTimeFormat(ctx.locale, { weekday: 'short' }).format(t)} ${time}`;
  } catch {
    return time;
  }
}

/** What comes next for an exchange, long and short: "closes in 2 h 15" / "closes 22:00". */
export function nextText(ctx: Pick<Ctx, 'fmt' | 'locale' | 'now' | 't'>, s: MarketState): Piece | null {
  const soon = (t: number) => t - ctx.now < 3 * 3_600_000;
  if (s.phase === 'open' && s.until) return soon(s.until) ? { long: fill(ctx.t(W.closesIn), { d: ctx.fmt.duration(s.until - ctx.now, { round: 'up' }) }), short: fill(ctx.t(W.closesAt), { t: ctx.fmt.time(s.until) }) } : { long: fill(ctx.t(W.closesAt), { t: at(ctx, s.until) }) };
  if (s.phase === 'break' && s.until) return { long: fill(ctx.t(W.backAt), { t: ctx.fmt.time(s.until) }) };
  if (s.phase === 'post' && s.until) return { long: fill(ctx.t(W.until), { t: at(ctx, s.until) }) };
  const opens = s.opens ?? s.until;
  if (opens) return soon(opens) ? { long: fill(ctx.t(W.opensIn), { d: ctx.fmt.duration(opens - ctx.now, { round: 'up' }) }), short: fill(ctx.t(W.opensAt), { t: at(ctx, opens) }) } : { long: fill(ctx.t(W.opensAt), { t: at(ctx, opens) }) };
  return null;
}

const idsOf = (o: Opts, locale: string) => {
  const chosen = (o.exchanges ?? []).filter((id) => exchangeById(id));
  return chosen.length ? chosen : defaultExchanges(locale);
};

/** What an exchange's row says: its name, and the phase and what comes next. */
function rowWords(ctx: Ctx, ex: Exchange, s: MarketState): { name: string; pieces: Piece[] } {
  const next = nextText(ctx, s);
  return { name: `${ex.short}${ex.holidaysKnown ? '' : '*'}`, pieces: [{ long: ctx.t(s.holiday ? PHASE.holiday : PHASE[s.phase]) }, ...(next ? [next] : [])] };
}

/** The largest size, up to `max`, at which every row says all it has to, its city included; never under what a small tile gets. */
function rowsSize(g: Graphics, ctx: Ctx, rows: { ex: Exchange; s: MarketState }[], w: number, max: number): number {
  const { sans, sansBold } = ctx.theme.fonts;
  const widest = Math.max(...rows.map(({ ex, s }) => {
    const { name, pieces } = rowWords(ctx, ex, s);
    // The dot, its gap, and the ones before the city and the words: 2.8 times the size.
    return widthOf(ctx, g, name, { size: 100, family: sansBold }) / 100 + widthOf(ctx, g, pieces.map((p) => p.long).join(' · '), { size: 100, family: sans }) / 100 + widthOf(ctx, g, ctx.t(ex.city), { size: 100, family: sans }) / 100 + 2.8;
  }));
  return Math.round(clamp((w * 0.98) / widest, Math.min(max, 20), max));
}

function paintRow(g: Graphics, ctx: Ctx, ex: Exchange, s: MarketState, row: Box, size: number): void {
  const { kit, theme } = ctx;
  const c = theme.colors;
  const fam = theme.fonts;
  const color = s.phase === 'open' ? c.accent : s.phase === 'closed' ? c.inkFaint : c.warn;
  const base = row.y + row.h / 2 + size * 0.36;
  const r = Math.max(3, size * 0.3);
  g.fillStyle = color;
  g.beginPath();
  g.arc(row.x + r, base - size * 0.34, r, 0, Math.PI * 2);
  g.fill();
  const x = row.x + r * 2 + Math.round(size * 0.5);
  // Right: the phase and what comes next, whole pieces only.
  const font = { size, family: fam.sans };
  const { name, pieces } = rowWords(ctx, ex, s);
  const nameW = widthOf(ctx, g, name, { size, family: fam.sansBold });
  const rightText = fitPieces(g, ctx, pieces, row.x + row.w - x - nameW - size, font);
  const rw = rightText ? widthOf(ctx, g, rightText, font) : 0;
  if (rightText) kit.drawTracked(g, rightText, row.x + row.w, base, { ...font, color: s.phase === 'closed' ? c.inkDim : c.ink, align: 'right' });
  kit.drawTracked(g, name, x, base, { size, family: fam.sansBold, color: c.ink });
  const cityRoom = row.x + row.w - rw - size - (x + nameW + size * 0.5);
  if (cityRoom > size * 3) kit.drawTracked(g, truncName(ctx, g, ctx.t(ex.city), cityRoom, font), x + nameW + size * 0.5, base, { ...font, color: c.inkDim });
}

export const status = defineWidget<typeof statusOptions, undefined>({
  id: 'status',
  name: L('Markets open', 'Mercados abiertos', 'Börsen offen', '市场开闭', '市場開閉'),
  description: L(
    'Which exchanges are open now and until when, or when they open next, in your own time: New York, London, Frankfurt, Paris and Amsterdam, Madrid, Tokyo, Hong Kong, Shanghai and Shenzhen, Taipei. Worked out on this machine from their hours and holidays.',
    'Qué bolsas están abiertas ahora y hasta cuándo, o cuándo abren, en tu hora: Nueva York, Londres, Fráncfort, París y Ámsterdam, Madrid, Tokio, Hong Kong, Shanghái y Shenzhen, Taipéi. Calculado en tu equipo con sus horarios y festivos.',
    'Welche Börsen gerade offen sind und bis wann, oder wann sie öffnen, in deiner Zeit: New York, London, Frankfurt, Paris und Amsterdam, Madrid, Tokio, Hongkong, Shanghai und Shenzhen, Taipeh. Auf deinem Rechner aus Handelszeiten und Feiertagen berechnet.',
    '哪些交易所正在交易、何时收盘，或何时开盘，按你的当地时间显示：纽约、伦敦、法兰克福、巴黎和阿姆斯特丹、马德里、东京、香港、上海和深圳、台北。根据交易时间和假日在本机计算。',
    '哪些交易所正在交易、何時收盤，或何時開盤，依你的當地時間顯示：紐約、倫敦、法蘭克福、巴黎和阿姆斯特丹、馬德里、東京、香港、上海和深圳、臺北。根據交易時間和假日在本機計算。',
  ),
  icon: 'landmark',
  category: 'info',
  tags: ['finance', 'market hours', 'stock exchange', 'trading hours', 'holidays'],
  size: { min: { w: 200, h: 70 }, preferred: { w: 420, h: 200 } },
  options: statusOptions,
  redraw: 'minute',
  render(g, ctx) {
    const c = ctx as unknown as Ctx;
    const o = ctx.options as Opts;
    const ids = idsOf(o, ctx.locale);
    const exchanges = ids.map((id) => exchangeById(id)!);
    const unknown = exchanges.some((e) => !e.holidaysKnown);
    const noteSize = clamp(Math.round(Math.min(ctx.box.w, ctx.box.h) * 0.03), MIN_PX, 20);
    const noteH = unknown ? lineHeight(ctx.locale, noteSize) : 0;
    const box = { ...ctx.box, h: ctx.box.h - noteH };
    const plan = listLayout(box, exchanges.length, o, { sizes: { 'one-line': { min: 20, max: box.w > box.h * 3 ? 76 : 46 } } });
    const shown = plan.rows.map((_, i) => ({ ex: exchanges[i]!, s: marketState(exchanges[i]!, ctx.now) }));
    const size = rowsSize(g, c, shown, box.w, Math.max(MIN_PX, plan.textSize));
    plan.rows.forEach((row, i) => paintRow(g, c, shown[i]!.ex, shown[i]!.s, row, size));
    drawMore(g, ctx, plan, {});
    if (unknown && ctx.box.h - (plan.rows.length ? plan.rows[plan.rows.length - 1]!.y + plan.rowH - ctx.box.y : 0) >= noteH) {
      const font = { size: noteSize, family: ctx.theme.fonts.sans };
      const note = ctx.t(W.noHolidays);
      if (widthOf(c, g, note, font) <= ctx.box.w) ctx.kit.drawTracked(g, note, ctx.box.x, ctx.box.y + ctx.box.h - noteSize * 0.3, { ...font, color: ctx.theme.colors.inkFaint });
    }
  },
  // The user's language isn't known here: with none chosen, asleep only when every exchange is closed.
  idle: ({ options, now }) => {
    const chosen = ((options as Opts).exchanges ?? []).filter((id) => exchangeById(id));
    return (chosen.length ? chosen : EXCHANGE_IDS).every((id) => marketState(exchangeById(id)!, now).phase === 'closed');
  },
  demo: () => ({ options: { exchanges: ['nyse', 'lse', 'xetra', 'bme', 'tse'] } }),
});
