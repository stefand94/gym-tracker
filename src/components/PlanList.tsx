import { useState } from 'react';
import { getExercise } from '../data/library';
import { MUSCLE_LABELS } from '../data/muscles';
import { addSwap, alternatives, newIn } from '../lib/day';
import { TIME_CHOICES, type DailyInput, type DailyOptions } from '../lib/daily';
import { rehabDose, type Dose } from '../lib/rehab';
import { useStore } from '../state/store';
import type { Exercise, PlanSwap, RoutineBlock, SwapReason } from '../types';
import { ExercisePicker } from './ExercisePicker';
import { IconSwap } from './Icons';
import { Sheet } from './Sheet';

const nameOf = (id: string) => getExercise(id)?.name ?? id;

/** The hamstring work at the end, as it will be filled in when the workout starts. */
function DoseRow({ dose }: { dose: Dose }) {
  return (
    <li className="plan-dose">
      Hamstring rehab{dose.note && <span className="dim"> ({dose.note})</span>}
      {dose.items.map((i) => (
        <div key={i.exerciseId}>
          {nameOf(i.exerciseId)}
          {i.sets ? <span className="dim"> · {i.sets} sets</span> : null}
        </div>
      ))}
    </li>
  );
}

const REASONS: { why: SwapReason; label: string }[] = [
  { why: 'taken', label: 'Taken' },
  { why: 'today', label: 'Not today' },
  { why: 'dislike', label: "Don't like it" },
];

const REASON_NOTE: Record<SwapReason, string> = {
  taken: "Doesn't count against it.",
  today: 'Counts a little against it.',
  dislike: "It won't be planned again. Settings can undo that.",
};

/** Three exercises to do instead, with an optional reason the app learns from. */
function SwapSheet({
  id,
  original,
  options,
  inPlan,
  onPick,
  onClose,
}: {
  id: string;
  /** What was planned here, when it was swapped already. */
  original?: string;
  options: Exercise[];
  inPlan: string[];
  onPick: (to: string, why?: SwapReason) => void;
  onClose: () => void;
}) {
  const [why, setWhy] = useState<SwapReason>();
  const [more, setMore] = useState(false);
  const [there, setThere] = useState<Exercise | null>(null);
  const ex = getExercise(id);
  if (more)
    return (
      <ExercisePicker
        title={`Instead of ${nameOf(id)}`}
        similarTo={ex}
        onClose={onClose}
        onPick={(e) => {
          if (!inPlan.includes(e.id)) return onPick(e.id, why);
          setThere(e);
          setMore(false);
        }}
      />
    );
  return (
    <Sheet title={`Swap ${nameOf(id)}`} onClose={onClose}>
      <div className="daily-label">Why? (optional)</div>
      <div className="chips">
        {REASONS.map((r) => (
          <button
            key={r.why}
            aria-pressed={why === r.why}
            className={'chip' + (why === r.why ? ' on' : '')}
            onClick={() => setWhy(why === r.why ? undefined : r.why)}
          >
            {r.label}
          </button>
        ))}
      </div>
      <p className="small dim swap-note">{why ? REASON_NOTE[why] : 'The app learns from your swaps.'}</p>
      {original && (
        <button className="menu-item two-line" onClick={() => onPick(original)}>
          Back to {nameOf(original)}
          <span className="menu-sub">What was planned</span>
        </button>
      )}
      {options.map((e) => (
        <button key={e.id} className="menu-item two-line" onClick={() => onPick(e.id, why)}>
          {e.name}
          <span className="menu-sub">{[e.equipment, e.primary.map((m) => MUSCLE_LABELS[m]).join(', ')].join(' · ')}</span>
        </button>
      ))}
      <button className="menu-item" onClick={() => setMore(true)}>
        Something else…
      </button>
      {there && <p className="small error-text">{there.name} is already in this workout.</p>}
    </Sheet>
  );
}

/** A plan before it's started. Tap an exercise to swap it: no typing, no Claude. */
export function PlanList({
  blocks,
  swaps,
  input,
  opts,
  onSwaps,
}: {
  /** With the swaps in place. */
  blocks: RoutineBlock[];
  swaps: PlanSwap[];
  input: DailyInput;
  opts: DailyOptions;
  onSwaps: (swaps: PlanSwap[]) => void;
}) {
  const { dispatch } = useStore();
  const [open, setOpen] = useState<string | null>(null);
  const fresh = newIn(blocks, input.history);
  const dose = (b: RoutineBlock) => rehabDose(b, input.rehab, input.routines, getExercise);
  const inPlan = blocks.flatMap((b) => (b.rehabDose ? dose(b).items : b.items).map((i) => i.exerciseId));
  const ex = open ? getExercise(open) : undefined;
  const origin = (id: string) => swaps.find((s) => s.to === id)?.from;
  return (
    <>
      <ol className="plan daily-plan">
        {blocks.map((b, n) =>
          b.rehabDose ? (
            <DoseRow key={n} dose={dose(b)} />
          ) : (
            <li key={n} className={'plan-tap' + (b.superset ? ' plan-ss' : '')}>
              {b.superset && <span className="badge badge-ss">Superset</span>}
              {b.items.map((i) => (
                <button key={i.exerciseId} className="plan-row" aria-haspopup="dialog" onClick={() => setOpen(i.exerciseId)}>
                  <span className="grow">
                    {nameOf(i.exerciseId)}
                    {i.sets ? <span className="dim"> · {i.sets} sets</span> : null}
                    {fresh.includes(i.exerciseId) && <span className="new-tag">New</span>}
                    {origin(i.exerciseId) && <span className="plan-was">instead of {nameOf(origin(i.exerciseId)!)}</span>}
                  </span>
                  <span role="img" aria-label="Swap" className="plan-swap">
                    <IconSwap />
                  </span>
                </button>
              ))}
            </li>
          ),
        )}
      </ol>
      {ex && (
        <SwapSheet
          id={ex.id}
          original={origin(ex.id)}
          inPlan={inPlan}
          options={alternatives(ex, [...inPlan, ...swaps.map((s) => s.from)], input, opts)}
          onClose={() => setOpen(null)}
          onPick={(to, why) => {
            setOpen(null);
            // going back to something he said he didn't like takes that back
            if (swaps.some((s) => s.from === to && s.why === 'dislike'))
              dispatch({ type: 'planPref', key: to, plan: 'auto', now: new Date().toISOString() });
            if (why === 'dislike') dispatch({ type: 'planPref', key: ex.id, plan: 'never', now: new Date().toISOString() });
            onSwaps(addSwap(swaps, ex.id, to, why));
          }}
        />
      )}
    </>
  );
}

/** The minutes he has: a plan gets longer or shorter with it, never different. */
export function TimeSeg({ minutes, onChange }: { minutes: number; onChange: (m: number) => void }) {
  return (
    <div className="seg daily-time" role="radiogroup" aria-label="Time you have">
      {TIME_CHOICES.map((m) => (
        <button
          key={m}
          role="radio"
          aria-checked={minutes === m}
          className={'seg-btn' + (minutes === m ? ' on' : '')}
          onClick={() => minutes !== m && onChange(m)}
        >
          {m} min
        </button>
      ))}
    </div>
  );
}
