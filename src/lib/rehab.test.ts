import { describe, expect, it } from 'vitest';
import { ROUTINES, getExercise } from '../data/library';
import type { Workout } from '../types';
import { doseItems, morningCheck, rehabDose, rehabState, verdict } from './rehab';
import { setPain, toggleSet, workoutFromRoutine } from './workout';

const routines = ROUTINES;
const phase = (n: number) => routines.find((r) => r.rehab?.phase === n)!;
const upper = routines.find((r) => r.blocks.some((b) => b.rehabDose))!;

let day = 1;
/** A finished session of rehab phase n with the given pain (and optional next-morning pain). */
function session(n: number, pain: number | undefined, next?: number): Workout {
  const start = new Date(Date.UTC(2026, 10, day++, 9));
  let w = workoutFromRoutine(phase(n), [], getExercise, start);
  if (pain !== undefined) w = setPain(w, w.blocks[0].items[0].id, pain);
  return { ...w, finishedAt: new Date(start.getTime() + 3600_000).toISOString(), nextDayPain: next };
}
const hist = (...ws: Workout[]) => [...ws].reverse(); // any order works; newest last here

describe('rehab', () => {
  it('starts on phase 1 with no history', () => {
    const s = rehabState([], routines)!;
    expect(s).toMatchObject({ phase: 1, streak: 0, ready: false, dropBack: false, done: false });
    expect(s.next?.id).toBe(phase(1).id);
  });

  it('verdicts follow the pain rules', () => {
    expect(verdict(session(1, 2), routines)).toBe('good');
    expect(verdict(session(1, 3), routines)).toBe('ok');
    expect(verdict(session(1, 4), routines)).toBe('bad');
    expect(verdict(session(1, 1, 4), routines)).toBe('bad'); // worse next morning
    expect(verdict(session(1, 3, 3), routines)).toBe('ok'); // same next morning
    expect(verdict(session(1, undefined), routines)).toBe('unknown');
  });

  it('is ready to move up after two good sessions in a row', () => {
    const one = rehabState(hist(session(1, 1)), routines)!;
    expect(one).toMatchObject({ streak: 1, ready: false });
    const two = rehabState(hist(session(1, 3), session(1, 1), session(1, 2, 1)), routines)!;
    expect(two).toMatchObject({ phase: 1, streak: 2, ready: true });
    expect(two.next?.id).toBe(phase(2).id);
  });

  it('a not-quite-good session resets the streak', () => {
    const s = rehabState(hist(session(1, 1), session(1, 3)), routines)!;
    expect(s).toMatchObject({ streak: 0, ready: false });
  });

  it('drops back a phase when the latest session went badly', () => {
    const s = rehabState(hist(session(1, 1), session(1, 1), session(2, 5)), routines)!;
    expect(s).toMatchObject({ phase: 2, dropBack: true, ready: false });
    expect(s.next?.id).toBe(phase(1).id);
    // never below phase 1
    expect(rehabState(hist(session(1, 6)), routines)!.dropBack).toBe(false);
  });

  it('is done after passing the last phase', () => {
    expect(rehabState(hist(session(3, 0), session(3, 1)), routines)!).toMatchObject({ ready: true, done: false, phase: 3 });
    const s = rehabState(hist(session(3, 0), session(3, 1), session(4, 1), session(4, 0)), routines)!;
    expect(s).toMatchObject({ done: true, phase: 5, maxPhase: 4 });
  });

  it('dose blocks follow the current phase', () => {
    const block = upper.blocks.find((b) => b.rehabDose)!;
    expect(doseItems(block, rehabState([], routines), routines)).toBe(block.items);
    const p2 = doseItems(block, rehabState(hist(session(2, 1)), routines), routines);
    expect(p2.every((i) => i.trackPain && (i.sets ?? 0) <= 2)).toBe(true);
    const done = doseItems(block, rehabState(hist(session(4, 0), session(4, 1)), routines), routines);
    expect(done.map((i) => i.exerciseId)).toEqual(['nordic-curl']);
  });

  it('expands the dose when a routine starts', () => {
    const state = rehabState(hist(session(2, 1)), routines);
    const items = doseItems(
      upper.blocks.find((b) => b.rehabDose)!,
      state,
      routines,
    );
    const w = workoutFromRoutine(upper, [], getExercise, new Date(), (b) => doseItems(b, state, routines));
    // the dose's two exercises come one after the other, each its own block
    const last = w.blocks.slice(-2);
    expect(last.map((b) => b.items.length)).toEqual([1, 1]);
    expect(last.map((b) => b.items[0].exerciseId)).toEqual(items.map((i) => i.exerciseId));
    expect(last.every((b) => b.items[0].trackPain)).toBe(true);
  });

  it('asks the next morning, once', () => {
    const w = session(1, 1);
    const sameDay = new Date(new Date(w.startedAt).getTime() + 5 * 3600_000);
    const nextDay = new Date(new Date(w.startedAt).getTime() + 24 * 3600_000);
    expect(morningCheck([w], routines, sameDay)).toBeUndefined();
    expect(morningCheck([w], routines, nextDay)?.id).toBe(w.id);
    expect(morningCheck([{ ...w, nextDayPain: null }], routines, nextDay)).toBeUndefined();
    expect(morningCheck([w], routines, new Date(new Date(w.startedAt).getTime() + 5 * 86400_000))).toBeUndefined();
  });
});

describe('pain that is not about the rehab', () => {
  /** A later workout with this one exercise, its pain scored. */
  const other = (exerciseId: string, pain: number): Workout => {
    const start = new Date(Date.UTC(2026, 10, day++, 9));
    let w = workoutFromRoutine({ id: 'x', name: 'X', blocks: [{ items: [{ exerciseId, trackPain: true }] }] }, [], getExercise, start);
    w = setPain(w, w.blocks[0].items[0].id, pain);
    return { ...w, finishedAt: start.toISOString() };
  };
  const nextDay = (w: Workout) => new Date(new Date(w.startedAt).getTime() + 24 * 3600_000);

  it('a sore shoulder on the bench does not set the hamstring back or ask about it next morning', () => {
    const good = [session(1, 1), session(1, 1), session(2, 1)];
    const bench = other('barbell-bench-press', 5);
    expect(verdict(bench, routines)).toBe('unknown');
    expect(rehabState([...good, bench], routines)).toEqual({ ...rehabState(good, routines)!, last: expect.anything() });
    expect(morningCheck([bench], routines, nextDay(bench))).toBeUndefined();
  });

  it('pain on anything else that works the hamstring still counts', () => {
    const good = [session(1, 1), session(1, 1), session(2, 1)];
    const rdl = other('romanian-deadlift', 5);
    expect(rehabState([...good, rdl], routines)).toMatchObject({ dropBack: true, pain: 'bad' });
    expect(morningCheck([rdl], routines, nextDay(rdl))?.id).toBe(rdl.id);
    // a bench session after it neither hides that nor takes its place
    const bench = other('barbell-bench-press', 1);
    expect(rehabState([...good, rdl, bench], routines)).toMatchObject({ dropBack: true, pain: 'bad' });
  });

  it('so does every exercise of a phase session, and of the dose', () => {
    const squat = other('goblet-squat', 5);
    expect(verdict(squat, routines)).toBe('unknown');
    expect(verdict({ ...squat, routineId: phase(4).id }, routines)).toBe('bad');
    expect(verdict({ ...squat, blocks: squat.blocks.map((b) => ({ ...b, rehabDose: 'hamstring' as const })) }, routines)).toBe('bad');
  });
});

describe('the dose on phases 2 and 3', () => {
  // he archived phase 1 to move on, so phase 2 is the first one left
  const live = routines.filter((r) => r.rehab?.phase !== 1);
  const block = upper.blocks.find((b) => b.rehabDose)!;
  const start = Date.UTC(2026, 11, 2, 17);
  const at = (d: number) => new Date(start + d * 86400_000);
  const phaseOf = (id: string) =>
    live.find((r) => r.rehab && r.rehab.phase < 4 && r.blocks.some((b) => b.items[0].exerciseId === id))?.rehab?.phase;
  const dose = (h: Workout[], d: number) => rehabDose(block, rehabState(h, live), live, getExercise, at(d));
  const ids = (h: Workout[], d: number) => dose(h, d).items.map((i) => i.exerciseId);
  /** A daily workout that was just its dose, with this pain score, done or skipped. */
  function daily(h: Workout[], d: number, pain?: number, skip = false): Workout {
    let w = workoutFromRoutine(
      { id: 'daily', name: 'Day', blocks: [block] },
      h,
      getExercise,
      at(d),
      (b) => rehabDose(b, rehabState(h, live), live, getExercise, at(d)).items,
    );
    for (const i of w.blocks.flatMap((b) => b.items)) if (!skip) i.sets.forEach((_, k) => (w = toggleSet(w, i.id, k)));
    if (pain !== undefined) w = setPain(w, w.blocks[0].items[0].id, pain);
    if (skip) w = { ...w, blocks: w.blocks.map((b) => ({ ...b, items: b.items.map((i) => ({ ...i, status: 'skipped' as const })) })) };
    return { ...w, routineId: undefined, finishedAt: at(d + 0.04).toISOString() };
  }

  it('pairs a phase 2 exercise with a phase 3 one, a hinge with a curl, and rotates through all of them', () => {
    const h: Workout[] = [];
    const all = new Set<string>();
    for (let n = 0; n < 8; n++) {
      const plan = ids(h, n * 2);
      expect(plan.map(phaseOf)).toEqual([2, 3]);
      const hips = plan.map((id) => getExercise(id)!.primary.includes('glutes'));
      expect(hips[0]).not.toBe(hips[1]);
      plan.forEach((id) => all.add(id));
      h.push(daily(h, n * 2, 0));
    }
    expect(all.size).toBe(7);
    expect(ids([], 0)).toEqual(['single-leg-glute-bridge', 'slider-hamstring-curl']);
  });

  it('leaves phase 3 work out the day after it was done', () => {
    const h = [daily([], 0, 0)];
    expect(ids(h, 1).map(phaseOf)).toEqual([2, 2]);
    expect(dose(h, 1).note).toMatch(/day off/);
    expect(ids(h, 2).map(phaseOf)).toEqual([2, 3]);
  });

  it('follows the pain: phase 2 only over 2/10, back to the holds over 3/10 until a session goes well', () => {
    expect(ids([daily([], 0, 3)], 3).map(phaseOf)).toEqual([2, 2]);
    const bad = [daily([], 0, 5)];
    expect(dose(bad, 3)).toMatchObject({ items: block.items, note: expect.stringMatching(/step back/) });
    // worse the next morning counts too
    expect(dose([{ ...daily([], 0, 1), nextDayPain: 4 }], 3).items).toBe(block.items);
    // a workout with no score doesn't clear it; a good one does
    const unscored = [...bad, daily(bad, 3)];
    expect(dose(unscored, 6).items).toBe(block.items);
    expect(ids([...unscored, daily(unscored, 6, 0)], 9).map(phaseOf)).toEqual([2, 3]);
  });

  it('moves on from an exercise he skipped, and skipped work needs no day off', () => {
    const h = [daily([], 0, undefined, true)];
    const plan = ids(h, 1);
    expect(plan.map(phaseOf)).toEqual([2, 3]);
    expect(plan).not.toContain('slider-hamstring-curl');
  });

  it('drops back from phase 3 to phase 2 work', () => {
    const s = rehabState(hist(session(2, 0), session(2, 0), session(3, 5)), live)!;
    expect(s).toMatchObject({ phase: 3, dropBack: true });
    expect(doseItems(block, s, live, getExercise, at(9)).map((i) => phaseOf(i.exerciseId))).toEqual([2, 2]);
  });

  /** The state after this many daily workouts, two days apart, each with this pain. */
  function after(pains: (number | undefined)[]) {
    const h: Workout[] = [];
    pains.forEach((p, n) => h.push(daily(h, n * 2, p)));
    return { h, s: rehabState(h, live)! };
  }

  it('counts the rehab in normal workouts: four good ones pass a phase, then the next one moves on', () => {
    expect(after([0, 0]).s).toMatchObject({ phase: 2, streak: 1, ready: false });
    expect(after([0, 0, 0, 0]).s).toMatchObject({ phase: 2, streak: 2, ready: true });
    expect(after([0, 0, 0, 0, 0]).s).toMatchObject({ phase: 3, streak: 0.5, ready: false });
    // pain starts the count again, a missing score changes nothing
    expect(after([0, 0, 3, 0]).s).toMatchObject({ phase: 2, streak: 0.5 });
    expect(after([0, 0, undefined, 0]).s).toMatchObject({ phase: 2, streak: 1.5 });
  });

  it("can't finish the last phase without a full session of it, and then stays finished", () => {
    const { h, s } = after(Array(13).fill(0));
    expect(s).toMatchObject({ phase: 4, done: false, needsFull: true });
    let full = workoutFromRoutine(phase(4), [], getExercise, at(30));
    full = setPain(full, full.blocks[0].items[0].id, 0);
    const finished = [...h, { ...full, finishedAt: at(30.04).toISOString() }];
    expect(rehabState(finished, live)).toMatchObject({ done: true, needsFull: false });
    expect(rehabState([...finished, daily(finished, 32, 0), daily(finished, 34, 3)], live)).toMatchObject({ done: true });
  });

  it('mixes a full session with daily ones', () => {
    const w = { ...session(2, 0), startedAt: at(-2).toISOString(), finishedAt: at(-1.96).toISOString() };
    const h: Workout[] = [w];
    h.push(daily(h, 0, 0));
    h.push(daily(h, 2, 0));
    expect(rehabState(h, live)).toMatchObject({ phase: 2, streak: 2, ready: true });
  });
});
