# Handover

Where the gym tracker stands, for the next session to pick up. Read `CLAUDE.md` first: it has the data shapes, the
rules for exercises and routines, and where everything lives. This file covers what changed recently, what's open, and
how to work on it.

_Last updated 2026-12-02._

## State

- **v1.9 is deployed** (2026-12-02; check `git log` and `gh run list`): the workout screen and rehab pain bugs, findings 5 to
  11 and 13 to 16 of `docs/code-review.md`. Checked in the browser at 402×874 with made-up data, not on his phone.
  - Rehab counts pain only from phase sessions, the dose, and exercises that work the hamstring (`rehabItems` in `lib/rehab.ts`).
  - Finish asks for missing pain scores (`missingPain`, `FinishSheet`), also when every set is ticked.
  - Number boxes (`lib/numField.ts`): tapping in and out changes nothing; over 500 kg is refused.
  - Added exercises go before the rehab dose (`appendBlocks`) and the page scrolls to them.
  - Note › Edit keeps the message until the new text is sent. Claude's reply lands once, and not on changed words (`replyFits`).
  - Skip keeps the ticks until Finish; Replace keeps pain tracking; a note chip never removes sets; the go-up tag goes when
    the first set's weight changes; a long title ends in "…".
  - Not done: browser tests (Playwright). They need a new dependency and browser downloads, so ask him first.
- **v1.8 is deployed** (2026-12-02): the safety fixes, findings 1 to 4 of
  `docs/code-review.md` (25 findings, the test audit, ideas, a suggested order). Open now: 12, 17 to 25 and the polish list
  (v2.0 in that order). v1.7 itself still has the old update behaviour, so **tell him to close
  and reopen the app fully (twice if needed) to get v1.8**; after that Home offers "Update".
  - Bad data (`lib/valid.ts`): imports, repo files and the save are checked; what can't be read is left out and reported.
  - `persist.ts`: a last working copy (`gym-tracker:backup`, written after a good start) and the raw damaged save
    (`gym-tracker:damaged`). `SaveAlert` on Home tells him. `ErrorBoundary` round each screen and round the app.
  - Sync: one refused file no longer blocks the rest; only no connection, 401, 403 and 429 end it. What's finished during
    a sync is pushed right after it.
  - Updates: `registerType: 'prompt'`, `useAppUpdate.ts`, `UpdateAlert` on Home. Tried with two real builds in the browser.
  - **Not tried on his phone or with a real sync.** The error screen has no automated test (no DOM tests here).
- **v1.7 was deployed before it** (2026-12-02): one plan per day, swaps, learning, the Target tab. See below.
- **v1.6 was deployed before it** (2026-12-02): his exercise dislikes and kit limits in the planning. Check `git log` and `gh run list`.
- **v1.5 was deployed before it** (`354a382`, 2026-12-02): higher targets, more variety, rehab doses count, learned pace.
- **v1.4 is deployed** (`fb480b1`, 2026-12-02): phase 2 and 3 rehab work in the daily workout. See below.
- **v1.3 was deployed before it** (`488b06f`, 2026-11-28): Sonnet plans the day, weekly targets per muscle, a sound exercise
  order, a model per task in Settings. All its code is committed. Check with `git status`, `git log` and `gh run list`
  before starting.
- **Since v1.3** he has logged two workouts from the Today card (no `routineId`): "Chest + Shoulders" on 2026-11-30
  (54 min: bench, incline DB press, fly + hammer curl, barbell curl, overhead press last, no rehab dose) and
  "Shoulders + Back" on 2026-12-01 (66 min, ending with the rehab dose). From the logs alone you can't tell what
  Sonnet planned from what he changed by hand. He said (2026-12-02) the plans "have been ok" but he makes changes and
  trains the same things over and over: v1.5 is the answer to that. **Ask him how v1.5's variety feels.**
- **Version label:** `APP_VERSION` in `src/version.ts` shows at the top right of every screen and in Settings. Bump it
  by 0.1 for each change set Stefan gets (0.9 → 1.0 → 1.1), so he can tell which one his phone is running.
- `npm run check` passes: types, ESLint, Prettier and 256 tests. `npm run build` passes too (the warning that the
  main chunk is over 500 kB is expected).
- Stefan uses the app on his phone as an installed PWA, often while driving this session over Remote Control. Keep
  replies short and plain, and ask one clear question when something is his call.

## Recently built (newest first)

0. **v1.7: one plan per day, swaps, learning, the Target tab** (2026-12-02, from Stefan: switching length changed the
   workout, too many swaps, weights supersetted with cables; "go ahead with the picker and learning system, card swaps etc").
   - Cause of the length bug: `TodayCard` kept one Claude plan, so another length overwrote it and switching back asked again.
   - The rules are in `CLAUDE.md` (one plan per day, superset kit, swaps, learning, Target tab). Front delts' target went
     from 10 to 16: bench and pressing always put it over.
   - The plan prompt no longer forces new exercises or bans his regulars.
   - Checked at 402×874, light and dark, with made-up history and the Claude mock, and the draft on his real data. **Not
     tried with a real Sonnet call, on his phone, or with a real sync of `plan-prefs.json`.**

1. **v1.6: what he won't or can't do** (2026-12-02, from his reply to a workout proposed in chat: no Pallof press, no
   sliders, cables are hard to get, more for the muscles that are behind).
   - `LEFT_OUT` in `aiContext.ts` (checked by `allowed`), `CABLE_COST` in the draft, and three `RULES` lines.
   - Data repo: new routine `chest-triceps-abs`; `hamstring-rehab-3` no longer has the slider curl (the bundled seed still does).
   - Seen, not changed: weekly load is a rolling 7 days, so a muscle can look on target and fall far behind the next day.

2. **v1.5: more sets, more variety, rehab doses count, real pace** (2026-12-02, his answers to the open items).
   - `WEEK_TARGETS`: arms 16, the rest of the upper body up by 2 (he asked for more load "across the board"; read as
     weekly sets). Legs (held back), lower back, abs and obliques unchanged.
   - Rehab in a normal workout counts ½ of a session, so four good ones pass a phase (`walk`, `DOSE_CREDIT`); Home shows
     4 points. The pain score has to be logged. The last phase still needs one full running session.
   - Variety: the draft steps away from what he did often in two weeks and allows two new exercises; `varietyText`
     gives Sonnet the "too often" and "bring back" lists (no held-back legs; heavy barbell lifts aren't "too often").
   - Core cap in the draft (`maxCore`). `learnPace`: whole sessions, because he often ticks several sets at once; about
     1.05 on his three timed sessions so far.
   - Checked at 402×874 with made-up history (points, dots, the draft) and the prompt on his real data. Not tried with a
     real Sonnet call. **Stefan needs to try it on his phone.**
   - Seen, not changed: `farmer-carry` came up in every draft on his real data.

3. **v1.4: phase 2 and 3 rehab in normal workouts** (2026-12-02, from Stefan: include some of phases 2 and 3 in his
   normal workouts; running feels fine). He archived phase 1 in the app on 2026-12-01, so he's on phase 2.
   - `rehabDose` in `rehab.ts` (the rules are in `CLAUDE.md`); `doseItems` is now just its items. `RehabState` gained
     `pain` (latest scored verdict) and `last` (when each exercise came up and was done).
   - With phase 1 archived, `dropBack` can't fire on phase 2; the dose uses `pain` instead and goes back to the holds.
   - `TodayCard` lists the dose's exercises; `readDaily` and the plan prompt time the real dose, not the holds.
   - Leg work outside the dose is still held back (the dose counts towards passing a phase since v1.5).
   - Checked at 402×874 with made-up history (the mix, Start, the step back after 5/10). On his real data the next
     dose is single-leg glute bridge + slider hamstring curl. **Stefan needs to try it on his phone.**

4. **v1.3: Sonnet plans the day** (2026-11-28, from Stefan: Haiku's tweaks and the draft repeated the same work and
   missed the muscles he wanted; he wants more AI in the plan, a model he can pick per task, variety alongside his
   favourites, plans that use the week's load and his notes, and common sense like no triceps before chest).
   - Cause of the repeats: one 10-set target for every muscle, clamped at 0, so once most muscles passed it every
     exercise scored the same and the familiar arms work won (biceps 16.5 of 10 with 7.5 sets in 48 h still came back).
   - `WEEK_TARGETS` in `muscles.ts` (per muscle, roughly double the old 10 for the big ones); over-target muscles
     still rank; fatigue weighs a full point; last session's exercises and ones done twice this week score lower.
   - `order.ts` (`tires`, `orderBlocks`) on the draft and on every Claude plan; two `RULES` lines (order, variety).
   - `dailyAi.ts` (was `dailyTweak.ts`): `planPrompt` (load, rest, favourites with 1–2 new, his notes, order, time),
     `tweakPrompt`, `readDaily` (the checks). `TodayCard` shows the draft at once, plans after 0.9 s, "Planned by
     Sonnet" / "Plan again" / "Ask Sonnet to plan", the checks' notes, ✦ change with Undo change.
   - Settings › Claude › Models: Today's workout (Sonnet), Ask (Haiku), Notes and check-ins (Haiku). A Sonnet plan
     costs about 2¢ (about 3.5k cached + 1.5k context tokens in, a few hundred out).
   - Tests: `order.test.ts`, `dailyAi.test.ts`, more in `daily.test.ts`. Checked at 402×874 with made-up history and
     the mock: auto-plan, the notes, change and Undo, Settings rows, Start. On his real data the 45-min draft became
     cable lateral raise (new) + lat pulldown, dumbbell fly + farmer carry, side plank, decline sit-up, dose.
     **Stefan needs to try Sonnet's plans on his phone; the targets are a first guess he can change.**
5. **v1.2: today's workout, built for the day** (2026-11-27, from Stefan: set the day's workout from training load and
   time, reusing what he likes and pairs; his answers: code drafts and Haiku tweaks, time + optional focus + avoid,
   archive the old routines, load-driven with a loose push/pull lean, mostly favourites plus 1 new, record set times,
   leave the functional kit out, ready on open).
   - `src/lib/daily.ts` (`buildDaily`): scored each muscle by what's left of its 10 sets this week (per-muscle since v1.3) minus 48 h fatigue,
     plus small bonuses (side/rear delts, the push/pull lean, a focus); scores exercises by the muscles they hit times
     how often he's done them; picks greedily (one per main-muscle set, at most one new, a focus gets half the picks)
     until the time estimate fills the minutes. `layoutBlocks` pairs best-first: pairs he does (history, then routines),
     same station or kit, push with pull; never the same main muscle, core only with core, heavy barbell lifts only at
     30 min. Tests in `daily.test.ts`.
   - `TodayCard` on Home (the old Suggested card is gone; saved routines are listed under it): name, reason line,
     mini body map, time chips, focus/avoid chips, the plan with Superset and New tags, the ✦ change box
     (then `dailyTweak.ts`, Haiku, checked by `checkPlan`, "Back to the draft"), Start.
   - Rehab dose: `findDoseBlock`/`DEFAULT_DOSE` in `rehab.ts`, also used by `checkPlan`, so archiving routines with a
     dose doesn't lose it.
   - `SetEntry.at`: every tick saves its time (`tick()` in `lib/workout/sets.ts`); an untick or a new set drops it.
   - Archived in the data repo: Upper A, Upper B, Functional, Chest+back+biceps quick, Thursday (the rehab routines
     stay). `RULES` now says to program the functional area only when he asks.
   - Checked at 402×874 with made-up history and the dev Claude mock: focus, avoid, the ✦ change, Back to the draft,
     Start, a tick saving `at`. On his real data (45 min) it gave a machine row, farmer carry +
     lateral raise, incline DB press + incline Y raise (new), plank + side plank, dose. **Stefan needs to try it on his
     phone and say whether the picks and the time feel right.**
6. **v1.1: one Claude button, Home always reachable, the version label shows** (2026-11-22, from Stefan: "too many
   ways to do the same thing", maybe a floating button or one next to the timer or settings; and no way back Home
   without discarding).
   - `ClaudeButton` (✦, accent) in every screen's top bar opens the Ask chat with that screen's context: Home, Body,
     Progress, History (the workout in progress, else everything), the workout header between the title and the timer,
     the routine editor's top bar (plans go into the editor). It replaces Home's ask bar, the workout's bottom "Ask
     Claude" and the routine editor's button; hidden until a key is set. Notes, the picker's "Ask Claude what X is",
     exercise auto-fill and the weekly check-in stay where they are. No floating button: it would sit over the ticks.
   - The first tab is always Home. While a workout is on, a fifth Workout tab (dumbbell, live dot) appears next to it;
     Home keeps its Resume card.
   - The strip behind the status bar is solid `--bg` (no `backdrop-filter`) and the label has its own layer
     (`translateZ(0)`): on his phone it was still hidden after v1.0. Not reproducible in desktop WebKit.
   - Checked at 402×874 in WebKit with the dev Claude mock; screenshots `docs/ui-review/v1.0/05`–`10`. **Stefan needs
     to check the label and the new buttons on his phone.**
7. **v1.0: rows line up, drag keeps the page as it is** (2026-11-22, from Stefan's phone screenshot).
   - Every set row is one grid, `minmax(0,1fr) minmax(0,1fr) 56px`: weight | reps | tick. Bodyweight rows (Pull-up
     negative) now show +kg first, then reps, instead of the narrower `.pair` layout. Hold rows use seconds | play | tick.
   - Dragging a block's ⋮⋮ grip no longer folds every block to a row: the page stays put, the block's place shows
     dashed and a short copy (max 120 px, faded at the bottom) follows the finger. `useLiftBlocks(listRef, enabled,
onMove)` lost its lifting state, `flushSync` and scroll anchoring; `LiftRow` and `.is-lifting` are gone.
   - The version label sits outside the frosted status strip (`App.tsx`): iOS blurred it as a child of a
     `backdrop-filter` element.
   - Checked at 402×874 in WebKit with mouse/pointer drag (synthetic touch didn't start Sortable there); screenshots in
     `docs/ui-review/v1.0/`. **Stefan needs to try the drag on his phone.**
8. **v0.9: the UI review fixes** (2026-11-22, from `docs/ui-review.md`; Stefan said VoiceOver isn't needed, so
   item 4 and every screen-reader-only point were skipped). Tuned for an iPhone 18 Pro (about 402×874 pt) and checked
   there in WebKit; screenshots in `docs/ui-review/v0.9/`.
   - Version label in a status strip under the notch (`.status-strip`, `--top` = the safe-area inset); the sticky
     workout header now sits below it, and `useFollowWorkout` scrolls to the header's stuck position.
   - Set rows: the set label (1, A1, W) lives in the tick until it's done, so the gutter is gone and every stepper
     button is 44 px wide (weight × reps leaves ~40 px for the number). Steppers show a blue ring while typing.
   - **Undo** (`components/workout/useUndo.tsx`): a 6 s toast after Replace, Superset with, Take out of superset,
     Remove last set, Skip/Unskip, Remove and a drag move; Remove no longer needs a second tap. The toast goes when
     anything else changes the workout.
   - Keyboard: `lib/viewport.ts` tracks `visualViewport` (`--vvh`, `--vv-top`, `html.kb-open`), so sheets fit above
     the keyboard, sticky sheet footers stay visible, and the tab bar hides while a field has focus.
   - Contrast: new `--accent-fill`, `--control`, `--pr`, `--heat-text` tokens (button fills, tick and dashed outlines,
     PR badge, stuck tag) and darker `--done`/`--rest`/`--skip`; all ≥ 4.5:1 for text, ≥ 3:1 for outlines.
   - Type scale snapped to 11/13/15/17/20/22/28/34 and no all-caps labels. 44 px targets for link buttons, chips (40),
     segmented controls, the routine card ⋯, the routine editor's steppers (now two columns, labelled "Sets", "Reps",
     "Kg"). "Split" is "Break up". History shows A1/A2 for supersets like the workout.
   - Home shows a sync warning only when something is wrong (`SyncAlert.tsx`: no token with history, sync error,
     offline with changes waiting). Settings: import result shown inline instead of `alert()`; the token and key
     fields mask with `-webkit-text-security` so iOS stops offering to save them as passwords.
   - Second pass (same v0.9, Stefan: "fix those too"): small pills (Stuck, + Station, Keep last weight) keep their look
     but get a 44 px tall tap through a `::before`; Home's rehab card starts from a text button so the suggested card
     keeps the only big Start, the suggested card lists 4 exercises "+ N more", the routine ⋯ menu starts with
     "Start <name>", and an empty "Last 7 days" map says what it's for; the workout ⋯ menu has a Progress tile; Progress
     fades its chip row at the edge, uses 13 px axis text, starts holds and reps at zero and pads weights by ±10%, says
     "Choose" when nothing is picked; the routine editor has one sticky Save at the top (Duplicate / Delete at the
     bottom); Body's 7/30/90 is a 44 px segmented control and "never" reads "not yet"; History's back label is one 44 px
     button; empty History and Progress have a button to move on; Settings' disclosures use the app's chevron.
   - Not done on purpose: the rest timer stays top right (Stefan chose not to start rest on tick); the review's
     "Save routine" wording, because the app calls routines "workouts" everywhere.
   - **Stefan needs to try it on his phone**, especially the keyboard behaviour (only simulated in WebKit) and Undo.
9. **Drag in place, simpler ⋯ menu, superset with anything** (2026-11-21, from Stefan: the Reorder sheet's drag
   "works perfectly", but there was no grip on the normal page and too many taps to get there; the menu was "crazy busy";
   then "just do what you did on the separate reorder page" on the main page).
   - Every card and folded row has the sheet's ⋮⋮ grip at its top left: touch it and drag straight away, every block
     folds to a row, the page scrolls so the row is under the finger, let go (`useLiftBlocks`: SortableJS on the
     `.wo-list`, `handle: '.wo-grip'`, the reorder sheet's options). The first version was hold-the-name-0.3 s; Stefan
     said it still didn't work on his phone, most likely because folding removed the touched element and iOS then
     stops the drag, so the grip now stays put while the cards fold under it. The click after a drop is swallowed. The Reorder button
     and the menu's Reorder entry are gone from the workout; the routine editor keeps `ReorderSheet`. Superset members'
     order inside a superset can no longer be changed in a workout (take one out and add it back). Tried at 375×812 with
     synthetic pointer events and with real `TouchEvent`s on Sortable's touch path (the one iOS Safari takes).
     **Stefan needs to try the grip drag on his phone.**
   - ⋯ menu: Note (accent, same note icon as elsewhere) / How to / Replace tiles, then Superset with… (any other block
     on the same side of the rehab dose, or "Another exercise…" from the library), Take out of superset, Remove last
     set, warm-ups, Log pain, Skip (supersets only; single cards have a Skip button), Remove. Complete all and Add a
     set went (the card has them). `supersetWithNext`, `canSupersetWithNext` and `splitBlock` were removed.
10. **Tidy** (2026-11-21, after Stefan asked whether a full refactor was due: no, it was tidied recently; tidy as you
    go instead). The workout screen's scroll logic is one hook (`useFollowWorkout`); the store is split into types,
    reducer, sync queue and persistence; the routine editor's block edits moved to `lib/routineBlocks.ts` (with tests)
    and its item row to `RoutineItemEditor.tsx`; static inline styles in Progress, the workout screen and the routine
    editor moved to stylesheets. Fixed on the way: finishing the first block re-ran the "arrival" jump, and the
    Progress exercise card had lost its styling when Home's routine cards changed. History, Body and Home still have
    some static inline styles.
11. **SortableJS reorder drag, workout-card usability pass** (2026-11-21).

- On his iPhone the hand-made drag grabbed a row but the sheet wouldn't scroll, so he couldn't steer the drop. He
  picked SortableJS: `ReorderSheet` creates it with `forceFallback` and auto-scroll on the `.sheet`, then undoes
  Sortable's DOM move in `onEnd` and applies `moveBlock` to React state. Tried with synthetic touch-type pointer
  events (the sheet scrolls both ways, rows land right). **Stefan still needs to confirm it on his phone.**
- From a usability review he picked: the current set stays on screen (go-up, stuck and station tags share one line;
  warm-ups fold to "Warm-up 2/3 ✓" once work sets start; after a tick the screen scrolls only if the next set is
  hidden behind the header or the nav); reps get −/+ like kg (weight × reps rows use `.set-row.pair`, narrower
  buttons); a grouped ⋯ menu (Sets / Exercise / Order, then Skip and Remove); folded supersets list one name per
  line; "Keep last weight" in a quiet grey; the header Finish stays grey until 80% of sets are done; a 44 px fold
  chevron; tap a running hold to stop and log it.
- He did **not** pick turning the rest timer on by default; leave it.
- Known, not fixed: opening `/routines/<id>` straight from a not-found route shows an empty editor (the route has
  no key). Minor.

11. **Reorder sheet, folding cards, two-sided holds** (from Stefan's app notes, 2026-11-21).

- Drag-and-drop on the cards (`@dnd-kit`, `BlockDnd.tsx`) is gone: it swapped the list for compact rows mid-drag,
  so things jumped under the finger. Now a **Reorder** button (next to Add exercise, and in each exercise's menu)
  opens `ReorderSheet`: a fixed compact list, drag by the grip or tap ↑/↓, and a Superset menu per exercise
  ("With X", "Join superset B", "Take it out"). Cancel discards. The routine editor uses the same sheet. The
  rehab dose can move but gets no Superset menu and is never offered as a partner.
- Any open card folds by tapping its header or chevron, the current one included.
- `"sides": true` timed exercises (side plank) log left and right seconds apart; the exercise editor has a switch
  for custom ones. Older side-plank logs (one number) still read fine.
- Also from his workout notes: Russian twist cue (one rep = one side); the note reader now drops a message he
  takes back ("scrap that").
- All tried in the browser on a mobile viewport with a made-up workout. Not yet tried on his phone (touch drag).

12. **Stall detection** (`src/lib/stall.ts`, `src/lib/workout/stall.ts`, `src/components/workout/StallSheet.tsx`).
    A "Stuck" tag on the workout card when the last 4 sessions didn't beat the best before them, or reps were missed 2
    sessions running at one weight. The fixes are a ~10% reset, two other sets × reps (saved to the routine), a swap, or
    "Not now". Progress shows a note and greys the stuck points. Claude sees a STUCK list (`aiContext.ts`), and the
    weekly check-in mentions it. `CLAUDE.md` has the full rules.

- **Not yet seen on real data.** As of 2026-11-21 nothing in his history is flagged: his most-done exercises have
  about 2 sessions, and the rules need 4. The first real tags should appear after a few more weeks of training.
  If one looks wrong, check `findStall` against his synced workouts (read-only).
- Swap reuses the existing Replace picker and wasn't tried in the browser. Reset, the rep schemes and the Progress
  note were tested in the browser with made-up workouts.

13. **Codebase tidy** (`a5c756f`). Workout logic is split by concern in `src/lib/workout/`, the workout card in
    `src/components/workout/`, and the CSS in `src/styles/`. ESLint and Prettier were added, and CI lints before
    deploying.
14. **Fixes** (`943715b`). The rehab dose keeps its own blocks when moved. Sync merges fixes made in the repo
    (`merge3`) instead of overwriting them. Walk–jog intervals chain from when the last one ended.
15. **Go-up nudges, personal records, warm-up sets, hamstring rehab phase 4** (`870f540`).

## Open items and ideas

- **v1.7 needs Stefan's verdict.** Ask him: do the plans need fewer swaps, are the supersets doable, and should the Target
  picker move into Today's workout or stay its own tab ("a separate tab for now before going all in on it")?
- **Learning has little to go on yet.** No workout before v1.7 carries its plan. After about two weeks, compare
  `Workout.planned` with what he did and check the thresholds in `learn.ts`.

Ask Stefan before starting anything else new.

- **Turned down (2026-12-02), don't pitch again:** the time estimate on the card, trimming a workout that runs over, a
  nudge to Finish, a plate calculator, effort per set (RPE), a calendar view. Saving Ask chats on the device: he wasn't
  sure it's needed, so it's dropped.

- **Carries as lengths: skipped** (2026-11-21). He does farmer carries on a track of roughly 10 m, so metres stay.
  If he asks again: reps = lengths, with a per-station length.

- **Sharing with a friend: declined for now** (Stefan said "not now" on 2026-11-17). Anyone can already open the URL
  and get their own local copy. But the app is tailored to Stefan:
  - the sync settings default to his data repo;
  - Claude's prompts say "Stefan" and apply his `RULES`;
  - the seed routines include the hamstring rehab, which holds back leg work.

  The plan, if he asks: a profile in Settings (name, editable rules, rehab on or off), a blank sync owner by default,
  and general seed routines for new installs, with nothing changing for him. A friend would need their own private
  data repo and token to sync.

- **Not worth doing:** a body-weight log, and lock-screen alerts.
- **Haiku "stopped working"** (2026-11-17) fixed itself within minutes, with no code change. It was most likely an
  outage or rate limit on Anthropic's side. If it happens again, ask for the exact on-screen message first: credits,
  the key, rate limits and network each show a different message (`toAiError` in `src/lib/claude.ts`).

## How to work on it

- **Before every push:** `npm run check`, then `npm run build`. Use `npm run format` to fix formatting. Prettier skips
  `Icons.tsx`, `src/data/*.json` and `CLAUDE.md`; leave their formatting alone.
- **Version:** bump `APP_VERSION` in `src/version.ts` by 0.1 with each change set that goes to `main`.
- **Deploy:** push to `main`, then follow the run with `gh run watch`. Commit messages are one descriptive line (see
  `git log`) and end with the `Co-Authored-By` line for the model in use.
- **Trying the UI:** run the dev server through the preview tools, on a mobile viewport. Put made-up history in
  localStorage, never Stefan's real data, and clear it afterwards. Test Claude features with `window.__claudeMock`
  (dev only).
- **Reading his data:** reading `stefand94/gym-tracker-data` with `gh api` is fine. Download it to the scratchpad, not
  this repo. Changing it (routines, custom exercises) follows the rules in `CLAUDE.md`: set `updatedAt` to now, PUT
  with the current `sha`, and never change an `id`. Ask before changes he hasn't asked for.
- **Keys:** never enter, store or ask for his GitHub token or Anthropic API key. They live only in that device's
  localStorage. This repo and the site are public, so keep personal details out of commits and this file.
- **New preferences** go in `RULES` in `src/lib/aiContext.ts`. Exercises and routines follow `CLAUDE.md`.
