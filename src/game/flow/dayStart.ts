import type { GameState } from "../store";
import { rt } from "../runtime";
import { DAYS, FINALE_CAVE_DAY, FINALE_ESCAPE_DAY, FIRST_FREE_DAY, GROVE_DAY, RAIN_DAY, CHAPTER_THREE_FIRST_DAY, TANK_DAY, worldDay } from "../logic/quest";
import type { PhraseId } from "../logic/english";
import { pourPoint, toWorld } from "../logic/structures";
import type { Bag, CraftId } from "../types";
import type { PlacedBuilding } from "../world/placement";
import { EMPTY_NETWORK, addPiece, planPiece, type Network, type PieceKind } from "../logic/waterworks";
import { pipeCheck, pipeEnv } from "../world/pipeWorld";
import { CLOSED_GATES } from "../world/collision";
import { TABLE_ROCK } from "../world/chapter3";

/**
 * Earlier story facts, recipes and English for teacher starts, the debug
 * picker and the test hook. The quest is the previous day's completed quest
 * so the caller can play the requested day's real morning.
 */

/** English a student has used by the end of each story day. */
export const KNOWN_BY_DAY: Record<number, PhraseId[]> = {
  1: ["hungry", "getCoconut", "eatCoconut", "needWood", "yesICan", "getWood", "getStone", "craftCampfire", "makeFire", "sleep"],
  2: ["yesICan", "craftAxe", "cutTree", "getLeaves", "craftShelter", "buildShelter", "sleep"],
  3: ["wantWater", "openBox", "buildBridge", "craftContainer", "getWater", "boilWater", "drinkWater", "craftRod", "catchFish", "cookFish", "eatFish", "sleep"],
  4: ["askWhat", "openBox", "carryBox", "tooHeavy", "canHelp", "goBack", "putHere", "foundBox", "sleep"],
  5: ["cutBamboo", "buildRack", "putHere", "tooLong", "dryFish", "sleep"],
  6: ["raining", "weNeedWater", "carryBarrel", "boilWater", "sleep"],
  7: ["seeWaterfall", "buildPipe", "cutBamboo", "flowing", "sleep"],
  8: ["flowing", "tankFull", "getWater", "boilWater", "sleep"],
  [FINALE_CAVE_DAY]: ["yesICan", "craftTorch", "goCave", "getMetal", "openBox", "haveRadio", "sleep"],
  [FINALE_ESCAPE_DAY]: ["canHelp", "craftSignalFire", "makeFire", "needHelp"]
};

/** Lay pieces from an end with the real world checks (all gates open); a piece that does not fit stops the line. */
function layLine(net: Network, buildings: PlacedBuilding[], from: string, steps: ReadonlyArray<readonly [number, PieceKind, number]>): Network {
  const env = pipeEnv(buildings);
  const check = pipeCheck({ ...CLOSED_GATES, pathCleared: true, bridgeBuilt: true, stairsOpen: true }, buildings);
  let at = from;
  for (const [dir, kind, notch] of steps) {
    const plan = planPiece(net, env, check, at, dir, kind, notch);
    if (!plan || plan.problem) break;
    const added = addPiece(net, plan);
    net = added.net;
    at = added.joint;
  }
  return net;
}

/** Day 7's test pipe: from the upper intake to Kai's bucket, its post one notch down so it flows. */
export const BUCKET_LINE: ReadonlyArray<readonly [number, PieceKind, number]> = [[5, "long", 1]];
/** Day 8's line: the lower intake, down the rock stairs kept high, into the tank at the stairs' end of camp. */
export const TANK_LINE: ReadonlyArray<readonly [number, PieceKind, number]> = [[3, "short", 2], [3, "long", 2], [3, "long", 4], [4, "long", 3]];
export const CAMP_TANK = { x: -30.4, z: 0 } as const;
const UNLOCKED_BY_DAY: Record<number, CraftId[]> = { 1: ["campfire"], 2: ["axe", "shelter"], 3: ["container", "rod"], [FINALE_CAVE_DAY]: ["torch", "signalFire"] };

/** Where the camp stands: the Day 1 fire on the beach, the tent beside it (ids are kept for the e2e specs). */
export const CAMP_FIRE = { id: "bE2eFire", x: 2, z: 5 } as const;
export const CAMP_SHELTER = { id: "bE2eShelter", x: -3, z: 5 } as const;

/** Story state before the requested morning. UI fields are the caller's. */
export function dayStartState(day: number): Partial<GameState> {
  const n = worldDay(day);
  const escape = day === FINALE_ESCAPE_DAY;
  const postStory = day >= FIRST_FREE_DAY;
  const before = escape ? FINALE_CAVE_DAY : n - 1;
  const previous = DAYS.map((d) => d.day).filter((d) => (d > 0 && d < n) || (escape && d === FINALE_CAVE_DAY));
  const known = [...new Set<PhraseId>(previous.flatMap((d) => KNOWN_BY_DAY[d] ?? []))];
  const unlocked = [...new Set<CraftId>(previous.flatMap((d) => UNLOCKED_BY_DAY[d] ?? []))];
  const buildings: PlacedBuilding[] = [{ id: CAMP_FIRE.id, type: "campfire", x: CAMP_FIRE.x, z: CAMP_FIRE.z, rot: 0, lit: true }];
  if (n >= 3) buildings.push({ id: CAMP_SHELTER.id, type: "shelter", x: CAMP_SHELTER.x, z: CAMP_SHELTER.z, rot: 0, built: true });
  const bag: Bag = n >= 4 ? { coconut: 1, wood: 1, axe: 1, container: 1, rod: 1 } : n >= 3 ? { coconut: 1, wood: 1, axe: 1 } : { coconut: 1 };
  const crafted: CraftId[] = n >= 4 ? ["campfire", "axe", "shelter", "container", "rod"] : n >= 3 ? ["campfire", "axe", "shelter"] : ["campfire"];
  if (day === FINALE_CAVE_DAY) Object.assign(bag, { leaves: 1 });
  if (escape) {
    Object.assign(bag, { torch: 1, radio: 1, metal: 2 });
    crafted.push("torch");
  }
  if (postStory) {
    Object.assign(bag, { torch: 1, radio: 1 });
    crafted.push("torch", "signalFire");
    unlocked.push("torch", "signalFire");
  }
  if (n >= GROVE_DAY) {
    buildings.push({ id: "bE2eStorage", type: "storage", x: CAMP_FIRE.x + 2.6, z: CAMP_FIRE.z - 1.8, rot: 0 });
    Object.assign(bag, { canvas: 2, rope: 2 });
  }
  if (n >= RAIN_DAY) {
    buildings.push({
      id: "bE2eRack", type: "rack", x: CAMP_FIRE.x + 5, z: CAMP_FIRE.z + 1.5, rot: 0,
      parts: ["leg1", "leg2", "leg3", "leg4", "barN", "barS", "barW", "barE", "braceN", "braceW"], fish: []
    });
    Object.assign(bag, { driedFish: 1 });
  }
  let water: Network = EMPTY_NETWORK;
  if (n >= TANK_DAY) {
    // Kai's bucket on the table rock and the test pipe that fills it.
    const bucket: PlacedBuilding = { id: "bE2eBucket", type: "bucket", x: TABLE_ROCK.x, z: TABLE_ROCK.z, rot: 0, water: 3 };
    buildings.push(bucket);
    water = layLine(water, buildings, "i:upper", BUCKET_LINE);
    Object.assign(bag, { pole: 3 });
  }
  if (n >= FIRST_FREE_DAY) {
    // The tank at camp, full, and the line from the lower intake down the stairs.
    buildings.push({ id: "bE2eTank", type: "tank", x: CAMP_TANK.x, z: CAMP_TANK.z, rot: 0, water: 12 });
    water = layLine(water, buildings, "i:lower", TANK_LINE);
  }
  if (n >= CHAPTER_THREE_FIRST_DAY) {
    // The working rain catcher: corner 2 lowest, the barrel under its stream, some rain water in it.
    const catcher: PlacedBuilding = {
      id: "bE2eCatcher", type: "catcher", x: CAMP_SHELTER.x + 2, z: CAMP_SHELTER.z + 5, rot: 0,
      parts: ["post1", "post2", "post3", "post4", "canvas"], heights: [2, 2, 1, 2]
    };
    const under = pourPoint(2);
    const at = toWorld(catcher, under.x, under.z);
    buildings.push(catcher, { id: "bE2eBarrel", type: "barrel", x: at.x, z: at.z, rot: 0, water: 4 });
    Object.assign(bag, { boiledWater: 1 });
  }
  const lastDay = DAYS.find((d) => d.day === before);
  return {
    quest: { day: before, done: lastDay ? lastDay.steps.map((s) => s.id) : [], complete: Boolean(lastDay) },
    ate: 1,
    metKai: true,
    kai: {
      need: "wood", canFire: true,
      ...(n >= 3 && { canAxe: true }),
      ...(n >= 4 && { want: "water" as const }),
      ...(n >= GROVE_DAY && { coveMorning: true, found: "box" as const }),
      ...(n >= RAIN_DAY && { groveMorning: true }),
      ...(n >= CHAPTER_THREE_FIRST_DAY && { rainMorning: true }),
      ...(n >= TANK_DAY && { upperMorning: true, seen: "waterfall" as const, pipePlan: true }),
      ...(n >= FIRST_FREE_DAY && { tankMorning: true }),
      ...(escape && { canTorch: true, have: "radio" as const })
    },
    known,
    said: [...known],
    unlocked,
    crafted,
    buildings,
    bag,
    pathCleared: n >= 3,
    bridgeBuilt: n >= 4,
    crateOpened: n >= 4,
    enteredCave: escape || postStory,
    caveBoxOpened: escape || postStory,
    // Day 9 onward is free play after the rescue, never an unrescued island.
    ...(postStory && { cliffOpen: true, reachedClifftop: true, signalLit: true, rescued: true }),
    gotWater: n >= 4 ? 1 : 0,
    drank: n >= 4 ? 1 : 0,
    caught: n >= 4 ? 1 : 0,
    cooked: n >= 4 ? 1 : 0,
    boiled: n >= FIRST_FREE_DAY ? 3 : n >= CHAPTER_THREE_FIRST_DAY ? 2 : n >= 4 ? 1 : 0,
    boiledDay: n >= FIRST_FREE_DAY ? TANK_DAY : n >= CHAPTER_THREE_FIRST_DAY ? RAIN_DAY : n >= 4 ? 3 : 0,
    coveOpen: n >= GROVE_DAY,
    reachedCove: n >= GROVE_DAY,
    coveBoxOpened: n >= GROVE_DAY,
    chestTaken: n >= GROVE_DAY,
    asked: n >= GROVE_DAY ? ["chest"] : [],
    groveOpen: n >= RAIN_DAY,
    fishDried: n >= RAIN_DAY ? 1 : 0,
    barrelTaken: n >= CHAPTER_THREE_FIRST_DAY,
    rainCaught: n >= CHAPTER_THREE_FIRST_DAY ? 1 : 0,
    rainDone: n >= CHAPTER_THREE_FIRST_DAY,
    reachedUpper: n >= TANK_DAY,
    stairsOpen: n >= TANK_DAY,
    bucketFilled: n >= TANK_DAY,
    tankFilled: n >= FIRST_FREE_DAY,
    water,
    sleptDay: before
  };
}

/** The live side of a day start: the camp fire burning, the player beside it, the movement hint done. */
export function placeAtStartCamp() {
  rt.fireT0.set(CAMP_FIRE.id, -10);
  rt.walked = 99;
  rt.player.x = CAMP_FIRE.x + 1.2;
  rt.player.z = CAMP_FIRE.z + 2.2;
}
