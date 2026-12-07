import { describe, expect, it } from "vitest";
import { finaleForUnrescued, loadSaveText, parseSave, serialize, type SaveData } from "./save";
import { FINALE_CAVE_DAY, FINALE_ESCAPE_DAY, START_QUEST } from "./quest";
import { START_STATS } from "./stats";

const sample = (): SaveData => ({
  v: 6,
  savedAt: 1,
  quest: { ...START_QUEST, done: ["eat", "kai"] },
  bag: { wood: 2, coconut: 1 },
  stats: { ...START_STATS },
  known: ["getWood", "eatCoconut"],
  unlocked: ["campfire"],
  crafted: [],
  buildings: [{ id: "b1", type: "campfire", x: 1, z: 2, rot: 0, lit: false }],
  taken: { "wood-1": 30 },
  crateOpened: true,
  metKai: true,
  ate: 1,
  kai: { need: "food", canFire: true },
  player: { x: 1, z: 2, yaw: 0.5 },
  light: 0.8,
  said: ["hungry", "getWood"],
  t: 0.2,
  pathCleared: false,
  bridgeBuilt: false,
  gotWater: 0,
  drank: 0,
  caught: 0,
  cooked: 0,
  sleptDay: 0,
  enteredCave: false,
  caveBoxOpened: false,
  cliffOpen: false,
  reachedClifftop: false,
  signalLit: false,
  rescued: false,
  kaiStage: "camp",
  boiled: 0,
  boiledDay: 0,
  coveOpen: false,
  groveOpen: false,
  reachedCove: false,
  coveBoxOpened: false,
  asked: [],
  chestTaken: false,
  barrelTaken: false,
  carry: null,
  fishDried: 0,
  rainCaught: 0,
  rainDone: false,
  radioTried: false,
  reachedUpper: false,
  stairsOpen: false,
  bucketFilled: false,
  tankFilled: false,
  water: { joints: [], pipes: [], next: 1 }
});

const sampleV5 = () => ({ ...sample(), v: 5 as const });
const V5_KEYS = ["radioTried", "reachedUpper", "stairsOpen", "bucketFilled", "tankFilled", "water"];
/** The sample as a Chapter 2 (v4) save. */
const sampleV4 = (): Record<string, unknown> => {
  const old = { ...sample(), v: 4 } as Record<string, unknown>;
  for (const key of V5_KEYS) delete old[key];
  return old;
};
const V4_KEYS = ["boiled", "boiledDay", "coveOpen", "groveOpen", "reachedCove", "coveBoxOpened", "asked", "chestTaken", "barrelTaken", "carry", "fishDried", "rainCaught", "rainDone"];
/** The sample as a Phase 3 (v3) save. */
const sampleV3 = (): Record<string, unknown> => {
  const old = { ...sampleV4(), v: 3 } as Record<string, unknown>;
  for (const key of V4_KEYS) delete old[key];
  return old;
};

describe("save", () => {
  it("round-trips", () => {
    const s = sample();
    expect(parseSave(serialize(s))).toEqual(s);
  });

  it("loads existing tent and cup saves with their original identifiers", () => {
    const old = sample();
    old.bag = { container: 1, shelter: 1, water: 1 };
    old.buildings.push({ id: "old-tent", type: "shelter", x: 6, z: 5, rot: 0, built: true });
    old.known = old.said = ["craftShelter", "buildShelter", "craftContainer"];
    old.unlocked = old.crafted = ["shelter", "container"];
    expect(parseSave(serialize(old))).toEqual(old);
  });

  it("preserves Escape morning completion and rejects a malformed completion flag", () => {
    const s = sample();
    s.quest = { day: FINALE_ESCAPE_DAY, done: [], complete: false };
    s.kai.escapeMorning = true;
    s.sleptDay = FINALE_CAVE_DAY;
    expect(parseSave(serialize(s))?.kai.escapeMorning).toBe(true);
    expect(parseSave(serialize(s))?.sleptDay).toBe(FINALE_CAVE_DAY);
    expect(parseSave(JSON.stringify({ ...s, quest: { ...s.quest, day: 9 } }))).toBeNull();
    expect(parseSave(JSON.stringify({ ...s, kai: { ...s.kai, escapeMorning: "yes" } }))).toBeNull();
  });

  it("discards other versions, junk and missing fields whole", () => {
    expect(parseSave(null)).toBeNull();
    expect(parseSave("not json")).toBeNull();
    expect(parseSave(JSON.stringify({ ...sample(), v: 4 }))).toBeNull();
    expect(parseSave(JSON.stringify({ ...sample(), water: { joints: [{ id: "j1", x: 0 }], pipes: [], next: 2 } }))).toBeNull();
    expect(parseSave(JSON.stringify({ ...sample(), kaiStage: "moon" }))).toBeNull();
    expect(parseSave(JSON.stringify({ ...sample(), carry: "boat" }))).toBeNull();
    const broken = sample() as unknown as Record<string, unknown>;
    delete broken.stats;
    expect(parseSave(JSON.stringify(broken))).toBeNull();
    expect(parseSave(JSON.stringify({ ...sample(), bag: { gold: 5 } }))).toBeNull();
    expect(parseSave(JSON.stringify({ ...sample(), known: ["sing"] }))).toBeNull();
  });

  it("migrates a v3 save: its water becomes boiled water and the boil step counts as done", () => {
    const old = { ...sampleV3(), bag: { water: 2, wood: 1 }, quest: { day: 3, done: ["eat"], complete: false } };
    const migrated = loadSaveText(null, null, null, JSON.stringify(old));
    expect(migrated).toMatchObject({ v: 6, bag: { boiledWater: 2, wood: 1 }, boiled: 1, quest: { day: 3 }, carry: null, coveOpen: false, asked: [] });
    expect(migrated?.bag.water).toBeUndefined();
  });

  it("resumes v3 free play at the Day 4 morning", () => {
    const old = { ...sampleV3(), quest: { day: 7, done: [], complete: false }, rescued: true, kaiStage: "clifftop" };
    const migrated = loadSaveText(null, null, null, JSON.stringify(old));
    expect(migrated).toMatchObject({ v: 6, quest: { day: 4, done: [], complete: false }, sleptDay: 3, kaiStage: "camp", radioTried: true, rescued: false });
  });

  it("migrates a v4 save: the rescue becomes the tried radio call, with an empty network", () => {
    const old = { ...sampleV4(), quest: { day: 7, done: ["grove"], complete: false }, rescued: true, sleptDay: 6, carry: "chest" };
    const migrated = loadSaveText(null, null, JSON.stringify(old));
    expect(migrated).toMatchObject({ v: 6, quest: { day: 5, done: ["grove"] }, radioTried: true, rescued: false, carry: "chest", stairsOpen: false, water: { joints: [], pipes: [] } });
  });

  it("resumes v4 free play at the Day 7 morning and a lit signal fire save at the Day 4 morning", () => {
    const free = loadSaveText(null, null, JSON.stringify({ ...sampleV4(), quest: { day: 12, done: [], complete: false }, rescued: true, sleptDay: 11 }));
    expect(free).toMatchObject({ quest: { day: 7, done: [], complete: false }, sleptDay: 6, kaiStage: "camp", radioTried: true });
    const lit = loadSaveText(null, null, JSON.stringify({ ...sampleV4(), quest: { day: 5, done: ["cliff"], complete: false }, signalLit: true, rescued: false }));
    expect(lit).toMatchObject({ quest: { day: 4 }, signalLit: true, radioTried: false });
  });

  it("leaves a v5 Day 3 save unchanged apart from the version", () => {
    const old = { ...sampleV5(), quest: { day: 3, done: ["boil", "bridge"], complete: false }, sleptDay: 2, boiledDay: 3 };
    expect(loadSaveText(null, JSON.stringify(old))).toEqual({ ...old, v: 6 });
  });

  it.each([4, 5])("starts v5 Day %i at the Chapter 2 morning with cave and cliff facts intact", (day) => {
    const old = {
      ...sampleV5(),
      quest: { day, done: day === 4 ? ["torch", "cave", "metal", "radio"] : ["cliff", "clifftop", "signal", "help"], complete: day === 5 },
      t: 0.8,
      light: 0.4,
      sleptDay: day - 1,
      boiledDay: day,
      daySaid: ["goCave"],
      dayNew: ["goCave"],
      bag: { metal: 2, torch: 1, radio: 1, wood: 3 },
      unlocked: ["campfire", "torch", "signalFire"],
      crafted: day === 4 ? ["torch"] : ["torch", "signalFire"],
      enteredCave: true,
      caveBoxOpened: true,
      cliffOpen: day === 5,
      reachedClifftop: day === 5,
      signalLit: day === 5,
      radioTried: day === 5,
      kai: { canTorch: true, have: "radio", escapeMorning: day === 5 },
      kaiStage: day === 4 ? "camp" : "clifftop"
    };
    expect(loadSaveText(null, JSON.stringify(old))).toEqual({
      ...old,
      v: 6,
      quest: { day: 4, done: [], complete: false },
      t: 0,
      light: 1,
      sleptDay: 3,
      boiledDay: 3,
      daySaid: [],
      dayNew: [],
      kaiStage: "camp"
    });
  });

  it.each([
    { oldDay: 6, newDay: 4, sleptDay: 4, newSleptDay: 3, boiledDay: 3, newBoiledDay: 3, done: ["cove", "coveBox"] },
    { oldDay: 8, newDay: 6, sleptDay: 7, newSleptDay: 5, boiledDay: 8, newBoiledDay: 6, done: ["catcherBuilt", "boilRain"] },
    { oldDay: 10, newDay: 8, sleptDay: 10, newSleptDay: 8, boiledDay: 10, newBoiledDay: 8, done: ["pipeCamp", "fillTank", "boilTank", "sleep"] },
    { oldDay: 12, newDay: 10, sleptDay: 11, newSleptDay: 9, boiledDay: 11, newBoiledDay: 9, done: [] }
  ])("renumbers v5 Day $oldDay as Day $newDay and preserves its progress", ({ oldDay, newDay, sleptDay, newSleptDay, boiledDay, newBoiledDay, done }) => {
    const old = {
      ...sampleV5(),
      quest: { day: oldDay, done, complete: done.includes("sleep") },
      sleptDay,
      boiledDay,
      t: 0.8,
      coveOpen: true,
      kai: { coveMorning: true },
      water: { joints: [{ id: "j1", x: 2, z: 3, notch: 2 }], pipes: [{ id: "p2", from: "i:lower", to: "j1", kind: "long" }], next: 3 },
      buildings: [
        { id: "rack", type: "rack", x: 1, z: 5, rot: 0, parts: ["beam"], fish: [2, 1] },
        { id: "catcher", type: "catcher", x: 3, z: 4, rot: 0, parts: ["canvas"], heights: [1, 2, 3, 4] },
        { id: "barrel", type: "barrel", x: 2, z: 8, rot: 0, water: 5 },
        { id: "tank", type: "tank", x: 3, z: 8, rot: 0, water: 12 }
      ]
    };
    // An unrescued island past Day 8 then continues in the Finale (tested on its own below).
    expect(loadSaveText(null, JSON.stringify(old))).toEqual(finaleForUnrescued({
      ...old, v: 6, quest: { ...old.quest, day: newDay }, sleptDay: newSleptDay, boiledDay: newBoiledDay
    } as SaveData));
  });

  it("round-trips a water network, the tank carry and Kai on the shelf", () => {
    const s = sample();
    s.water = { joints: [{ id: "j1", x: -42.5, z: -4.3, notch: 2 }], pipes: [{ id: "p2", from: "i:lower", to: "j1", kind: "short" }], next: 3 };
    s.carry = "tank";
    s.kaiStage = "upper";
    s.kai = { ...s.kai, upperMorning: true, seen: "waterfall", pipePlan: true };
    s.buildings.push({ id: "bk", type: "bucket", x: -49, z: -9.6, rot: 0, water: 2 });
    expect(parseSave(serialize(s))).toEqual(s);
    expect(parseSave(JSON.stringify({ ...s, kai: { ...s.kai, seen: "moon" } }))).toBeNull();
  });

  it("moves an unrescued Day 9+ save to the Finale: Discover morning with its island and no extra items", () => {
    const s = sample();
    s.quest = { day: 10, done: [], complete: false };
    s.sleptDay = 9;
    s.bag = { torch: 1, radio: 1, metal: 2, pole: 3 };
    s.buildings.push({ id: "tank", type: "tank", x: 3, z: 4, rot: 0, water: 12 });
    s.water = { joints: [{ id: "j1", x: -42.5, z: -4.3, notch: 2 }], pipes: [{ id: "p2", from: "i:lower", to: "j1", kind: "short" }], next: 3 };
    s.caveBoxOpened = true;
    s.kaiStage = "upper";
    const moved = loadSaveText(serialize(s))!;
    expect(moved).toMatchObject({ v: 6, quest: { day: FINALE_CAVE_DAY, done: [], complete: false }, sleptDay: 8, kaiStage: "camp", rescued: false, caveBoxOpened: true });
    expect(moved.bag).toEqual(s.bag);
    expect(moved.buildings).toEqual(s.buildings);
    expect(moved.water).toEqual(s.water);
    // Idempotent: loading the moved save again keeps it in the Finale.
    expect(loadSaveText(serialize(moved))).toEqual(moved);
  });

  it("keeps post-rescue free play and both Finale stages where they are", () => {
    const free = { ...sample(), quest: { day: 9, done: [], complete: false }, sleptDay: 8, rescued: true, signalLit: true, cliffOpen: true };
    expect(loadSaveText(serialize(free))).toEqual(free);
    for (const day of [FINALE_CAVE_DAY, FINALE_ESCAPE_DAY]) {
      const finale = { ...sample(), quest: { day, done: [], complete: false }, sleptDay: day === FINALE_ESCAPE_DAY ? FINALE_CAVE_DAY : 8 };
      expect(loadSaveText(serialize(finale))?.quest.day).toBe(day);
    }
  });

  it("prefers a valid v6 save over an older key", () => {
    expect(loadSaveText(serialize(sample()), JSON.stringify({ ...sampleV5(), savedAt: 2 }))?.savedAt).toBe(1);
  });

  it("migrates a valid v2 save and resets its old free play to Day 4 morning", () => {
    const old = { ...sampleV3(), v: 2, quest: { day: 4, done: [], complete: false } };
    delete (old as Partial<SaveData>).enteredCave; delete (old as Partial<SaveData>).caveBoxOpened; delete (old as Partial<SaveData>).cliffOpen;
    delete (old as Partial<SaveData>).reachedClifftop; delete (old as Partial<SaveData>).signalLit; delete (old as Partial<SaveData>).rescued; delete (old as Partial<SaveData>).kaiStage;
    const migrated = loadSaveText(null, null, null, null, JSON.stringify(old));
    expect(migrated).toMatchObject({ v: 6, quest: { day: 4, done: [], complete: false }, t: 0, sleptDay: 3, enteredCave: false, kaiStage: "camp" });
  });

  it("migrates v1 through v2", () => {
    const old: Record<string, unknown> = { ...sampleV3(), v: 1 };
    for (const key of ["t", "pathCleared", "bridgeBuilt", "gotWater", "drank", "caught", "cooked", "sleptDay", "enteredCave", "caveBoxOpened", "cliffOpen", "reachedClifftop", "signalLit", "rescued", "kaiStage"]) delete old[key];
    expect(loadSaveText(null, null, null, null, null, JSON.stringify(old))?.v).toBe(6);
  });
});
