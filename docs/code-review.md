# Code review, v1.7 (2026-12-02)

A read-only review of the whole app: code, tests, release pipeline, and ideas. Findings 1 to 4 were fixed in v1.8, with
tests (1 to 3 in section 5's list), and 5 to 11 and 13 to 16 in v1.9, each with a test except 10 (one line of CSS). Open: 12,
17 to 25, the polish list and the browser tests.

**How it was done.** Read the code looking for ways to break it, then tried to prove each suspicion: scratch tests for
logic, the dev server at 402×874 with made-up data for the UI, and two real production builds for updates. Suspicions
that didn't hold up were dropped (listed at the end). Findings are marked:

- **Proven**: reproduced in a test, in the browser, or with real builds.
- **From the code**: follows from reading; not run.

**Couldn't be checked here:** iPhone touch and keyboard behaviour (no simulator on this Mac), real Claude calls, a real
sync to the data repo.

## 1. Serious: data and the whole app

| #   | What goes wrong                                                                                                                                                                                                                                                                                                                                                                 | Where                                           | Status                 |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- | ---------------------- |
| 1   | **One malformed workout blanks the app for good.** A finished workout without `blocks` crashes the first render. There is no error boundary and the bad data is saved, so every reload is blank. It can come in through Settings › Import (nothing is checked) or a bad file in the data repo.                                                                                  | `reducer.ts:104` (`restore`), the sync pull     | Proven                 |
| 2   | **A damaged save is replaced by an empty one.** If `gym-tracker:v1` doesn't parse, the app starts empty and writes that over it. No backup copy is kept. A full storage quota is also ignored silently. Synced workouts can be pulled back; unsynced ones and the workout in progress can't.                                                                                    | `persist.ts:31` `load`, `:72` `save`            | Proven                 |
| 3   | **The first open after a release runs the old version, and Claude can't load in it.** The new service worker takes over and deletes the old files while the old page is still running. The lazy SDK chunk is then gone, so every Claude call fails with "Couldn't reach Claude" until the app is closed and reopened. Nothing reloads the page or checks for updates on resume. | `vite.config.ts:14`                             | Proven with two builds |
| 4   | **One sync operation that always fails blocks everything behind it.** With a 413 on the first one, the second workout was never sent and nothing was pulled.                                                                                                                                                                                                                    | `lib/sync.ts`                                   | Proven                 |
| 5   | **Rehab counts pain from any exercise.** A 5/10 on bench sets the hamstring rehab back a phase and triggers the morning check.                                                                                                                                                                                                                                                  | `rehab.ts:15` `sessionPain`, `:20` `tracksPain` | Proven                 |
| 6   | **Nothing asks for a missing pain score.** The Finish sheet doesn't mention `trackPain`, so a rehab dose done without a score silently counts for nothing.                                                                                                                                                                                                                      | Finish sheet                                    | From the code          |

**Fix for 3:** register through `virtual:pwa-register`, check for updates on resume, reload only when no workout or
sheet is open (else show "Update ready"), and reload on `vite:preloadError`.

## 2. UI bugs

All proven in the browser unless marked.

**On the workout screen**

| #   | What goes wrong                                                                                                                                                                                                                    | Where                                                 |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| 7   | **Tapping into a weight or reps box and out again, changing nothing, overwrites the later sets.** 50×8, 50×8, 45×6 became 50×8 three times. The box commits on blur even when the value is the same.                               | `Stepper.tsx:43,87` → `sets.ts:61` `updateSetForward` |
| 8   | **Add exercise goes to the wrong place.** It lands after the rehab dose (which should end the workout), and the page scrolls past it to Finish / Discard. Ask's "Add to this workout" also appends after the dose (from the code). | `WorkoutScreen.tsx:218,234`                           |
| 9   | **Note › Edit deletes the message at once.** Closing the sheet without sending loses it.                                                                                                                                           | `NoteSheet.tsx`                                       |
| 10  | **The workout title is cut off with no "…"** ("Back + Should") when the ✦ button shows.                                                                                                                                            | `workout.css:19`                                      |
| 11  | **The "↑ 2.5 kg" tag and "Keep last weight" stay** after the weight is changed by hand.                                                                                                                                            | `ItemHead.tsx:49`                                     |
| 12  | **The hold timer is invisible and silent on every other tab**, then catches up on return.                                                                                                                                          | `WorkoutScreen.tsx:128-130`                           |
| 13  | **Skip then Unskip loses the ticks** and leaves an old time on an unticked set.                                                                                                                                                    | `items.ts:52` `toggleSkip`                            |
| 14  | **Replace drops pain tracking** (iso bridge → glute bridge).                                                                                                                                                                       | `items.ts:17` `replaceItem`                           |
| 15  | **A note chip can drop sets.** Four sets with one ticked, plus a chip that holds one set, leaves one set, done.                                                                                                                    | `notes.ts:199`                                        |
| 16  | **No upper limit on weight.** 5250 kg was accepted and the warm-ups became 2625 and 3937.5.                                                                                                                                        | `Stepper.tsx`                                         |

**Elsewhere**

| #   | What goes wrong                                                                                                                                                                        | Where                             |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| 17  | **Sets of a finished workout can't be edited**, so a typo like 16 stays as a false record for good.                                                                                    | `History.tsx`                     |
| 18  | **Assisted pull-up and dip progress runs backwards.** Less help (better) shows as a falling line, and "best" is the most help.                                                         | `progress.ts:25-59`               |
| 19  | **Leaving Home while the plan is being made throws the call away**, and coming back starts another. Both may be billed.                                                                | `TodayCard.tsx`                   |
| 20  | **Closing Ask while Claude thinks** leaves a question with no answer, no error and no "Try again".                                                                                     | `AskSheet.tsx:89,123`             |
| 21  | **The weekly check-in doesn't retry after being interrupted**; its card is gone until the app is reopened.                                                                             | `CheckInCard.tsx:17,58`           |
| 22  | **Routine editor › Duplicate** keeps showing the old name, and saving renames the copy to it: two routines with one name.                                                              | `App.tsx:66` (route has no `key`) |
| 23  | **Routine edits are lost without asking** when leaving by a tab.                                                                                                                       | `RoutineEditor.tsx`               |
| 24  | **"Keep going" is the cancel button on Delete workout**, and the sheet mentions the GitHub repo when sync is off. Disconnect sync and Remove key use the same default (from the code). | `Sheet.tsx:134`                   |
| 25  | **Claude's plans lose the maintenance dose once rehab is done**; the app's own draft keeps it.                                                                                         | `aiValidate.ts:83` `doseBlock`    |

**Polish**

- Body: the 7/30/90 day control fills about 60% of its bar (`.seg` has four columns and overrides `.seg-3`), and there
  is a lot of blank space round the figures.
- Cards: the fold chevron sits about 7 px higher than ⋯. Long names wrap early because of the mini body map.
- Up-next badges mix numbers and letters (1, 2, C, 4), while Home shows 3.
- In a superset, an exercise's note box runs to the card's right edge (`.note-box` has no right margin).
- ⋯ menu: only "Superset with…" has an icon, so its text doesn't line up with the rest.
- Routine editor: A1/A2 and the Superset pill sit tight against the blue edge, "+ Station" is oddly indented, and
  kg wraps to a row of its own.
- The font file isn't precached (`globPatterns` leaves out `woff2`, `vite.config.ts:33`), so offline opens may fall back
  to another font.

**Checked and fine:** no sideways overflow on 8 screens at 402 px, the six tabs fit, tap targets, dark mode.

## 3. Less certain, from the code only

- A workout finished during a running pull may wait for the next focus before it's pushed (`useSync` watches only the
  queue's length).
- `putRoutine`, and `putWorkout` without `lastSha`, overwrite without merging. One failed download throws away the
  whole pull. The workout in progress is on the phone only until Finish.
- `useDaySaved` writes to localStorage with no try/catch. (Fixed in v1.8.)
- `primeAudio` resumes only a `suspended` audio context, not iOS's `interrupted`.
- Import restores only `history`, though Export also writes routines, custom exercises and plan preferences. Export
  leaves out pinned videos.
- Starting a workout doesn't clear an old rest or hold timer.
- A folded card never reads its note; finishing while a note is being read leaves it unread.
- History's back button says "History" but may go Home. An emptied workout title is saved blank.
- The routine editor steps weight by 2.5 or 5 whatever the kit, and has no right-side seconds.
- Auto-fill can overwrite muscles picked while it was running. A custom exercise can't be deleted.
- Today and Target list set counts only, no reps or weights.

## 4. Redundant, stale, could be leaner

- **Duplicated code:** `joinNames`, `IGNORE`, `FATIGUE_FULL` (`suggest.ts` and `daily.ts`, with `FATIGUE_WEIGHT` 0.7
  against 1); `mapItem` in `notes.ts`; `isAssisted` and `round2` (stall, plan) and the assisted regexes; `clock()`
  (HoldTimer, RestBar); `blockLetter` in three places; `slugify`/`uniqueId` against `newRoutineId`; NumInput's commit
  repeats Stepper's (so fix 7 touches both).
- **Stale:** an orphaned doc comment and an old formula in `suggest.ts`; "sets aren't timestamped yet" in `daily.ts`; the
  README (no daily workout, Claude, rehab or Target). `re-hint`, `today-go`, `today-list` and `today-main` look like
  unused CSS classes.
- **Bundle:** the main chunk is 669 kB (220 kB gzipped). chart.js is in it though only Progress uses it, so load that
  screen lazily. The SDK is already lazy.
- **Dependencies:** `npm audit` reports 3 high (react-router, open redirects). Low risk with a HashRouter and no
  redirects from input, but `npm audit fix` is available.
- **Speed is fine:** with 400 workouts, planning takes about 20 ms and everything else under 1 ms.
- The bundled seed Upper A pairs bench with a pulldown, against the app's own kit rule. Only fresh installs see it.

## 5. Tests and releases

**What runs now.** `npm run check` (types, ESLint, Prettier, 216 tests in 22 files) and a build, on a push to `main`
only. The tests are all pure logic: good on rehab, stalls, moving blocks, plan checks, progression, search and notes.

**How much would they catch?** I broke the code on purpose in a scratch copy. The breaks were aimed at places that looked
bare, so this is not a score for the whole app.

- **State, sync and records: 17 of 19 breaks went unnoticed.** Among them: a finished workout is never queued for
  sync, deletes never reach the repo, `load` forgets history, `save` leaves it out, new workouts are never pulled,
  sync errors are reported as success, Remove set removes the wrong one.
- **Planner: 6 of 9 went unnoticed.** Five of those rules have a test with the right name that still passes with the
  rule switched off (48 h rest, focus, push/pull lean, often-done, cables), because another rule gives the same result.
- Two tests fail in far-ahead time zones (Auckland), because `aiContext` mixes a UTC date with a local weekday.

**Missing, in the order I'd add them**

1. Loading and importing: corrupt save, old shape, bad workout, full storage; and the error boundary.
2. Reducer: finish, discard, delete, restore.
3. `runSync`: pull, delete, routines, conflict retry, one failing operation, an error.
4. A few browser tests (Playwright, WebKit, 402×874): start → tick → finish → History; tap in and out of a set; add
   an exercise; edit a note; every screen opens with no console errors and nothing clipped.
5. Update and offline: two builds, as in finding 3.
6. After deploying: check that the live site serves the new version.
7. Planner tests that compare the result with the rule on and off.
8. A regression test with every fix from this list.
9. Run the checks on pull requests too, not only on `main`.

Nothing covers components, screens or hooks today, which is why the bugs in section 2 got through.

## 6. Next level

Ranked by how much they'd change a normal session. Left out: everything already turned down in `HANDOVER.md`.

1. **Left and right for dumbbell and one-arm work.** Log reps per side, see the gap over time, and let the planner start
   with the weaker side. Holds already work this way (`sides`).
2. **Progress that understands ramping sets.** Go-up only fires when every set is at one weight. Judge the top sets
   instead, count the lighter ones as build-up, and do the same for stalls.
3. **A target on every planned exercise.** "Today: 47.5 × 8, last time 47.5 × 7" on the Today card and the set rows, so the
   plan says what to beat, not only what to do.
4. **Real weight steps per machine.** Learn each station's stack from the logs (27, 32, 36…) so + and − land on
   weights that exist, and go-up suggests one.
5. **Training blocks.** Three or four weeks that build, then a lighter one, with the timing drawn from load and stalls.
   Today every day is planned on its own.
6. **A week ahead.** Sketch the next 3 or 4 sessions so every muscle reaches its target, and fold Target into Today.
7. **A coach's weekly review.** What moved, what's behind, what was planned against what was done, and one or two changes
   to accept with a tap.
8. **Say or type a whole exercise.** "50 for 8, 8, 6" fills the sets.

Smaller: run tracking for the last rehab phase; a photo of a machine to find the exercise; a yearly summary. Apple
Health needs a Shortcuts workaround, because a web app can't reach it.

## 7. Suggested order

1. **Safety (v1.8):** 1, 2, 3, 4, with tests 1 to 3 above.
2. **Workout screen and rehab (v1.9, done):** 5 to 11, 13 to 16. The browser tests that were to come with it are still open.
3. **The rest of the UI (v2.0):** 12, 17 to 25 and the polish list.
4. **Then one idea at a time**, starting with 1 or 2 in section 6.

## Suspected, then disproven

- An edit made during a pull being lost.
- Slow planning, learning, records or saving with a long history.
- "assist" in a coaching cue changing how a set is scored.
