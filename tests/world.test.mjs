// Flight-model tests: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { createWorld, stepWorld, terrainHeightFt, COURSE } from "../game/src/world.js";

const idle = { pitch: 0, roll: 0, throttleDelta: 0, drop: false };

function fly(world, seconds, input = idle) {
  const steps = Math.round(seconds * 120);
  for (let i = 0; i < steps; i++) {
    stepWorld(world, 1 / 120, i === 0 ? input : { ...input, drop: false });
    if (world.state !== "flying") break;
  }
}

test("a fresh sortie starts on the title screen, plane airborne", () => {
  const world = createWorld(7);
  assert.equal(world.state, "title");
  assert.equal(world.plane.alt, COURSE.startAltFt);
  assert.equal(world.missions.length, 9);
});

test("throttle buys speed, climbing bleeds it, bank turns the nose", () => {
  const world = createWorld(7);
  world.state = "flying";
  fly(world, 6, { ...idle, throttleDelta: 1 });
  assert.ok(world.plane.speedKt > 110, `speed ${world.plane.speedKt}`);
  const headingBefore = world.plane.heading;
  fly(world, 3, { ...idle, roll: 1 });
  assert.ok(world.plane.heading > headingBefore + 20, `heading ${world.plane.heading}`);
  const altBefore = world.plane.alt;
  fly(world, 4, { ...idle, pitch: 1, throttleDelta: 1 });
  assert.ok(world.plane.alt > altBefore + 40, `alt ${world.plane.alt}`);
});

test("threading the first ring completes the first mission", () => {
  const world = createWorld(7);
  world.state = "flying";
  Object.assign(world.plane, { x: 0, y: 1420, alt: 950, heading: 0, speedKt: 90 });
  fly(world, 4);
  assert.equal(world.rings[0].done, true);
  assert.equal(world.missionIndex, 1);
  assert.ok(world.score >= 300);
});

test("a dropped parcel over the village delivers the mail", () => {
  const world = createWorld(7);
  world.state = "flying";
  world.missionIndex = 1;
  const village = world.villages[0];
  Object.assign(world.plane, {
    x: village.x, y: village.y - 260, alt: 700, heading: 0, speedKt: 70,
  });
  fly(world, 9, { ...idle, drop: true });
  assert.equal(village.delivered, true);
  assert.equal(world.missionIndex, 2);
});

test("a gentle aligned touchdown on the runway wins; farmland does not", () => {
  const world = createWorld(7);
  world.state = "flying";
  world.missionIndex = 8;
  Object.assign(world.plane, {
    x: 0, y: COURSE.runway.y - 320, alt: 34, heading: 0,
    speedKt: 56, throttle: 0.22, pitch: -0.2, vspeedFpm: -220,
  });
  fly(world, 16, { ...idle, pitch: -0.55, throttleDelta: 0 });
  assert.equal(world.state, "won");

  const down = createWorld(7);
  down.state = "flying";
  Object.assign(down.plane, { x: 900, y: 2000, alt: terrainHeightFt(900, 2000) + 30, vspeedFpm: -500 });
  fly(down, 12, { ...idle, pitch: -1, throttleDelta: -1 });
  assert.equal(down.state, "lost");
});

test("fuel burns with throttle and the world is deterministic", () => {
  const a = createWorld(11); a.state = "flying";
  const b = createWorld(11); b.state = "flying";
  fly(a, 20, { ...idle, throttleDelta: 1, roll: 0.3 });
  fly(b, 20, { ...idle, throttleDelta: 1, roll: 0.3 });
  assert.ok(a.plane.fuel < 0.92);
  assert.equal(a.plane.x, b.plane.x);
  assert.equal(a.plane.alt, b.plane.alt);
});
