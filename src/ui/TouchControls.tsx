import { useEffect, useRef, useState } from "react";
import { useGame } from "../game/store";
import { onMovementReset, rt } from "../game/runtime";
import { interact } from "../game/flow/actions";
import { Icon } from "./icons";

const RADIUS = 56;

/** Left thumb stick. Writes straight into the runtime input (no React state per frame). */
function Joystick() {
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const pointer = useRef<number | null>(null);
  const origin = useRef({ x: 0, y: 0 });

  const update = (e: React.PointerEvent) => {
    let dx = e.clientX - origin.current.x;
    let dy = e.clientY - origin.current.y;
    const l = Math.hypot(dx, dy);
    if (l > RADIUS) {
      dx = (dx / l) * RADIUS;
      dy = (dy / l) * RADIUS;
    }
    setKnob({ x: dx, y: dy });
    const dead = 0.15;
    const nx = dx / RADIUS;
    const ny = -dy / RADIUS;
    rt.joy.x = Math.abs(nx) < dead ? 0 : nx;
    rt.joy.y = Math.abs(ny) < dead ? 0 : ny;
    rt.joy.active = true;
  };
  const end = () => {
    pointer.current = null;
    setKnob({ x: 0, y: 0 });
    rt.joy.x = 0;
    rt.joy.y = 0;
    rt.joy.active = false;
  };
  useEffect(() => {
    const unsubscribe = onMovementReset(end);
    return () => {
      unsubscribe();
      rt.joy.x = rt.joy.y = 0;
      rt.joy.active = false;
    };
  }, []);

  return (
    <div
      className="joystick ui"
      data-testid="joystick"
      onPointerDown={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        origin.current = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        pointer.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        update(e);
      }}
      onPointerMove={(e) => {
        if (pointer.current === e.pointerId) update(e);
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
    >
      <div className="joystick-knob" style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }} />
    </div>
  );
}

function RunToggle() {
  const [on, setOn] = useState(rt.runToggle);
  useEffect(() => onMovementReset(() => setOn(false)), []);
  return (
    <button
      className={`run-toggle ui ${on ? "on" : ""}`}
      onClick={() => {
        rt.runToggle = !rt.runToggle;
        setOn(rt.runToggle);
      }}
      aria-pressed={on}
      aria-label="Run"
      data-testid="run-toggle"
    >
      <Icon id="run" size={28} />
    </button>
  );
}

export function TouchControls() {
  const touch = useGame((s) => s.touch);
  const screen = useGame((s) => s.screen);
  const mode = useGame((s) => s.mode);
  const focus = useGame((s) => s.focus);
  const layingPipe = useGame((s) => s.pipe?.kind === "lay");
  if (!touch || screen !== "game") return null;
  const walking = mode === "explore" || mode === "place" || (mode === "pipe" && layingPipe);
  return (
    <>
      {walking && <Joystick />}
      {walking && <RunToggle />}
      {mode === "explore" && focus && (
        <button className="touch-action ui" onClick={() => void interact()} aria-label={`${focus.verb} ${focus.noun}`} data-testid="touch-action">
          <Icon id="hand" size={44} />
          <span>
            {focus.verb} {focus.noun}
          </span>
        </button>
      )}
    </>
  );
}
