/**
 * What the app has learned about how Stefan trains, worked out from his logs: the exercises he keeps doing, the ones
 * he swaps out of a plan, and what he supersets or takes apart. Nothing here is stored except his own corrections
 * (`planPrefs`); the rest comes from history, where a workout started from a plan carries that plan (`Workout.planned`).
 */

import type { Exercise, Lookup, PlanPref, Routine, Workout, WorkoutBlock } from '../types';
import { finishedNewestFirst } from './prefill';

/** A signal counts half after this many days, so old habits fade. */
const HALF_LIFE = 45;
/** Times he has to turn an exercise down before the app plans it less. */
const EX_MIN = 3;
/** Times he has to take a superset apart before the app stops making it. */
const PAIR_MIN = 2;
/** Score from which an exercise is one of his regulars. */
const REGULAR = 2;

export interface Signal {
  /** Weighted and faded: what speaks for it and against it. */
  up: number;
  down: number;
  /** Plain count of the times he turned it down. */
  no: number;
}

export interface Learned {
  exercises: Map<string, Signal>;
  /** Keyed "a|b" (see `pairKey`). */
  pairs: Map<string, Signal>;
  /** His own corrections, by exercise id or pair key. */
  prefs: Record<string, PlanPref>;
}

export const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

function pairsOf(ids: string[]): string[] {
  const out = new Set<string>();
  ids.forEach((a, i) => ids.slice(i + 1).forEach((b) => a !== b && out.add(pairKey(a, b))));
  return [...out];
}

const doneIds = (b: WorkoutBlock) => b.items.filter((i) => i.status !== 'skipped' && i.sets.some((s) => s.done)).map((i) => i.exerciseId);

export function learn(history: Workout[], routines: Routine[], prefs: Record<string, PlanPref> = {}, now = new Date()): Learned {
  const exercises = new Map<string, Signal>();
  const pairs = new Map<string, Signal>();
  const add = (map: Map<string, Signal>, key: string, amount: number, fade: number) => {
    const s = map.get(key) ?? { up: 0, down: 0, no: 0 };
    if (amount > 0) s.up += amount * fade;
    else {
      s.down -= amount * fade;
      s.no++;
    }
    map.set(key, s);
  };

  for (const w of finishedNewestFirst(history)) {
    const fade = 0.5 ** (Math.max(0, now.getTime() - new Date(w.startedAt).getTime()) / 86400000 / HALF_LIFE);
    const blocks = w.blocks.filter((b) => !b.rehabDose);
    const done = new Set(blocks.flatMap(doneIds));
    const donePairs = new Set(blocks.filter((b) => b.superset).flatMap((b) => pairsOf(doneIds(b))));
    const plan = w.planned;
    if (!plan) {
      // his own choice says more than a routine set up for him
      const weight = w.routineId ? 0.5 : 1;
      for (const id of done) add(exercises, id, weight, fade);
      for (const p of donePairs) add(pairs, p, weight, fade);
      continue;
    }
    const swaps = plan.swaps ?? [];
    const swappedOut = new Set(swaps.map((s) => s.from));
    const swappedIn = new Set(swaps.map((s) => s.to));
    const planned = new Set(plan.blocks.flat());
    const plannedPairs = new Set(plan.blocks.flatMap(pairsOf));
    for (const id of done) add(exercises, id, planned.has(id) && !swappedIn.has(id) ? 0.5 : 1.5, fade);
    for (const p of donePairs) add(pairs, p, plannedPairs.has(p) ? 0.5 : 1.5, fade);
    for (const s of swaps) if (s.why !== 'taken') add(exercises, s.from, s.why === 'today' ? -0.5 : -1, fade);
    // a workout with nothing ticked says nothing; one he ran out of time for leaves the rest unticked, not refused
    if (!done.size) continue;
    const items = new Map(blocks.flatMap((b) => b.items.map((i) => [i.exerciseId, i] as const)));
    for (const id of planned) {
      if (done.has(id) || swappedOut.has(id)) continue;
      const item = items.get(id);
      // skipped or taken out during the workout: often just a busy station, so it counts half
      if (!item || item.status === 'skipped') add(exercises, id, -0.5, fade);
    }
    for (const p of plannedPairs) {
      const [a, b] = p.split('|');
      if (done.has(a) && done.has(b) && !donePairs.has(p)) add(pairs, p, -1, fade);
    }
  }
  for (const r of routines)
    for (const b of r.blocks)
      if (b.superset && !b.rehabDose) for (const p of pairsOf(b.items.map((i) => i.exerciseId))) add(pairs, p, 0.25, 1);
  return { exercises, pairs, prefs };
}

/** Never plan it: he said so. */
export const isNever = (l: Learned, id: string) => l.prefs[id]?.plan === 'never';

/**
 * How much the planner leans towards (up to +0.35) or away from (down to −0.6) an exercise. His own correction wins;
 * otherwise doing it counts at once, turning it down only after `EX_MIN` times.
 */
export function liking(l: Learned, id: string): number {
  const pref = l.prefs[id]?.plan;
  if (pref === 'more') return 0.35;
  if (pref === 'less') return -0.4;
  const s = l.exercises.get(id);
  if (!s) return 0;
  const up = Math.min(0.35, 0.08 * s.up);
  return s.no >= EX_MIN ? Math.max(-0.6, up - 0.2 * s.down) : up;
}

/** One of his regulars: done a few times lately and not turned down more than that. */
export function isRegular(l: Learned, id: string): boolean {
  const pref = l.prefs[id]?.plan;
  if (pref && pref !== 'auto') return pref === 'more';
  const s = l.exercises.get(id);
  return !!s && s.up >= REGULAR && liking(l, id) > 0;
}

/** How much he pairs two exercises; null when he doesn't want them together. */
export function pairLiking(l: Learned, a: string, b: string): number | null {
  const key = pairKey(a, b);
  if (l.prefs[key]?.plan === 'never') return null;
  const s = l.pairs.get(key);
  if (!s) return 0;
  if (s.no >= PAIR_MIN && s.down >= s.up) return null;
  return s.up;
}

export interface LearnedRow {
  /** Exercise id or pair key. */
  key: string;
  label: string;
}

export interface LearnedList {
  regulars: LearnedRow[];
  less: LearnedRow[];
  never: LearnedRow[];
  pairs: LearnedRow[];
  apart: LearnedRow[];
}

/** What it has learned, as lists: for Settings and for Claude. */
export function learnedList(l: Learned, lookup: Lookup): LearnedList {
  const ids = [...new Set([...l.exercises.keys(), ...Object.keys(l.prefs).filter((k) => !k.includes('|'))])].filter((id) => lookup(id));
  const row = (id: string): LearnedRow => ({ key: id, label: lookup(id)!.name });
  const byLiking = (a: string, b: string) => liking(l, b) - liking(l, a) || (l.exercises.get(b)?.up ?? 0) - (l.exercises.get(a)?.up ?? 0);
  const keys = [...new Set([...l.pairs.keys(), ...Object.keys(l.prefs).filter((k) => k.includes('|'))])].filter((k) =>
    k.split('|').every((id) => lookup(id)),
  );
  const pairRow = (k: string): LearnedRow => ({
    key: k,
    label: k
      .split('|')
      .map((id) => lookup(id)!.name)
      .join(' + '),
  });
  const of = (k: string) => {
    const [a, b] = k.split('|');
    return pairLiking(l, a, b);
  };
  return {
    regulars: ids
      .filter((id) => isRegular(l, id))
      .sort(byLiking)
      .map(row),
    less: ids.filter((id) => !isNever(l, id) && liking(l, id) < 0).map(row),
    never: ids.filter((id) => isNever(l, id)).map(row),
    pairs: keys
      .filter((k) => (of(k) ?? 0) >= 1)
      .sort((a, b) => (of(b) ?? 0) - (of(a) ?? 0))
      .map(pairRow),
    apart: keys.filter((k) => of(k) === null).map(pairRow),
  };
}

/** The same lists for Claude, with ids. */
export function learnedText(l: Learned, lookup: Lookup): string {
  const list = learnedList(l, lookup);
  const line = (label: string, rows: LearnedRow[], sep = ', ') =>
    rows.length ? `${label}: ${rows.map((r) => r.key.replace('|', ' + ')).join(sep)}` : '';
  return (
    [
      line('His regulars', list.regulars),
      line('Often swaps out or skips (avoid)', list.less),
      line('Never plan', list.never),
      line('Supersets he does', list.pairs),
      line('Never superset', list.apart),
    ]
      .filter(Boolean)
      .join('\n') || 'Nothing yet.'
  );
}

// ---- Which kit goes together in a superset ----

type KitClass = 'body' | 'free' | 'cable' | 'machine';

function kitClass(ex: Exercise): KitClass {
  if (/bodyweight/i.test(ex.equipment)) return 'body';
  if (/cable/i.test(ex.equipment)) return 'cable';
  if (/machine/i.test(ex.equipment)) return 'machine';
  return 'free';
}

/**
 * Two exercises whose kit can be used at the same time: dumbbells, bars and other free kit with each other, cables only
 * with cables at the same station (`station` gives the last one used), bodyweight with anything, machines with nothing else.
 */
export function kitFits(a: Exercise, b: Exercise, station: (id: string) => string | undefined = () => undefined): boolean {
  const ka = kitClass(a);
  const kb = kitClass(b);
  if (ka === 'body' || kb === 'body') return true;
  if (ka !== kb || ka === 'machine') return false;
  if (ka === 'free') return true;
  const sa = station(a.id);
  const sb = station(b.id);
  return !sa || !sb || sa.trim().toLowerCase() === sb.trim().toLowerCase();
}
