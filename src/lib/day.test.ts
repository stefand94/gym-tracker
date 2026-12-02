import { describe, expect, it } from 'vitest';
import { EXERCISES, getExercise, ROUTINES } from '../data/library';
import type { Routine, RoutineBlock, Workout } from '../types';
import { buildDaily, TIME_CHOICES, type DailyInput } from './daily';
import { addSwap, alternatives, applySwaps, fitAll, plannedFrom } from './day';
import { kitFits, learn } from './learn';
import { rehabState } from './rehab';
import { dropsTomorrow, muscleWeek, suggestedPicks } from './week';
import { toggleSet, workoutFromRoutine } from './workout';

const now = new Date(Date.UTC(2026, 10, 25, 17));
const one = (id: string, sets = 3) => ({ items: [{ exerciseId: id, sets }] });
const pair = (a: string, b: string) => ({ superset: true, items: [{ exerciseId: a }, { exerciseId: b }] });

function did(blocks: Routine['blocks'], d: number): Workout {
  const at = new Date(now.getTime() - d * 86400000);
  let w = workoutFromRoutine({ id: 'x', name: 'Workout', blocks }, [], getExercise, at);
  for (const b of w.blocks) for (const i of b.items) i.sets.forEach((_, k) => (w = toggleSet(w, i.id, k)));
  return { ...w, routineId: undefined, finishedAt: new Date(at.getTime() + 3600_000).toISOString() };
}

const history = [
  did([one('barbell-bench-press', 4), pair('hammer-curl', 'dumbbell-fly'), pair('triceps-rope-pushdown', 'face-pull'), one('plank')], 9),
  did([one('lat-pulldown'), pair('lateral-raise', 'rear-delt-fly'), one('dumbbell-shoulder-press'), one('plank')], 6),
];
const input: DailyInput = {
  history,
  routines: ROUTINES,
  exercises: EXERCISES,
  lookup: getExercise,
  rehab: rehabState(history, ROUTINES),
  now,
};
const ids = (blocks: RoutineBlock[]) => blocks.filter((b) => !b.rehabDose).flatMap((b) => b.items.map((i) => i.exerciseId));
const learned = learn(history, ROUTINES, {}, now);

describe('one plan per day', () => {
  for (const made of TIME_CHOICES)
    it(`only adds or trims when the length changes (made for ${made} min)`, () => {
      const opts = { minutes: made };
      const blocks = buildDaily(input, opts).routine.blocks;
      const fits = fitAll(blocks, made, input, opts);
      expect(fits[made]).toEqual(blocks);
      for (let n = 1; n < TIME_CHOICES.length; n++) {
        const longer = ids(fits[TIME_CHOICES[n]]);
        for (const id of ids(fits[TIME_CHOICES[n - 1]])) expect(longer).toContain(id);
      }
      for (const m of TIME_CHOICES) expect(fits[m].at(-1)?.rehabDose).toBe('hamstring');
    });

  it('keeps swaps at every length', () => {
    const opts = { minutes: 45 };
    const fits = fitAll(buildDaily(input, opts).routine.blocks, 45, input, opts);
    const from = ids(fits[30])[0];
    const to = alternatives(getExercise(from)!, ids(fits[75]), input, opts)[0].id;
    for (const m of TIME_CHOICES) {
      const got = ids(applySwaps(fits[m], addSwap([], from, to), m, learned, input));
      expect(got).toContain(to);
      expect(got).not.toContain(from);
      expect(new Set(got).size).toBe(got.length);
    }
  });
});

describe('swaps before starting', () => {
  it('keeps the first exercise as the one swapped out, and swapping back undoes it', () => {
    const a = addSwap([], 'barbell-bench-press', 'dumbbell-bench-press', 'taken');
    const b = addSwap(a, 'dumbbell-bench-press', 'dip');
    expect(b).toEqual([{ from: 'barbell-bench-press', to: 'dip', why: 'taken' }]);
    expect(addSwap(b, 'dip', 'barbell-bench-press')).toEqual([]);
  });

  it('offers three for the same muscle, none of them in the plan or ruled out', () => {
    const at = now.toISOString();
    const bench = getExercise('barbell-bench-press')!;
    const list = alternatives(bench, ['dumbbell-fly'], { ...input, planPrefs: { dip: { plan: 'never', updatedAt: at } } }, { minutes: 45 });
    expect(list).toHaveLength(3);
    for (const e of list) {
      expect(e.primary).toContain('chest');
      expect(['barbell-bench-press', 'dumbbell-fly', 'dip']).not.toContain(e.id);
    }
  });

  it('splits a superset when what came in needs other kit', () => {
    const blocks = [pair('hammer-curl', 'dumbbell-fly')];
    const out = applySwaps(blocks, addSwap([], 'hammer-curl', 'cable-curl'), 45, learned, input);
    for (const b of out.filter((x) => x.superset)) {
      const [x, y] = b.items.map((i) => getExercise(i.exerciseId)!);
      expect(kitFits(x, y)).toBe(true);
    }
    expect(ids(out).sort()).toEqual(['cable-curl', 'dumbbell-fly']);
  });

  it('keeps the plan and the swaps with the workout, without the rehab dose', () => {
    const blocks = [pair('hammer-curl', 'dumbbell-fly'), { rehabDose: 'hamstring' as const, items: [{ exerciseId: 'glute-bridge' }] }];
    expect(plannedFrom('app', blocks, [])).toEqual({ by: 'app', blocks: [['hammer-curl', 'dumbbell-fly']] });
  });
});

describe('the week per muscle', () => {
  it('puts the muscles furthest behind first and picks the rested ones', () => {
    const arms = did([one('hammer-curl', 4), one('barbell-curl', 4)], 1);
    const week = muscleWeek({ ...input, history: [...history, arms] });
    expect(week.map((m) => m.ratio)).toEqual([...week.map((m) => m.ratio)].sort((a, b) => a - b));
    const biceps = week.find((m) => m.id === 'biceps')!;
    expect(biceps.tired).toBe(true);
    expect(biceps.status).toBe('behind');
    const picks = suggestedPicks(week);
    expect(picks).not.toContain('biceps');
    expect(picks.length).toBeLessThanOrEqual(4);
    expect(picks.filter((m) => m === 'abs' || m === 'obliques').length).toBeLessThanOrEqual(1);
    expect(week.map((m) => m.id)).not.toContain('forearms');
    // legs wait for the rehab
    expect(week.map((m) => m.id)).not.toContain('quads');
    expect(muscleWeek({ ...input, rehab: null }).map((m) => m.id)).toContain('quads');
  });

  it('says what drops out of the 7 days by tomorrow', () => {
    const week = muscleWeek({ ...input, history: [did([one('barbell-curl', 8)], 6.5)] });
    const [first] = dropsTomorrow(week);
    expect(first.id).toBe('biceps');
    expect([first.sets, first.tomorrow]).toEqual([8, 0]);
  });
});
