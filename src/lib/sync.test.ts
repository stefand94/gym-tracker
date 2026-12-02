import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { QueueOp, SyncKind } from '../state/store';
import type { Exercise, Routine, Workout } from '../types';
import { merge3 } from './merge';
import { runSync, workoutPath, type SyncInput } from './sync';

describe('merge3', () => {
  it('keeps changes from both sides, ours winning where both changed the same field', () => {
    const base = { a: 1, b: 1, c: 1, list: [1, 2] };
    expect(merge3(base, { a: 2, b: 1, c: 3, list: [1, 2, 3] }, { a: 1, b: 2, c: 4, list: [1, 2, 4] })).toEqual({
      a: 2,
      b: 2,
      c: 3,
      list: [1, 2, 3, 4],
    });
  });

  it('merges id lists by id: their additions and removals survive our edits', () => {
    const base = [
      { id: 'x', v: 1 },
      { id: 'y', v: 1 },
    ];
    const ours = [
      { id: 'y', v: 2 },
      { id: 'x', v: 1 },
      { id: 'n', v: 1 },
    ];
    const theirs = [
      { id: 'y', v: 1 },
      { id: 't', v: 1 },
    ]; // removed x, added t
    expect(merge3(base, ours, theirs)).toEqual([
      { id: 'y', v: 2 },
      { id: 'n', v: 1 },
      { id: 't', v: 1 },
    ]);
  });
});

/** A tiny in-memory GitHub contents API. */
function fakeRepo() {
  const files = new Map<string, { sha: string; text: string }>();
  const blobs = new Map<string, string>();
  /** e.g. 'PUT routines/a.json' → the status it's refused with */
  const failing = new Map<string, number>();
  let n = 0;
  const write = (path: string, data: unknown) => {
    const sha = `sha${++n}`;
    const text = JSON.stringify(data);
    files.set(path, { sha, text });
    blobs.set(sha, text);
    return sha;
  };
  const b64 = (t: string) => btoa(unescape(encodeURIComponent(t)));
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  const fetch = vi.fn(async (url: string, init: RequestInit & { headers?: Record<string, string> } = {}) => {
    const path = decodeURIComponent(new URL(url).pathname.replace(/^\/repos\/o\/r/, ''));
    if (path.startsWith('/git/trees/')) return json({ tree: [...files].map(([p, f]) => ({ path: p, type: 'blob', sha: f.sha })) });
    if (path.startsWith('/git/blobs/')) return json({ content: b64(blobs.get(path.slice(11))!) });
    const file = path.replace('/contents/', '');
    const f = files.get(file);
    const fail = failing.get(`${init.method ?? 'GET'} ${file}`);
    if (fail) return json({ message: 'refused' }, fail);
    if (init.method === 'DELETE') {
      files.delete(file);
      return json({});
    }
    if (init.method === 'PUT') {
      const body = JSON.parse(init.body as string);
      if (f && body.sha !== f.sha) return json({ message: 'sha mismatch' }, body.sha ? 409 : 422);
      const text = decodeURIComponent(escape(atob(body.content)));
      return json({ content: { sha: write(file, JSON.parse(text)) } }, 201);
    }
    if (!f) return json({ message: 'Not Found' }, 404);
    if (init.headers?.Accept?.includes('raw')) return new Response(f.text);
    return json({ sha: f.sha, content: b64(f.text) });
  });
  return { files, failing, write, fetch, read: (p: string) => JSON.parse(files.get(p)!.text) };
}

describe('pushing a workout', () => {
  const s = { token: 't', owner: 'o', repo: 'r', branch: 'main' };
  const base: Workout = {
    id: 'w1',
    name: 'Push',
    startedAt: '2026-11-10T09:00:00.000Z',
    blocks: [{ id: 'b', superset: false, items: [{ id: 'i', exerciseId: 'lateral-raise', status: 'done', sets: [] }] }],
  };
  const path = workoutPath(base);
  let repo: ReturnType<typeof fakeRepo>;
  beforeEach(() => {
    repo = fakeRepo();
    vi.stubGlobal('fetch', repo.fetch);
  });
  afterEach(() => vi.unstubAllGlobals());
  const input = (w: Workout, remoteShas: Record<string, string>) => ({
    queue: [{ op: 'put' as const, kind: 'workout' as const, id: w.id, t: 1 }],
    history: [w],
    routines: [],
    customExercises: [],
    remoteShas,
  });

  it('keeps a fix made in the repo since our last pull, and our own edit', async () => {
    const pulledSha = repo.write(path, base);
    repo.write(path, { ...base, name: 'Push (fixed)' }); // Claude's fix, not pulled yet
    const ours = { ...base, note: 'felt strong' };
    const res = await runSync(s, input(ours, { [path]: pulledSha }));
    expect(res.error).toBeUndefined();
    expect(repo.read(path)).toMatchObject({ name: 'Push (fixed)', note: 'felt strong' });
    expect(res.pulled).toEqual([repo.read(path)]);
    expect(res.remote?.shas[path]).toBe(repo.files.get(path)!.sha);
  });

  it('pushes straight over its own last copy, and does not download it again', async () => {
    const pulledSha = repo.write(path, base);
    const ours = { ...base, note: 'felt strong' };
    const res = await runSync(s, input(ours, { [path]: pulledSha }));
    expect(repo.read(path)).toEqual(ours);
    expect(res.pulled).toEqual([]);
    expect(res.remote?.shas[path]).toBe(repo.files.get(path)!.sha);
  });
});

describe('a whole sync', () => {
  const s = { token: 't', owner: 'o', repo: 'r', branch: 'main' };
  const workout = (id: string, name = id): Workout => ({ id, name, startedAt: '2026-11-10T09:00:00.000Z', blocks: [] });
  const routine = (id: string): Routine => ({ id, name: id, blocks: [] });
  const put = (id: string, kind?: SyncKind): QueueOp => ({ op: 'put', id, kind });
  const custom = (id: string): Exercise => ({
    id,
    name: id,
    type: 'weight',
    equipment: 'Cable',
    primary: [],
    secondary: [],
    defaults: { sets: 3 },
    updatedAt: '2026-11-10',
  });
  let repo: ReturnType<typeof fakeRepo>;
  beforeEach(() => {
    repo = fakeRepo();
    vi.stubGlobal('fetch', repo.fetch);
  });
  afterEach(() => vi.unstubAllGlobals());
  const sync = (input: Partial<SyncInput>) =>
    runSync(s, { queue: [], history: [], routines: [], customExercises: [], remoteShas: {}, ...input });

  it('pulls new and changed files, and nothing it has already seen', async () => {
    const seen = repo.write(workoutPath(workout('old')), workout('old'));
    repo.write(workoutPath(workout('new')), workout('new'));
    const oldRoutine = repo.write('routines/seen.json', routine('seen'));
    repo.write('routines/r.json', routine('r'));
    const res = await sync({
      history: [workout('old')],
      remoteShas: { [workoutPath(workout('old'))]: seen, 'routines/seen.json': oldRoutine },
    });
    expect(res.error).toBeUndefined();
    expect(res.pulled).toEqual([workout('new')]);
    expect(res.remote?.routines).toEqual([routine('r')]);
    expect(Object.keys(res.remote!.shas).sort()).toEqual(['routines/r.json', workoutPath(workout('new'))]);
  });

  it('deletes a workout in the repo and pushes a routine', async () => {
    const path = workoutPath(workout('w'));
    repo.write(path, workout('w'));
    const res = await sync({ queue: [{ op: 'delete', id: 'w', path }, put('r', 'routine')], routines: [routine('r')] });
    expect(res.completed).toHaveLength(2);
    expect([...repo.files.keys()]).toEqual(['routines/r.json']);
  });

  it('lays custom exercises over the ones in the repo, trying again when the file changed in between', async () => {
    repo.write('exercises/custom.json', [custom('theirs')]);
    const real = repo.fetch.getMockImplementation()!;
    let raced = false;
    repo.fetch.mockImplementation(async (url, init) => {
      if (init?.method === 'PUT' && !raced) {
        raced = true;
        repo.write('exercises/custom.json', [custom('theirs'), custom('late')]);
      }
      return real(url, init);
    });
    const res = await sync({ queue: [put('custom', 'customExercises')], customExercises: [custom('mine')] });
    expect(res.error).toBeUndefined();
    expect(repo.read('exercises/custom.json').map((e: Exercise) => e.id)).toEqual(['theirs', 'late', 'mine']);
  });

  it('carries on past a file GitHub refuses, and still pulls', async () => {
    const [a, b] = [workout('a'), workout('b')];
    repo.failing.set(`PUT ${workoutPath(a)}`, 413);
    repo.write('routines/r.json', routine('r'));
    const res = await sync({ queue: [put('a'), put('b')], history: [a, b] });
    expect(res.error).toContain('413');
    expect(res.completed.map((o) => o.id)).toEqual(['b']);
    expect(repo.files.has(workoutPath(b))).toBe(true);
    expect(res.remote?.routines).toEqual([routine('r')]);
  });

  it('does not count a repo copy as seen while our own push to it fails', async () => {
    const a = workout('a');
    const path = workoutPath(a);
    const old = repo.write(path, a);
    repo.write(path, workout('a', 'fixed by Claude'));
    repo.failing.set(`PUT ${path}`, 413);
    const res = await sync({ queue: [put('a')], history: [{ ...a, note: 'mine' }], remoteShas: { [path]: old } });
    expect(res.remote?.shas[path]).toBeUndefined();
    expect(res.pulled).toEqual([]);
  });

  it.each([401, 403, 429])('stops at once on %i, which every file would get', async (status) => {
    repo.failing.set(`GET ${workoutPath(workout('a'))}`, status);
    const res = await sync({ queue: [put('a'), put('b')], history: [workout('a'), workout('b')] });
    expect(res.completed).toEqual([]);
    expect(res.error).toContain(`${status}`);
    expect(repo.fetch).toHaveBeenCalledTimes(1);
  });

  it('stops when GitHub cannot be reached', async () => {
    repo.fetch.mockRejectedValue(new TypeError('Failed to fetch'));
    const res = await sync({ queue: [put('a'), put('b')], history: [workout('a'), workout('b')] });
    expect(res).toMatchObject({ completed: [], error: 'Failed to fetch' });
    expect(repo.fetch).toHaveBeenCalledTimes(1);
  });

  it('leaves out a file it cannot read, says which, and tries it again next time', async () => {
    const path = workoutPath(workout('bad'));
    repo.write(path, { id: 'bad', startedAt: '2026-11-10T09:00:00.000Z' });
    repo.write('exercises/custom.json', { not: 'a list' });
    repo.write(workoutPath(workout('good')), workout('good'));
    const res = await sync({});
    expect(res.pulled.map((w) => w.id)).toEqual(['good']);
    expect(res.remote?.customExercises).toBeUndefined();
    expect(res.error).toContain(path);
    expect(res.remote?.shas[path]).toBeUndefined();
  });
});
