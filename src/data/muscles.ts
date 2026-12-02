export const MUSCLE_IDS = [
  'neck',
  'traps',
  'frontDelts',
  'sideDelts',
  'rearDelts',
  'chest',
  'biceps',
  'triceps',
  'forearms',
  'lats',
  'upperBack',
  'lowerBack',
  'abs',
  'obliques',
  'glutes',
  'abductors',
  'adductors',
  'quads',
  'hamstrings',
  'calves',
] as const;

export type MuscleId = (typeof MUSCLE_IDS)[number];

export const MUSCLE_LABELS: Record<MuscleId, string> = {
  neck: 'Neck',
  traps: 'Traps',
  frontDelts: 'Front delts',
  sideDelts: 'Side delts',
  rearDelts: 'Rear delts',
  chest: 'Chest',
  biceps: 'Biceps',
  triceps: 'Triceps',
  forearms: 'Forearms',
  lats: 'Lats',
  upperBack: 'Upper back',
  lowerBack: 'Lower back',
  abs: 'Abs',
  obliques: 'Obliques',
  glutes: 'Glutes',
  abductors: 'Abductors',
  adductors: 'Adductors',
  quads: 'Quads',
  hamstrings: 'Hamstrings',
  calves: 'Calves',
};

/**
 * Weighted sets a week each muscle wants (primary 1, secondary ½). Big movers and the shoulders he wants more of get
 * more; front delts count the half sets every press gives them; grip, neck and the small hip muscles need little of their own.
 */
export const WEEK_TARGETS: Record<MuscleId, number> = {
  neck: 0,
  traps: 12,
  frontDelts: 16,
  sideDelts: 18,
  rearDelts: 16,
  chest: 18,
  biceps: 16,
  triceps: 16,
  forearms: 8,
  lats: 18,
  upperBack: 18,
  lowerBack: 8,
  abs: 12,
  obliques: 10,
  glutes: 14,
  abductors: 6,
  adductors: 6,
  quads: 16,
  hamstrings: 14,
  calves: 10,
};

export function isMuscleId(x: string): x is MuscleId {
  return (MUSCLE_IDS as readonly string[]).includes(x);
}
