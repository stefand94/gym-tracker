import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from 'react';

const today = () => new Date().toLocaleDateString('en-CA');

/**
 * State kept on this device until midnight, so leaving the screen doesn't lose it. It starts over when the app is
 * opened or comes back on another day. `fresh` gives the defaults, which also fill in what an older version left out.
 */
export function useDaySaved<T extends object>(key: string, fresh: () => T): [T, Dispatch<SetStateAction<T>>] {
  const [saved, setSaved] = useState<{ day: string; value: T }>(() => {
    const day = today();
    try {
      const s = JSON.parse(localStorage.getItem(key) ?? 'null') as (T & { day: string }) | null;
      if (s?.day === day) return { day, value: { ...fresh(), ...s } };
    } catch {
      // unreadable: start over
    }
    return { day, value: fresh() };
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify({ ...saved.value, day: saved.day }));
    } catch {
      // storage full: the plan lasts until he leaves the screen
    }
  }, [key, saved]);
  useEffect(() => {
    const wake = () => {
      if (!document.hidden) setSaved((s) => (s.day === today() ? s : { day: today(), value: fresh() }));
    };
    document.addEventListener('visibilitychange', wake);
    return () => document.removeEventListener('visibilitychange', wake);
  }, [fresh]);
  const set = useCallback<Dispatch<SetStateAction<T>>>(
    (next) => setSaved((s) => ({ ...s, value: typeof next === 'function' ? (next as (v: T) => T)(s.value) : next })),
    [],
  );
  return [saved.value, set];
}
