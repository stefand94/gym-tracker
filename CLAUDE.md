# Gym Tracker — notes for Claude

Stefan's personal gym tracker: a Vite + React + TypeScript PWA on GitHub Pages (`base: '/gym-tracker/'`, HashRouter),
installed on his iPhone. Workout logs sync to the private repo `stefand94/gym-tracker-data` through the GitHub Contents
API (`src/lib/sync.ts`); the app never writes to this repo. Weights are kg. He adds exercises and routines by asking
Claude, not in the app.

**Starting a session? Read `HANDOVER.md`** (state, open items, what he still has to try on his phone). Update it before
you stop.

## Commands
- `npm run check` runs everything CI runs (types, ESLint, Prettier, tests), then `npm run build` (the "chunk over
  500 kB" warning is expected). `npm run format` fixes formatting; Prettier skips `Icons.tsx`, `src/data/*.json`,
  `.claude/` and this file.
- Deploy: push to `main`, then `gh run watch`. Bump `APP_VERSION` in `src/version.ts` by 0.1 for every change set he
  gets (it shows top right, so he can tell what his phone runs). Commit messages are one line, `vX.Y: what changed`.
- Trying the UI: the `dev` server in `.claude/launch.json`, at about 402×874 (his iPhone 18 Pro). Use made-up history
  in localStorage, never his real data, and clear it afterwards. Dev only: `window.__claudeMock = ({ prompt, today,
  model }) => data` answers instead of the API.

## Skills and rules in this repo
- `add-exercise` skill: add or change an exercise in the bundled catalogue (`exercises.json`, `howto.json`, muscles).
- `gym-data` skill: read his history, propose a workout in chat, edit routines or custom exercises in the data repo.
  It and `add-exercise` run on Sonnet.
- `plan-eval` skill (`scripts/plan-eval.ts`): try the daily planner on his real data, read-only. Run it after changing
  the plan prompt, `RULES`/`LEFT_OUT`, learning or the plan checks.
- Hooks (`.claude/settings.json`): Prettier runs on every file Claude edits. A global hook blocks `git add -A`/`.`.
- `.claude/rules/training-logic.md` loads when you touch `src/lib/`: how today's plan, swaps, learning, go-up, stalls
  and the hamstring rehab are meant to behave. Update it when one of those decisions changes.

## Rules
- Never change an exercise `id`: logged workouts reference it.
- Never enter, store or ask for his GitHub token or Anthropic API key. They live only in that device's localStorage.
- This repo and the site are public: keep personal details out of commits, code and these notes.
- Nothing Claude proposes in the app is saved without a tap. A new standing preference of his goes in `RULES` (and a
  dislike or missing kit in `LEFT_OUT`) in `src/lib/aiContext.ts`.
- Desktop WebKit or Chromium can't confirm touch drag, the keyboard or safe areas. Say so and list what he should try
  on his phone.
- Browser tests (Playwright) would need a new dependency and browser downloads: ask first.

## Conventions
- Workout edits that reshape a workout (replace, superset, take out, remove, skip, drag) go through `useUndoable`, so
  they get the Undo toast.
- New blocks go in through `appendBlocks` (before the rehab dose). Import workout logic from `src/lib/workout` and
  state from `src/state/store.tsx`.
- Anything read from outside the app (imports, repo files, the save) is checked in `src/lib/valid.ts`; a new field the
  code relies on needs a check there. Every merge lives in `src/lib/merge.ts`.
- Number boxes go through `src/lib/numField.ts`.
- Styles go in `src/styles/` (one sheet per area, cascade order set in `index.css`); `style={{…}}` only for values
  worked out at runtime.
- Tap targets at least 44 px, type scale 11/13/15/17/20/22/28/34, no all-caps labels, colours from the CSS tokens.
