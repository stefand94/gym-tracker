---
name: plan-eval
description: >-
  Try the daily workout planner on Stefan's real synced history, read-only: rebuild the exact prompt the app sends,
  have Sonnet answer it a few times, put each answer through the app's own checks and judge the plans against his
  rules. Use after changing the plan prompt, aiContext RULES/LEFT_OUT, learning or the plan checks, or when he says the
  plans feel samey, wrong or keep picking the same exercise.
argument-hint: "[minutes] [focus] [avoid,avoid] [runs]"
---

# Plan eval

Read-only. Nothing goes to the data repo, his device or this repo (his data stays in the scratchpad).
His API key is never used: a Sonnet subagent stands in for the app's plan model, so say the results are a close stand-in,
not the app's own call.

1. **Copy his data** into the scratchpad (fresh each time):
   `gh repo clone stefand94/gym-tracker-data <scratchpad>/gymdata -- --depth 1 -q`
2. **Build the prompt** (minutes default 45; focus is an area or `-`; avoid is a comma list of areas or kit):
   `npx vite-node scripts/plan-eval.ts prompt <scratchpad>/gymdata <scratchpad>/pe 45 [focus] [avoid]`
   It writes `system.txt`, `prompt.txt`, `schema.json` and the app's own `draft.json`.
3. **Get answers.** Start 3 Sonnet subagents at once (`model: sonnet`; Haiku only if he asks). Each reads the three files
   in full, answers as the app's model would, and writes only the JSON to `<scratchpad>/pe/answer-N.json`. No other
   files, no commands.
4. **Check each one:**
   `npx vite-node scripts/plan-eval.ts check <scratchpad>/gymdata <scratchpad>/pe <scratchpad>/pe/answer-N.json 45 [focus] [avoid]`
   It prints the plan after the app's checks, `appChanged` (what the checks had to fix), unknown ids, left-out kit asked
   for, exercises new to him, whether it starts with a main lift, and what repeats his last two sessions.
5. **Judge** each plan against `RULES` and `LEFT_OUT` (`src/lib/aiContext.ts`), the MUSCLE LOAD and rest rules in
   `system.txt`, the rehab (legs held back, the dose at the end) and his notes. Across the runs, look for the same
   exercise in every plan (and in `draft.json`), plans the checks had to fix a lot, and muscles far behind that no plan
   trains.
6. **Report** in a few lines: what's good, what's wrong (with the exercise and the rule), and the one change you'd make
   (to the prompt, `RULES`, the checks or the draft). Change nothing until he says yes. Delete `<scratchpad>/gymdata`
   and `<scratchpad>/pe` at the end.
