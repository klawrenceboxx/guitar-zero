// Phones as a controller, seen from the screen: hosts the room and turns relay messages into input.
// Every phone has a seat, 0 (P1) or 1 (P2), see server/index.js.
import { connect } from '../net.js';

const KEY = 'gh-room'; // kept for this tab, so a refresh or a dropped connection gets the same room back

// onRoom({ code, joinUrl }), onPhones(seats taken, seat that just left or null), onFret(lane, down, seat), onStrum(seat),
// onBoost(seat), onAgain(): "Play again" on a phone's results
export function connectPhones({ onRoom, onPhones, onFret, onStrum, onBoost, onAgain }) {
  const last = [{}, {}]; // what each phone was told: { role, summary, boost }, to catch up when it comes back
  const net = connect((msg) => {
    const seat = msg.player;
    if (msg.t === 'room') { sessionStorage.setItem(KEY, msg.code); onRoom(msg); }
    if (msg.t === 'controller-joined') {
      last[seat].boost = '';
      onPhones(msg.seats, null); // may change the roles, so first
      net.send({ ...last[seat].role, t: 'role', to: seat });
      net.send({ t: 'summary', to: seat, summary: last[seat].summary ?? null });
    }
    if (msg.t === 'controller-left') onPhones(msg.seats, seat);
    if (msg.t === 'fret') onFret(msg.lane, msg.down, seat);
    if (msg.t === 'strum') onStrum(seat);
    if (msg.t === 'boost') onBoost(seat);
    if (msg.t === 'again' && last[seat].summary) onAgain();
  }, {
    onOpen: () => net.send({ t: 'host', code: sessionStorage.getItem(KEY) }),
    onClose: () => { for (const seat of [0, 1]) onPhones([], seat); },
  });
  return {
    // What this phone plays: { part } in a two-player mode, {} alone. Only sent when it changes.
    sendRole(seat, role) {
      if (JSON.stringify(role) === JSON.stringify(last[seat].role)) return;
      last[seat].role = role;
      net.send({ ...role, t: 'role', to: seat });
    },
    // What the phone shows after a song (summarize() in render/results.js), null takes it away again.
    sendSummary(seat, summary) { last[seat].summary = summary; net.send({ t: 'summary', to: seat, summary }); },
    sendResults: (seat, results) => net.send({ t: 'result', to: seat, results }),
    // Safe to call every frame with game.boost: tells the phone when boost is ready or running.
    sendBoost(seat, boost) {
      const ready = !!boost && !boost.active && boost.meter >= 0.5 - 1e-6, active = !!boost?.active, key = `${ready} ${active}`;
      if (key === last[seat].boost) return;
      last[seat].boost = key;
      net.send({ t: 'boost', to: seat, ready, active });
    },
  };
}
