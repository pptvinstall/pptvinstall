/** "$100" or "-$20", so a discount never looks like an extra charge. */
export function signedDollars(amount: number): string {
  return `${amount < 0 ? "-" : ""}$${Math.abs(amount)}`;
}
