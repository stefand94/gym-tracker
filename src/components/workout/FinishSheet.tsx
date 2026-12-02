import { useState } from 'react';
import { getExercise } from '../../data/library';
import { missingPain, setPain, workoutProgress } from '../../lib/workout';
import type { Workout } from '../../types';
import { PainStrip } from '../PainStrip';
import { Sheet } from '../Sheet';
import type { Update } from './shared';

/** Asked before finishing: what's left out, and a pain score for tracked exercises that don't have one yet. */
export function FinishSheet({ w, update, onFinish, onClose }: { w: Workout; update: Update; onFinish: () => void; onClose: () => void }) {
  // fixed when it opens, so a strip doesn't vanish the moment it's answered
  const [asked] = useState(() => new Set(missingPain(w).map((i) => i.id)));
  const items = w.blocks.flatMap((b) => b.items).filter((i) => asked.has(i.id));
  const { done, total } = workoutProgress(w);
  const left = total - done;
  return (
    <Sheet title="Finish workout?" onClose={onClose}>
      <div className="stack">
        {left > 0 && (
          <p className="dim finish-text">
            {left} set{left === 1 ? '' : 's'} not ticked will be left out.
          </p>
        )}
        {items.length > 0 && (
          <>
            <p className="dim finish-text">No pain score yet. Rehab only counts towards the next phase with one.</p>
            {items.map((i) => (
              <PainStrip
                key={i.id}
                label={getExercise(i.exerciseId)?.name ?? i.exerciseId}
                value={i.pain}
                onChange={(v) => update((x) => setPain(x, i.id, v))}
              />
            ))}
          </>
        )}
        <button className="btn btn-block btn-lg btn-primary" onClick={onFinish}>
          Finish and save
        </button>
        <button className="btn btn-block btn-lg" onClick={onClose}>
          Keep going
        </button>
      </div>
    </Sheet>
  );
}
