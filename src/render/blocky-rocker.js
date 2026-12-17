// Code-only low-poly rocker. No downloads, no textures. The joints carry Mixamo's bone names, so the microphone
// and the drumming code work on it too (band-props.js, band-drummer.js).
// Usage: const rk = createBlockyRocker(THREE, scene); rk.group.position.set(x,0,z);
// each frame: rk.update(dt, beatPhase /*0..1 within the beat*/, intensity /*0..1*/, play /*0 = standing still, 1 = playing*/)
// opts: colours, height in metres, guitar: false for empty hands
export function createBlockyRocker(THREE, scene, opts = {}) {
  const C = { skin: 0xe0b08a, hair: 0x111111, jacket: 0x161616, zip: 0x9a9a9a, tee: 0x5a5a5a, jeans: 0x1d1f26, boots: 0x0b0b0b, guitar: 0xc0182a, ...opts };
  const K = (opts.height ?? 1.8) / 2.07, withGuitar = opts.guitar !== false;
  const mat = (c, r = 0.7, m = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, flatShading: true });
  const M = { skin: mat(C.skin, 0.8), hair: mat(C.hair, 0.9), jacket: mat(C.jacket, 0.35, 0.1), zip: mat(C.zip, 0.3, 0.9), tee: mat(C.tee, 0.9), jeans: mat(C.jeans, 0.85), boots: mat(C.boots, 0.5), guitar: mat(C.guitar, 0.25, 0.2), wood: mat(0x3a2416, 0.6), chrome: mat(0xdddddd, 0.2, 1), black: mat(0x111111, 0.4) };
  const box = (w, h, d, m, x = 0, y = 0, z = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w * K, h * K, d * K), m); b.position.set(x * K, y * K, z * K); return b; };
  const turned = (parent, mesh) => { parent.add(mesh); return mesh; };
  const pivot = (parent, x, y, z, name = '') => { const p = new THREE.Bone(); p.name = name; p.position.set(x * K, y * K, z * K); parent.add(p); return p; };
  const sideOf = (s) => (s < 0 ? 'Right' : 'Left'); // theirs, they face +Z

  const group = new THREE.Group(); scene.add(group);
  const hips = pivot(group, 0, 1.0, 0, 'Hips');
  // legs: skinny ripped jeans + boots
  const legs = [-1, 1].map((s) => {
    const thigh = pivot(hips, s * 0.1, 0, 0, `${sideOf(s)}UpLeg`);
    thigh.add(box(0.15, 0.46, 0.16, M.jeans, 0, -0.23, 0));
    thigh.add(box(0.1, 0.05, 0.005, M.skin, 0.01 * s, -0.34, 0.082)); // rip at the knee
    const shin = pivot(thigh, 0, -0.46, 0, `${sideOf(s)}Leg`);
    shin.add(box(0.13, 0.42, 0.14, M.jeans, 0, -0.21, 0));
    const foot = pivot(shin, 0, -0.42, 0, `${sideOf(s)}Foot`);
    foot.add(box(0.15, 0.14, 0.26, M.boots, 0, -0.02, 0.04));
    foot.add(box(0.16, 0.03, 0.27, M.black, 0, -0.08, 0.045));
    return { thigh, shin };
  });
  // torso: open leather jacket over grey tee, studded belt
  const spine = pivot(hips, 0, 0.02, 0, 'Spine'), torso = pivot(pivot(spine, 0, 0, 0, 'Spine1'), 0, 0, 0, 'Spine2');
  torso.add(box(0.38, 0.12, 0.22, M.black, 0, 0.02, 0));
  for (let i = -3; i <= 3; i++) torso.add(box(0.02, 0.02, 0.01, M.chrome, i * 0.05, 0.02, 0.112));
  torso.add(box(0.36, 0.56, 0.2, M.tee, 0, 0.35, 0));
  torso.add(box(0.15, 0.58, 0.22, M.jacket, -0.12, 0.36, 0.01));
  torso.add(box(0.15, 0.58, 0.22, M.jacket, 0.12, 0.36, 0.01));
  turned(torso, box(0.07, 0.22, 0.02, M.jacket, -0.07, 0.55, 0.115)).rotation.z = 0.35; // lapels
  turned(torso, box(0.07, 0.22, 0.02, M.jacket, 0.07, 0.55, 0.115)).rotation.z = -0.35;
  torso.add(box(0.006, 0.4, 0.006, M.zip, -0.05, 0.3, 0.123));
  torso.add(box(0.44, 0.1, 0.22, M.jacket, 0, 0.62, 0)); // shoulders
  // head + long hair
  const neck = pivot(torso, 0, 0.67, 0, 'Neck');
  neck.add(box(0.09, 0.08, 0.09, M.skin, 0, 0.04, 0));
  const head = pivot(neck, 0, 0.08, 0, 'Head');
  head.add(box(0.2, 0.24, 0.21, M.skin, 0, 0.12, 0));
  head.add(box(0.15, 0.03, 0.01, M.black, 0, 0.15, 0.107)); // shades
  head.add(box(0.23, 0.08, 0.24, M.hair, 0, 0.26, -0.005)); // top
  turned(head, box(0.24, 0.12, 0.06, M.hair, 0, 0.2, 0.09)).rotation.x = 0.25; // fringe
  const hairBack = pivot(head, 0, 0.24, -0.1);
  hairBack.add(box(0.26, 0.42, 0.06, M.hair, 0, -0.2, 0));
  const hairSides = [-1, 1].map((s) => { const p = pivot(head, s * 0.115, 0.24, 0.01); p.add(box(0.05, 0.38, 0.16, M.hair, 0, -0.18, 0)); return p; });
  // arms: jacket sleeves, skin hands
  const arm = (s) => {
    const sh = pivot(torso, s * 0.24, 0.6, 0, `${sideOf(s)}Arm`);
    sh.add(box(0.11, 0.32, 0.11, M.jacket, 0, -0.16, 0));
    const el = pivot(sh, 0, -0.32, 0, `${sideOf(s)}ForeArm`);
    el.add(box(0.1, 0.28, 0.1, M.jacket, 0, -0.14, 0));
    const hand = pivot(el, 0, -0.28, 0, `${sideOf(s)}Hand`);
    hand.add(box(0.08, 0.1, 0.06, M.skin, 0, -0.05, 0));
    pivot(hand, 0, -0.07, 0, `${sideOf(s)}HandMiddle1`);
    return { sh, el };
  };
  const L = arm(-1), R = arm(1);
  // guitar slung across the body
  const g = pivot(torso, 0.02, 0.2, 0.17);
  g.visible = withGuitar;
  g.rotation.set(0, 0, -0.28);
  g.add(box(0.36, 0.26, 0.05, M.guitar, 0.04, 0, 0));
  g.add(box(0.14, 0.12, 0.05, M.guitar, -0.16, 0.05, 0));
  g.add(box(0.12, 0.2, 0.051, M.black, 0.06, -0.01, 0.002));
  for (const x of [0.02, 0.1]) g.add(box(0.03, 0.12, 0.055, M.chrome, x, 0, 0));
  g.add(box(0.6, 0.05, 0.03, M.wood, -0.48, 0.02, 0.01));
  g.add(box(0.14, 0.07, 0.03, M.black, -0.84, 0.04, 0.01));
  for (let i = 0; i < 6; i++) g.add(box(0.95, 0.002, 0.002, M.chrome, -0.33, -0.005 + i * 0.008, 0.03));
  // base playing pose
  const base = () => {
    legs[0].thigh.rotation.set(0.05, 0, -0.12); legs[1].thigh.rotation.set(-0.1, 0, 0.14);
    if (!withGuitar) { L.sh.rotation.set(-0.1, 0, -0.12); L.el.rotation.set(-0.4, 0, 0); R.sh.rotation.set(-0.1, 0, 0.2); R.el.rotation.set(-0.5, 0, 0); return; }
    L.sh.rotation.set(-0.35, 0, -0.75); L.el.rotation.set(-0.35, 0, -0.35);
    R.sh.rotation.set(-0.35, 0, 0.12); R.el.rotation.set(-1.25, 0.9, 0);
  };
  base();
  let t = 0;
  function update(dt = 1 / 60, phase = (t * 2) % 1, intensity = 0.6, play = 1) {
    t += dt;
    const beat = Math.sin(phase * Math.PI * 2) * play;
    const hit = Math.pow(Math.max(0, Math.cos(phase * Math.PI * 2)), 3) * play;
    base();
    // headbang + body bob
    head.rotation.x = 0.1 + hit * (0.25 + 0.55 * intensity);
    neck.rotation.x = hit * 0.2 * intensity;
    torso.rotation.x = 0.08 + Math.sin(t * 1.6) * 0.015 + hit * 0.12 * intensity;
    hips.position.y = (1.0 - hit * 0.05 * intensity) * K;
    legs.forEach((l, i) => { l.shin.rotation.x = 0.15 + hit * 0.3 * intensity; l.thigh.rotation.x += -hit * 0.15 * intensity; });
    // strumming arm: two strums per beat
    if (withGuitar) R.el.rotation.x = -1.25 + Math.sin(phase * Math.PI * 4) * (0.25 + 0.2 * intensity) * play;
    // fret hand slides on the neck
    if (withGuitar) L.sh.rotation.z = -0.75 + Math.sin(t * 1.3) * 0.08;
    // hair lags behind the head
    hairBack.rotation.x = -hit * 0.5 * intensity + beat * 0.08;
    hairSides.forEach((p, i) => { p.rotation.x = -hit * 0.4 * intensity; p.rotation.z = (i ? 1 : -1) * (0.05 + hit * 0.15 * intensity); });
  }
  return { group, hips, guitar: withGuitar ? g : null, scale: K, update };
}
