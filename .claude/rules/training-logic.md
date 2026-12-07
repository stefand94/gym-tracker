---
paths:
  - "src/lib/**"
  - "src/data/muscles.ts"
  - "src/components/TodayCard.tsx"
  - "src/components/PlanList.tsx"
  - "src/screens/Target.tsx"
  - "src/screens/Home.tsx"
---

# How the training logic is meant to behave

These are Stefan's product decisions; the code should match them. Update this file when one changes.

## Today's workout, routines, progression and rehab

No weekdays (`days` is no longer used). Home's main card is **today's workout** (`src/components/TodayCard.tsx`).
The app drafts it in code at once with `buildDaily` (`src/lib/daily.ts`), then the plan model (Sonnet by default) plans
the day (`planPrompt` in `src/lib/dailyAi.ts`) and replaces the draft; the draft stays if there's no key or the call
fails ("Ask Sonnet to plan", "Plan again"). The draft picks the exercises he does most for the muscles furthest below
their weekly target (`WEEK_TARGETS` in `src/data/muscles.ts`, e.g. 18 sets for chest, lats and side delts, 16 for arms;
past the target a muscle still ranks, a bit over beats a lot over) and rested over 48 h. It starts with a main lift for
rested muscles (`isMainLift`: bench, row, overhead press, pulldown; a second one from 45 min), then smaller exercises from his
regulars; exercises from his last session, or done often in two weeks, step aside a little (main lifts don't). It leans away from push or pull after a
session heavy in one, adds at most one new exercise (tagged "New"; none under 45 min) and one core exercise (two over 45 min, no limit with
a core focus), prefers free weights to cables when it's close (`CABLE_COST`), never picks `LEFT_OUT` (`aiContext.ts`: exercises he dislikes or has no
kit for; Claude's plans drop them too unless he asks), reuses the supersets he does, and stops when its time estimate (`blockMinutes` × `learnPace`, his real
pace from the last sessions' tick times) reaches the minutes he picked (chips 30/45/60/75; 45 on weekdays, 60 at weekends). Focus
and avoid chips (area or kit) rebuild and replan it; the ✦ box sends a change to the plan model (`tweakPrompt`). The plan
prompt names what he did 4+ times in two weeks (main lifts aside) and what he hasn't done for two (`varietyText`). Every
answer goes through `readDaily`: `checkPlan`, the avoid chips and left-out kit (unless he asked for it), supersets whose kit
doesn't go together, the order, and blocks off the end until it fits; what it changed shows under the plan. **Order** (`src/lib/order.ts`, also on the
draft): `tires(a, b)` when a smaller exercise's main muscles are all used by a bigger one (pushdown → bench, curl → row,
fly → press, lateral raise → overhead press); `orderBlocks` moves it after and splits a superset of two such. It leaves
out functional kit (kettlebells, sled, boxes, med balls, treadmill), intervals and grip-only work, holds leg work back
during a rehab and ends with the rehab dose (`findDoseBlock`: a live routine's, else an archived one's, else
`DEFAULT_DOSE`). The choices and the plans are kept on the device for the day (`gym-tracker:today`, `useDaySaved`). The workout it
starts has no `routineId`.
**One plan per day** (`src/lib/day.ts`): a plan is made once and `fitAll` works out every length from it (shorter = blocks off
the end, longer = blocks added), so switching length never calls Claude and switching back gives the same workout. A new
plan is made only when the focus or avoid chips change, a workout is finished, or he taps "Plan again".
**Superset kit** (`kitFits` in `src/lib/learn.ts`, used through `canPair`): free weights with free weights, cables with cables at the
same station, bodyweight with anything, machines with nothing else. `fixSupersets` splits the rest in Claude's plans, unless
he asked for a superset himself.
**Swaps** (`PlanList`, `SwapSheet`): tap a planned exercise for three alternatives and a reason (`taken` doesn't count against
it, `today` counts half, `dislike` also sets "never"). They stay through a length switch.
**Learning** (`src/lib/learn.ts`): worked out from history each time, never stored. A workout started from a plan carries it as
`Workout.planned` (`by`, `blocks`, `swaps`), so plan and workout can be compared; older logs only show what he did, so they count as
things he does, never as things he turned down. Signals halve every 45 days; an exercise is planned less after 3 times turned down, a
superset no longer made after 2 times taken apart. His own corrections (Settings › What I've learned, "Don't like it") are `state.planPrefs`,
synced as `gym-tracker-data/exercises/plan-prefs.json` (`{ "<exerciseId>" or "a|b" (sorted): { "plan": "more|less|never|auto", "updatedAt" } }`)
and win over the logs. Claude sees the lists as LEARNED.
**Target tab** (`src/screens/Target.tsx`, `src/lib/week.ts`): the last 7 days per muscle (behind, on target, over, tired), he picks muscles and
`buildDaily` plans for them (`targets`) in code, without Claude. Every picked muscle gets an exercise before one gets a second; a
muscle none of his exercises train may get a new one. It's separate from Home's plan while he tries it out.
Saved routines are listed under it, ranked by `src/lib/suggest.ts`; routines with leg work outside the `rehabDose` block
are held back while a rehab is unfinished. Upper A, Upper B, Functional, Chest+back+biceps quick and Thursday were
archived on 2026-11-27 for the daily workout. Stefan can also build and edit routines in the app
(`src/screens/RoutineEditor.tsx`) and update one from the finish screen, so read the repo copy before changing a routine.
Go-up: when every set last time hit the target reps (routine reps, else the exercise default) at one weight, the
sets pre-fill one step up (+2.5 kg barbell, +2 dumbbells, +4 kettlebell, +5 machine, 5 kg less assistance) and the
item carries `goUp` (kg); not on pain-tracked items. Personal records aren't stored: `src/lib/records.ts` works them
out from history (est. 1RM; reps for bodyweight, seconds for holds; per station; none for carries, sleds or assisted).
Stall detection (`src/lib/stall.ts`): an exercise is stuck when its last 4 sessions didn't beat the best before them
(est. 1RM; reps or seconds, weight first, for bodyweight and holds; less help on assisted machines), or reps were missed 2
sessions running at one weight. Needs 4 sessions since the last fix, counts stations apart, and skips pain-tracked work,
carries, sleds, jumps, throws and intervals. The item carries `stall`; the card offers a ~10% reset, two other sets × reps
(saved to the routine), a swap, or not now; the pick is stored as `stallFix` and detection counts from there. Go-up wins
over it. Claude sees the list as STUCK in its context.
**Rehab dose** (`rehabDose` in `src/lib/rehab.ts`, ends every workout): on phases 2 and 3 it pairs one phase 2 exercise with one
phase 3 exercise, the ones that came up longest ago, a hinge/bridge with a curl, 2 sets each. Phase 3 work waits 36 h after the
last time; pain 3/10 last time means phase 2 only; over 3 (or worse next morning) means a phase back until a scored session
goes well. The Today card lists its exercises and says why when it's lighter.
**Whose pain counts** (`rehabItems`): every exercise of a phase session, the dose, and anything else whose muscles include the
hamstrings. A sore shoulder on the bench changes nothing. Finish asks for a score that's missing (`missingPain`, `FinishSheet.tsx`).
**Passing a phase** (`walk`): 2 good sessions in a row (pain logged at 2/10 or less, not worse next morning). A phase routine counts 1, a
workout whose dose had an exercise of the current phase ½ (`DOSE_CREDIT`); Home shows this as 4 points. Pain over 2 starts the count again, no
pain score changes nothing. A passed phase moves on with the next dose. The last phase (running) also needs one full phase session.
Hamstring rehab has 4 phases; phase 4 is back to running (walk–jog intervals), and legs stay held back until it's passed.
Per-item `sets/reps/seconds/weight/station` are optional (`station` is a free-text machine/cable tag like "Upstairs 1"; weights pre-fill from the last time on the same station); when a workout starts, sets pre-fill from the last time the
exercise was done, then routine values, then exercise defaults.

## Claude in the app

- `src/lib/claude.ts`: lazy-loaded SDK, `callJson` with structured output (schemas need `additionalProperties:false`,
  no min/max), cost tally. Settings picks a model per task (`useClaude().ask({ use })`): `planModel` (today's workout
  and its ✦ change, Sonnet by default), `askModel` (Ask) and `notesModel` (notes and the check-in), both Haiku by default;
  exercise auto-fill and the picker fallback always use Haiku.
- `src/lib/aiContext.ts`: what Claude sees (catalogue, routines, 4 weeks of history with notes, muscle load, rehab).
  Stefan's standing rules are `RULES` there — add new preferences to that list.
- `src/lib/aiValidate.ts` (`checkPlan`): every plan is checked in code — unknown ids dropped, leg work held back
  during rehab, sets/reps clamped, the rehab dose appended. `src/lib/ask.ts` (Ask), `notes.ts`, `helpers.ts`
  (exercise auto-fill, picker fallback, weekly check-in cached in `state.ai.checkIn`) read Claude's answers.
- `src/components/ClaudeButton.tsx`: the ✦ in each screen's top bar, the one way into Ask (`AskSheet`) — no other
  Ask buttons. Notes, the picker's "Ask Claude what X is", exercise auto-fill and the check-in card work in place.
