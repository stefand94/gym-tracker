/**
 * Claude on today's workout. `planPrompt` has it plan the day from the muscle load, his history and his notes;
 * `tweakPrompt` changes the plan on screen the way Stefan asks ("bench is taken"). Code checks both answers the
 * same way: catalogue ids, rehab, today's avoid chips, a sound order, and the time.
 */

import type { Exercise, Lookup, PlanPref, Routine, RoutineBlock, Workout } from '../types';
import { routinesText } from './aiContext';
import { checkPlan, PLAN_SCHEMA, type AiPlan } from './aiValidate';
import {
  allowed,
  AREA_MUSCLES,
  AVOID_LABELS,
  DAILY_ID,
  isMainLift,
  learnPace,
  maxCore,
  planMinutes,
  recentTimes,
  REPEAT_DAYS,
  timesDone,
  type Area,
  type DailyOptions,
} from './daily';
import { fixSupersets } from './day';
import { isNever, learn } from './learn';
import { orderBlocks } from './order';
import { doseItems, type RehabState } from './rehab';

export const DAILY_AI_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['reason', 'plan'],
  properties: {
    reason: { type: 'string', description: 'One short line on why this workout today, or what you changed' },
    plan: PLAN_SCHEMA,
  },
} as const;

export interface RawDaily {
  reason: string;
  plan: AiPlan;
}

const lower = (a: keyof typeof AVOID_LABELS) => AVOID_LABELS[a].toLowerCase();

function chipsText(opts: DailyOptions): string {
  return [
    `${opts.minutes} min`,
    opts.focus ? `focus ${lower(opts.focus)}` : '',
    opts.avoid?.length ? `avoiding ${opts.avoid.map(lower).join(', ')}` : '',
  ]
    .filter(Boolean)
    .join(', ');
}

/** Block times at his real pace (see `learnPace`). */
const timeGuide = (pace: number) =>
  `a block of 3 sets takes about ${Math.round(7 * pace)} min, a superset of two about ${Math.round(10 * pace)}, a heavy barbell lift with its warm-ups about ${Math.round(11 * pace)}`;

const OFTEN = 4;

/** What he has done most lately (main lifts aside: he progresses on those) and what he hasn't for a while. */
export function varietyText(opts: DailyOptions, history: Workout[], lookup: Lookup, rehab: RehabState | null, now = new Date()): string[] {
  const dose = new Set(history.flatMap((w) => w.blocks.filter((b) => b.rehabDose).flatMap((b) => b.items.map((i) => i.exerciseId))));
  const usable = (id: string) => {
    const ex = lookup(id);
    return !!ex && allowed(ex, opts, rehab, dose);
  };
  const lately = recentTimes(history, now);
  const often = [...lately].filter(([id, n]) => n >= OFTEN && usable(id) && !isMainLift(lookup(id)!)).sort((a, b) => b[1] - a[1]);
  const rested = [...timesDone(history).keys()].filter((id) => usable(id) && !lately.has(id));
  return [
    often.length
      ? `- Done most in the last ${REPEAT_DAYS} days: ${often.map(([id, n]) => `${id} ×${n}`).join(', ')}. Rotate to another of his own exercises for the muscle when there's a good one.`
      : '',
    rested.length ? `- Not done for ${REPEAT_DAYS} days or more, good to bring back: ${rested.join(', ')}.` : '',
  ].filter(Boolean);
}

const ORDER_RULES =
  'Order: heavy compound lifts first, smaller ones after; never an isolation exercise before a compound that uses the same muscle ' +
  '(no triceps before bench or pressing, no curls before rows or pulldowns, no flyes before a press, no lateral raises before ' +
  'overhead pressing). Core last. Supersets pair exercises that share no main muscle and where neither tires the other ' +
  '(biceps with triceps, chest with rear delts); no heavy barbell lift in a superset unless time is short. ' +
  'Kit in a superset must be usable together: dumbbells, barbells, EZ bar and bodyweight with each other; a cable only with ' +
  'another exercise at the same cable station or with bodyweight; never a cable with dumbbells or a bar.';

/** Claude plans today's workout. Everything it needs is in the system context (load, history with notes, rehab). */
export function planPrompt(opts: DailyOptions, doseMinutes: number, history: Workout[], lookup: Lookup, rehab: RehabState | null): string {
  const pace = learnPace(history, lookup);
  const focus = opts.focus
    ? [`- Focus on ${lower(opts.focus)} (${AREA_MUSCLES[opts.focus as Area].join(', ')}): at least half the exercises for it.`]
    : [];
  const avoid = opts.avoid?.length ? [`- Leave out anything for or with: ${opts.avoid.map(lower).join(', ')}.`] : [];
  return [
    `Plan Stefan's workout for today (${chipsText(opts)}).`,
    '',
    'How to choose:',
    '- Train the muscles furthest below their weekly target in MUSCLE LOAD (sets done / target). A muscle with about 4 or more sets in the last 48 h rests today: no exercise with it as a main muscle, however far behind its week is.',
    `- Build it around what he does (LEARNED, HISTORY): start with one of his main lifts (bench, row, overhead press, pulldown)${opts.minutes >= 45 ? ', then a second one for other muscles' : ''}, for rested muscles, then smaller exercises from his regulars. Use his own supersets.`,
    '- Variety comes from rotating his own exercises from session to session; at most one exercise new to him, and only when it earns its place. Leave out what LEARNED says he swaps out or never wants.',
    ...varietyText(opts, history, lookup, rehab),
    ...(opts.focus === 'core' ? [] : [`- At most ${maxCore(opts.minutes)} core exercise${maxCore(opts.minutes) > 1 ? 's' : ''}.`]),
    '- Read his notes in HISTORY and act on them: pain, a weaker side (single-arm work, weaker side first), kit he disliked, what he said he wants.',
    `- ${ORDER_RULES}`,
    `- Fit ${opts.minutes} min in all: ${timeGuide(pace)}.${doseMinutes ? ` The app adds the rehab dose at the end (about ${Math.round(doseMinutes)} min): leave room for it and leave it out of plan.` : ''}`,
    '- 2–4 sets each, his usual reps (reps null for timed); weight null (the app fills in last time).',
    '- No kettlebells, sled, boxes, wall balls, medicine balls or intervals.',
    ...focus,
    ...avoid,
    '',
    'name: 1–3 words for the day, e.g. "Back + Shoulders". reason: one short line with a number from MUSCLE LOAD, e.g. "Lats at 9 of 16 this week; arms rest after Thursday".',
  ].join('\n');
}

/** Claude changes the plan on screen the way he asks. */
export function tweakPrompt(request: string, shown: Routine, opts: DailyOptions, lookup: Lookup, history: Workout[]): string {
  return [
    `Today's workout for Stefan (${chipsText(opts)}):`,
    routinesText([{ ...shown, id: 'today' }], lookup),
    '',
    `He asks: """${request.trim()}"""`,
    '',
    'Change it the way he asks and keep the rest as it is. Give the whole workout in plan, every block in order.',
    `It must still fit in ${opts.minutes} min: ${timeGuide(learnPace(history, lookup))}.`,
    ORDER_RULES,
    'Only catalogue ids; prefer his regulars (LEARNED) and exercises he has logged (HISTORY). reps null for timed exercises; weight null (the app fills in last time).',
    'Leave out the rehab dose block: the app adds it. No kettlebells, sled, boxes, wall balls or medicine balls unless he asks.',
    'reason: one short line, e.g. "Swapped bench for incline dumbbell press: bench taken".',
  ].join('\n');
}

/** A plan from Claude after the app's checks. */
export interface AiDaily {
  name: string;
  reason: string;
  blocks: RoutineBlock[];
  /** What the checks changed or left out, one line each. */
  dropped: string[];
  /** Exercises he hasn't logged before. */
  newIds: string[];
  minutes: number;
}

export interface ReadCtx {
  opts: DailyOptions;
  history: Workout[];
  routines: Routine[];
  rehab: RehabState | null;
  lookup: Lookup;
  /** For a change: the plan it was made from (keeps its rehab dose). */
  source?: Routine;
  /** A change he asked for may use kit the day's plan leaves out. */
  asked?: boolean;
  /** He asked for a superset himself: leave the pairs alone. */
  keepSupersets?: boolean;
  planPrefs?: Record<string, PlanPref>;
}

/**
 * Claude's plan, checked: `checkPlan` (ids, rehab, the dose at the end), then today's avoid chips and the kit the
 * day leaves out (unless he asked), supersets whose kit goes together, a sound order, and time: blocks come off the end until it fits. Null when nothing
 * usable is left.
 */
export function readDaily(raw: RawDaily, ctx: ReadCtx): AiDaily | null {
  const { opts, lookup, rehab } = ctx;
  const checked = checkPlan(raw.plan, { lookup, rehab, routines: ctx.routines, source: ctx.source });
  const dropped = [...checked.dropped];
  const dose = checked.blocks.filter((b) => b.rehabDose);
  const doseIds = new Set(dose.flatMap((b) => b.items.map((i) => i.exerciseId)));
  const learned = learn(ctx.history, ctx.routines, ctx.planPrefs);
  const ok = (ex: Exercise) => allowed(ex, opts, rehab, doseIds) && !isNever(learned, ex.id);
  let blocks: RoutineBlock[] = [];
  for (const b of checked.blocks.filter((x) => !x.rehabDose)) {
    const items = b.items.filter((i) => {
      const ex = lookup(i.exerciseId)!;
      if (ctx.asked || ok(ex)) return true;
      dropped.push(`Left out ${ex.name}: not for today`);
      return false;
    });
    if (items.length) blocks.push(items.length > 1 && b.superset ? { superset: true, items } : { items });
  }
  if (!ctx.keepSupersets) {
    const kit = fixSupersets(blocks, opts.minutes, learned, { ...ctx, exercises: [] });
    blocks = kit.blocks;
    dropped.push(...kit.changed);
  }
  const ordered = orderBlocks(blocks, lookup);
  blocks = ordered.blocks;
  dropped.push(...ordered.moved);
  const pace = learnPace(ctx.history, lookup);
  // timed as the dose will be filled in when the workout starts
  const doseMinutes = planMinutes(
    dose.map((b) => ({ ...b, items: doseItems(b, rehab, ctx.routines, lookup) })),
    lookup,
  );
  while (blocks.length > 2 && (planMinutes(blocks, lookup) + doseMinutes) * pace > opts.minutes + 5) {
    const last = blocks.pop()!;
    dropped.push(`Left out ${last.items.map((i) => lookup(i.exerciseId)?.name ?? i.exerciseId).join(' + ')}: over ${opts.minutes} min`);
  }
  if (!blocks.length) return null;
  const known = timesDone(ctx.history);
  const ids = blocks.flatMap((b) => b.items.map((i) => i.exerciseId));
  return {
    name: (raw.plan?.name ?? '').trim().slice(0, 40) || ctx.source?.name || 'Today',
    reason: (raw.reason ?? '').trim(),
    blocks: [...blocks, ...dose],
    dropped,
    newIds: ids.filter((id) => !known.has(id)),
    minutes: Math.round((planMinutes(blocks, lookup) + doseMinutes) * pace),
  };
}

export const asRoutine = (p: { name: string; blocks: RoutineBlock[] }): Routine => ({ id: DAILY_ID, name: p.name, blocks: p.blocks });
