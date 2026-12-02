/** The number boxes (Stepper, NumInput): how a value is shown, and what a typed one means. */

/** Heavier than anything he'll lift, so a typo like 5250 for 52.50 is caught. */
export const MAX_WEIGHT = 500;
export const MAX_SECONDS = 3600;
/** Reps, or metres on a carry. */
export const MAX_COUNT = 999;

export function showNumber(v: number | undefined): string {
  if (v === undefined || Number.isNaN(v)) return '';
  return String(Math.round(v * 100) / 100);
}

/**
 * The new value after leaving a box, or undefined to leave things as they are: nothing typed, not a number, the same
 * number, or one over the maximum (a slip). Unchanged has to mean no change, because a set's edit carries on to the
 * sets after it.
 */
export function readNumber(
  raw: string,
  value: number | undefined,
  { min = 0, max = MAX_COUNT, decimals = false }: { min?: number; max?: number; decimals?: boolean } = {},
): number | undefined {
  if (raw === showNumber(value)) return undefined;
  const n = parseFloat(raw.replace(',', '.'));
  if (Number.isNaN(n) || n > max) return undefined;
  const next = Math.max(min, decimals ? Math.round(n * 100) / 100 : Math.round(n));
  return next === value ? undefined : next;
}

/** One tap on − or +, kept between the limits. */
export function stepNumber(value: number | undefined, by: number, min = 0, max = MAX_COUNT): number {
  return Math.min(max, Math.max(min, Math.round(((value ?? 0) + by) * 100) / 100));
}
