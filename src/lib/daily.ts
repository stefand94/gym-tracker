/**
 * A workout built in code from Stefan's own history: a main lift or two he already does, then smaller work from his
 * regulars for the muscles that are behind this week and rested, a loose push/pull lean away from the last session,
 * at most one new exercise, supersets whose kit goes together, sized to the minutes he has. What he does and what he
 * turns down comes from `learn.ts`. The rehab dose goes at the end.
 */

import { MUSCLE_IDS, MUSCLE_LABELS, WEEK_TARGETS, type MuscleId } from '../data/muscles';
import type { Exercise, Lookup, PlanPref, Routine, RoutineBlock, RoutineItem, Workout } from '../types';
import { heldBack, LEFT_OUT } from './aiContext';
import { exerciseGroup, type Group } from './groups';
import { isNever, isRegular, kitFits, learn, liking, pairLiking, type Learned } from './learn';
import { loadSince, PRIMARY_CREDIT, SECONDARY_CREDIT } from './muscleLoad';
import { finishedNewestFirst, lastStation, stationKey } from './prefill';
import { orderBlocks, tires } from './order';
import { doseItems, findDoseBlock, type RehabState } from './rehab';

export type Area = 'shoulders' | 'chest' | 'back' | 'arms' | 'core' | 'legs';
export type Kit = 'barbell' | 'cables' | 'dumbbells';
export type Avoid = Area | Kit;

export const AREAS: Area[] = ['shoulders', 'chest', 'back', 'arms', 'core', 'legs'];
export const KITS: Kit[] = ['barbell', 'cables', 'dumbbells'];
export const AVOID_LABELS: Record<Avoid, string> = {
  shoulders: 'Shoulders',
  chest: 'Chest',
  back: 'Back',
  arms: 'Arms',
  core: 'Core',
  legs: 'Legs',
  barbell: 'Barbell',
  cables: 'Cables',
  dumbbells: 'Dumbbells',
};

export const AREA_MUSCLES: Record<Area, MuscleId[]> = {
  shoulders: ['frontDelts', 'sideDelts', 'rearDelts'],
  chest: ['chest'],
  back: ['lats', 'upperBack', 'traps'],
  arms: ['biceps', 'triceps', 'forearms'],
  core: ['abs', 'obliques'],
  legs: ['quads', 'hamstrings', 'glutes', 'calves', 'abductors', 'adductors', 'lowerBack'],
};

const KIT_MATCH: Record<Kit, RegExp> = { barbell: /barbell|ez bar|smith/i, cables: /cable/i, dumbbells: /dumbbell/i };

/** Functional-area kit Stefan wants left out unless he asks (kettlebells, sled, boxes, medicine balls) and the track. */
const NOT_PROGRAMMED = /kettlebell|sled|box|medicine ball|treadmill/i;
/** Machines worth programming as a new exercise (he prefers free weights and cables). */
const MACHINES_OK = ['leg-press', 'leg-curl', 'leg-extension'];

export const TIME_CHOICES = [30, 45, 60, 75];

/** 45 min on weekdays, 60 at weekends. */
export function defaultMinutes(now = new Date()): number {
  const d = now.getDay();
  return d === 0 || d === 6 ? 60 : 45;
}

/** What extra time goes to: more exercises, or more sets of fewer. */
export type Volume = 'exercises' | 'sets';

export interface DailyOptions {
  minutes: number;
  focus?: Area;
  avoid?: Avoid[];
  /** Muscles picked on the Target tab: at least two thirds of the exercises train them, tired or not. */
  targets?: MuscleId[];
  volume?: Volume;
}

export interface DailyInput {
  history: Workout[];
  /** Every routine, archived ones too (for the supersets he set up and the rehab dose). */
  routines: Routine[];
  exercises: Exercise[];
  lookup: Lookup;
  rehab: RehabState | null;
  /** His corrections to what the planner learned. */
  planPrefs?: Record<string, PlanPref>;
  now?: Date;
}

export interface DailyPlan {
  routine: Routine;
  /** Why these, e.g. "Side delts and lats are lowest this week · leaning pull after a push day". */
  reason: string;
  /** Estimated minutes, rehab dose included. */
  minutes: number;
  /** Exercises he hasn't logged before. */
  newIds: string[];
}

export const DAILY_ID = 'daily';

// ---- Time ----

/** Minutes, from his logged sessions (sets aren't timestamped yet, so these are fitted by hand). */
const T = {
  setup: 1,
  supersetSetup: 1.5,
  work: 0.75,
  rest: 1.25,
  heavyRest: 1.75,
  lightRest: 1,
  switch: 0.25,
  roundRest: 1,
  warmupSet: 0.75,
};

function workMinutes(ex: Exercise | undefined, item: RoutineItem): number {
  if (ex?.type === 'timed') return (item.seconds ?? ex.defaults.seconds ?? 30) / 60 + 0.25;
  return T.work;
}

/** Estimated minutes for one block, rest and setting up included. */
export function blockMinutes(b: RoutineBlock, lookup: Lookup): number {
  const sets = (i: RoutineItem) => i.sets ?? lookup(i.exerciseId)?.defaults.sets ?? 3;
  if (b.superset && b.items.length > 1) {
    const rounds = Math.max(...b.items.map(sets));
    const work = b.items.reduce((s, i) => s + workMinutes(lookup(i.exerciseId), i), 0);
    return T.supersetSetup + rounds * (work + T.switch * (b.items.length - 1) + T.roundRest);
  }
  return b.items.reduce((total, i) => {
    const ex = lookup(i.exerciseId);
    const rest = ex?.warmup ? T.heavyRest : ex?.type === 'timed' || ex?.type === 'bodyweight' ? T.lightRest : T.rest;
    const warm = ex?.warmup ? 3 * T.warmupSet : 0;
    return total + T.setup + warm + sets(i) * (workMinutes(ex, i) + rest);
  }, 0);
}

export function planMinutes(blocks: RoutineBlock[], lookup: Lookup): number {
  return blocks.reduce((s, b) => s + blockMinutes(b, lookup), 0);
}

/** Minutes of made-up "on the estimate" training mixed in, so a few odd sessions can't swing the pace. */
const PACE_PRIOR = 90;
const PACE_SESSIONS = 10;

/**
 * How long he really takes next to the estimate (1.1 = 10% longer), from the tick times of his last sessions: start to
 * last tick, over the estimate for the sets he did. Whole sessions, because he often ticks several sets at once.
 */
export function learnPace(history: Workout[], lookup: Lookup): number {
  let real = PACE_PRIOR;
  let guess = PACE_PRIOR;
  let n = 0;
  for (const w of finishedNewestFirst(history)) {
    if (n >= PACE_SESSIONS) break;
    const done = w.blocks.flatMap((b) => b.items.flatMap((i) => (i.status === 'skipped' ? [] : i.sets.filter((s) => s.done))));
    const ticks = done.flatMap((s) => (s.at ? [new Date(s.at).getTime()] : []));
    if (done.length < 8 || ticks.length < done.length * 0.8) continue;
    const start = new Date(w.startedAt).getTime();
    const last = Math.max(...ticks);
    // ticked later from History, say
    if (Math.min(...ticks) < start || last > new Date(w.finishedAt!).getTime()) continue;
    const blocks = w.blocks
      .map((b) => ({
        superset: b.superset,
        items: b.items.flatMap((i) => {
          const sets = i.status === 'skipped' ? [] : i.sets.filter((s) => s.done);
          return sets.length ? [{ exerciseId: i.exerciseId, sets: sets.length, seconds: sets[0].seconds }] : [];
        }),
      }))
      .filter((b) => b.items.length);
    const est = planMinutes(blocks, lookup);
    const took = (last - start) / 60000;
    // a forgotten tick or a long break says nothing about his pace
    if (took < est * 0.4 || took > est * 2) continue;
    real += took;
    guess += est;
    n++;
  }
  return Math.min(1.5, Math.max(0.75, real / guess));
}

// ---- What he does ----

/** Sessions each exercise was done in (once a session, even when it was in two blocks). */
export function timesDone(history: Workout[]): Map<string, number> {
  const times = new Map<string, number>();
  for (const w of finishedNewestFirst(history)) {
    const done = w.blocks.flatMap((b) => b.items.filter((i) => i.status !== 'skipped' && i.sets.some((s) => s.done)));
    for (const id of new Set(done.map((i) => i.exerciseId))) times.set(id, (times.get(id) ?? 0) + 1);
  }
  return times;
}

/** Sessions each exercise was done in over the last two weeks. */
export const recentTimes = (history: Workout[], now = new Date()) =>
  timesDone(history.filter((w) => now.getTime() - new Date(w.startedAt).getTime() < REPEAT_DAYS * 86400000));

// ---- Picking ----

/** Muscles that get worked by nearly everything: they don't steer the pick. */
export const IGNORE: MuscleId[] = ['neck', 'forearms'];
const FATIGUE_FULL = 6;
/** Sets in the last 48 h count fully against a muscle: a tired muscle waits, however far behind its week is. */
const FATIGUE_WEIGHT = 1;
/** Shoulders are a focus Stefan wants more of (a standing rule). */
const SHOULDER_BONUS: Partial<Record<MuscleId, number>> = { sideDelts: 0.1, rearDelts: 0.1 };
const LEAN_BONUS = 0.15;
const FOCUS_BONUS = 0.5;
/** Past its week's sets a muscle still counts against an exercise, at half the rate (a bit over beats a lot over). */
const OVER_RATE = 0.5;
const OVER_FLOOR = -1;
/** An exercise from the last session, or done more than `OFTEN` times in two weeks, gives way when it's close. */
const REPEAT_LAST = 0.25;
const OFTEN = 3;
const REPEAT_EACH = 0.1;
const REPEAT_MAX = 0.2;
/** Cable stations are often taken: free weights win when it's close. */
const CABLE_COST = 0.15;
export const REPEAT_DAYS = 14;
/** Core exercises in a workout, unless core is the focus. */
export const maxCore = (minutes: number) => (minutes <= 45 ? 1 : 2);
/** Exercises he hasn't logged before: one, none when time is short. With next to nothing logged, anything goes. */
const maxNew = (minutes: number, known: number) => (known < KNOWN_ENOUGH ? 99 : minutes < 45 ? 0 : 1);
const KNOWN_ENOUGH = 6;
const NEW_COST = 0.1;
/** Sets in the last 48 h from which a muscle rests: the main lifts leave it out and the Target tab warns. */
export const TIRED_SETS = 4;
/** Supersets save time, so one that goes with what's chosen wins when it's close. */
const PAIR_BONUS = 0.15;
/** A muscle picked on the Target tab. */
const TARGET_BONUS = 0.8;
/** A main lift is fine a bit over its week's sets; below this it isn't today's. */
const MAIN_FLOOR = -0.5;

function areaOf(m: MuscleId): Area | null {
  for (const a of AREAS) if (AREA_MUSCLES[a].includes(m)) return a;
  return null;
}

/** Push or pull, whichever the last finished session did clearly more of; the lean goes the other way. */
function leanFrom(history: Workout[], lookup: Lookup): { lean: Group | null; last?: Workout } {
  const last = finishedNewestFirst(history)[0];
  if (!last) return { lean: null };
  let push = 0;
  let pull = 0;
  for (const b of last.blocks)
    for (const i of b.items) {
      if (i.status === 'skipped') continue;
      const ex = lookup(i.exerciseId);
      const g = ex && exerciseGroup(ex);
      const n = i.sets.filter((s) => s.done).length;
      if (g === 'push') push += n;
      if (g === 'pull') pull += n;
    }
  if (push > pull * 1.25 && push >= 4) return { lean: 'pull', last };
  if (pull > push * 1.25 && pull >= 4) return { lean: 'push', last };
  return { lean: null, last };
}

/** Exercises that can go in today's workout at all (also applied to Claude's plan). */
export function allowed(ex: Exercise, opts: DailyOptions, rehab: RehabState | null, dose: Set<string>): boolean {
  if (dose.has(ex.id) || LEFT_OUT.includes(ex.id) || ex.intervals || NOT_PROGRAMMED.test(ex.equipment)) return false;
  // grip-only and neck work (wrist curls, dead hangs) don't train what the day is picked for
  if (!ex.primary.length || ex.primary.every((m) => IGNORE.includes(m))) return false;
  if (heldBack(ex, rehab)) return false;
  for (const a of opts.avoid ?? []) {
    if (a in KIT_MATCH) {
      if (KIT_MATCH[a as Kit].test(ex.equipment)) return false;
    } else if (ex.primary.some((m) => AREA_MUSCLES[a as Area].includes(m))) return false;
  }
  return true;
}

const setsFor = (ex: Exercise, volume?: Volume) => {
  const sets = Math.min(4, Math.max(2, ex.defaults.sets || 3));
  return volume === 'sets' ? sets + 1 : volume === 'exercises' ? Math.min(3, sets) : sets;
};

/** The big lifts a workout is built around: presses, rows and pulldowns (and the heavy barbell lifts). */
export function isMainLift(e: Exercise): boolean {
  if (e.warmup) return true;
  const big = e.primary.some((m) => m === 'chest' || m === 'lats' || m === 'upperBack' || m === 'frontDelts');
  const arms = e.secondary.includes('triceps') || e.secondary.includes('biceps');
  if (e.type === 'timed' || !big || !arms || e.primary.includes('triceps')) return false;
  // push-ups are light; pull-ups aren't. A pullover isn't a press or a pull.
  if (/bodyweight/i.test(e.equipment) && !e.primary.includes('lats')) return false;
  return !(e.primary.includes('lats') && e.primary.includes('chest'));
}

/** Walked with, so not part of a superset unless he does that. */
const isCarry = (e: Exercise) => /-carry$/.test(e.id);

/** The order picked in: heavy barbell lifts and other main lifts first, carries late, core last (`orderBlocks` then fixes what would tire what). */
function ordered(list: Exercise[]): Exercise[] {
  const rank = (e: Exercise) => (e.warmup ? 0 : exerciseGroup(e) === 'core' ? 3 : isCarry(e) ? 2 : isMainLift(e) ? 1 : 1.5);
  return list
    .map((e, n) => ({ e, n }))
    .sort((a, b) => rank(a.e) - rank(b.e) || a.n - b.n)
    .map(({ e }) => e);
}

const equipClass = (ex: Exercise) =>
  /cable/i.test(ex.equipment) ? 'cable' : /dumbbell/i.test(ex.equipment) ? 'dumbbells' : ex.equipment.toLowerCase();

/** Whether two exercises can be supersetted: kit that can be used together, or a pair he really does. */
export function canPair(a: Exercise, b: Exercise, learned: Learned, history: Workout[]): boolean {
  const likes = pairLiking(learned, a.id, b.id);
  return likes !== null && (likes >= 1 || kitFits(a, b, (id) => lastStation(id, history)));
}

/**
 * Blocks for the chosen exercises, in their order: the best-matched pairs go first, scored on how often he supersets
 * them, the same station, the same kit and push with pull. Never two for the same main muscle, kit that can't be used
 * together (`canPair`), or core with anything but core; heavy barbell lifts stay on their own unless time is very
 * short. With more time, only pairs he already does (or that share a station) are made.
 */
export function layoutBlocks(list: Exercise[], minutes: number, learned: Learned, history: Workout[], volume?: Volume): RoutineBlock[] {
  const station = new Map(list.map((e) => [e.id, lastStation(e.id, history)]));
  const score = (a: Exercise, b: Exercise): number => {
    if (a.primary.some((m) => b.primary.includes(m)) || !canPair(a, b, learned, history)) return -1;
    // curls with rows, triceps with presses: the small one would tire the big one
    if (tires(a, b) || tires(b, a)) return -1;
    if ((a.warmup || b.warmup) && minutes > 30) return -1;
    if ((isCarry(a) || isCarry(b)) && !pairLiking(learned, a.id, b.id)) return -1;
    const ga = exerciseGroup(a);
    const gb = exerciseGroup(b);
    if ((ga === 'core') !== (gb === 'core')) return -1;
    const sa = station.get(a.id);
    const sb = station.get(b.id);
    let s = (pairLiking(learned, a.id, b.id) ?? 0) * 3;
    if (sa && sb && stationKey(sa) === stationKey(sb)) s += 2;
    if (equipClass(a) === equipClass(b)) s += 1;
    if (ga !== gb) s += 0.5;
    return s;
  };
  const need = minutes <= 45 ? 1 : 2.5;
  const options: { a: number; b: number; s: number }[] = [];
  for (let a = 0; a < list.length; a++)
    for (let b = a + 1; b < list.length; b++) {
      const s = score(list[a], list[b]);
      if (s >= need) options.push({ a, b, s });
    }
  options.sort((x, y) => y.s - x.s || x.a - y.a || x.b - y.b);
  const partner = new Map<number, number>();
  for (const { a, b } of options) {
    if (partner.has(a) || partner.has(b)) continue;
    partner.set(a, b);
    partner.set(b, a);
  }
  const item = (e: Exercise): RoutineItem => ({ exerciseId: e.id, sets: setsFor(e, volume) });
  const blocks: RoutineBlock[] = [];
  const placed = new Set<number>();
  list.forEach((e, n) => {
    if (placed.has(n)) return;
    placed.add(n);
    const p = partner.get(n);
    if (p === undefined) return blocks.push({ items: [item(e)] });
    placed.add(p);
    blocks.push({ superset: true, items: [item(e), item(list[p])] });
  });
  return blocks;
}

const joinNames = (names: string[]) => (names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

/** The rehab dose block as it is in the routine, and as it will be filled in when the workout starts. */
export function doseFor({ rehab, routines, lookup, now = new Date() }: DailyInput): {
  block: RoutineBlock | null;
  filled: RoutineBlock | null;
} {
  const block = rehab ? (findDoseBlock(routines, rehab.area) ?? null) : null;
  return { block, filled: block && { ...block, items: doseItems(block, rehab, routines, lookup, now) } };
}

/**
 * Builds a workout. Same inputs, same workout. With `keep` (blocks of a plan already made, no rehab dose) those stay as
 * they are and it only adds to them, up to the minutes.
 */
export function buildDaily(input: DailyInput, opts: DailyOptions, keep: RoutineBlock[] = []): DailyPlan {
  const { history, routines, exercises, lookup, rehab, planPrefs, now = new Date() } = input;
  const { minutes, volume } = opts;
  const pace = learnPace(history, lookup);
  const times = timesDone(history);
  const learned = learn(history, routines, planPrefs, now);
  const targets = new Set(opts.targets ?? []);

  const { block: doseBlock, filled: dose } = doseFor(input);
  const doseIds = new Set(dose?.items.map((i) => i.exerciseId));
  const doseMinutes = dose ? blockMinutes(dose, lookup) * pace : 0;

  // how much each muscle wants work today
  const week = loadSince(history, 7, lookup, now);
  const recent = loadSince(history, 2, lookup, now);
  const { lean, last } = leanFrom(history, lookup);
  const want = {} as Record<MuscleId, number>;
  for (const m of MUSCLE_IDS) {
    if (IGNORE.includes(m) || !WEEK_TARGETS[m]) {
      want[m] = 0;
      continue;
    }
    // past the target still ranks muscles (a bit over beats a lot over), so the time always gets filled
    const left = 1 - week[m] / WEEK_TARGETS[m];
    const need = left >= 0 ? left : Math.max(OVER_FLOOR, left * OVER_RATE);
    const fatigue = Math.min(1, recent[m] / FATIGUE_FULL);
    const area = areaOf(m);
    // his pick on the Target tab stands, tired or over its target
    if (targets.has(m)) {
      want[m] = Math.max(0, need) + TARGET_BONUS;
      continue;
    }
    let w = need - FATIGUE_WEIGHT * fatigue + (SHOULDER_BONUS[m] ?? 0);
    if (lean && area !== 'core' && area !== 'legs') {
      const g = m === 'rearDelts' || m === 'lats' || m === 'upperBack' || m === 'traps' || m === 'biceps' ? 'pull' : 'push';
      if (g === lean) w += LEAN_BONUS;
    }
    if (opts.focus && area === opts.focus) w += FOCUS_BONUS;
    want[m] = w;
  }
  const start = { ...want };

  const pool = exercises.filter((e) => allowed(e, opts, rehab, doseIds) && !isNever(learned, e.id));
  // secondary muscles count for less here than in the load, so big lifts don't crowd out the rest
  const value = (e: Exercise) => e.primary.reduce((s, m) => s + want[m], 0) + e.secondary.reduce((s, m) => s + want[m] * 0.35, 0);
  // variety comes from rotating his own exercises: last session's, and the ones done most lately, step aside when it's close
  const lastIds = new Set(
    last ? last.blocks.flatMap((b) => b.items.filter((i) => i.sets.some((x) => x.done)).map((i) => i.exerciseId)) : [],
  );
  const lately = recentTimes(history, now);
  const repeat = (e: Exercise) =>
    (lastIds.has(e.id) ? REPEAT_LAST : 0) +
    (isMainLift(e) ? 0 : Math.min(REPEAT_MAX, REPEAT_EACH * Math.max(0, (lately.get(e.id) ?? 0) - OFTEN)));
  const picking = !!opts.focus || targets.size > 0;
  const inFocus = (e: Exercise) =>
    targets.size ? e.primary.some((m) => targets.has(m)) : !!opts.focus && e.primary.some((m) => AREA_MUSCLES[opts.focus!].includes(m));
  // a focus gets at least half the exercises, picked muscles two thirds
  const share = targets.size ? 2 / 3 : 1 / 2;
  const canBeNew = (e: Exercise) => e.equipment !== 'Machine' || MACHINES_OK.includes(e.id);

  const kept = keep.flatMap((b) => b.items.map((i) => lookup(i.exerciseId))).filter((e): e is Exercise => !!e);
  const chosen: Exercise[] = [...kept];
  const newIds: string[] = kept.filter((e) => !times.has(e.id)).map((e) => e.id);
  const did = (e: Exercise, sets: number) => {
    for (const m of e.primary) if (WEEK_TARGETS[m]) want[m] -= (sets * PRIMARY_CREDIT) / WEEK_TARGETS[m];
    for (const m of e.secondary) if (WEEK_TARGETS[m]) want[m] -= (sets * SECONDARY_CREDIT) / WEEK_TARGETS[m];
  };
  for (const b of keep) for (const i of b.items) if (lookup(i.exerciseId)) did(lookup(i.exerciseId)!, i.sets ?? 3);
  /** Kept blocks first (their core last), what's added in between. */
  const layout = (list: Exercise[]) => {
    const added = layoutBlocks(ordered(list.filter((e) => !kept.includes(e))), minutes, learned, history, volume);
    const core = (b: RoutineBlock) => b.items.every((i) => exerciseGroup(lookup(i.exerciseId)!) === 'core');
    const main = [...keep.filter((b) => !core(b)), ...added.filter((b) => !core(b))];
    return orderBlocks([...main, ...keep.filter(core), ...added.filter(core)], lookup).blocks;
  };
  const isCore = (e: Exercise) => exerciseGroup(e) === 'core';
  const budget = minutes - doseMinutes;
  const coreFocus = opts.focus === 'core' || targets.has('abs') || targets.has('obliques');
  // one main lift, two from 45 min: one he does, for muscles that are rested and not already well over their week
  const mains = minutes < 45 ? 1 : 2;
  const maxSame = targets.size ? (targets.size < 3 ? 3 : 2) : 1;
  const mainOk = (e: Exercise) =>
    isMainLift(e) &&
    times.has(e.id) &&
    liking(learned, e.id) >= 0 &&
    (!picking || inFocus(e)) &&
    !chosen.some((c) => isMainLift(c) && c.primary.some((m) => e.primary.includes(m))) &&
    e.primary.every((m) => targets.has(m) || (recent[m] < TIRED_SETS && start[m] > MAIN_FLOOR));
  /** Goes in a superset with something chosen that has no partner yet. */
  const pairs = (e: Exercise, single: Exercise[]) => single.some((c) => layoutBlocks([c, e], minutes, learned, history).length === 1);
  // one exercise per movement: not two that work exactly the same main muscles (picked muscles may get more)
  const same = (c: Exercise, e: Exercise) => c.primary.length === e.primary.length && c.primary.every((m) => e.primary.includes(m));
  for (;;) {
    let best: Exercise | null = null;
    let bestScore = -Infinity;
    const coreFull = !coreFocus && chosen.filter(isCore).length >= maxCore(minutes);
    const newFull = newIds.length >= maxNew(minutes, times.size);
    const missing = [...targets].filter((m) => !chosen.some((c) => c.primary.includes(m)));
    // a picked muscle none of his exercises train may have a new one, whatever the limit
    const unknown = missing.filter((m) => !pool.some((e) => times.has(e.id) && e.primary.includes(m)));
    let options = pool.filter(
      (e) =>
        !chosen.includes(e) &&
        chosen.filter((c) => same(c, e)).length < maxSame &&
        (times.has(e.id) || (canBeNew(e) && (!newFull || e.primary.some((m) => unknown.includes(m))))) &&
        !(coreFull && isCore(e)),
    );
    // each turn narrows the choice when something fits it: the focus first, then the main lifts
    if (picking && chosen.filter(inFocus).length < (chosen.length + 1) * share && options.some(inFocus)) options = options.filter(inFocus);
    // every picked muscle gets an exercise before one gets a second
    const fills = (e: Exercise) => e.primary.some((m) => missing.includes(m));
    if (options.some(fills)) options = options.filter(fills);
    const mainTurn = chosen.filter(isMainLift).length < mains && options.some(mainOk);
    if (mainTurn) options = options.filter(mainOk);
    const single = layout(chosen)
      .filter((b) => b.items.length === 1)
      .map((b) => lookup(b.items[0].exerciseId)!)
      .filter((c) => !kept.includes(c));
    for (const e of options) {
      const s =
        value(e) +
        liking(learned, e.id) +
        (pairs(e, single) ? PAIR_BONUS : 0) +
        // his bench beats a press he did once
        (mainTurn && isRegular(learned, e.id) ? 0.3 : 0) -
        repeat(e) -
        (times.has(e.id) ? 0 : NEW_COST) -
        (/cable/i.test(e.equipment) ? CABLE_COST : 0);
      if (s > bestScore) {
        best = e;
        bestScore = s;
      }
    }
    if (!best) break;
    const fits = planMinutes(layout([...chosen, best]), lookup) * pace <= budget + 3;
    if (!fits && chosen.length >= 2) break;
    chosen.push(best);
    if (!times.has(best.id)) newIds.push(best.id);
    did(best, setsFor(best, volume));
    if (!fits) break;
  }

  const blocks = layout(chosen);
  const all = dose ? [...blocks, doseBlock!] : blocks;

  // name: the areas it does most for
  const byArea = new Map<Area, number>();
  for (const e of chosen) {
    const sets = setsFor(e);
    for (const m of e.primary) {
      const a = areaOf(m);
      if (a) byArea.set(a, (byArea.get(a) ?? 0) + sets);
    }
  }
  const areas = [...byArea].sort((a, b) => b[1] - a[1]);
  const top = areas.filter(([, n], i) => i < 2 && n >= areas[0][1] * 0.5).map(([a]) => AVOID_LABELS[a]);
  const name = top.length ? top.join(' + ') : 'Workout';

  // reason: the muscles most behind that it trains, and the lean
  const trained = new Set(chosen.flatMap((e) => e.primary));
  // core is in most sessions: name it only when it's the focus or nothing else is behind
  const lagging = [...trained].filter((m) => !IGNORE.includes(m) && week[m] < WEEK_TARGETS[m] * 0.6);
  const notCore = lagging.filter((m) => areaOf(m) !== 'core');
  const behind = (opts.focus === 'core' || !notCore.length ? lagging : notCore).sort((a, b) => start[b] - start[a]).slice(0, 2);
  const anyThisWeek = MUSCLE_IDS.some((m) => week[m] > 0);
  const parts: string[] = [];
  if (targets.size) parts.push(`For ${joinNames([...targets].map((m) => MUSCLE_LABELS[m].toLowerCase()))}`);
  else if (opts.focus) parts.push(`${AVOID_LABELS[opts.focus]} focus`);
  if (!anyThisWeek) parts.push('Nothing logged this week yet');
  else if (targets.size) parts.push(`${chosen.filter(inFocus).length} of ${chosen.length} exercises train them`);
  else if (behind.length)
    parts.push(
      `${joinNames(behind.map((m, i) => (i ? MUSCLE_LABELS[m].toLowerCase() : MUSCLE_LABELS[m])))} ${behind.length > 1 || MUSCLE_LABELS[behind[0]].endsWith('s') ? 'are' : 'is'} behind this week`,
    );
  else parts.push('Every muscle has had its sets this week: the most rested first');
  if (lean && last && !targets.size) parts.push(`leaning ${lean} after ${last.name}`);
  const reason = parts.join(' · ');

  return {
    routine: { id: DAILY_ID, name, blocks: all },
    reason: reason.charAt(0).toUpperCase() + reason.slice(1),
    minutes: Math.round(planMinutes(blocks, lookup) * pace + doseMinutes),
    newIds,
  };
}
