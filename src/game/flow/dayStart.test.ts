import { describe, expect, it } from "vitest";
import { dayStartState, KNOWN_BY_DAY } from "./dayStart";
import { solveFlow } from "../logic/waterworks";
import { pipeEnv } from "../world/pipeWorld";
import { catcherFlow, toLocal } from "../logic/structures";
import { DAYS, FINALE_CAVE_DAY, FINALE_ESCAPE_DAY } from "../logic/quest";

describe("debug day start", () => {
  it("leaves each day's previous day complete, so the next morning plays", () => {
    for (let n = 2; n <= 9; n++) {
      const s = dayStartState(n);
      expect(s.quest).toEqual({ day: n - 1, done: DAYS.find((d) => d.day === n - 1)!.steps.map((x) => x.id), complete: true });
      expect(s.sleptDay).toBe(n - 1);
    }
  });

  it("knows only the English of the days before", () => {
    const day2 = dayStartState(2);
    expect(day2.known).toEqual(expect.arrayContaining(KNOWN_BY_DAY[1]));
    expect(day2.known).not.toContain("craftAxe");
    expect(dayStartState(4).known).not.toContain("canHelp");
    const day7 = dayStartState(7);
    expect(day7.known).toEqual(expect.arrayContaining(["canHelp", "putHere", "tooLong", "dryFish"]));
    expect(day7.known).not.toContain("flowing");
  });

  it("grows the camp with the story", () => {
    const types = (n: number) => dayStartState(n).buildings!.map((b) => b.type).sort();
    expect(types(2)).toEqual(["campfire"]);
    expect(types(3)).toEqual(["campfire", "shelter"]);
    expect(types(5)).toEqual(["campfire", "shelter", "storage"]);
    expect(types(6)).toEqual(["campfire", "rack", "shelter", "storage"]);
    expect(types(7)).toEqual(["barrel", "campfire", "catcher", "rack", "shelter", "storage"]);
    expect(types(8)).toEqual(["barrel", "bucket", "campfire", "catcher", "rack", "shelter", "storage"]);
    expect(types(9)).toEqual(["barrel", "bucket", "campfire", "catcher", "rack", "shelter", "storage", "tank"]);
    expect(dayStartState(5)).toMatchObject({ coveOpen: true, chestTaken: true, groveOpen: false });
    expect(dayStartState(6)).toMatchObject({ groveOpen: true, barrelTaken: false });
  });

  it("puts Day 7's barrel under the working catcher's stream", () => {
    const b = dayStartState(7).buildings!;
    const catcher = b.find((x) => x.type === "catcher")!;
    const barrel = b.find((x) => x.type === "barrel")!;
    expect(catcherFlow(catcher.heights!, toLocal(catcher, barrel.x, barrel.z)).problem).toBeNull();
  });

  it("seeds the Finale with completed Chapters 1–3 and keeps its items out of teacher starts", () => {
    // Teacher starts (Days 4 and 7) stay before the Finale; Day 9 is post-rescue free play.
    expect(dayStartState(9)).toMatchObject({ rescued: true, enteredCave: true, bag: { torch: 1, radio: 1 } });
    for (const day of [4, 7]) {
      const state = dayStartState(day);
      for (const id of ["metal", "radio", "torch"] as const) expect(state.bag?.[id]).toBeUndefined();
      expect(state.unlocked).not.toContain("torch");
      expect(state.enteredCave).toBe(false);
      expect(state.kai?.have).toBeUndefined();
    }
    const discover = dayStartState(FINALE_CAVE_DAY);
    expect(discover).toMatchObject({ sleptDay: 8, tankFilled: true, enteredCave: false, bag: { wood: 1, leaves: 1 } });
    const escape = dayStartState(FINALE_ESCAPE_DAY);
    expect(escape).toMatchObject({
      sleptDay: FINALE_CAVE_DAY, tankFilled: true, enteredCave: true, caveBoxOpened: true,
      kai: { canTorch: true, have: "radio" }, bag: { torch: 1, metal: 2, radio: 1 }
    });
    expect(escape.unlocked).toContain("signalFire");
  });
});

describe("Chapter 3 day starts", () => {
  it("starts Day 8 with the working bucket pipe, and Day 9 with a line that fills the tank at camp", () => {
    for (const [n, target] of [[8, "bE2eBucket"], [9, "bE2eTank"]] as const) {
      const s = dayStartState(n);
      const flow = solveFlow(s.water!, pipeEnv(s.buildings!));
      expect(flow.fills[target], `day ${n}`).toBe(1);
    }
    expect(dayStartState(9).water!.pipes.length).toBe(5);
  });
});
