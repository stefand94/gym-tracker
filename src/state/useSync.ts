import { useCallback, useEffect, useRef } from 'react';
import { runSync } from '../lib/sync';
import { kindOf } from './queue';
import { useStore, type QueueOp } from './store';

const opKey = (op: QueueOp) => `${op.op}:${kindOf(op)}:${op.id}:${op.t ?? ''}`;

/** Runs the sync queue + pull on mount, when coming back online, when the app regains focus, and when the queue grows. */
export function useSync() {
  const { state, dispatch } = useStore();
  const ref = useRef(state);
  ref.current = state;
  const running = useRef(false);
  /** Ops already attempted, so one that keeps failing isn't retried in a loop (focus, coming online and Sync now do retry it). */
  const tried = useRef(new Set<string>());

  const sync = useCallback(async () => {
    const s = ref.current;
    if (running.current || !s.settings.token || !navigator.onLine) return;
    running.current = true;
    tried.current = new Set(s.sync.queue.map(opKey));
    dispatch({ type: 'syncStart' });
    const result = await runSync(s.settings, {
      queue: s.sync.queue,
      history: s.history,
      routines: s.routines,
      customExercises: s.customExercises,
      remoteShas: s.remoteShas,
      videos: s.videos,
      planPrefs: s.planPrefs,
    });
    if (result.error) dispatch({ type: 'syncError', error: result.error, completed: result.completed });
    else dispatch({ type: 'syncDone', completed: result.completed, at: new Date().toISOString() });
    // After the finished ops leave the queue, so a copy merged while pushing replaces ours (an edit made
    // during the sync re-stamps its op, so that one stays pending and isn't overwritten).
    if (result.pulled.length) dispatch({ type: 'merge', workouts: result.pulled });
    if (result.remote) dispatch({ type: 'remoteMerge', remote: result.remote });
    running.current = false;
  }, [dispatch]);

  const token = state.settings.token;
  useEffect(() => {
    tried.current.clear();
  }, [token]);

  useEffect(() => {
    sync();
    const onVisible = () => document.visibilityState === 'visible' && sync();
    window.addEventListener('online', sync);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('online', sync);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [sync]);

  // Also once a sync ends: something finished or edited while it ran is still waiting.
  const { queue, busy } = state.sync;
  useEffect(() => {
    if (!busy && queue.some((op) => !tried.current.has(opKey(op)))) sync();
  }, [queue, busy, token, sync]);

  return sync;
}
