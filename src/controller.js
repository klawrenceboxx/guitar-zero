// The phone page: a guitar held sideways, frets at the camera end, strum at the charging-port end.
// From the camera end: headstock, green, red, yellow, blue, strum. Geometry is in phone-layout.js.
import { connect, LANES } from './net.js';
import { PART_NAMES, PLAYERS } from './players.js';
import { computeLayout, toLocal, zoneAt } from './phone-layout.js';
import { isIOS, readMotion, createTiltDetector, createEndFinder } from './phone-motion.js';
import { createLock } from './phone-lock.js';
import { loadSkins } from './phone-skins.js';
import { createTicket } from './phone-results.js';

const SWIPE_PX = 25; // another strum for each 25 px of travel across the strings
const EDGE_PX = 8;   // a sliding finger has to pass the border by this much to change fret
const MISS_MS = 120;
const $ = (id) => document.getElementById(id);
const guitar = $('guitar');

// ---------- Connection ----------
let room = (new URLSearchParams(location.search).get('room') ?? '').toUpperCase();
let rejoin = 0;
let moved = false; // this phone plays in another tab now

// Who this phone is, so it gets its seat back after a drop, a refresh or a restart of the game
const store = { get: (key) => { try { return localStorage.getItem(key); } catch { return null; } }, set: (key, value) => { try { localStorage.setItem(key, value); } catch {} } };
const phoneId = store.get('gh-phone') ?? Math.random().toString(36).slice(2);
store.set('gh-phone', phoneId);
let player = null; // 0 = P1, 1 = P2
let part = null; // 'lead' | 'bass' while there are two players

function showPlayer() {
  const { name, color } = PLAYERS[player], text = part ? `${name} ${PART_NAMES[part]}` : name;
  document.documentElement.style.setProperty('--player', color);
  document.documentElement.classList.add('seated');
  $('start-player').hidden = false;
  $('start-player').textContent = part ? text : `Player ${player + 1}`;
  $('status').textContent = text;
  return text;
}

function status(text, ok = false) {
  for (const id of ['status', 'start-status']) { $(id).textContent = text; $(id).classList.toggle('ok', ok); }
}
function join() {
  clearTimeout(rejoin);
  $('go').disabled = !room;
  if (moved) return;
  if (room) {
    const [code, seat] = (store.get('gh-seat') ?? '').split(' ');
    return net.send({ t: 'join', code: room, id: phoneId, ...(code === room && { seat: Number(seat) }) });
  }
  $('room-form').hidden = false;
  status('Enter the room code');
}
function joinLater() { clearTimeout(rejoin); rejoin = setTimeout(join, 2000); }

const net = connect((msg) => {
  if (msg.t === 'joined') {
    $('room-form').hidden = true;
    status(`Connected · ${msg.code}`, true);
    if (msg.player !== player) part = null;
    player = msg.player;
    store.set('gh-seat', `${msg.code} ${player}`);
    showPlayer();
    history.replaceState(history.state, '', `?room=${msg.code}`); // a refresh finds the room again
    lanesDown.forEach((lane) => net.send({ t: 'fret', lane, down: true })); // still held from before the drop
  }
  if (msg.t === 'role' && player !== null) { // which part, once there are two players
    const news = (msg.part ?? null) !== part;
    part = msg.part ?? null;
    const text = showPlayer();
    if (news && part) toast(`You are ${text}`);
  }
  if (msg.t === 'replaced') { moved = true; status('Playing in another tab'); }
  if (msg.t === 'error') {
    status(`${msg.error} · ${room}`);
    $('room-form').hidden = !msg.error.includes('not found'); // the code may be wrong
    joinLater(); // or the screen is just reloading, or a player leaves
  }
  if (msg.t === 'screen-left') { status('Screen disconnected'); setBoost({}); ticket.show(null); joinLater(); }
  if (msg.t === 'result') {
    if (msg.results.some((r) => r.result === 'perfect')) flash(perfectGlow);
    if (msg.results.some((r) => r.result === 'miss' && !r.echo)) miss(); // echo: its bad strum already buzzed
  }
  if (msg.t === 'summary') ticket.show(msg.summary); // null when a new song starts or the menu is back
  if (msg.t === 'boost') setBoost(msg);
}, {
  onOpen: join,
  onClose: (tries) => status(tries > 4 ? "Can't reach the game. Same Wi-Fi? Try reloading." : 'Reconnecting…'),
});
$('room-code').addEventListener('input', (e) => {
  const code = e.target.value.trim().toUpperCase();
  if (code.length < 4) return;
  room = code;
  e.target.value = '';
  e.target.blur();
  join();
});
$('room-form').addEventListener('submit', (e) => e.preventDefault());

// ---------- Feedback ----------
const ticket = createTicket($('results'), { onAgain: () => { net.send({ t: 'again' }); buzz(30); } });

// Short lights: opacity only, and no layout work, so they never hold up a touch
const light = (selector, duration) => {
  const a = document.querySelector(selector).animate([{ opacity: 0 }, { opacity: 1, offset: 0.12 }, { opacity: 0.9, offset: 0.35 }, { opacity: 0 }], { duration, easing: 'ease-out' });
  a.cancel();
  return a;
};
const perfectGlow = light('#strum .perfect', 340);
const flickGlow = light('#glow .flick', 500);
const flash = (a) => { a.cancel(); a.play(); };

// A new vibrate() call replaces the running one, so taps must not cut a miss buzz short.
let missUntil = 0;
const buzz = (ms) => { if (performance.now() >= missUntil) navigator.vibrate?.(ms); };
function miss() {
  navigator.vibrate?.(MISS_MS);
  missUntil = performance.now() + MISS_MS;
  guitar.classList.add('miss');
  setTimeout(() => performance.now() >= missUntil && guitar.classList.remove('miss'), MISS_MS + 10);
}
function setBoost({ ready = false, active = false }) {
  guitar.classList.toggle('boost-ready', ready);
  guitar.classList.toggle('boost-on', active);
}
let toastTimer = 0;
function toast(text) {
  $('toast').textContent = text;
  $('toast').classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('on'), 2500);
}
// Restarts a CSS animation
function replay(el, name) { el.classList.remove(name); void el.getBoundingClientRect(); el.classList.add(name); }

// ---------- Layout ----------
const fretEls = LANES.map(({ name, color }) => {
  const b = document.createElement('div');
  b.className = `fret ${name}`;
  b.style.setProperty('--c', color);
  $('frets').append(b);
  return b;
});
const stringEls = LANES.map(() => $('strings').appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'line')));

const ends = createEndFinder();
let look = null; // the skin in use
let layout = null;
let wasPortrait = true;

const put = (el, { x, y, w, h }) => Object.assign(el.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
function safeArea() {
  const css = getComputedStyle(document.documentElement); // its padding is env(safe-area-inset-*), see controller.css
  const px = (side) => parseFloat(css.getPropertyValue(`padding-${side}`)) || 0;
  return { top: px('top'), right: px('right'), bottom: px('bottom'), left: px('left') };
}
function place() {
  const { innerWidth: width, innerHeight: height } = window;
  const portrait = height >= width;
  if (wasPortrait && !portrait) ends.decide();
  wasPortrait = portrait;
  const { skin, imageWidth, imageHeight } = look;
  const next = computeLayout({ width, height, safe: safeArea(), cameraEnd: ends.end, skin, imageWidth, imageHeight });
  if (JSON.stringify(next) === JSON.stringify(layout)) return;
  releaseAll(); // the fingers are somewhere else now
  layout = next;
  Object.assign(guitar.style, { width: `${layout.long}px`, height: `${layout.short}px`, transform: layout.transform });
  guitar.classList.toggle('upside-down', layout.turn === 180); // keeps text and icons readable
  guitar.style.setProperty('--start', `${layout.start}px`);
  guitar.style.setProperty('--end', `${layout.end}px`);
  guitar.style.setProperty('--q', `${Math.min(layout.long / 640, layout.short / 360)}px`); // unit of the results ticket
  put($('skin'), layout.image);
  put($('strum'), layout.strum);
  layout.frets.forEach((f, i) => put(fretEls[i], f));
  const { x, y, w, h } = layout.image, { strings } = skin;
  stringEls.forEach((line, i) => {
    const [from, to] = strings.y[i];
    const at = { x1: x, y1: y + from * h, x2: x + strings.end * w, y2: y + to * h };
    for (const key in at) line.setAttribute(key, at[key]);
  });
}
addEventListener('resize', place);

// ---------- Playing ----------
const pointers = new Map(); // pointerId -> { lane } on the neck, { y } on the body
const lanesDown = new Set();

// Sends what changed. Two fingers on one fret count as one.
function syncFrets() {
  const now = new Set([...pointers.values()].map((p) => p.lane).filter((lane) => lane !== undefined));
  LANES.forEach((_, lane) => {
    const down = now.has(lane);
    if (down === lanesDown.has(lane)) return;
    if (down) lanesDown.add(lane); else lanesDown.delete(lane);
    fretEls[lane].classList.toggle('on', down);
    net.send({ t: 'fret', lane, down });
    if (down) buzz(8);
  });
}
function releaseAll() { pointers.clear(); syncFrets(); }

function strum() {
  net.send({ t: 'strum' });
  buzz(15);
  replay($('strum'), 'on');
  stringEls.forEach((line) => replay(line, 'wob'));
}

guitar.addEventListener('pointerdown', (e) => {
  if (e.target.closest('.ui')) return;
  e.preventDefault();
  const { x, y } = toLocal(layout, e.clientX, e.clientY);
  const zone = zoneAt(layout, x);
  if (zone === 'head') return headTap();
  if (zone === 'neck') return;
  guitar.setPointerCapture(e.pointerId); // the finger stays ours until it lifts, so no fret gets stuck
  if (zone === 'strum') { pointers.set(e.pointerId, { y }); return strum(); }
  pointers.set(e.pointerId, { lane: zone });
  syncFrets();
});
guitar.addEventListener('pointermove', (e) => {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  const { x, y } = toLocal(layout, e.clientX, e.clientY);
  if (p.lane === undefined) {
    if (Math.abs(y - p.y) > SWIPE_PX) { p.y = y; strum(); }
    return;
  }
  // Fingers may slide along the neck
  const { edges } = layout;
  while (p.lane > 0 && x < edges[p.lane] - EDGE_PX) p.lane--;
  while (p.lane < 3 && x > edges[p.lane + 1] + EDGE_PX) p.lane++;
  syncFrets();
});
const lift = (e) => { if (pointers.delete(e.pointerId)) syncFrets(); };
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) guitar.addEventListener(type, lift);
for (const type of ['blur', 'pagehide']) addEventListener(type, releaseAll);

// ---------- Motion: tilt boost, and which end is up on a page that auto-rotated ----------
const ios = isIOS(navigator);
const tilt = createTiltDetector();
let motionNote = 'no data yet';
let motionCount = 0;
let boostAt = 0;

function onMotion(e) {
  const m = readMotion(e, ios);
  if (!m) { motionNote = 'empty events, no sensor'; return; }
  const now = performance.now();
  motionCount++;
  const before = ends.end;
  if (ends.sample(m, now) !== before && !wasPortrait) place();
  const r = tilt.sample(m, now);
  if (r.fired) {
    boostAt = now;
    net.send({ t: 'boost' });
    navigator.vibrate?.([30, 30, 60]);
    flash(flickGlow);
  }
  if (!$('debug').hidden) showMotion(m, r, now);
}
function showMotion(m, r, now) {
  const n = (v, digits = 1) => v.toFixed(digits).padStart(5);
  $('debug').textContent = [
    `tilt ${n(r.angle, 0)}°   rise ${n(r.rise, 0)}° in 300 ms`,
    `up   x${n(m.x)} y${n(m.y)} z${n(m.z)} ${m.clean ? 'clean' : 'raw'}`,
    `spin ${m.spin === null ? 'no gyro' : `${n(m.spin, 0)}°/s`}   sign ${ios ? 'iOS' : 'Android'}`,
    `page turned ${layout.turn}°   events ${motionCount}`,
    `boost sent ${boostAt ? `${((now - boostAt) / 1000).toFixed(1)} s ago` : 'never'}`,
  ].join('\n');
}
// Three quick taps on the headstock show or hide the readout
let taps = [];
function headTap() {
  const now = performance.now();
  taps = [...taps.filter((t) => now - t < 700), now];
  if (taps.length < 3) return;
  taps = [];
  $('debug').hidden = !$('debug').hidden;
  $('debug').textContent = `motion: ${motionNote}${isSecureContext ? '' : ', page is not https'}`;
}

// ---------- Guitar mode ----------
const lock = createLock({
  padlock: $('padlock'),
  onChange(locked) {
    $('padlock').classList.toggle('open', !locked);
    $('gear').hidden = locked;
    $('picker').hidden = true;
    if (!locked) { navigator.vibrate?.(40); toast('Unlocked. Tap the padlock to lock again.'); }
  },
  onHint() { toast('Hold the padlock to unlock'); headTap(); },
  onExit: exit,
});

// Every one of these may be missing (iPhones have no fullscreen for pages) or refused. The guitar works without.
const quietly = async (fn) => { try { return await fn(); } catch { return undefined; } };
const goFullscreen = () => quietly(() => document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }));
let wakeLock = null;
async function stayAwake() {
  if (!lock.inside || document.hidden || (wakeLock && !wakeLock.released)) return;
  wakeLock = await quietly(() => navigator.wakeLock?.request('screen')) ?? null;
}

// All requests start inside the tap, before anything is awaited: that is the only moment they are allowed.
$('go').addEventListener('click', () => {
  const motion = quietly(() => window.DeviceMotionEvent?.requestPermission?.()); // iOS asks, others just send events
  goFullscreen();
  lock.enter();
  stayAwake();
  addEventListener('devicemotion', onMotion);
  $('start').hidden = true;
  guitar.hidden = false;
  place();
  let seen = false;
  try { seen = localStorage.getItem('gh-tip') === '1'; } catch {}
  $('tip').hidden = seen;
  motion.then((answer) => {
    if (answer !== 'denied') return;
    motionNote = 'permission refused';
    toast('Tilt boost is off: motion access was refused');
  });
});
function exit() {
  releaseAll();
  removeEventListener('devicemotion', onMotion);
  wakeLock?.release().catch(() => {});
  wakeLock = null;
  if (document.fullscreenElement) quietly(() => document.exitFullscreen());
  guitar.hidden = true;
  $('start').hidden = false;
}
// Android's back gesture leaves fullscreen first. The next touch on a locked guitar goes back in.
guitar.addEventListener('pointerup', () => { if (lock.locked && !document.fullscreenElement) goFullscreen(); });

document.addEventListener('visibilitychange', () => {
  if (document.hidden) return releaseAll();
  if (moved) { moved = false; join(); }
  net.check();
  stayAwake(); // the phone drops the wake lock whenever the page is hidden
});

$('tip-close').addEventListener('click', () => {
  $('tip').hidden = true;
  try { localStorage.setItem('gh-tip', '1'); } catch {}
});
$('gear').addEventListener('click', () => { $('picker').hidden = !$('picker').hidden; });
$('picker-close').addEventListener('click', () => { $('picker').hidden = true; });

loadSkins({
  lists: [$('start-skins'), $('skins')], // start page, and the gear in guitar mode
  onChange(next) {
    look = next;
    if (next.url) $('skin').src = next.url;
    layout = null; // the strings differ per skin, so always place again
    place();
  },
});
