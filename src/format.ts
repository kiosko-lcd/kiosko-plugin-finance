/**
 * Prices, changes and percentages as the user's language writes them. Every
 * figure comes in a long and a short form, and a widget that is short of room
 * takes the short one or leaves a figure out whole: it never cuts one.
 */
import type { Quote } from './types.ts';

const nf = new Map<string, Intl.NumberFormat>();
function format(locale: string, o: Intl.NumberFormatOptions, n: number): string {
  const key = `${locale}|${JSON.stringify(o)}`;
  let f = nf.get(key);
  if (!f) {
    try {
      f = new Intl.NumberFormat(locale, o);
    } catch {
      f = new Intl.NumberFormat('en', o);
    }
    nf.set(key, f);
  }
  return f.format(n);
}

/** How many decimals a price wants: rates four, small prices more, big ones none or two. */
function decimals(q: Pick<Quote, 'kind' | 'price'>): [number, number] {
  const p = Math.abs(q.price);
  if (q.kind === 'currency') return p >= 100 ? [2, 2] : [4, 4];
  if (p >= 10_000) return [0, 2];
  if (p >= 1) return [2, 2];
  if (p >= 0.01) return [4, 4];
  return [2, 8];
}

/** The price with its currency when it has one: "$187.41", "11,01 €", "1,0856". */
export function price(locale: string, q: Pick<Quote, 'kind' | 'price' | 'currency'>): string {
  const [min, max] = decimals(q);
  if (q.currency) {
    try {
      return format(locale, { style: 'currency', currency: q.currency, currencyDisplay: 'narrowSymbol', minimumFractionDigits: min, maximumFractionDigits: max }, q.price);
    } catch {
      /* a currency Intl doesn't know: the number and its code */
    }
    return `${format(locale, { minimumFractionDigits: min, maximumFractionDigits: max }, q.price)} ${q.currency}`;
  }
  return format(locale, { minimumFractionDigits: min, maximumFractionDigits: max }, q.price);
}

/** The price shorter, for tight places: no currency sign, and big numbers compact ("54,6 mil", "5.46万"). */
export function priceShort(locale: string, q: Pick<Quote, 'kind' | 'price' | 'currency'>): string {
  const [min, max] = decimals(q);
  if (Math.abs(q.price) >= 100_000) return format(locale, { notation: 'compact', maximumFractionDigits: 1 }, q.price);
  return format(locale, { minimumFractionDigits: Math.min(min, 2), maximumFractionDigits: Math.min(max, Math.abs(q.price) >= 1 ? 2 : 4) }, q.price);
}

/** "+1.25 %" with the sign, as the language writes a percentage. */
export function pct(locale: string, n: number, digits = 2): string {
  return format(locale, { style: 'percent', signDisplay: 'exceptZero', minimumFractionDigits: digits, maximumFractionDigits: digits }, n / 100);
}

/** The change in the price's units, with its sign: "+2.31", "−0.0042". */
export function change(locale: string, q: Pick<Quote, 'kind' | 'price'>, n: number): string {
  const [min, max] = decimals(q);
  return format(locale, { signDisplay: 'exceptZero', minimumFractionDigits: min, maximumFractionDigits: max }, n);
}

/** An amount of money in a currency (a portfolio): whole units from ten thousand on. */
export function money(locale: string, amount: number, currency: string, compact = false): string {
  const o: Intl.NumberFormatOptions = compact
    ? { style: 'currency', currency, currencyDisplay: 'narrowSymbol', notation: 'compact', maximumFractionDigits: 1 }
    : { style: 'currency', currency, currencyDisplay: 'narrowSymbol', maximumFractionDigits: Math.abs(amount) >= 10_000 ? 0 : 2, minimumFractionDigits: Math.abs(amount) >= 10_000 ? 0 : 2 };
  try {
    return format(locale, o, amount);
  } catch {
    return `${format(locale, { maximumFractionDigits: 2 }, amount)} ${currency}`;
  }
}

/** Signed money: "+€1,240". */
export function moneyChange(locale: string, amount: number, currency: string): string {
  try {
    return format(locale, { style: 'currency', currency, currencyDisplay: 'narrowSymbol', signDisplay: 'exceptZero', maximumFractionDigits: Math.abs(amount) >= 1000 ? 0 : 2, minimumFractionDigits: Math.abs(amount) >= 1000 ? 0 : 2 }, amount);
  } catch {
    return `${amount >= 0 ? '+' : ''}${amount.toFixed(2)} ${currency}`;
  }
}
