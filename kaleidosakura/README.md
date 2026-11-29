# Kaleidosakura · Pattern Lab & Soundscapes

Standalone, dependency-free browser instrument by Jennipher Troup. Open `index.html` in a modern browser, or serve this folder as static files. The same runtime and identity artwork live at `MelodicBloom/melodyfire/client/public/kaleidosakura/` for the portfolio. `cover.svg` is editable source artwork; `cover.jpg` is its social and portfolio rendition, not a screenshot of the running application.

## Implemented

- Circular pattern canvas with five flower forms, five mirrored brushes, harmonic/snap/free drawing rules, symmetry, palette, two grounds, undo/redo and PNG export.
- Web Audio synth with five adjustable buses, five scale selections, five presets, local audio upload, a three-layer, 12-second MediaRecorder loop limit, and a four-target audio-to-visual patch.
- Glass-ring alignment puzzle, 28,000 GPU point seeds on desktop (8,000–14,000 adaptive on coarse-pointer devices), lantern chord toy, five-lane rhythm play, and mirrored motif placement. A thumb dial switches scenes and a mobile drawer exposes the studio controls.
- Keyboard undo/redo, pointer/touch capture, optional vibration, reduced-motion control, and shareable parameter-only links.

## Evidence boundaries

The points are WebGL primitives, not physically modeled petals or refractive glass. Ring outlines, targets, and scoring are Canvas 2D. The synthesized pluck and drone are electronic approximations, not sampled koto or field recordings. The scales are five-note interval selections without a claim of musicological authenticity. Uploaded audio and recorded loops remain in memory and are not encoded into a settings link. Some browsers cannot record or decode MediaRecorder output. No arbitrary embed URL is advertised.

## Run and check

```sh
python -m http.server 8080
# Open http://localhost:8080/kaleidosakura/
node --check kaleidosakura/app.js
```

Audio requires a user gesture. WebGL falls back to a reduced 2D particle preview if unavailable. Use headphones at a comfortable volume.
