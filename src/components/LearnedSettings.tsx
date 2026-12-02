import { useMemo, useState } from 'react';
import { getExercise } from '../data/library';
import { learn, learnedList, type LearnedList, type LearnedRow } from '../lib/learn';
import { useStore } from '../state/store';
import type { PlanPref } from '../types';
import { Sheet } from './Sheet';

const GROUPS: { id: keyof LearnedList; title: string }[] = [
  { id: 'regulars', title: 'Your regulars' },
  { id: 'less', title: 'Planned less' },
  { id: 'never', title: 'Never planned' },
  { id: 'pairs', title: 'Supersets you do' },
  { id: 'apart', title: 'Never supersetted' },
];

const FEW = 5;

const CHOICES: { plan: PlanPref['plan']; label: string; sub: string }[] = [
  { plan: 'auto', label: 'Let the app decide', sub: 'From what you do and swap' },
  { plan: 'more', label: 'Plan it more', sub: 'One of your regulars' },
  { plan: 'less', label: 'Plan it less', sub: 'Only when little else fits' },
  { plan: 'never', label: 'Never plan it', sub: 'You can still add it yourself' },
];

const PAIR_CHOICES: typeof CHOICES = [
  { plan: 'auto', label: 'Let the app decide', sub: 'From what you superset and take apart' },
  { plan: 'never', label: 'Never superset them', sub: 'You can still pair them yourself' },
];

/** What the app has learned from his workouts and swaps; tap a line to correct it. */
export function LearnedSettings() {
  const { state, dispatch } = useStore();
  const { history, routines, planPrefs, customExercises } = state;
  const [open, setOpen] = useState<LearnedRow | null>(null);
  const [all, setAll] = useState<(keyof LearnedList)[]>([]);
  const list = useMemo(
    () => learnedList(learn(history, routines, planPrefs), getExercise),
    // getExercise follows the custom exercises
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [history, routines, planPrefs, customExercises],
  );
  const groups = GROUPS.filter((g) => list[g.id].length > 0);
  const current = open ? (planPrefs[open.key]?.plan ?? 'auto') : 'auto';
  return (
    <>
      <div className="section-title">What I’ve learned</div>
      <div className="card">
        <div className="small dim">
          {groups.length
            ? 'From your workouts and the swaps you make. It decides what gets planned. Tap a line to correct it.'
            : 'Nothing yet. It fills in as you log workouts and swap exercises.'}
        </div>
        {groups.map((g) => {
          const rows = list[g.id];
          const shown = all.includes(g.id) ? rows : rows.slice(0, FEW);
          return (
            <div key={g.id}>
              <div className="menu-section learned-head">{g.title}</div>
              {shown.map((r) => (
                <button key={r.key} className="menu-item learned-row" onClick={() => setOpen(r)}>
                  <span className="grow">{r.label}</span>
                  {(planPrefs[r.key]?.plan ?? 'auto') !== 'auto' && <span className="small dim">set by you</span>}
                </button>
              ))}
              {rows.length > shown.length && (
                <button className="link-btn small learned-all" onClick={() => setAll([...all, g.id])}>
                  Show all {rows.length}
                </button>
              )}
            </div>
          );
        })}
      </div>
      {open && (
        <Sheet title={open.label} onClose={() => setOpen(null)}>
          {(open.key.includes('|') ? PAIR_CHOICES : CHOICES).map((c) => (
            <button
              key={c.plan}
              className="menu-item two-line"
              aria-pressed={current === c.plan}
              onClick={() => {
                dispatch({ type: 'planPref', key: open.key, plan: c.plan, now: new Date().toISOString() });
                setOpen(null);
              }}
            >
              {c.label}
              <span className="menu-sub">{current === c.plan ? 'Now' : c.sub}</span>
            </button>
          ))}
        </Sheet>
      )}
    </>
  );
}
