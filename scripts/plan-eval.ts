/**
 * Tries the daily planner on a copy of the synced data, outside the app (used by the `plan-eval` skill).
 *
 *   npx vite-node scripts/plan-eval.ts prompt <dataDir> <outDir> [minutes] [focus] [avoid,avoid]
 *     Writes the exact system context, prompt and schema the app sends, plus the app's own draft.
 *   npx vite-node scripts/plan-eval.ts check <dataDir> <outDir> <answer.json> [minutes] [focus] [avoid,avoid]
 *     Puts an answer through the app's checks (readDaily) and prints what they changed, as JSON.
 *
 * <dataDir> is a clone of the data repo. Nothing is written outside <outDir>; never point it inside this repo.
 */
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { allExercises, getExercise, ROUTINES, setCustomExercises } from '../src/data/library';
import { LEFT_OUT, stableContext, todayContext } from '../src/lib/aiContext';
import {
  blockMinutes,
  buildDaily,
  doseFor,
  isMainLift,
  learnPace,
  type Area,
  type Avoid,
  type DailyInput,
  type DailyOptions,
} from '../src/lib/daily';
import { DAILY_AI_SCHEMA, planPrompt, readDaily, type RawDaily } from '../src/lib/dailyAi';
import { rehabState } from '../src/lib/rehab';
import { isExercise, isKeyed, isRoutine, isWorkout } from '../src/lib/valid';
import type { PlanPref, Routine, Workout } from '../src/types';

const [mode, dataDir, outDir, ...rest] = process.argv.slice(2);
if (!['prompt', 'check'].includes(mode) || !dataDir || !outDir) {
  console.error('usage: plan-eval.ts prompt|check <dataDir> <outDir> [answer.json] [minutes] [focus] [avoid,avoid]');
  process.exit(1);
}
const answerFile = mode === 'check' ? rest.shift() : undefined;
const [minutesArg, focusArg, avoidArg] = rest;
const opts: DailyOptions = {
  minutes: Number(minutesArg) || 45,
  ...(focusArg && focusArg !== '-' ? { focus: focusArg as Area } : {}),
  ...(avoidArg ? { avoid: avoidArg.split(',') as Avoid[] } : {}),
};

const readJson = (p: string): unknown => JSON.parse(readFileSync(p, 'utf8'));
const jsonFiles = (dir: string): string[] => {
  try {
    return readdirSync(dir).flatMap((f) => {
      const p = join(dir, f);
      return statSync(p).isDirectory() ? jsonFiles(p) : f.endsWith('.json') ? [p] : [];
    });
  } catch {
    return [];
  }
};
const tryRead = (p: string): unknown => {
  try {
    return readJson(p);
  } catch {
    return undefined;
  }
};

// Load the data the way the app holds it: seed routines with his synced copies on top.
const custom = tryRead(join(dataDir, 'exercises/custom.json'));
if (Array.isArray(custom)) setCustomExercises(custom.filter(isExercise));
const history = jsonFiles(join(dataDir, 'workouts'))
  .map(tryRead)
  .filter(isWorkout)
  .filter((w: Workout) => w.finishedAt)
  .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
const routines = new Map<string, Routine>(ROUTINES.map((r) => [r.id, r]));
for (const r of jsonFiles(join(dataDir, 'routines')).map(tryRead).filter(isRoutine)) routines.set(r.id, r);
const prefsRaw = tryRead(join(dataDir, 'exercises/plan-prefs.json'));
const planPrefs: Record<string, PlanPref> = Object.fromEntries(
  Object.entries(isKeyed(prefsRaw) ? prefsRaw : {}).filter(([, p]) => ['more', 'less', 'never', 'auto'].includes(p.plan as string)),
) as unknown as Record<string, PlanPref>;

const allRoutines = [...routines.values()];
const rehab = rehabState(history, allRoutines);
const input: DailyInput = { history, routines: allRoutines, exercises: allExercises(), lookup: getExercise, rehab, planPrefs };
const name = (id: string) => getExercise(id)?.name ?? id;
mkdirSync(outDir, { recursive: true });

if (mode === 'prompt') {
  const dose = doseFor(input).filled;
  const pace = learnPace(history, getExercise);
  const system = [
    stableContext(allExercises()),
    todayContext({ history, routines: allRoutines, rehab, lookup: getExercise, planPrefs }),
  ].join('\n\n');
  const prompt = planPrompt(opts, dose ? blockMinutes(dose, getExercise) * pace : 0, history, getExercise, rehab);
  const draft = buildDaily(input, opts);
  writeFileSync(join(outDir, 'system.txt'), system);
  writeFileSync(join(outDir, 'prompt.txt'), prompt);
  writeFileSync(join(outDir, 'schema.json'), JSON.stringify(DAILY_AI_SCHEMA, null, 2));
  writeFileSync(
    join(outDir, 'draft.json'),
    JSON.stringify(
      {
        name: draft.routine.name,
        reason: draft.reason,
        minutes: draft.minutes,
        blocks: draft.routine.blocks.map((b) => b.items.map((i) => name(i.exerciseId))),
      },
      null,
      2,
    ),
  );
  console.log(JSON.stringify({ workouts: history.length, last: history[0]?.startedAt, rehab: rehab ? 'on' : 'off', opts, outDir }));
} else {
  const raw = readJson(answerFile!) as RawDaily;
  const out = readDaily(raw, { opts, history, routines: allRoutines, rehab, lookup: getExercise, planPrefs });
  const asked = (raw.plan?.blocks ?? []).flatMap((b) => b.items.map((i) => i.exerciseId));
  const lastIds = new Set(history.slice(0, 2).flatMap((w) => w.blocks.flatMap((b) => b.items.map((i) => i.exerciseId))));
  const kept = out ? out.blocks.filter((b) => !b.rehabDose) : [];
  const first = kept[0]?.items[0] && getExercise(kept[0].items[0].exerciseId);
  console.log(
    JSON.stringify(
      {
        name: out?.name ?? null,
        reason: out?.reason ?? raw.reason,
        minutes: out?.minutes ?? null,
        blocks: out ? out.blocks.map((b) => (b.rehabDose ? '[rehab dose]' : b.items.map((i) => name(i.exerciseId)).join(' + '))) : [],
        appChanged: out?.dropped ?? ['nothing usable: the app falls back to its own draft'],
        unknownIds: asked.filter((id) => !getExercise(id)),
        leftOutAsked: asked.filter((id) => LEFT_OUT.includes(id)).map(name),
        newToHim: (out?.newIds ?? []).map(name),
        startsWithMainLift: first ? isMainLift(first) : false,
        sameAsLastTwoSessions: asked.filter((id) => lastIds.has(id)).map(name),
      },
      null,
      2,
    ),
  );
}
