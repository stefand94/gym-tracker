/**
 * Claude on today's workout. `planPrompt` has it plan the day from the muscle load, his history and his notes;
 * `tweakPrompt` changes the plan on screen the way Stefan asks ("bench is taken"). Code checks both answers the
 * same way: catalogue ids, rehab, today's avoid chips, a sound order, and the time.
 */

import type { Exercise, Lookup, Routine, RoutineBlock, Workout } from '../types';
import { routinesText } from './aiContext';
import { checkPlan, PLAN_SCHEMA, type AiPlan } from './aiValidate';
import { allowed, AREA_MUSCLES, AVOID_LABELS, blockMinutes, DAILY_ID, habits, planMinutes, type Area, type DailyOptions } from './daily';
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

const TIME_GUIDE = 'a block of 3 sets takes about 7 min, a superset of two about 10, a heavy barbell lift with its warm-ups about 11';

const ORDER_RULES =
  'Order: heavy compound lifts first, smaller ones after; never an isolation exercise before a compound that uses the same muscle ' +
  '(no triceps before bench or pressing, no curls before rows or pulldowns, no flyes before a press, no lateral raises before ' +
  'overhead pressing). Core last. Supersets pair exercises that share no main muscle and where neither tires the other ' +
  '(biceps with triceps, chest with rear delts); no heavy barbell lift in a superset unless time is short.';

/** Claude plans today's workout. Everything it needs is in the system context (load, history with notes, rehab). */
export function planPrompt(opts: DailyOptions, doseMinutes: number): string {
  const focus = opts.focus
    ? [`- Focus on ${lower(opts.focus)} (${AREA_MUSCLES[opts.focus as Area].join(', ')}): at least half the exercises for it.`]
    : [];
  const avoid = opts.avoid?.length ? [`- Leave out anything for or with: ${opts.avoid.map(lower).join(', ')}.`] : [];
  return [
    `Plan Stefan's workout for today (${chipsText(opts)}).`,
    '',
    'How to choose:',
    '- Train the muscles furthest below their weekly target in MUSCLE LOAD (sets done / target). A muscle with about 4 or more sets in the last 48 h rests today: no exercise with it as a main muscle, however far behind its week is.',
    "- Mostly exercises he has logged (HISTORY): he comes back to the ones that work for him. Don't repeat his last session's exercises; for the same muscle, rotate to another he does. Add one or two he hasn't done when they suit the day, for variety.",
    '- Read his notes in HISTORY and act on them: pain, a weaker side (single-arm work, weaker side first), kit he disliked, what he said he wants.',
    `- ${ORDER_RULES}`,
    `- Fit ${opts.minutes} min in all: ${TIME_GUIDE}.${doseMinutes ? ` The app adds the rehab dose at the end (about ${Math.round(doseMinutes)} min): leave room for it and leave it out of plan.` : ''}`,
    '- 2–4 sets each, his usual reps (reps null for timed); weight null (the app fills in last time).',
    '- No kettlebells, sled, boxes, wall balls, medicine balls or intervals.',
    ...focus,
    ...avoid,
    '',
    'name: 1–3 words for the day, e.g. "Back + Shoulders". reason: one short line with a number from MUSCLE LOAD, e.g. "Lats at 9 of 16 this week; arms rest after Thursday".',
  ].join('\n');
}

/** Claude changes the plan on screen the way he asks. */
export function tweakPrompt(request: string, shown: Routine, opts: DailyOptions, lookup: Lookup): string {
  return [
    `Today's workout for Stefan (${chipsText(opts)}):`,
    routinesText([{ ...shown, id: 'today' }], lookup),
    '',
    `He asks: """${request.trim()}"""`,
    '',
    'Change it the way he asks and keep the rest as it is. Give the whole workout in plan, every block in order.',
    `It must still fit in ${opts.minutes} min: ${TIME_GUIDE}.`,
    ORDER_RULES,
    'Only catalogue ids; prefer exercises he has logged (HISTORY). reps null for timed exercises; weight null (the app fills in last time).',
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
}

/**
 * Claude's plan, checked: `checkPlan` (ids, rehab, the dose at the end), then today's avoid chips and the kit the
 * day leaves out (unless he asked), a sound order, and time: blocks come off the end until it fits. Null when nothing
 * usable is left.
 */
export function readDaily(raw: RawDaily, ctx: ReadCtx): AiDaily | null {
  const { opts, lookup, rehab } = ctx;
  const checked = checkPlan(raw.plan, { lookup, rehab, routines: ctx.routines, source: ctx.source });
  const dropped = [...checked.dropped];
  const dose = checked.blocks.filter((b) => b.rehabDose);
  const doseIds = new Set(dose.flatMap((b) => b.items.map((i) => i.exerciseId)));
  const ok = (ex: Exercise) => allowed(ex, opts, rehab, doseIds);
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
  const ordered = orderBlocks(blocks, lookup);
  blocks = ordered.blocks;
  dropped.push(...ordered.moved);
  // timed as the dose will be filled in when the workout starts
  const doseMinutes = planMinutes(
    dose.map((b) => ({ ...b, items: doseItems(b, rehab, ctx.routines, lookup) })),
    lookup,
  );
  while (blocks.length > 2 && planMinutes(blocks, lookup) + doseMinutes > opts.minutes + 5) {
    const last = blocks.pop()!;
    dropped.push(`Left out ${last.items.map((i) => lookup(i.exerciseId)?.name ?? i.exerciseId).join(' + ')}: over ${opts.minutes} min`);
  }
  if (!blocks.length) return null;
  const known = habits(ctx.history, []).times;
  const ids = blocks.flatMap((b) => b.items.map((i) => i.exerciseId));
  return {
    name: (raw.plan?.name ?? '').trim().slice(0, 40) || ctx.source?.name || 'Today',
    reason: (raw.reason ?? '').trim(),
    blocks: [...blocks, ...dose],
    dropped,
    newIds: ids.filter((id) => !known.has(id)),
    minutes: Math.round(blocks.reduce((s, b) => s + blockMinutes(b, lookup), 0) + doseMinutes),
  };
}

export const asRoutine = (p: { name: string; blocks: RoutineBlock[] }): Routine => ({ id: DAILY_ID, name: p.name, blocks: p.blocks });
