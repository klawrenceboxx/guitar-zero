// The instruments: score dial, boost valve, rock meter. Built like the front of an old tube amp.
// createGauges() is one player's set, createBand() what two players in co-op share: rock meter and combined score.
// Each gauge keeps what it last showed and only touches the page when that changes.

const DIGITS = 7;
const DOTS = 10; // lamps round the dial: hits towards the next multiplier
const TOP_COMBO = 30; // from here the multiplier is at its highest
export const BOOST_READY = 0.5;
const SWING = 50; // degrees the rock needle moves either side of the middle

const point = (cx, cy, r, deg) => {
  const a = (deg - 90) * Math.PI / 180; // 0 = straight up
  return `${(cx + r * Math.cos(a)).toFixed(2)} ${(cy + r * Math.sin(a)).toFixed(2)}`;
};
const at = (cx, cy, r, deg) => { const [x, y] = point(cx, cy, r, deg).split(' '); return `cx="${x}" cy="${y}"`; };
const arc = (cx, cy, r, from, to) => `M${point(cx, cy, r, from)}A${r} ${r} 0 0 1 ${point(cx, cy, r, to)}`;

// Calls `apply` only when the value is a new one.
function watch(apply) {
  let last;
  return (value) => { if (value !== last) { last = value; apply(value); } };
}

const REEL = `<div class="reel" role="img">${`<i><span>${[...'0123456789'].join('<br>')}</span></i>`.repeat(DIGITS)}</div>`;

// The score, on drums
function createReel(root) {
  const score = root.querySelector('.reel'), drums = [...score.children], reels = drums.map((d) => d.firstElementChild);
  return watch((n) => {
    const text = String(Math.min(n, 10 ** DIGITS - 1)).padStart(DIGITS, '0'), used = String(n).length;
    score.setAttribute('aria-label', `Score ${n}`);
    reels.forEach((reel, i) => {
      if (reel.dataset.digit !== text[i]) { reel.dataset.digit = text[i]; reel.style.transform = `translateY(${-text[i] * 10}%)`; }
      drums[i].classList.toggle('used', i >= DIGITS - used);
    });
  });
}

// root: an empty element. Returns draw(frame view with this player's game).
export function createGauges(root) {
  root.innerHTML = '<div class="dial"></div><div class="boost"></div><div class="rock"></div><p class="tag"></p>';
  const part = (name) => root.querySelector(`.${name}`);
  const parts = [createDial(part('dial')), createBoost(part('boost')), createRock(part('rock'))];
  const setBoost = watch((on) => root.classList.toggle('boosting', on)); // tints the set blue
  return (f) => { setBoost(f.game.boost.active); for (const draw of parts) draw(f); };
}

export function createBand(root) {
  root.innerHTML = `<div class="sum"><p>Band score</p>${REEL}</div><div class="rock"></div>`;
  const setScore = createReel(root), rock = createRock(root.querySelector('.rock'));
  return (f) => { setScore(f.game.score); rock(f); };
}

function createDial(root) {
  const lamps = Array.from({ length: DOTS }, (_, i) => {
    const spot = at(50, 50, 39.5, -121 + i * 26.9);
    return `<g><circle class="halo" ${spot} r="8"/><circle class="lamp" ${spot} r="4.6"/><circle class="shine" ${spot} r="2"/></g>`;
  }).join('');
  root.innerHTML = `
    <div class="bezel"></div>
    <svg viewBox="0 0 100 100">${lamps}</svg>
    <b class="mult"></b>
    <p class="streak"><b></b> streak</p>
    ${REEL}`;
  const dots = [...root.querySelectorAll('g')], setScore = createReel(root);
  const mult = root.querySelector('.mult'), combo = root.querySelector('.streak b');

  const setMult = watch((m) => {
    mult.textContent = `x${m}`;
    root.dataset.level = Math.min(m, 4);
    if (m > 1) mult.animate([{ transform: 'scale(1.35)' }, { transform: 'scale(1)' }], { duration: 260, easing: 'cubic-bezier(.2,.9,.3,1)' });
  });
  const setCombo = watch((n) => {
    combo.textContent = n;
    const lit = n >= TOP_COMBO ? DOTS : n % DOTS;
    dots.forEach((dot, i) => dot.classList.toggle('on', i < lit));
  });
  return ({ game }) => { setScore(game.score); setCombo(game.combo); setMult(game.multiplier); };
}

// Slides all gauges up from below the screen with the highway.
export function createSlide(root) {
  const setShown = watch((shown) => { root.style.transform = shown < 1 ? `translateY(${((1 - shown) * 46).toFixed(2)}%)` : ''; });
  return ({ intro }) => setShown(intro.highway);
}

function createBoost(root) {
  root.innerHTML = `
    <div class="sign"><b>Tilt!</b><span>or Shift</span></div>
    <div class="valve">
      <div class="halo"></div>
      <div class="glass"><div class="plasma"></div><div class="grid"></div></div>
      <div class="mark"></div>
      <div class="base">Boost</div>
    </div>`;
  const plasma = root.querySelector('.plasma');
  const setLevel = watch((pct) => { plasma.style.transform = `translateY(${100 - pct}%)`; });
  const setState = watch((state) => { root.dataset.state = state; });
  let shown = 0;

  return ({ game, dt, playing }) => {
    const { meter, active } = game.boost;
    shown += (meter - shown) * (1 - Math.exp(-dt * 10));
    setLevel(Math.round(shown * 500) / 5);
    setState(!playing ? 'low' : active ? 'active' : meter >= BOOST_READY ? 'ready' : 'low');
  };
}

function createRock(root) {
  const zone = (name, from, to) => `<path class="${name}" d="${arc(60, 74, 50, from, to)}"/>`;
  const ticks = Array.from({ length: 13 }, (_, i) => {
    const deg = -SWING + i * SWING / 6;
    return `M${point(60, 74, 57, deg)}L${point(60, 74, i % 4 ? 60 : 63, deg)}`;
  }).join('');
  root.innerHTML = `
    <div class="face">
      <svg viewBox="0 0 120 78">
        ${zone('red', -SWING, -SWING / 3 - 1)}${zone('yellow', -SWING / 3 + 1, SWING / 3 - 1)}${zone('green', SWING / 3 + 1, SWING)}
        <path class="ticks" d="${ticks}"/>
        <text x="22" y="70">ROCK</text>
      </svg>
      <div class="alarm"></div>
      <div class="needle"></div>
      <div class="hub"></div>
      <p class="safe"><b>No-fail is on</b>Keep playing</p>
      <div class="glare"></div>
    </div>
    <i></i><i></i><i></i><i></i>`;
  const needle = root.querySelector('.needle');
  const setAngle = watch((deg) => { needle.style.transform = `rotate(${deg}deg)`; });
  const setZone = watch((z) => { root.dataset.zone = z; }); // empty: only no-fail lets a song go on with nothing left
  let at = 0.5, speed = 0;

  return ({ game, dt }) => {
    // a needle has weight: it swings past its mark a little and settles
    for (let left = Math.min(dt, 0.1); left > 0; left -= 0.01) {
      const step = Math.min(left, 0.01);
      speed += ((game.rock - at) * 170 - speed * 15) * step;
      at += speed * step;
    }
    setAngle(Math.round((Math.min(1.03, Math.max(-0.03, at)) * 2 - 1) * SWING * 10) / 10);
    setZone(game.rock <= 0 ? 'empty' : game.rock < 1 / 3 ? 'red' : game.rock < 2 / 3 ? 'yellow' : 'green');
  };
}
