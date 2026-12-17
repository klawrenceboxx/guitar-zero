// Keyboard as a controller: A S D F = frets, Space = strum, Shift = boost, Enter = start, P = pause, Esc = stop.
const KEYS = 'asdf';
const laneOf = (e) => (e.key?.length === 1 ? KEYS.indexOf(e.key.toLowerCase()) : -1);

// onFret(lane, down), onStrum(), onBoost(), onStart(), onPause(), onCancel(), onRelease() when the window loses focus
export function listenKeyboard({ onFret, onStrum, onBoost, onStart, onPause, onCancel, onRelease }) {
  addEventListener('keydown', (e) => {
    if (e.code === 'Space') e.preventDefault();
    if (e.repeat) return;
    const lane = laneOf(e);
    if (lane > -1) onFret(lane, true);
    if (e.code === 'Space') onStrum();
    if (e.key === 'Shift') onBoost();
    if (e.code === 'Enter') { e.preventDefault(); onStart(); }
    if (e.code === 'KeyP') onPause();
    if (e.code === 'Escape') onCancel();
  });
  addEventListener('keyup', (e) => {
    if (e.code === 'Space') e.preventDefault();
    const lane = laneOf(e);
    if (lane > -1) onFret(lane, false);
  });
  addEventListener('blur', onRelease);
}
