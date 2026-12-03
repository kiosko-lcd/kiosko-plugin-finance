/**
 * Rises and falls have colours of their own, apart from the theme's status
 * colours (`ok`, `alert`): in China, Taiwan, Japan and Korea a rise is red
 * and a fall green, the other way round from most of the world, while red
 * still means danger for an error or an alert everywhere. Kiosko's themes
 * have no rise and fall colours yet, so the plugin keeps its own, matched to
 * the theme's lightness, and always draws an arrow beside the number too
 * (for anyone who doesn't tell red from green).
 */
import { isDarkTheme, type Theme } from '@kiosko/sdk';
import type { RisesIn } from './types.ts';

/** Green or red for a rise: the user's choice, or their language's custom. */
export function risesInFor(choice: RisesIn | undefined, locale: string): 'green' | 'red' {
  if (choice === 'green' || choice === 'red') return choice;
  return /^(zh|ja|ko)\b/i.test(locale) ? 'red' : 'green';
}

export interface Trend {
  up: string;
  down: string;
  flat: string;
}

const GREEN = { dark: '#35C77A', light: '#1E8E3E' };
const RED = { dark: '#F2564D', light: '#D92D20' };

export function trendColors(theme: Theme, choice: RisesIn | undefined, locale: string): Trend {
  const c = theme.colors;
  // A theme of one ink (e-ink in black and white): the arrow says it all.
  if (c.ok === c.alert) return { up: c.ink, down: c.ink, flat: c.inkDim };
  const tone = isDarkTheme(theme) ? 'dark' : 'light';
  const redUp = risesInFor(choice, locale) === 'red';
  return { up: redUp ? RED[tone] : GREEN[tone], down: redUp ? GREEN[tone] : RED[tone], flat: c.inkDim };
}

export const colorOf = (trend: Trend, change: number | undefined) => (change === undefined || change === 0 ? trend.flat : change > 0 ? trend.up : trend.down);
