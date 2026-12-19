// Chase-camera renderer for Starlight Courier.
//
// The camera rides behind and a little above the aircraft. World points
// (metres east/north, altitude in feet) are rotated into camera space by
// the plane's heading and perspective-projected; the whole scene rolls a
// fraction of the bank angle so a turn *feels* like a turn, while the
// instruments (hud.js) stay level, as instruments should.

import { COURSE, currentMission, terrainHeightFt } from "./world.js";

const FT = 0.3048; // feet to metres

export function makeCamera(world, width, height) {
  const p = world.plane;
  const rad = (p.heading * Math.PI) / 180;
  const fwd = { x: Math.sin(rad), y: Math.cos(rad) };
  const right = { x: fwd.y, y: -fwd.x };
  const horizonY = height * 0.46 + p.pitch * height * 0.16;
  const focal = height * 1.05;
  return {
    width, height, horizonY,
    // Project a world point; null when behind the camera.
    project(x, y, altFt) {
      const dx = x - p.x, dy = y - p.y;
      const forward = dx * fwd.x + dy * fwd.y;
      if (forward < 24) return null;
      const side = dx * right.x + dy * right.y;
      const up = (altFt - p.alt) * FT;
      const scale = focal / forward;
      return {
        x: width / 2 + side * scale,
        y: horizonY - up * scale,
        scale, forward,
      };
    },
  };
}

export function drawScene(ctx, world) {
  const { width, height } = ctx.canvas;
  const p = world.plane;
  const cam = makeCamera(world, width, height);
  const dawn = Math.min(1, world.time / 150); // sky warms as you fly

  drawSky(ctx, world, dawn);
  ctx.save();
  // Bank the world a little under the plane; add the damage shake.
  const shakeX = world.shake > 0 ? (Math.random() - 0.5) * 14 * world.shake : 0;
  const shakeY = world.shake > 0 ? (Math.random() - 0.5) * 10 * world.shake : 0;
  ctx.translate(width / 2 + shakeX, height * 0.58 + shakeY);
  ctx.rotate(-p.roll * 0.32);
  ctx.translate(-width / 2, -height * 0.58);

  drawHills(ctx, world, cam, dawn);
  drawGround(ctx, world, cam);
  drawRiver(ctx, world, cam);
  drawRunway(ctx, world, cam);
  for (const village of world.villages) drawVillage(ctx, world, cam, village);
  drawHazards(ctx, world, cam);
  drawStars(ctx, world, cam);
  drawRings(ctx, world, cam);
  for (const parcel of world.parcelsInFlight) drawParcel(ctx, cam, parcel);
  ctx.restore();

  drawPlane(ctx, world);
  if (world.state === "flying" && p.speedKt > 105) drawSpeedStreaks(ctx, world);
}

function drawSky(ctx, world, dawn) {
  const { width, height } = ctx.canvas;
  const sky = ctx.createLinearGradient(0, 0, 0, height * 0.62);
  sky.addColorStop(0, "#101d47");
  sky.addColorStop(0.45, dawn > 0.5 ? "#4a3a72" : "#2c2a5e");
  sky.addColorStop(0.8, "#a85a6e");
  sky.addColorStop(1, "#ff9e5e");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);

  // Fading stars, fixed to the sky (they parallax with heading a touch).
  const p = world.plane;
  ctx.fillStyle = "rgba(255,246,220,0.85)";
  for (let i = 0; i < 130; i++) {
    const sx = ((i * 197.3 - p.heading * 2.2) % width + width) % width;
    const sy = (i * 89.7) % (height * 0.42);
    const twinkle = 0.35 + 0.65 * Math.abs(Math.sin(world.time * 1.4 + i));
    ctx.globalAlpha = twinkle * (1 - dawn * 0.75) * (1 - sy / (height * 0.5));
    ctx.fillRect(sx, sy, i % 7 === 0 ? 2.4 : 1.4, i % 7 === 0 ? 2.4 : 1.4);
  }
  ctx.globalAlpha = 1;

  // The sun, shouldering up in the east (right when heading north).
  const sunAngle = ((90 - p.heading + 540) % 360) - 180;
  const sunX = width / 2 + (sunAngle / 70) * (width / 2);
  const sunY = height * 0.46 - dawn * height * 0.1;
  const glow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, height * 0.55);
  glow.addColorStop(0, "rgba(255,214,150,0.95)");
  glow.addColorStop(0.18, "rgba(255,160,90,0.45)");
  glow.addColorStop(1, "rgba(255,140,80,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height * 0.75);
  ctx.fillStyle = "#ffe3ae";
  ctx.beginPath(); ctx.arc(sunX, sunY, 26, 0, Math.PI * 2); ctx.fill();

  // A crescent moon keeping the night watch, opposite the sun.
  const moonX = width - sunX * 0.72, moonY = height * 0.13;
  ctx.fillStyle = "rgba(240,240,255,0.9)";
  ctx.beginPath(); ctx.arc(moonX, moonY, 17, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#1a2450";
  ctx.beginPath(); ctx.arc(moonX + 8, moonY - 4, 14, 0, Math.PI * 2); ctx.fill();
}

function drawHills(ctx, world, cam, dawn) {
  const { width } = ctx.canvas;
  const p = world.plane;
  for (const [parallax, lift, colour] of [
    [0.6, 66, "rgba(52,52,96,0.85)"],
    [1.4, 40, "rgba(38,58,74,0.95)"],
  ]) {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.moveTo(-60, cam.horizonY + 4);
    for (let x = -60; x <= width + 60; x += 36) {
      const ridge = Math.sin((x + p.heading * 6 * parallax) / 190) * lift * 0.5 +
        Math.sin((x + p.heading * 11 * parallax) / 83) * lift * 0.28;
      ctx.lineTo(x, cam.horizonY - lift * 0.55 - ridge - dawn * 4);
    }
    ctx.lineTo(width + 60, cam.horizonY + 4);
    ctx.closePath(); ctx.fill();
  }
}

function drawGround(ctx, world, cam) {
  const { width, height } = ctx.canvas;
  const p = world.plane;
  const base = ctx.createLinearGradient(0, cam.horizonY, 0, height);
  base.addColorStop(0, "#3d5a4a");
  base.addColorStop(0.35, "#2c4a3c");
  base.addColorStop(1, "#16281f");
  ctx.fillStyle = base;
  ctx.fillRect(-80, cam.horizonY, width + 160, height - cam.horizonY + 80);

  // Patchwork fields: a world grid of 220 m cells, projected. The checker
  // of greens and ploughed gold is what makes the ground read as farmland
  // streaming under the wings — and makes altitude legible.
  const cell = 220;
  const x0 = Math.floor((p.x - 1900) / cell) * cell;
  const y0 = Math.floor((p.y - 300) / cell) * cell;
  const palette = ["#33573f", "#3c6547", "#2b4c39", "#57703c", "#6b6a3d", "#2f5d4c"];
  for (let gy = y0; gy < p.y + 3000; gy += cell) {
    for (let gx = x0; gx < p.x + 1900; gx += cell) {
      const corners = [
        cam.project(gx, gy, terrainHeightFt(gx, gy)),
        cam.project(gx + cell, gy, terrainHeightFt(gx + cell, gy)),
        cam.project(gx + cell, gy + cell, terrainHeightFt(gx + cell, gy + cell)),
        cam.project(gx, gy + cell, terrainHeightFt(gx, gy + cell)),
      ];
      if (corners.some((c) => !c)) continue;
      const hash = Math.abs(Math.sin(gx * 12.9898 + gy * 78.233) * 43758.5453) % 1;
      ctx.fillStyle = palette[Math.floor(hash * palette.length)];
      ctx.globalAlpha = Math.max(0.25, 1 - corners[0].forward / 3200);
      ctx.beginPath();
      ctx.moveTo(corners[0].x, corners[0].y);
      for (let i = 1; i < 4; i++) ctx.lineTo(corners[i].x, corners[i].y);
      ctx.closePath(); ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

function drawRiver(ctx, world, cam) {
  // A filled ribbon: bank points offset either side of the centreline,
  // projected and joined, so the water is one smooth band.
  const p = world.plane;
  const left = [], right = [];
  for (let y = Math.floor(p.y / 140) * 140; y < p.y + 3200; y += 140) {
    const x = 650 * Math.sin(y / 1600);
    const a = cam.project(x - 42, y, terrainHeightFt(x - 42, y) + 2);
    const b = cam.project(x + 42, y, terrainHeightFt(x + 42, y) + 2);
    if (!a || !b) continue;
    left.push(a); right.push(b);
  }
  if (left.length < 2) return;
  const grad = ctx.createLinearGradient(0, cam.horizonY, 0, ctx.canvas.height);
  grad.addColorStop(0, "rgba(150,195,235,0.55)");
  grad.addColorStop(1, "rgba(90,140,205,0.8)");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(left[0].x, left[0].y);
  for (const pt of left) ctx.lineTo(pt.x, pt.y);
  for (let i = right.length - 1; i >= 0; i--) ctx.lineTo(right[i].x, right[i].y);
  ctx.closePath(); ctx.fill();
}

function drawRunway(ctx, world, cam) {
  const r = COURSE.runway;
  const hw = r.width / 2, hl = r.length / 2;
  const corners = [
    cam.project(r.x - hw, r.y - hl, 4), cam.project(r.x + hw, r.y - hl, 4),
    cam.project(r.x + hw, r.y + hl, 4), cam.project(r.x - hw, r.y + hl, 4),
  ];
  if (corners.some((c) => !c)) return;
  ctx.fillStyle = "#2e3138";
  ctx.beginPath();
  ctx.moveTo(corners[0].x, corners[0].y);
  for (let i = 1; i < 4; i++) ctx.lineTo(corners[i].x, corners[i].y);
  ctx.closePath(); ctx.fill();
  // Edge lights and centreline dashes, blinking their welcome.
  const blink = 0.6 + 0.4 * Math.sin(world.time * 4);
  for (let i = 0; i <= 10; i++) {
    const y = r.y - hl + (i / 10) * r.length;
    for (const side of [-hw, hw]) {
      const pt = cam.project(r.x + side, y, 6);
      if (!pt) continue;
      ctx.fillStyle = `rgba(255,220,140,${blink})`;
      ctx.beginPath(); ctx.arc(pt.x, pt.y, Math.max(1.2, 3.2 * pt.scale), 0, Math.PI * 2); ctx.fill();
    }
    if (i < 10) {
      const a = cam.project(r.x, y + 18, 5), b = cam.project(r.x, y + 52, 5);
      if (a && b) {
        ctx.strokeStyle = "rgba(245,245,240,0.85)";
        ctx.lineWidth = Math.max(1, 4 * a.scale);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
    }
  }
  // Threshold bars.
  for (let i = -2; i <= 2; i++) {
    const a = cam.project(r.x + i * 14, r.y - hl + 14, 5);
    const b = cam.project(r.x + i * 14, r.y - hl + 74, 5);
    if (a && b) {
      ctx.strokeStyle = "rgba(245,245,240,0.9)";
      ctx.lineWidth = Math.max(1, 6 * a.scale);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
  }
}

function drawVillage(ctx, world, cam, village) {
  const mission = currentMission(world);
  const isTarget = mission.type === "drop" && mission.ref === village;
  const ground = terrainHeightFt(village.x, village.y);
  // A ring of lantern light on the village green when it's your drop.
  const centre = cam.project(village.x, village.y, ground + 4);
  if (centre && isTarget) {
    const pulse = 1 + 0.08 * Math.sin(world.time * 5);
    ctx.strokeStyle = "rgba(255,205,110,0.95)";
    ctx.lineWidth = Math.max(1.5, 5 * centre.scale);
    ctx.beginPath();
    ctx.ellipse(centre.x, centre.y, 300 * centre.scale * pulse,
      95 * centre.scale * pulse, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  for (let i = 0; i < 14; i++) {
    const hx = village.x + Math.sin(i * 2.39) * (60 + (i % 5) * 55);
    const hy = village.y + Math.cos(i * 1.71) * (50 + (i % 4) * 60);
    const base = cam.project(hx, hy, terrainHeightFt(hx, hy));
    if (!base) continue;
    const w = Math.max(2, 46 * base.scale), h = Math.max(2, 34 * base.scale);
    ctx.fillStyle = i % 3 ? "#4a3a44" : "#5a4438";
    ctx.fillRect(base.x - w / 2, base.y - h, w, h);
    ctx.fillStyle = "#33262e";
    ctx.beginPath();
    ctx.moveTo(base.x - w * 0.62, base.y - h);
    ctx.lineTo(base.x, base.y - h * 1.55);
    ctx.lineTo(base.x + w * 0.62, base.y - h);
    ctx.closePath(); ctx.fill();
    // Lit windows — somebody down there is waiting for the mail.
    ctx.fillStyle = village.delivered ? "rgba(255,225,160,1)" : "rgba(255,196,110,0.9)";
    const win = Math.max(1, w * 0.16);
    ctx.fillRect(base.x - w * 0.28, base.y - h * 0.62, win, win * 1.2);
    ctx.fillRect(base.x + w * 0.14, base.y - h * 0.62, win, win * 1.2);
  }
  if (centre && centre.forward < 2400) {
    ctx.font = `600 ${Math.max(11, Math.min(20, 26 * centre.scale))}px Trebuchet MS, sans-serif`;
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(255,232,190,0.95)";
    ctx.fillText(village.delivered ? `${village.name} ✓` : village.name,
      centre.x, centre.y - Math.max(16, 120 * centre.scale));
  }
}

function drawHazards(ctx, world, cam) {
  for (const hazard of world.hazards) {
    if (hazard.kind === "spire") {
      const base = cam.project(hazard.x, hazard.y, terrainHeightFt(hazard.x, hazard.y));
      const tip = cam.project(hazard.x, hazard.y, hazard.alt + 260);
      if (!base || !tip) continue;
      const w = Math.max(3, hazard.r * base.scale);
      ctx.fillStyle = "#3d3a4a";
      ctx.beginPath();
      ctx.moveTo(base.x - w, base.y); ctx.lineTo(tip.x, tip.y); ctx.lineTo(base.x + w, base.y);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = "rgba(230,235,255,0.85)"; // snow cap
      ctx.beginPath();
      ctx.moveTo(tip.x - w * 0.22, tip.y + (base.y - tip.y) * 0.2);
      ctx.lineTo(tip.x, tip.y);
      ctx.lineTo(tip.x + w * 0.22, tip.y + (base.y - tip.y) * 0.2);
      ctx.closePath(); ctx.fill();
    } else {
      const centre = cam.project(hazard.x, hazard.y, hazard.alt);
      if (!centre) continue;
      const r = hazard.r * centre.scale;
      if (r < 3) continue;
      for (let i = 0; i < 7; i++) {
        const ox = Math.sin(i * 2.4 + hazard.x) * r * 0.55;
        const oy = Math.cos(i * 1.9 + hazard.y) * r * 0.22;
        const puff = ctx.createRadialGradient(
          centre.x + ox, centre.y + oy, 2, centre.x + ox, centre.y + oy, r * 0.62);
        puff.addColorStop(0, "rgba(46,44,72,0.92)");
        puff.addColorStop(1, "rgba(46,44,72,0)");
        ctx.fillStyle = puff;
        ctx.beginPath();
        ctx.arc(centre.x + ox, centre.y + oy, r * 0.62, 0, Math.PI * 2);
        ctx.fill();
      }
      // Lightning flicker inside the cell.
      if (Math.sin(world.time * 7 + hazard.x * 0.01) > 0.93) {
        ctx.strokeStyle = "rgba(255,244,180,0.95)";
        ctx.lineWidth = Math.max(1, r * 0.03);
        ctx.beginPath();
        ctx.moveTo(centre.x, centre.y);
        ctx.lineTo(centre.x - r * 0.12, centre.y + r * 0.4);
        ctx.lineTo(centre.x + r * 0.05, centre.y + r * 0.42);
        ctx.lineTo(centre.x - r * 0.08, centre.y + r * 0.8);
        ctx.stroke();
      }
    }
  }
}

function drawStars(ctx, world, cam) {
  for (const star of world.stars) {
    if (star.taken) continue;
    const pt = cam.project(star.x, star.y, star.alt);
    if (!pt) continue;
    const r = Math.min(30, Math.max(2, 26 * pt.scale)) *
      (1 + 0.15 * Math.sin(world.time * 6 + star.y));
    const glow = ctx.createRadialGradient(pt.x, pt.y, 1, pt.x, pt.y, r * 2.4);
    glow.addColorStop(0, "rgba(255,230,160,0.9)");
    glow.addColorStop(1, "rgba(255,200,90,0)");
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(pt.x, pt.y, r * 2.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#fff3c4";
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const angle = (i * Math.PI) / 4 + world.time * 1.5;
      const rad = i % 2 ? r * 0.42 : r;
      const px = pt.x + Math.cos(angle) * rad, py = pt.y + Math.sin(angle) * rad;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath(); ctx.fill();
  }
}

function drawRings(ctx, world, cam) {
  const mission = currentMission(world);
  for (const ring of world.rings) {
    const pt = cam.project(ring.x, ring.y, ring.alt);
    if (!pt) continue;
    const r = ring.r * pt.scale;
    if (r < 4) continue;
    const isTarget = mission.type === "ring" && mission.ref === ring;
    const colour = ring.done ? "120,255,170" : isTarget ? "255,205,110" : "150,200,255";
    const alpha = ring.done ? 0.35 + ring.flash * 0.6 : isTarget ? 0.95 : 0.55;
    ctx.strokeStyle = `rgba(${colour},${alpha})`;
    ctx.lineWidth = Math.max(2, r * 0.055);
    ctx.beginPath(); ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = `rgba(${colour},${alpha * 0.35})`;
    ctx.lineWidth = Math.max(4, r * 0.16);
    ctx.beginPath(); ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2); ctx.stroke();
    // Lanterns strung around the hoop.
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + world.time * 0.4;
      ctx.fillStyle = `rgba(255,226,160,${alpha})`;
      ctx.beginPath();
      ctx.arc(pt.x + Math.cos(a) * r, pt.y + Math.sin(a) * r,
        Math.max(1.4, r * 0.045), 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawParcel(ctx, cam, parcel) {
  const pt = cam.project(parcel.x, parcel.y, parcel.alt);
  if (!pt) return;
  const s = Math.max(2, 30 * pt.scale);
  const glow = ctx.createRadialGradient(pt.x, pt.y, 1, pt.x, pt.y, s * 2.6);
  glow.addColorStop(0, "rgba(255,214,140,0.95)");
  glow.addColorStop(1, "rgba(255,180,90,0)");
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(pt.x, pt.y, s * 2.6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#8a5a33";
  ctx.fillRect(pt.x - s * 0.5, pt.y - s * 0.35, s, s * 0.7);
  ctx.strokeStyle = "rgba(255,240,200,0.9)";
  ctx.lineWidth = Math.max(1, s * 0.08);
  ctx.beginPath();
  ctx.moveTo(pt.x - s * 0.5, pt.y - s * 0.35);
  ctx.lineTo(pt.x, pt.y - s * 1.15);
  ctx.lineTo(pt.x + s * 0.5, pt.y - s * 0.35);
  ctx.stroke();
}

// The aircraft herself: a cream-and-crimson mail plane with a lantern
// slung under the fuselage, drawn from behind-above. Wings flex with
// bank, the tail kicks with roll, the prop is a translucent disc.
function drawPlane(ctx, world) {
  const { width, height } = ctx.canvas;
  const p = world.plane;
  const cx = width / 2;
  const cy = height * 0.62 - p.pitch * height * 0.05 +
    Math.sin(world.time * 9) * (world.state === "flying" ? 1.6 : 0.6);
  const s = height / 720;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(p.roll * 0.38);
  ctx.scale(s, s);

  const wingSpan = 330, wingY = 6;
  const flex = Math.abs(p.roll) * 16;
  // Main wing (behind fuselage), crimson tips.
  for (const side of [-1, 1]) {
    const grad = ctx.createLinearGradient(0, 0, side * wingSpan / 2, 0);
    grad.addColorStop(0, "#f3e3c2");
    grad.addColorStop(0.78, "#e8cf9f");
    grad.addColorStop(0.8, "#b03a3a");
    grad.addColorStop(1, "#8e2c2c");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(side * 18, wingY - 15);
    ctx.lineTo(side * wingSpan / 2, wingY - 4 - flex);
    ctx.lineTo(side * wingSpan / 2, wingY + 13 - flex);
    ctx.lineTo(side * 18, wingY + 17);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "rgba(90,50,30,0.45)";
    ctx.lineWidth = 2; ctx.stroke();
    // Aileron hinge line.
    ctx.strokeStyle = "rgba(90,50,30,0.35)";
    ctx.beginPath();
    ctx.moveTo(side * 70, wingY + 12 - flex * 0.4);
    ctx.lineTo(side * (wingSpan / 2 - 8), wingY + 9 - flex);
    ctx.stroke();
    // Navigation light: port red, starboard green.
    ctx.fillStyle = side < 0 ? "#ff5a4e" : "#5aff8a";
    ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.arc(side * (wingSpan / 2 - 4), wingY + 4 - flex, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
  }

  // Tailplane and fin, nearer the camera (lower on screen).
  ctx.fillStyle = "#e8cf9f";
  ctx.beginPath();
  ctx.moveTo(-72, 86); ctx.lineTo(72, 86); ctx.lineTo(58, 104); ctx.lineTo(-58, 104);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = "rgba(90,50,30,0.45)"; ctx.stroke();
  ctx.fillStyle = "#b03a3a";
  ctx.beginPath();
  ctx.moveTo(-7, 96); ctx.lineTo(0, 34); ctx.lineTo(9, 96);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#ffe9bb";
  ctx.font = "bold 15px Trebuchet MS, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("✉", 1, 82);

  // Fuselage: a tapered cream body from prop hub to tail.
  const body = ctx.createLinearGradient(-30, 0, 30, 0);
  body.addColorStop(0, "#cdb287");
  body.addColorStop(0.5, "#f7ead0");
  body.addColorStop(1, "#c2a678");
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(-17, -58);
  ctx.quadraticCurveTo(-26, 10, -11, 92);
  ctx.lineTo(11, 92);
  ctx.quadraticCurveTo(26, 10, 17, -58);
  ctx.quadraticCurveTo(0, -70, -17, -58);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = "rgba(90,50,30,0.5)"; ctx.stroke();
  // Crimson cheatline.
  ctx.fillStyle = "#b03a3a";
  ctx.fillRect(-19, 26, 38, 9);
  // Cockpit canopy with a warm instrument glow inside.
  const canopy = ctx.createRadialGradient(0, -18, 3, 0, -14, 34);
  canopy.addColorStop(0, "rgba(255,214,150,0.95)");
  canopy.addColorStop(0.55, "rgba(120,90,90,0.9)");
  canopy.addColorStop(1, "rgba(46,52,84,0.95)");
  ctx.fillStyle = canopy;
  ctx.beginPath(); ctx.ellipse(0, -16, 17, 30, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "rgba(60,40,30,0.6)"; ctx.stroke();
  // Pilot's scarf streaming in the slipstream.
  ctx.strokeStyle = "#e2543e";
  ctx.lineWidth = 6; ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(4, 8);
  ctx.quadraticCurveTo(20 + Math.sin(world.time * 11) * 6, 34, 12, 62);
  ctx.stroke();

  // Propeller disc and hub, ahead of the nose.
  const propR = 74;
  ctx.fillStyle = "rgba(220,225,240,0.13)";
  ctx.beginPath(); ctx.ellipse(0, -62, propR, propR * 0.32, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "rgba(230,235,250,0.35)";
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(0, -62, propR, propR * 0.32, 0, 0, Math.PI * 2); ctx.stroke();
  const bladeA = world.time * (6 + p.throttle * 40);
  ctx.strokeStyle = "rgba(70,48,34,0.75)";
  ctx.lineWidth = 7;
  for (const off of [0, Math.PI]) {
    ctx.beginPath();
    ctx.moveTo(0, -62);
    ctx.lineTo(Math.cos(bladeA + off) * propR * 0.96,
      -62 + Math.sin(bladeA + off) * propR * 0.3);
    ctx.stroke();
  }
  ctx.fillStyle = "#8e2c2c";
  ctx.beginPath(); ctx.arc(0, -62, 9, 0, Math.PI * 2); ctx.fill();

  // The cargo lantern, slung beneath, swinging gently — the whole point
  // of the flight, glowing against the dark fields.
  const swing = Math.sin(world.time * 2.1) * 7 - p.roll * 22;
  ctx.strokeStyle = "rgba(60,40,26,0.9)";
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(0, 44); ctx.lineTo(swing, 74); ctx.stroke();
  const lanternGlow = ctx.createRadialGradient(swing, 88, 2, swing, 88, 56);
  lanternGlow.addColorStop(0, "rgba(255,224,160,0.95)");
  lanternGlow.addColorStop(1, "rgba(255,180,90,0)");
  ctx.fillStyle = lanternGlow;
  ctx.beginPath(); ctx.arc(swing, 88, 56, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#ffca7a";
  ctx.beginPath(); ctx.ellipse(swing, 88, 11, 14, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "#8a5a33"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(swing, 88, 11, 14, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(swing - 11, 88); ctx.lineTo(swing + 11, 88); ctx.stroke();

  ctx.restore();
}

function drawSpeedStreaks(ctx, world) {
  const { width, height } = ctx.canvas;
  ctx.strokeStyle = "rgba(255,255,255,0.28)";
  ctx.lineWidth = 2;
  for (let i = 0; i < 22; i++) {
    const angle = (i / 22) * Math.PI * 2 + Math.sin(i * 7.3) * 0.2;
    const speed = ((world.time * 900 + i * 173) % 420);
    const r0 = 190 + speed, r1 = r0 + 46;
    const cx = width / 2, cy = height * 0.56;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(angle) * r0, cy + Math.sin(angle) * r0 * 0.62);
    ctx.lineTo(cx + Math.cos(angle) * r1, cy + Math.sin(angle) * r1 * 0.62);
    ctx.stroke();
  }
}
