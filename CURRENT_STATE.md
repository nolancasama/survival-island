# Current State

## Current Goal

**Chapter 3 "Running Water"** (Days 9–10, Expansion Plan Milestone 4) and the narrative correction (the rescue
moved to the end of the story) are **live** since 2026-11-29 (PR #5, merge `88a55f6`), with the tick fix.

## Release status (2026-11-29)

1. Branch `feature/chapter3-running-water`, **PR #5** (https://github.com/nolancasama/survival-island/pull/5):
   feature `38f31a2`, merge of main's testing kit `f234fb1`, tick fix `32ee5e9` — all pushed.
2. PR CI on `f234fb1` failed (45 passed, 3 failed, 1 flaky, 49 min at 95% CPU): Day 3 fishing ("automatic cast
   in progress", mode not `busy`), Day 3 save/resume, Day 5 rescue hook ("rescue flight starts"). All of them
   pass locally. Suspect: since the testing kit, CI runs Playwright without SwiftShader flags on a GPU-less
   runner (`check-pr.yml` calls `npm run e2e`); possibly also the always-mounted `Chapter3World` load.
3. Local `npm run e2e` on `f234fb1` (GPU, ANGLE Metal A18 Pro, 1 worker): 48/49 in 8.3 min. The failure
   (Chapter 2 Day 8, "Get water" missing at the barrel) was a **real bug, live since Chapter 2**: the Chapter 2
   and 3 ticks started each frame from the store but stored only every 0.25 s, so barrels/tanks filled and fish
   dried ~15× too slowly at 60 fps (and a rained-out fire could stay lit). Fixed in `32ee5e9` (stored
   quarter-second steps); chapter2 + chapter3 specs 7/7 on GPU, typecheck and unit tests pass.

**Done:** merged, deployed, live bundle checked (Upper Stream, `chapter-three`, "The tank is full").
**Left:** remove the two Playwright lines (`npx playwright install …`, `npm run e2e`) from `.github/workflows/check-pr.yml`
(decision 2026-11-29). The `gh` token lacks the `workflow` scope, so push it after `gh auth refresh -s workflow`
or edit it in GitHub's web editor.

## What Changed (2026-11-28)

- **The rescue moved to the end of the story.** Day 5 keeps the rockfall, signal fire and clifftop; the radio
  answers once and fades ("I can't … hear … you"), a camera cut shows the wreck's boxes in the next cove (with
  floating wreckage at its mouth in Chapter 1), and the **Chapter 1 card** follows (no sleep). Fact `radioTried`;
  `rescued` and the whole helicopter sequence are kept for the final chapter (`rescue()` in `flow/escape.ts`,
  played by the e2e hook `playRescue`).
- **Chapters are lessons:** cards at the ends of Days 5, 8 and 10 (`chapterEndingOn`, button `next-chapter`);
  title teacher starts for Chapter 2 and **Chapter 3** (`chapter-three`); debug picker Days 1–11.
- **Chapter 3:** the Upper Stream shelf above the beach's west headland (high waterfall, pool, stream with a
  ford, lower falls, table rock, two intakes), reached the long way from the pond; the rock stairs to the beach
  open on Day 9 by cutting fallen bamboo (+4 poles). Day 9: "What can you see?", "Let's build a pipe.", Kai's
  bucket test pipe (default post too high, one notch lower works, two too low). Day 10: 6 poles, a pipe down the
  stairs to Kai's tank (or carry the tank with Kai), the camera follows the water, "The tank is full.", boil.
  Free play from Day 11; the network keeps refilling the tank.
- **Modular pipes:** `logic/waterworks.ts` (pure, unit-tested): five post notches, long/short pieces, 16 aiming
  directions, snapping, deterministic flow (climbing pipes overflow, open ends pour, rims), Kai's diagnosis,
  branches in the model only. `world/pipeWorld.ts` adapts it to the world; `ui/PipeBar.tsx` is the UI.
- **Saves v5:** v4 rescued → `radioTried`; v4 free play (Day ≥ 9) → Day 9 morning; the network is saved.
- Tests: 224 unit tests; e2e `chapter3.spec.ts` (3 tests), Day 5 rewritten plus a rescue-hook test, others
  updated for v5. `scripts/shots-ch3.mjs` renders the region and budget views (GPU).

## Testing workflow (from main, 2026-11-28)

Browser tests go through the npm scripts, which take the machine-wide lock and default to hardware Chromium
(`CB_SWIFTSHADER=1` / `npm run e2e:compat` for SwiftShader). See `AGENTS.md` for tiers, the test map and when
to run all of Tier 1. One worker by default.

## Important Decisions

`DESIGN_DECISIONS.md` "2026-11-28 — Narrative correction and Chapter 3 (Milestone 4) design", including
"Changes made while building"; the testing workflow entries follow it. `EXPANSION_PLAN.md` has the corrected
story table.

## Relevant Files

- `src/game/logic/waterworks.ts`, `src/game/world/chapter3.ts`, `src/game/world/pipeWorld.ts` (+ tests).
- `src/game/flow/chapter3.ts`, `chapter3Focus.ts`, `escape.ts`; `src/scene/Chapter3World.tsx`,
  `src/scene/models/chapter3.ts`; `src/ui/PipeBar.tsx`, `src/ui/Screens.tsx`.
- `tests/e2e/chapter3.spec.ts`, `tests/e2e/day5.spec.ts`; `scripts/shots-ch3.mjs`.

## Codex / Delegated Work

None. The user said "no router for now since no usage"; Claude built everything directly.

## Known Issues

- Untested on real Chromebooks: speech of the ten new sentences, the pipe bar on touchpads/touch, frame rate
  on the shelf (Apple GPU: shelf with a full network 96 calls / 121k triangles, clifftop 118 / 180k, camp at
  night 106 / 175k), and whether Chapter 3 fits one lesson.
- Day 10 difficulty is unknown: the beach rises toward camp, so a middle-notch line climbs; Kai's hints and
  carrying the tank are the intended ways out.
- Kai's test runs only when you talk to him; only the last piece of a line can turn; no branching UI yet.
- The follow camera can sit inside the shelf's west cliff when looking back west (scenery dithers away).

## Next Steps

2. Classroom trials of Chapters 1–3 on Chromebooks; record findings.
3. Fix what the trial shows; then a design pass for Milestone 5 (better housing).

## Repository State

- `main` at the PR #5 merge; branch `feature/chapter3-running-water` merged.

## Checkpoint

- Updated: 2026-11-29
- Reason: Chapter 3 released.
