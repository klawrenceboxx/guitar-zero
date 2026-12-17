// The band: loads each character in band-config.js (or builds a blocky one when there is no file), loops its clips in time with the song and crossfades between them.
import * as THREE from 'three';
import { clone as cloneRig } from 'three/addons/utils/SkeletonUtils.js';
import { BAND, BEHAVIOUR, STAND_IN } from './band-config.js';
import { createLoader } from './stage-props.js';
import { createBlockyMember } from './band-blocky.js';

const FADE = 0.45; // s
const FOLLOWS = { guitarist: 0, drummer: 1 }; // two players: whose streak each one plays to, the others go by both
const ARM = /(Shoulder|Arm|Hand\w*)\.quaternion$/;
const wrap = (x) => x - Math.floor(x);

// Standard Mixamo clips walk around. Centres the hips on the mark and scales the walking down to `wander`.
function keepOnMark(clip, wander) {
  const track = clip.tracks.find((t) => /Hips\.position$/.test(t.name));
  if (!track) return;
  const v = track.values, n = v.length / 3;
  for (const axis of [0, 2]) {
    let mean = 0;
    for (let i = axis; i < v.length; i += 3) mean += v[i] / n;
    for (let i = axis; i < v.length; i += 3) v[i] = (v[i] - mean) * wander;
  }
}

function prepareMaterials(model, look) {
  model.traverse((o) => {
    if (!o.isMesh) return;
    o.frustumCulled = false; // its bounds are those of the rest pose
    for (const m of [].concat(o.material)) {
      // hair cards: cut out instead of blended, so they need no sorting
      if (m.transparent && /hair/i.test(m.name)) { m.transparent = false; m.alphaToCoverage = true; m.alphaTest = 0.2; m.depthWrite = true; }
      if (look.roughness) m.roughness = look.roughness;
      if (look.tint) m.color.setHex(look.tint);
    }
  });
}

// Costumes set Phong's shininess, these materials have roughness.
function toRoughness(model) {
  model.traverse((o) => { for (const m of o.isMesh ? [].concat(o.material) : []) if (m.shininess && m.isMeshStandardMaterial) m.roughness = 1 - Math.min(0.6, m.shininess / 140); });
}

// Own file or stand-in → { model, animations, standIn }, or null when neither file is there. Stand-ins share the guitarist's mesh and textures.
async function loadModel(config, files, load) {
  if (files.includes(config.id)) {
    try {
      const g = await load(config.id);
      return { model: cloneRig(g.scene), animations: g.animations };
    } catch (err) {
      if (!config.standIn) throw err;
      console.error(`${config.id}.glb failed, using the stand-in:`, err);
    }
  }
  if (!config.standIn || !files.includes(STAND_IN.model) || (!config.standIn.drive && !files.includes(STAND_IN.clips))) return null;
  const [g, extra] = await Promise.all([load(STAND_IN.model), config.standIn.drive ? null : load(STAND_IN.clips)]);
  return { model: cloneRig(g.scene), animations: [...g.animations, ...extra?.animations ?? []], standIn: config.standIn };
}

async function loadMember(config, stage, files, load) {
  const found = await loadModel(config, files, load);
  if (!found) return createBlockyMember(config, stage);
  const { scene } = stage, { model, animations, standIn } = found, root = new THREE.Group();
  root.name = config.id;
  root.add(model);
  root.position.fromArray(config.position);
  root.rotation.y = config.facing;
  root.updateMatrixWorld(true);
  prepareMaterials(model, standIn ? {} : config.look ?? {});

  const mixer = new THREE.AnimationMixer(model), clips = {}, actions = {};
  let restyle = null, drive = null;
  if (standIn) {
    restyle = standIn.dress(model, THREE);
    drive = standIn.drive?.(model, root) ?? null;
  }
  if (!drive) for (const [name, timing] of Object.entries(config.clips)) {
    const wanted = timing.clip ?? name, source = animations.find((a) => a.name === wanted);
    if (!source) { console.warn(`${config.id} has no "${wanted}" clip`); continue; }
    const clip = source.clone(); // the stand-ins use the same ones
    clip.tracks = clip.tracks.filter((t) => t.name.endsWith('.quaternion') || /Hips\.position$/.test(t.name)); // the rest never changes
    keepOnMark(clip, timing.wander ?? 1);
    clips[name] = clip;
  }
  if (!drive && !Object.keys(clips).length) throw new Error(`${config.id}.glb has no animation`);
  // Optional arms layer: one clip drives the arms all the time, the others only the rest of the body.
  let arms = null;
  if (clips[config.arms]) {
    const clip = clips[config.arms].clone();
    clip.name = 'arms';
    clip.tracks = clip.tracks.filter((t) => ARM.test(t.name));
    for (const c of Object.values(clips)) c.tracks = c.tracks.filter((t) => !ARM.test(t.name));
    arms = mixer.clipAction(clip).play();
  }
  for (const name in clips) actions[name] = mixer.clipAction(clips[name]);

  scene.add(root);
  if (config.restyle && !standIn) {
    // an unusual rig (other bone names) costs the costume, not the character
    try { restyle = config.restyle(model, THREE, scene, config.restyleOptions); toRoughness(model); } catch (err) { console.error(`Restyling ${config.id} failed:`, err); }
  }
  return createMember(config, root, mixer, actions, arms, restyle, drive, config.props?.({ THREE, scene, root, stage, drive }) ?? null);
}

// drive: code that moves the body instead of clips, see band-drummer.js
function createMember(config, root, mixer, actions, arms, restyle, drive, props) {
  const fold = {}; // per clip: its speed relative to the song, 1, 1/2, 2...
  let current = null, since = 0; // name of the clip, seconds since it started
  let bpm = 120, beat = 0, busy = 0; // busy: 0 = arms at rest, 1 = playing

  // Speed at which the clip's beats fall on the song's. A fast (or double-time) song gets every second beat.
  function speedOf(name) {
    const natural = actions[name].getClip().duration * bpm / (config.clips[name].beats * 60), [slow, fast] = BEHAVIOUR.speedRange;
    let f = fold[name] ?? 1;
    if (!fold[name] || natural * f > fast * 1.08 || natural * f < slow * 0.92) {
      f = 1;
      while (natural * f > fast) f /= 2;
      while (natural * f < slow) f *= 2;
      fold[name] = f;
    }
    return natural * f;
  }
  // Where in its loop (0-1) the clip should be now.
  const placeOf = (name) => wrap(beat * (fold[name] ?? 1) / config.clips[name].beats + (config.clips[name].offset ?? 0));
  // The speed, nudged by up to 12% so the clip's beat lands on the song's.
  function inTime(action, name) {
    const speed = speedOf(name);
    let error = placeOf(name) - action.time / action.getClip().duration;
    error -= Math.round(error);
    return speed * (1 + Math.max(-0.12, Math.min(0.12, error * 1.5)));
  }

  function go(name) {
    if (drive) { current = name; since = 0; return; }
    if (!actions[name]) name = actions.play ? 'play' : Object.keys(actions)[0];
    if (name === current) return;
    const next = actions[name], previous = actions[current];
    next.reset().play();
    if (config.clips[name].beats) { speedOf(name); next.time = placeOf(name) * next.getClip().duration; }
    if (previous) next.crossFadeFrom(previous, FADE, false);
    current = name; since = 0;
  }

  let hips = null;
  root.traverse((o) => { if (!hips && o.isBone && o.name.endsWith('Hips')) hips = o; });
  go('idle');

  return {
    id: config.id, root, hips, mixer, actions, restyle,
    get current() { return current; },
    update(dt, wanted, songBpm, songBeat) {
      since += dt; bpm = songBpm; beat = songBeat;
      if (wanted !== current && since > (wanted === 'idle' ? FADE : BEHAVIOUR.minHold[current] ?? FADE)) go(wanted);
      drive?.update(dt, current, songBeat, songBpm);
      for (const name in actions) if (config.clips[name].beats && actions[name].isRunning()) actions[name].timeScale = inTime(actions[name], name);
      if (arms) {
        busy += ((current === 'idle' ? 0 : 1) - busy) * Math.min(1, dt * 4);
        arms.timeScale = 0.06 + busy * (inTime(arms, config.arms) - 0.06);
      }
      if (!drive) mixer.update(dt);
      root.updateMatrixWorld(true);
      restyle?.update(dt);
      if (config.guitarOut) restyle?.guitar?.translateZ(config.guitarOut);
      props?.update(dt, current);
    },
  };
}

// props: what loadProps() returned, for the microphone
export function createBand(scene, props) {
  const loader = createLoader(), members = [], cache = new Map(), stage = { scene, mic: props?.mic ?? null };
  const load = (name) => { if (!cache.has(name)) cache.set(name, loader.loadAsync(`/models/glb/${name}.glb`)); return cache.get(name); };
  const frustum = new THREE.Frustum(), view = new THREE.Matrix4(), ball = new THREE.Sphere(new THREE.Vector3(), 1.35);
  let red = false, bpm = 120;

  // One character failing to load leaves the rest of the stage standing.
  const ready = fetch('/models/glb/index.json').then((r) => r.json()).catch(() => [])
    .then((files) => Promise.all(BAND.map((config) => loadMember(config, stage, files, load).catch((err) => { console.error(`Could not load ${config.id}, using the blocky one:`, err); return createBlockyMember(config, stage); }))))
    .then((list) => { members.push(...list.filter(Boolean)); });
  const show = (m, on) => { m.root.visible = on; if (m.restyle?.guitar) m.restyle.guitar.visible = on; };

  return {
    ready, members,
    get red() { return red; },
    // Characters outside the picture aren't drawn: skinned meshes can't tell by themselves.
    cull(camera) {
      frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      for (const m of members) { ball.center.copy(m.root.position); ball.center.y += 0.95; show(m, frustum.intersectsSphere(ball)); }
    },
    showAll() { for (const m of members) show(m, true); },
    update(f) {
      const live = f.playing && !!f.game && f.t > BEHAVIOUR.startAt;
      if (!live) red = false;
      else if (f.game.rock < BEHAVIOUR.redBelow) red = true;
      else if (f.game.rock > BEHAVIOUR.redUntil) red = false;
      bpm += (f.beat.bpm - bpm) * Math.min(1, f.dt * 1.5); // tracked beats jitter
      for (const m of members) {
        const { boost, combo } = live && (f.players.length > 1 ? f.players[FOLLOWS[m.id]]?.game ?? f.game : f.game);
        const wanted = !live || red ? 'idle' : boost.active || combo >= BEHAVIOUR.headbangCombo ? 'headbang' : 'play';
        m.update(f.dt, wanted, bpm, f.beat.index + f.beat.phase);
      }
    },
  };
}
