# Survival Island

A 3D survival crafting adventure for Japanese grade 5–6 students learning
English. The player is shipwrecked on a tropical island: explore, collect,
craft, build a camp, help Kai, and turn the camp into a working settlement. English is how you act. You say
"Get the wood." to pick up your first log, "I want to make a campfire." to
craft it, and "I need water." when you are stuck.

The story has three classroom chapters. **Survive** (Days 1–3) begins with
the shipwreck and ends when Kai spots the wreck's boxes in the next cove.
**A Better Camp** (Days 4–6) covers Shipwreck Cove, the Bamboo Grove and the
rain catcher. **Running Water** (Days 7–8) takes students to the Upper Stream
to design bamboo pipes and bring water to camp. Free play begins on Day 9.
Classroom mode uses smaller counts and automatic hints. School hardware
trials remain.
See `CURRENT_STATE.md`.
Design decisions and the reasons for them are in `DESIGN_DECISIONS.md`.
The long-term expansion plan (Robinson Crusoe-style settlement: new areas,
construction, water engineering, more survivors) and its roadmap are in
`EXPANSION_PLAN.md`; Chapters 2 and 3 are its first parts.

## Play

```
npm install
npm run dev          # http://localhost:5173
```

- Walk: WASD / arrow keys (Shift to run) · Look: drag · Zoom: mouse wheel
- Use / talk / build / fill / fish / cook / sleep: **E** · Eat or drink the first food in bag order: **F**
- "I need…": **Q** · Make (craft): **C** · Settings: **Esc**
- Click water in the bag to drink, or grilled fish to eat. Raw fish needs a lit campfire.
- Speak: press **Space** (or the mic button) once, then say the sentence
- Placing a building: walk to choose the spot, **R** turns it, **E** puts it down
- Building a pipe (Chapter 3): **E** at a rock where water spills, or at a pipe's end,
  then walk to aim it · **T** long/short · **X** higher · **Z** lower · **E** put ·
  **Backspace** back · **Esc** done. **E** at a post: **X/Z** height, **Q/R** turn the
  last piece, **Delete** take it off, **E** add a pipe.
- Touch: left stick, the hand button to use things, the run toggle

The title has teacher starts for **Chapter 2** (Day 4) and **Chapter 3**
(Day 7). Each begins with the earlier chapters complete.

**Answer by Speaking / Tapping** on the title screen is the teacher's choice.
Tapping (mic-free) keeps the same progression. Students pick the right
sentence for the picture, so they still have to read and understand. A blocked
or missing microphone switches to tapping automatically.

**Classroom mode** is a separate teacher toggle on the title screen and in
Settings, switchable during play. It uses smaller recipe and gather counts,
slower food drain, shorter days and automatic hints after 20 seconds without
quest progress during live play. The HUD and recipe cards show the active counts.

## Developer Finale

The `?debug=1` title picker offers Days 1–9 plus **Finale: Discover** and
**Finale: Escape**. These preserved scenes are available through developer
entry points. The planned final rescue milestone will integrate them into
the story.

- In Discover, make a torch and use **E** at the cave entrance. Walk into its
  entrance light to leave. The clock pauses inside, and saving there resumes
  at the cave mouth with discoveries kept. Sleep to reach Escape.
- In Escape, ask Kai for help at the rockfall, climb the path and use **E** at
  the signal pad with a crafted signal fire in your bag. The successful radio
  call leads to the helicopter rescue and the Rescued card.

## Test

```
npm test             # unit tests (Vitest), including quests, crafting, saves and v6 migration
npm run typecheck    # TypeScript, including the E2E specs
npm run build        # TypeScript + production bundle
npm run e2e          # build + Playwright functional tests (see the test map in AGENTS.md)
npm run shots        # story, Finale and classroom screenshots into .tmp/shots
                     # options: node scripts/shots.mjs <url> 1024x768 --touch --tap
npm run shots:world  # world/detail views and rendering counts, including wreck, bridge and pickups on slopes
node scripts/shots-ch3.mjs http://localhost:5287/   # the Upper Stream, pipes and water, and draw-call worst cases
                     # (needs `npx vite --port 5287`; GPU by default, CB_SWIFTSHADER=1 for SwiftShader)
```

Test-only URL flags: `?e2e=1` exposes `window.__si` (state + teleport helpers),
`?fast=1` skips pauses and auto-advances dialogue.
The read-only `state()` surface includes quest steps and counters, Kai's memory,
`fishing.phase`, `fishRests` (live seconds left), `freePlay`, clock and sleep state,
`inCave`, `enteredCave`, `caveBoxOpened`, `classroom`, `stepIdleSeconds` and
`automaticHintCount`. These expose story and automatic-hint state for acceptance.
Finale: Escape uses `kaiStage`, `kaiAt`, `kaiRouteEmpty`, `cliffOpen`, `reachedClifftop`,
`signalLit`, `radioTried`, `rescued`, animation timestamps and `rescue.phase` / `elapsed` /
`duration`. Prompt speaker/gloss and screen fade are also readable. `chapterThree`
holds the water network, the laying UI and preview plan, fills, pours, overflows
and each container's diagnosed problem; `setPipeDir`, `buildLine`, `settleWater`,
`setContainerWater`, `finishKaiRoute` and `startChapterThree` drive it.
`playRescue` stages the helicopter sequence for testing.
`startDay(4)` and `startDay(7)` start Chapters 2 and 3 with the prior chapters'
facts. `startDay(-2)` and `startDay(-1)` begin the Finale mornings. Pass `true`
as the second argument to select classroom pace. `world()` supplies stable
target IDs, cave entry/exit coordinates, Kai routes and the cliff/rescue points.
The screenshot script covers Chapter 1 through the cove reveal and Chapter 2
morning, both Finale routes through the rescue, and a Day 1 classroom pass.
Browser acceptance and screenshot execution belong to the controller.
Claude performs the final aesthetic review.

## Deploy

`.github/workflows/deploy-pages.yml` tests, builds and deploys `dist/` to
GitHub Pages on a push to `main`. The deploy job is skipped while the
repository is private. The build uses a relative base, so it works from any
Pages sub-path or a plain folder.
