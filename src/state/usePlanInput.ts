import { useMemo } from 'react';
import { allExercises, getExercise } from '../data/library';
import type { DailyInput } from '../lib/daily';
import { rehabState } from '../lib/rehab';
import { useStore } from './store';

/** What every plan is made from: history, routines, exercises, the rehab and his corrections. */
export function usePlanInput(): DailyInput {
  const { history, routines, customExercises, planPrefs } = useStore().state;
  return useMemo(
    () => ({ history, routines, exercises: allExercises(), lookup: getExercise, rehab: rehabState(history, routines), planPrefs }),
    // allExercises() follows the custom exercises
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [history, routines, customExercises, planPrefs],
  );
}
