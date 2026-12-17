// Who is in the band. The game loads public/models/glb/<id>.glb for everyone listed in public/models/glb/index.json
// and for the rest a stand-in: the guitarist's mesh in another outfit, or without that file a blocky character made in
// code (`blocky`: its colours, see blocky-rocker.js). To add someone: put the Mixamo FBX files
// named under `source` in public/models and run `npm run models`. It writes the .glb and the list, nothing else to do.
// Sizes, positions, beats per loop: edit the entry here.
import { restyleRocker } from './rocker.js';
import { createMicProp, createSticksProp } from './band-props.js';
import { dressSinger, dressDrummer } from './band-costume.js';
import { createDrumming } from './band-drummer.js';
import { MARKS } from './stage-layout.js';

const filesOf = (id, clips) => ({ mesh: `${id}-idle.fbx`, clips: Object.fromEntries(clips.map((c) => [c, `${id}-${c}.fbx`])) });

export const BAND = [
  {
    id: 'guitarist',
    source: filesOf('guitarist', ['idle', 'play', 'headbang']),
    blocky: {},
    position: MARKS.guitarist, height: 1.8, facing: 0.35, // metres, and radians (0 faces the audience)
    // beats: how many beats one loop lasts. offset: where in the loop the first beat falls (0-1).
    // wander: how much of the clip's walking around is kept (0-1). clip: its name in the file, if it isn't the key.
    clips: { idle: {}, play: { beats: 14, wander: 0.5 }, headbang: { beats: 4, offset: 0.115 } },
    arms: 'play', // the arms always come from this clip, so the hands stay on the guitar. null = each clip's own arms
    restyle: restyleRocker, restyleOptions: {}, // restyle: null = the model as it is, without guitar and long hair
    guitarOut: 0.035, // metres the guitar sits further from the belly than the costume puts it
    look: {}, // optional material overrides: { roughness, tint }
    props: null,
  },
  {
    id: 'singer',
    source: filesOf('singer', ['idle', 'sing', 'headbang']),
    blocky: { guitar: false, hair: 0xd8cfc0, jacket: 0x3a1030, tee: 0x111114, jeans: 0x141417 },
    position: MARKS.singer, height: 1.8, facing: -0.2,
    clips: { idle: {}, play: { clip: 'sing', beats: 28, wander: 0.25 }, headbang: { beats: 4, offset: 0.115 } },
    arms: null, // the mic hand is held at the mouth in every clip, see createMicProp
    restyle: null,
    look: { tint: 0x9a9aa4, roughness: 0.8 }, // darker, for whatever gets downloaded
    props: createMicProp,
    standIn: { dress: dressSinger },
  },
  {
    id: 'drummer',
    source: filesOf('drummer', ['idle', 'play']),
    blocky: { guitar: false, hair: 0x5a1a12, jacket: 0x10243a, tee: 0x8a8a90, jeans: 0x17171b },
    position: MARKS.drummer, height: 1.8, facing: 0,
    clips: { idle: {}, play: { beats: 8, wander: 0 } }, // no headbang of its own: keeps playing
    arms: null, restyle: null,
    look: { tint: 0x9a9aa4, roughness: 0.8 },
    props: createSticksProp,
    standIn: { dress: dressDrummer, drive: createDrumming }, // the stand-in has no clip, code plays the drums
  },
];
export const STAND_IN = { model: 'guitarist', clips: 'placeholder-clips' }; // files the stand-ins are made from. The singer's also needs the clips, a .glb with a "sing" clip for the same skeleton

export const BEHAVIOUR = {
  headbangCombo: 20,
  redBelow: 1 / 3, redUntil: 0.38, // rock meter, two levels so a value on the edge doesn't flicker
  startAt: -0.6, // song seconds, so the band starts during the countdown
  minHold: { idle: 0.6, play: 0.8, headbang: 2 }, // s a clip plays before the next crossfade, going to idle never waits
  speedRange: [0.72, 1.45], // clip speed. Outside it the clip follows every second beat, or every half beat.
};
