// Guitar skins: loads public/skins/skins.json, remembers the choice, fills the picker.
const KEY = 'gh-skin';
const DIR = '/skins/';

// Used until skins.json is in, or if it never arrives
const FALLBACK = {
  width: 2400,
  height: 1080,
  skins: [{
    id: '',
    pockets: [0.16, 0.323, 0.485, 0.647].map((x) => [x, 0.35, 0.086, 0.31]),
    strum: [0.865, 0.268, 0.052, 0.47],
    strings: { end: 0.873, y: [[0.323, 0.31], [0.44, 0.439], [0.559, 0.566], [0.68, 0.696]] },
  }],
};

const saved = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
const save = (id) => { try { localStorage.setItem(KEY, id); } catch {} };

// lists: the elements that each get a button per skin. onChange({ skin, url, imageWidth, imageHeight }): another skin is on.
export async function loadSkins({ lists, onChange }) {
  const use = (data, skin) => onChange({ skin, url: skin.file && DIR + skin.file, imageWidth: data.width, imageHeight: data.height });
  use(FALLBACK, FALLBACK.skins[0]);
  let data;
  try {
    data = await (await fetch(`${DIR}skins.json`, { cache: 'no-cache' })).json();
  } catch (err) {
    return console.error('No skins:', err);
  }

  function choose(skin) {
    for (const b of lists.flatMap((list) => [...list.children])) b.classList.toggle('on', b.dataset.id === skin.id);
    use(data, skin);
  }
  for (const list of lists) list.replaceChildren(...data.skins.map((skin) => {
    const b = document.createElement('button');
    const img = new Image();
    Object.assign(img, { src: DIR + skin.thumb, alt: '', draggable: false });
    b.dataset.id = skin.id;
    b.append(img, skin.title);
    b.addEventListener('click', () => { save(skin.id); choose(skin); });
    return b;
  }));
  choose(data.skins.find((s) => s.id === saved()) ?? data.skins[0]);
}
