// Everything that is HTML rather than 3D: pairing panel, menu, calibration panel (the results screen is results.js).
// The gauges are in hud-gauges.js, the pop-ups and the countdown in hud-popups.js. Two players have a set each.
import QRCode from 'qrcode';
import { LISTEN, TAPS } from '../calibration.js';
import { MODES, PART_NAMES, PLAYERS } from '../players.js';
import { ALONE, SIDE_BY_SIDE } from './highway-camera.js';
import { createBand, createGauges, createSlide } from './hud-gauges.js';
import { createCountdown, createPopups } from './hud-popups.js';

const $ = (id) => document.getElementById(id);
const div = (parent, className) => parent.appendChild(Object.assign(document.createElement('div'), { className }));

export function createHud({ onStart, onCalibrate, onSong, onMode, onNoFail, onPause, onResume, onRestart, onQuit }) {
  const onClick = (id, fn) => $(id).addEventListener('click', (e) => { e.currentTarget.blur(); fn(); }); // blur so Space strums
  onClick('start', onStart);
  onClick('calibrate', onCalibrate);
  onClick('pause', onPause);
  onClick('resume', onResume);
  onClick('restart', onRestart);
  onClick('quit', onQuit);
  $('song').addEventListener('change', (e) => { onSong(e.target.value); e.target.blur(); });
  $('nofail').addEventListener('change', (e) => { onNoFail(e.target.checked); e.target.blur(); });

  const modes = Object.entries(MODES).map(([id, { title, text }]) => {
    const b = document.createElement('button');
    b.dataset.mode = id;
    b.innerHTML = `<b>${title}</b><span>${text}</span>`;
    b.addEventListener('click', () => { b.blur(); onMode(id); });
    return $('modes').appendChild(b);
  });

  // By seat
  const sets = PLAYERS.map(({ name, color }) => {
    const gauges = div($('hud'), 'gauges'), dots = div($('dots'), 'dots');
    for (const el of [gauges, dots]) el.style.setProperty('--player', color);
    dots.innerHTML = `<b>${name}</b>${'<i></i>'.repeat(TAPS)}`;
    return { name, gauges, draw: createGauges(gauges), popups: createPopups(div($('pops'), 'words')), dots };
  });
  const band = { root: div($('hud'), 'band') };
  band.draw = createBand(band.root);
  const slide = createSlide($('hud')), countdown = createCountdown($('count'));

  function noticeText({ notice, players }) {
    if (!notice) return '';
    if (notice.type === 'error') return notice.text;
    const fresh = players.filter((p) => p.offset === null), name = (p) => PLAYERS[p.seat].name, ms = (p) => `${Math.round(p.offset * 1000)} ms`;
    if (players.length < 2) return fresh.length ? 'Not calibrated yet. Start will do it first.' : `Calibrated: ${ms(players[0])}`;
    if (fresh.length) return `Not calibrated yet: ${fresh.map(name).join(' and ')}. Start will do it first.`;
    return `Calibrated: ${players.map((p) => `${name(p)} ${ms(p)}`).join(', ')}`;
  }

  return {
    room({ code, joinUrl }) {
      $('code').textContent = code;
      $('url').textContent = joinUrl;
      QRCode.toCanvas($('qr'), joinUrl, { width: 520, margin: 2 });
    },

    addSong(song, available) {
      $('song').add(new Option(available ? song.title : `${song.title} (add ${song.file})`, song.id));
      $('song').options[$('song').length - 1].disabled = !available;
    },

    // Call when engine state or the phones change. seats: the slots with a phone in them.
    update(engine, seats, ready) {
      const { state, players, mode } = engine, duo = players.length > 1, both = seats.length > 1;
      const busy = state !== 'idle' && state !== 'done', menu = state === 'idle' && seats.length > 0;
      $('status').innerHTML = seats.length ? seats.map((s) => `<b style="color:${PLAYERS[s].color}">${PLAYERS[s].name}</b>`).join(' ') + ' connected' : 'Waiting for phone…';
      $('pair').classList.toggle('mini', seats.length > 0 || state !== 'idle');
      $('pair').classList.toggle('invite', menu && !both); // the code stays up for the second player
      $('menu').hidden = !menu;
      $('modes').hidden = !both;
      $('solo').hidden = both;
      for (const b of modes) b.setAttribute('aria-pressed', b.dataset.mode === engine.duoMode);
      $('nofail').checked = engine.noFail;
      $('calib').hidden = state !== 'calibrating';
      $('start').textContent = !ready ? 'Loading…' : 'Start';
      $('start').disabled = !ready;
      $('hud').hidden = state !== 'playing' && state !== 'loading';
      $('hud').classList.toggle('warming', state === 'loading'); // painted early and unseen, so sliding in costs nothing
      if (busy) document.body.dataset.mode = mode; // styles the gauges: solo, coop, faceoff
      sets.forEach((set, seat) => {
        const i = players.findIndex((p) => p.seat === seat);
        set.gauges.hidden = i < 0;
        if (i < 0) return;
        set.gauges.dataset.side = duo ? ['left', 'right'][i] : 'alone';
        set.gauges.querySelector('.tag').textContent = `${set.name} ${duo && !seats.includes(seat) ? 'reconnecting…' : PART_NAMES[players[i].part]}`;
        set.popups.place(duo ? SIDE_BY_SIDE[i] : ALONE);
      });
      band.root.hidden = mode !== 'coop';
      const stopped = engine.paused && !engine.resumeIn;
      $('pause').hidden = state !== 'playing' || stopped;
      $('paused').hidden = !stopped;
      $('note').textContent = noticeText(engine);
      if (state === 'calibrating') {
        const { calibration } = engine, again = calibration.filter((c) => c.retry).map((c) => PLAYERS[c.seat].name).join(' and ');
        const many = calibration.length > 1;
        $('calib-text').textContent = again
          ? `${many ? `${again}: those` : 'Those'} taps were too uneven, try again. Strum on every click.`
          : `Listen to ${LISTEN} clicks, then ${many ? 'both ' : ''}strum on every click, ${TAPS} times.`;
        sets.forEach(({ dots }, seat) => {
          const mine = calibration.find((c) => c.seat === seat);
          dots.hidden = !mine;
          dots.firstChild.hidden = !many && !duo;
          [...dots.querySelectorAll('i')].forEach((d, i) => d.classList.toggle('on', i < (mine?.taps ?? 0)));
        });
      }
    },

    results: (judged, seat) => sets[seat].popups.results(judged),
    clear() { for (const { popups } of sets) popups.clear(); },

    // Call every frame.
    draw(f) {
      countdown(f);
      if (!f.game || f.state !== 'playing') return;
      slide(f);
      for (const { seat, game } of f.players) {
        const mine = { ...f, game };
        sets[seat].draw(mine);
        sets[seat].popups.draw(mine);
      }
      if (!band.root.hidden) band.draw(f);
    },
  };
}
