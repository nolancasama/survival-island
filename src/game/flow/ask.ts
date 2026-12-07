import { PHRASES, type PhraseId } from "../logic/english";
import { judgeSpeech, type Judgement } from "../logic/speechMatch";
import { isGenuineMiss } from "../logic/speechAttempt";
import { makeRng, shuffle } from "../logic/rng";
import { getGame, setGame, type Line, type Mode, type PromptUi, type Speaker } from "../store";
import { recognition, HARD_ERRORS } from "../../audio/recognition";
import { tts } from "../../audio/tts";
import { audio } from "../../audio/audio";
import type { IconId } from "../../ui/icons";

/**
 * The English interaction layer. Everything the student says or chooses goes
 * through `ask()`, which resolves with the sentence they produced:
 *
 *  - command: one target sentence ("Get the wood."). Speech must match it;
 *    mic-free shows it among wrong-but-plausible sentences.
 *  - choice: several sentences, all valid ("I need water / food / wood");
 *    whichever is said or tapped is the answer.
 *
 * One press of Space / 🎤 = one bounded listening session. A valid interim
 * result is accepted at once; only a final word-bearing wrong answer is a miss.
 * Misses 1 and 2: try again. Miss 3: the
 * choices become tappable. Permission/hardware errors switch to tapping at once.
 */

export interface AskRequest {
  kind: "command" | "choice";
  options: PhraseId[];
  question?: { en: string; ja?: string; by: Speaker };
  picture?: IconId;
  cancellable?: boolean;
  /** Read the question aloud when the prompt opens. */
  readQuestion?: boolean;
  /** Legacy caller hint; targets are now read only by the manual speaker. */
  readSentence?: boolean;
}

interface Active {
  req: AskRequest;
  resolve: (id: PhraseId | null) => void;
  done: boolean;
  stopListening: (() => void) | null;
  session: number;
  /** Mode to return to when the prompt closes. */
  back: Mode;
}

let active: Active | null = null;
let promptId = 1;
let rng = makeRng(Date.now() % 100000);

export function seedChoices(seed: number) {
  rng = makeRng(seed);
}

/** Mic can be used right now (setting on, recogniser present, not blocked). */
export function micUsable(): boolean {
  const g = getGame();
  return g.settings.mic && recognition.supported && g.micState !== "blocked" && g.micState !== "unsupported";
}

const voice = (by: Speaker) => (by === "kai" ? { pitch: 0.95, rate: 0.9 } : by === "self" ? { pitch: 1.25, rate: 0.95 } : { pitch: 1.1, rate: 0.9 });

export function speak(text: string, by: Speaker = "game"): Promise<void> {
  return tts.speak(text, voice(by));
}

function update(patch: Partial<PromptUi>) {
  const p = getGame().prompt;
  if (!p) return;
  setGame({ prompt: { ...p, ...patch } });
}

function choicesFor(req: AskRequest) {
  if (req.kind === "choice") return req.options.map((id) => ({ id, en: PHRASES[id].en }));
  const target = req.options[0];
  const ids = [target, ...(PHRASES[target].distractors ?? [])].slice(0, 3);
  return shuffle(ids, rng).map((id) => ({ id, en: PHRASES[id].en }));
}

export function ask(req: AskRequest): Promise<PhraseId | null> {
  if (active && !active.done) finish(null);
  const g = getGame();
  const mic = micUsable();
  const prompt: PromptUi = {
    id: promptId++,
    kind: req.kind,
    question: req.question ?? null,
    picture: req.picture ?? null,
    sentences: req.options.map((id) => ({ id, en: PHRASES[id].en })),
    choices: choicesFor(req),
    status: "ready",
    heard: "",
    misses: 0,
    buttons: !mic,
    wrongId: null,
    matched: null,
    cancellable: Boolean(req.cancellable),
    reading: false
  };
  const back: Mode = g.mode === "talk" || g.mode === "ask" ? "talk" : "explore";
  setGame({ prompt, mode: "ask", line: null, selected: null });
  return new Promise((resolve) => {
    active = { req, resolve, done: false, stopListening: null, session: 0, back };
    void readOpening(req, prompt.id);
  });
}

async function readOpening(req: AskRequest, id: number) {
  if (getGame().prompt?.id === id && req.readQuestion && req.question) await speak(req.question.en, req.question.by);
}

async function readSentences(id: number) {
  const p = getGame().prompt;
  if (!p || p.id !== id) return;
  const generation = tts.generation;
  update({ reading: true });
  for (const s of p.sentences) {
    if (getGame().prompt?.id !== id || tts.generation !== generation || getGame().prompt?.status === "listening") return;
    await speak(s.en, "self");
  }
  if (getGame().prompt?.id === id) update({ reading: false });
}

/** Replay (🔊): the sentence to say, or in mic-free mode every choice in order (listening, not a give-away). */
export async function replay() {
  const p = getGame().prompt;
  if (!p || p.status === "listening") return;
  tts.cancel();
  if (p.buttons && !micUsable()) {
    const generation = tts.generation;
    if (p.question) await speak(p.question.en, p.question.by);
    for (const c of p.choices) {
      if (getGame().prompt?.id !== p.id || tts.generation !== generation) return;
      await speak(c.en, "self");
    }
    return;
  }
  void readSentences(p.id);
}

function finish(id: PhraseId | null) {
  const a = active;
  if (!a || a.done) return;
  a.done = true;
  a.session++;
  a.stopListening?.();
  a.stopListening = null;
  active = null;
  audio.setListening(false);
  setGame({ prompt: null, mode: a.back });
  a.resolve(id);
}

function succeed(id: PhraseId) {
  const a = active;
  if (!a || a.done) return;
  // One success = one action: everything after this is ignored.
  a.done = true;
  a.session++;
  a.stopListening?.();
  a.stopListening = null;
  audio.setListening(false);
  tts.cancel();
  audio.play("correct");
  update({ status: "correct", matched: id, wrongId: null });
  const g = getGame();
  setGame({
    said: g.said.includes(id) ? g.said : [...g.said, id],
    known: g.known.includes(id) ? g.known : [...g.known, id],
    daySaid: g.daySaid.includes(id) ? g.daySaid : [...g.daySaid, id],
    dayNew: g.said.includes(id) || g.dayNew.includes(id) ? g.dayNew : [...g.dayNew, id]
  });
  window.setTimeout(() => {
    active = null;
    if (getGame().prompt?.status === "correct") setGame({ prompt: null, mode: a.back });
    a.resolve(id);
  }, fastMode() ? 60 : 650);
}

function accepted(id: PhraseId): boolean {
  const a = active;
  if (!a) return false;
  return a.req.kind === "choice" ? a.req.options.includes(id) : a.req.options[0] === id;
}

/** Space / 🎤: start one listening session (or end the current one early). */
export async function micPress() {
  const a = active;
  const p = getGame().prompt;
  if (!a || a.done || !p) return;
  if (p.status === "listening") {
    cancelRecording();
    return;
  }
  if (!micUsable()) {
    update({ buttons: true });
    return;
  }
  const session = ++a.session;
  const current = () => active === a && !a.done && a.session === session && getGame().prompt?.id === p.id;
  update({ status: "listening", heard: "", reading: false, wrongId: null });
  await tts.cancelAndWait();
  if (!current()) return;
  const speechOptions = a.req.options.map((id) => PHRASES[id]);
  let last: Judgement = { kind: "none", heard: "" };
  let genuine = false;
  let failed = false;
  let hard = false;
  audio.setListening(true);
  audio.play("micOn");
  const stop = recognition.listen(
    {
      onResult(alts, isFinal) {
        if (!current() || tts.isSpeaking()) return;
        const j = judgeSpeech(alts, speechOptions);
        if (alts[0]) update({ heard: alts[0] });
        if (j.kind === "match" && accepted(j.id)) {
          succeed(j.id);
          return;
        }
        last = j;
        if (isFinal) genuine = isGenuineMiss(alts[0] ?? "", isFinal, j);
      },
      onError(err) {
        if (!current() || tts.isSpeaking()) return;
        failed = true;
        if (HARD_ERRORS.has(err)) hard = true;
      },
      onEnd() {
        if (!current() || tts.isSpeaking()) return;
        a.session++;
        audio.setListening(false);
        a.stopListening = null;
        audio.play("micOff");
        if (hard || (genuine && !failed)) miss(last, hard);
        else update({ status: "ready", heard: "" });
      }
    },
    7000
  );
  if (current()) a.stopListening = stop;
  else stop();
}

/** Cancel only this recording, including a pending TTS shutdown. */
export function cancelRecording() {
  const a = active;
  if (!a || a.done || getGame().prompt?.status !== "listening") return;
  a.session++;
  a.stopListening?.();
  a.stopListening = null;
  audio.setListening(false);
  update({ status: "ready", heard: "", reading: false });
}

// Any new game speech invalidates the microphone before speech can be accepted.
tts.onSpeakingChange((speaking) => {
  if (speaking) cancelRecording();
});

function miss(j: Judgement, hard: boolean) {
  const p = getGame().prompt;
  if (!p) return;
  if (hard) {
    setGame({ micState: "blocked", hint: "micBlocked" });
    update({ status: "miss", buttons: true });
    return;
  }
  const misses = p.misses + 1;
  audio.play("error");
  update({ status: j.kind === "unclear" ? "unclear" : "miss", misses, buttons: p.buttons || misses >= 3 });
}

/** Tap / click / number key on a sentence. */
export function choose(id: PhraseId) {
  const a = active;
  const p = getGame().prompt;
  if (!a || a.done || !p || !p.buttons || p.status === "listening") return;
  if (accepted(id)) {
    succeed(id);
    return;
  }
  audio.play("error");
  update({ status: "wrong", wrongId: id });
  window.setTimeout(() => {
    const now = getGame().prompt;
    if (now && now.id === p.id && now.wrongId === id) update({ wrongId: null, status: "ready" });
  }, 700);
}

export function chooseIndex(i: number) {
  const p = getGame().prompt;
  const c = p?.choices[i];
  if (c) choose(c.id);
}

export function cancelAsk() {
  const p = getGame().prompt;
  if (!p?.cancellable || p.status === "correct") return;
  tts.cancel();
  audio.setListening(false);
  finish(null);
}

export function isAsking() {
  return Boolean(active && !active.done);
}

// ---------------------------------------------------------------- dialogue

let lineId = 1;
let lineDone: (() => void) | null = null;

/** Show a line of dialogue, read it aloud, wait for Next. */
export function say(by: Speaker, en: string, ja?: string, extra: Partial<Line> = {}): Promise<void> {
  const line: Line = { id: lineId++, by, en, ja, ...extra };
  setGame({ line, mode: getGame().mode === "busy" ? "busy" : "talk", prompt: null });
  void speak(en, by);
  return new Promise((resolve) => {
    lineDone = () => {
      lineDone = null;
      resolve();
    };
    if (fastMode()) window.setTimeout(() => nextLine(), 30);
  });
}

/** Next ▶ (click, E, Space, Enter). */
export function nextLine() {
  if (!getGame().line || !lineDone) return;
  tts.cancel();
  audio.play("tick");
  setGame({ line: null });
  lineDone();
}

export function hasLine() {
  return Boolean(getGame().line && lineDone);
}

/** Test runs (?fast=1) skip pauses and auto-advance dialogue. */
export function fastMode(): boolean {
  return typeof location !== "undefined" && new URLSearchParams(location.search).get("fast") === "1";
}
