/**
 * What every provider shares: an HTTP client (injected, so the tests answer
 * with recorded responses), the clock, and a cache that remembers each
 * answer, when it came, and keeps the last good one while a newer request
 * fails.
 */
import { HttpError, type HttpClient } from '@kiosko/sdk';
import type { Problem, ProblemCode, ProviderId, Quote, WatchItem } from '../types.ts';

export interface Env {
  http: HttpClient;
  now: number;
  signal?: AbortSignal;
}

/** One provider's answer for some watchlist lines. */
export interface Answer {
  quotes: Quote[];
  problems: Problem[];
}

/** A line of the watchlist with its kind worked out. */
export type Item = WatchItem & { kind: Exclude<WatchItem['kind'], 'auto'> };

interface Entry<T> {
  at: number;
  value?: T;
  error?: unknown;
  /** No request for it before this (a failure's back-off). */
  notBefore?: number;
}

/** Answers by key with their age; a failed refresh keeps the last good answer and backs off. */
export class Remembered<T> {
  private readonly map = new Map<string, Entry<T>>();

  /** The last good answer, however old. */
  value(key: string): T | undefined {
    return this.map.get(key)?.value;
  }

  error(key: string): unknown {
    return this.map.get(key)?.error;
  }

  /** It hasn't been asked for within `maxAgeMs`, and isn't backing off. */
  due(key: string, now: number, maxAgeMs: number): boolean {
    const e = this.map.get(key);
    if (!e) return true;
    if (e.notBefore !== undefined && now < e.notBefore) return false;
    return now - e.at >= maxAgeMs;
  }

  /** How long since it was last asked for (Infinity if never). */
  age(key: string, now: number): number {
    const e = this.map.get(key);
    return e ? now - e.at : Infinity;
  }

  set(key: string, now: number, value: T): void {
    this.map.set(key, { at: now, value });
  }

  /** A failed refresh: the old answer stays, and the next try waits (a rate limit says until when). */
  fail(key: string, now: number, error: unknown, backoffMs: number): void {
    const old = this.map.get(key);
    const retryAt = error instanceof HttpError ? error.retryAt : undefined;
    this.map.set(key, { at: now, ...(old?.value !== undefined ? { value: old.value } : {}), error, notBefore: retryAt ?? now + backoffMs });
  }

  clear(): void {
    this.map.clear();
  }
}

/** What went wrong, in the plugin's words, without anything secret in it. */
export function problemOf(error: unknown, provider: ProviderId, key?: string): Problem {
  const code: ProblemCode = error instanceof HttpError ? (error.status === 429 || error.retryAt !== undefined ? 'rate-limited' : error.status === 401 || error.status === 403 ? 'no-key' : error.status === 404 ? 'not-found' : 'failed') : 'failed';
  return { ...(key ? { key } : {}), provider, code, detail: scrub(error instanceof Error ? error.message : String(error)) };
}

/** Takes anything that looks like a key out of a message (they travel in query strings). */
export function scrub(text: string): string {
  return text.replace(/([?&](?:apikey|token|key)=)[^&\s]+/gi, '$1…').slice(0, 300);
}

/** A number from a provider that sends some of them as text ("187.41"); undefined if it isn't one. */
export function num(v: unknown): number | undefined {
  const n = typeof v === 'string' ? Number.parseFloat(v) : typeof v === 'number' ? v : NaN;
  return Number.isFinite(n) ? n : undefined;
}

/** The change and its percentage, from a price and the close it is compared with. */
export function changeOf(price: number, previousClose: number | undefined): Pick<Quote, 'previousClose' | 'change' | 'changePct'> {
  if (previousClose === undefined || !(previousClose > 0)) return {};
  return { previousClose, change: price - previousClose, changePct: ((price - previousClose) / previousClose) * 100 };
}

/** At most `n` points, evenly picked, the first and the last kept: a curve needs no more than a panel has pixels. */
export function thin<T>(points: T[], n = 160): T[] {
  if (points.length <= n) return points;
  const out: T[] = [];
  for (let i = 0; i < n; i++) out.push(points[Math.round((i * (points.length - 1)) / (n - 1))]!);
  return out;
}
