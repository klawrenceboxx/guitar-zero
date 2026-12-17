# Guitar Zero

A Guitar Hero-style game where your phone is the guitar.

![Gameplay: notes scroll towards you while the band plays](docs/gameplay.gif)

The laptop shows the stage, the phone becomes the guitar: four frets, a strum bar, and tilt for boost. Two phones can play together, co-op (lead and bass) or face-off.

![The phone as a guitar: four coloured frets and a strum bar](docs/phone.jpg)

## Play in 3 steps

You need [Node.js](https://nodejs.org) 22 or newer, a computer and a phone on the same Wi-Fi.

1. `npm install`
2. `npm run dev`
3. Open **https://localhost:5173** on the computer and scan the QR code with your phone.

On the phone, tap **Guitar mode** and turn it sideways, with the frets at the camera end. On the computer, press **Start**. The first start asks you to strum along with 8 clicks, so the timing fits your phone and speakers.

No phone at hand? On the computer, `A S D F` are the frets, `Space` strums, `Shift` is boost, `Enter` starts, `P` pauses and `Esc` stops.

## The "not secure" warning

You'll see it once on the computer and once on each phone. Phones only share tilt data with https pages, so the game makes its own certificate, and browsers don't know who made it. Everything stays on your own network.

- **Chrome and Android:** Advanced → Proceed to ... (unsafe)
- **iPhone (Safari):** Show Details → visit this website → Visit Website

It can come back when the certificate is renewed or the computer gets another address. Use `https://`, plain `http://` doesn't answer.

## Controls

| On the phone | What it does |
|---|---|
| Hold frets + strum | Hold the colours of the note, then tap or swipe the strum bar as it crosses the rings. Keep holding for long notes. |
| Tilt the neck up, quickly | Boost: doubles your multiplier. Ready from half a meter, the glowing notes fill it. |
| Hold the padlock for 1.5 s | Unlocks the page, so you can leave or change guitar (the gear). Tap it to lock again. |
| Tap the headstock three times | Debug readout for the tilt sensor |

Leave the phone's own portrait / rotation lock on. A web page can't block the home swipe: use Screen pinning (Android) or Guided Access (iPhone) for that.

## The phone can't reach the computer

- Both must be on the **same Wi-Fi**. Guest networks often keep devices apart.
- Turn off any **VPN**, on both.
- **Windows:** set the Wi-Fi network to **Private** (Settings → Network & internet → Wi-Fi → your network), and allow Node.js on private networks when the firewall asks.
- **The QR code shows the wrong address?** Find the computer's Wi-Fi address (`ipconfig` on Windows, `ifconfig` or `ip a` elsewhere) and pass it on:
  - PowerShell: `$env:PUBLIC_HOST="192.168.1.23"; npm run dev`
  - macOS / Linux: `PUBLIC_HOST=192.168.1.23 npm run dev`
- **Still nothing?** Skip the router: turn on the Windows **Mobile hotspot**, connect the phone to it, and use `PUBLIC_HOST` with the hotspot's address, usually `192.168.137.1`.

## Add your own songs

Bring your own music: none is included apart from the demo track. Use files you own.

1. Put the file at `public/songs/my-song.mp3`. For more songs, add a line to `public/songs/songs.json`.
2. `npm run stems my-song` splits it into guitar, bass, drums, vocals, piano and the rest, with [demucs](https://github.com/adefossez/demucs). It takes a few minutes a song.
3. `npm run chart my-song` finds the beat and writes the notes for lead and bass.
4. Refresh the game.

This needs **Python 3.9 to 3.12**. The first run installs demucs into a `.venv` folder inside the project (about 1.4 GB), nothing system-wide. With stems, a missed note also dips that instrument in the mix.

Without Python you get a generic pattern instead of the real notes: `npm run chart my-song 128 0.35`, with the BPM and the time of the first beat in seconds.

## Optional: Mixamo characters

Out of the box the band is blocky and made in code. You can swap in animated characters from [Mixamo](https://www.mixamo.com) (free, needs an Adobe account). They aren't in this repo because the terms don't allow sharing the raw files.

Pick a character for each role, then download these clips into `public/models/` under these names:

| Role | File | Animation to search for |
|---|---|---|
| Guitarist | `guitarist-idle.fbx` | a standing idle |
| | `guitarist-play.fbx` | guitar playing |
| | `guitarist-headbang.fbx` | headbanging |
| Singer | `singer-idle.fbx` | a standing idle |
| | `singer-sing.fbx` | singing |
| | `singer-headbang.fbx` | headbanging |
| Drummer | `drummer-idle.fbx` | a seated idle |
| | `drummer-play.fbx` | playing drums |

Download settings: **FBX Binary, 30 fps, With Skin**.

Then run `npm run models` (needs Google Chrome) and refresh. It converts every role whose files are all there, or one with `npm run models singer`. The long hair and the guitar are added in code and were made for the character "Remy". With only a guitarist, the same character also plays the drums. Sizes, positions and beats per loop are in `src/render/band-config.js`.

## How it's built

[Vite](https://vite.dev) and [three.js](https://threejs.org), no framework. A small WebSocket relay (`server/index.js`) pairs the screen with the phones. `src/engine.js` and `src/game.js` hold the rules, `src/render/` draws everything, `src/audio.js` is the clock: notes and hits follow the music, never the frame rate. `npm run build` makes a static build of the pages, but the relay still has to run next to them, so `npm run dev` is the way to play.

## Credits and licence

Sources of the models, textures, images and music: [CREDITS.md](CREDITS.md).

The code is under the [MIT licence](LICENSE). Built with [Claude Code](https://claude.com/claude-code).

A fan project, not affiliated with or endorsed by Activision. Guitar Hero is their trademark.
