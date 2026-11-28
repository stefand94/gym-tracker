import { describe, expect, it } from 'vitest';
import { getExercise } from '../data/library';
import type { RoutineBlock } from '../types';
import { orderBlocks, tires } from './order';

const ex = (id: string) => getExercise(id)!;
const one = (id: string): RoutineBlock => ({ items: [{ exerciseId: id }] });
const pair = (a: string, b: string): RoutineBlock => ({ superset: true, items: [{ exerciseId: a }, { exerciseId: b }] });
const names = (bs: RoutineBlock[]) => bs.map((b) => b.items.map((i) => i.exerciseId).join('+'));

describe('exercise order', () => {
  it('knows which smaller exercises tire a bigger one', () => {
    expect(tires(ex('triceps-rope-pushdown'), ex('barbell-bench-press'))).toBe(true);
    expect(tires(ex('barbell-curl'), ex('seated-cable-row'))).toBe(true);
    expect(tires(ex('lateral-raise'), ex('overhead-press'))).toBe(true);
    expect(tires(ex('dumbbell-fly'), ex('barbell-bench-press'))).toBe(true);
    // the other way round, or muscles that don't overlap, are fine
    expect(tires(ex('barbell-bench-press'), ex('triceps-rope-pushdown'))).toBe(false);
    expect(tires(ex('barbell-curl'), ex('barbell-bench-press'))).toBe(false);
    expect(tires(ex('face-pull'), ex('dumbbell-fly'))).toBe(false);
  });

  it('moves isolation work after the compound it would tire', () => {
    const r = orderBlocks([one('triceps-rope-pushdown'), one('lat-pulldown'), one('barbell-bench-press')], getExercise);
    expect(names(r.blocks)).toEqual(['barbell-bench-press', 'triceps-rope-pushdown', 'lat-pulldown']);
    expect(r.moved).toEqual(['Barbell bench press moved before Triceps rope pushdown']);
  });

  it('splits a superset whose exercises tire each other, bigger first', () => {
    const r = orderBlocks([pair('barbell-curl', 'seated-cable-row'), pair('lateral-raise', 'face-pull')], getExercise);
    expect(names(r.blocks)).toEqual(['seated-cable-row', 'barbell-curl', 'lateral-raise+face-pull']);
    expect(r.moved[0]).toMatch(/after .* not supersetted/);
  });

  it('leaves a sound order alone and keeps the rehab dose last', () => {
    const dose: RoutineBlock = { rehabDose: 'hamstring', items: [{ exerciseId: 'nordic-curl' }] };
    const blocks = [one('barbell-bench-press'), pair('hammer-curl', 'triceps-rope-pushdown'), dose];
    const r = orderBlocks(blocks, getExercise);
    expect(r.blocks).toEqual(blocks);
    expect(r.moved).toEqual([]);
  });
});
