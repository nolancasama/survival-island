import { getGame, setGame, toast } from "../store";
import { rt } from "../runtime";
import { count, removeAll } from "../logic/inventory";
import { RADIO_DAY } from "../logic/quest";
import { KAI_ROUTES, RESCUE_SECONDS, RESCUE_SHOT, ROCKFALL, isOnClifftop } from "../world/phase3";
import { walkKaiRoute } from "../kaiRoute";
import { ask, fastMode, say } from "./ask";
import { refreshQuest, save, showPlaces, updateHint, wait } from "./session";
import { audio } from "../../audio/audio";

/** Kai's Finale routes finish independently of the player's current action. */
export function sendKaiAhead() {
  walkKaiRoute(getGame().cliffOpen ? KAI_ROUTES.toClifftop : KAI_ROUTES.toRockfall);
}

/** An interrupted walk resumes at its destination, never halfway along the trail. */
export function restoreEscapeKai() {
  const route = getGame().cliffOpen ? KAI_ROUTES.toClifftop : KAI_ROUTES.toRockfall;
  const end = route[route.length - 1];
  rt.kai.x = end.x;
  rt.kai.z = end.z;
  rt.kai.route = [];
  rt.kai.walkTo = null;
  setGame({ kaiStage: getGame().cliffOpen ? "clifftop" : "rockfall" });
}

/** Observe arrival facts during live play; each is sticky and saved immediately. */
export function checkEscapeArrivals() {
  const g = getGame();
  if (g.quest.day !== RADIO_DAY || g.rescued) return;
  const destination = g.cliffOpen ? "clifftop" : "rockfall";
  if (g.kai.escapeMorning && !rt.kai.route.length && g.kaiStage !== destination) {
    setGame({ kaiStage: destination });
    updateHint();
    save();
  }
  if (!g.inCave && g.cliffOpen && !g.reachedClifftop && isOnClifftop(rt.player.x, rt.player.z)) {
    setGame({ reachedClifftop: true, mode: "talk", focus: null });
    refreshQuest();
    void arrivalLine();
  }
}

async function arrivalLine() {
  await say("self", "Wow! I can see the whole island!", "わあ！ しまが ぜんぶ みえる！");
  setGame({ mode: "explore" });
}

/** Both survivors push together; the authored world animation rolls the rocks away. */
export async function clearRockfall() {
  const g = getGame();
  if (g.cliffOpen) return;
  if (g.quest.day !== RADIO_DAY) {
    setGame({ mode: "talk" });
    await say("game", "CLIFF → Rocks fell. The path is closed.", "がけ → いわが おちた。 みちは とおれないよ。");
    setGame({ mode: "explore" });
    return;
  }
  if (g.kaiStage !== "rockfall" || rt.kai.route.length) {
    toast({ en: "Kai is coming!", ja: "カイが くるよ！ まってね。", icon: "needs", tone: "info" });
    return;
  }
  const said = await ask({ kind: "command", options: ["canHelp"], picture: "stone", cancellable: true, readSentence: true });
  if (!said) return;
  setGame({ mode: "busy", focus: null });
  await say("kai", "Yes, I can! One, two, three!", "もちろん！ いち、に、さん！");
  rt.kai.yaw = Math.atan2(ROCKFALL.x - rt.kai.x, ROCKFALL.z - rt.kai.z);
  rt.player.yaw = Math.atan2(ROCKFALL.x - rt.player.x, ROCKFALL.z - rt.player.z);
  rt.pushT0 = rt.time;
  await wait(600);
  audio.play("rumble");
  rt.cliffOpenT0 = rt.time;
  setGame({ cliffOpen: true });
  refreshQuest();
  await wait(1500);
  sendKaiAhead();
  showPlaces(["clifftop"]);
  setGame({ mode: "explore" });
  updateHint();
  save();
}

/** The bag item can only be lit here, and this climax always asks the familiar command. */
export async function useSignalPad() {
  const g = getGame();
  if (!g.cliffOpen || g.quest.day !== RADIO_DAY) return;
  if (g.signalLit) {
    await radioCall();
    return;
  }
  if (count(g.bag, "signalFire") === 0) {
    setGame({ mode: "talk", focus: null });
    await say("self", "We need a signal fire.", "のろしが ひつようだね。");
    setGame({ mode: "explore" });
    return;
  }
  const said = await ask({ kind: "command", options: ["makeFire"], picture: "signalFire", cancellable: true, readSentence: true });
  if (!said || getGame().signalLit) return;
  const bag = removeAll(getGame().bag, { signalFire: 1 });
  if (!bag) return;
  setGame({ bag, signalLit: true, mode: "busy", focus: null });
  rt.signalLitT0 = rt.time;
  audio.play("signalWhoosh");
  refreshQuest();
  await wait(1400);
  await say("kai", "Look at the smoke!", "けむりを みて！");
  await radioCall();
}

/** The Finale's signal fire and radio call bring the helicopter to the cliff. */
export async function radioCall() {
  const g = getGame();
  if (g.quest.day !== RADIO_DAY || !g.signalLit || g.rescued) return;
  setGame({ mode: "busy", focus: null });
  audio.play("radioStatic");
  await wait(700);
  await ask({
    kind: "choice",
    options: ["needHelp", "needWater", "sleep"],
    question: { en: "Hello? Hello? What do you need?", by: "radio" },
    picture: "radio",
    readQuestion: true
  });
  setGame({ mode: "busy" });
  audio.play("radioStatic");
  await say("radio", "Help is on the way!", "いま たすけに いくよ！");
  setGame({ radioTried: true });
  await rescue();
}

/** The helicopter lands on the plateau and the rescue card follows. */
export async function rescue() {
  if (getGame().quest.day !== RADIO_DAY) return;
  setGame({ mode: "busy", focus: null, prompt: null, line: null });
  rt.rescueT0 = rt.time;
  rt.camera.mode = "shot";
  rt.camera.shot = RESCUE_SHOT;
  audio.startRescueMusic();
  audio.startRotor(RESCUE_SECONDS);
  if (fastMode()) {
    await wait(RESCUE_SECONDS * 1000);
    rt.rescueT0 = rt.time - RESCUE_SECONDS;
  } else {
    while (rt.time - rt.rescueT0 < RESCUE_SECONDS) await wait(100);
  }
  audio.stopRotor();
  await say("kai", "We did it! We're going home!", "やったね！ いえに かえれるよ！");
  setGame({ rescued: true });
  refreshQuest();
  setGame({ screen: "dayEnd", mode: "busy", focus: null, hint: null });
  save();
}
