import { describe, expect, it } from 'vitest';
import type { Workout } from '../types';
import { load, reducer, type State } from './store';

const NOW = '2026-11-15T10:00:00.000Z';
const workout = (id: string, finishedAt?: string): Workout => ({
  id,
  name: id,
  startedAt: '2026-11-15T09:00:00.000Z',
  finishedAt,
  blocks: [],
});
const state = (patch: Partial<State> = {}): State => ({ ...load(), ...patch });
const ops = (s: State) => s.sync.queue.map((q) => `${q.op} ${q.id}`);
const ids = (s: State) => s.history.map((w) => w.id);

const rest = { endsAt: 1, total: 90 };
const hold = { itemId: 'i', set: 0, goAt: 1, endsAt: 2 };

describe('a workout from start to end', () => {
  it('finish moves it to history, queues it for sync and clears the timers', () => {
    const s = reducer(state({ active: workout('w'), rest, hold }), { type: 'finish', now: NOW });
    expect(s.active).toBeNull();
    expect(s.rest).toBeNull();
    expect(s.hold).toBeNull();
    expect(s.history).toEqual([workout('w', NOW)]);
    expect(ops(s)).toEqual(['put w']);
  });

  it('finish leaves no ticks on a skipped exercise', () => {
    const item = { id: 'i', exerciseId: 'plank', status: 'skipped' as const, sets: [{ seconds: 45, done: true, at: NOW }] };
    const active: Workout = { ...workout('w'), blocks: [{ id: 'b', superset: false, items: [item] }] };
    const s = reducer(state({ active }), { type: 'finish', now: NOW });
    expect(s.history[0].blocks[0].items[0].sets).toEqual([{ seconds: 45, done: false }]);
  });

  it('discard drops it without a trace', () => {
    const s = reducer(state({ active: workout('w'), rest, hold }), { type: 'discard' });
    expect([s.active, s.rest, s.hold]).toEqual([null, null, null]);
    expect(ids(s)).toEqual([]);
    expect(ops(s)).toEqual([]);
  });
});

describe('deleting a workout', () => {
  it('replaces its waiting push with the removal of its file', () => {
    const before = reducer(state({ active: workout('w'), history: [workout('keep', NOW)] }), { type: 'finish', now: NOW });
    const s = reducer(before, { type: 'delete', id: 'w', path: 'workouts/2026/2026-11-15-w.json' });
    expect(ids(s)).toEqual(['keep']);
    expect(s.sync.queue).toEqual([{ op: 'delete', id: 'w', path: 'workouts/2026/2026-11-15-w.json' }]);
  });

  it('a pull does not bring it back while the removal waits', () => {
    const gone = reducer(state({ history: [workout('w', NOW)] }), { type: 'delete', id: 'w', path: 'p' });
    expect(ids(reducer(gone, { type: 'merge', workouts: [workout('w', NOW)] }))).toEqual([]);
  });
});

describe('importing', () => {
  it('adds and queues new finished workouts, and skips ones it has, unfinished ones and unreadable ones', () => {
    const s = reducer(state({ history: [workout('have', NOW)] }), {
      type: 'restore',
      history: [
        { ...workout('have', NOW), name: 'other' },
        workout('new', NOW),
        workout('open'),
        { id: 'bad', finishedAt: NOW } as Workout,
      ],
    });
    expect(s.history.map((w) => w.name)).toEqual(['have', 'new']);
    expect(ops(s)).toEqual(['put new']);
  });
});

describe('after a sync', () => {
  it('only finished ops leave the queue, also when it ended in an error', () => {
    const queue = [
      { op: 'put' as const, id: 'a', t: 1 },
      { op: 'put' as const, id: 'b', t: 2 },
    ];
    const s = reducer(state({ sync: { queue, busy: true } }), { type: 'syncError', error: 'no', completed: [queue[1]] });
    expect(ops(s)).toEqual(['put a']);
    expect(s.sync).toMatchObject({ busy: false, error: 'no' });
  });
});
