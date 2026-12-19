// Instruments and screens for Starlight Courier.
//
// A proper little panel, because the judge (and the pilot) should be able
// to read the flight at a glance: heading ribbon across the top, airspeed
// tape on the left, altitude tape on the right, an artificial horizon and
// throttle/fuel/hull gauges along the bottom, the current mission, and a
// target arrow with range. Title / pause / win / lose screens live here
// too, drawn over the same dawn sky.

import { COURSE, bearingTo, currentMission, terrainHeightFt } from "./world.js";

const INK = "#ffe9c4";
const PANEL = "rgba(10,16,36,0.62)";
const LINE = "rgba(255,214,150,0.55)";

export function drawHud(ctx, world) {
  const { width, height } = ctx.canvas;
  const p = world.plane;
  if (world.state === "title") return drawTitle(ctx, world);
  drawHeadingRibbon(ctx, world);
  drawTape(ctx, 26, height * 0.3, height * 0.42, p.speedKt, 10, "KT",
    (v) => v % 20 === 0, COURSE.stallKt);
  drawTape(ctx, width - 96, height * 0.3, height * 0.42, p.alt, 100, "FT",
    (v) => v % 500 === 0, null);
  drawHorizonBall(ctx, width / 2, height - 74, 46, world);
  drawGauges(ctx, world);
  drawMission(ctx, world);
  drawWarnings(ctx, world);
  if (world.bannerT > 0) drawBanner(ctx, world);
  if (world.state === "paused") drawPaused(ctx, world);
  if (world.state === "won") drawEnd(ctx, world, true);
  if (world.state === "lost") drawEnd(ctx, world, false);
}

function panel(ctx, x, y, w, h, r = 10) {
  ctx.fillStyle = PANEL;
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill(); ctx.stroke();
}

function text(ctx, str, x, y, size, colour = INK, align = "center", weight = 600) {
  ctx.font = `${weight} ${size}px Trebuchet MS, Segoe UI, sans-serif`;
  ctx.textAlign = align;
  ctx.fillStyle = colour;
  ctx.fillText(str, x, y);
}

function drawHeadingRibbon(ctx, world) {
  const { width } = ctx.canvas;
  const p = world.plane;
  const w = Math.min(560, width * 0.52), x = width / 2 - w / 2, y = 16;
  panel(ctx, x, y, w, 44);
  const pxPerDeg = w / 120;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 3, y + 3, w - 6, 38, 8); ctx.clip();
  for (let d = -70; d <= 70; d += 5) {
    const heading = ((Math.round(p.heading / 5) * 5 + d) % 360 + 360) % 360;
    const offsetDeg = ((heading - p.heading + 540) % 360) - 180;
    const tx = width / 2 + offsetDeg * pxPerDeg;
    const major = heading % 30 === 0;
    ctx.strokeStyle = "rgba(255,233,196,0.8)";
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(tx, y + (major ? 22 : 30));
    ctx.lineTo(tx, y + 40);
    ctx.stroke();
    if (major) {
      const label = { 0: "N", 90: "E", 180: "S", 270: "W" }[heading] ??
        String(heading / 10).padStart(2, "0");
      text(ctx, label, tx, y + 19, 15, label.length === 1 ? "#ffd98a" : INK);
    }
  }
  // Target bug on the ribbon: steer until it sits under the caret.
  const mission = currentMission(world);
  const target = missionTarget(world);
  if (target) {
    const rel = ((bearingTo(world, target.x, target.y) - p.heading + 540) % 360) - 180;
    if (Math.abs(rel) < 58) {
      const tx = width / 2 + rel * pxPerDeg;
      ctx.fillStyle = "#ffd166";
      ctx.beginPath();
      ctx.moveTo(tx, y + 40); ctx.lineTo(tx - 7, y + 52); ctx.lineTo(tx + 7, y + 52);
      ctx.closePath(); ctx.fill();
    }
  }
  ctx.restore();
  ctx.fillStyle = "#ffd166";
  ctx.beginPath();
  ctx.moveTo(width / 2, y + 46); ctx.lineTo(width / 2 - 8, y + 34); ctx.lineTo(width / 2 + 8, y + 34);
  ctx.closePath(); ctx.fill();
  text(ctx, `${String(Math.round(p.heading) % 360).padStart(3, "0")}°`,
    width / 2, y + 66, 16, "#ffd98a");
}

export function missionTarget(world) {
  const mission = currentMission(world);
  if (!mission) return null;
  return { x: mission.ref.x, y: mission.ref.y };
}

function drawTape(ctx, x, y, h, value, step, unit, labelled, redBelow) {
  const w = 70;
  panel(ctx, x, y, w, h);
  const pxPerUnit = h / (step * 9);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 3, y + 3, w - 6, h - 6, 8); ctx.clip();
  if (redBelow !== null) {
    const redY = y + h / 2 + (value - redBelow) * pxPerUnit;
    ctx.fillStyle = "rgba(226,84,62,0.4)";
    ctx.fillRect(x, redY, w, y + h - redY);
  }
  const first = Math.floor((value - step * 5) / step) * step;
  for (let v = first; v < value + step * 5.5; v += step) {
    if (v < 0) continue;
    const ty = y + h / 2 + (value - v) * pxPerUnit;
    const major = labelled(v);
    ctx.strokeStyle = "rgba(255,233,196,0.85)";
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(x + w - (major ? 20 : 12), ty);
    ctx.lineTo(x + w - 4, ty);
    ctx.stroke();
    if (major) text(ctx, String(v), x + w - 26, ty + 5, 14, INK, "right");
  }
  ctx.restore();
  // Current-value window.
  ctx.fillStyle = "#101c3e";
  ctx.strokeStyle = "#ffd166";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(x + 4, y + h / 2 - 17, w - 8, 34, 7);
  ctx.fill(); ctx.stroke();
  text(ctx, String(Math.round(value)), x + w / 2, y + h / 2 + 7, 21, "#ffd98a");
  text(ctx, unit, x + w / 2, y - 8, 13, "rgba(255,233,196,0.85)");
}

function drawHorizonBall(ctx, cx, cy, r, world) {
  const p = world.plane;
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-p.roll * 0.85);
  const pitchPx = p.pitch * r * 0.9;
  ctx.fillStyle = "#4a6fa5";
  ctx.fillRect(-r * 1.6, -r * 1.6 + pitchPx, r * 3.2, r * 1.6);
  ctx.fillStyle = "#6b5136";
  ctx.fillRect(-r * 1.6, pitchPx, r * 3.2, r * 1.6);
  ctx.strokeStyle = "#ffe9c4";
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-r * 1.6, pitchPx); ctx.lineTo(r * 1.6, pitchPx); ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  // Fixed aircraft symbol.
  ctx.strokeStyle = "#ffd166";
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.72, cy); ctx.lineTo(cx - r * 0.24, cy); ctx.lineTo(cx - r * 0.24, cy + 7);
  ctx.moveTo(cx + r * 0.72, cy); ctx.lineTo(cx + r * 0.24, cy); ctx.lineTo(cx + r * 0.24, cy + 7);
  ctx.stroke();
  ctx.fillStyle = "#ffd166";
  ctx.beginPath(); ctx.arc(cx, cy, 3.4, 0, Math.PI * 2); ctx.fill();
  text(ctx, "ATTITUDE", cx, cy + r + 17, 11, "rgba(255,233,196,0.8)");
}

function drawGauges(ctx, world) {
  const { width, height } = ctx.canvas;
  const p = world.plane;
  const x = 26, y = height - 118, w = 216;
  panel(ctx, x, y, w, 92);
  gauge(ctx, x + 14, y + 16, w - 28, "THROTTLE", p.throttle, "#ffd166");
  gauge(ctx, x + 14, y + 46, w - 28, "FUEL", p.fuel,
    p.fuel < 0.22 ? "#e2543e" : "#7ee2a0");
  text(ctx, "HULL", x + 14, y + 86, 12, INK, "left");
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = i < p.hull ? "#ff8a7a" : "rgba(255,255,255,0.18)";
    ctx.font = "17px Trebuchet MS, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("♥", x + 58 + i * 24, y + 87);
  }
  text(ctx, `PARCELS ${"●".repeat(p.parcels)}${"○".repeat(3 - p.parcels)}`,
    x + w - 14, y + 86, 12, INK, "right");

  // Score block, bottom right, with vertical speed.
  const sx = width - 242;
  panel(ctx, sx, y, 216, 92);
  text(ctx, "SCORE", sx + 14, y + 24, 12, "rgba(255,233,196,0.8)", "left");
  text(ctx, String(world.score), sx + 202, y + 30, 26, "#ffd98a", "right");
  text(ctx, world.combo > 1 ? `COMBO ×${world.combo}` : "COMBO —",
    sx + 14, y + 56, 14, world.combo > 1 ? "#ffd166" : "rgba(255,233,196,0.6)", "left");
  const vs = Math.round(p.vspeedFpm / 10) * 10;
  text(ctx, `V/S ${vs > 0 ? "+" : ""}${vs} fpm`, sx + 202, y + 56, 14, INK, "right");
  const agl = Math.max(0, Math.round(p.alt - terrainHeightFt(p.x, p.y)));
  text(ctx, `AGL ${agl} ft`, sx + 14, y + 82, 14, agl < 180 ? "#ff9a8a" : INK, "left");
  text(ctx, `${Math.floor(world.time / 60)}:${String(Math.floor(world.time % 60)).padStart(2, "0")}`,
    sx + 202, y + 82, 14, INK, "right");
}

function gauge(ctx, x, y, w, label, frac, colour) {
  text(ctx, label, x, y + 4, 11, "rgba(255,233,196,0.85)", "left");
  const bx = x + 74, bw = w - 74;
  ctx.fillStyle = "rgba(255,255,255,0.14)";
  ctx.beginPath(); ctx.roundRect(bx, y - 6, bw, 11, 5); ctx.fill();
  ctx.fillStyle = colour;
  if (frac > 0.01) {
    ctx.beginPath(); ctx.roundRect(bx, y - 6, bw * Math.min(1, frac), 11, 5); ctx.fill();
  }
}

function drawMission(ctx, world) {
  const { width } = ctx.canvas;
  const mission = currentMission(world);
  const target = missionTarget(world);
  const p = world.plane;
  const dist = target ? Math.hypot(target.x - p.x, target.y - p.y) : 0;
  const label = `✉ ${Math.min(world.missionIndex + 1, world.missions.length)}/${world.missions.length}  ${mission.label}`;
  ctx.font = "600 19px Trebuchet MS, Segoe UI, sans-serif";
  const w = Math.min(width - 40, ctx.measureText(label).width + 190);
  panel(ctx, width / 2 - w / 2, 88, w, 40);
  text(ctx, label, width / 2 - 52, 114, 19, INK);
  // Range + relative bearing arrow.
  const rel = target
    ? ((bearingTo(world, target.x, target.y) - p.heading + 540) % 360) - 180 : 0;
  ctx.save();
  ctx.translate(width / 2 + w / 2 - 118, 108);
  ctx.rotate((rel * Math.PI) / 180);
  ctx.fillStyle = "#ffd166";
  ctx.beginPath();
  ctx.moveTo(0, -11); ctx.lineTo(7, 8); ctx.lineTo(0, 3); ctx.lineTo(-7, 8);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  text(ctx, dist >= 1000 ? `${(dist / 1000).toFixed(1)} km` : `${Math.round(dist)} m`,
    width / 2 + w / 2 - 52, 114, 17, "#ffd98a");
}

function drawWarnings(ctx, world) {
  const { width, height } = ctx.canvas;
  const p = world.plane;
  const warnings = [];
  if (p.speedKt < COURSE.stallKt + 4 && world.state === "flying") warnings.push("STALL");
  if (p.alt - terrainHeightFt(p.x, p.y) < 170 && currentMission(world).type !== "land")
    warnings.push("TERRAIN");
  if (p.fuel < 0.18) warnings.push("LOW FUEL");
  if (!warnings.length) return;
  const blink = Math.sin(world.time * 9) > -0.2;
  if (!blink) return;
  text(ctx, warnings.join("   ·   "), width / 2, height * 0.3, 26, "#ff7a66",
    "center", 800);
}

function drawBanner(ctx, world) {
  const { width, height } = ctx.canvas;
  const alpha = Math.min(1, world.bannerT);
  ctx.globalAlpha = alpha;
  ctx.font = "700 30px Trebuchet MS, Segoe UI, sans-serif";
  const w = ctx.measureText(world.banner).width + 56;
  panel(ctx, width / 2 - w / 2, height * 0.68, w, 52, 14);
  text(ctx, world.banner, width / 2, height * 0.68 + 36, 30, "#ffd98a");
  ctx.globalAlpha = 1;
}

function drawTitle(ctx, world) {
  const { width, height } = ctx.canvas;
  ctx.fillStyle = "rgba(6,10,28,0.34)";
  ctx.fillRect(0, 0, width, height);
  text(ctx, "STARLIGHT COURIER", width / 2, height * 0.2, 72, "#ffe9c4", "center", 800);
  text(ctx, "the dawn mail flight", width / 2, height * 0.2 + 44, 26, "#ffd166");
  const lines = [
    "Thread the lantern rings · drop parcels over the villages ·",
    "dodge the storm cells · land her gently at the Dawn Gate.",
    "",
    "↑ ↓ climb / dive      ← → or A D bank & turn      mouse steers too",
    "W / S throttle      SPACE drop parcel      P pause      M mute",
    "",
    "Watch the tapes: below 44 kt she stalls, and the fuel is finite.",
  ];
  lines.forEach((line, i) =>
    text(ctx, line, width / 2, height * 0.36 + i * 30, 20, "rgba(255,240,214,0.95)"));
  const pulse = 0.72 + 0.28 * Math.sin(world.time * 3.4);
  ctx.globalAlpha = pulse;
  text(ctx, "PRESS ENTER OR CLICK TO FLY", width / 2, height * 0.86, 28, "#ffd166",
    "center", 800);
  ctx.globalAlpha = 1;
}

function drawPaused(ctx, world) {
  const { width, height } = ctx.canvas;
  ctx.fillStyle = "rgba(6,10,28,0.5)";
  ctx.fillRect(0, 0, width, height);
  text(ctx, "PAUSED", width / 2, height * 0.44, 54, "#ffe9c4", "center", 800);
  text(ctx, "P or ESC to resume · the mail can wait a moment",
    width / 2, height * 0.44 + 44, 20, INK);
}

function drawEnd(ctx, world, won) {
  const { width, height } = ctx.canvas;
  ctx.fillStyle = won ? "rgba(20,26,10,0.42)" : "rgba(28,8,10,0.5)";
  ctx.fillRect(0, 0, width, height);
  text(ctx, won ? "✉  MAIL DELIVERED  ✉" : "DOWN BEFORE DAWN",
    width / 2, height * 0.3, 56, won ? "#ffe9a8" : "#ffb0a0", "center", 800);
  text(ctx, won
    ? "Wheels down at the Dawn Gate as the sun came up. Every village lit."
    : world.loseReason, width / 2, height * 0.3 + 46, 21, INK);
  const rows = [
    ["Score", String(world.score)],
    ["Missions flown", `${Math.min(world.missionIndex, world.missions.length)} / ${world.missions.length}`],
    ["Best combo", `×${world.bestCombo}`],
    ["Time aloft", `${Math.floor(world.time / 60)}:${String(Math.floor(world.time % 60)).padStart(2, "0")}`],
    ["Fuel remaining", `${Math.round(world.plane.fuel * 100)}%`],
  ];
  rows.forEach(([label, value], i) => {
    const y = height * 0.46 + i * 36;
    text(ctx, label, width / 2 - 24, y, 20, "rgba(255,240,214,0.85)", "right");
    text(ctx, value, width / 2 + 24, y, 20, "#ffd98a", "left");
  });
  const pulse = 0.72 + 0.28 * Math.sin(world.time * 3.4);
  ctx.globalAlpha = pulse;
  text(ctx, "PRESS ENTER TO FLY AGAIN", width / 2, height * 0.86, 26, "#ffd166",
    "center", 800);
  ctx.globalAlpha = 1;
}
