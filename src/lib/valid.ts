import type { Exercise, Routine, Workout } from '../types';

/**
 * Checks on data from outside the running app (an imported file, the data repo, the saved copy on the phone), so one
 * bad file can't crash a screen. They look only at what the code relies on, and take it or leave it: nothing is repaired.
 */

type Obj = Record<string, unknown>;

export const isObj = (x: unknown): x is Obj => !!x && typeof x === 'object' && !Array.isArray(x);
const isText = (x: unknown): x is string => typeof x === 'string' && x !== '';
const isDate = (x: unknown) => isText(x) && !Number.isNaN(Date.parse(x));
const isList = (x: unknown, each: (e: unknown) => boolean = () => true) => Array.isArray(x) && x.every(each);
/** Missing, or passes the check. */
const maybe = (x: unknown, check: (x: unknown) => boolean) => x == null || check(x);
const isNumber = (x: unknown) => typeof x === 'number';
const isString = (x: unknown) => typeof x === 'string';

const isSet = (x: unknown) => isObj(x) && [x.weight, x.reps, x.seconds, x.secondsR].every((n) => maybe(n, isNumber));

const isWorkoutItem = (x: unknown) =>
  isObj(x) &&
  isText(x.exerciseId) &&
  isList(x.sets, isSet) &&
  maybe(x.warmups, (w) => isList(w, isSet)) &&
  maybe(x.pain, isNumber) &&
  maybe(x.note, isString) &&
  maybe(x.noteThread, (t) => isList(t, isObj)) &&
  maybe(x.noteSuggestions, (s) => isList(s, isObj));

const isPlanned = (x: unknown) => isObj(x) && isList(x.blocks, (b) => isList(b, isString)) && maybe(x.swaps, (s) => isList(s, isObj));

export function isWorkout(x: unknown): x is Workout {
  return (
    isObj(x) &&
    isText(x.id) &&
    isString(x.name) &&
    isDate(x.startedAt) &&
    maybe(x.finishedAt, isDate) &&
    isList(x.blocks, (b) => isObj(b) && isList(b.items, isWorkoutItem)) &&
    maybe(x.planned, isPlanned) &&
    maybe(x.note, isString) &&
    maybe(x.noteThread, (t) => isList(t, isObj))
  );
}

export function isRoutine(x: unknown): x is Routine {
  return (
    isObj(x) &&
    isText(x.id) &&
    isString(x.name) &&
    isList(x.blocks, (b) => isObj(b) && isList(b.items, (i) => isObj(i) && isText(i.exerciseId)))
  );
}

export function isExercise(x: unknown): x is Exercise {
  return (
    isObj(x) &&
    isText(x.id) &&
    isString(x.name) &&
    ['weight', 'bodyweight', 'timed', 'machine'].includes(x.type as string) &&
    isString(x.equipment) &&
    isList(x.primary, isString) &&
    isList(x.secondary, isString) &&
    isObj(x.defaults) &&
    maybe(x.aliases, (a) => isList(a, isString))
  );
}

/** A map whose values are all objects (pinned videos, plan preferences). */
export const isKeyed = (x: unknown): x is Record<string, Obj> => isObj(x) && Object.values(x).every(isObj);
