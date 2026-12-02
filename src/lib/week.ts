/** Where each muscle stands over the last 7 days, for picking what to train (the Target tab). */

import { MUSCLE_IDS, WEEK_TARGETS, type MuscleId } from '../data/muscles';
import { allowed, AREA_MUSCLES, IGNORE, TIRED_SETS, type DailyInput } from './daily';
import { loadSince } from './muscleLoad';

export type WeekStatus = 'behind' | 'on' | 'over';

export interface MuscleWeek {
  id: MuscleId;
  sets: number;
  target: number;
  ratio: number;
  status: WeekStatus;
  /** Trained hard in the last 48 h. */
  tired: boolean;
  /** Sets left tomorrow, once the oldest day is out of the 7 days. */
  tomorrow: number;
}

const BEHIND = 0.85;
const OVER = 1.15;
/** How many muscles to pick for him. */
const PICKS = 4;

/** Muscles there's a programmable exercise for (legs wait for the rehab), furthest behind first. */
export function muscleWeek(input: DailyInput): MuscleWeek[] {
  const { history, exercises, lookup, rehab, now = new Date() } = input;
  const usable = new Set(exercises.filter((e) => allowed(e, { minutes: 60 }, rehab, new Set())).flatMap((e) => e.primary));
  const week = loadSince(history, 7, lookup, now);
  const recent = loadSince(history, 2, lookup, now);
  const next = loadSince(history, 6, lookup, now);
  return MUSCLE_IDS.filter((m) => WEEK_TARGETS[m] > 0 && !IGNORE.includes(m) && usable.has(m))
    .map((id): MuscleWeek => {
      const target = WEEK_TARGETS[id];
      const ratio = week[id] / target;
      const status = ratio < BEHIND ? 'behind' : ratio > OVER ? 'over' : 'on';
      return { id, sets: week[id], target, ratio, status, tired: recent[id] >= TIRED_SETS, tomorrow: next[id] };
    })
    .sort((a, b) => a.ratio - b.ratio);
}

const isCore = (m: MuscleWeek) => AREA_MUSCLES.core.includes(m.id);

/** What to train if he picks nothing himself: the rested muscles furthest behind, one core muscle at most. */
export const suggestedPicks = (week: MuscleWeek[]): MuscleId[] =>
  week
    .filter((m) => m.status === 'behind' && !m.tired)
    .filter((m, _, list) => !isCore(m) || m === list.find(isCore))
    .slice(0, PICKS)
    .map((m) => m.id);

/** Muscles that lose a quarter of their target or more tomorrow, the biggest drop first. */
export const dropsTomorrow = (week: MuscleWeek[]): MuscleWeek[] =>
  week
    .filter((m) => m.sets - m.tomorrow >= m.target / 4)
    .sort((a, b) => (b.sets - b.tomorrow) / b.target - (a.sets - a.tomorrow) / a.target)
    .slice(0, 3);
