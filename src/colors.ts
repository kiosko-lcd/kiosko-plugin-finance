/**
 * Rises and falls have colours of their own, apart from the theme's status
 * colours (`ok`, `alert`): in China, Taiwan, Japan and Korea a rise is red
 * and a fall green, the other way round from most of the world, while red
 * still means danger for an error or an alert everywhere. Kiosko 0.2.24 and
 * later put them in the theme (`up`, `down`, already swapped by Settings →
 * Rises in), so they match its palette; before, the plugin keeps its own,
 * matched to the theme's lightness. An arrow beside the number always says
 * it too (for anyone who doesn't tell red from green).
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

/** How much greener than red a `#rgb` or `#rrggbb` colour is (0 for anything else). */
function greenness(color: string): number {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color);
  if (!m) return 0;
  const hex = m[1]!.length === 3 ? [...m[1]!].map((d) => d + d).join('') : m[1]!;
  return parseInt(hex.slice(2, 4), 16) - parseInt(hex.slice(0, 2), 16);
}

export function trendColors(theme: Theme, choice: RisesIn | undefined, locale: string): Trend {
  const c = theme.colors as Theme['colors'] & { up?: string; down?: string };
  // A theme of one ink (e-ink in black and white): the arrow says it all.
  if (c.ok === c.alert || (c.up !== undefined && c.up === c.down)) return { up: c.ink, down: c.ink, flat: c.inkDim };
  if (c.up && c.down) {
    // Kiosko's, already the right way round for its setting.
    if (choice !== 'green' && choice !== 'red') return { up: c.up, down: c.down, flat: c.inkDim };
    // This widget says otherwise: the greener of the two is the green.
    const [green, red] = greenness(c.up) >= greenness(c.down) ? [c.up, c.down] : [c.down, c.up];
    return choice === 'red' ? { up: red, down: green, flat: c.inkDim } : { up: green, down: red, flat: c.inkDim };
  }
  const tone = isDarkTheme(theme) ? 'dark' : 'light';
  const redUp = risesInFor(choice, locale) === 'red';
  return { up: redUp ? RED[tone] : GREEN[tone], down: redUp ? GREEN[tone] : RED[tone], flat: c.inkDim };
}

export const colorOf = (trend: Trend, change: number | undefined) => (change === undefined || change === 0 ? trend.flat : change > 0 ? trend.up : trend.down);
