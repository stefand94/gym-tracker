import type { MuscleId } from './data/muscles';

export type ExerciseType = 'weight' | 'bodyweight' | 'timed' | 'machine';

export interface ExerciseDefaults {
  sets: number;
  reps?: number;
  seconds?: number;
  weight?: number;
}

/** A short written guide: 3–4 steps and the most common mistake. */
export interface HowTo {
  steps: string[];
  mistake?: string;
}

export interface Exercise {
  id: string;
  name: string;
  type: ExerciseType;
  equipment: string;
  /** How the weight is entered, shown as a hint next to the weight field. */
  weightNote?: string;
  /** Short coaching cue shown on the exercise card, e.g. "lower over 4–5 s". */
  cue?: string;
  primary: MuscleId[];
  secondary: MuscleId[];
  defaults: ExerciseDefaults;
  /** Written guide for custom exercises (bundled ones are in data/howto.json). */
  howto?: HowTo;
  /** A specific video to show instead of a YouTube search. */
  video?: string;
  /** Other names people search for, e.g. "lying triceps extension". */
  aliases?: string[];
  /** Heavy barbell lift: a workout adds ramp-up sets (bar, ~50%, ~75%) before the working sets. */
  warmup?: boolean;
  /** Timed intervals (walk–jog): in a superset, each one's timer starts the moment the one before ends. */
  intervals?: boolean;
  /** Done one side at a time (side plank): each set logs left and right seconds apart (`seconds`, `secondsR`). */
  sides?: boolean;
  /** Created in the app (lives in the data repo's exercises/custom.json). */
  custom?: boolean;
  /** A custom exercise whose muscles/type Claude has checked. */
  reviewed?: boolean;
  updatedAt?: string;
}

export interface RoutineItem {
  exerciseId: string;
  sets?: number;
  reps?: number;
  seconds?: number;
  weight?: number;
  /** Ask for a 0–10 pain score on this exercise (rehab work). */
  trackPain?: boolean;
  /** Machine / cable station to use, e.g. "Upstairs 1". */
  station?: string;
}

export type RehabArea = 'hamstring';

export interface RoutineBlock {
  superset?: boolean;
  /** A rehab "daily dose": swapped for the current phase's dose when the workout starts. */
  rehabDose?: RehabArea;
  items: RoutineItem[];
}

export interface Routine {
  id: string;
  name: string;
  description?: string;
  /** No longer used (Home suggests from muscle load instead); kept so old data still type-checks. */
  days?: string[];
  /** Marks a rehab phase routine. */
  rehab?: { area: RehabArea; phase: number };
  blocks: RoutineBlock[];
  /** ISO time of the last edit; the newer copy wins when syncing. */
  updatedAt?: string;
  /** Deleted routines are kept (and synced) as archived so they don't come back. */
  archived?: boolean;
}

export interface SetEntry {
  weight?: number;
  reps?: number;
  /** Timed sets: seconds held (the left side, on an exercise with `sides`). */
  seconds?: number;
  /** The right side's seconds, on an exercise with `sides`. */
  secondsR?: number;
  done: boolean;
  /** When it was ticked (ISO time), so time estimates can learn the real pace. Not on sets ticked before v1.2. */
  at?: string;
}

export type ItemStatus = 'pending' | 'done' | 'skipped';

export interface WorkoutItem {
  id: string;
  exerciseId: string;
  status: ItemStatus;
  sets: SetEntry[];
  trackPain?: boolean;
  /** 0–10 pain during this exercise. */
  pain?: number;
  /** Machine / cable station it was done on, e.g. "Upstairs 1" (weights differ between stations). */
  station?: string;
  /** Ramp-up sets before the working sets. They don't count anywhere: not in muscle load, progress, records or pre-fill. */
  warmups?: SetEntry[];
  /** kg added to last time's weight because every set hit the target reps (negative on assisted machines: less help). */
  goUp?: number;
  /** No progress lately (see lib/stall.ts): a tag with fixes, until one is picked or it's dismissed. */
  stall?: Stall;
  /** A stall fix picked this session: 'reset' (weight down about 10%) or 'reps' (new sets × reps). Stall detection counts from here. */
  stallFix?: 'reset' | 'reps';
  /** Free-text note (typed or dictated), e.g. "left shoulder clicked on the last set": all of Stefan's messages, one per line. */
  note?: string;
  /** The note as a chat, oldest first: Stefan's messages and Claude's replies (`note` is kept in step with it). */
  noteThread?: NoteMessage[];
  /** Changes Claude read out of the note, waiting for a tap (accepted ones are applied and removed). */
  noteSuggestions?: NoteSuggestion[];
}

/**
 * Why an exercise looks stuck: 'flat' = the last `sessions` sessions didn't beat the best before them; 'missed' = reps
 * below the target `sessions` sessions running at the same `weight`. `target` is the reps it was aiming for.
 */
export interface Stall {
  kind: 'flat' | 'missed';
  sessions: number;
  weight?: number;
  target?: number;
}

/** One message in a note thread. A Claude message with empty text means "read, nothing to say". */
export interface NoteMessage {
  from: 'me' | 'claude';
  text: string;
  at: string;
}

/** One change Claude read out of a note. */
export type NoteSuggestion =
  | { kind: 'pain'; pain: number; label: string }
  | { kind: 'station'; station: string; label: string }
  | { kind: 'sets'; sets: { weight?: number; reps?: number; seconds?: number }[]; label: string }
  | { kind: 'swap'; exerciseId: string; label: string };

export interface WorkoutBlock {
  id: string;
  superset: boolean;
  items: WorkoutItem[];
  /** Came from a routine's rehab dose block (so "update routine" keeps it a dose block). */
  rehabDose?: RehabArea;
}

/** Why an exercise was swapped out before starting; "taken" doesn't count against it. */
export type SwapReason = 'taken' | 'today' | 'dislike';

/** One swap made on a plan before starting it. */
export interface PlanSwap {
  from: string;
  to: string;
  why?: SwapReason;
}

/** The plan a workout was started from, before any swaps, so the app can learn from what was changed (lib/learn.ts). */
export interface PlannedWorkout {
  /** Where the plan came from: Claude, the app's draft on Home, or the Target tab. */
  by: 'claude' | 'app' | 'target';
  /** Exercise ids block by block, the rehab dose left out. */
  blocks: string[][];
  swaps?: PlanSwap[];
}

/** Stefan's own correction to what the app learned, for an exercise id or a pair ("a|b"). */
export interface PlanPref {
  /** 'auto' = no correction (kept so taking one back syncs). */
  plan: 'more' | 'less' | 'never' | 'auto';
  updatedAt: string;
}

export interface Workout {
  id: string;
  routineId?: string;
  name: string;
  startedAt: string;
  finishedAt?: string;
  blocks: WorkoutBlock[];
  /** Set when it was started from a plan (Today or Target). */
  planned?: PlannedWorkout;
  /** 0–10 pain the morning after (rehab check-in); null = dismissed without answering. */
  nextDayPain?: number | null;
  /** Free-text note about the whole session: all its messages, one per line. */
  note?: string;
  /** The session note's messages, oldest first. */
  noteThread?: NoteMessage[];
}

/** Finds an exercise by id (bundled or custom). */
export type Lookup = (id: string) => Exercise | undefined;
