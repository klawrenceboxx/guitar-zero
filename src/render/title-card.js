// The song's name over the empty stage during the intro. Makes its own element and takes it away again.
import './title-card.css';

const OUT = 0.5; // seconds the card needs to leave, before f.intro.card ends at -4 s

export function createTitleCard() {
  let root = null;
  const span = (className, text) => Object.assign(document.createElement('span'), { className, textContent: text });

  function open(song) {
    root = document.createElement('div');
    root.id = 'title-card';
    const title = Object.assign(document.createElement('h2'), { ariaLabel: song.title });
    let i = 0;
    for (const word of song.title.split(' ')) { // letters light up one by one, like a sign being switched on
      const w = span('word', '');
      for (const ch of word) { const s = span('letter', ch); s.style.setProperty('--i', i++); s.ariaHidden = 'true'; w.append(s); }
      title.append(w);
    }
    root.style.setProperty('--long', Math.max(1, Math.max(...song.title.split(' ').map((w) => w.length), song.title.length / 1.6) / 8));
    root.append(span('tag', 'On stage now'), title);
    if (song.credit) root.append(span('credit', song.credit));
    document.body.append(root);
  }

  return {
    update(f) {
      if (f.intro?.card && f.song) {
        if (!root) open(f.song);
        root.classList.toggle('leaving', f.t > -4 - OUT);
      } else if (root) { root.remove(); root = null; }
    },
  };
}
