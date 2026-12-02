import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getExercise } from '../data/library';
import { MODEL_LABELS, type ModelKey } from '../lib/claude';
import {
  AREAS,
  AVOID_LABELS,
  blockMinutes,
  buildDaily,
  defaultMinutes,
  doseFor,
  KITS,
  learnPace,
  type Area,
  type Avoid,
  type DailyOptions,
} from '../lib/daily';
import { asRoutine, DAILY_AI_SCHEMA, planPrompt, readDaily, tweakPrompt, type RawDaily } from '../lib/dailyAi';
import { applySwaps, fitAll, plannedFrom, type Fits } from '../lib/day';
import { learn } from '../lib/learn';
import { routineMap } from '../lib/muscleLoad';
import { doseItems } from '../lib/rehab';
import { workoutFromRoutine } from '../lib/workout';
import { useStore } from '../state/store';
import { aiMessage, useClaude } from '../state/useClaude';
import { useDaySaved } from '../state/useDaySaved';
import { usePlanInput } from '../state/usePlanInput';
import type { PlanSwap, Workout } from '../types';
import { BodyMap } from './BodyMap';
import { IconSend, IconSpark } from './Icons';
import { PlanList, TimeSeg } from './PlanList';

/** A plan at every length (see `fitAll`), kept as it was made: switching length and back never changes it. */
interface Made {
  name: string;
  reason: string;
  fits: Fits;
  /** What the checks changed on Claude's plan. */
  dropped?: string[];
}

/** The day's plan for one set of focus and avoid chips. */
interface DayPlan {
  draft: Made;
  ai?: Made & { model: ModelKey };
  /** Claude's change to the plan, and the swaps made before it (they're in it; Undo brings them back). */
  tweak?: Made & { request: string; before: PlanSwap[] };
  swaps: PlanSwap[];
}

/** Today's choices and plans, kept on this device until midnight so leaving Home doesn't lose them. */
interface Saved {
  minutes: number;
  focus?: Area;
  avoid: Avoid[];
  plans: Record<string, DayPlan>;
}

const KEY = 'gym-tracker:today';
/** Wait this long after the last chip tap before asking Claude, so tapping through chips costs one call. */
const SETTLE_MS = 900;

const fresh = (): Saved => ({ minutes: defaultMinutes(), avoid: [], plans: {} });

/** What a plan belongs to: the chips and the history it was made from. Not the minutes: one plan per day, at any length. */
const choicesKey = (o: DailyOptions, finished: number) => [o.focus ?? '', [...(o.avoid ?? [])].sort().join('+'), finished].join('|');

/**
 * Home's main card: today's workout. The app's own draft shows at once; with a key, Claude plans the day on the model
 * picked in Settings and its plan takes over when it arrives. The minutes only add to the plan or trim it. Focus and
 * avoid chips replan; tapping an exercise swaps it; ✦ lets Claude change the plan ("bench is taken").
 */
export function TodayCard({ onStart }: { onStart: (w: Workout) => void }) {
  const { state } = useStore();
  const { ask, ready } = useClaude();
  const input = usePlanInput();
  const { rehab } = input;
  const [saved, setSaved] = useDaySaved(KEY, fresh);
  const [more, setMore] = useState(!!saved.focus || saved.avoid.length > 0);
  const [text, setText] = useState('');
  const [planning, setPlanning] = useState(false);
  const [changing, setChanging] = useState(false);
  const [error, setError] = useState<{ msg: string; for: string } | null>(null);
  const planAbort = useRef<AbortController | null>(null);
  const tweakAbort = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      planAbort.current?.abort();
      tweakAbort.current?.abort();
    },
    [],
  );

  const { minutes } = saved;
  const opts = useMemo<DailyOptions>(() => ({ minutes, focus: saved.focus, avoid: saved.avoid }), [minutes, saved.focus, saved.avoid]);
  const finished = state.history.filter((w) => w.finishedAt).length;
  const choices = choicesKey(opts, finished);
  const kept = saved.plans[choices];
  /** The draft is made once per set of chips and then kept, so it doesn't drift during the day. */
  const day = useMemo<DayPlan>(() => {
    if (kept) return kept;
    const base = { ...opts, minutes: defaultMinutes() };
    const d = buildDaily(input, base);
    return { draft: { name: d.routine.name, reason: d.reason, fits: fitAll(d.routine.blocks, base.minutes, input, base) }, swaps: [] };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kept, choices]);
  useEffect(() => {
    if (!kept) setSaved((s) => (s.plans[choices] ? s : { ...s, plans: { ...s.plans, [choices]: day } }));
  }, [kept, choices, day, setSaved]);
  const setDay = useCallback(
    (p: Partial<DayPlan>) => setSaved((s) => ({ ...s, plans: { ...s.plans, [choices]: { ...(s.plans[choices] ?? day), ...p } } })),
    [choices, day, setSaved],
  );

  const { ai, tweak, swaps } = day;
  const made: Made = tweak ?? ai ?? day.draft;
  const planned = useMemo(() => made.fits[minutes] ?? [], [made, minutes]);
  const blocks = useMemo(
    () => applySwaps(planned, swaps, minutes, learn(state.history, state.routines, state.planPrefs), input),
    [planned, swaps, minutes, state.history, state.routines, state.planPrefs, input],
  );
  const short = (m: ModelKey) => MODEL_LABELS[m].split(' ')[0];

  const plan = useCallback(async () => {
    planAbort.current?.abort();
    const abort = (planAbort.current = new AbortController());
    setPlanning(true);
    setError(null);
    const dose = doseFor(input).filled;
    const pace = learnPace(input.history, getExercise);
    try {
      const { data, model } = await ask<RawDaily>({
        prompt: planPrompt(opts, dose ? blockMinutes(dose, getExercise) * pace : 0, input.history, getExercise, rehab),
        schema: DAILY_AI_SCHEMA,
        use: 'plan',
        withToday: true,
        effort: 'medium',
        signal: abort.signal,
      });
      if (abort.signal.aborted) return;
      const p = readDaily(data, { ...input, opts });
      if (!p) setError({ msg: 'Claude’s plan had nothing the app could use, so this is the app’s own.', for: choices });
      else {
        const fits = fitAll(p.blocks, opts.minutes, input, opts);
        setDay({ ai: { name: p.name, reason: p.reason, dropped: p.dropped, fits, model }, tweak: undefined, swaps: [] });
      }
    } catch (e) {
      if (!abort.signal.aborted) setError({ msg: aiMessage(e), for: choices });
    } finally {
      if (planAbort.current === abort) setPlanning(false);
    }
  }, [ask, opts, input, rehab, choices, setDay]);

  // ready on open: Claude plans once a day per set of chips; taps settle first so they cost one call. Anything already
  // changed on the draft (a swap) is kept: then he asks for a plan himself.
  const failed = error?.for === choices;
  const touched = !!ai || !!tweak || swaps.length > 0;
  useEffect(() => {
    if (!ready || touched || failed) return;
    const t = setTimeout(() => void plan(), SETTLE_MS);
    return () => clearTimeout(t);
    // `plan` is new on every history change; the choices are what should trigger a plan
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, choices, minutes, touched, failed]);

  const stop = () => {
    planAbort.current?.abort();
    tweakAbort.current?.abort();
    setPlanning(false);
    setChanging(false);
    setError(null);
  };
  const change = (p: Partial<Saved>) => {
    stop();
    setSaved((s) => ({ ...s, ...p }));
  };
  const onSwaps = (next: PlanSwap[]) => {
    stop();
    setDay({ swaps: next });
  };
  const legsOk = !rehab || rehab.done;
  const areas = AREAS.filter((a) => a !== 'legs' || legsOk);
  const toggleAvoid = (a: Avoid) => change({ avoid: saved.avoid.includes(a) ? saved.avoid.filter((x) => x !== a) : [...saved.avoid, a] });

  const send = async () => {
    const q = text.trim();
    if (!q || changing) return;
    setChanging(true);
    setError(null);
    tweakAbort.current?.abort();
    const abort = (tweakAbort.current = new AbortController());
    const from = asRoutine({ name: made.name, blocks });
    try {
      const { data } = await ask<RawDaily>({
        prompt: tweakPrompt(q, from, opts, getExercise, state.history),
        schema: DAILY_AI_SCHEMA,
        use: 'plan',
        withToday: true,
        signal: abort.signal,
      });
      if (abort.signal.aborted) return;
      const t = readDaily(data, { ...input, opts, source: from, asked: true, keepSupersets: /super\s?-?set/i.test(q) });
      if (!t) setError({ msg: 'Claude’s change had nothing the app could use.', for: choices });
      else {
        // what the change took out stays out of the longer versions too
        const has = new Set(t.blocks.flatMap((b) => b.items.map((i) => i.exerciseId)));
        const gone = new Set(blocks.flatMap((b) => b.items.map((i) => i.exerciseId)).filter((id) => !has.has(id)));
        const fits = fitAll(t.blocks, minutes, { ...input, exercises: input.exercises.filter((e) => !gone.has(e.id)) }, opts);
        const before = [...(tweak?.before ?? []), ...swaps];
        setDay({ tweak: { name: t.name, reason: t.reason, dropped: t.dropped, fits, request: q, before }, swaps: [] });
        setText('');
      }
    } catch (e) {
      if (!abort.signal.aborted) setError({ msg: aiMessage(e), for: choices });
    } finally {
      if (tweakAbort.current === abort) setChanging(false);
    }
  };

  const start = () => {
    const w = workoutFromRoutine(asRoutine({ name: made.name, blocks }), state.history, getExercise, new Date(), (rb) =>
      doseItems(rb, rehab, state.routines, getExercise),
    );
    delete w.routineId;
    onStart({ ...w, planned: plannedFrom(made === day.draft ? 'app' : 'claude', planned, [...(tweak?.before ?? []), ...swaps]) });
  };

  const picked = [saved.focus && `Focus ${AVOID_LABELS[saved.focus].toLowerCase()}`, saved.avoid.length && `avoiding ${saved.avoid.length}`]
    .filter(Boolean)
    .join(' · ');
  const hasWork = blocks.some((b) => !b.rehabDose);
  const notes = made.dropped ?? [];

  return (
    <div className="card today daily">
      <div className="today-label">Today</div>
      <div className="spread today-top">
        <div className="grow">
          <div className="today-name">{made.name}</div>
          <div className="routine-meta">{made.reason || (ai ?? day.draft).reason}</div>
        </div>
        <BodyMap load={routineMap(blocks, getExercise)} size="mini" />
      </div>

      {ready && (
        <div className="daily-source small" aria-live="polite">
          <IconSpark />
          {planning || (!touched && !failed) ? (
            <span className="dim grow">{short(state.ai.planModel)} is planning your day. The app’s quick draft is below until then.</span>
          ) : ai ? (
            <>
              <span className="dim grow">Planned by {short(ai.model)}</span>
              <button className="link-btn small" onClick={() => void plan()}>
                Plan again
              </button>
            </>
          ) : (
            <>
              <span className="dim grow">The app’s quick draft</span>
              <button className="link-btn small" onClick={() => void plan()}>
                Ask {short(state.ai.planModel)} to plan
              </button>
            </>
          )}
        </div>
      )}

      <TimeSeg minutes={minutes} onChange={(m) => change({ minutes: m })} />

      <button className="link-btn small daily-more" aria-expanded={more} onClick={() => setMore((o) => !o)}>
        {more ? 'Hide focus and avoid' : picked || 'Focus or avoid something'}
      </button>
      {more && (
        <div className="daily-filters">
          <div className="daily-label">Focus</div>
          <div className="chips">
            <button className={'chip' + (!saved.focus ? ' on' : '')} onClick={() => saved.focus && change({ focus: undefined })}>
              Any
            </button>
            {areas.map((a) => (
              <button
                key={a}
                className={'chip' + (saved.focus === a ? ' on' : '')}
                onClick={() => saved.focus !== a && change({ focus: a })}
              >
                {AVOID_LABELS[a]}
              </button>
            ))}
          </div>
          <div className="daily-label">Avoid today</div>
          <div className="chips">
            {[...areas.filter((a) => a !== saved.focus), ...KITS].map((a) => (
              <button
                key={a}
                aria-pressed={saved.avoid.includes(a)}
                className={'chip' + (saved.avoid.includes(a) ? ' on' : '')}
                onClick={() => toggleAvoid(a)}
              >
                {AVOID_LABELS[a]}
              </button>
            ))}
          </div>
        </div>
      )}

      {hasWork ? (
        <PlanList blocks={blocks} swaps={swaps} input={input} opts={opts} onSwaps={onSwaps} />
      ) : (
        <div className="small dim daily-empty">Nothing fits those choices. Try avoiding less.</div>
      )}
      {notes.length > 0 && <div className="small dim daily-notes">{notes.join(' · ')}</div>}

      {tweak && (
        <div className="daily-tweaked small">
          <span>
            <IconSpark /> Changed: “{tweak.request}”
          </span>
          <button className="link-btn small" onClick={() => setDay({ tweak: undefined, swaps: tweak.before })}>
            Undo change
          </button>
        </div>
      )}

      {ready && (
        <form
          className="daily-ask"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <IconSpark />
          <input
            className="input"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={changing ? 'Claude is changing it…' : 'Change it: “bench is taken”'}
            disabled={changing}
            enterKeyHint="send"
            aria-label="Ask Claude to change today’s workout"
          />
          <button className="icon-btn" type="submit" disabled={changing || !text.trim()} aria-label="Send">
            <IconSend />
          </button>
        </form>
      )}
      {error && error.for === choices && <div className="error-text small">{error.msg}</div>}

      <button className="btn btn-primary btn-block btn-lg daily-go" onClick={start} disabled={!hasWork || changing}>
        Start {made.name}
      </button>
    </div>
  );
}
