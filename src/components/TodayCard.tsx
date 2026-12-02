import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { allExercises, getExercise } from '../data/library';
import { MODEL_LABELS, type ModelKey } from '../lib/claude';
import {
  AREAS,
  AVOID_LABELS,
  buildDaily,
  defaultMinutes,
  KITS,
  learnPace,
  planMinutes,
  TIME_CHOICES,
  type Area,
  type Avoid,
  type DailyOptions,
} from '../lib/daily';
import { asRoutine, DAILY_AI_SCHEMA, planPrompt, readDaily, tweakPrompt, type AiDaily, type RawDaily } from '../lib/dailyAi';
import { routineMap } from '../lib/muscleLoad';
import { doseItems, rehabDose, rehabState, type Dose } from '../lib/rehab';
import { workoutFromRoutine } from '../lib/workout';
import { useStore } from '../state/store';
import { aiMessage, useClaude } from '../state/useClaude';
import type { RoutineBlock, Workout } from '../types';
import { BodyMap } from './BodyMap';
import { IconSend, IconSpark } from './Icons';

/** Today's choices and Claude's answers, kept on this device until midnight so leaving Home doesn't lose them. */
interface Saved {
  day: string;
  minutes: number;
  focus?: Area;
  avoid: Avoid[];
  /** Claude's plan for the choices it was made for (`for`, see choicesKey). */
  ai?: AiDaily & { for: string; model: ModelKey };
  /** Claude's change to the plan on screen (`for` is that plan's draftKey). */
  tweak?: AiDaily & { request: string; for: string };
}

const KEY = 'gym-tracker:today';
const today = () => new Date().toLocaleDateString('en-CA');
/** Wait this long after the last chip tap before asking Claude, so tapping through chips costs one call. */
const SETTLE_MS = 900;

function load(): Saved {
  const fresh: Saved = { day: today(), minutes: defaultMinutes(), avoid: [] };
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Saved | null;
    return s && s.day === fresh.day ? { ...fresh, ...s } : fresh;
  } catch {
    return fresh;
  }
}

/** What a plan is, so a change made to an older plan isn't shown on a new one. */
const draftKey = (blocks: RoutineBlock[]) => blocks.map((b) => b.items.map((i) => i.exerciseId).join('+')).join(',');

/** The choices and the history a plan was made from: a finished workout or a new chip means a new plan. */
const choicesKey = (o: DailyOptions, finished: number) =>
  [o.minutes, o.focus ?? '', [...(o.avoid ?? [])].sort().join('+'), finished].join('|');

/** The hamstring work at the end, as it will be filled in when the workout starts. */
function DoseRow({ dose }: { dose: Dose }) {
  return (
    <li className="plan-dose">
      Hamstring rehab{dose.note && <span className="dim"> ({dose.note})</span>}
      {dose.items.map((i) => (
        <div key={i.exerciseId}>
          {getExercise(i.exerciseId)?.name ?? i.exerciseId}
          {i.sets ? <span className="dim"> · {i.sets} sets</span> : null}
        </div>
      ))}
    </li>
  );
}

function PlanList({ blocks, newIds, dose }: { blocks: RoutineBlock[]; newIds: string[]; dose: (b: RoutineBlock) => Dose }) {
  return (
    <ol className="plan daily-plan">
      {blocks.map((b, n) =>
        b.rehabDose ? (
          <DoseRow key={n} dose={dose(b)} />
        ) : (
          <li key={n} className={b.superset ? 'plan-ss' : ''}>
            {b.superset && <span className="badge badge-ss">Superset</span>}
            {b.items.map((i) => (
              <div key={i.exerciseId}>
                {getExercise(i.exerciseId)?.name ?? i.exerciseId}
                {i.sets ? <span className="dim"> · {i.sets} sets</span> : null}
                {newIds.includes(i.exerciseId) && <span className="new-tag">New</span>}
              </div>
            ))}
          </li>
        ),
      )}
    </ol>
  );
}

/**
 * Home's main card: today's workout. The app's own draft (muscle load, the last session, the exercises he does,
 * sized to his time) shows at once; with a key, Claude plans the day on the model picked in Settings and its plan
 * takes over when it arrives. Focus and avoid chips replan; ✦ lets Claude change the plan ("bench is taken").
 */
export function TodayCard({ onStart }: { onStart: (w: Workout) => void }) {
  const { state } = useStore();
  const { ask, ready } = useClaude();
  const [saved, setSaved] = useState<Saved>(load);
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
  useEffect(() => localStorage.setItem(KEY, JSON.stringify(saved)), [saved]);

  const rehab = useMemo(() => rehabState(state.history, state.routines), [state.history, state.routines]);
  const opts = useMemo<DailyOptions>(
    () => ({ minutes: saved.minutes, focus: saved.focus, avoid: saved.avoid }),
    [saved.minutes, saved.focus, saved.avoid],
  );
  const draft = useMemo(
    () => buildDaily({ history: state.history, routines: state.routines, exercises: allExercises(), lookup: getExercise, rehab }, opts),
    // allExercises() follows the custom exercises
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.history, state.routines, state.customExercises, rehab, opts],
  );
  const finished = state.history.filter((w) => w.finishedAt).length;
  const choices = choicesKey(opts, finished);
  const ai = saved.ai?.for === choices ? saved.ai : undefined;
  const base: AiDaily = ai ?? {
    name: draft.routine.name,
    reason: draft.reason,
    blocks: draft.routine.blocks,
    newIds: draft.newIds,
    dropped: [],
    minutes: draft.minutes,
  };
  const tweak = saved.tweak?.for === draftKey(base.blocks) ? saved.tweak : undefined;
  const shown = tweak ?? base;
  const short = (m: ModelKey) => MODEL_LABELS[m].split(' ')[0];

  const plan = useCallback(async () => {
    planAbort.current?.abort();
    const abort = (planAbort.current = new AbortController());
    setPlanning(true);
    setError(null);
    const doseEstimate = planMinutes(
      draft.routine.blocks.filter((b) => b.rehabDose).map((b) => ({ ...b, items: doseItems(b, rehab, state.routines, getExercise) })),
      getExercise,
    );
    try {
      const { data, model } = await ask<RawDaily>({
        prompt: planPrompt(opts, doseEstimate * learnPace(state.history, getExercise), state.history, getExercise, rehab),
        schema: DAILY_AI_SCHEMA,
        use: 'plan',
        withToday: true,
        effort: 'medium',
        signal: abort.signal,
      });
      if (abort.signal.aborted) return;
      const p = readDaily(data, { opts, history: state.history, routines: state.routines, rehab, lookup: getExercise });
      if (!p) setError({ msg: 'Claude’s plan had nothing the app could use, so this is the app’s own.', for: choices });
      else setSaved((s) => ({ ...s, ai: { ...p, for: choices, model }, tweak: undefined }));
    } catch (e) {
      if (!abort.signal.aborted) setError({ msg: aiMessage(e), for: choices });
    } finally {
      if (planAbort.current === abort) setPlanning(false);
    }
  }, [ask, opts, draft, state.history, state.routines, rehab, choices]);

  // ready on open: Claude plans once a day per set of choices; chip taps settle first so they cost one call
  const failed = error?.for === choices;
  const hasAi = !!ai;
  useEffect(() => {
    if (!ready || hasAi || failed) return;
    const t = setTimeout(() => void plan(), SETTLE_MS);
    return () => clearTimeout(t);
    // `plan` is new on every history change; the choices are what should trigger a plan
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, choices, hasAi, failed]);

  const change = (p: Partial<Saved>) => {
    planAbort.current?.abort();
    tweakAbort.current?.abort();
    setPlanning(false);
    setChanging(false);
    setError(null);
    setSaved((s) => ({ ...s, ...p, tweak: undefined }));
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
    const from = asRoutine(base);
    try {
      const { data } = await ask<RawDaily>({
        prompt: tweakPrompt(q, from, opts, getExercise, state.history),
        schema: DAILY_AI_SCHEMA,
        use: 'plan',
        withToday: true,
        signal: abort.signal,
      });
      if (abort.signal.aborted) return;
      const t = readDaily(data, {
        opts,
        history: state.history,
        routines: state.routines,
        rehab,
        lookup: getExercise,
        source: from,
        asked: true,
      });
      if (!t) setError({ msg: 'Claude’s change had nothing the app could use.', for: choices });
      else {
        setSaved((s) => ({ ...s, tweak: { ...t, request: q, for: draftKey(base.blocks) } }));
        setText('');
      }
    } catch (e) {
      if (!abort.signal.aborted) setError({ msg: aiMessage(e), for: choices });
    } finally {
      if (tweakAbort.current === abort) setChanging(false);
    }
  };

  const start = () => {
    const w = workoutFromRoutine(asRoutine(shown), state.history, getExercise, new Date(), (rb) =>
      doseItems(rb, rehab, state.routines, getExercise),
    );
    delete w.routineId;
    onStart(w);
  };

  const picked = [saved.focus && `Focus ${AVOID_LABELS[saved.focus].toLowerCase()}`, saved.avoid.length && `avoiding ${saved.avoid.length}`]
    .filter(Boolean)
    .join(' · ');
  const hasWork = shown.blocks.some((b) => !b.rehabDose);
  const notes = tweak ? tweak.dropped : ai ? ai.dropped : [];

  return (
    <div className="card today daily">
      <div className="today-label">Today</div>
      <div className="spread today-top">
        <div className="grow">
          <div className="today-name">{shown.name}</div>
          <div className="routine-meta">{shown.reason || base.reason}</div>
        </div>
        <BodyMap load={routineMap(shown.blocks, getExercise)} size="mini" />
      </div>

      {ready && (
        <div className="daily-source small" aria-live="polite">
          <IconSpark />
          {planning || (!ai && !failed) ? (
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

      <div className="seg daily-time" role="radiogroup" aria-label="Time you have">
        {TIME_CHOICES.map((m) => (
          <button
            key={m}
            role="radio"
            aria-checked={saved.minutes === m}
            className={'seg-btn' + (saved.minutes === m ? ' on' : '')}
            onClick={() => saved.minutes !== m && change({ minutes: m })}
          >
            {m} min
          </button>
        ))}
      </div>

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
        <PlanList blocks={shown.blocks} newIds={shown.newIds} dose={(b) => rehabDose(b, rehab, state.routines, getExercise)} />
      ) : (
        <div className="small dim daily-empty">Nothing fits those choices. Try avoiding less.</div>
      )}
      {notes.length > 0 && <div className="small dim daily-notes">{notes.join(' · ')}</div>}

      {tweak && (
        <div className="daily-tweaked small">
          <span>
            <IconSpark /> Changed: “{tweak.request}”
          </span>
          <button className="link-btn small" onClick={() => setSaved((s) => ({ ...s, tweak: undefined }))}>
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
        Start {shown.name}
      </button>
    </div>
  );
}
