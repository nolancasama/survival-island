# Current State

## Story (2026-12-07)

- **Chapter 1, Survive (Days 1–3).** Gather, craft, make camp, cross the
  bridge, boil water, cook fish. Day 3 ends with sleep and the Chapter 1 card
  (no cove reveal).
- **Chapter 2, A Better Camp (Days 4–6).** Day 4 morning: Kai spots the
  shipwreck boxes, the cove camera shot plays, low tide opens the passage.
  Open **the small box** first, then carry **the big box** to camp. Day 5
  bamboo grove and drying rack; Day 6 rain catcher and boiling.
- **Chapter 3, Running Water (Days 7–8).** Day 7 is guided: only the upper
  intake works, Kai's bucket is fixed, one long pipe at the default height
  fills it when aimed at it (a miss says so at once). Day 8: both intakes,
  full editing, the pipe to camp, the tank and boiling.
- **Finale: Discover → Finale: Escape** (unnumbered, IDs −2/−1) follow Day 8
  in normal play: torch, cave, metal, radio; rockfall, clifftop, signal fire,
  radio, helicopter, Rescued card.
- **Free play from Day 9** after "Continue exploring", on the same island.
  The `rescued` fact marks post-story play; the rescue never repeats.

## Saves

Still v6 (`si.save.v6`); no schema change. `finaleForUnrescued` moves any
Day 9+ save without the rescue (from before the Finale joined the story) to
the Finale: Discover morning with its whole island. Finale saves resume for
everyone (the `?debug=1` load gate is gone). The debug picker's Day 9 is
post-rescue free play.

## Playtest fixes (2026-12-07 brief, branch `feature/playtest-fixes`)

Speech: no automatic reading of target sentences; TTS and recognition never
overlap (session tokens, cancel-and-wait); only final, word-bearing wrong
answers count toward the tap fallback; Cancel (recording) and Close
(interaction prompts) buttons, Escape too. Input: held keys/joystick are
cleared by any busy period or mode change. World: Kai's lean-to roof
z-fighting fixed, sleeping inside the tent at any rotation, bamboo trail gap
fixed and harvestable clumps marked, construction sites show stakes, cord and
ghost parts. Wording: player-facing "build" is now "make" ("build" still
accepted by speech). Details and causes: `DESIGN_DECISIONS.md` 2026-12-07.

## Testing

Browser tests go through the npm scripts (machine-wide lock, hardware
Chromium by default); see `AGENTS.md` for tiers and the test map. Playtest
evidence screenshots are written to `.tmp/shots/playtest/`.

## Known Issues

- Nothing here has been validated on a real Chromebook or with a real
  microphone: speech timing, the new Cancel/Close buttons on touchpads,
  frame rate with construction ghosts, classroom pacing of the Finale.
- The Finale has not been playtested as part of a full classroom run; the
  continuous Day 8 → Finale → rescue → Day 9 path is covered in parts by
  `chapter3.spec.ts` (Day 8 → Discover) and `day5.spec.ts` (rescue → Day 9).
- Kai following the player's path while co-carrying can look odd on sharp
  reversals; the follow camera can sit inside the shelf's west cliff.
- Draw-call headroom is small (clifftop ~118/120 calls).

## Next Steps

1. Classroom trial of Days 1–8 and the Finale on school Chromebooks with real
   microphones; record findings.
2. Milestone 5 (better housing) needs a design pass before building; new
   chapters go before the Finale.

## Codex / Delegated Work

Codex built speech/input (worktree branch `feature/playtest-speech`, merged)
and most of the Chapters 1–2 fixes before hitting its usage limit
(2026-12-07, resets 2026-12-10). Claude reviewed and accepted that work and
finished the rest directly. Nothing delegated is pending.

## Checkpoint

- Updated: 2026-12-07
- Reason: playtest fixes and Finale integration.
