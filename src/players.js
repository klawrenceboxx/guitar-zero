// The two player slots and the two-player modes. No DOM. Used by the screen and the phone.
// A colour of their own: none of the lane colours, and not the ice blue of boost.
export const PLAYERS = [
  { name: 'P1', color: '#ff8a1f' },
  { name: 'P2', color: '#b65cff' },
];
export const MODES = {
  coop: { title: 'Co-op', text: 'P1 lead, P2 bass. One band, one score.', parts: ['lead', 'bass'] },
  faceoff: { title: 'Face-off', text: 'Same notes. Highest score wins.', parts: ['lead', 'lead'] },
};
export const partsOf = (mode) => MODES[mode]?.parts ?? ['lead'];
export const PART_NAMES = { lead: 'Lead', bass: 'Bass' };

const SAME_MOMENT = 0.08; // seconds. Two players this close together are one moment for the camera.

// What the stage sees: one game for both players. The same object for a whole run, it reads the two games live.
export function combineGames(games) {
  if (games.length === 1) return games[0];
  const [a, b] = games, notes = [...a.notes, ...b.notes].sort((x, y) => x.time - y.time);
  let last = -Infinity;
  return {
    notes: notes.filter((n) => n.time - last > SAME_MOMENT && ((last = n.time), true)),
    get score() { return a.score + b.score; },
    get combo() { return Math.floor((a.combo + b.combo) / 2); },
    get rock() { return (a.rock + b.rock) / 2; }, // in co-op both are the same meter
    boost: {
      get active() { return a.boost.active || b.boost.active; },
      get meter() { return Math.max(a.boost.meter, b.boost.meter); },
    },
  };
}
