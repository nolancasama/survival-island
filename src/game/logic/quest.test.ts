import { describe, expect, it } from "vitest";
import {
  CHAPTERS, FINALE_CAVE_DAY, FINALE_ESCAPE_DAY, START_QUEST, advanceDay, currentStep,
  dayDef, evaluate, isStoryDay, newlyDone, nextDayNumber, readyToSleep, stepGoal, type Facts
} from "./quest";
import { craft } from "./crafting";
import type { Bag } from "../types";

const facts = (f: Partial<Facts> = {}): Facts => ({ ate: 0, metKai: false, bag: {}, crafted: [], placed: [], litFires: 0, pathCleared: false, bridgeBuilt: false, builtShelters: 0, gotWater: 0, drank: 0, caught: 0, cooked: 0, sleptDay: 0, ...f });

describe("quest (Day 1)", () => {
  it("starts at 'Eat something'", () => {
    expect(currentStep(START_QUEST)?.id).toBe("eat");
  });

  it("plays through the whole day in order", () => {
    let q = START_QUEST;
    let bag: Bag = {};
    q = evaluate(q, facts({ ate: 1 }));
    expect(currentStep(q)?.id).toBe("kai");
    q = evaluate(q, facts({ ate: 1, metKai: true }));
    expect(currentStep(q)?.id).toBe("wood");
    bag = { wood: 3, stone: 2 };
    q = evaluate(q, facts({ ate: 1, metKai: true, bag }));
    expect(currentStep(q)?.id).toBe("craft");
    bag = craft(bag, "campfire", ["campfire"])!;
    q = evaluate(q, facts({ ate: 1, metKai: true, bag, crafted: ["campfire"] }));
    expect(currentStep(q)?.id).toBe("place");
    expect(q.complete).toBe(false);
    q = evaluate(q, facts({ ate: 1, metKai: true, bag: {}, crafted: ["campfire"], placed: ["campfire"] }));
    expect(currentStep(q)?.id).toBe("light");
    q = evaluate(q, facts({ ate: 1, metKai: true, crafted: ["campfire"], placed: ["campfire"], litFires: 1 }));
    expect(currentStep(q)?.id).toBe("sleep");
    q = evaluate(q, facts({ ate: 1, metKai: true, crafted: ["campfire"], placed: ["campfire"], litFires: 1, sleptDay: 1 }));
    expect(q.complete).toBe(true);
    expect(currentStep(q)).toBeNull();
  });

  it("steps are sticky: spending wood on the campfire never un-ticks 'Get wood'", () => {
    let q = evaluate(START_QUEST, facts({ bag: { wood: 3 } }));
    expect(q.done).toContain("wood");
    q = evaluate(q, facts({ bag: {} }));
    expect(q.done).toContain("wood");
  });

  it("steps can finish out of order (gathering before meeting Kai)", () => {
    const q = evaluate(START_QUEST, facts({ bag: { wood: 3, stone: 2 } }));
    expect(q.done).toEqual(["wood", "stone"]);
    expect(currentStep(q)?.id).toBe("eat");
  });

  it("returns the same object when nothing changed (no needless re-renders)", () => {
    const q = evaluate(START_QUEST, facts({ ate: 1 }));
    expect(evaluate(q, facts({ ate: 1 }))).toBe(q);
  });

  it("reports newly done steps", () => {
    const a = evaluate(START_QUEST, facts({ ate: 1 }));
    const b = evaluate(a, facts({ ate: 1, metKai: true, bag: { wood: 4 } }));
    expect(newlyDone(a, b)).toEqual(["kai", "wood"]);
  });
});

describe("Finale quests", () => {
  it("ticks Discover in order and requires a Finale sleep", () => {
    let q: import("./quest").QuestState = { day: FINALE_CAVE_DAY, done: [], complete: false };
    q = evaluate(q, facts({ crafted: ["torch"] }));
    q = evaluate(q, facts({ crafted: ["torch"], enteredCave: true }));
    q = evaluate(q, facts({ crafted: ["torch"], enteredCave: true, bag: { metal: 2 } }));
    q = evaluate(q, facts({ crafted: ["torch"], enteredCave: true, caveBoxOpened: true, bag: { metal: 2 } }));
    q = evaluate(q, facts({ crafted: ["torch"], enteredCave: true, caveBoxOpened: true, kaiHave: "radio", bag: { metal: 2 } }));
    expect(q.done).toEqual(["torch", "cave", "metal", "radio", "showKai"]);
    expect(evaluate(q, facts({ sleptDay: 8 })).complete).toBe(false);
    q = evaluate(q, facts({ sleptDay: FINALE_CAVE_DAY }));
    expect(q.complete).toBe(true);
    expect(advanceDay(q, facts()).day).toBe(FINALE_ESCAPE_DAY);
  });

  it("uses classroom counts and completes Escape on rescue", () => {
    const discover = evaluate({ day: FINALE_CAVE_DAY, done: [], complete: false }, facts({ enteredCave: true, caveBoxOpened: true, kaiHave: "metal", bag: { metal: 1 }, crafted: ["torch"], classroom: true }));
    expect(discover.done).toEqual(["torch", "cave", "metal", "radio", "showKai"]);
    const reached = facts({ cliffOpen: true, bag: { wood: 4, leaves: 3 }, crafted: ["signalFire"], reachedClifftop: true, signalLit: true, radioTried: true });
    const q = evaluate({ day: FINALE_ESCAPE_DAY, done: [], complete: false }, reached);
    expect(q.complete).toBe(false);
    expect(evaluate(q, { ...reached, rescued: true }).complete).toBe(true);
    expect(readyToSleep(q)).toBe(false);
    expect(stepGoal(dayDef(FINALE_ESCAPE_DAY).steps.find(s => s.id === "wood")!, true)).toEqual({ item: "wood", n: 2 });
  });
});

describe("numbered story", () => {
  it("advances through the three chapters, the Finale (Discover, Escape) and into free play", () => {
    expect(CHAPTERS.map(({ first, last }) => [first, last])).toEqual([[1, 3], [4, 6], [7, 8]]);
    for (let day = 1; day <= 110; day++) {
      if (day === 8) continue;
      const next = advanceDay({ day, done: [], complete: true }, facts());
      expect(next.day).toBe(day + 1);
      expect(isStoryDay(next.day)).toBe(day < 8);
    }
    expect(nextDayNumber(8)).toBe(FINALE_CAVE_DAY);
    expect(nextDayNumber(FINALE_CAVE_DAY)).toBe(FINALE_ESCAPE_DAY);
    expect(nextDayNumber(FINALE_ESCAPE_DAY)).toBe(9);
    expect(dayDef(4).steps.map((s) => s.id)).toContain("cove");
    expect(dayDef(6).steps.map((s) => s.id)).toContain("catchRain");
    expect(dayDef(7).steps.map((s) => s.id)).toEqual(["upper", "pipePlan", "tangle", "bucket", "sleep"]);
    expect(dayDef(8).steps.map((s) => s.id)).toEqual(["poles", "pipeCamp", "fillTank", "boilTank", "sleep"]);
    expect(dayDef(9).steps).toEqual([]);
  });
});

describe("quest (Chapter 2 box facts)", () => {
  it("resolves a delivered chest before an unopened crate, then finishes when the crate opens", () => {
    const delivered = facts({ reachedCove: true, askedKai: true, storageAtCamp: true, bag: { canvas: 2 } });
    let q = evaluate({ day: 4, done: [], complete: false }, delivered);
    expect(q.done).toContain("carryBox");
    expect(q.done).not.toContain("coveBox");
    expect(currentStep(q)?.id).toBe("coveBox");
    q = evaluate(q, { ...delivered, coveBoxOpened: true });
    expect(currentStep(q)?.id).toBe("sleep");
    expect(q.done.filter((id) => id === "carryBox")).toHaveLength(1);
  });
});

describe("quest (Chapter 3)", () => {
  it("ticks Day 7 from the world facts, and Day 8's poles stay done once water reaches camp", () => {
    const day7 = evaluate({ day: 7, done: [], complete: false }, facts({ reachedUpper: true, pipePlan: true, stairsOpen: true, bucketFilled: true }));
    expect(day7.done).toEqual(["upper", "pipePlan", "tangle", "bucket"]);
    expect(readyToSleep(day7)).toBe(true);
    const day8 = evaluate({ day: 8, done: [], complete: false }, facts({ pipeAtCamp: true, tankFilled: true, boiledDay: 8 }));
    expect(day8.done).toEqual(["poles", "pipeCamp", "fillTank", "boilTank"]);
    expect(stepGoal(dayDef(8).steps[0], true)).toEqual({ item: "pole", n: 6 });
  });
});
