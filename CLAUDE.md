# Gym Tracker — notes for Claude

Personal gym tracker for Stefan. Vite + React + TypeScript PWA deployed to GitHub Pages
(`base: '/gym-tracker/'`, HashRouter). Workout logs sync to the private repo `stefand94/gym-tracker-data`
via the GitHub Contents API (`src/lib/sync.ts`); the app never writes to this repo.

Stefan adds exercises and routines by asking Claude, not in the app. Weights are kg.

**Starting a session? Read `HANDOVER.md`**: recent work, open items, and how to work on this. Update it before you stop.

## Adding an exercise — `src/data/exercises.json`

```json
{
  "id": "kebab-case-unique-id",
  "name": "Display name",
  "type": "weight | bodyweight | timed | machine",
  "equipment": "Dumbbells | Barbell | Cable | Machine | Bodyweight | …",
  "weightNote": "per dumbbell",          // optional hint shown on the card
  "cue": "lower over 4–5 s",             // optional coaching cue shown on the card
  "aliases": ["other name people search"], // optional; search also folds one-arm/single, db, rdl, ez…
  "primary": ["biceps"],                  // 1 set credit each
  "secondary": ["forearms"],              // ½ set credit each
  "defaults": { "sets": 3, "reps": 10, "weight": 10 }   // timed: "seconds" instead of "reps"
}
```

- `weight`: weight × reps. `machine`: same, +/− steps of 5 kg. `bodyweight`: reps + optional added kg.
  `timed`: seconds (+ optional kg).
- Dumbbell exercises are entered **per dumbbell**; barbell as total bar weight. Say so in `weightNote`.
- Assisted machines (pull-up, dip): `weight` type, `equipment: "Machine"`, weight = kg of assistance
  (`weightNote: "assistance (less = harder)"`). Carries: `weight` type with reps = metres.
- `"warmup": true` (heavy barbell lifts) gives an exercise ramp-up sets when a workout starts: bar, ~50%, ~75%.
  They live in `WorkoutItem.warmups`, apart from `sets`, so nothing counts them (load, progress, PRs, pre-fill).
  Any weight/machine exercise can add them from its menu.
- `"sides": true` (timed, e.g. `side-plank`): each set has left and right seconds (`seconds` = left, `secondsR` = right).
  The left timer runs into the right after a 5 s switch; records, stalls and progress use the weaker side (`src/lib/sides.ts`).
- `"intervals": true` (timed, e.g. `jog-interval` / `walk-interval`): in a superset the next interval's timer starts
  as soon as one ends, no rest between. The rehab dose skips them.
- Never change an existing `id` — logged workouts reference it.
- Also add a how-to to `src/data/howto.json` under the same id: `{ "steps": [3–4 short steps], "mistake": "…" }`, in
  your own words (a test checks every bundled exercise has one). The app's How-to sheet shows it with a YouTube
  search for "<name> form"; an optional `"video": "<url>"` on the exercise replaces the search. Custom exercises can
  carry their own `howto`. Videos Stefan pins in the app live in `gym-tracker-data/exercises/videos.json`
  (`{ "<exerciseId>": { "url", "updatedAt" } }`, empty url = removed).

Muscle ids (`src/data/muscles.ts`, drawn in `src/components/BodyMap.tsx`):
neck, traps, frontDelts, sideDelts, rearDelts, chest, biceps, triceps, forearms, lats, upperBack,
lowerBack, abs, obliques, glutes, abductors, adductors, quads, hamstrings, calves.
Adding a new muscle means adding it to `muscles.ts` **and** drawing its region in `BodyMap.tsx`.

Push / pull / legs / core (picker filter, Body balance card) is derived from `primary` muscles in
`src/lib/groups.ts` — no tag to set; a new muscle also needs a group there.

## Routines live in the data repo — `stefand94/gym-tracker-data/routines/<id>.json`

The app keeps routines as synced user data (one file per routine). **Edit them there, not in
`src/data/routines.json`**, which is only the seed for a fresh install. Always set `updatedAt` to the
current ISO time when changing one (the app also takes a repo copy when it has no unsynced edit of its own).
Deleting = `"archived": true` (don't remove the file, or the app re-uploads its copy). Read/write with
`gh api repos/stefand94/gym-tracker-data/contents/routines/<id>.json` (PUT needs the current `sha`).
New routine ids must not collide with bundled seed ids. Same shape as below.

## Custom exercises — `gym-tracker-data/exercises/custom.json`

Exercises Stefan creates in the app are stored there (`custom: true`, `reviewed: false`), quick-entered
with rough muscles. To review: read the file, fix `type`, `equipment`, `primary`/`secondary`, `cue`,
`defaults`, set `reviewed: true`, bump `updatedAt`, and PUT it back (keep every entry; never change an
`id`). Optionally promote a reviewed one into `src/data/exercises.json` with the same id — bundled
entries win the lookup. Use his logged sets of it (workouts reference the id) to sanity-check.

## Routine shape (seed: `src/data/routines.json`)

```json
{ "id": "push", "name": "Push", "description": "optional subtitle",
  "blocks": [
    { "items": [{ "exerciseId": "barbell-bench-press" }] },
    { "superset": true, "items": [{ "exerciseId": "lateral-raise" }, { "exerciseId": "triceps-pushdown", "sets": 3, "reps": 12, "weight": 20 }] }
  ] }
```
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

## Checks

`npm run check` runs everything CI runs: types, ESLint, Prettier and the tests (which include a check that every
exercise uses valid muscle ids and every routine references real exercises); then `npm run build`. `npm run format`
fixes formatting (Prettier skips `Icons.tsx`, the data JSON and this file). Push to `main` to deploy.
Bump `APP_VERSION` in `src/version.ts` by 0.1 for each change set (0.9 → 1.0 → 1.1); it shows at the top of every screen.

## Where things live

- `src/lib/workout/`: the workout in progress, one concern per file: `plan` (starting sets, go-up, warm-ups),
  `sets` and `items` (edits), `stall` (the fixes for a stuck exercise), `layout` (blocks, supersets, the reorder sheet's moves, the rehab dose's edge), `intervals`,
  `status`. Import from `lib/workout`. New blocks go in through `appendBlocks` (before the rehab dose). Skipping keeps an
  exercise's ticks so Unskip brings them back; `clearSkipped` drops them on finish.
- `src/lib/numField.ts`: what a typed number means in every number box (`Stepper`, `NumInput`): unchanged = no edit, over the max = refused.
- `src/components/workout/`: the workout card (`WorkoutBlockView` → single, superset or collapsed block; tap a header to fold it).
  `useFollowWorkout` keeps the screen on the current block and the next set. A set's label (1, A1, W) shows inside its
  tick until it's done. `useUndo` (`UndoProvider`, `useUndoable(label, fn)`): workout edits that reshape it (replace,
  superset, take out, remove, skip, drag) show a 6 s Undo toast; route new ones like that through it. `useLiftBlocks`: drag a block's ⋮⋮ grip
  (`.wo-grip`, top left of every card and row) to move it right on the page: the reorder sheet's SortableJS set-up, no
  delay. The page stays as it is while dragging: the block's place shows dashed (`.wo-ghost`) and a short copy of it
  (`.wo-dragging`, max 120 px) follows the finger. Every set row has the same three columns (weight or +kg | reps or
  seconds | tick), so bodyweight and hold rows line up with the rest. The ⋯ menu (`ItemMenu`) has Note / How to / Replace / Progress tiles, "Superset with…" any
  other block or a new exercise (`supersetWith` in `lib/workout/layout`), and leaves out what the card has buttons for.
- `src/state/`: `store.tsx` (provider, `useStore`; import from here) re-exports `types` (state, actions), `reducer`,
  `queue` (the sync queue) and `persist` (localStorage).
- `src/screens/RoutineEditor.tsx`: its blocks and their edits are in `src/lib/routineBlocks.ts`, one exercise's row in
  `src/components/RoutineItemEditor.tsx`.
- `src/components/ReorderSheet.tsx`: Reorder & supersets in the routine editor (the workout drags in place instead; drag a row via
  SortableJS, whose fallback drag scrolls the sheet near its edges, or ↑/↓,
  a Superset menu per exercise); `applyLayout` in `lib/workout/layout` writes its result back.
- `src/styles/`: one stylesheet per area, imported in cascade order by `index.css`. Keep `style={{…}}` for values
  computed at runtime (widths, chart colours); everything else goes in a stylesheet.
- `src/lib/viewport.ts`: tracks the visual viewport (`--vvh`, `--vv-top`, `html.kb-open` while the keyboard is up) so
  sheets fit above the keyboard; `--top` (safe-area inset) is the height of the status strip with the version.
- `src/state/useDaySaved.ts` (kept on the device until midnight), `usePlanInput.ts` (what the planner needs),
  `src/components/useStartWorkout.tsx` (start, asking first when a workout is in progress): shared by Home and Target.
  `LearnedSettings.tsx` is the "What I've learned" list.
- `src/components/SyncAlert.tsx`: Home's sync warning, shown only when something is wrong.
- `src/state/persist.ts`: saves, the last working copy and what happens to a damaged save (`saveNotice`, shown by
  `SaveAlert`). `src/lib/valid.ts` checks anything from outside the app (imports, repo files, the save): a new field the
  code relies on gets a check there. `ErrorBoundary.tsx` shows instead of a blank page when a screen crashes.
- `src/state/useAppUpdate.ts`: a new release waits until he taps Update on Home (`UpdateAlert`) or fully closes the app.
- `src/lib/merge.ts`: every merge — versioned lists, keyed maps, and `merge3` for workouts edited on both sides.

## Reading Stefan's history

`gh api repos/stefand94/gym-tracker-data/contents/workouts/<year>` lists workout files; each is a `Workout`
(`src/types.ts`). Sets ticked from v1.2 carry `at` (ISO time of the tick), for working out how long sets and rests
really take. Only sets with `done: true` count; items with `status: "skipped"` count for nothing.
Notes are chats: `WorkoutItem.noteThread` / `Workout.noteThread` (`{ from: 'me' | 'claude', text, at }`, Claude's empty
text = read, nothing to say); `note` always holds just Stefan's messages, one per line — read that. `noteSuggestions`
are the chips Claude read out of the note, waiting for a tap. Read them; they're often why a number looks odd.

## Claude in the app

Stefan's own Anthropic API key lives only in that device's localStorage (`state.ai.key`), like the GitHub token —
never in the repo or the data repo (the site is public). Never enter either key yourself.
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
- Nothing Claude proposes is saved without a tap. Custom exercises it fills in stay `reviewed: false`.
- Dev only: `window.__claudeMock = ({ prompt, today, model }) => data` answers instead of the API (no key needed).
