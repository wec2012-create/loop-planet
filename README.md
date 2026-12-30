# Loop Planet

A tiny paper world that plays music. Plant volcanoes, whales, mushrooms and more; each one plays when sunrise reaches it.

**Play it: https://wec2012-create.github.io/loop-planet/** (phone or computer, installable, works offline after the first visit)

- Around the planet is time (32 steps, two bars). South to north is low to high notes.
- Ten things to plant: kick, snare, hi-hat, wood block, bass, marimba, thumb piano, bell, piano chord, long synth.
- Four worlds, each with its own scale. Speed, swing and key are in Settings.
- **Map** unrolls the planet into a flat grid. **Follow** rides along with the sunrise.
- **Share** copies a link that contains the whole planet. **Save WAV** exports a loop that repeats without a gap.
- Tap a thing to remove it, or hold and drag to move it.

## How it is made

Plain JavaScript, WebGL 2 and Web Audio. No libraries, no build step, no server, no tracking. Planets are saved in the browser.

| File | What it does |
| --- | --- |
| `js/songs.js` | worlds, starter planets, the Surprise composer, share codes |
| `js/audio.js` | the ten sounds, reverb and echo, WAV export |
| `js/things.js` | the clay models |
| `js/scene.js` | terrain, light, camera, drawing |
| `js/app.js` | touch, keyboard, saving, interface |

Run it locally with `python -m http.server` in this folder. Checks (need Python and Playwright):
`python tools/test.py chrome`, `python tools/test.py phone`, `python tools/test.py webkit`, `python tools/measure.py sound`.

Fonts: Bagel Fat One and Figtree, both under the SIL Open Font License.
