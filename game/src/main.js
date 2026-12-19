// Starlight Courier — entry point and game loop.
//
// States: title → flying ⇄ paused → won / lost → title. The world steps
// at a fixed 120 Hz sub-step so the flight model is identical on every
// display; rendering is plain canvas 2D, no assets, no network.
//
// Screenshot scenes for the entry dossier: ?shot=title|flight|landing|won
// poses the real game (same code, same renderer) at a photogenic moment.

import { createWorld, stepWorld } from "./world.js";
import { drawScene } from "./render.js";
import { drawHud } from "./hud.js";
import { createInput } from "./input.js";
import { createAudio } from "./audio.js";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const input = createInput(canvas);
const audio = createAudio();
const params = new URLSearchParams(location.search);
const seed = Number(params.get("seed") ?? 7);

let world = createWorld(seed);
poseShot(params.get("shot"));

function poseShot(shot) {
  if (!shot) return;
  const p = world.plane;
  if (shot === "flight") {
    // Mid-sortie: banking toward the west ring, village below, storm near.
    world.state = "flying";
    world.time = 46; world.score = 1250; world.combo = 2; world.bestCombo = 2;
    world.missionIndex = 2;
    world.rings[0].done = true;
    world.villages[0].delivered = true;
    Object.assign(p, {
      x: -405, y: 2740, alt: 1060, heading: 326, speedKt: 97,
      throttle: 0.68, pitch: 0.14, roll: -0.38, vspeedFpm: 320, fuel: 0.74,
    });
  } else if (shot === "landing") {
    // Short final: runway ahead with its lights, gentle descent.
    world.state = "flying";
    world.time = 128; world.score = 3400; world.combo = 4; world.bestCombo = 5;
    world.missionIndex = 8;
    world.rings.forEach((ring) => { ring.done = true; });
    world.villages.forEach((v) => { v.delivered = true; });
    Object.assign(p, {
      x: 4, y: 8120, alt: 300, heading: 1, speedKt: 61,
      throttle: 0.3, pitch: -0.1, roll: 0.06, vspeedFpm: -240, fuel: 0.38,
    });
  } else if (shot === "won") {
    world.state = "won";
    world.time = 154; world.score = 4860; world.bestCombo = 6;
    world.missionIndex = 9;
    Object.assign(p, { x: 0, y: 9050, alt: 8, heading: 0, speedKt: 0, fuel: 0.31 });
  } else if (shot === "title") {
    world.state = "title";
    world.time = 8;
    Object.assign(p, { x: -120, y: 150, alt: 980, heading: 4, roll: -0.18, pitch: 0.05 });
  }
}

function startFlight() {
  const fresh = createWorld(seed);
  fresh.state = "flying";
  fresh.banner = "Dawn mail away — thread the first ring!";
  fresh.bannerT = 2.6;
  world = fresh;
  audio.unlock();
  input.clearEdges();
}

let last = performance.now();
let accumulator = 0;
const STEP = 1 / 120;

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;

  if (input.consume("m")) audio.toggleMute();
  if (world.state === "title" || world.state === "won" || world.state === "lost") {
    world.time += dt; // keep the sky alive behind the screens
    if (!params.get("shot") && input.anyStart()) startFlight();
  } else if (world.state === "paused") {
    if (input.consume("p") || input.consume("escape") || input.consume("pointer")) {
      world.state = "flying";
      input.clearEdges();
    }
  } else if (world.state === "flying") {
    if (input.consume("p") || input.consume("escape")) {
      world.state = "paused";
    } else {
      accumulator += dt;
      const controls = input.flight();
      let first = true;
      while (accumulator >= STEP) {
        // The drop edge fires on the first sub-step only.
        stepWorld(world, STEP, first ? controls : { ...controls, drop: false });
        for (const event of world.events) audio.event(event);
        first = false;
        accumulator -= STEP;
        if (world.state !== "flying") { accumulator = 0; break; }
      }
    }
  }
  audio.engine(world.plane.throttle, world.plane.speedKt, world.state === "flying");

  drawScene(ctx, world);
  drawHud(ctx, world);
}
requestAnimationFrame(frame);

// A handle for automated playtests (and curious pilots in the console).
globalThis.__game = {
  get world() { return world; },
  start: startFlight,
};
