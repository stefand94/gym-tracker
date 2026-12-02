import { describe, expect, it } from 'vitest';
import { getExercise } from '../data/library';
import type { PlannedWorkout, Routine, Workout } from '../types';
import { isNever, isRegular, kitFits, learn, learnedList, learnedText, liking, pairKey, pairLiking } from './learn';
import { toggleSet, workoutFromRoutine } from './workout';

const now = new Date(Date.UTC(2026, 10, 25, 17));
const one = (id: string) => ({ items: [{ exerciseId: id }] });
const pair = (a: string, b: string) => ({ superset: true, items: [{ exerciseId: a }, { exerciseId: b }] });

function did(blocks: Routine['blocks'], d: number, planned?: PlannedWorkout): Workout {
  const at = new Date(now.getTime() - d * 86400000);
  let w = workoutFromRoutine({ id: 'x', name: 'Workout', blocks }, [], getExercise, at);
  for (const b of w.blocks) for (const i of b.items) i.sets.forEach((_, k) => (w = toggleSet(w, i.id, k)));
  return { ...w, routineId: undefined, finishedAt: new Date(at.getTime() + 3600_000).toISOString(), planned };
}
const from = (h: Workout[], prefs = {}) => learn(h, [], prefs, now);
const ex = (id: string) => getExercise(id)!;

describe('what the app learns', () => {
  it('knows his regulars and his supersets from what he does', () => {
    const l = from([1, 4, 7].map((d) => did([one('barbell-bench-press'), pair('hammer-curl', 'dumbbell-fly')], d)));
    expect(isRegular(l, 'barbell-bench-press')).toBe(true);
    expect(isRegular(l, 'lat-pulldown')).toBe(false);
    expect(pairLiking(l, 'dumbbell-fly', 'hammer-curl')).toBeGreaterThan(2);
    expect(learnedText(l, getExercise)).toMatch(/Supersets he does: dumbbell-fly \+ hammer-curl/);
  });

  it('plans an exercise less after three swaps, not one, and not at all for a taken station', () => {
    const swapped = (d: number, why?: 'taken' | 'today') =>
      did([one('lat-pulldown')], d, { by: 'app', blocks: [['face-pull']], swaps: [{ from: 'face-pull', to: 'lat-pulldown', why }] });
    expect(liking(from([swapped(1)]), 'face-pull')).toBe(0);
    expect(liking(from([1, 2, 3].map((d) => swapped(d))), 'face-pull')).toBeLessThan(-0.3);
    expect(liking(from([1, 2, 3, 4].map((d) => swapped(d, 'taken'))), 'face-pull')).toBe(0);
    const today = liking(from([1, 2, 3].map((d) => swapped(d, 'today'))), 'face-pull');
    expect(today).toBeLessThan(0);
    expect(today).toBeGreaterThan(liking(from([1, 2, 3].map((d) => swapped(d))), 'face-pull'));
  });

  it('reads nothing into sets he ran out of time for', () => {
    const w = did([one('barbell-bench-press'), one('plank')], 1, { by: 'app', blocks: [['barbell-bench-press'], ['plank']] });
    for (const i of w.blocks[1].items) i.sets.forEach((s) => (s.done = false));
    expect(from([w, w, w]).exercises.get('plank')).toBeUndefined();
  });

  it('stops a superset he takes apart twice', () => {
    const apart = (d: number) =>
      did([one('hammer-curl'), one('dumbbell-fly')], d, { by: 'app', blocks: [['hammer-curl', 'dumbbell-fly']] });
    expect(pairLiking(from([apart(1)]), 'hammer-curl', 'dumbbell-fly')).toBe(0);
    expect(pairLiking(from([apart(1), apart(3)]), 'hammer-curl', 'dumbbell-fly')).toBeNull();
  });

  it('lets his corrections win, and take them back', () => {
    const h = [1, 4, 7].map((d) => did([one('barbell-bench-press')], d));
    const at = now.toISOString();
    const never = from(h, { 'barbell-bench-press': { plan: 'never', updatedAt: at } });
    expect(isNever(never, 'barbell-bench-press')).toBe(true);
    expect(learnedList(never, getExercise).regulars).toEqual([]);
    expect(isRegular(from(h, { 'barbell-bench-press': { plan: 'auto', updatedAt: at } }), 'barbell-bench-press')).toBe(true);
    const key = pairKey('hammer-curl', 'dumbbell-fly');
    expect(pairLiking(from([], { [key]: { plan: 'never', updatedAt: at } }), 'dumbbell-fly', 'hammer-curl')).toBeNull();
  });

  it('knows which kit goes together', () => {
    expect(kitFits(ex('hammer-curl'), ex('triceps-rope-pushdown'))).toBe(false);
    expect(kitFits(ex('hammer-curl'), ex('dumbbell-fly'))).toBe(true);
    expect(kitFits(ex('triceps-rope-pushdown'), ex('plank'))).toBe(true);
    expect(kitFits(ex('triceps-rope-pushdown'), ex('face-pull'))).toBe(true);
    const apart = (id: string) => (id === 'face-pull' ? 'Upstairs 1' : 'Downstairs');
    expect(kitFits(ex('triceps-rope-pushdown'), ex('face-pull'), apart)).toBe(false);
  });
});
