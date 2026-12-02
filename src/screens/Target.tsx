import { useMemo } from 'react';
import { ClaudeButton } from '../components/ClaudeButton';
import { IconCheck, IconPlus } from '../components/Icons';
import { PlanList, TimeSeg } from '../components/PlanList';
import { useStartWorkout } from '../components/useStartWorkout';
import { MUSCLE_LABELS, type MuscleId } from '../data/muscles';
import { getExercise } from '../data/library';
import { buildDaily, defaultMinutes, type DailyOptions, type Volume } from '../lib/daily';
import { asRoutine } from '../lib/dailyAi';
import { applySwaps, fitAll, plannedFrom, type Fits } from '../lib/day';
import { fmtNum } from '../lib/format';
import { learn } from '../lib/learn';
import { doseItems } from '../lib/rehab';
import { dropsTomorrow, muscleWeek, suggestedPicks, type MuscleWeek } from '../lib/week';
import { workoutFromRoutine } from '../lib/workout';
import { useDaySaved } from '../state/useDaySaved';
import { usePlanInput } from '../state/usePlanInput';
import type { PlanSwap } from '../types';

interface TargetPlan {
  name: string;
  reason: string;
  fits: Fits;
  swaps: PlanSwap[];
}

interface Saved {
  minutes: number;
  volume: Volume;
  /** His picks, and the number of finished workouts they were made at: after a workout the app suggests again. */
  picks?: { list: MuscleId[]; at: number };
  /** The plan on screen; undefined while picking. */
  open?: string;
  /** Every plan built today, so going back to the same muscles gives the same workout. */
  plans: Record<string, TargetPlan>;
}

const fresh = (): Saved => ({ minutes: defaultMinutes(), volume: 'exercises', plans: {} });

const STATUS = { behind: 'Behind', on: 'On track', over: 'Over' };
const VOLUMES: { id: Volume; label: string }[] = [
  { id: 'exercises', label: 'More exercises' },
  { id: 'sets', label: 'More sets' },
];

function MuscleRow({ m, on, onToggle }: { m: MuscleWeek; on: boolean; onToggle: () => void }) {
  return (
    <button className={'target-row' + (on ? ' on' : '')} aria-pressed={on} onClick={onToggle}>
      <span className="target-mark">{on ? <IconCheck /> : <IconPlus />}</span>
      <span className="grow">
        <span className="spread">
          <span className="target-name">{MUSCLE_LABELS[m.id]}</span>
          <span className={'target-status ' + m.status}>
            {STATUS[m.status]}
            {m.tired && ' · tired'}
          </span>
        </span>
        <span className="spread">
          {/* the target sits at two thirds of the bar, so going over shows too */}
          <span className="target-bar" aria-hidden>
            <span className={m.status} style={{ width: `${Math.min(100, (m.ratio * 200) / 3)}%` }} />
          </span>
          <span className="target-sets">
            {fmtNum(m.sets)} of {m.target}
          </span>
        </span>
      </span>
    </button>
  );
}

/** What's behind or overworked over the last 7 days, and a workout for the muscles he picks. Built by the app alone. */
export function Target() {
  const input = usePlanInput();
  const { start, confirm } = useStartWorkout();
  const [saved, setSaved] = useDaySaved('gym-tracker:target', fresh);
  const { minutes, volume } = saved;
  const week = useMemo(() => muscleWeek(input), [input]);
  const finished = input.history.filter((w) => w.finishedAt).length;
  const suggested = suggestedPicks(week);
  const picks = saved.picks?.at === finished ? saved.picks.list : suggested;
  const opts: DailyOptions = { minutes, targets: picks, volume };
  const key = [[...picks].sort().join('+'), volume, finished].join('|');
  const plan = saved.open === key ? saved.plans[key] : undefined;
  const blocks = useMemo(
    () =>
      plan ? applySwaps(plan.fits[minutes] ?? [], plan.swaps, minutes, learn(input.history, input.routines, input.planPrefs), input) : [],
    [plan, minutes, input],
  );

  const build = () => {
    const made = (): TargetPlan => {
      const d = buildDaily(input, opts);
      return { name: d.routine.name, reason: d.reason, fits: fitAll(d.routine.blocks, minutes, input, opts), swaps: [] };
    };
    setSaved((s) => ({ ...s, open: key, plans: { ...s.plans, [key]: s.plans[key] ?? made() } }));
    window.scrollTo(0, 0);
  };
  const setVolume = (v: Volume) => setSaved((s) => ({ ...s, volume: v }));
  const toggle = (id: MuscleId) =>
    setSaved((s) => ({
      ...s,
      picks: { list: picks.includes(id) ? picks.filter((x) => x !== id) : [...picks, id], at: finished },
    }));

  const head = (
    <div className="spread title-row">
      <h1 className="page-title">Target</h1>
      <ClaudeButton />
    </div>
  );

  if (plan) {
    const go = () => {
      const w = workoutFromRoutine(asRoutine({ name: plan.name, blocks }), input.history, getExercise, new Date(), (rb) =>
        doseItems(rb, input.rehab, input.routines, getExercise),
      );
      delete w.routineId;
      start({ ...w, planned: plannedFrom('target', plan.fits[minutes] ?? [], plan.swaps) });
    };
    const trained = new Set(
      blocks.filter((b) => !b.rehabDose).flatMap((b) => b.items.flatMap((i) => getExercise(i.exerciseId)?.primary ?? [])),
    );
    const missed = picks.filter((m) => !trained.has(m)).map((m) => MUSCLE_LABELS[m].toLowerCase());
    const hasWork = blocks.some((b) => !b.rehabDose);
    return (
      <div>
        {head}
        <div className="card target-plan">
          <div className="today-name">{plan.name}</div>
          <div className="routine-meta">{plan.reason}</div>
          <TimeSeg minutes={minutes} onChange={(m) => setSaved((s) => ({ ...s, minutes: m }))} />
          {hasWork ? (
            <PlanList
              blocks={blocks}
              swaps={plan.swaps}
              input={input}
              opts={opts}
              onSwaps={(swaps) => setSaved((s) => ({ ...s, plans: { ...s.plans, [key]: { ...plan, swaps } } }))}
            />
          ) : (
            <div className="small dim daily-empty">Nothing fits those muscles. Pick others.</div>
          )}
          {hasWork && missed.length > 0 && (
            <div className="small dim">
              No exercise just for {missed.join(', ')} in {minutes} min.
            </div>
          )}
          <button className="btn btn-primary btn-block btn-lg daily-go" disabled={!hasWork} onClick={go}>
            Start {plan.name}
          </button>
          <button className="btn btn-ghost btn-block" onClick={() => setSaved((s) => ({ ...s, open: undefined }))}>
            Change muscles
          </button>
        </div>
        {confirm}
      </div>
    );
  }

  const drops = dropsTomorrow(week);
  const tired = week.filter((m) => m.tired && picks.includes(m.id)).map((m) => MUSCLE_LABELS[m.id]);
  return (
    <div>
      {head}
      <p className="dim target-intro">Sets in the last 7 days against your weekly targets. Pick what to train.</p>
      <div className="card list-card">
        {week.map((m) => (
          <MuscleRow key={m.id} m={m} on={picks.includes(m.id)} onToggle={() => toggle(m.id)} />
        ))}
      </div>
      {input.rehab && !input.rehab.done && <p className="small dim target-note">Legs wait until the hamstring rehab is done.</p>}
      {drops.length > 0 && (
        <p className="small dim target-note">
          Dropping out of the 7 days by tomorrow:{' '}
          {drops.map((m) => `${MUSCLE_LABELS[m.id].toLowerCase()} ${fmtNum(m.sets)}\u00a0→\u00a0${fmtNum(m.tomorrow)}`).join(', ')}.
        </p>
      )}

      <div className="section-title">How long and how</div>
      <div className="card target-how">
        <TimeSeg minutes={minutes} onChange={(m) => setSaved((s) => ({ ...s, minutes: m }))} />
        <div className="seg seg-2" role="radiogroup" aria-label="What the time goes to">
          {VOLUMES.map((v) => (
            <button
              key={v.id}
              role="radio"
              aria-checked={volume === v.id}
              className={'seg-btn' + (volume === v.id ? ' on' : '')}
              onClick={() => setVolume(v.id)}
            >
              {v.label}
            </button>
          ))}
        </div>
        {tired.length > 0 && <div className="small target-tired">{tired.join(' and ')} had a lot in the last 48 hours. Your call.</div>}
        <button className="btn btn-primary btn-block btn-lg" disabled={!picks.length} onClick={build}>
          {picks.length ? 'Build workout' : 'Pick a muscle'}
        </button>
        {saved.picks?.at === finished && (
          <button className="btn btn-ghost btn-block" onClick={() => setSaved((s) => ({ ...s, picks: undefined }))}>
            Back to the app’s picks
          </button>
        )}
      </div>
      {confirm}
    </div>
  );
}
