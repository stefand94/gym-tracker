import { describe, expect, it } from 'vitest';
import { ROUTINES, getExercise } from '../data/library';
import type { Routine, Workout } from '../types';
import type { AiBlock } from './aiValidate';
import { planPrompt, readDaily, varietyText, type RawDaily, type ReadCtx } from './dailyAi';
import { rehabState } from './rehab';
import { toggleSet, workoutFromRoutine } from './workout';

const now = new Date(Date.UTC(2026, 10, 25, 17));

function did(blocks: Routine['blocks'], d: number): Workout {
  const at = new Date(now.getTime() - d * 86400000);
  let w = workoutFromRoutine({ id: 'x', name: 'Workout', blocks }, [], getExercise, at);
  for (const b of w.blocks) for (const i of b.items) i.sets.forEach((_, k) => (w = toggleSet(w, i.id, k)));
  return { ...w, routineId: undefined, finishedAt: new Date(at.getTime() + 3600_000).toISOString() };
}

const history = [did([{ items: [{ exerciseId: 'barbell-bench-press' }] }, { items: [{ exerciseId: 'lat-pulldown' }] }], 3)];
const ctx = (extra: Partial<ReadCtx> = {}): ReadCtx => ({
  opts: { minutes: 45 },
  history,
  routines: ROUTINES,
  rehab: rehabState(history, ROUTINES),
  lookup: getExercise,
  ...extra,
});

const item = (exerciseId: string) => ({ exerciseId, sets: 3, reps: 10, seconds: null, weight: null });
const raw = (...blocks: (string | string[])[]): RawDaily => ({
  reason: 'Lats at 4 of 16 this week',
  plan: {
    name: 'Back + Shoulders',
    blocks: blocks.map((b): AiBlock => (Array.isArray(b) ? { superset: true, items: b.map(item) } : { superset: false, items: [item(b)] })),
  },
});
const ids = (p: { blocks: Routine['blocks'] }) =>
  p.blocks.filter((b) => !b.rehabDose).map((b) => b.items.map((i) => i.exerciseId).join('+'));

describe("Claude's daily plan", () => {
  it('asks for the day with the chips, the order rules and room for the dose', () => {
    const p = planPrompt({ minutes: 60, focus: 'shoulders', avoid: ['barbell'] }, 8, history, getExercise, null);
    expect(p).toMatch(/60 min, focus shoulders, avoiding barbell/);
    expect(p).toMatch(/no triceps before bench/);
    expect(p).toMatch(/rehab dose at the end \(about 8 min\)/);
    expect(p).toMatch(/notes/);
  });

  it('names what he has done most lately and what to bring back, but not the rehab dose', () => {
    const curl = { items: [{ exerciseId: 'hammer-curl' }] };
    const dose = { rehabDose: 'hamstring' as const, items: [{ exerciseId: 'glute-bridge' }] };
    const h = [1, 4, 8, 11]
      .map((d) => did([curl, dose], d))
      .concat(did([{ items: [{ exerciseId: 'cable-y-raise' }, { exerciseId: 'leg-extension' }] }], 20));
    const text = varietyText({ minutes: 45 }, h, getExercise, rehabState(h, ROUTINES), now).join('\n');
    expect(text).toMatch(/Done most .*hammer-curl ×4/);
    expect(text).toMatch(/bring back: cable-y-raise/);
    expect(text).not.toMatch(/glute-bridge|leg-extension/);
    expect(planPrompt({ minutes: 45 }, 8, h, getExercise, null)).toMatch(/At most 1 core exercise\./);
  });

  it('keeps a good plan, marks the new exercises and ends with the rehab dose', () => {
    const p = readDaily(raw('seated-cable-row', ['lateral-raise', 'rear-delt-fly'], 'plank'), ctx())!;
    expect(p.name).toBe('Back + Shoulders');
    expect(ids(p)).toEqual(['seated-cable-row', 'lateral-raise+rear-delt-fly', 'plank']);
    expect(p.newIds).toEqual(['seated-cable-row', 'lateral-raise', 'rear-delt-fly', 'plank']);
    expect(p.blocks.at(-1)?.rehabDose).toBe('hamstring');
    expect(p.dropped).toEqual([]);
  });

  it('splits a superset of dumbbells with a cable, unless he asked for it', () => {
    const plan = raw('lat-pulldown', ['hammer-curl', 'triceps-rope-pushdown']);
    const p = readDaily(plan, ctx())!;
    expect(ids(p)).toEqual(['lat-pulldown', 'hammer-curl', 'triceps-rope-pushdown']);
    expect(p.dropped.join()).toMatch(/not supersetted/);
    expect(ids(readDaily(plan, ctx({ asked: true, keepSupersets: true }))!)).toContain('hammer-curl+triceps-rope-pushdown');
  });

  it('drops unknown ids, leg work during the rehab and functional kit', () => {
    const p = readDaily(raw('made-up-row', 'leg-press', 'medicine-ball-rotational-throw', 'lat-pulldown', 'face-pull'), ctx())!;
    expect(ids(p)).toEqual(['lat-pulldown', 'face-pull']);
    expect(p.dropped.join('\n')).toMatch(/Medicine ball rotational throw: not for today/i);
    expect(p.dropped.length).toBeGreaterThanOrEqual(3);
    // functional kit stays when he asked for it in a change
    const asked = readDaily(raw('medicine-ball-rotational-throw', 'lat-pulldown'), ctx({ asked: true }))!;
    expect(ids(asked)).toContain('medicine-ball-rotational-throw');
  });

  it("follows today's avoid chips", () => {
    const p = readDaily(raw('barbell-bench-press', 'lat-pulldown', 'face-pull'), ctx({ opts: { minutes: 45, avoid: ['chest'] } }))!;
    expect(ids(p)).toEqual(['lat-pulldown', 'face-pull']);
  });

  it('puts the compound before the isolation work and says so', () => {
    const p = readDaily(raw('triceps-rope-pushdown', 'barbell-bench-press', ['barbell-curl', 'seated-cable-row']), ctx())!;
    expect(ids(p)).toEqual(['barbell-bench-press', 'triceps-rope-pushdown', 'seated-cable-row', 'barbell-curl']);
    expect(p.dropped.some((l) => /moved before/.test(l))).toBe(true);
    expect(p.dropped.some((l) => /not supersetted/.test(l))).toBe(true);
  });

  it('takes blocks off the end until it fits the time', () => {
    const long = raw(
      'barbell-bench-press',
      'lat-pulldown',
      'overhead-press',
      'seated-cable-row',
      'lateral-raise',
      'face-pull',
      'hammer-curl',
      'plank',
    );
    const p = readDaily(long, ctx({ opts: { minutes: 30 } }))!;
    expect(p.minutes).toBeLessThanOrEqual(35);
    expect(ids(p).length).toBeLessThan(8);
    expect(p.dropped.some((l) => /over 30 min/.test(l))).toBe(true);
  });

  it('gives nothing when nothing usable is left', () => {
    expect(readDaily(raw('made-up-row', 'leg-press'), ctx())).toBeNull();
  });
});
