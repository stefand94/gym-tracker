import { ROUTINES } from '../data/library';
import { isExercise, isKeyed, isObj, isRoutine, isWorkout } from '../lib/valid';
import type { Routine } from '../types';
import type { AiSettings, Prefs, State, SyncSettings } from './types';

/** Loading and saving the state in localStorage, with defaults for anything missing. */

const KEY = 'gym-tracker:v1';
/** The last copy the app started and rendered from: `{ at, data }`. */
const BACKUP_KEY = 'gym-tracker:backup';
/** The raw text of a save that couldn't be read in full, so nothing is thrown away. */
const DAMAGED_KEY = 'gym-tracker:damaged';

export const emptySpent = (since = new Date().toISOString()) => ({ calls: 0, usd: 0, input: 0, output: 0, since });
const DEFAULT_AI = (): AiSettings => ({ key: '', askModel: 'haiku', planModel: 'sonnet', notesModel: 'haiku', spent: emptySpent() });

const DEFAULT_PREFS: Prefs = { rest: false, restSeconds: 90, restMini: false };

const DEFAULT_SETTINGS: SyncSettings = {
  token: '',
  owner: 'stefand94',
  repo: 'gym-tracker-data',
  branch: 'main',
};

/** Seeds are older than anything synced, so a copy from the data repo always replaces them. */
const SEED_TIME = '2000-01-01T00:00:00.000Z';

/** Add any bundled routine the user doesn't have yet (archived ones keep their id, so they stay gone). */
function withSeedRoutines(routines: Routine[]): Routine[] {
  const have = new Set(routines.map((r) => r.id));
  const missing = ROUTINES.filter((r) => !have.has(r.id)).map((r) => ({ ...r, updatedAt: r.updatedAt ?? SEED_TIME }));
  return missing.length ? [...routines, ...missing] : routines;
}

function fresh(): State {
  return {
    history: [],
    active: null,
    settings: DEFAULT_SETTINGS,
    sync: { queue: [], busy: false },
    prefs: DEFAULT_PREFS,
    rest: null,
    hold: null,
    routines: withSeedRoutines([]),
    customExercises: [],
    remoteShas: {},
    videos: {},
    planPrefs: {},
    ai: DEFAULT_AI(),
  };
}

const list = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const obj = (x: unknown) => (isObj(x) ? x : {});

/** The state in a save, or null when it isn't one at all. `lost` counts the entries that had to be left out. */
function read(raw: string): { state: State; lost: number } | null {
  let saved: unknown;
  try {
    saved = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isObj(saved)) return null;
  let lost = 0;
  const only = <T>(x: unknown, ok: (e: unknown) => e is T): T[] => {
    const all = list(x);
    const good = all.filter(ok);
    lost += all.length - good.length;
    return good;
  };
  const history = only(saved.history, isWorkout);
  const active = saved.active && isWorkout(saved.active) ? saved.active : null;
  if (saved.active && !active) lost++;
  const sync = obj(saved.sync);
  const state: State = {
    history,
    active,
    settings: { ...DEFAULT_SETTINGS, ...obj(saved.settings) },
    sync: {
      queue: list(sync.queue).filter(isObj) as unknown as State['sync']['queue'],
      lastSync: sync.lastSync as string | undefined,
      busy: false,
    },
    prefs: { ...DEFAULT_PREFS, ...obj(saved.prefs) },
    rest: (saved.rest as State['rest']) ?? null,
    hold: (saved.hold as State['hold']) ?? null,
    routines: withSeedRoutines(only(saved.routines, isRoutine)),
    customExercises: only(saved.customExercises, isExercise),
    remoteShas: obj(saved.remoteShas) as State['remoteShas'],
    videos: (isKeyed(saved.videos) ? saved.videos : {}) as unknown as State['videos'],
    planPrefs: (isKeyed(saved.planPrefs) ? saved.planPrefs : {}) as unknown as State['planPrefs'],
    ai: { ...DEFAULT_AI(), ...obj(saved.ai) },
  };
  return { state, lost };
}

/** localStorage, or null/false where it can't be used (tests, storage full). */
function getRaw(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function setRaw(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function removeRaw(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    /* unavailable */
  }
}

function readBackup(): { at: string; data: string } | null {
  try {
    const b = JSON.parse(getRaw(BACKUP_KEY) ?? 'null');
    return isObj(b) && typeof b.at === 'string' && typeof b.data === 'string' ? { at: b.at, data: b.data } : null;
  } catch {
    return null;
  }
}

/**
 * The saved state. When the save is damaged its raw text is kept aside and the last working copy is used instead;
 * `saveNotice` tells him. Sync then brings back what's newer in the data repo.
 */
export function load(): State {
  const raw = getRaw(KEY);
  if (!raw) return fresh();
  const saved = read(raw);
  if (saved && !saved.lost) return saved.state;
  setRaw(DAMAGED_KEY, raw);
  if (saved) return { ...saved.state, saveNotice: { kind: 'partial', lost: saved.lost } };
  const backup = readBackup();
  const old = backup && read(backup.data);
  return old ? { ...old.state, saveNotice: { kind: 'restored', at: backup.at } } : { ...fresh(), saveNotice: { kind: 'lost' } };
}

/** Keep the save as the last working copy. Called once the app has rendered from it. */
export function keepBackup() {
  const raw = getRaw(KEY);
  if (raw && read(raw)?.lost === 0) setRaw(BACKUP_KEY, JSON.stringify({ at: new Date().toISOString(), data: raw }));
}

export const backupTime = (): string | null => readBackup()?.at ?? null;

/** Forget today's plans (Home, Target): they're made again, and a damaged one would break the screen on every open. */
export function clearDayPlans() {
  removeRaw('gym-tracker:today');
  removeRaw('gym-tracker:target');
}

/** Set once the last working copy is back in place, so the running app can't save over it before it reloads. */
let frozen = false;

/** Put the last working copy back as the save; the one it replaces is kept aside. */
export function restoreBackup(): boolean {
  const backup = readBackup();
  if (!backup) return false;
  const raw = getRaw(KEY);
  if (raw) setRaw(DAMAGED_KEY, raw);
  frozen = setRaw(KEY, backup.data);
  return frozen;
}

/** A save with the GitHub token and the Claude key taken out, also when it's cut off half way. */
function withoutKeys(raw: string | null): unknown {
  if (!raw) return null;
  const text = raw.replace(/"(token|key)":"[^"]*"?/g, '"$1":""');
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

/** What's on the phone, for a rescue file: the save, and the damaged one kept aside if there is one. */
export const rescueCopy = () => ({ saved: withoutKeys(getRaw(KEY)), damaged: withoutKeys(getRaw(DAMAGED_KEY)) });

/** Save everything worth keeping across reloads (not the sync's busy flag or last error). False when it didn't fit. */
export function save(state: State): boolean {
  const { history, active, settings, sync, prefs, rest, hold, routines, customExercises, remoteShas, videos, planPrefs, ai } = state;
  if (frozen) return true;
  const data = JSON.stringify({
    history,
    active,
    settings,
    prefs,
    rest,
    hold,
    routines,
    customExercises,
    remoteShas,
    videos,
    planPrefs,
    ai,
    sync: { queue: sync.queue, lastSync: sync.lastSync },
  });
  if (setRaw(KEY, data)) return true;
  // full: what he's doing now matters more than the spare copy
  removeRaw(BACKUP_KEY);
  return setRaw(KEY, data);
}
