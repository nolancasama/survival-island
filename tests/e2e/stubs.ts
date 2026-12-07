/**
 * Browser stubs for automated runs: instant text-to-speech, a scripted
 * SpeechRecognition and a granted microphone. Injected with addInitScript.
 *
 * Tests steer recognition through window.__speech:
 *   { say: "get the wood" }        -> one interim + final result
 *   { error: "not-allowed" }       -> a permission error
 *   { say: null }                  -> silence (no-speech)
 */
export const BROWSER_STUBS = `
(() => {
  const w = window;
  w.__speech = { say: null, error: null, starts: 0, hold: false };
  w.__recognitions = [];
  w.__micUnavailable = false;
  const synth = w.speechSynthesis;
  if (synth) {
    // Cancellation may complete asynchronously, as it does on real devices.
    const pending = new Set();
    const cancelled = new Set();
    const end = (u) => { if (!pending.has(u)) return; pending.delete(u); cancelled.delete(u); u.onend && u.onend(); };
    w.__tts = {
      spoken: [], hold: false, holdCancel: false, startsWhileSpeaking: 0,
      get pending() { return pending.size; },
      get cancelling() { return cancelled.size; },
      finish() { [...pending].forEach(end); },
      finishCancel() { [...cancelled].forEach(end); }
    };
    Object.defineProperty(synth, 'speaking', { configurable: true, get: () => pending.size > 0 });
    Object.defineProperty(synth, 'pending', { configurable: true, get: () => pending.size > 0 });
    synth.speak = (u) => {
      pending.add(u);
      w.__tts.spoken.push(u.text);
      if (!w.__tts.hold) setTimeout(() => end(u), w.__ttsMs ?? 120);
    };
    synth.cancel = () => {
      [...pending].forEach((u) => cancelled.add(u));
      if (!w.__tts.holdCancel) [...cancelled].forEach(end);
    };
    synth.getVoices = () => [];
  }
  class FakeRecognition {
    constructor() { this.lang = ''; this.interimResults = false; this.maxAlternatives = 1; this.continuous = false; this._done = false; }
    start() {
      w.__speech.starts++;
      w.__recognitions.push(this);
      if (w.__tts?.pending) w.__tts.startsWhileSpeaking++;
      // Retain event handlers to model callbacks already queued before abort.
      this._callbacks = { result: this.onresult, error: this.onerror, end: this.onend };
      const plan = { ...w.__speech };
      if (plan.hold) return;
      setTimeout(() => {
        if (this._done) return;
        if (plan.error) {
          this.onerror && this.onerror({ error: plan.error });
          this._finish();
          return;
        }
        if (plan.say == null) {
          this.onerror && this.onerror({ error: 'no-speech' });
          this._finish();
          return;
        }
        const words = String(plan.say).split(' ');
        const emit = (text, isFinal) => {
          const result = [{ transcript: text }];
          result.isFinal = isFinal;
          this.onresult && this.onresult({ resultIndex: 0, results: [result] });
        };
        emit(words.slice(0, Math.max(1, words.length - 1)).join(' '), false);
        setTimeout(() => {
          if (this._done) return;
          emit(plan.say, true);
          setTimeout(() => this._finish(), 60);
        }, 150);
      }, 250);
    }
    result(text, isFinal = true) {
      const result = [{ transcript: text }];
      result.isFinal = isFinal;
      this._callbacks.result && this._callbacks.result({ resultIndex: 0, results: [result] });
    }
    error(error) { this._callbacks.error && this._callbacks.error({ error }); }
    end() { this._done = true; this._callbacks.end && this._callbacks.end(); }
    _finish() { if (this._done) return; this._done = true; this.onend && this.onend(); }
    stop() { setTimeout(() => this._finish(), 30); }
    abort() { this._finish(); }
  }
  w.SpeechRecognition = FakeRecognition;
  w.webkitSpeechRecognition = FakeRecognition;
  if (navigator.mediaDevices) {
    navigator.mediaDevices.getUserMedia = async () => {
      if (w.__micUnavailable) {
        const err = new Error("Microphone not detected");
        err.name = "NotFoundError";
        throw err;
      }
      return { getTracks: () => [] };
    };
  }
})();
`;
