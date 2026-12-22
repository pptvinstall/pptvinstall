/** Rough on-site time, from what is on the quote. Planning ranges only, never a promise. */
type Line = { name?: string; qty?: number };
type Group = { title?: string; subtitle?: string; items?: Line[] };

export type InstallTime = { low: number; high: number };

// Owner's ranges (Dec 17, 2026), in minutes: [low, high].
const FIRST = { standard: [60, 90], large: [90, 150], fireplace: [90, 150], largeFireplace: [120, 180] } as const;
// Each TV after the first shares the setup and cleanup.
const NEXT = { standard: [45, 60], large: [75, 120], fireplace: [75, 120], largeFireplace: [90, 150] } as const;

/** null = custom work we can't time yet. */
export function estimateInstallTime(groups: Group[]): InstallTime | null {
  let low = 0;
  let high = 0;
  const add = (range: readonly [number, number], qty = 1) => { low += range[0] * qty; high += range[1] * qty; };
  const tvs: Array<keyof typeof FIRST> = [];
  for (const group of groups) {
    for (const item of group.items ?? []) {
      const name = item.name ?? "";
      const qty = item.qty && item.qty > 0 ? item.qty : 1;
      if (/^(standard tv mounting|over fireplace|fireplace tv mounting|large tv)/i.test(name)) {
        const large = /^large tv/i.test(name);
        const fireplace = /fireplace/i.test(name);
        tvs.push(large ? (fireplace ? "largeFireplace" : "large") : fireplace ? "fireplace" : "standard");
        if (fireplace && /brick/i.test(group.subtitle ?? "")) add([15, 30]);
      } else if (/^non-drywall|^high-rise/i.test(name)) add([15, 30]);
      else if (/outlet behind tv/i.test(name)) add([30, 60]);
      else if (/^soundbar mounted on the wall/i.test(name)) add([15, 30], qty);
      else if (/^soundbar mount(ing|ed)/i.test(name)) add([15, 15], qty); // Owner, Dec 22, 2026: 15 minutes when already there.
      else if (/unmount|mount removal|wall-hardware removal|^previous-home/i.test(name)) add([15, 30], qty);
      else if (/custom quote|scope review|assessment required|teardown|two-location/i.test(name)) return null;
    }
  }
  // The longest job counts as the first one, so the order TVs are added doesn't matter.
  tvs.sort((a, b) => FIRST[b][1] - FIRST[a][1]);
  tvs.forEach((kind, index) => add(index === 0 ? FIRST[kind] : NEXT[kind]));
  return high > 0 ? { low, high } : null;
}

/** "60–90 minutes", or "2–3 hours" past two and a half hours. */
export function installTimeLabel(time: InstallTime): string {
  if (time.low === time.high && time.high <= 150) return `${time.high} minutes`;
  if (time.high <= 150) return `${time.low}–${time.high} minutes`;
  const low = Math.floor(time.low / 30) / 2;
  return `${low}–${Math.ceil(time.high / 30) / 2} hours`;
}

export const GENERAL_INSTALL_TIME = "A standard single TV takes 60–90 minutes. TVs 86\" and up, or above a fireplace, take 90–150 minutes. Hidden wires or several TVs take longer.";
