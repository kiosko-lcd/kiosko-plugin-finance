/**
 * Exchanges' trading hours and the holidays that can be worked out by rule:
 * the New York Stock Exchange's (which Nasdaq shares), the London Stock
 * Exchange's (England's bank holidays), Xetra's, Euronext Paris and
 * Amsterdam's and the Spanish exchanges' (BME). Tokyo, Hong Kong, Shanghai and
 * Shenzhen, and Taipei close for holidays set by their governments each year
 * (some by the lunar calendar): their hours are here, their holidays are not,
 * and the widgets say so (`holidaysKnown: false`).
 *
 * Times are the exchange's own wall clock, in its time zone, so summer time
 * is taken care of by `Intl`.
 */
import type { Localized } from '@kiosko/sdk';
import { L } from './i18n.ts';
import type { MarketState } from './types.ts';

/** `[start, end]` in minutes after local midnight. */
type Span = [number, number];

export interface Exchange {
  id: string;
  /** Short, as on a ticker: NYSE, LSE, Xetra… */
  short: string;
  /** Its city, in the user's language. */
  city: Localized;
  tz: string;
  sessions: Span[];
  /** Before the bell (only where it is a real session for most people: the US). */
  pre?: Span;
  post?: Span;
  /** Days it is closed (`YYYY-MM-DD`) and days it closes early (to that minute), by year. */
  holidays?: (year: number) => Set<string>;
  earlyClose?: (year: number) => Map<string, number>;
  /** False where government-set holidays are not in here. */
  holidaysKnown: boolean;
}

const hm = (s: string): number => {
  const [h, m] = s.split(':').map(Number);
  return h! * 60 + m!;
};
const ymd = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
/** Day of the week of a date, 0 = Sunday. */
const dow = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d)).getUTCDay();
const addDays = (y: number, m: number, d: number, n: number): [number, number, number] => {
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return [t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()];
};

/** Easter Sunday (Gregorian), by the anonymous algorithm. */
export function easter(y: number): [number, number] {
  const a = y % 19;
  const b = Math.floor(y / 100);
  const c = y % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return [month, day];
}

/** The `n`th weekday `wd` (0 = Sunday) of a month; `n` = -1 for the last. */
function nth(y: number, m: number, wd: number, n: number): string {
  if (n > 0) {
    const first = dow(y, m, 1);
    return ymd(y, m, 1 + ((wd - first + 7) % 7) + (n - 1) * 7);
  }
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return ymd(y, m, last - ((dow(y, m, last) - wd + 7) % 7));
}

function easterBased(y: number, offset: number): string {
  const [m, d] = easter(y);
  return ymd(...addDays(y, m, d, offset));
}

/** A US holiday on a weekend: Saturday's on the Friday before, Sunday's on the Monday after. */
function usObserved(y: number, m: number, d: number): string {
  const w = dow(y, m, d);
  return w === 6 ? ymd(...addDays(y, m, d, -1)) : w === 0 ? ymd(...addDays(y, m, d, 1)) : ymd(y, m, d);
}

/**
 * The NYSE's holidays (Nasdaq keeps the same): New Year's Day, Martin Luther King Jr. Day, Washington's
 * Birthday, Good Friday, Memorial Day, Juneteenth, Independence Day, Labor Day, Thanksgiving and Christmas,
 * a weekend one moved to the nearest weekday, except that New Year's Day on a Saturday is not made up for
 * on the Friday before (NYSE rule 7.2).
 */
export function nyseHolidays(y: number): Set<string> {
  const out = new Set<string>();
  if (dow(y, 1, 1) !== 6) out.add(usObserved(y, 1, 1));
  out.add(nth(y, 1, 1, 3));
  out.add(nth(y, 2, 1, 3));
  out.add(easterBased(y, -2));
  out.add(nth(y, 5, 1, -1));
  out.add(usObserved(y, 6, 19));
  out.add(usObserved(y, 7, 4));
  out.add(nth(y, 9, 1, 1));
  out.add(nth(y, 11, 4, 4));
  out.add(usObserved(y, 12, 25));
  return out;
}

/** The NYSE closes at 13:00 the day after Thanksgiving, and on 3 July and 24 December when they are Monday to Thursday. */
export function nyseEarly(y: number): Map<string, number> {
  const out = new Map<string, number>();
  const [, , thx] = nth(y, 11, 4, 4).split('-').map(Number) as [number, number, number];
  out.set(ymd(y, 11, thx + 1), hm('13:00'));
  for (const [m, d] of [
    [7, 3],
    [12, 24],
  ] as const) {
    const w = dow(y, m, d);
    if (w >= 1 && w <= 4) out.set(ymd(y, m, d), hm('13:00'));
  }
  return out;
}

/**
 * England and Wales' bank holidays, on which the LSE closes: New Year's Day, Good Friday, Easter Monday,
 * the early May, spring and summer bank holidays, Christmas and Boxing Day, each on a weekend moved to the
 * next weekday that isn't one already.
 */
export function lseHolidays(y: number): Set<string> {
  const out = new Set<string>([easterBased(y, -2), easterBased(y, 1), nth(y, 5, 1, 1), nth(y, 5, 1, -1), nth(y, 8, 1, -1)]);
  const substitute = (m: number, d: number) => {
    let [yy, mm, dd] = [y, m, d];
    while (dow(yy, mm, dd) === 0 || dow(yy, mm, dd) === 6 || out.has(ymd(yy, mm, dd))) [yy, mm, dd] = addDays(yy, mm, dd, 1);
    out.add(ymd(yy, mm, dd));
  };
  substitute(1, 1);
  substitute(12, 25);
  substitute(12, 26);
  return out;
}

/** The LSE closes at 12:30 on 24 and 31 December when they are weekdays. */
export function lseEarly(y: number): Map<string, number> {
  return weekdays(y, [
    [12, 24],
    [12, 31],
  ], '12:30');
}

function fixed(y: number, days: [number, number][]): Set<string> {
  return new Set(days.map(([m, d]) => ymd(y, m, d)));
}
function weekdays(y: number, days: [number, number][], at: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const [m, d] of days) if (dow(y, m, d) !== 0 && dow(y, m, d) !== 6) out.set(ymd(y, m, d), hm(at));
  return out;
}

/** Xetra: New Year's Day, Good Friday, Easter Monday, 1 May, Christmas Eve, Christmas, Boxing Day and New Year's Eve. */
export function xetraHolidays(y: number): Set<string> {
  const out = fixed(y, [
    [1, 1],
    [5, 1],
    [12, 24],
    [12, 25],
    [12, 26],
    [12, 31],
  ]);
  out.add(easterBased(y, -2));
  out.add(easterBased(y, 1));
  return out;
}

/** Euronext's and BME's closing days: New Year's Day, Good Friday, Easter Monday, 1 May, Christmas and Boxing Day. */
export function euroHolidays(y: number): Set<string> {
  const out = fixed(y, [
    [1, 1],
    [5, 1],
    [12, 25],
    [12, 26],
  ]);
  out.add(easterBased(y, -2));
  out.add(easterBased(y, 1));
  return out;
}

export const EXCHANGES: Exchange[] = [
  {
    id: 'nyse',
    short: 'NYSE',
    city: L('New York', 'Nueva York', 'New York', '纽约', '紐約'),
    tz: 'America/New_York',
    sessions: [[hm('09:30'), hm('16:00')]],
    pre: [hm('04:00'), hm('09:30')],
    post: [hm('16:00'), hm('20:00')],
    holidays: nyseHolidays,
    earlyClose: nyseEarly,
    holidaysKnown: true,
  },
  { id: 'lse', short: 'LSE', city: L('London', 'Londres', 'London', '伦敦', '倫敦'), tz: 'Europe/London', sessions: [[hm('08:00'), hm('16:30')]], holidays: lseHolidays, earlyClose: lseEarly, holidaysKnown: true },
  { id: 'xetra', short: 'Xetra', city: L('Frankfurt', 'Fráncfort', 'Frankfurt', '法兰克福', '法蘭克福'), tz: 'Europe/Berlin', sessions: [[hm('09:00'), hm('17:30')]], holidays: xetraHolidays, holidaysKnown: true },
  {
    id: 'euronext',
    short: 'Euronext',
    city: L('Paris · Amsterdam', 'París · Ámsterdam', 'Paris · Amsterdam', '巴黎 · 阿姆斯特丹', '巴黎 · 阿姆斯特丹'),
    tz: 'Europe/Paris',
    sessions: [[hm('09:00'), hm('17:30')]],
    holidays: euroHolidays,
    earlyClose: (y) => weekdays(y, [
      [12, 24],
      [12, 31],
    ], '14:05'),
    holidaysKnown: true,
  },
  {
    id: 'bme',
    short: 'BME',
    city: L('Madrid', 'Madrid', 'Madrid', '马德里', '馬德里'),
    tz: 'Europe/Madrid',
    sessions: [[hm('09:00'), hm('17:30')]],
    holidays: euroHolidays,
    earlyClose: (y) => weekdays(y, [
      [12, 24],
      [12, 31],
    ], '14:00'),
    holidaysKnown: true,
  },
  {
    id: 'tse',
    short: 'TSE',
    city: L('Tokyo', 'Tokio', 'Tokio', '东京', '東京'),
    tz: 'Asia/Tokyo',
    sessions: [
      [hm('09:00'), hm('11:30')],
      [hm('12:30'), hm('15:30')],
    ],
    // Its year-end break, the one closure that is the same every year; the national holidays are not here.
    holidays: (y) => fixed(y, [
      [1, 1],
      [1, 2],
      [1, 3],
      [12, 31],
    ]),
    holidaysKnown: false,
  },
  {
    id: 'hkex',
    short: 'HKEX',
    city: L('Hong Kong', 'Hong Kong', 'Hongkong', '香港', '香港'),
    tz: 'Asia/Hong_Kong',
    sessions: [
      [hm('09:30'), hm('12:00')],
      [hm('13:00'), hm('16:00')],
    ],
    holidaysKnown: false,
  },
  {
    id: 'sse',
    short: 'SSE · SZSE',
    city: L('Shanghai · Shenzhen', 'Shanghái · Shenzhen', 'Shanghai · Shenzhen', '上海 · 深圳', '上海 · 深圳'),
    tz: 'Asia/Shanghai',
    sessions: [
      [hm('09:30'), hm('11:30')],
      [hm('13:00'), hm('15:00')],
    ],
    holidaysKnown: false,
  },
  { id: 'twse', short: 'TWSE', city: L('Taipei', 'Taipéi', 'Taipeh', '台北', '臺北'), tz: 'Asia/Taipei', sessions: [[hm('09:00'), hm('13:30')]], holidaysKnown: false },
];

export const EXCHANGE_IDS = EXCHANGES.map((e) => e.id);
export const exchangeById = (id: string): Exchange | undefined => EXCHANGES.find((e) => e.id === id);

/** The exchanges a status widget shows when the user chose none: the ones of their part of the world. */
export function defaultExchanges(locale: string): string[] {
  const l = locale.toLowerCase();
  if (l.startsWith('zh-hant') || l === 'zh-tw' || l === 'zh-hk') return ['twse', 'hkex', 'nyse'];
  if (l.startsWith('zh')) return ['sse', 'hkex', 'nyse'];
  if (l.startsWith('es')) return ['bme', 'xetra', 'nyse'];
  if (l.startsWith('de')) return ['xetra', 'lse', 'nyse'];
  if (l.startsWith('ja')) return ['tse', 'nyse'];
  return ['nyse', 'lse', 'xetra'];
}

// ---------- Wall clocks in other time zones ----------

const formatters = new Map<string, Intl.DateTimeFormat>();
function partsIn(tz: string, t: number): { y: number; m: number; d: number; min: number } {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' });
    formatters.set(tz, f);
  }
  const p = Object.fromEntries(f.formatToParts(t).map((x) => [x.type, x.value]));
  return { y: Number(p.year), m: Number(p.month), d: Number(p.day), min: (Number(p.hour) % 24) * 60 + Number(p.minute) };
}

/** The instant a wall-clock time happens in a time zone. */
export function zoned(tz: string, y: number, m: number, d: number, minutes: number): number {
  const guess = Date.UTC(y, m - 1, d, 0, minutes);
  const offset = (t: number) => {
    const p = partsIn(tz, t);
    return Date.UTC(p.y, p.m - 1, p.d, 0, p.min) - Math.floor(t / 60_000) * 60_000;
  };
  let t = guess - offset(guess);
  t = guess - offset(t);
  return t;
}

/** The exchange's date (`YYYY-MM-DD`) at an instant. */
export function localDate(ex: Exchange, t: number): string {
  const p = partsIn(ex.tz, t);
  return ymd(p.y, p.m, p.d);
}

interface Day {
  open: boolean;
  holiday: boolean;
  sessions: Span[];
}

function dayAt(ex: Exchange, y: number, m: number, d: number): Day {
  const w = dow(y, m, d);
  if (w === 0 || w === 6) return { open: false, holiday: false, sessions: [] };
  const key = ymd(y, m, d);
  if (ex.holidays?.(y).has(key)) return { open: false, holiday: true, sessions: [] };
  const early = ex.earlyClose?.(y).get(key);
  if (early === undefined) return { open: true, holiday: false, sessions: ex.sessions };
  const sessions = ex.sessions.filter(([s]) => s < early).map(([s, e]): Span => [s, Math.min(e, early)]);
  return { open: true, holiday: false, sessions };
}

/** The next trading day after the date given: when its pre-market starts (if any) and when the bell rings. */
function nextDay(ex: Exchange, y: number, m: number, d: number): { change: number; opens: number } | undefined {
  for (let i = 1; i <= 14; i++) {
    const [yy, mm, dd] = addDays(y, m, d, i);
    const day = dayAt(ex, yy, mm, dd);
    const first = day.sessions[0];
    if (!day.open || !first) continue;
    const opens = zoned(ex.tz, yy, mm, dd, first[0]);
    return { opens, change: ex.pre ? zoned(ex.tz, yy, mm, dd, ex.pre[0]) : opens };
  }
  return undefined;
}

/**
 * Where an exchange is at an instant: open, in its lunch break, before or after the bell (US), or closed;
 * and until when.
 */
export function marketState(ex: Exchange, now: number): MarketState {
  const { y, m, d, min } = partsIn(ex.tz, now);
  const day = dayAt(ex, y, m, d);
  const at = (minutes: number) => zoned(ex.tz, y, m, d, minutes);
  const base = { exchange: ex.id };
  if (!day.open) return { ...base, phase: 'closed', ...(day.holiday ? { holiday: true } : {}), ...later(nextDay(ex, y, m, d)) };
  const sessions = day.sessions;
  const first = sessions[0]!;
  const last = sessions[sessions.length - 1]!;
  for (const [s, e] of sessions) if (min >= s && min < e) return { ...base, phase: 'open', until: at(e) };
  if (ex.pre && min >= ex.pre[0] && min < first[0]) return { ...base, phase: 'pre', until: at(first[0]), opens: at(first[0]) };
  if (min < first[0]) return { ...base, phase: 'closed', until: at(ex.pre ? ex.pre[0] : first[0]), opens: at(first[0]) };
  if (min >= last[1]) {
    // After an early close the evening session starts then and lasts as long as on a normal day.
    if (ex.post) {
      const postEnd = last[1] + (ex.post[1] - ex.post[0]);
      if (min < postEnd) return { ...base, phase: 'post', until: at(postEnd) };
    }
    return { ...base, phase: 'closed', ...later(nextDay(ex, y, m, d)) };
  }
  // Between two sessions: the lunch break.
  const next = sessions.find(([s]) => s > min)!;
  return { ...base, phase: 'break', until: at(next[0]) };
}

const later = (next: { change: number; opens: number } | undefined) => (next ? { until: next.change, opens: next.opens } : {});

/**
 * The exchange a symbol trades on, from how the providers write it (`SAN.MC`, `^GDAXI`, `7203.T`) or the
 * exchange code they report (`NMS`, `MCE`, `XETR`). Unknown: undefined.
 */
export function exchangeOf(symbol: string, reported?: string): string | undefined {
  const code = (reported ?? '').toUpperCase();
  const byCode: Record<string, string> = {
    NMS: 'nyse', NYQ: 'nyse', NGM: 'nyse', NCM: 'nyse', ASE: 'nyse', PCX: 'nyse', BTS: 'nyse', SNP: 'nyse', DJI: 'nyse', NIM: 'nyse', NASDAQ: 'nyse', NYSE: 'nyse', 'NYSE ARCA': 'nyse', CBOE: 'nyse', US: 'nyse',
    LSE: 'lse', IOB: 'lse', FGI: 'lse', XLON: 'lse',
    GER: 'xetra', ETR: 'xetra', XETR: 'xetra', XETRA: 'xetra', FRA: 'xetra',
    PAR: 'euronext', AMS: 'euronext', EPA: 'euronext', XPAR: 'euronext', XAMS: 'euronext', EURONEXT: 'euronext',
    MCE: 'bme', BME: 'bme', XMAD: 'bme',
    JPX: 'tse', TYO: 'tse', XTKS: 'tse', TSE: 'tse', OSA: 'tse',
    HKG: 'hkex', HKEX: 'hkex', XHKG: 'hkex',
    SHH: 'sse', SHZ: 'sse', SSE: 'sse', SZSE: 'sse', XSHG: 'sse', XSHE: 'sse',
    TAI: 'twse', TWO: 'twse', TWSE: 'twse', XTAI: 'twse',
  };
  if (byCode[code]) return byCode[code];
  const s = symbol.trim().toUpperCase();
  const indices: Record<string, string> = {
    '^GSPC': 'nyse', '^DJI': 'nyse', '^IXIC': 'nyse', '^NDX': 'nyse', '^RUT': 'nyse', '^VIX': 'nyse',
    '^FTSE': 'lse', '^GDAXI': 'xetra', '^FCHI': 'euronext', '^AEX': 'euronext', '^IBEX': 'bme', '^N225': 'tse', '^HSI': 'hkex', '000001.SS': 'sse', '^TWII': 'twse',
  };
  if (indices[s]) return indices[s];
  const suffix = /\.([A-Z]{1,3})$/.exec(s)?.[1];
  const bySuffix: Record<string, string> = { L: 'lse', DE: 'xetra', F: 'xetra', PA: 'euronext', AS: 'euronext', MC: 'bme', T: 'tse', HK: 'hkex', SS: 'sse', SZ: 'sse', TW: 'twse', TWO: 'twse' };
  if (suffix) return bySuffix[suffix];
  // Plain tickers (AAPL, MSFT) are American.
  return /^[A-Z][A-Z.-]{0,5}$/.test(s) ? 'nyse' : undefined;
}
