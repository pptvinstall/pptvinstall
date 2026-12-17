/** Rough on-site time, from what is on the quote. Planning ranges only, never a promise. */
type Line = { name?: string; qty?: number };
type Group = { title?: string; subtitle?: string; items?: Line[] };

export type InstallTime = { low: number; high: number };

/** null = custom work we can't time yet. */
export function estimateInstallTime(groups: Group[]): InstallTime | null {
  let low = 0;
  let high = 0;
  let mounted = 0;
  const add = (a: number, b: number, qty = 1) => { low += a * qty; high += b * qty; };
  for (const group of groups) {
    for (const item of group.items ?? []) {
      const name = item.name ?? "";
      const qty = item.qty && item.qty > 0 ? item.qty : 1;
      if (/^(standard tv mounting|over fireplace|fireplace tv mounting|large tv)/i.test(name)) {
        // The first TV includes setup and cleanup. Later ones are quicker.
        if (mounted === 0) add(30, 90); else add(30, 60);
        mounted += 1;
        if (/^large tv/i.test(name)) add(30, 60);
        if (/fireplace/i.test(name)) add(30, 60);
        if (/fireplace/i.test(`${name} ${group.subtitle ?? ""}`) && /brick/i.test(group.subtitle ?? "")) add(15, 45);
      } else if (/^non-drywall|^high-rise/i.test(name)) add(15, 45);
      else if (/outlet behind tv/i.test(name)) add(45, 90);
      else if (/unmount|mount removal|wall-hardware removal/i.test(name)) add(15, 30, qty);
      else if (/^previous-home/i.test(name)) add(15, 30, qty);
      else if (/custom quote|scope review|assessment required|teardown|two-location/i.test(name)) return null;
    }
  }
  return high > 0 ? { low, high } : null;
}

/** "30–90 minutes" or "2–4 hours", rounded to the half hour past 90 minutes. */
export function installTimeLabel(time: InstallTime): string {
  if (time.high <= 90) return `${time.low}–${time.high} minutes`;
  const hours = (minutes: number, round: (n: number) => number) => round(minutes / 30) / 2;
  const low = Math.max(0.5, hours(time.low, Math.floor));
  return `${low}–${hours(time.high, Math.ceil)} hours`;
}

export const GENERAL_INSTALL_TIME = "Most single TVs take 30–90 minutes. Larger TVs, fireplaces, hidden wires or several TVs can take 2–4 hours.";
