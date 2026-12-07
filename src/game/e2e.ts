import { freshGameData, getGame, setGame, type GameState } from "./store";
import { resetRuntime, rt } from "./runtime";
import { walkKaiRoute } from "./kaiRoute";
import { seedChoices, speak } from "./flow/ask";
import { startChapterThree, startChapterTwo, syncStats } from "./flow/session";
import { currentFlow, pourArrival } from "./flow/chapter3";
import { rescue } from "./flow/escape";
import { CLIMB_PATH, INTAKE_SPOTS, KAI_TANK_SPOT, KAI_UPPER, SHELF, STAIRS, TABLE_ROCK, TANGLE_SPOT } from "./world/chapter3";
import { INTAKES, pipeCheck, pipeEnv } from "./world/pipeWorld";
import { addPiece, diagnose, planPiece, type Network } from "./logic/waterworks";
import { nextDay } from "./flow/days";
import { currentGates, targetPosition, targetReachable, worldPropObstacles } from "./flow/places";
import { flowOf } from "./flow/chapter2";
import { offeredSockets } from "./flow/chapter2Focus";
import { pourPoint, toWorld } from "./logic/structures";
import { stackLimit } from "./logic/inventory";
import { COVE, COVE_BARREL, COVE_CRATE, COVE_PASSAGE, GROVE, GROVE_GATE, KAI_COVE, SEA_CHEST } from "./world/chapter2";
import { findFocus } from "./flow/focus";
import { dayStartState, placeAtStartCamp } from "./flow/dayStart";
import {
  BRIDGE,
  CAVE_MOUTH,
  CAVE_SIGN,
  CLIFF_SIGN,
  CRATE,
  FALLEN_TREE,
  FISH_SPOTS,
  FOREST_GAP,
  KAI_HOME,
  NODES,
  NODE_BY_ID,
  POND,
  SPAWN,
  WATER_SPOTS
} from "./world/island";
import {
  CAVE_ENTRY, CAVE_EXIT, CAVE_OUTSIDE, CAVE_BOX, CAVE_CHAMBER,
  ROCKFALL, CLIFF_PATH, CLIFFTOP, SIGNAL_PAD, HELICOPTER_PAD,
  COVE_LOOK_SHOT, KAI_ROUTES, RESCUE_SECONDS, RESCUE_SHOT
} from "./world/phase3";
import { isWalkable, overlaps, resolveCollisions, PLAYER_R, STATIC_OBSTACLES } from "./world/collision";
import { buildingObstacles, type PlacedBuilding } from "./world/placement";
import { currentStep, LAST_STORY_DAY } from "./logic/quest";
import { isNight, lightAt } from "./logic/clock";
import { recognition } from "../audio/recognition";
import { cameraRef } from "../scene/CameraRig";
import { perf } from "../scene/GameScene";
import * as THREE from "three";

/**
 * Test hook (only with ?e2e=1): read game state and put the player next to
 * things, so Playwright drives the real UI (keys, clicks) without steering.
 */
export function installE2eHook(seed: number) {
  seedChoices(seed);
  const place = (x: number, z: number, faceX: number, faceZ: number) => {
    const g = getGame();
    const p = resolveCollisions(
      x,
      z,
      PLAYER_R,
      [STATIC_OBSTACLES, buildingObstacles(g.buildings), worldPropObstacles()],
      currentGates()
    );
    rt.player.x = p.x;
    rt.player.z = p.z;
    rt.player.vx = rt.player.vz = 0;
    rt.player.yaw = Math.atan2(faceX - p.x, faceZ - p.z);
    rt.walked = Math.max(rt.walked, 10);
    return p;
  };
  const api = {
    /** Exercise game speech during recognition without bypassing the TTS layer. */
    speech(text: string) {
      void speak(text);
    },
    state() {
      const g = getGame();
      return {
        screen: g.screen,
        mode: g.mode,
        fade: g.fade,
        micState: g.micState,
        stats: g.stats,
        live: { ...rt.stats },
        bag: g.bag,
        quest: g.quest,
        step: currentStep(g.quest)?.id ?? null,
        known: g.known,
        said: g.said,
        unlocked: g.unlocked,
        crafted: g.crafted,
        buildings: g.buildings,
        metKai: g.metKai,
        kai: g.kai,
        classroom: g.settings.classroom,
        stepIdleSeconds: rt.stepIdleSeconds,
        automaticHintCount: rt.automaticHintCount,
        craftOpen: g.craftOpen,
        settingsOpen: g.settingsOpen,
        ate: g.ate,
        crateOpened: g.crateOpened,
        focus: g.focus,
        prompt: g.prompt
          ? {
              id: g.prompt.id,
              kind: g.prompt.kind,
              status: g.prompt.status,
              buttons: g.prompt.buttons,
              misses: g.prompt.misses,
              sentences: g.prompt.sentences.map((s) => s.en),
              choices: g.prompt.choices.map((c) => c.id),
              question: g.prompt.question?.en ?? null,
              questionBy: g.prompt.question?.by ?? null,
              questionJa: g.prompt.question?.ja ?? null
            }
          : null,
        line: g.line ? { by: g.line.by, en: g.line.en, ja: g.line.ja ?? null } : null,
        placing: g.placing,
        /** The preview has been checked this placement and fits (E would place it). */
        placeOk: g.mode === "place" && rt.place.ok,
        hint: g.hint,
        player: { x: rt.player.x, y: rt.player.y, z: rt.player.z, yaw: rt.player.yaw,
          speed: rt.player.speed, lying: rt.player.lying, lyingTarget: rt.player.lyingTarget },
        taken: [...rt.taken.keys()],
        /** Read-only semantic cast phase and saved live-seconds rest timers. */
        fishing: rt.fishing ? { ...rt.fishing } : null,
        fishRests: Object.fromEntries([...rt.taken].filter(([id]) => FISH_SPOTS.some((s) => s.id === id))),
        action: rt.player.action ? { ...rt.player.action } : null,
        freePlay: g.quest.day > LAST_STORY_DAY,
        coveLook: rt.camera.shot === COVE_LOOK_SHOT,
        beacons: rt.time < rt.beacons.until ? rt.beacons.ids : [],
        pathCleared: g.pathCleared,
        bridgeBuilt: g.bridgeBuilt,
        cliffOpen: g.cliffOpen,
        inCave: g.inCave,
        enteredCave: g.enteredCave,
        signalLit: g.signalLit,
        rescued: g.rescued,
        radioTried: g.radioTried,
        kaiStage: g.kaiStage,
        caveBoxOpened: g.caveBoxOpened,
        reachedClifftop: g.reachedClifftop,
        chapterTwo: {
          coveOpen: g.coveOpen, groveOpen: g.groveOpen, reachedCove: g.reachedCove, coveBoxOpened: g.coveBoxOpened,
          asked: [...g.asked], chestTaken: g.chestTaken, barrelTaken: g.barrelTaken, carry: g.carry,
          fishDried: g.fishDried, rainCaught: g.rainCaught, rainDone: g.rainDone, boiled: g.boiled, boiledDay: g.boiledDay,
          found: g.kai.found ?? null, stackLimit: stackLimit(), rainK: rt.rain.k,
          carryTrail: rt.carry.trail.length,
          flows: Object.fromEntries(g.buildings.filter((b) => b.type === "catcher").map((b) => [b.id, flowOf(b)]))
        },
        chapterThree: (() => {
          const { env, flow } = currentFlow();
          const containers = g.buildings.filter((b) => b.type === "bucket" || b.type === "tank");
          return {
            reachedUpper: g.reachedUpper, stairsOpen: g.stairsOpen, bucketFilled: g.bucketFilled, tankFilled: g.tankFilled,
            seen: g.kai.seen ?? null, pipePlan: !!g.kai.pipePlan,
            water: g.water,
            pipe: g.pipe,
            plan: rt.pipe.plan ? { ...rt.pipe.plan } : null,
            dir: rt.pipe.dir,
            fills: flow.fills,
            pours: flow.pours.map((p) => ({ at: p.at, into: p.into, tooLowFor: p.tooLowFor, arrived: rt.time >= pourArrival(p.at) })),
            overflows: flow.overflows.map((o) => ({ at: o.at, tooHigh: o.tooHigh })),
            wet: flow.wet.map((w) => w.id),
            containers: containers.map((b) => ({ id: b.id, type: b.type, x: b.x, z: b.z, water: b.water ?? 0, problem: diagnose(g.water, env, flow, b.id).problem })),
            flyover: rt.water.flyover !== null
          };
        })(),
        light: rt.light,
        lightTarget: rt.lightTarget,
        time: rt.time,
        hasSave: g.hasSave,
        day: g.quest.day,
        clock: rt.clock,
        isNight: isNight(rt.clock),
        sleptDay: g.sleptDay,
        daySaid: g.daySaid,
        dayNew: g.dayNew,
        dayTitle: g.dayTitle,
        sleeping: g.sleeping,
        toasts: g.toasts.map((t) => t.en),
        counters: { gotWater: g.gotWater, drank: g.drank, caught: g.caught, cooked: g.cooked },
        kaiAt: { x: rt.kai.x, z: rt.kai.z },
        kaiRouteEmpty: rt.kai.route.length === 0,
        kaiRoute: rt.kai.route.map((p) => ({ ...p })),
        worldAnimation: {
          cliffOpenT0: rt.cliffOpenT0,
          caveBoxOpenT0: rt.caveBoxOpenT0,
          signalLitT0: rt.signalLitT0,
          rescueT0: rt.rescueT0,
          coveOpenT0: rt.coveOpenT0,
          groveOpenT0: rt.groveOpenT0,
          coveBoxOpenT0: rt.coveBoxOpenT0
        },
        rescue: {
          phase: rt.rescueT0 < 0 ? "none" : rt.time - rt.rescueT0 >= RESCUE_SECONDS ? "landed" : "flight",
          elapsed: rt.rescueT0 < 0 ? 0 : Math.max(0, rt.time - rt.rescueT0),
          duration: RESCUE_SECONDS
        }
      };
    },
    /** Stand next to a node / the crate / Kai / a sign / a place / a building, facing it. */
    goTo(id: string) {
      const n = NODE_BY_ID.get(id);
      if (n) return place(n.x, n.z + (n.kind === "tree" ? 1.5 : 1.2), n.x, n.z);
      if (id === "crate") return place(CRATE.x - 1.3, CRATE.z + 0.2, CRATE.x, CRATE.z);
      if (id === "kai") return place(rt.kai.x + 0.4, rt.kai.z + 1.5, rt.kai.x, rt.kai.z);
      if (id === "sign") return place(FOREST_GAP.sign.x + 0.3, FOREST_GAP.sign.z + 1.3, FOREST_GAP.sign.x, FOREST_GAP.sign.z);
      if (id === FALLEN_TREE.id) return place(FALLEN_TREE.x, FALLEN_TREE.z + 1.6, FALLEN_TREE.x, FALLEN_TREE.z);
      const b = getGame().buildings.find((x) => x.id === id);
      if (b) return place(b.x, b.z + (b.type === "shelter" ? 2.3 : 1.6), b.x, b.z);
      const at = targetPosition(id);
      if (!at) throw new Error(`no target ${id}`);
      // Any free, walkable spot about 1.4 m from the place, south side first.
      const gates = currentGates();
      const solid = [STATIC_OBSTACLES, buildingObstacles(getGame().buildings), worldPropObstacles()];
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const x = at.x + Math.sin(a) * 1.4;
        const z = at.z + Math.cos(a) * 1.4;
        if (!isWalkable(x, z, gates, PLAYER_R) || overlaps(x, z, PLAYER_R, solid)) continue;
        // Water and fishing spots share a shore. Stand where this target,
        // rather than its close neighbour, really receives the E action.
        const yaw = Math.atan2(at.x - x, at.z - z);
        if (findFocus(x, z, yaw)?.id === id) return place(x, z, at.x, at.z);
      }
      return place(at.x, at.z + 1.4, at.x, at.z);
    },
    /**
     * Start at the real morning of day n, as if the earlier days were played:
     * their facts, recipes and English, a lit campfire on the beach, a built
     * shelter from Day 3 on, and a typical bag. Returns at once; the morning
     * (title, Kai's talk) then plays as in a real game.
     */
    startDay(n: number, classroom = getGame().settings.classroom) {
      resetRuntime();
      setGame({
        ...freshGameData(),
        settings: { ...getGame().settings, classroom },
        screen: "dayEnd",
        mode: "busy",
        micState: recognition.supported ? "ready" : "unsupported",
        ...dayStartState(n),
        hint: null,
        fade: 0,
        prompt: null,
        line: null
      });
      placeAtStartCamp();
      void nextDay(n);
      return true;
    },
    /** Jump the day clock (0 = sunrise, CAP = golden hour, 1 = held night). */
    setClock(t: number) {
      rt.clock = Math.max(0, Math.min(1, t));
      rt.light = rt.lightTarget = lightAt(rt.clock);
      setGame({ t: rt.clock });
      return rt.clock;
    },
    teleport(x: number, z: number, yaw = 0) {
      const p = place(x, z, x + Math.sin(yaw), z + Math.cos(yaw));
      rt.player.yaw = yaw;
      return p;
    },
    /** Put the player at a world point, facing another world point. */
    goto(x: number, z: number, faceX: number, faceZ: number) {
      return place(x, z, faceX, faceZ);
    },
    /** Untaken nodes of a kind that can be reached with the gates as they are, nearest first. */
    nodes(kind?: string) {
      const gates = currentGates();
      const p = rt.player;
      return NODES.filter((n) => (!kind || n.kind === kind) && !rt.taken.has(n.id) && targetReachable(n.id, gates))
        .sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))
        .map((n) => n.id);
    },
    /** Whether a node or place can be reached with the gates as they are. */
    reachable(id: string) {
      return targetReachable(id);
    },
    setStats(s: Partial<{ hp: number; stamina: number; food: number }>) {
      rt.stats = { ...rt.stats, ...s };
      syncStats();
    },
    /** Stage an actual action at an animation phase for representative captures. */
    setAction(kind: NonNullable<typeof rt.player.action>["kind"], progress = 0) {
      const duration = kind === "craft" || kind === "build" ? 0.9 : kind === "chop" || kind === "drink" ? 0.75 : 0.55;
      rt.player.action = { kind, t0: rt.time - Math.max(0, Math.min(1, progress)) * duration };
      rt.player.frozenUntil = rt.time + 0.1;
    },
    kaiHome() {
      return KAI_HOME;
    },
    /** Screen position (CSS px) of a world point. */
    screenOf(x: number, y: number, z: number) {
      const cam = cameraRef.current;
      if (!cam) return null;
      const v = new THREE.Vector3(x, y, z).project(cam);
      return { x: ((v.x + 1) / 2) * window.innerWidth, y: ((1 - v.y) / 2) * window.innerHeight };
    },
    setCameraYaw(yaw: number) {
      rt.camera.yaw = yaw;
      rt.camera.mode = "follow";
      rt.camera.snap = true;
    },
    setCameraFollow(yaw: number, pitch = 0.42, dist = 9.5) {
      rt.camera.mode = "follow";
      rt.camera.shot = null;
      rt.camera.yaw = yaw;
      rt.camera.pitch = pitch;
      rt.camera.dist = dist;
      rt.camera.snap = true;
    },
    setCameraShot(pos: { x: number; y: number; z: number }, target: { x: number; y: number; z: number }) {
      rt.camera.mode = "shot";
      rt.camera.shot = { pos: { ...pos }, target: { ...target } };
      rt.camera.snap = true;
    },
    /** Test-only world setup used by deterministic visual captures. */
    showWorld() {
      setGame({
        screen: "game",
        mode: "explore",
        fade: 0,
        settingsOpen: false,
        focus: null,
        prompt: null,
        line: null,
        craftOpen: false,
        placing: null,
        hint: null
      });
      rt.player.lying = rt.player.lyingTarget = 0;
      rt.walked = Math.max(rt.walked, 10);
    },
    setGates(next: { pathCleared?: boolean; bridgeBuilt?: boolean; cliffOpen?: boolean; coveOpen?: boolean; groveOpen?: boolean }) {
      const g = getGame();
      const pathCleared = next.pathCleared ?? g.pathCleared;
      const bridgeBuilt = next.bridgeBuilt ?? g.bridgeBuilt;
      const cliffOpen = next.cliffOpen ?? g.cliffOpen;
      const coveOpen = next.coveOpen ?? g.coveOpen;
      const groveOpen = next.groveOpen ?? g.groveOpen;
      if (pathCleared !== g.pathCleared) rt.pathClearedT0 = pathCleared ? rt.time : -1;
      if (bridgeBuilt !== g.bridgeBuilt) rt.bridgeBuiltT0 = bridgeBuilt ? rt.time : -1;
      if (cliffOpen !== g.cliffOpen) rt.cliffOpenT0 = cliffOpen ? rt.time : -1;
      if (coveOpen !== g.coveOpen) rt.coveOpenT0 = coveOpen ? rt.time : -1;
      if (groveOpen !== g.groveOpen) rt.groveOpenT0 = groveOpen ? rt.time : -1;
      setGame({ pathCleared, bridgeBuilt, cliffOpen, coveOpen, groveOpen });
      return { pathCleared, bridgeBuilt, cliffOpen, coveOpen, groveOpen };
    },
    /** Chapter 2 world facts (gates go through setGates). */
    setChapterTwo(next: Partial<Pick<GameState, "reachedCove" | "coveBoxOpened" | "asked" | "chestTaken" | "barrelTaken" | "carry" | "fishDried" | "rainCaught" | "rainDone" | "boiled" | "boiledDay">>) {
      const g = getGame();
      if (next.coveBoxOpened !== undefined && next.coveBoxOpened !== g.coveBoxOpened) rt.coveBoxOpenT0 = next.coveBoxOpened ? rt.time : -1;
      if (next.carry !== undefined && next.carry !== g.carry) {
        rt.carry.liftT0 = next.carry ? rt.time : -100;
        rt.carry.trail = next.carry ? [{ x: rt.player.x, z: rt.player.z }] : [];
      }
      setGame(next);
    },
    /** Rain weight now (0..1); the weather eases back toward what the day wants. */
    setRain(k: number) {
      rt.rain.k = Math.max(0, Math.min(1, k));
      return rt.rain.k;
    },
    /** A frame's open sockets, in the order the focus offers them (shelves after the frame). */
    openSockets(id: string) {
      const b = getGame().buildings.find((x) => x.id === id);
      if (!b) throw new Error(`no building ${id}`);
      return offeredSockets(b).map((s) => s.id);
    },
    /** Stand the barrel exactly under a catcher corner's stream. */
    standBarrelUnder(catcherId: string, corner: number) {
      const g = getGame();
      const c = g.buildings.find((x) => x.id === catcherId);
      if (!c) throw new Error(`no catcher ${catcherId}`);
      const p = pourPoint(corner);
      const w = toWorld(c, p.x, p.z);
      setGame({ buildings: g.buildings.map((b) => (b.type === "barrel" ? { ...b, x: w.x, z: w.z } : b)) });
      return w;
    },
    /** The title's "Chapter 2" start (Day 4 morning with Chapter 1 complete). */
    startChapterTwo() {
      void startChapterTwo();
      return true;
    },
    /** The title's "Chapter 3" start (Day 7 morning with Chapters 1 and 2 complete). */
    startChapterThree() {
      void startChapterThree();
      return true;
    },
    /**
     * Chapter 3 laying: fix the aimed direction (0–15, 4 = east; null = follow
     * the player again), so a spec presses the real keys and buttons without steering.
     */
    setPipeDir(dir: number | null) {
      rt.pipe.forceDir = dir;
      return dir;
    },
    /** Let water that is still running along the pipes arrive at once (timed visuals only). */
    settleWater() {
      for (const [id, t] of rt.water.start) rt.water.start.set(id, { t: rt.time - t.dur - 0.01, dur: t.dur });
      return rt.water.start.size;
    },
    /** Build a line from an open end with the real placement rules (no materials): [direction, kind, notch] per piece. */
    buildLine(from: string, steps: Array<[number, "long" | "short", number]>) {
      const g = getGame();
      const env = pipeEnv(g.buildings);
      const check = pipeCheck(currentGates(), g.buildings);
      let net = g.water;
      let at = from;
      const problems: Array<string | null> = [];
      for (const [dir, kind, notch] of steps) {
        const plan = planPiece(net, env, check, at, dir, kind, notch);
        problems.push(plan?.problem ?? "none");
        if (!plan || plan.problem) break;
        const added = addPiece(net, plan);
        net = added.net;
        at = added.joint;
      }
      setGame({ water: net });
      return { end: at, problems };
    },
    setWater(net: Network) {
      setGame({ water: { joints: net.joints.map((j) => ({ ...j })), pipes: net.pipes.map((p) => ({ ...p })), next: net.next } });
      return getGame().water.pipes.length;
    },
    setChapterThree(next: Partial<Pick<GameState, "reachedUpper" | "stairsOpen" | "bucketFilled" | "tankFilled" | "kaiStage">> & { pipePlan?: boolean }) {
      const { pipePlan, ...facts } = next;
      if (facts.stairsOpen && !getGame().stairsOpen) rt.stairsOpenT0 = -1;
      if (pipePlan !== undefined) setGame({ kai: { ...getGame().kai, pipePlan } });
      setGame(facts);
    },
    /** Kai arrives at the end of the route he is walking (long authored walks). */
    finishKaiRoute() {
      const end = rt.kai.route[rt.kai.route.length - 1];
      if (end) {
        rt.kai.x = end.x;
        rt.kai.z = end.z;
      }
      rt.kai.route = [];
      rt.kai.walkTo = null;
      return { x: rt.kai.x, z: rt.kai.z };
    },
    /** A bucket's or tank's water (cups). */
    setContainerWater(id: string, water: number) {
      setGame({ buildings: getGame().buildings.map((b) => (b.id === id ? { ...b, water } : b)) });
      return water;
    },
    /** Play the helicopter rescue and its card from the Escape setup. */
    playRescue() {
      void rescue();
      return true;
    },
    setWorldFacts(next: Partial<Pick<GameState, "signalLit" | "rescued" | "kaiStage" | "caveBoxOpened">>) {
      const g = getGame();
      if (next.signalLit !== undefined && next.signalLit !== g.signalLit) rt.signalLitT0 = next.signalLit ? rt.time : -1;
      if (next.caveBoxOpened !== undefined && next.caveBoxOpened !== g.caveBoxOpened) rt.caveBoxOpenT0 = next.caveBoxOpened ? rt.time : -1;
      setGame(next);
    },
    setInCave(on: boolean) {
      setGame({ inCave: on });
      const at = on ? CAVE_ENTRY : CAVE_OUTSIDE;
      const p = place(at.x, at.z, at.x + Math.sin(at.yaw), at.z + Math.cos(at.yaw));
      rt.camera.mode = "follow";
      rt.camera.shot = null;
      rt.camera.yaw = at.yaw + Math.PI;
      rt.camera.snap = true;
      return p;
    },
    startRescue() {
      rt.rescueT0 = rt.time;
      return rt.rescueT0;
    },
    kaiRoute(name: keyof typeof KAI_ROUTES) {
      const points = KAI_ROUTES[name];
      if (!points) throw new Error(`no Kai route ${name}`);
      void walkKaiRoute(points);
      return rt.kai.route.length;
    },
    setLight(light: number, target = light) {
      rt.light = Math.max(0, Math.min(1, light));
      rt.lightTarget = Math.max(0, Math.min(1, target));
      return { light: rt.light, lightTarget: rt.lightTarget };
    },
    setTaken(id: string, taken: boolean) {
      // Fishing spots rest in the same map, so a test can hold one resting across a slow reload.
      if (!NODE_BY_ID.has(id) && !FISH_SPOTS.some((s) => s.id === id)) throw new Error(`no node ${id}`);
      if (taken) {
        rt.taken.set(id, 10_000);
        rt.regrown.delete(id);
      } else {
        rt.taken.delete(id);
        rt.regrown.delete(id);
      }
    },
    setBuildings(buildings: PlacedBuilding[], animate = false) {
      rt.fireT0.clear();
      rt.builtT0.clear();
      for (const b of buildings) {
        if (animate && b.lit) rt.fireT0.set(b.id, rt.time);
        if (animate && b.type === "shelter" && b.built) rt.builtT0.set(b.id, rt.time);
      }
      setGame({ buildings: buildings.map((b) => ({ ...b })) });
    },
    /** Stable, read-only coordinates for visual harnesses. */
    world() {
      return {
        spawn: { ...SPAWN },
        fallenTree: { ...FALLEN_TREE },
        bridge: { ...BRIDGE, beachSide: { ...BRIDGE.beachSide } },
        pond: { ...POND },
        waterSpots: WATER_SPOTS.map((p) => ({ ...p })),
        fishSpots: FISH_SPOTS.map((p) => ({ ...p })),
        caveSign: { ...CAVE_SIGN },
        cliffSign: { ...CLIFF_SIGN },
        caveMouth: { ...CAVE_MOUTH },
        caveEntry: { ...CAVE_ENTRY },
        caveExit: { ...CAVE_EXIT },
        caveOutside: { ...CAVE_OUTSIDE },
        caveBox: { ...CAVE_BOX },
        caveChamber: { ...CAVE_CHAMBER },
        rockfall: { ...ROCKFALL },
        cliffPath: CLIFF_PATH.map((p) => ({ ...p })),
        clifftop: { ...CLIFFTOP },
        signalPad: { ...SIGNAL_PAD },
        helicopterPad: { ...HELICOPTER_PAD },
        rescueShot: { pos: { ...RESCUE_SHOT.pos }, target: { ...RESCUE_SHOT.target } },
        rescueSeconds: RESCUE_SECONDS,
        kaiRoutes: {
          toRockfall: KAI_ROUTES.toRockfall.map((p) => ({ ...p })),
          toClifftop: KAI_ROUTES.toClifftop.map((p) => ({ ...p }))
        },
        nodes: NODES.map((n) => ({ ...n })),
        cove: { ...COVE }, covePassage: COVE_PASSAGE.map((p) => ({ ...p })), coveCrate: { ...COVE_CRATE },
        seaChest: { ...SEA_CHEST }, coveBarrel: { ...COVE_BARREL }, kaiCove: { ...KAI_COVE },
        grove: { ...GROVE }, groveGate: { ...GROVE_GATE },
        shelf: { ...SHELF }, stairs: STAIRS.map((p) => ({ ...p })), climbPath: CLIMB_PATH.map((p) => ({ ...p })), tangle: { ...TANGLE_SPOT },
        tableRock: { ...TABLE_ROCK }, kaiUpper: { ...KAI_UPPER }, kaiTank: { ...KAI_TANK_SPOT },
        intakes: INTAKES.map((i) => ({ ...i, name: INTAKE_SPOTS.find((s) => s.id === i.id)!.name }))
      };
    },
    setMic(on: boolean) {
      setGame({ settings: { ...getGame().settings, mic: on } });
    },
    perf() {
      return { ...perf };
    },
    timeScale() {
      return rt.time;
    }
  };
  (window as unknown as { __si: typeof api }).__si = api;
}
