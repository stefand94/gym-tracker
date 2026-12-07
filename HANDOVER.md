# Handover

Where the gym tracker stands. Read `CLAUDE.md` first (commands, rules, the skills and the training-logic rule). This
file is the current state only: rewrite it, don't append. Older detail is in `git log` (each release commit says what
it did) and in this file's history.

_Last updated 2026-12-07._

## State

- **v1.9 is live** (deployed 2026-12-02, GitHub Pages run green). `npm run check` passed with 256 tests; `npm run build`
  passes. Rechecked 2026-12-07 in the built-in browser at iPhone 18 size (402×874), light and dark, on a fresh install:
  Home, a workout (tick, +/−, typed weight, ⋯ menu, How-to, Finish), History, Target, Body, Progress, Settings. No
  console errors, no sideways overflow. Test data cleared afterwards.
- v1.8 changed how updates arrive. Anyone still on v1.7 must fully close and reopen the app (twice if needed); from
  v1.8 on, Home offers "Update".
- `docs/code-review.md` (2026-12-02): 25 findings, a test audit, ideas and a suggested order. v1.8 fixed 1–4, v1.9
  fixed 5–11 and 13–16. **Still open: 12, 17–25 and the polish list, planned as v2.0 in that order.**
- Stefan uses the app on his phone, often while driving the session over Remote Control. Keep replies short and ask
  one clear question when something is his call.

## Releases so far (newest first)

| Version | What                                                                                                      | Checked                                       |
| ------- | --------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| v1.9    | Workout screen and rehab pain fixes (review findings 5–11, 13–16)                                         | Browser, 402×874, made-up data                |
| v1.8    | Data safety: imports, repo files and the save are checked; backup copy; error screens; "Update" prompt    | Browser with two builds; not with a real sync |
| v1.7    | One plan per day (length only adds or trims), swaps on the card, superset kit rules, learning, Target tab | Browser with the mock; not a real Sonnet call |
| v1.6    | `LEFT_OUT` (no Pallof press, no sliders), free weights over cables, lagging muscles first                 | Prompt on his real data                       |
| v1.5    | Higher weekly targets, more variety, rehab doses count half, his real pace                                | Browser, made-up history                      |
| v1.4    | Phase 2 + 3 rehab dose in every normal workout                                                            | Browser, made-up history                      |
| v1.3    | Sonnet plans the day; a model per task in Settings                                                        | Browser with the mock                         |
| v1.2    | Today's workout built from the week's load; old routines archived                                         | Browser with the mock                         |
| v1.1    | One ✦ Claude button per screen; Workout tab while a workout runs                                          | WebKit                                        |
| v1.0    | Set rows in three columns; dragging keeps the page still                                                  | WebKit                                        |
| v0.9    | UI review fixes (`docs/ui-review.md`): 44 px targets, Undo, keyboard handling, contrast                   | WebKit                                        |

## Waiting on Stefan

- **His verdict on v1.7:** do the plans need fewer swaps, are the supersets doable, and should the Target picker move
  into Today's workout or stay its own tab ("a separate tab for now")?
- **How v1.5's variety feels:** he said the plans "have been ok" but he kept training the same things.
- **On his phone, never checked there:** the ⋮⋮ grip drag, scrolling with a sheet open, Undo, the keyboard with sheets
  (a typed weight should keep the sheet above the keyboard), the version label under the notch, the "Update" prompt,
  Sonnet's plans and the rehab dose.

## Next up

1. v2.0: the rest of `docs/code-review.md` in its suggested order (12, 17–25, then the polish list).
2. About two weeks after v1.7 (mid-December): compare `Workout.planned` with what he actually did, and check the
   thresholds in `src/lib/learn.ts`. No workout before v1.7 carries its plan. **Scheduled** as the desktop app's
   one-off task "Gym tracker: planned vs done check" (15 Dec 2026, 09:00, read-only report).
3. Stall tags need 4 sessions of an exercise. When the first real ones show, check `findStall` against his synced
   workouts (read-only).
4. First `plan-eval` run (2026-12-07, one Sonnet answer, 45 min): the checks had nothing to fix, it started with
   bench and added one new exercise (hanging knee raise). The app's own draft still includes farmer carry.

Ask Stefan before starting anything else new.

## Decided against (don't pitch again)

- Turned down 2026-12-02: the time estimate on the card, trimming a workout that runs over, a nudge to Finish, a
  plate calculator, effort per set (RPE), a calendar view, saving Ask chats on the device.
- Not worth doing: a body-weight log, lock-screen alerts. The rest timer stays off by default.
- Carries stay in metres (he uses a ~10 m track). If he asks again: reps = lengths, with a length per station.
- Sharing with a friend: "not now" (2026-11-17). The app is tailored to him (sync defaults to his repo, prompts use
  his `RULES`, the seed routines include the rehab). If he asks: a profile in Settings (name, editable rules, rehab
  on/off), a blank sync owner by default and general seed routines, with nothing changing for him.

## Gotchas

- **iOS Simulator: not usable yet.** Full Xcode 27.2 is installed, selected (`xcode-select`) and its licence accepted
  (2026-12-07), but its first-launch components and the iOS platform aren't installed. Stefan chose to leave the
  simulator for now: test in the built-in browser at 402×874 and on his phone. Only if a Safari-only bug turns up: he
  opens Xcode once, lets it install components, and downloads iOS (Settings › Components, ~8–10 GB).
- Other sessions push to main too (the notes commit `43edb39` landed mid-session on 2026-12-07). `git fetch` before
  saying what's on main, and fast-forward a worktree branch before editing shared files like this one.

- iOS stops a touch drag if the touched element leaves the page, so the drag grip must stay put while cards fold.
  Synthetic touch doesn't start SortableJS in desktop WebKit; use pointer events there, and still ask him to try it.
- iOS blurred the version label when it sat inside a `backdrop-filter` element. It now sits outside the status strip.
- Weekly load is a rolling 7 days, so a muscle can look on target and fall well behind the next day.
- `farmer-carry` came up in every draft on his real data (seen, not changed).
- If Claude in the app "stops working", ask for the exact on-screen message first: credits, the key, rate limits and
  network each show a different one (`toAiError` in `src/lib/claude.ts`). The one outage so far (2026-11-17) fixed
  itself.
- Known, minor: opening `/routines/<id>` straight from a not-found route shows an empty editor (the route has no key).
