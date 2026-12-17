// The results on the phone: a concert ticket lying over the guitar, readable in the way it is held.
// "Play again" is the stub at the strum end. summary = what summarize() in render/results.js made.
import { PLAYERS } from './players.js';
import { STAR } from './render/results-star.js';

const GUARD = 1000; // ms. The player may still be strumming when the ticket comes up.
const PATIENCE = 4000; // ms until the button can be pressed again when nothing happened

// root: the element to fill. onAgain(): play the same song again.
export function createTicket(root, { onAgain }) {
  let shown = ''; // the summary on screen, as text
  let readyAt = Infinity, pressedAt = 0, timer = 0;
  const button = document.createElement('button');
  button.addEventListener('pointerdown', () => { pressedAt = performance.now(); });
  button.addEventListener('click', () => {
    if (pressedAt < readyAt) return; // the finger came down too early
    arm(PATIENCE, 'Starting…');
    onAgain();
  });

  function arm(wait, label) {
    readyAt = performance.now() + wait;
    button.textContent = label;
    button.classList.add('wait');
    clearTimeout(timer);
    timer = setTimeout(() => { button.classList.remove('wait'); button.textContent = 'Play again'; }, wait);
  }
  const el = (tag, className, text = '') => Object.assign(document.createElement(tag), { className, textContent: text });

  return {
    // null takes the ticket away. The same summary again (another phone joined) changes nothing.
    show(summary) {
      const text = summary ? JSON.stringify(summary) : '';
      if (text === shown) return;
      shown = text;
      root.hidden = !summary;
      if (!summary) { clearTimeout(timer); readyAt = Infinity; return; }

      const { duo, title, failed, stars, percent, score, maxCombo, perfect, good, miss } = summary;
      const main = el('div', 'main');
      const name = el('h2', '', title);
      name.style.setProperty('--fit', Math.max(0.5, Math.min(1, 15 / title.length))); // long titles get two smaller lines
      const row = el('p', 'stars');
      row.setAttribute('aria-label', failed ? 'Song failed' : `${stars} of 5 stars`);
      if (failed) row.append(el('b', 'cancelled', 'Cancelled'));
      else row.innerHTML = [1, 2, 3, 4, 5].map((i) => `<svg viewBox="-2 -2 104 104" class="${i <= stars ? 'won' : ''}"><path d="${STAR}"/></svg>`).join('');
      const total = el('p', 'total'), digits = el('b', '', score.toLocaleString('en-US'));
      digits.style.setProperty('--fit', Math.min(1, 7 / digits.textContent.length));
      total.append(digits, el('span', '', `${percent}% hit`));
      const rest = el('p', 'rest');
      for (const [n, label] of [[maxCombo, 'streak'], [perfect, 'perfect'], [good, 'good'], [miss, 'miss']]) {
        const item = el('span', '');
        item.append(el('b', '', n), ` ${label}`);
        rest.append(item);
      }
      if (duo) { // two players: who this is and how it ended
        const who = el('p', 'who');
        who.append(el('b', '', `${PLAYERS[summary.seat].name} ${duo.part}`), el('span', duo.won ? 'won' : '', duo.verdict));
        main.classList.add('duo');
        main.append(who);
      }
      main.append(name, row, total, rest);
      const ticket = el('div', `ticket ${failed ? 'off' : stars === 5 ? 'gold' : ''}`);
      ticket.append(main, button);
      root.replaceChildren(ticket);
      arm(GUARD, 'Play again');
    },
  };
}
