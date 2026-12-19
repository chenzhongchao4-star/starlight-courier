// Keyboard + mouse controls for Starlight Courier.
//
//   ↑ / ↓ or mouse up/down    climb / dive        (pitch)
//   ← / → or A / D, mouse x   bank left / right  (roll, and so turn)
//   W / S                     throttle up / down
//   SPACE                     drop a lantern parcel
//   P or ESC                  pause        M  mute        ENTER  start/restart
//
// Mouse steering is relative to the canvas centre: park the pointer where
// you want the nose to go, like pointing the little plane at the sky.

export function createInput(canvas) {
  const keys = new Set();
  const mouse = { x: 0.5, y: 0.5, active: false };
  const pressed = new Set(); // edge-triggered, consumed by the game loop

  addEventListener("keydown", (event) => {
    const key = event.key.toLowerCase();
    if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key)) {
      event.preventDefault();
    }
    if (!keys.has(key)) pressed.add(key);
    keys.add(key);
  });
  addEventListener("keyup", (event) => keys.delete(event.key.toLowerCase()));
  addEventListener("blur", () => keys.clear());

  canvas.addEventListener("pointermove", (event) => {
    const rect = canvas.getBoundingClientRect();
    mouse.x = (event.clientX - rect.left) / rect.width;
    mouse.y = (event.clientY - rect.top) / rect.height;
    mouse.active = true;
  });
  canvas.addEventListener("pointerdown", () => pressed.add("pointer"));
  canvas.addEventListener("pointerleave", () => { mouse.active = false; });

  function axis(negKeys, posKeys) {
    let v = 0;
    for (const k of negKeys) if (keys.has(k)) v -= 1;
    for (const k of posKeys) if (keys.has(k)) v += 1;
    return v;
  }

  return {
    // Continuous flight controls for this frame.
    flight() {
      let pitch = axis(["arrowdown"], ["arrowup"]);
      let roll = axis(["arrowleft", "a"], ["arrowright", "d"]);
      if (mouse.active && pitch === 0 && roll === 0) {
        const dx = (mouse.x - 0.5) * 2;
        const dy = (0.5 - mouse.y) * 2;
        roll = Math.abs(dx) > 0.08 ? dx : 0;
        pitch = Math.abs(dy) > 0.08 ? dy : 0;
      }
      const drop = pressed.has(" ");
      pressed.delete(" "); // edge-triggered: one press, one parcel
      return {
        pitch: clampAxis(pitch),
        roll: clampAxis(roll),
        throttleDelta: axis(["s"], ["w"]),
        drop,
      };
    },
    // True once per physical press.
    consume(key) {
      const had = pressed.has(key);
      pressed.delete(key);
      return had;
    },
    anyStart() {
      return this.consume("enter") || this.consume(" ") || this.consume("pointer");
    },
    clearEdges() { pressed.clear(); },
  };
}

function clampAxis(v) {
  return Math.max(-1, Math.min(1, v));
}
