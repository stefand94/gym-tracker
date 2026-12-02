/**
 * One plan per day: a plan is made once, and the other lengths only add to it or trim it. All lengths are worked out
 * together and kept, so switching back gives exactly the same workout. Also the swaps made on a plan before starting.
 */

import type { Exercise, PlannedWorkout, PlanSwap, RoutineBlock, SwapReason, Workout } from '../types';
import {
  allowed,
  buildDaily,
  canPair,
  doseFor,
  layoutBlocks,
  learnPace,
  planMinutes,
  TIME_CHOICES,
  timesDone,
  type DailyInput,
  type DailyOptions,
} from './daily';
import { isNever, learn, liking, type Learned } from './learn';
import { orderBlocks } from './order';
import { similarity } from './similar';

/** A plan's blocks for each length (minutes), the rehab dose included. */
export type Fits = Record<number, RoutineBlock[]>;

/** Minutes over the chosen time that are still fine (the time is an estimate), and room worth filling. */
const OVER = 5;
const ROOM = 8;

/** Estimated minutes at his pace, the rehab dose as it will be filled in. */
export function dayMinutes(blocks: RoutineBlock[], input: DailyInput): number {
  const { filled } = doseFor(input);
  const real = blocks.map((b) => (b.rehabDose && filled ? filled : b));
  return Math.round(planMinutes(real, input.lookup) * learnPace(input.history, input.lookup));
}

/** The plan shortened: blocks come off the end; the first of a superset stays when there's room for it alone. */
function trim(blocks: RoutineBlock[], minutes: number, input: DailyInput): RoutineBlock[] {
  const dose = blocks.filter((b) => b.rehabDose);
  const list = blocks.filter((b) => !b.rehabDose);
  const fits = (l: RoutineBlock[]) => dayMinutes([...l, ...dose], input) <= minutes + OVER;
  while (list.length > 1 && !fits(list)) {
    const last = list.pop()!;
    const first = { items: last.items.slice(0, 1) };
    if (last.items.length > 1 && fits([...list, first])) {
      list.push(first);
      break;
    }
  }
  return [...list, ...dose];
}

/** Every length of a plan made for `made` minutes. That one stays as it is; longer ones build on each other. */
export function fitAll(blocks: RoutineBlock[], made: number, input: DailyInput, opts: DailyOptions): Fits {
  const out: Fits = { [made]: blocks };
  const dose = blocks.filter((b) => b.rehabDose);
  let longest = blocks.filter((b) => !b.rehabDose);
  for (const minutes of [...TIME_CHOICES].sort((a, b) => a - b)) {
    if (minutes < made) out[minutes] = trim(blocks, minutes, input);
    if (minutes <= made) continue;
    if (dayMinutes([...longest, ...dose], input) <= minutes - ROOM)
      longest = buildDaily(input, { ...opts, minutes }, longest).routine.blocks.filter((b) => !b.rehabDose);
    out[minutes] = [...longest, ...dose];
  }
  return out;
}

/**
 * Supersets whose kit can't be used together (dumbbells with a cable, say) or that he takes apart are split, and what's
 * left over is paired again where it does go together. Returns the blocks and a line when something changed.
 */
export function fixSupersets(
  blocks: RoutineBlock[],
  minutes: number,
  learned: Learned,
  input: DailyInput,
): { blocks: RoutineBlock[]; changed: string[] } {
  const { lookup, history } = input;
  const ex = (id: string) => lookup(id);
  const changed: string[] = [];
  const out: RoutineBlock[] = [];
  const loose: { block: RoutineBlock; e: Exercise }[] = [];
  for (const b of blocks) {
    if (!b.superset || b.rehabDose || b.items.length < 2) {
      out.push(b);
      continue;
    }
    // exercises that go together stay together
    const groups: RoutineBlock['items'][] = [];
    for (const i of b.items) {
      const e = ex(i.exerciseId);
      const g = groups.find((x) => x.every((j) => e && ex(j.exerciseId) && canPair(e, ex(j.exerciseId)!, learned, history)));
      if (g) g.push(i);
      else groups.push([i]);
    }
    if (groups.length === 1) {
      out.push(b);
      continue;
    }
    const names = b.items.map((i) => ex(i.exerciseId)?.name ?? i.exerciseId);
    changed.push(`${names.join(' + ')} not supersetted: the kit doesn't go together`);
    for (const g of groups) {
      const block: RoutineBlock = g.length > 1 ? { superset: true, items: g } : { items: g };
      out.push(block);
      const e = ex(g[0].exerciseId);
      if (g.length === 1 && e) loose.push({ block, e });
    }
  }
  if (loose.length < 2) return { blocks: out, changed };
  const item = (id: string) => loose.find((l) => l.e.id === id)!;
  for (const pair of layoutBlocks(
    loose.map((l) => l.e),
    minutes,
    learned,
    history,
  ).filter((b) => b.superset)) {
    const [a, b] = pair.items.map((i) => item(i.exerciseId).block);
    out[out.indexOf(a)] = { superset: true, items: [...a.items, ...b.items] };
    out.splice(out.indexOf(b), 1);
  }
  return { blocks: out, changed };
}

// ---- Swaps ----

/** Adds a swap. Swapping what came in again keeps the first exercise as the one swapped out; swapping back removes it. */
export function addSwap(swaps: PlanSwap[], from: string, to: string, why?: SwapReason): PlanSwap[] {
  const origin = swaps.find((s) => s.to === from);
  const rest = swaps.filter((s) => s !== origin);
  if (origin) return origin.from === to ? rest : [...rest, { from: origin.from, to, why: origin.why }];
  return [...rest, { from, to, ...(why ? { why } : {}) }];
}

/** The plan with his swaps in place: the same spot and sets; supersets and order are checked again. */
export function applySwaps(
  blocks: RoutineBlock[],
  swaps: PlanSwap[],
  minutes: number,
  learned: Learned,
  input: DailyInput,
): RoutineBlock[] {
  if (!swaps.length) return blocks;
  const to = new Map(swaps.map((s) => [s.from, s.to]));
  const there = new Set(blocks.flatMap((b) => b.items.map((i) => i.exerciseId)));
  if (![...to.keys()].some((id) => there.has(id))) return blocks;
  const used = new Set<string>();
  const out: RoutineBlock[] = [];
  for (const b of blocks) {
    if (b.rehabDose) {
      out.push(b);
      continue;
    }
    const items = b.items.flatMap((i) => {
      const id = to.get(i.exerciseId) ?? i.exerciseId;
      if (used.has(id)) return []; // a longer plan already had what he swapped in
      used.add(id);
      return id === i.exerciseId ? [i] : [{ exerciseId: id, sets: i.sets }];
    });
    if (items.length) out.push(items.length > 1 ? { ...b, items } : { items });
  }
  return orderBlocks(fixSupersets(out, minutes, learned, input).blocks, input.lookup).blocks;
}

/**
 * Exercises to put in an exercise's place: the same main muscles, his regulars first. `inPlan` is left out, and so is
 * what he never wants. Other kit scores a
 * little more, since a taken station is the usual reason.
 */
export function alternatives(from: Exercise, inPlan: string[], input: DailyInput, opts: DailyOptions, count = 3): Exercise[] {
  const { history, routines, exercises, lookup, rehab, planPrefs, now } = input;
  const learned = learn(history, routines, planPrefs, now);
  const times = timesDone(history);
  const dose = new Set(doseFor(input).filled?.items.map((i) => i.exerciseId));
  const taken = new Set(inPlan);
  return exercises
    .filter(
      (e) =>
        e.id !== from.id &&
        !taken.has(e.id) &&
        !isNever(learned, e.id) &&
        allowed(e, { ...opts, focus: undefined }, rehab, dose) &&
        e.primary.some((m) => from.primary.includes(m)) &&
        lookup(e.id),
    )
    .map((e) => ({
      e,
      s:
        similarity(from, e) +
        liking(learned, e.id) +
        (times.has(e.id) ? 0.35 : 0) +
        (e.equipment !== from.equipment ? 0.1 : 0) -
        (/cable/i.test(e.equipment) ? 0.1 : 0) -
        (e.equipment === 'Machine' && !times.has(e.id) ? 0.2 : 0),
    }))
    .sort((a, b) => b.s - a.s || a.e.name.localeCompare(b.e.name))
    .slice(0, count)
    .map(({ e }) => e);
}

/** What goes with the workout when it starts, so the app can learn from what he changes. `blocks` is the plan before swaps. */
export function plannedFrom(by: PlannedWorkout['by'], blocks: RoutineBlock[], swaps: PlanSwap[]): PlannedWorkout {
  const out: PlannedWorkout = {
    by,
    blocks: blocks.filter((b) => !b.rehabDose).map((b) => b.items.map((i) => i.exerciseId)),
  };
  if (swaps.length) out.swaps = swaps;
  return out;
}

/** Exercises in the blocks he hasn't logged before. */
export function newIn(blocks: RoutineBlock[], history: Workout[]): string[] {
  const times = timesDone(history);
  return blocks.filter((b) => !b.rehabDose).flatMap((b) => b.items.flatMap((i) => (times.has(i.exerciseId) ? [] : [i.exerciseId])));
}
