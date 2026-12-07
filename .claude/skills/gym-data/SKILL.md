---
name: gym-data
description: >-
  Read or change Stefan's synced training data in the private repo stefand94/gym-tracker-data: his workout history and
  notes, routines, custom exercises, pinned videos and plan preferences. Use when he asks what he trained, wants a
  workout proposed in chat, or asks to change a routine or review his custom exercises.
model: sonnet
---

# Stefan's data repo — `stefand94/gym-tracker-data`

- **Reading is fine.** Download to the scratchpad, never into this repo:
  `gh api repos/stefand94/gym-tracker-data/contents/<path>` (base64 `content`, plus the `sha` you need to write).
- **Writing:** only what he asked for. PUT the whole file back with the current `sha`, set `updatedAt` to the current
  ISO time, keep every entry, never change an `id`. Ask before any change he hasn't asked for.
- This repo is private, but the app repo is public: don't copy his data or health details into the app repo.

## Reading his history

`gh api repos/stefand94/gym-tracker-data/contents/workouts/<year>` lists workout files; each is a `Workout`
(`src/types.ts`). Sets ticked from v1.2 carry `at` (ISO time of the tick), for working out how long sets and rests
really take. Only sets with `done: true` count; items with `status: "skipped"` count for nothing.
Notes are chats: `WorkoutItem.noteThread` / `Workout.noteThread` (`{ from: 'me' | 'claude', text, at }`, Claude's empty
text = read, nothing to say); `note` always holds just Stefan's messages, one per line — read that. `noteSuggestions`
are the chips Claude read out of the note, waiting for a tap. Read them; they're often why a number looks odd.

## Proposing a workout in chat

Read the last 7–14 days of workouts and notes first. Follow his standing rules in `RULES` and `LEFT_OUT`
(`src/lib/aiContext.ts`), the weekly targets in `src/data/muscles.ts`, and the rehab state (legs held back while a rehab
is unfinished, the rehab dose at the end). Show it in chat; change nothing until he says yes. If he states a new
standing preference, add it to `RULES` / `LEFT_OUT` in the app too.

## Routines — `routines/<id>.json`

The app keeps routines as synced user data (one file per routine). **Edit them there, not in
`src/data/routines.json`**, which is only the seed for a fresh install. Always set `updatedAt` to the
current ISO time when changing one (the app also takes a repo copy when it has no unsynced edit of its own).
Deleting = `"archived": true` (don't remove the file, or the app re-uploads its copy). Read/write with
`gh api repos/stefand94/gym-tracker-data/contents/routines/<id>.json` (PUT needs the current `sha`).
New routine ids must not collide with bundled seed ids. Same shape as below.

Shape (the bundled seed in `src/data/routines.json` uses the same):

```json
{ "id": "push", "name": "Push", "description": "optional subtitle",
  "blocks": [
    { "items": [{ "exerciseId": "barbell-bench-press" }] },
    { "superset": true, "items": [{ "exerciseId": "lateral-raise" }, { "exerciseId": "triceps-pushdown", "sets": 3, "reps": 12, "weight": 20 }] }
  ] }
```

Stefan can also build and edit routines in the app (`src/screens/RoutineEditor.tsx`) and update one from the finish
screen, so read the repo copy before changing a routine.

## Custom exercises — `exercises/custom.json`

Exercises Stefan creates in the app are stored there (`custom: true`, `reviewed: false`), quick-entered
with rough muscles. To review: read the file, fix `type`, `equipment`, `primary`/`secondary`, `cue`,
`defaults`, set `reviewed: true`, bump `updatedAt`, and PUT it back (keep every entry; never change an
`id`). Optionally promote a reviewed one into `src/data/exercises.json` with the same id — bundled
entries win the lookup. Use his logged sets of it (workouts reference the id) to sanity-check.

## Other files

- `exercises/videos.json`: videos he pinned in the app, `{ "<exerciseId>": { "url", "updatedAt" } }`, empty url = removed.
- `exercises/plan-prefs.json`: his corrections to what the planner learned,
  `{ "<exerciseId>" or "a|b" (sorted): { "plan": "more|less|never|auto", "updatedAt" } }`. They win over the logs.
