import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStore } from '../state/store';
import type { Workout } from '../types';
import { ConfirmSheet } from './Sheet';

/** Starts a workout and opens it, asking first when another one is in progress. Render `confirm` on the screen. */
export function useStartWorkout(): { start: (w: Workout) => void; confirm: ReactNode } {
  const { state, dispatch } = useStore();
  const nav = useNavigate();
  const [pending, setPending] = useState<Workout | null>(null);
  const begin = (w: Workout) => {
    dispatch({ type: 'start', workout: w });
    nav('/workout');
  };
  const confirm = pending && (
    <ConfirmSheet
      title="Start a new workout?"
      body={`${state.active?.name ?? 'Your workout'} is still in progress. Starting ${pending.name} discards it.`}
      confirmLabel={`Discard and start ${pending.name}`}
      danger
      onConfirm={() => {
        setPending(null);
        begin(pending);
      }}
      onClose={() => setPending(null)}
    />
  );
  return { start: (w) => (state.active ? setPending(w) : begin(w)), confirm };
}
