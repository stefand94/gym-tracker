import { getExercise } from '../data/library';
import type { MuscleId } from '../data/muscles';
import type { Exercise, Lookup, RehabArea, Routine, RoutineBlock, RoutineItem, Workout, WorkoutItem } from '../types';

/** Pain during a session at or below this counts as a good session. */
const GOOD_MAX = 2;
/** Pain above this (during, or the next morning) means go back a phase. */
const BAD_ABOVE = 3;
/** Good sessions in a row needed to move up. */
export const STREAK = 2;
/** What the rehab in a normal workout counts for (2 exercises × 2 sets): four good ones pass a phase. */
export const DOSE_CREDIT = 0.5;

export const AREA_LABELS: Record<RehabArea, string> = { hamstring: 'Hamstring' };

const AREA_MUSCLE: Record<RehabArea, MuscleId> = { hamstring: 'hamstrings' };

/**
 * The exercises in a workout whose pain says something about the rehab: everything in a phase session, the dose, and
 * anything else that works the area. A sore shoulder on the bench doesn't.
 */
function rehabItems(w: Workout, routines: Routine[], area: RehabArea, lookup: Lookup): WorkoutItem[] {
  if (w.routineId && routines.some((r) => r.id === w.routineId && r.rehab?.area === area)) return w.blocks.flatMap((b) => b.items);
  const works = (i: WorkoutItem) => {
    const ex = lookup(i.exerciseId);
    return !!ex && [...ex.primary, ...ex.secondary].includes(AREA_MUSCLE[area]);
  };
  return w.blocks.flatMap((b) => (b.rehabDose === area ? b.items : b.items.filter(works)));
}

/** Highest pain logged on these exercises, or undefined if none was logged. */
function highestPain(items: WorkoutItem[]): number | undefined {
  const p = items.flatMap((i) => (i.status !== 'skipped' && i.pain !== undefined ? [i.pain] : []));
  return p.length ? Math.max(...p) : undefined;
}

const tracksPain = (items: WorkoutItem[]) => items.some((i) => i.trackPain || i.pain !== undefined);

export type Verdict = 'good' | 'bad' | 'ok' | 'unknown';

/** good: ≤2 and not worse next morning · bad: >3, or worse next morning (above 2) · ok: in between. Only rehab pain counts. */
export function verdict(w: Workout, routines: Routine[], area: RehabArea = 'hamstring', lookup: Lookup = getExercise): Verdict {
  const p = highestPain(rehabItems(w, routines, area, lookup));
  const next = w.nextDayPain ?? undefined;
  const worse = next !== undefined && next > Math.max(p ?? 0, GOOD_MAX);
  if ((p !== undefined && p > BAD_ABOVE) || worse) return 'bad';
  if (p === undefined) return 'unknown';
  return p <= GOOD_MAX ? 'good' : 'ok';
}

export interface RehabState {
  area: RehabArea;
  /** Phase you're on (1…maxPhase), or maxPhase + 1 once the last phase is passed. */
  phase: number;
  maxPhase: number;
  /** Good sessions in a row at the current phase: a phase session counts 1, the rehab in a normal workout ½. */
  streak: number;
  ready: boolean;
  /** Enough good work on the last phase, but none of it a full phase session (the running). */
  needsFull: boolean;
  dropBack: boolean;
  /** All phases passed: back to normal training. */
  done: boolean;
  /** How the latest pain-tracked workout with a score went; a workout without one doesn't clear a bad one. */
  pain: Verdict;
  /** When each exercise was last in a workout (`seen`, skipped too) and last done (`done`), as ISO times. */
  last: { seen: Map<string, string>; done: Map<string, string> };
  /** The routine to do next (current phase, the next one when ready, the previous one when dropping back). */
  next?: Routine;
}

/** When each exercise last came up and was last done, from finished workouts, newest first. */
function lastTimes(finished: Workout[]): RehabState['last'] {
  const seen = new Map<string, string>();
  const done = new Map<string, string>();
  for (const w of finished)
    for (const i of w.blocks.flatMap((b) => b.items)) {
      if (!seen.has(i.exerciseId)) seen.set(i.exerciseId, w.startedAt);
      if (!done.has(i.exerciseId) && i.status !== 'skipped' && i.sets.some((s) => s.done)) done.set(i.exerciseId, w.startedAt);
    }
  return { seen, done };
}

const phaseRoutines = (routines: Routine[], area: RehabArea) =>
  routines.filter((r) => r.rehab?.area === area && !r.archived).sort((a, b) => a.rehab!.phase - b.rehab!.phase);

/**
 * Goes through finished workouts, oldest first. A phase session sets the phase and counts 1 when good. A normal workout
 * whose rehab dose had an exercise of the current phase counts ½ when good; once a phase is passed, the next dose with
 * an exercise of the one after moves on to it. Pain over 2/10 (or worse next morning) starts the count again; a workout
 * without a pain score changes nothing. A finished rehab stays finished whatever the maintenance dose does.
 */
function walk(oldestFirst: Workout[], phases: Routine[], phaseOf: Map<string, number>, maxPhase: number, judge: (w: Workout) => Verdict) {
  const exercisesOf = new Map(phases.map((r) => [r.rehab!.phase, new Set(r.blocks.flatMap((b) => b.items.map((i) => i.exerciseId)))]));
  let phase = phases[0].rehab!.phase;
  let streak = 0;
  let full = false;
  const move = (to: number) => {
    phase = to;
    streak = 0;
    full = false;
  };
  for (const w of oldestFirst) {
    const own = w.routineId ? phaseOf.get(w.routineId) : undefined;
    const did = w.blocks
      .filter((b) => b.rehabDose)
      .flatMap((b) => b.items)
      .filter((i) => i.status !== 'skipped' && i.sets.some((s) => s.done))
      .map((i) => i.exerciseId);
    const has = (p: number) => did.some((id) => exercisesOf.get(p)?.has(id));
    if (own !== undefined) {
      if (own !== phase) move(own);
    } else {
      if (!did.length || (phase >= maxPhase && full && streak >= STREAK)) continue;
      if (streak >= STREAK && has(phase + 1)) move(phase + 1);
    }
    const v = judge(w);
    if (v === 'ok' || v === 'bad') {
      streak = 0;
      full = false;
    } else if (v === 'good' && own !== undefined) {
      streak++;
      full = true;
    } else if (v === 'good' && has(phase)) streak += DOSE_CREDIT;
  }
  return { phase, streak, full };
}

/**
 * Where the rehab stands, derived from history (see `walk`): move up after STREAK good sessions in a row; drop back
 * when the latest pain-tracked workout went badly.
 */
export function rehabState(
  history: Workout[],
  routines: Routine[],
  area: RehabArea = 'hamstring',
  lookup: Lookup = getExercise,
): RehabState | null {
  const phases = phaseRoutines(routines, area);
  if (!phases.length) return null;
  const maxPhase = phases[phases.length - 1].rehab!.phase;
  const phaseOf = new Map(phases.map((r) => [r.id, r.rehab!.phase]));
  const finished = history.filter((w) => w.finishedAt).sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1));
  const judge = (w: Workout) => verdict(w, routines, area, lookup);
  const { phase: at, streak, full } = walk([...finished].reverse(), phases, phaseOf, maxPhase, judge);
  let phase = at;
  const tracked = finished.filter((w) => tracksPain(rehabItems(w, routines, area, lookup)));
  const dropBack = !!tracked.length && judge(tracked[0]) === 'bad' && phase > phases[0].rehab!.phase;
  const passed = !dropBack && streak >= STREAK;
  // the last phase is the running: the rehab in normal workouts can't finish it alone
  const done = passed && phase >= maxPhase && full;
  const ready = passed && phase < maxPhase;
  const needsFull = passed && phase >= maxPhase && !full;
  if (done) phase = maxPhase + 1;
  const pain = tracked.map(judge).find((v) => v !== 'unknown') ?? 'unknown';
  const want = dropBack ? phase - 1 : ready ? phase + 1 : phase;
  const next = phases.find((r) => r.rehab!.phase === want);
  return { area, phase, maxPhase, streak, ready, needsFull, dropBack, done, pain, last: lastTimes(finished), next };
}

/** Prevention dose once rehab is done. */
const MAINTENANCE: Record<RehabArea, RoutineItem[]> = {
  hamstring: [{ exerciseId: 'nordic-curl', sets: 2, reps: 4, trackPain: true }],
};

/** The dose block a routine starts with, for when no routine has one (the app's own daily workout, say). */
export const DEFAULT_DOSE: Record<RehabArea, RoutineBlock> = {
  hamstring: {
    superset: true,
    rehabDose: 'hamstring',
    items: [
      { exerciseId: 'hamstring-iso-bridge', sets: 3, seconds: 30, trackPain: true },
      { exerciseId: 'glute-bridge', sets: 2, reps: 12, trackPain: true },
    ],
  },
};

/** The rehab dose block to use: a live routine's, else an archived one's, else the default. */
export function findDoseBlock(routines: Routine[], area: RehabArea): RoutineBlock {
  const live = routines.filter((r) => !r.archived);
  for (const list of [live, routines])
    for (const r of list) {
      const b = r.blocks.find((x) => x.rehabDose === area);
      if (b) return b;
    }
  return DEFAULT_DOSE[area];
}

/** The strength and lengthened phases: on either, the dose takes one exercise from each. */
const STRENGTH = 2;
const LENGTHENED = 3;
/** Lengthened work (Nordics, RDLs) waits this long after the last time, so never two days running. */
const LENGTHENED_REST_MS = 36 * 3600_000;

export interface Dose {
  items: RoutineItem[];
  /** Why it's lighter than usual today, for the screen. */
  note?: string;
}

/**
 * What a `rehabDose` block is today:
 * - phase 1: the block as written (holds);
 * - phases 2 and 3: one strength (phase 2) and one lengthened (phase 3) exercise, each the one that came up longest
 *   ago, one a hip hinge or bridge and the other a curl. Two strength ones when lengthened work was done in the last
 *   36 h or pain was over 2/10 last time;
 * - phase 4: its first two exercises that aren't intervals;
 * - after a bad session (over 3/10, or worse next morning): one phase back;
 * - rehab done: the maintenance dose.
 * Two sets each, pain tracked.
 */
export function rehabDose(
  block: RoutineBlock,
  state: RehabState | null,
  routines: Routine[],
  /** Lets the dose skip interval work (walk–jog stays in the phase session) and tell hinges from curls. */
  lookup?: (id: string) => Exercise | undefined,
  now = new Date(),
): Dose {
  if (!block.rehabDose || !state || state.area !== block.rehabDose) return { items: block.items };
  if (state.done) return { items: MAINTENANCE[block.rehabDose] };
  const itemsOf = (phase: number): RoutineItem[] =>
    (phaseRoutines(routines, state.area).find((r) => r.rehab!.phase === phase)?.blocks ?? [])
      .flatMap((b) => b.items)
      .filter((i) => !lookup?.(i.exerciseId)?.intervals);
  const dose = (items: RoutineItem[]) => items.map((i) => ({ ...i, sets: Math.min(i.sets ?? 2, 2), trackPain: true }));

  const back = state.dropBack || state.pain === 'bad';
  const phase = back ? state.phase - 1 : state.ready ? state.phase + 1 : state.phase;
  const note = back ? 'a step back: pain went up last time' : undefined;
  if (phase <= 1) return { items: block.items, note };
  if (phase > LENGTHENED) {
    const items = itemsOf(phase).slice(0, 2);
    return { items: items.length ? dose(items) : block.items, note };
  }

  const oldestFirst = (items: RoutineItem[]) => {
    const at = (i: RoutineItem) => state.last.seen.get(i.exerciseId) ?? '';
    return [...items].sort((a, b) => (at(a) < at(b) ? -1 : at(a) > at(b) ? 1 : 0));
  };
  const hip = (i: RoutineItem) => !!lookup?.(i.exerciseId)?.primary.includes('glutes');
  const strength = oldestFirst(itemsOf(STRENGTH));
  const lengthened = oldestFirst(itemsOf(LENGTHENED));
  const rested = lengthened.every((i) => {
    const at = state.last.done.get(i.exerciseId);
    return !at || now.getTime() - new Date(at).getTime() >= LENGTHENED_REST_MS;
  });
  const sore = back || state.pain === 'ok';
  const hard = rested && !sore ? lengthened[0] : undefined;
  const first = hard ?? strength[0];
  if (!first) return { items: block.items, note };
  const rest = strength.filter((i) => i.exerciseId !== first.exerciseId);
  const second = rest.find((i) => hip(i) !== hip(first)) ?? rest[0];
  // the strength one goes first: it warms the hamstring up for the lengthened one
  const items = [...(second ? [second] : []), first];
  return {
    items: dose(items),
    note: note ?? (sore ? 'phase 2 only: pain was over 2/10 last time' : rested ? undefined : 'phase 2 only: phase 3 work needs a day off'),
  };
}

/** Just the exercises of today's dose (see `rehabDose`). */
export const doseItems = (...args: Parameters<typeof rehabDose>): RoutineItem[] => rehabDose(...args).items;

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

/**
 * The workout to ask "how is it this morning?" about: the latest finished workout with pain-tracked rehab work from an
 * earlier day (up to 2 days back) that hasn't been answered or dismissed yet.
 */
export function morningCheck(
  history: Workout[],
  routines: Routine[],
  now = new Date(),
  area: RehabArea = 'hamstring',
  lookup: Lookup = getExercise,
): Workout | undefined {
  const tracked = (w: Workout) => !!w.finishedAt && tracksPain(rehabItems(w, routines, area, lookup));
  const latest = history.filter(tracked).sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1))[0];
  if (!latest || latest.nextDayPain !== undefined) return undefined;
  const started = new Date(latest.startedAt);
  if (dayKey(started) === dayKey(now)) return undefined;
  return now.getTime() - started.getTime() < 3 * 86400_000 ? latest : undefined;
}

/** One-line status for the Home rehab card. */
export function rehabStatus(s: RehabState): string {
  if (s.done) return 'All phases done — back to normal training, with a small Nordic dose.';
  if (s.dropBack) return `Pain went up last time — back to phase ${s.phase - 1} for now.`;
  if (s.ready) return `Ready for phase ${s.phase + 1}: your normal workouts move on to it.`;
  if (s.needsFull) return 'Strength done. One good full session of this phase (the running) finishes the rehab.';
  const per = 1 / DOSE_CREDIT;
  return `${s.streak * per} of ${STREAK * per} points. Rehab in a workout gives 1, a full session ${per}, when pain is logged at ${GOOD_MAX}/10 or less and isn't worse next morning.`;
}
