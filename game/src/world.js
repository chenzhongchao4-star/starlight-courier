// Starlight Courier — flight model and mission world.
//
// You fly the dawn mail in a little lantern-lit prop plane: thread the
// glowing checkpoint rings, drop lantern parcels over sleeping villages,
// keep clear of storm cells and rock spires, then bring her home to the
// Dawn Gate runway before the fuel (and the night) runs out.
//
// Units: position in metres (x east, y north), altitude in feet, speed in
// knots, heading in degrees (0 = north). The renderer projects this world
// from a chase camera behind the aircraft.

export const COURSE = {
  startAltFt: 950,
  stallKt: 44,
  maxKt: 138,
  fuelSeconds: 210,
  runway: { x: 0, y: 9200, heading: 0, length: 900, width: 90 },
};

// Deterministic RNG so every dawn (and every screenshot) is the same dawn.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Rolling farmland with a river valley; height in feet. Flat near the
// runway so a careful approach can actually touch down.
export function terrainHeightFt(x, y) {
  const r = COURSE.runway;
  const dRunway = Math.hypot(x - r.x, y - (r.y - 200));
  const flat = Math.min(1, Math.max(0, (dRunway - 700) / 900));
  const hills =
    130 * Math.sin(x / 1400 + 1.7) * Math.cos(y / 1700) +
    90 * Math.sin((x + y) / 900) +
    55 * Math.sin(x / 420 - y / 610);
  const riverDip = -70 * Math.exp(-((x - 650 * Math.sin(y / 1600)) ** 2) / (2 * 260 ** 2));
  return Math.max(0, (150 + hills + riverDip) * flat);
}

export function createWorld(seed = 7) {
  const rng = mulberry32(seed);
  const rings = [
    { x: 0, y: 1500, alt: 950, r: 130 },
    { x: -650, y: 3100, alt: 1150, r: 120 },
    { x: 500, y: 4700, alt: 800, r: 115 },
    { x: -350, y: 6300, alt: 1250, r: 110 },
    { x: 150, y: 7700, alt: 900, r: 105 },
  ].map((ring) => ({ ...ring, done: false, flash: 0 }));
  const villages = [
    { x: 420, y: 2350, name: "Emberwick", delivered: false },
    { x: -520, y: 5450, name: "Lantern Hollow", delivered: false },
    { x: 380, y: 7000, name: "Dawnford", delivered: false },
  ];
  const hazards = [];
  for (let i = 0; i < 16; i++) {
    hazards.push({
      kind: i % 3 === 2 ? "spire" : "storm",
      x: (rng() - 0.5) * 2600,
      y: 900 + rng() * 7600,
      alt: 650 + rng() * 800,
      r: 120 + rng() * 90,
      hit: false,
    });
  }
  const stars = [];
  for (let i = 0; i < 14; i++) {
    stars.push({
      x: (rng() - 0.5) * 1800, y: 700 + rng() * 8000,
      alt: 700 + rng() * 700, taken: false,
    });
  }
  // The sortie: rings and drops interleaved, then the landing.
  const missions = [
    { type: "ring", ref: rings[0], label: "Thread the first ring" },
    { type: "drop", ref: villages[0], label: "Drop a lantern parcel over Emberwick (SPACE)" },
    { type: "ring", ref: rings[1], label: "Climb through the west ring" },
    { type: "ring", ref: rings[2], label: "Dive for the river ring" },
    { type: "drop", ref: villages[1], label: "Deliver to Lantern Hollow (SPACE)" },
    { type: "ring", ref: rings[3], label: "Thread the high ring" },
    { type: "drop", ref: villages[2], label: "Last parcel: Dawnford (SPACE)" },
    { type: "ring", ref: rings[4], label: "Final ring — line up for home" },
    { type: "land", ref: COURSE.runway, label: "Land on the Dawn Gate runway — slow, level, gentle" },
  ];
  return {
    seed, rng, rings, villages, hazards, stars, missions,
    state: "title", // title | flying | paused | won | lost
    loseReason: "",
    time: 0, score: 0, combo: 0, bestCombo: 0,
    missionIndex: 0, banner: "", bannerT: 0,
    plane: {
      x: 0, y: 0, alt: COURSE.startAltFt, heading: 0,
      speedKt: 86, throttle: 0.55, pitch: 0, roll: 0,
      vspeedFpm: 0, fuel: 1, hull: 3, parcels: 3,
    },
    parcelsInFlight: [],
    events: [], // one-frame event names for sound / effects: ring, drop, hit...
    shake: 0,
  };
}

export function currentMission(world) {
  return world.missions[Math.min(world.missionIndex, world.missions.length - 1)];
}

function angleDelta(a, b) {
  let d = (a - b) % 360;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return d;
}

export function bearingTo(world, tx, ty) {
  const p = world.plane;
  const deg = (Math.atan2(tx - p.x, ty - p.y) * 180) / Math.PI;
  return (deg + 360) % 360;
}

function completeMission(world, points, banner) {
  world.score += points + world.combo * 25;
  world.combo += 1;
  world.bestCombo = Math.max(world.bestCombo, world.combo);
  world.banner = banner;
  world.bannerT = 2.6;
  world.missionIndex += 1;
}

// input: { pitch: -1..1 (up positive), roll: -1..1, throttleDelta, drop }
export function stepWorld(world, dt, input) {
  world.events.length = 0;
  if (world.state !== "flying") return;
  const p = world.plane;
  world.time += dt;
  world.bannerT = Math.max(0, world.bannerT - dt);
  world.shake = Math.max(0, world.shake - dt * 2.2);

  // Throttle and airspeed: the engine pulls toward a throttle speed,
  // climbing bleeds knots, diving buys them back.
  p.throttle = p.fuel <= 0 ? 0
    : clamp(p.throttle + input.throttleDelta * dt * 0.55, 0, 1);
  const stalled = p.speedKt < COURSE.stallKt;
  p.pitch += (input.pitch * 0.5 - p.pitch) * Math.min(1, dt * 3.2);
  p.roll += (input.roll * 0.85 - p.roll) * Math.min(1, dt * 3.6);
  const climbFpm = stalled ? -900 : p.pitch * 1150 * (p.speedKt / 90);
  p.vspeedFpm += (climbFpm - p.vspeedFpm) * Math.min(1, dt * 2.4);
  const targetKt = 34 + p.throttle * (COURSE.maxKt - 34) - p.vspeedFpm / 95;
  p.speedKt += (targetKt - p.speedKt) * Math.min(1, dt * 0.55);
  p.speedKt = clamp(p.speedKt, 18, 165);

  // Bank turns the nose; a slow wing turns reluctantly.
  const turnRate = p.roll * 26 * Math.min(1, p.speedKt / 80);
  p.heading = (p.heading + turnRate * dt + 360) % 360;
  const speedMs = p.speedKt * 0.514;
  const rad = (p.heading * Math.PI) / 180;
  p.x += Math.sin(rad) * speedMs * dt;
  p.y += Math.cos(rad) * speedMs * dt;
  p.alt += (p.vspeedFpm / 60) * dt;
  p.alt = Math.min(p.alt, 3200);

  // Fuel burns with throttle; star canisters top her up.
  p.fuel -= (dt / COURSE.fuelSeconds) * (0.45 + p.throttle * 0.9);
  if (p.fuel <= 0) { p.fuel = 0; p.throttle = 0; }
  for (const star of world.stars) {
    if (!star.taken && Math.hypot(star.x - p.x, star.y - p.y) < 95 &&
        Math.abs(star.alt - p.alt) < 170) {
      star.taken = true;
      p.fuel = Math.min(1, p.fuel + 0.22);
      world.score += 60;
      world.events.push("star");
      world.banner = "Star fuel aboard +22%";
      world.bannerT = 1.6;
    }
  }

  // Parcels fall with the plane's momentum; score by closeness to the
  // village green when the lantern touches down.
  if (input.drop && p.parcels > 0) {
    p.parcels -= 1;
    world.parcelsInFlight.push({
      x: p.x, y: p.y, alt: p.alt,
      vx: Math.sin(rad) * speedMs * 0.82, vy: Math.cos(rad) * speedMs * 0.82,
      vz: p.vspeedFpm / 60,
    });
    world.events.push("drop");
  }
  for (const parcel of world.parcelsInFlight) {
    parcel.vz -= 32 * dt;
    parcel.x += parcel.vx * dt; parcel.y += parcel.vy * dt;
    parcel.alt += parcel.vz * dt;
    if (parcel.alt <= terrainHeightFt(parcel.x, parcel.y) + 4) {
      parcel.landed = true;
      const mission = currentMission(world);
      const village = world.villages.reduce((best, v) =>
        Math.hypot(v.x - parcel.x, v.y - parcel.y) <
        Math.hypot(best.x - parcel.x, best.y - parcel.y) ? v : best);
      const dist = Math.hypot(village.x - parcel.x, village.y - parcel.y);
      if (mission.type === "drop" && mission.ref === village && dist < 420) {
        village.delivered = true;
        const points = dist < 140 ? 500 : dist < 260 ? 350 : 200;
        completeMission(world, points,
          dist < 140 ? `Bullseye over ${village.name}! +${points}` :
                       `Delivered to ${village.name} +${points}`);
        world.events.push("delivered");
      } else if (dist < 420 && !village.delivered) {
        village.delivered = true;
        world.score += 120;
        world.banner = `A lantern for ${village.name} (off-route) +120`;
        world.bannerT = 1.8;
        world.events.push("delivered");
      } else {
        world.combo = 0;
        world.banner = "The parcel fizzled in a field…";
        world.bannerT = 1.8;
        world.events.push("miss");
      }
      // A spare parcel is always loaded at the next ring: no soft-locks.
      if (p.parcels === 0 && world.missions.some(
          (m, i) => i >= world.missionIndex && m.type === "drop")) p.parcels = 1;
    }
  }
  world.parcelsInFlight = world.parcelsInFlight.filter((q) => !q.landed);

  // Rings: crossing the hoop's plane inside its radius counts.
  const mission = currentMission(world);
  for (const ring of world.rings) {
    ring.flash = Math.max(0, ring.flash - dt);
    // A ring threaded early still counts when its mission comes round:
    // fly it again to complete the mission, never a soft-lock.
    if (ring.done && !(mission.type === "ring" && mission.ref === ring)) continue;
    const d = Math.hypot(ring.x - p.x, ring.y - p.y);
    if (d < ring.r * 0.92 && Math.abs(ring.alt - p.alt) < ring.r * 0.95) {
      ring.done = true;
      ring.flash = 1;
      if (mission.type === "ring" && mission.ref === ring) {
        const centred = d < ring.r * 0.4 && Math.abs(ring.alt - p.alt) < ring.r * 0.4;
        completeMission(world, centred ? 450 : 300,
          centred ? "Dead centre! +450" : "Ring threaded +300");
      } else {
        world.score += 150;
        world.banner = "Ring threaded (off-route) +150";
        world.bannerT = 1.6;
      }
      world.events.push("ring");
      if (p.parcels < 3) p.parcels += 1;
    }
  }

  // Storm cells and spires bite: hull damage, a shake, combo lost.
  for (const hazard of world.hazards) {
    if (hazard.hit) continue;
    const near = Math.hypot(hazard.x - p.x, hazard.y - p.y) < hazard.r &&
      (hazard.kind === "storm"
        ? Math.abs(hazard.alt - p.alt) < 190
        : p.alt < hazard.alt + 260);
    if (near) {
      hazard.hit = true;
      p.hull -= 1;
      world.combo = 0;
      world.shake = 1;
      world.banner = hazard.kind === "storm"
        ? "Storm cell! The lanterns rattled loose…" : "Clipped a rock spire!";
      world.bannerT = 2;
      world.events.push("hit");
      if (p.hull <= 0) return lose(world, "The little plane came apart in the dark.");
    }
  }

  // Ground contact: a landing only counts on the runway, aligned with it,
  // slow and gentle. Anything else is a very short story.
  const groundFt = terrainHeightFt(p.x, p.y);
  if (p.alt <= groundFt + 6) {
    const r = COURSE.runway;
    const onRunway = Math.abs(p.x - r.x) < r.width / 2 &&
      p.y > r.y - r.length / 2 && p.y < r.y + r.length / 2;
    const aligned = Math.abs(angleDelta(p.heading, r.heading)) < 14;
    if (onRunway && aligned && p.speedKt < 72 && p.vspeedFpm > -620 &&
        currentMission(world).type === "land") {
      const smooth = p.vspeedFpm > -260 && p.speedKt < 58;
      world.score += smooth ? 900 : 550;
      world.score += Math.round(p.fuel * 400) + p.hull * 150;
      world.state = "won";
      world.events.push("won");
    } else if (onRunway && currentMission(world).type !== "land") {
      return lose(world, "Down at the Dawn Gate with the mail still aboard — the villages wait in vain.");
    } else if (onRunway) {
      return lose(world, !aligned ? "Sideways onto the runway — she slewed into the hedge."
        : p.speedKt >= 72 ? "Too hot! She ran off the far end into the dawn mist."
        : "Dropped her in from too high — the gear folded.");
    } else {
      return lose(world, "Down in the farmland, short of the Dawn Gate.");
    }
  }
  if (p.fuel <= 0 && p.alt <= groundFt + 40) {
    return lose(world, "Out of fuel and out of sky.");
  }
  if (Math.abs(p.x) > 4200 || p.y < -1400 || p.y > 11800) {
    world.banner = "Turn back — the mail route is behind you!";
    world.bannerT = Math.max(world.bannerT, 0.4);
  }
}

function lose(world, reason) {
  world.state = "lost";
  world.loseReason = reason;
  world.events.push("lost");
}

export function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}
