/** Year / month / season filtering on the Monthly_Plan text ("January 2026"). */

export const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MONTH_LONG = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

/** Four seasons a year; the numbers are month indexes (0 = January). */
export const SEASONS: Array<{ name: string; months: number[] }> = [
  { name: 'Spring', months: [0, 1, 2] },
  { name: 'Summer', months: [3, 4, 5] },
  { name: 'Monsoon', months: [6, 7, 8] },
  { name: 'Winter', months: [9, 10, 11] },
];

export interface PeriodState {
  /** A year like "2026", or "ALL". */
  year: string;
  view: 'months' | 'seasons';
  /** Selected month index (0–11), or null. */
  month: number | null;
  /** Selected season index (0–3), or null. */
  season: number | null;
}

export interface ParsedPlan {
  year: string;
  month: number;
}

const cache = new Map<string, ParsedPlan | null>();

/** "January 2026", "Jan 2026", "JAN-26", "01/2026" → { year, month }. */
export function parsePlan(plan: string): ParsedPlan | null {
  const key = String(plan || '').trim();
  if (cache.has(key)) return cache.get(key)!;
  let out: ParsedPlan | null = null;
  const named = key.match(/^([A-Za-z]{3,})[\s\-/.,']+(\d{2}|\d{4})$/);
  if (named) {
    const idx = MONTH_SHORT.findIndex((m) => named[1].slice(0, 3).toLowerCase() === m.toLowerCase());
    if (idx >= 0) out = { month: idx, year: named[2].length === 2 ? `20${named[2]}` : named[2] };
  } else {
    const numeric = key.match(/^(\d{1,2})[\s\-/.]+(\d{4})$/);
    if (numeric && +numeric[1] >= 1 && +numeric[1] <= 12) out = { month: +numeric[1] - 1, year: numeric[2] };
  }
  cache.set(key, out);
  return out;
}

/** Months the period picks (null = every month). */
export function selectedMonths(p: PeriodState): number[] | null {
  if (p.month !== null) return [p.month];
  if (p.view === 'seasons' && p.season !== null) return SEASONS[p.season].months;
  return null;
}

export function isFiltered(p: PeriodState): boolean {
  return p.year !== 'ALL' || selectedMonths(p) !== null;
}

export function planMatches(plan: string, p: PeriodState): boolean {
  if (!isFiltered(p)) return true;
  const parsed = parsePlan(plan);
  if (!parsed) return false;
  if (p.year !== 'ALL' && parsed.year !== p.year) return false;
  const months = selectedMonths(p);
  return !months || months.includes(parsed.month);
}

/** The distinct Monthly_Plan values that match, for the server's comma-separated filter. */
export function matchingPlans(plans: Iterable<string>, p: PeriodState): string[] {
  const out = new Set<string>();
  for (const plan of plans) if (plan && planMatches(plan, p)) out.add(plan);
  return Array.from(out).sort();
}

export function yearsOf(plans: Iterable<string>): string[] {
  const set = new Set<string>();
  for (const plan of plans) {
    const parsed = parsePlan(plan);
    if (parsed) set.add(parsed.year);
  }
  return Array.from(set).sort();
}

/** Count of styles per month (0–11) for the chosen year ("ALL" = every year). */
export function monthCounts(plans: string[], year: string): number[] {
  const counts = new Array(12).fill(0);
  for (const plan of plans) {
    const parsed = parsePlan(plan);
    if (parsed && (year === 'ALL' || parsed.year === year)) counts[parsed.month] += 1;
  }
  return counts;
}

export function describePeriod(p: PeriodState): string {
  const yearText = p.year === 'ALL' ? 'all years' : p.year;
  if (p.view === 'seasons' && p.season !== null) {
    const s = SEASONS[p.season];
    const range = `${MONTH_SHORT[s.months[0]]}–${MONTH_SHORT[s.months[s.months.length - 1]]}`;
    if (p.month !== null) return `${MONTH_LONG[p.month]} · ${s.name} ${yearText}`;
    return `${s.name} ${yearText} (${range})`;
  }
  if (p.month !== null) return `${MONTH_LONG[p.month]} ${yearText}`;
  return p.year === 'ALL' ? 'All styles, every year' : `Whole year ${p.year}`;
}
