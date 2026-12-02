# Pulsar

**Version 2.**

A standalone gold-on-black radial visualizer, inspired by the Joy Division *Unknown Pleasures* cover but wrapped into concentric rings. It is not part of the Biotone app.

**Live:** https://alexgestalt.github.io/pulsar/

Add it to an iPhone home screen from Safari (Share → Add to Home Screen). It launches full-screen as a standalone PWA.

## Controls

**Frequency 1 (Beat)** — 0.5–40 Hz, logarithmic slider, default **7.83 Hz**

- Multiplies and scales the rings.
- Ring count grows from **3** at 0.5 Hz to **32** at 40 Hz (continuous; the newest ring fades in).
- Spread: at low values the pack sits in a smaller mid-radius band; as the value rises the rings expand from near the centre to the edge of the screen.
- At low values the rings are slightly softer (a little thicker and dimmer).

**Frequency 2 (Carrier)** — 60–1000 Hz, logarithmic slider, default **200 Hz**

- Drives the spikes on each ring.
- Height grows with frequency.
- Sharpness and jaggedness increase (narrower peaks, more high-frequency grain).

**Play** — binaural-style tone pair through Web Audio, gentle volume:

- Left ear: Frequency 2 (carrier)
- Right ear: Frequency 2 + Frequency 1 (carrier + beat)

A constant idle tremble runs on the spikes. While audio is playing, the mono mix of the two tones is analysed and feeds extra tremble, so the edges pulse with the beat.

## Motion

Every ring spins on its own. Neighbours turn in opposite directions at slightly different speeds (about 0.11–0.28 rad/s), so their crossing spikes form shifting moiré-like patterns. Each ring is a thin gold line (`#E8C468` / `#D4A53A`) with a black fill, so inward rings occlude the spikes of the rings outside them and give the ridges depth.

Each ring also has a life of its own. One or more bright packets of taller spikes travel continuously around it, with their own speed, phase and direction — independent of that ring's spin — so you can see energy moving through the pattern. The gold brightens where a pulse passes. Pulse speed scales gently with Frequency 1. The underlying spike profile is a slowly morphing noise field, not a frozen shape.

## Local preview

Serve the folder over HTTP (required for the service worker):

```bash
python3 -m http.server 9123
```

Then open http://localhost:9123/
