/**
 * Rounds like Excel's ROUND: halves go away from zero, and the value is first
 * cut to 15 significant digits, so 48.75 → 48.8 even though 0.75 × 65 is
 * stored as 48.749999… in binary.
 */
export function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  const scaled = Number((Math.abs(value) * factor).toPrecision(15));
  const result = Math.round(scaled) / factor;
  return value < 0 ? -result : result;
}
