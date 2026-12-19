// Tiny WebAudio sound kit: a puttering prop engine whose pitch follows the
// throttle, wind that rises with airspeed, and soft chimes for the mail.
// Everything is synthesised — the game ships no audio files.

export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let windGain = null;
  let muted = false;

  function ensure() {
    if (ctx) { if (ctx.state === "suspended") ctx.resume(); return true; }
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();

    engineOsc = ctx.createOscillator();
    engineOsc.type = "sawtooth";
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = "lowpass";
    engineFilter.frequency.value = 420;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(engineFilter).connect(engineGain).connect(ctx.destination);
    engineOsc.start();

    const noise = ctx.createBufferSource();
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    noise.buffer = buffer;
    noise.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = "bandpass";
    windFilter.frequency.value = 900;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    noise.connect(windFilter).connect(windGain).connect(ctx.destination);
    noise.start();
    return true;
  }

  function tone(freq, seconds, type = "sine", volume = 0.16, slideTo = null) {
    if (!ctx || muted) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const now = ctx.currentTime;
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + seconds);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + seconds);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + seconds + 0.02);
  }

  return {
    unlock() { ensure(); },
    toggleMute() { muted = !muted; return muted; },
    get muted() { return muted; },
    // Called every frame while flying.
    engine(throttle, speedKt, flying) {
      if (!ctx) return;
      const now = ctx.currentTime;
      const putter = 46 + throttle * 58;
      engineOsc.frequency.setTargetAtTime(putter, now, 0.08);
      engineGain.gain.setTargetAtTime(muted || !flying ? 0 : 0.028 + throttle * 0.05, now, 0.12);
      windGain.gain.setTargetAtTime(
        muted || !flying ? 0 : Math.min(0.09, Math.max(0, (speedKt - 55) / 900)), now, 0.2);
    },
    event(name) {
      if (!ensure() || muted) return;
      if (name === "ring") { tone(880, 0.35); tone(1318, 0.5, "sine", 0.12); }
      else if (name === "delivered") { tone(659, 0.3); tone(988, 0.55, "sine", 0.13); }
      else if (name === "drop") tone(520, 0.45, "sine", 0.08, 190);
      else if (name === "star") tone(1568, 0.3, "triangle", 0.12);
      else if (name === "miss") tone(220, 0.4, "triangle", 0.1, 150);
      else if (name === "hit") { tone(90, 0.5, "square", 0.14, 45); tone(1400, 0.18, "square", 0.05); }
      else if (name === "won") [523, 659, 784, 1046].forEach((f, i) =>
        setTimeout(() => tone(f, 0.6, "triangle", 0.14), i * 140));
      else if (name === "lost") tone(330, 1.1, "triangle", 0.14, 82);
    },
  };
}
