import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Workout } from '../types';
import { backupTime, keepBackup, load, rescueCopy, save } from './persist';

const KEY = 'gym-tracker:v1';
const workout = (id: string): Workout => ({
  id,
  name: 'Push',
  startedAt: '2026-11-10T09:00:00.000Z',
  finishedAt: '2026-11-10T10:00:00.000Z',
  blocks: [
    { id: 'b', superset: false, items: [{ id: 'i', exerciseId: 'lateral-raise', status: 'done', sets: [{ done: true, reps: 8 }] }] },
  ],
});

/** A localStorage that can run out of room. */
let store: Map<string, string>;
let room: number;
beforeEach(() => {
  store = new Map();
  room = Infinity;
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    removeItem: (k: string) => void store.delete(k),
    setItem: (k: string, v: string) => {
      const others = [...store].reduce((n, [key, val]) => n + (key === k ? 0 : val.length), 0);
      if (others + v.length > room) throw new Error('QuotaExceededError');
      store.set(k, v);
    },
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('saving and loading', () => {
  it('brings back history, the workout in progress, the queue and the settings', () => {
    const state = {
      ...load(),
      history: [workout('a')],
      active: { ...workout('b'), finishedAt: undefined },
      settings: { token: 't', owner: 'o', repo: 'r', branch: 'main' },
      sync: { queue: [{ op: 'put' as const, id: 'a', t: 1 }], busy: true, lastSync: '2026-11-10T10:00:00.000Z', error: 'x' },
    };
    expect(save(state)).toBe(true);
    const back = load();
    expect(back.history).toEqual(state.history);
    expect(back.active?.id).toBe('b');
    expect(back.settings).toEqual(state.settings);
    expect(back.sync).toEqual({ queue: state.sync.queue, busy: false, lastSync: state.sync.lastSync });
    expect(back.saveNotice).toBeUndefined();
  });

  it('fills in what an old save did not have yet', () => {
    store.set(KEY, JSON.stringify({ history: [workout('a')] }));
    const s = load();
    expect(s.history).toHaveLength(1);
    expect(s.planPrefs).toEqual({});
    expect(s.routines.length).toBeGreaterThan(0);
    expect(s.prefs.restSeconds).toBe(90);
    expect(s.saveNotice).toBeUndefined();
  });
});

describe('a damaged save', () => {
  it('goes back to the last working copy and keeps the damaged text', () => {
    save({ ...load(), history: [workout('a'), workout('b')] });
    keepBackup();
    const cut = store.get(KEY)!.slice(0, 200);
    store.set(KEY, cut);
    const s = load();
    expect(s.history.map((w) => w.id)).toEqual(['a', 'b']);
    expect(s.saveNotice?.kind).toBe('restored');
    save(s);
    expect(store.get('gym-tracker:damaged')).toBe(cut);
  });

  it('never makes a damaged save the working copy', () => {
    save({ ...load(), history: [workout('a')] });
    keepBackup();
    const copy = store.get('gym-tracker:backup');
    for (const bad of ['{"history":[', 'null', '7', JSON.stringify({ history: [{ id: 'x' }] })]) {
      store.set(KEY, bad);
      keepBackup();
      expect(store.get('gym-tracker:backup')).toBe(copy);
    }
  });

  it('says so when there is no copy to go back to', () => {
    store.set(KEY, '{"history":[');
    expect(load()).toMatchObject({ history: [], saveNotice: { kind: 'lost' } });
  });

  it('leaves out only the entries that cannot be read', () => {
    const bad = { ...workout('bad'), blocks: undefined };
    store.set(KEY, JSON.stringify({ history: [workout('a'), bad], active: { id: 'x' }, routines: [{ id: 'r', name: 'R' }] }));
    const s = load();
    expect(s.history.map((w) => w.id)).toEqual(['a']);
    expect(s.active).toBeNull();
    expect(s.routines.some((r) => r.id === 'r')).toBe(false);
    expect(s.saveNotice).toEqual({ kind: 'partial', lost: 3 });
    expect(store.get('gym-tracker:damaged')).toContain('"bad"');
  });
});

describe('storage running out', () => {
  it('gives up the spare copy before the save', () => {
    const state = { ...load(), history: [workout('a')] };
    save(state);
    keepBackup();
    room = store.get(KEY)!.length + 1000;
    expect(save({ ...state, history: [workout('a'), workout('b')] })).toBe(true);
    expect(backupTime()).toBeNull();
    expect(load().history).toHaveLength(2);
  });

  it('reports a save that does not fit, leaving the last one in place', () => {
    const state = { ...load(), history: [workout('a')] };
    save(state);
    room = store.get(KEY)!.length;
    expect(save({ ...state, history: [workout('a'), workout('b')] })).toBe(false);
    expect(load().history).toHaveLength(1);
  });
});

describe('the rescue file', () => {
  it('never holds the GitHub token or the Claude key, even from a save cut off in the middle of one', () => {
    const s = load();
    const state = { ...s, settings: { ...s.settings, token: 'ghp_secret' }, ai: { ...s.ai, key: 'sk-secret' }, history: [workout('a')] };
    save(state);
    const raw = store.get(KEY)!;
    store.set('gym-tracker:damaged', raw.slice(0, raw.indexOf('ghp_secret') + 7));
    const file = JSON.stringify(rescueCopy());
    expect(file).not.toMatch(/ghp_|sk-/);
    expect(file).toContain('lateral-raise');
  });
});
