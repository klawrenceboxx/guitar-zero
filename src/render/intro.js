// The seconds before song time 0. First play of a song: title card over the empty stage, then the highway
// rises in, then 3-2-1. Replays skip the card. Returns { card, cardTime (s into it), highway (0-1) }.
export const FULL = 8, SHORT = 3; // seconds of intro, chosen by the engine (engine.intro)
const RISE = { from: -4, length: 1.2 }; // the highway comes up here in a full intro

export function introAt(playing, t, length) {
  if (!playing || t >= 0) return { card: false, cardTime: 0, highway: 1 };
  const from = length > SHORT ? RISE.from : -length;
  const x = Math.min(1, Math.max(0, (t - from) / (length > SHORT ? RISE.length : 0.5)));
  return { card: t < from, cardTime: t + length, highway: 1 - (1 - x) ** 3 };
}
