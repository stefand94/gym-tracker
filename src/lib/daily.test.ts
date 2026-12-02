import { describe, expect, it } from 'vitest';
import { EXERCISES, ROUTINES, getExercise } from '../data/library';
import type { Routine, Workout } from '../types';
import { LEFT_OUT } from './aiContext';
import {
  allowed,
  blockMinutes,
  buildDaily,
  defaultMinutes,
  isMainLift,
  layoutBlocks,
  learnPace,
  maxCore,
  planMinutes,
  timesDone,
  type DailyOptions,
} from './daily';
import { exerciseGroup } from './groups';
import { kitFits, learn } from './learn';
import { tires } from './order';
import { rehabState } from './rehab';
import { toggleSet, workoutFromRoutine } from './workout';

const now = new Date(Date.UTC(2026, 10, 25, 17)); // a Wednesday
const daysAgo = (d: number) => new Date(now.getTime() - d * 86400000);

/** A finished workout of these blocks with every set ticked. */
function did(blocks: Routine['blocks'], d: number, name = 'Workout'): Workout {
  let w = workoutFromRoutine({ id: 'x', name, blocks }, [], getExercise, daysAgo(d));
  for (const b of w.blocks) for (const i of b.items) i.sets.forEach((_, k) => (w = toggleSet(w, i.id, k)));
  return { ...w, routineId: undefined, finishedAt: new Date(daysAgo(d).getTime() + 3600_000).toISOString() };
}

const one = (id: string, sets = 3) => ({ items: [{ exerciseId: id, sets }] });
const pair = (a: string, b: string) => ({ superset: true, items: [{ exerciseId: a }, { exerciseId: b }] });

/** A couple of weeks of the kind of thing he does: bench, curls, cables, shoulders. */
const habit: Workout[] = [
  did([one('barbell-bench-press', 4), pair('hammer-curl', 'dumbbell-fly'), pair('triceps-rope-pushdown', 'face-pull'), one('plank')], 14),
  did([one('lat-pulldown'), pair('lateral-raise', 'rear-delt-fly'), one('dumbbell-shoulder-press'), one('plank')], 12),
  did([one('barbell-bench-press', 4), pair('hammer-curl', 'dumbbell-fly'), one('seated-cable-row'), one('barbell-curl')], 10),
];

const run = (history: Workout[], opts: Partial<DailyOptions> = {}, routines: Routine[] = ROUTINES) =>
  buildDaily(
    { history, routines, exercises: EXERCISES, lookup: getExercise, rehab: rehabState(history, routines), now },
    { minutes: 45, ...opts },
  );

const ids = (r: Routine) => r.blocks.filter((b) => !b.rehabDose).flatMap((b) => b.items.map((i) => i.exerciseId));

describe('daily workout', () => {
  it('defaults to 45 minutes on weekdays and 60 at weekends', () => {
    expect(defaultMinutes(now)).toBe(45);
    expect(defaultMinutes(new Date(Date.UTC(2026, 10, 28, 12)))).toBe(60);
  });

  it('is built from what he does, with at most one new exercise', () => {
    const p = run(habit);
    const done = new Set(habit.flatMap((w) => w.blocks.flatMap((b) => b.items.map((i) => i.exerciseId))));
    const fresh = ids(p.routine).filter((id) => !done.has(id));
    expect(fresh.length).toBeLessThanOrEqual(1);
    expect([...p.newIds].sort()).toEqual([...fresh].sort());
    expect(run(habit, { minutes: 30 }).newIds).toEqual([]);
    expect(ids(p.routine).length).toBeGreaterThanOrEqual(4);
  });

  it('holds leg work back during the rehab and ends with the rehab dose', () => {
    const p = run(habit);
    for (const id of ids(p.routine)) expect(exerciseGroup(getExercise(id)!)).not.toBe('legs');
    expect(p.routine.blocks.at(-1)?.rehabDose).toBe('hamstring');
    // with no rehab going on there's no dose
    const free = run(
      habit,
      {},
      ROUTINES.filter((r) => !r.rehab),
    );
    expect(free.routine.blocks.some((b) => b.rehabDose)).toBe(false);
  });

  it('keeps the rehab dose when every routine with one is archived', () => {
    const archived = ROUTINES.map((r) => (r.rehab ? r : { ...r, archived: true }));
    const p = run(habit, {}, archived);
    expect(p.routine.blocks.at(-1)?.rehabDose).toBe('hamstring');
  });

  it('leaves out functional kit, intervals and grip-only work', () => {
    const p = run(habit, { minutes: 75 });
    for (const id of ids(p.routine)) {
      const ex = getExercise(id)!;
      expect(ex.equipment).not.toMatch(/kettlebell|sled|box|medicine ball|treadmill/i);
      expect(ex.intervals).toBeFalsy();
      expect(ex.primary).not.toEqual(['forearms']);
    }
  });

  it('fits the time it is given', () => {
    for (const minutes of [30, 45, 60, 75]) {
      const p = run(habit, { minutes });
      expect(p.minutes).toBeLessThanOrEqual(minutes + 4);
      expect(p.minutes).toBeGreaterThanOrEqual(minutes - 12);
      expect(Math.round(planMinutes(p.routine.blocks, getExercise))).toBe(p.minutes);
    }
    expect(ids(run(habit, { minutes: 75 }).routine).length).toBeGreaterThan(ids(run(habit, { minutes: 30 }).routine).length);
  });

  it('reuses the supersets he does', () => {
    const h = learn(habit, [], {}, now);
    const list = ['hammer-curl', 'dumbbell-shoulder-press', 'dumbbell-fly', 'plank', 'side-plank'].map((id) => getExercise(id)!);
    const blocks = layoutBlocks(list, 45, h, habit).map((b) => b.items.map((i) => i.exerciseId).join('+'));
    // hammer curl goes with the fly he always pairs it with, not the press next to it; core pairs with core
    expect(blocks).toEqual(['hammer-curl+dumbbell-fly', 'dumbbell-shoulder-press', 'plank+side-plank']);
    // with an hour, only pairs he already does
    expect(layoutBlocks(list, 60, h, habit).map((b) => b.items.length)).toEqual([2, 1, 1, 1]);
  });

  it('never supersets two exercises for the same main muscle, nor a heavy barbell lift (unless time is short)', () => {
    const p = run(habit, { minutes: 45 });
    for (const b of p.routine.blocks.filter((x) => x.superset && !x.rehabDose)) {
      const [a, c] = b.items.map((i) => getExercise(i.exerciseId)!);
      expect(a.primary.some((m) => c.primary.includes(m))).toBe(false);
      expect(a.warmup || c.warmup).toBeFalsy();
    }
  });

  it('starts with a main lift he does and supersets only kit that goes together', () => {
    for (const minutes of [30, 45, 60, 75]) {
      const blocks = run(habit, { minutes }).routine.blocks.filter((b) => !b.rehabDose);
      expect(isMainLift(getExercise(blocks[0].items[0].exerciseId)!)).toBe(true);
      for (const b of blocks.filter((x) => x.superset)) {
        const [a, c] = b.items.map((i) => getExercise(i.exerciseId)!);
        const his = ['triceps-rope-pushdown+face-pull', 'hammer-curl+dumbbell-fly', 'lateral-raise+rear-delt-fly'];
        expect(kitFits(a, c) || his.includes(`${a.id}+${c.id}`), `${a.id} + ${c.id}`).toBe(true);
      }
    }
  });

  it('trains the picked muscles, with more sets or more exercises', () => {
    const p = run(habit, { targets: ['biceps', 'triceps'], volume: 'exercises' });
    const hits = ids(p.routine).filter((id) => getExercise(id)!.primary.some((m) => m === 'biceps' || m === 'triceps'));
    expect(hits.length).toBeGreaterThanOrEqual(Math.floor((ids(p.routine).length * 2) / 3));
    // each picked muscle gets one before another gets a second
    const five = ids(run(habit, { targets: ['obliques', 'lats', 'traps', 'sideDelts', 'chest'], minutes: 75 }).routine);
    for (const m of ['obliques', 'lats', 'traps', 'sideDelts', 'chest'] as const)
      expect(five.some((id) => getExercise(id)!.primary.includes(m))).toBe(true);
    const sets = run(habit, { targets: ['biceps', 'triceps'], volume: 'sets' });
    expect(ids(sets.routine).length).toBeLessThan(ids(p.routine).length);
  });

  it('never plans what he ruled out', () => {
    const planPrefs = { 'barbell-bench-press': { plan: 'never' as const, updatedAt: now.toISOString() } };
    const input = { history: habit, routines: ROUTINES, exercises: EXERCISES, lookup: getExercise, rehab: null, planPrefs, now };
    expect(ids(buildDaily(input, { minutes: 75 }).routine)).not.toContain('barbell-bench-press');
  });

  it('follows a focus and an avoid', () => {
    const shoulders = run(habit, { focus: 'shoulders' });
    const delts = ids(shoulders.routine).filter((id) =>
      getExercise(id)!.primary.some((m) => m === 'frontDelts' || m === 'sideDelts' || m === 'rearDelts'),
    );
    expect(delts.length).toBeGreaterThanOrEqual(2);
    expect(shoulders.reason).toMatch(/^Shoulders focus/);

    const noBar = run(habit, { avoid: ['barbell', 'chest'] });
    for (const id of ids(noBar.routine)) {
      const ex = getExercise(id)!;
      expect(ex.equipment).not.toMatch(/barbell|ez bar/i);
      expect(ex.primary).not.toContain('chest');
    }
  });

  it('leans away from a push-heavy last session', () => {
    const pushDay = did(
      [one('barbell-bench-press', 4), one('incline-dumbbell-press'), one('dumbbell-shoulder-press'), one('triceps-rope-pushdown')],
      1,
      'Push day',
    );
    const p = run([...habit, pushDay]);
    expect(p.reason).toMatch(/leaning pull after Push day/);
    const groups = ids(p.routine).map((id) => exerciseGroup(getExercise(id)!));
    expect(groups.filter((g) => g === 'pull').length).toBeGreaterThan(groups.filter((g) => g === 'push').length);
  });

  it('still fills the time when every muscle has had its sets this week', () => {
    const lots = [0.5, 1.5, 2.5, 3.5].flatMap((d) => [
      did(
        [
          one('barbell-bench-press', 4),
          one('lat-pulldown', 4),
          one('overhead-press', 4),
          one('seated-cable-row', 4),
          one('lateral-raise', 4),
          one('rear-delt-fly', 4),
          one('hammer-curl', 4),
          one('triceps-rope-pushdown', 4),
          one('plank', 4),
          one('side-plank', 4),
        ],
        d,
      ),
    ]);
    const p = run(lots);
    expect(ids(p.routine).length).toBeGreaterThanOrEqual(3);
    expect(p.reason).toMatch(/most rested/);
  });

  it('rests a muscle worked hard in the last 48 h, however far behind its week', () => {
    const arms = did([one('hammer-curl', 4), one('barbell-curl', 4), one('triceps-rope-pushdown', 3)], 1, 'Arms');
    const p = run([...habit, arms]);
    for (const id of ids(p.routine)) expect(getExercise(id)!.primary).not.toContain('biceps');
  });

  it('rotates away from what he did last session', () => {
    const last = did([one('lat-pulldown', 4), pair('lateral-raise', 'rear-delt-fly'), one('plank')], 2, 'Back');
    const p = run([...habit, last], { minutes: 60 });
    const plan = ids(p.routine);
    // where he has another exercise for the muscle, it takes the turn (lateral raises are his only side-delt isolation)
    for (const id of ['lat-pulldown', 'rear-delt-fly']) expect(plan).not.toContain(id);
    expect(plan.indexOf('lateral-raise')).not.toBe(0);
  });

  it('keeps core to one exercise (two with an hour) unless it is the focus', () => {
    const core = (p: ReturnType<typeof run>) => ids(p.routine).filter((id) => exerciseGroup(getExercise(id)!) === 'core').length;
    // everything but core is tired, so core scores best
    const upper = did([one('barbell-bench-press', 6), one('barbell-row', 6), one('overhead-press', 6), one('hammer-curl', 6)], 1);
    for (const minutes of [30, 45, 60, 75]) expect(core(run([upper], { minutes }))).toBeLessThanOrEqual(maxCore(minutes));
    expect(core(run([upper], { minutes: 45, focus: 'core' }))).toBeGreaterThan(1);
  });

  it('steps away from an exercise done very often in the last two weeks', () => {
    const base = [did([one('hammer-curl'), one('barbell-curl'), one('ez-bar-curl'), one('triceps-pushdown'), one('dip')], 20)];
    const often = [3, 4, 6, 8, 10, 12].map((d) => did([one('hammer-curl', 1)], d));
    const plan = ids(run([...base, ...often], { focus: 'arms', minutes: 30 }).routine);
    expect(plan).not.toContain('hammer-curl');
    // in two blocks of one workout it's still one session
    expect(timesDone([did([one('face-pull'), one('face-pull')], 2)]).get('face-pull')).toBe(1);
  });

  it('leaves out what he dislikes or has no kit for, and prefers free weights to cables', () => {
    const opts = { minutes: 45 } as const;
    for (const id of LEFT_OUT) {
      expect(getExercise(id)).toBeDefined();
      expect(allowed(getExercise(id)!, opts, null, new Set())).toBe(false);
    }
    const cables = ids(run([], { minutes: 60 }).routine).filter((id) => /cable/i.test(getExercise(id)!.equipment));
    expect(cables.length).toBeLessThanOrEqual(1);
  });

  it('learns his pace from tick times', () => {
    /** Ticks spread evenly so the session takes `factor` times the estimate. */
    const timed = (d: number, factor: number): Workout => {
      const blocks = [one('barbell-bench-press', 4), one('lat-pulldown', 4), one('face-pull', 4)];
      const w = did(blocks, d);
      const sets = w.blocks.flatMap((b) => b.items.flatMap((i) => i.sets));
      const step = (planMinutes(blocks, getExercise) * factor * 60_000) / sets.length;
      sets.forEach((s, n) => (s.at = new Date(daysAgo(d).getTime() + step * (n + 1)).toISOString()));
      return { ...w, finishedAt: new Date(daysAgo(d).getTime() + 3 * 3600_000).toISOString() };
    };
    expect(learnPace([], getExercise)).toBe(1);
    expect(learnPace(habit, getExercise)).toBe(1); // ticked at other times than the session
    const few = learnPace([timed(2, 1.4)], getExercise);
    const many = learnPace(
      [1, 2, 3, 4, 5, 6, 7, 8].map((d) => timed(d, 1.4)),
      getExercise,
    );
    expect(few).toBeGreaterThan(1);
    expect(many).toBeGreaterThan(few);
    expect(many).toBeLessThan(1.4);
    expect(learnPace([timed(1, 5)], getExercise)).toBe(1); // a forgotten tick
    // slower means fewer exercises for the same time
    const slow = [1, 2, 3, 4, 5, 6, 7, 8].map((d) => timed(d + 14, 1.8));
    expect(run(slow, { minutes: 60 }).minutes).toBeLessThanOrEqual(64);
  });

  it('puts the compound before the isolation work for the same muscles', () => {
    for (const minutes of [30, 45, 60, 75]) {
      const blocks = run(habit, { minutes }).routine.blocks.filter((b) => !b.rehabDose);
      const order = blocks.flatMap((b) => b.items.map((i) => getExercise(i.exerciseId)!));
      order.forEach((a, i) => order.slice(i + 1).forEach((b) => expect(tires(a, b), `${a.id} before ${b.id}`).toBe(false)));
    }
  });

  it('works out a block’s minutes: supersets save time', () => {
    const apart = blockMinutes(one('lateral-raise'), getExercise) + blockMinutes(one('face-pull'), getExercise);
    const together = blockMinutes(pair('lateral-raise', 'face-pull'), getExercise);
    expect(together).toBeLessThan(apart);
    // a heavy barbell lift takes longer (warm-ups, longer rest)
    expect(blockMinutes(one('barbell-bench-press'), getExercise)).toBeGreaterThan(blockMinutes(one('dumbbell-bench-press'), getExercise));
  });
});
