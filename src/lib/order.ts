/**
 * Exercise order inside a workout: bigger lifts before the smaller ones that would tire them. Triceps work goes after
 * bench and presses, curls after rows and pulldowns, flyes after the press, lateral raises after overhead pressing.
 * Used on the app's own plan and on any plan Claude makes.
 */

import type { MuscleId } from '../data/muscles';
import type { Exercise, Lookup, RoutineBlock } from '../types';

/** Grip and neck get worked by nearly everything: they don't decide the order. */
const MINOR: MuscleId[] = ['forearms', 'neck'];

/** How big a lift is: muscles it works (secondary counts half), more for heavy barbell lifts. */
function size(e: Exercise): number {
  const n = (ms: MuscleId[]) => ms.filter((m) => !MINOR.includes(m)).length;
  return n(e.primary) + 0.5 * n(e.secondary) + (e.warmup ? 2 : 0);
}

/**
 * True when doing `a` first would tire a muscle `b` needs: `a` is the smaller exercise and every main muscle it
 * works is one `b` also uses (as a main or a helper muscle).
 */
export function tires(a: Exercise, b: Exercise): boolean {
  if (a.id === b.id) return false;
  const main = a.primary.filter((m) => !MINOR.includes(m));
  if (!main.length || size(a) >= size(b)) return false;
  const uses = new Set([...b.primary, ...b.secondary]);
  return main.every((m) => uses.has(m));
}

const exercises = (b: RoutineBlock, lookup: Lookup) => b.items.map((i) => lookup(i.exerciseId)).filter((e): e is Exercise => !!e);

/** Block `a` should come after block `b`: something in `a` would tire something in `b`. */
const after = (a: RoutineBlock, b: RoutineBlock, lookup: Lookup) =>
  exercises(a, lookup).some((x) => exercises(b, lookup).some((y) => tires(x, y)));

/**
 * The blocks in a sound order, changing as little as possible:
 * - a superset whose two exercises tire each other is split, the bigger one first;
 * - a block moves up in front of any earlier block that would tire it;
 * - the rehab dose stays last.
 * Returns the blocks and a line for each change.
 */
export function orderBlocks(blocks: RoutineBlock[], lookup: Lookup): { blocks: RoutineBlock[]; moved: string[] } {
  const moved: string[] = [];
  const name = (id: string) => lookup(id)?.name ?? id;
  const split: RoutineBlock[] = [];
  for (const b of blocks) {
    const [x, y] = b.items.map((i) => lookup(i.exerciseId));
    if (b.superset && !b.rehabDose && b.items.length === 2 && x && y && (tires(x, y) || tires(y, x))) {
      const [first, second] = tires(x, y) ? [b.items[1], b.items[0]] : [b.items[0], b.items[1]];
      split.push({ items: [first] }, { items: [second] });
      moved.push(`${name(second.exerciseId)} after ${name(first.exerciseId)}, not supersetted`);
    } else split.push(b);
  }
  const dose = split.filter((b) => b.rehabDose);
  const list = split.filter((b) => !b.rehabDose);
  // move each block up past any earlier block that would tire it; sizes only go up, so this ends
  for (let guard = 0; guard < list.length * list.length; guard++) {
    let changed = false;
    for (let j = 1; j < list.length && !changed; j++) {
      const i = list.findIndex((b, k) => k < j && after(b, list[j], lookup));
      if (i < 0) continue;
      const [b] = list.splice(j, 1);
      list.splice(i, 0, b);
      moved.push(
        `${b.items.map((x) => name(x.exerciseId)).join(' + ')} moved before ${list[i + 1].items.map((x) => name(x.exerciseId)).join(' + ')}`,
      );
      changed = true;
    }
    if (!changed) break;
  }
  return { blocks: [...list, ...dose], moved };
}
