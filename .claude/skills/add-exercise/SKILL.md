---
name: add-exercise
description: >-
  Add an exercise to the bundled catalogue (src/data/exercises.json + howto.json) or change one, including new muscles and
  promoting a reviewed custom exercise. Use when Stefan asks for a new exercise, a different cue or default, a how-to, or
  a muscle the body map lacks.
model: sonnet
---

# Adding or changing a bundled exercise

1. Check it isn't already there (search `name` and `aliases` in `src/data/exercises.json`, and his custom ones in the
   data repo, see the `gym-data` skill). If it exists as a custom exercise, promote it with the **same id**.
2. Add the entry and its how-to as below. Never change an existing `id`.
3. `npm run check` (a test checks muscle ids, routine references and that every exercise has a how-to).
4. Bump `APP_VERSION` and ship it like any other change.

## Entry shape — `src/data/exercises.json`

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

## Muscles

Muscle ids (`src/data/muscles.ts`, drawn in `src/components/BodyMap.tsx`):
neck, traps, frontDelts, sideDelts, rearDelts, chest, biceps, triceps, forearms, lats, upperBack,
lowerBack, abs, obliques, glutes, abductors, adductors, quads, hamstrings, calves.
Adding a new muscle means adding it to `muscles.ts` **and** drawing its region in `BodyMap.tsx`.

Push / pull / legs / core (picker filter, Body balance card) is derived from `primary` muscles in
`src/lib/groups.ts` — no tag to set; a new muscle also needs a group there.

## Promoting a custom exercise

Optionally promote a reviewed one from `gym-tracker-data/exercises/custom.json` into `src/data/exercises.json` with the
same id — bundled entries win the lookup. Use his logged sets of it (workouts reference the id) to sanity-check.
