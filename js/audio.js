// Every sound is made here with the Web Audio API; there are no sample files.
// The same rig plays live and renders the WAV export.
import { STEPS, ROWS, WORLDS, cellKey } from './songs.js';

const hz = m => 440 * 2 ** ((m - 69) / 12);

export function noteFor(planet, row) {
  const s = WORLDS[planet.world].scale;
  return s[row % s.length] + 12 * Math.floor(row / s.length) + (planet.key > 6 ? planet.key - 12 : planet.key);
}

export const stepSeconds = p => 60 / p.bpm / 4;
// Swing: the first of each pair of steps gets longer, the second shorter.
export const stepLength = (p, step) => stepSeconds(p) * (1 + (step % 2 ? -1 : 1) * p.swing / 100);

export function makeRig(ctx, bpm) {
  const master = ctx.createGain(); master.gain.value = .82;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.ratio.value = 3.5; comp.attack.value = .006; comp.release.value = .16; comp.knee.value = 10;
  const soft = ctx.createWaveShaper();
  soft.curve = Float32Array.from({ length: 2049 }, (_, i) => { const x = i / 1024 - 1; return Math.tanh(x * 1.25) / Math.tanh(1.25) * .96; });
  master.connect(comp); comp.connect(soft); soft.connect(ctx.destination);

  const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const nd = noise.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

  // room: decaying noise that gets darker as it fades
  const len = ctx.sampleRate * 2.4 | 0, ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch); let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / len, a = .75 * (1 - t) ** 2 + .03;
      lp += a * ((Math.random() * 2 - 1) - lp);
      d[i] = lp * (1 - t) ** 3.2 * Math.min(1, i / 300);
    }
  }
  const verb = ctx.createConvolver(); verb.buffer = ir;
  const verbOut = ctx.createGain(); verbOut.gain.value = .9;
  const verbIn = ctx.createBiquadFilter(); verbIn.type = 'highpass'; verbIn.frequency.value = 220;
  verbIn.connect(verb); verb.connect(verbOut); verbOut.connect(master);

  // echo: bounces left and right, three steps apart
  const echo = ctx.createGain(), dl = ctx.createDelay(2), dr = ctx.createDelay(2), fb = ctx.createGain(), dark = ctx.createBiquadFilter();
  fb.gain.value = .36; dark.type = 'lowpass'; dark.frequency.value = 2600;
  const pl = ctx.createStereoPanner(), pr = ctx.createStereoPanner(); pl.pan.value = -.6; pr.pan.value = .6;
  echo.connect(dark); dark.connect(dl); dl.connect(pl); dl.connect(dr); dr.connect(pr); dr.connect(fb); fb.connect(dark);
  pl.connect(master); pr.connect(master);

  const rig = { ctx, master, noise, verbIn, echo, setBpm(b) { dl.delayTime.value = dr.delayTime.value = 60 / b / 4 * 3; } };
  rig.setBpm(bpm);
  return rig;
}

function out(rig, { gain = 1, pan = 0, verb = 0, echo = 0 }) {
  const { ctx } = rig, g = ctx.createGain(), p = ctx.createStereoPanner();
  g.gain.value = gain; p.pan.value = pan; g.connect(p); p.connect(rig.master);
  if (verb) { const s = ctx.createGain(); s.gain.value = verb; p.connect(s); s.connect(rig.verbIn); }
  if (echo) { const s = ctx.createGain(); s.gain.value = echo; p.connect(s); s.connect(rig.echo); }
  return g;
}
function env(ctx, dest, t, peak, attack, decay) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(.0001, t + attack + decay);
  g.connect(dest);
  return g;
}
function osc(ctx, dest, type, f, t, dur, detune = 0) {
  const o = ctx.createOscillator();
  o.type = type; o.frequency.setValueAtTime(f, t); o.detune.value = detune;
  o.connect(dest); o.start(t); o.stop(t + dur);
  return o;
}
function hiss(rig, dest, t, dur) {
  const s = rig.ctx.createBufferSource(); s.buffer = rig.noise; s.loop = true;
  s.connect(dest); s.start(t, Math.random()); s.stop(t + dur);
}
function filt(ctx, dest, type, f, q = .7) {
  const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(dest);
  return b;
}
// one sine bending another: bells and electric pianos
function fm(ctx, dest, f, t, dur, ratio, depth, fade) {
  const car = osc(ctx, dest, 'sine', f, t, dur), g = ctx.createGain();
  g.gain.setValueAtTime(f * depth, t); g.gain.exponentialRampToValueAtTime(.01, t + fade);
  osc(ctx, g, 'sine', f * ratio, t, dur); g.connect(car.frequency);
}

const VOICES = [
  function volcano(rig, n, row, t) {
    const { ctx } = rig, o = out(rig, { gain: 1.05, verb: .03 }), f = 44 * 2 ** (row / 24);
    const s = osc(ctx, env(ctx, o, t, 1, .002, .36), 'sine', f * 4.2, t, .45);
    s.frequency.exponentialRampToValueAtTime(f * 1.35, t + .045);
    s.frequency.exponentialRampToValueAtTime(f, t + .22);
    hiss(rig, filt(ctx, env(ctx, o, t, .22, .001, .018), 'lowpass', 3200), t, .04);
  },
  function geyser(rig, n, row, t) {
    const { ctx } = rig, o = out(rig, { gain: .62, verb: .2 }), up = 2 ** (row / 18);
    hiss(rig, filt(ctx, env(ctx, o, t, .85, .001, .17), 'bandpass', 2300 * up, .6), t, .25);
    hiss(rig, filt(ctx, env(ctx, o, t, .35, .001, .07), 'highpass', 5200), t, .12);
    const s = osc(ctx, env(ctx, o, t, .6, .001, .1), 'triangle', 235 * up, t, .16);
    s.frequency.exponentialRampToValueAtTime(165 * up, t + .07);
  },
  function cloud(rig, n, row, t, step) {
    const { ctx } = rig, beat = step % 4 === 0 ? .8 : 1;
    const o = out(rig, { gain: .3 * beat, pan: .22, verb: .05 }), dur = .035 + (ROWS - 1 - row) * .03;
    hiss(rig, filt(ctx, filt(ctx, env(ctx, o, t, 1, .001, dur), 'highpass', 7600), 'peaking', 9800, 1), t, dur + .05);
  },
  function frog(rig, n, row, t) {
    const { ctx } = rig, o = out(rig, { gain: .42, pan: -.3, verb: .16, echo: .12 }), f = hz(72 + n);
    const s = osc(ctx, env(ctx, o, t, 1, .001, .07), 'sine', f * 1.3, t, .12);
    s.frequency.exponentialRampToValueAtTime(f, t + .02);
    osc(ctx, env(ctx, o, t, .35, .001, .035), 'triangle', f * 2.42, t, .06);
  },
  function whale(rig, n, row, t) {
    const { ctx } = rig, o = out(rig, { gain: .6 }), f = hz(36 + n), e = env(ctx, o, t, 1, .008, .62);
    const lp = filt(ctx, e, 'lowpass', 900, 1.2);
    lp.frequency.setValueAtTime(900, t); lp.frequency.exponentialRampToValueAtTime(160, t + .4);
    const s = osc(ctx, e, 'sine', f * .94, t, .75); s.frequency.exponentialRampToValueAtTime(f, t + .05);
    const g = ctx.createGain(); g.gain.value = .42; g.connect(lp);
    osc(ctx, g, 'sawtooth', f, t, .75); osc(ctx, g, 'square', f, t, .75, 6);
  },
  function mushroom(rig, n, row, t) {
    const { ctx } = rig, o = out(rig, { gain: .4, pan: -.18, verb: .22, echo: .2 }), f = hz(60 + n);
    osc(ctx, env(ctx, o, t, 1, .002, .42), 'sine', f, t, .5);
    osc(ctx, env(ctx, o, t, .32, .001, .09), 'sine', f * 3.93, t, .14);
    osc(ctx, env(ctx, o, t, .1, .001, .035), 'sine', f * 9.2, t, .06);
  },
  function pine(rig, n, row, t) {
    const { ctx } = rig, o = out(rig, { gain: .36, pan: .2, verb: .26, echo: .28 }), f = hz(60 + n);
    osc(ctx, filt(ctx, env(ctx, o, t, 1, .002, .7), 'lowpass', f * 4), 'triangle', f, t, .8);
    osc(ctx, env(ctx, o, t, .26, .001, .16), 'sine', f * 5.42, t, .22);
    osc(ctx, env(ctx, o, t, .3, .002, .5), 'sine', f * 2.003, t, .6);
  },
  function crystal(rig, n, row, t) {
    const { ctx } = rig, o = out(rig, { gain: .2, pan: .34, verb: .5, echo: .3 }), f = hz(72 + n);
    fm(ctx, env(ctx, o, t, 1, .002, 1.5), f, t, 1.6, 3.5, 1.5, .6);
    osc(ctx, env(ctx, o, t, .4, .002, 1), 'sine', f * 2.01, t, 1.1);
  },
  function house(rig, n, row, t, step, planet) {
    const { ctx } = rig, o = out(rig, { gain: .23, pan: -.08, verb: .24, echo: .06 });
    const lp = filt(ctx, o, 'lowpass', 2600);
    [0, 2, 4].forEach((d, i) => {
      const f = hz(48 + noteFor(planet, row + d)), e = env(ctx, lp, t + i * .012, 1 - i * .12, .005, 1.35);
      fm(ctx, e, f, t + i * .012, 1.5, 1, 1.1, .7);
      osc(ctx, env(ctx, lp, t + i * .012, .1, .001, .16), 'sine', f * 7, t + i * .012, .2);
    });
  },
  function lighthouse(rig, n, row, t, step, planet) {
    const { ctx } = rig, o = out(rig, { gain: .15, verb: .45, echo: .12 }), hold = stepSeconds(planet) * 9;
    const g = ctx.createGain();
    g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(1, t + .14);
    g.gain.setValueAtTime(1, t + hold * .6); g.gain.linearRampToValueAtTime(.0001, t + hold + .4); g.connect(o);
    const lp = filt(ctx, g, 'lowpass', 500, 1.6);
    lp.frequency.setValueAtTime(450, t); lp.frequency.linearRampToValueAtTime(1900, t + hold * .45); lp.frequency.linearRampToValueAtTime(500, t + hold + .4);
    for (const [d, m] of [[0, 1], [4, .55]]) {
      const v = ctx.createGain(); v.gain.value = m; v.connect(lp);
      const f = hz(48 + noteFor(planet, row + d));
      osc(ctx, v, 'sawtooth', f, t, hold + .5, -9); osc(ctx, v, 'sawtooth', f, t, hold + .5, 9);
    }
  },
];

export function playThing(rig, planet, kind, row, t, step = 1) {
  VOICES[kind](rig, noteFor(planet, row), row, Math.max(t, rig.ctx.currentTime), step, planet);
}
export function playStep(rig, planet, step, t) {
  for (let r = 0; r < ROWS; r++) {
    const k = planet.cells.get(cellKey(step, r));
    if (k !== undefined) playThing(rig, planet, k, r, t, step);
  }
}

// Renders the loop twice and keeps the second pass, so echoes from the end
// carry over the start and the file repeats without a gap.
export async function renderWav(planet) {
  const rate = 44100;
  let loop = 0;
  for (let s = 0; s < STEPS; s++) loop += stepLength(planet, s);
  const frames = Math.round(loop * rate);
  const ctx = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(2, frames * 2, rate);
  const rig = makeRig(ctx, planet.bpm);
  let t = 0;
  for (let i = 0; i < STEPS * 2; i++) { playStep(rig, planet, i % STEPS, t); t += stepLength(planet, i % STEPS); }
  const buf = await ctx.startRendering();
  const L = buf.getChannelData(0), R = buf.getChannelData(1);
  const v = new DataView(new ArrayBuffer(44 + frames * 4));
  const str = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF'); v.setUint32(4, 36 + frames * 4, true); str(8, 'WAVEfmt '); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, 2, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 4, true);
  v.setUint16(32, 4, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, frames * 4, true);
  const s16 = x => Math.max(-1, Math.min(1, x)) * 32767;
  for (let i = 0, o = 44; i < frames; i++, o += 4) { v.setInt16(o, s16(L[frames + i]), true); v.setInt16(o + 2, s16(R[frames + i]), true); }
  return new Blob([v.buffer], { type: 'audio/wav' });
}
