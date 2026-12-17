// Guitar mode lock: blocks scrolling, zoom, menus, the back gesture and leaving the page.
// A web page can't block the home swipe, hence the tip on the phone.
const HOLD = 1500; // ms on the padlock to unlock, same as the ring in controller.css

const BLOCKED = ['touchstart', 'touchmove', 'gesturestart', 'gesturechange', 'gestureend', 'contextmenu', 'selectstart', 'dragstart', 'dblclick', 'wheel'];

// padlock: the button element. onChange(locked), onExit(): went back while unlocked, onHint(): short press while locked.
export function createLock({ padlock, onChange, onExit, onHint }) {
  let inside = false; // in guitar mode
  let locked = false;

  const confirmLeave = (e) => { e.preventDefault(); e.returnValue = true; };
  function set(value) {
    locked = value;
    // Only listening while locked, so an unlocked page closes without a question
    (locked ? addEventListener : removeEventListener)('beforeunload', confirmLeave);
    onChange(locked);
  }

  // Buttons (.ui) need their touchstart to get a click. Pointer events arrive either way.
  const block = (e) => { if (locked && e.cancelable && !(e.type === 'touchstart' && e.target.closest?.('.ui'))) e.preventDefault(); };
  for (const type of BLOCKED) document.addEventListener(type, block, { passive: false });

  // Back lands on the history entry below ours: while locked, put ours straight back on top
  addEventListener('popstate', () => {
    if (!inside) return;
    if (locked) return history.pushState({ guitar: true }, '');
    inside = false;
    onExit();
  });

  // A long press opens the padlock, a tap closes it again
  let timer = 0;
  const release = () => { clearTimeout(timer); timer = 0; padlock.classList.remove('holding'); };
  padlock.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (!locked) return set(true);
    release();
    padlock.setPointerCapture(e.pointerId);
    padlock.classList.add('holding');
    timer = setTimeout(() => { release(); set(false); }, HOLD);
  });
  padlock.addEventListener('pointermove', (e) => {
    if (!timer) return;
    const r = padlock.getBoundingClientRect(), slack = 20;
    if (e.clientX < r.left - slack || e.clientX > r.right + slack || e.clientY < r.top - slack || e.clientY > r.bottom + slack) release();
  });
  padlock.addEventListener('pointerup', () => { if (timer) onHint(); release(); });
  for (const type of ['pointercancel', 'lostpointercapture']) padlock.addEventListener(type, release);

  return {
    get locked() { return locked; },
    get inside() { return inside; },
    enter() { inside = true; history.pushState({ guitar: true }, ''); set(true); },
  };
}
