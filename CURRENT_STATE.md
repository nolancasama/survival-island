# Current State

## Completed Gameplay (2026-11-29)

- **Chapter 1, Survive (Days 1–3).** Learn to gather and craft, make camp,
  cross the bridge, boil water and cook fish. At bedtime on Day 3, Kai spots
  the shipwreck's boxes. The camera cuts to the cove and floating wreckage
  before the Chapter 1 card leads into Day 4.
- **Chapter 2, A Better Camp (Days 4–6).** Low tide opens the cove. Bring
  the chest home, build a bamboo drying rack, and catch and boil rainwater.
- **Chapter 3, Running Water (Days 7–8).** The path from the pond leads to
  the Upper Stream. On Day 7, plan a pipe, test it with Kai's bucket and open
  the shortcut down the stairs. On Day 8, run a pipe to camp, fill the tank
  and boil its water. The gravity-fed network and containers keep working in
  **free play from Day 9**.
- The title starts Chapters 2 and 3 with the appropriate earlier progress.
  Both support speaking, tapping and classroom pace.
- **Saves v6.** Former Days 4–5 resume at Day 4 morning. Former Days 6 and
  later move back two day numbers. Inventory, buildings, water networks and
  progress facts carry forward. Previously cleared cliff paths remain open,
  and Finale interactions are gated by their story days.

## Preserved Developer Finale

The `?debug=1` picker offers Days 1–9, **Finale: Discover** and
**Finale: Escape**. Discover preserves the torch, cave, metal and radio, and
sleeping advances to Escape. Escape preserves Kai's routes, the rockfall,
the clifftop and the signal fire. The radio works and leads to the existing
helicopter rescue and Rescued card.

## Previous Release (2026-11-29)

Chapter 3 originally shipped as Days 9–10 in PR #5 (merge `88a55f6`). Day numbers below refer to that release.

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

PR #5 was deployed and the live bundle was checked (Upper Stream, `chapter-three`, "The tank is full").
PR CI is light (unit tests + build); run `npm run e2e` locally before merging.

## Testing workflow (from main, 2026-11-28)

Browser tests go through the npm scripts, which take the machine-wide lock and default to hardware Chromium
(`CB_SWIFTSHADER=1` / `npm run e2e:compat` for SwiftShader). See `AGENTS.md` for tiers, the test map and when
to run all of Tier 1. One worker by default.

## Important Decisions

See `DESIGN_DECISIONS.md` for the 2026-11-29 story reorganization and the
detailed Chapter 3 design from 2026-11-28. `EXPANSION_PLAN.md` has the current
story table and proposed milestones.

## Relevant Files

- `src/game/logic/waterworks.ts`, `src/game/world/chapter3.ts`, `src/game/world/pipeWorld.ts` (+ tests).
- `src/game/flow/chapter3.ts`, `chapter3Focus.ts`, `escape.ts`; `src/scene/Chapter3World.tsx`,
  `src/scene/models/chapter3.ts`; `src/ui/PipeBar.tsx`, `src/ui/Screens.tsx`.
- `src/game/flow/dayStart.ts`, `src/game/logic/quest.ts`, `src/game/logic/save.ts` and `src/game/logic/save.test.ts`.
- `tests/e2e/day3.spec.ts` (Chapter 1 ending), `tests/e2e/day4.spec.ts` and
  `tests/e2e/day5.spec.ts` (Finale), `tests/e2e/chapter2.spec.ts` and
  `tests/e2e/chapter3.spec.ts`.

## Known Issues

- Untested on real Chromebooks: speech of the ten new sentences, the pipe bar on touchpads/touch, frame rate
  on the shelf (Apple GPU: shelf with a full network 96 calls / 121k triangles, clifftop 118 / 180k, camp at
  night 106 / 175k), and whether Chapter 3 fits one lesson.
- Day 8 difficulty is unknown: the beach rises toward camp, so a middle-notch line climbs; Kai's hints and
  carrying the tank are the intended ways out.
- Kai's test runs only when you talk to him; only the last piece of a line can turn; no branching UI yet.
- The follow camera can sit inside the shelf's west cliff when looking back west (scenery dithers away).

## Future Milestones

Classroom trials of Chapters 1–3 on Chromebooks are pending. Milestone 5
starts with better housing. Milestones 6–11 expand the settlement, and
Milestone 12 integrates the developer Finale into the final rescue.

## Repository State

- The story reorganization is in the working tree. The earlier Chapter 3
  release was deployed from PR #5.

## Checkpoint

- Updated: 2026-11-29
- Reason: Story reorganized into Days 1–8, with the preserved developer Finale.
