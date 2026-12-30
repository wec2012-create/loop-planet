import { STEPS, ROWS, KINDS, WORLDS, NOTE_NAMES, STARTERS, cellKey, emptyPlanet, encode, decode, surprise, randomName, randomSeed } from './songs.js';
import { makeRig, playThing, playStep, stepLength, renderWav } from './audio.js';
import { Scene, stepLon, rowLat, wrap, KMIN, ROW_GAP } from './scene.js';
import { hexRgb } from './things.js';

const $ = id => document.getElementById(id);
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const body = document.body, view = $('view');
const secs = () => performance.now() / 1000;

/* ---------- saved planets ---------- */
const STORE = 'loopPlanet.v1';
let shelf = { list: [], now: null };
try {
  const s = JSON.parse(localStorage.getItem(STORE));
  if (s && Array.isArray(s.list)) shelf = { list: s.list.filter(x => x && typeof x.id === 'string' && decode(String(x.code))), now: s.now };
} catch { /* private mode or damaged data: start fresh */ }
const store = () => { try { localStorage.setItem(STORE, JSON.stringify(shelf)); } catch { /* storage full or blocked */ } };

let planet, id = null, chosen = 5;
let visiting = false;
{
  const linked = location.hash.length > 8 && decode(location.hash.slice(1));
  const last = shelf.now && decode(String(shelf.now.code));
  if (linked) { planet = linked; visiting = true; history.replaceState(null, '', location.pathname + location.search); }
  else if (last) { planet = last; id = shelf.list.some(x => x.id === shelf.now.id) ? shelf.now.id : null; }
  else planet = STARTERS[0].make();
}
// A planet joins "Your planets" the first time it is changed.
function save(edited) {
  const code = encode(planet);
  if (edited && !id) { id = Date.now().toString(36) + (Math.random() * 1296 | 0).toString(36); shelf.list.unshift({ id, code }); shelf.list.length = Math.min(shelf.list.length, 60); }
  const e = shelf.list.find(x => x.id === id); if (e) e.code = code;
  shelf.now = { id, code }; store();
}

/* ---------- undo ---------- */
let past = [], future = [];
const snap = () => ({ code: encode(planet), id });
function mark() { past.push(snap()); if (past.length > 120) past.shift(); future = []; }
function step(from, to) {
  const s = from.pop(); if (!s) return;
  to.push(snap()); planet = decode(s.code); id = shelf.list.some(x => x.id === s.id) ? s.id : null;
  save(false); refresh();
}
function edit(fn) { mark(); fn(); save(true); refresh(); }
function open(p, pid = null) { mark(); planet = p; id = pid; save(false); refresh(true); }

/* ---------- scene ---------- */
let scene;
try { scene = new Scene(view); } catch (err) {
  console.error(err);
  const p = document.createElement('p'); p.className = 'fail';
  p.textContent = 'This browser can’t draw the planet (it needs WebGL 2). Try an up-to-date Safari, Chrome, Edge or Firefox.';
  $('hello').remove(); body.append(p); throw err;
}

/* ---------- time: the same clock drives sound and sunrise ---------- */
let ctx = null, rig = null;
const T = { on: true, audio: false, queue: [], step: 0, next: 0, cur: null };
const clock = () => T.audio ? ctx.currentTime : secs();
const heard = () => T.audio ? ctx.currentTime - Math.min(.4, ctx.outputLatency || ctx.baseLatency || 0) : secs();
function pump() {
  if (!T.on || (T.audio && ctx.state !== 'running')) return;
  const now = clock(), ahead = document.hidden ? 1.7 : .13;
  if (T.next < now - .08) T.next = now + .06;
  while (T.next < now + ahead) {
    const dur = stepLength(planet, T.step);
    if (T.audio) playStep(rig, planet, T.step, T.next);
    T.queue.push({ step: T.step, time: T.next, dur });
    T.next += dur; T.step = (T.step + 1) % STEPS;
  }
}
setInterval(pump, 30);
document.addEventListener('visibilitychange', pump);

async function wakeAudio() {
  if (!ctx) {
    // lets sound through on iPhones even when the ring switch is on silent
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* not supported */ }
    ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
    rig = makeRig(ctx, planet.bpm);
  }
  if (ctx.state !== 'running') await ctx.resume();
}
const volume = (v, t = .03) => { const g = rig.master.gain; g.cancelScheduledValues(ctx.currentTime); g.setTargetAtTime(v, ctx.currentTime, t); };
async function play(fromTop) {
  try { await wakeAudio(); } catch { return toast('Your browser blocked the sound. Tap play again.'); }
  volume(.82, .005); T.queue = []; T.audio = true; T.on = true;
  if (fromTop) { T.step = 0; T.cur = null; } else if (T.cur) T.step = T.cur.step;
  T.next = ctx.currentTime + .08; pump(); showPlay();
}
function pause() { T.on = false; T.queue = []; if (rig) volume(0, .05); showPlay(); }
function showPlay() {
  $('play').setAttribute('aria-label', T.on ? 'Pause' : 'Play');
  $('play').querySelector('use').setAttribute('href', T.on ? '#i-pause' : '#i-play');
}
function preview(kind, row, stepNo = 1) {
  if (body.classList.contains('intro')) return;
  wakeAudio().then(() => { if (!T.on) volume(.82, .002); playThing(rig, planet, kind, row, ctx.currentTime + .005, stepNo); }).catch(() => {});
}

/* ---------- view state ---------- */
const V = { center: -.6, lat: .16, zoom: 1, vx: 0, vy: 0, flat: 0, flatTo: 0, follow: !calm.matches, blend: 1, ins: null };
let hover = null, keyCell = null, grab = null;

function setFollow(on) { if (V.follow === on) return; V.follow = on; V.blend = 0; V.vx = V.vy = 0; $('follow').setAttribute('aria-pressed', on); }
function setFlat(on) {
  V.flatTo = on ? 1 : 0; V.zoom = 1; if (calm.matches) V.flat = V.flatTo;
  $('flat').setAttribute('aria-pressed', on); $('flat').querySelector('span').textContent = on ? 'Globe' : 'Map';
  $('flat').querySelector('use').setAttribute('href', on ? '#i-globe' : '#i-map');
}
function insets() {
  const W = innerWidth, H = innerHeight, i = { top: 0, right: 0, bottom: 0, left: 0 };
  const wide = matchMedia('(min-width:900px),(orientation:landscape) and (max-height:520px)').matches;
  if (body.classList.contains('intro')) {
    if (wide) i.left = $('hello').offsetWidth * .92;
    else { i.top = $('pitch').getBoundingClientRect().bottom; i.bottom = H - document.querySelector('.go').getBoundingClientRect().top; }
    return i;
  }
  i.top = $('top').offsetHeight; i.bottom = H - $('dock').offsetTop + (H < 520 ? 4 : 30);
  if (body.classList.contains('panel')) {
    if (wide) i.right = $('panel').offsetWidth + 8; else i.bottom = Math.max(i.bottom, $('panel').offsetHeight);
  }
  return i;
}

/* ---------- frame ---------- */
let lastT = secs(), slow = 0, frames = 0, quality = 1;
function frame() {
  requestAnimationFrame(frame);
  const now = secs(), raw = now - lastT, dt = Math.min(.05, raw); lastT = now;
  // drop the resolution a little on devices that can't keep up
  if (raw < .2) { slow += raw; if (++frames === 50) { if (slow / 50 > .0235 && quality > .55) quality *= .85; slow = frames = 0; } }

  const h = heard();
  while (T.queue.length && T.queue[0].time <= h) {
    T.cur = T.queue.shift();
    if (h - T.cur.time < .3) for (let r = 0; r < ROWS; r++) scene.hit(cellKey(T.cur.step, r), now, calm.matches);
  }
  if (T.cur && T.on) scene.dawn = stepLon(T.cur.step + clamp((h - T.cur.time) / T.cur.dur, 0, 1));

  const target = insets(); V.ins ??= target;
  for (const s in target) V.ins[s] += (target[s] - V.ins[s]) * (calm.matches ? 1 : 1 - Math.exp(-dt * 7));
  scene.insets = V.ins;

  V.flat += clamp(V.flatTo - V.flat, -dt / .85, dt / .85);
  const f = V.flat, ease = f * f * (3 - 2 * f); scene.k = KMIN + (1 - KMIN) * (1 - ease);
  if (V.follow) {
    V.blend = Math.min(1, V.blend + dt / .8);
    const q = V.blend, off = .42 * (1 - ease); V.center += wrap(scene.dawn - off - V.center) * (q === 1 ? 1 : q * q);
  } else if (!P.size) { V.center += V.vx * dt; V.vx *= Math.exp(-dt * 3.2); }
  if (!P.size) { V.lat = clamp(V.lat + V.vy * dt, -1.1, 1.1); V.vy *= Math.exp(-dt * 3.2); }
  scene.center = V.center; scene.lat = V.lat; scene.zoom += (V.zoom - scene.zoom) * (1 - Math.exp(-dt * 12));
  scene.grid += ((body.classList.contains('intro') ? 0 : .9) - scene.grid) * (1 - Math.exp(-dt * 4));

  const cell = grab?.to || keyCell || hover;
  scene.cursor = cell && !body.classList.contains('intro') ? { lon: stepLon(cell.step), lat: rowLat(cell.row), col: hexRgb(KINDS[grab ? grab.kind : chosen].color) } : null;
  scene.resize(Math.min(devicePixelRatio || 1, 2) * quality);
  scene.draw(now, dt);
}

/* ---------- touch and mouse ---------- */
const P = new Map();
let press = null, pinch = 0;
const cellAt = (x, y) => {
  const p = scene.pick(x, y); if (!p) return null;
  const row = Math.round(p.lat / ROW_GAP + (ROWS - 1) / 2); if (row < 0 || row >= ROWS) return null;
  return { step: ((Math.round(p.lon / (Math.PI * 2) * STEPS) % STEPS) + STEPS) % STEPS, row };
};
const cellOf = t => ({ step: t.c / ROWS | 0, row: t.c % ROWS });
function target(x, y, slop) {
  const t = scene.pickThing(x, y, slop); if (t) return cellOf(t);
  return cellAt(x, y);
}
view.addEventListener('pointerdown', e => {
  if (body.classList.contains('intro')) return;
  if (body.classList.contains('panel') && innerWidth < 900) return setPanel(false);
  try { view.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
  document.activeElement?.blur?.(); view.focus({ preventScroll: true });
  P.set(e.pointerId, { x: e.clientX, y: e.clientY }); keyCell = null; V.vx = V.vy = 0;
  if (P.size === 2) { clearTimeout(press?.timer); press = null; dropGrab(false); const [a, b] = [...P.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y) / V.zoom; return; }
  if (P.size > 2) return;
  const touch = e.pointerType !== 'mouse';
  press = { x: e.clientX, y: e.clientY, touch, button: e.button, moved: false, last: performance.now() };
  const t = scene.pickThing(e.clientX, e.clientY, touch ? 4 : 0) || (c => c && scene.things.get(cellKey(c.step, c.row)))(cellAt(e.clientX, e.clientY));
  if (t && e.button === 0) press.timer = setTimeout(() => {
    grab = { from: t.c, kind: t.kind, to: cellOf(t) }; press.held = true; navigator.vibrate?.(12); t.hit = secs();
  }, 320);
});
view.addEventListener('pointermove', e => {
  if (body.classList.contains('intro')) return;
  const p = P.get(e.pointerId);
  if (!p) { if (e.pointerType === 'mouse') { hover = target(e.clientX, e.clientY, 0); keyCell = null; view.classList.toggle('point', !!hover); } return; }
  const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
  if (P.size === 2) { const [a, b] = [...P.values()]; V.zoom = clamp(Math.hypot(a.x - b.x, a.y - b.y) / pinch, .7, 3.2); turn(dx / 2, dy / 2); return; }
  if (!press) return;
  if (grab) { grab.to = cellAt(e.clientX, e.clientY) || grab.to; return; }
  if (!press.moved && Math.hypot(e.clientX - press.x, e.clientY - press.y) > (press.touch ? 9 : 4)) {
    press.moved = true; clearTimeout(press.timer); hover = null; view.classList.add('drag'); if (V.follow) setFollow(false);
  }
  if (press.moved) {
    turn(dx, dy);
    const t = performance.now(), dts = Math.max(8, t - press.last) / 1000, s = 1 / scene.pxPerRadian(); press.last = t;
    V.vx = V.vx * .6 - dx * s / dts * .4; V.vy = V.vy * .6 + dy * s / dts * .4;
  }
});
function turn(dx, dy) {
  const s = 1 / scene.pxPerRadian();
  if (!V.follow) V.center -= dx * s / Math.max(.45, scene.k > .5 ? Math.cos(V.lat) : 1);
  V.lat = clamp(V.lat + dy * s, -1.1, 1.1);
}
function dropGrab(ok) {
  if (!grab) return;
  const g = grab, to = cellKey(g.to.step, g.to.row); grab = null;
  if (ok && to !== g.from && !planet.cells.has(to)) {
    edit(() => { planet.cells.delete(g.from); planet.cells.set(to, g.kind); }); preview(g.kind, g.to.row, g.to.step);
  }
}
function lift(e, ok) {
  if (!P.delete(e.pointerId)) return;
  view.classList.remove('drag');
  if (press) {
    clearTimeout(press.timer);
    if (grab) dropGrab(ok);
    else if (ok && !press.moved && !press.held) { const c = target(e.clientX, e.clientY, press.touch ? 4 : 0); if (c) toggle(c, press.button === 2); }
    else if (performance.now() - press.last > 80) V.vx = V.vy = 0;
  }
  press = null; if (P.size) { press = null; } hover = null;
}
view.addEventListener('pointerup', e => lift(e, true));
view.addEventListener('pointercancel', e => lift(e, false));
view.addEventListener('pointerleave', () => { hover = null; });
view.addEventListener('contextmenu', e => e.preventDefault());
view.addEventListener('wheel', e => {
  e.preventDefault(); if (body.classList.contains('intro')) return;
  if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) { setFollow(false); V.center += e.deltaX / scene.pxPerRadian(); return; }
  V.zoom = clamp(V.zoom * Math.exp(-e.deltaY * (e.deltaMode ? .04 : .0014)), .7, 3.2);
}, { passive: false });
for (const n of ['gesturestart', 'gesturechange']) document.addEventListener(n, e => e.preventDefault());

let taught = false;
function toggle(c, removeOnly) {
  const k = cellKey(c.step, c.row), was = planet.cells.get(k);
  if (was === undefined && removeOnly) return;
  edit(() => was === undefined ? planet.cells.set(k, chosen) : planet.cells.delete(k));
  const where = `beat ${(c.step / 4 | 0) + 1}, row ${c.row + 1}`;
  if (was === undefined) {
    preview(chosen, c.row, c.step); scene.hit(k, secs() + .12, true); say(`${KINDS[chosen].name} planted on ${where}`);
    if (!taught) { taught = true; hint(); }
  } else say(`${KINDS[was].name} removed from ${where}`);
}

/* ---------- keyboard ---------- */
addEventListener('keydown', e => {
  if (body.classList.contains('intro') || e.altKey) return;
  const el = e.target, typing = el.matches?.('input:not([type=range]),select'), key = e.key.toLowerCase();
  if (key === 'escape') { if (typing) el.blur(); else setPanel(false); return; }
  if (typing) { if (key === 'enter') el.blur(); return; }
  if (e.ctrlKey || e.metaKey) {
    if (key === 'z') { e.preventDefault(); e.shiftKey ? step(future, past) : step(past, future); }
    if (key === 'y') { e.preventDefault(); step(future, past); }
    return;
  }
  const onButton = el.matches?.('button,input');
  if (key === ' ' && !onButton) { e.preventDefault(); if (!e.repeat) T.on ? pause() : play(); }
  else if (/^\d$/.test(key)) choose((+key + 9) % 10, true);
  else if (key === 'm') setFlat(!V.flatTo);
  else if (key === 'f') setFollow(!V.follow);
  else if (key === 'r' && !e.repeat) open(surprise());
  else if (key.startsWith('arrow') && !onButton) {
    e.preventDefault();
    if (!keyCell) keyCell = { step: ((Math.round(V.center / (Math.PI * 2) * STEPS) % STEPS) + STEPS) % STEPS, row: 4 };
    else { keyCell = { step: (keyCell.step + (key === 'arrowright') - (key === 'arrowleft') + STEPS) % STEPS, row: clamp(keyCell.row + (key === 'arrowup') - (key === 'arrowdown'), 0, ROWS - 1) }; }
    setFollow(false); V.vx = 0;
    const off = wrap(stepLon(keyCell.step) - V.center); if (Math.abs(off) > .7) V.center += off - Math.sign(off) * .7;
    const on = planet.cells.get(cellKey(keyCell.step, keyCell.row));
    say(`Beat ${(keyCell.step / 4 | 0) + 1}, part ${keyCell.step % 4 + 1}, row ${keyCell.row + 1}${on === undefined ? '' : ', ' + KINDS[on].name}`);
  } else if ((key === 'enter' || key === 'delete' || key === 'backspace') && keyCell && !onButton) { e.preventDefault(); toggle(keyCell, key !== 'enter'); }
});

/* ---------- interface ---------- */
const say = t => { $('live').textContent = t; };
let toastT;
function toast(text, action, fn) {
  const t = $('toast'), b = t.querySelector('button');
  t.querySelector('span').textContent = text; b.hidden = !action; b.textContent = action || ''; b.onclick = () => { t.classList.remove('on'); fn(); };
  t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), action ? 12000 : 2800);
}
function el(tag, props, ...kids) { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; }
const orb = w => { const s = WORLDS[w].sheets, o = el('span', { className: 'orb' }); o.style.background = `radial-gradient(circle at 62% 66%, ${s[5]} 0 15%, ${s[4]} 16% 31%, ${s[3]} 32% 37%, transparent 38%), radial-gradient(circle at 24% 22%, ${s[4]} 0 13%, ${s[3]} 14% 19%, transparent 20%), ${s[1]}`; return o; };

function hint() {
  const k = KINDS[chosen];
  $('hint').textContent = taught ? `${k.name}: ${k.role}` : `Tap the planet to plant a ${k.name.toLowerCase()}`;
}
function choose(i, sound) {
  chosen = i; [...$('tray').children].forEach((b, j) => { b.setAttribute('aria-checked', j === i); b.tabIndex = j === i ? 0 : -1; });
  hint(); if (sound) preview(i, KINDS[i].id === 'cloud' ? 6 : 3);
}
function setPanel(on) {
  const was = body.classList.contains('panel'); if (was === on) return;
  body.classList.toggle('panel', on); $('panel').inert = !on; $('settings').setAttribute('aria-expanded', on);
  if (on) lists(); (on ? $('close') : $('settings')).focus({ preventScroll: true });
}
function lists() {
  const now = encode(planet);
  $('starters').replaceChildren(...STARTERS.map(s => {
    const p = s.make();
    const b = el('button', { onclick: () => { open(s.make()); if (!T.on) play(true); } }, orb(p.world), el('span', {}, el('b', { textContent: s.title }), el('small', { textContent: `${p.bpm} BPM, ${WORLDS[p.world].mood}` })));
    return el('div', { className: 'item' + (encode(p) === now ? ' on' : '') }, b);
  }));
  $('mineBox').hidden = !shelf.list.length;
  $('mine').replaceChildren(...shelf.list.map(x => {
    const p = decode(x.code), n = p.cells.size;
    const x2 = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), use = document.createElementNS('http://www.w3.org/2000/svg', 'use'); use.setAttribute('href', '#i-close'); x2.append(use);
    const del = el('button', { className: 'round', onclick: () => {
      const at = shelf.list.indexOf(x); shelf.list.splice(at, 1); const mine = id === x.id; if (mine) id = null; save(false); lists();
      toast(`Removed ${p.name}`, 'Undo', () => { shelf.list.splice(at, 0, x); if (mine && !id) id = x.id; save(false); lists(); });
    } }, x2);
    del.setAttribute('aria-label', `Remove ${p.name}`);
    return el('div', { className: 'item' + (x.id === id ? ' on' : '') },
      el('button', { onclick: () => { if (x.id !== id) open(decode(x.code), x.id); } }, orb(p.world), el('span', {}, el('b', { textContent: p.name }), el('small', { textContent: `${p.bpm} BPM, ${n} ${n === 1 ? 'thing' : 'things'}` }))), del);
  }));
}
function slider(input, out, text) { input.style.setProperty('--p', (input.value - input.min) / (input.max - input.min) * 100 + '%'); out.textContent = text; }

// Make everything on screen match the planet.
function refresh(fresh) {
  const w = WORLDS[planet.world], now = secs();
  scene.setWorld(planet.world); scene.setLand(planet.seed); scene.sync(planet.cells, now, fresh);
  for (const [k, v] of [['--out', w.sky[1]], ['--in', w.sky[0]], ['--dawn', w.dawn]]) document.documentElement.style.setProperty(k, v);
  document.querySelector('meta[name=theme-color]').content = w.sky[1];
  if (document.activeElement !== $('name')) $('name').value = planet.name;
  [...$('worlds').children].forEach((b, i) => { b.setAttribute('aria-checked', i === planet.world); b.tabIndex = i === planet.world ? 0 : -1; });
  $('bpm').value = planet.bpm; slider($('bpm'), $('bpmv'), `${planet.bpm} BPM`);
  $('swing').value = planet.swing; slider($('swing'), $('swingv'), planet.swing ? `${planet.swing}%` : 'Straight');
  $('key').value = planet.key; $('undo').disabled = !past.length; $('clear').disabled = !planet.cells.size;
  rig?.setBpm(planet.bpm);
  if (body.classList.contains('panel')) lists();
}

scene.setWorld(planet.world);
const pics = scene.thumbs(168);
KINDS.forEach((k, i) => {
  const b = el('button', { title: `${k.name}: ${k.role}`, onclick: () => choose(i, true) }, pics[i], el('span', { textContent: k.name }));
  b.setAttribute('role', 'radio'); b.style.setProperty('--c', k.color); $('tray').append(b);
});
WORLDS.forEach((w, i) => {
  const b = el('button', { onclick: () => { if (planet.world !== i) edit(() => { planet.world = i; }); } }, orb(i), el('b', { textContent: w.name }), el('small', { textContent: w.mood }));
  b.setAttribute('role', 'radio'); b.style.setProperty('--c', w.sky[1]); $('worlds').append(b);
});
// arrow keys inside the two pick-one groups
for (const g of ['tray', 'worlds']) $(g).addEventListener('keydown', e => {
  const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!d) return;
  e.preventDefault(); const k = [...$(g).children], n = k[(k.indexOf(e.target.closest('button')) + d + k.length) % k.length]; n.click(); n.focus();
});
NOTE_NAMES.forEach((n, i) => $('key').append(el('option', { value: i, textContent: n })));

$('play').onclick = () => T.on ? pause() : play();
$('undo').onclick = () => step(past, future);
$('dice').onclick = () => { open(surprise()); if (!T.on) play(true); };
$('flat').onclick = () => setFlat(!V.flatTo);
$('follow').onclick = () => setFollow(!V.follow);
$('settings').onclick = () => setPanel(!body.classList.contains('panel'));
$('close').onclick = () => setPanel(false);
$('land').onclick = () => edit(() => { planet.seed = randomSeed(); });
$('fresh').onclick = () => { open({ ...emptyPlanet(), world: planet.world, bpm: planet.bpm, swing: planet.swing, key: planet.key }); taught = false; hint(); setPanel(false); };
$('clear').onclick = () => { edit(() => planet.cells.clear()); toast('Everything removed', 'Undo', () => step(past, future)); };
$('key').onchange = e => edit(() => { planet.key = +e.target.value; });
for (const n of ['bpm', 'swing']) {
  let live = false;
  $(n).addEventListener('input', e => { if (!live) { live = true; mark(); } planet[n] = +e.target.value; save(true); refresh(); });
  $(n).addEventListener('change', () => { live = false; });
}
$('name').addEventListener('change', e => { const v = e.target.value.trim().slice(0, 24) || randomName(); if (v !== planet.name) edit(() => { planet.name = v; }); e.target.value = planet.name; });

$('share').onclick = async () => {
  const url = location.origin + location.pathname + '#' + encode(planet), data = { title: `${planet.name} on Loop Planet`, url };
  if (matchMedia('(pointer: coarse)').matches && navigator.share) { try { await navigator.share(data); return; } catch (e) { if (e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(url); toast('Link copied. Anyone who opens it hears this planet.'); }
  catch { prompt('Copy this link:', url); }
};
$('wav').onclick = async () => {
  const b = $('wav'); b.classList.add('busy'); toast('Making your WAV…');
  try {
    const blob = await renderWav(planet);
    const file = new File([blob], `${planet.name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'Loop Planet'} ${planet.bpm}bpm.wav`, { type: 'audio/wav' });
    const download = () => { const a = el('a', { href: URL.createObjectURL(file), download: file.name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); };
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
      const send = () => navigator.share({ files: [file] }).catch(e => { if (e.name !== 'AbortError') throw e; });
      try { await send(); $('toast').classList.remove('on'); } catch { toast('Your WAV is ready', 'Save it', () => send().catch(download)); }
    } else { download(); toast(`Saved ${file.name}`); }
  } catch (e) { console.error(e); toast('The WAV could not be made. Please try again.'); }
  b.classList.remove('busy');
};
$('start').onclick = async () => {
  body.classList.remove('intro'); view.focus({ preventScroll: true });
  // open on beat one, on the side of the planet the music starts from
  await play(true); if (!calm.matches) setTimeout(() => { if (V.follow && !P.size) setFollow(false); }, 60 / planet.bpm * 8 * 1000 + 400);
};

if (visiting) $('pitch').textContent = `Someone sent you a planet called ${planet.name}. Press play to hear it.`;
$('follow').setAttribute('aria-pressed', V.follow);
choose(chosen); refresh(true); $('start').disabled = false;
view.addEventListener('webglcontextlost', e => e.preventDefault());
view.addEventListener('webglcontextrestored', () => { scene.setup(); scene.uploadLand(); });
addEventListener('pointerdown', () => { if (T.audio && T.on && ctx.state !== 'running') ctx.resume(); });
requestAnimationFrame(frame);

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
if (/[?&]test\b/.test(location.search)) window.loopPlanet = { scene, T, V, get planet() { return planet; }, open, encode, decode, surprise, renderWav, STARTERS, get quality() { return quality; } };
