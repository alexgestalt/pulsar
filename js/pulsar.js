(() => {
  'use strict';

  const VERSION = '2';
  const GOLD = '#E8C468';
  const GOLD_DIM = '#D4A53A';
  const GOLD_HOT = '#FFE9A0';
  const TAU = Math.PI * 2;
  const SAMPLES = 480;
  const MAX_RINGS = 32;
  const MIN_RINGS = 3;
  const F1_MIN = 0.5;
  const F1_MAX = 40;
  const F1_DEFAULT = 7.83;
  const F2_MIN = 60;
  const F2_MAX = 1000;
  const F2_DEFAULT = 200;

  const canvas = document.getElementById('viz');
  const ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });
  const playBtn = document.getElementById('play');
  const playIcon = document.getElementById('play-icon');
  const pauseIcon = document.getElementById('pause-icon');
  const playLabel = document.getElementById('play-label');
  const f1Slider = document.getElementById('f1');
  const f2Slider = document.getElementById('f2');
  const f1Value = document.getElementById('f1v');
  const f2Value = document.getElementById('f2v');

  const px = new Float32Array(SAMPLES + 1);
  const py = new Float32Array(SAMPLES + 1);
  const pe = new Float32Array(SAMPLES + 1);

  function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function logRange(min, max) {
    const lmin = Math.log(min);
    const lmax = Math.log(max);
    return {
      fromUnit(t) {
        return Math.exp(lmin + clamp(t, 0, 1) * (lmax - lmin));
      },
      toUnit(v) {
        return (Math.log(clamp(v, min, max)) - lmin) / (lmax - lmin);
      }
    };
  }

  function clamp(v, a, b) {
    return v < a ? a : v > b ? b : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function formatHz(v) {
    if (v < 10) return v.toFixed(2) + ' Hz';
    if (v < 100) return v.toFixed(1) + ' Hz';
    return Math.round(v) + ' Hz';
  }

  function wrapAngle(a) {
    a = a % TAU;
    if (a < 0) a += TAU;
    return a;
  }

  function angleDiff(a, b) {
    let d = wrapAngle(a) - wrapAngle(b);
    if (d > Math.PI) d -= TAU;
    if (d < -Math.PI) d += TAU;
    return d;
  }

  function makeNoiseTable(rng, size) {
    const t = new Float32Array(size);
    for (let i = 0; i < size; i++) t[i] = rng() * 2 - 1;
    return t;
  }

  function sampleTable(table, x) {
    const n = table.length;
    const f = ((x % n) + n) % n;
    const i = Math.floor(f);
    const t = f - i;
    const a = table[i];
    const b = table[(i + 1) % n];
    const c = table[(i + 2) % n];
    const d = table[(i - 1 + n) % n];
    const s = t * t * (3 - 2 * t);
    return a + (b - a) * s + 0.15 * (c - d) * t * (1 - t);
  }

  function morphSample(tableA, tableB, x, w) {
    if (w <= 0) return sampleTable(tableA, x);
    if (w >= 1) return sampleTable(tableB, x);
    return lerp(sampleTable(tableA, x), sampleTable(tableB, x), w);
  }

  function makeRing(index) {
    const rng = mulberry32(0x9e3779b9 + index * 0x85ebca6b);
    const peaks = [];
    const peakCount = 18 + Math.floor(rng() * 22);
    for (let i = 0; i < peakCount; i++) {
      peaks.push({
        angle: rng() * TAU,
        width: 0.035 + rng() * 0.12,
        height: 0.15 + rng() * 0.85,
        sharp: 1.4 + rng() * 2.8,
        drift: (rng() - 0.5) * 0.14,
        breathe: 0.14 + rng() * 0.32,
        breathePh: rng() * TAU
      });
    }
    const clusters = 2 + Math.floor(rng() * 3);
    for (let c = 0; c < clusters; c++) {
      const center = rng() * TAU;
      const spread = 0.25 + rng() * 0.7;
      const n = 3 + Math.floor(rng() * 5);
      for (let i = 0; i < n; i++) {
        peaks.push({
          angle: center + (rng() - 0.5) * spread,
          width: 0.03 + rng() * 0.08,
          height: 0.55 + rng() * 0.7,
          sharp: 1.8 + rng() * 2.4,
          drift: (rng() - 0.5) * 0.1,
          breathe: 0.12 + rng() * 0.28,
          breathePh: rng() * TAU
        });
      }
    }

    const pulseCount = rng() < 0.12 ? 3 : rng() < 0.45 ? 2 : 1;
    const pulses = [];
    for (let i = 0; i < pulseCount; i++) {
      const dir = rng() < 0.5 ? 1 : -1;
      pulses.push({
        phase: rng() * TAU,
        speed: dir * (0.55 + rng() * 1.05),
        width: 0.28 + rng() * 0.42,
        amp: 0.7 + rng() * 0.7,
        sharp: 1.15 + rng() * 0.9
      });
    }

    const dir = index % 2 === 0 ? 1 : -1;
    const speed = dir * (0.11 + 0.028 * (index % 7) + 0.018 * rng());
    return {
      index,
      peaks,
      pulses,
      noise0: makeNoiseTable(rng, 96),
      noise0b: makeNoiseTable(rng, 96),
      noise1: makeNoiseTable(rng, 192),
      noise1b: makeNoiseTable(rng, 192),
      noise2: makeNoiseTable(rng, 384),
      noise2b: makeNoiseTable(rng, 384),
      morphA: 0.18 + rng() * 0.22,
      morphB: 0.09 + rng() * 0.14,
      morphPhA: rng() * TAU,
      morphPhB: rng() * TAU,
      tremblePhase: rng() * TAU,
      trembleRate: 7 + rng() * 11,
      speed,
      dir,
      phase: rng() * TAU
    };
  }

  const rings = Array.from({ length: MAX_RINGS }, (_, i) => makeRing(i));
  const beatScale = logRange(F1_MIN, F1_MAX);
  const carrierScale = logRange(F2_MIN, F2_MAX);

  const state = {
    f1: F1_DEFAULT,
    f2: F2_DEFAULT,
    width: 0,
    height: 0,
    dpr: 1,
    cssW: 0,
    cssH: 0,
    time: 0,
    lastNow: 0,
    freeze: false,
    playing: false,
    audioLevel: 0,
    audio: null,
    stars: []
  };

  function rebuildStars() {
    const rng = mulberry32(0xc0ffee);
    const count = 70;
    const stars = [];
    for (let i = 0; i < count; i++) {
      stars.push({
        x: rng(),
        y: rng(),
        r: 0.4 + rng() * 1.1,
        a: 0.12 + rng() * 0.28,
        tw: 0.4 + rng() * 1.6,
        ph: rng() * TAU
      });
    }
    state.stars = stars;
  }

  function morphWeight(ring, t) {
    const w =
      0.5 +
      0.35 * Math.sin(t * ring.morphA + ring.morphPhA) +
      0.15 * Math.sin(t * ring.morphB + ring.morphPhB);
    return clamp(w, 0, 1);
  }

  function profile(ring, theta, t, t2, sharpness, noiseAmt, morphW) {
    const turns = theta / TAU;
    let h = 0.1 + 0.08 * morphSample(ring.noise0, ring.noise0b, turns * 96, morphW);
    h += 0.12 * morphSample(ring.noise1, ring.noise1b, turns * 192, morphW);
    h += noiseAmt * 0.22 * morphSample(ring.noise2, ring.noise2b, turns * 384, morphW);

    const peaks = ring.peaks;
    for (let i = 0; i < peaks.length; i++) {
      const p = peaks[i];
      const ang = p.angle + t * p.drift;
      const ht = p.height * (0.72 + 0.28 * (0.5 + 0.5 * Math.sin(t * p.breathe + p.breathePh)));
      const d = Math.abs(angleDiff(theta, ang));
      const x = d / p.width;
      if (x < 3) {
        h += ht * Math.exp(-Math.pow(x, p.sharp * sharpness));
      }
    }
    return Math.max(0, h);
  }

  function pulseEnergy(ring, local, t, pulseScale) {
    let e = 0;
    const pulses = ring.pulses;
    for (let i = 0; i < pulses.length; i++) {
      const p = pulses[i];
      const pos = p.phase + p.speed * t * pulseScale;
      const d = Math.abs(angleDiff(local, pos));
      const x = d / p.width;
      if (x < 3) e += p.amp * Math.exp(-x * x * p.sharp);
    }
    return e;
  }

  function ringMetrics(cssW, cssH, t1, nFloat) {
    const maxR = Math.min(cssW, cssH) * 0.5;
    const inner = maxR * lerp(0.20, 0.055, t1);
    const outer = maxR * lerp(0.58, 0.965, t1);
    return { maxR, inner, outer, nFloat };
  }

  function audioLevel() {
    const audio = state.audio;
    if (!audio || !state.playing) return 0;
    const buf = audio.buf;
    audio.analyser.getByteTimeDomainData(buf);
    let sum = 0;
    for (let i = 0; i < buf.length; i++) {
      const v = (buf[i] - 128) / 128;
      sum += v * v;
    }
    return Math.sqrt(sum / buf.length);
  }

  function strokePulseArc(ring, pulse, t, pulseScale, opacity, lineW) {
    const pos = wrapAngle(pulse.phase + pulse.speed * t * pulseScale);
    const half = pulse.width * 3;
    const startJ = Math.floor((wrapAngle(pos - half) / TAU) * SAMPLES) % SAMPLES;
    const count = Math.max(10, Math.ceil(((half * 2) / TAU) * SAMPLES) + 2);
    ctx.beginPath();
    for (let n = 0; n <= count; n++) {
      const j = (startJ + n) % SAMPLES;
      if (n === 0) ctx.moveTo(px[j], py[j]);
      else ctx.lineTo(px[j], py[j]);
    }
    const glow = 0.22 * opacity;
    ctx.strokeStyle = `rgba(255,236,176,${glow})`;
    ctx.lineWidth = lineW * 2.4;
    ctx.lineJoin = 'round';
    ctx.stroke();

    ctx.beginPath();
    for (let n = 0; n <= count; n++) {
      const j = (startJ + n) % SAMPLES;
      if (n === 0) ctx.moveTo(px[j], py[j]);
      else ctx.lineTo(px[j], py[j]);
    }
    ctx.strokeStyle = `rgba(255,233,160,${Math.min(1, 0.95 * opacity)})`;
    ctx.lineWidth = lineW * 1.45;
    ctx.stroke();
  }

  function draw(dt) {
    const cssW = state.cssW;
    const cssH = state.cssH;
    if (cssW < 2 || cssH < 2) return;

    const t1 = beatScale.toUnit(state.f1);
    const t2 = carrierScale.toUnit(state.f2);
    const nFloat = lerp(MIN_RINGS, MAX_RINGS, t1);
    const nFull = Math.floor(nFloat);
    const fade = nFloat - nFull;
    const visible = Math.min(MAX_RINGS, nFull + (fade > 0.001 ? 1 : 0));
    const { inner, outer } = ringMetrics(cssW, cssH, t1, nFloat);

    const spacing = visible > 1 ? (outer - inner) / (visible - 1) : outer - inner;
    const heightScale = spacing * lerp(0.35, 1.25, t2);
    const sharpness = lerp(0.7, 1.55, t2);
    const noiseAmt = lerp(0.25, 1.0, t2);
    const softness = 1 - t1;
    const lineW = lerp(1.35, 0.85, t1);
    const goldAlpha = lerp(0.72, 1, t1);
    const pulseScale = lerp(0.75, 1.4, t1);

    const level = state.playing ? audioLevel() : 0;
    state.audioLevel = level;
    const trembleAmp = heightScale * (0.035 + 0.16 * level);

    ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, cssW, cssH);

    const cx = cssW * 0.5;
    const cy = cssH * 0.5;
    const t = state.time;
    const stars = state.stars;
    for (let i = 0; i < stars.length; i++) {
      const s = stars[i];
      const tw = s.a * (0.65 + 0.35 * Math.sin(t * s.tw + s.ph));
      ctx.beginPath();
      ctx.fillStyle = `rgba(232,196,104,${tw})`;
      ctx.arc(s.x * cssW, s.y * cssH, s.r, 0, TAU);
      ctx.fill();
    }

    ctx.lineCap = 'round';

    // Outermost first, inward last, so inner fills occlude outer spikes.
    for (let k = visible - 1; k >= 0; k--) {
      const ring = rings[k];
      const denom = Math.max(1, visible - 1);
      const radius = inner + (outer - inner) * (k / denom);
      const isFade = k === nFull && fade > 0 && fade < 1;
      const opacity = (isFade ? fade : 1) * goldAlpha;
      if (opacity < 0.02) continue;

      ring.phase = wrapAngle(ring.phase + ring.speed * dt);

      const localTremble = trembleAmp * (0.7 + 0.3 * ((k % 5) / 4));
      const morphW = morphWeight(ring, t);
      ctx.beginPath();
      for (let i = 0; i <= SAMPLES; i++) {
        const j = i % SAMPLES;
        const local = (j / SAMPLES) * TAU;
        const theta = local + ring.phase;
        let h = profile(ring, local, t, t2, sharpness, noiseAmt, morphW);
        h = Math.pow(Math.max(0, h), lerp(0.85, 1.05, t2));
        const e = pulseEnergy(ring, local, t, pulseScale);
        pe[j] = e;
        h = h * (1 + e * 1.2) + e * 0.22;
        const wobble =
          Math.sin(t * ring.trembleRate + ring.tremblePhase + local * 9) *
            localTremble +
          Math.sin(t * 13.7 + local * 21 + k) * localTremble * 0.45;
        const r = radius + h * heightScale + wobble;
        const x = cx + r * Math.cos(theta);
        const y = cy + r * Math.sin(theta);
        px[j] = x;
        py[j] = y;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fillStyle = '#000000';
      ctx.fill();

      ctx.strokeStyle =
        softness > 0.55
          ? `rgba(212,165,58,${opacity})`
          : `rgba(232,196,104,${opacity})`;
      ctx.lineWidth = lineW + softness * 0.45;
      ctx.lineJoin = t2 > 0.62 ? 'miter' : 'round';
      ctx.miterLimit = 2.8;
      ctx.stroke();

      if (t2 > 0.35 && opacity > 0.4) {
        ctx.strokeStyle = `rgba(232,196,104,${opacity * 0.55})`;
        ctx.lineWidth = Math.max(0.7, lineW * 0.7);
        ctx.stroke();
      }

      const pulses = ring.pulses;
      for (let p = 0; p < pulses.length; p++) {
        strokePulseArc(ring, pulses[p], t, pulseScale, opacity, lineW + softness * 0.45);
      }
    }
  }

  function frame(now) {
    const nowSec = now * 0.001;
    if (!state.lastNow) state.lastNow = nowSec;
    let dt = nowSec - state.lastNow;
    if (dt < 0) dt = 0;
    if (dt > 0.05) dt = 0.05;
    state.lastNow = nowSec;
    if (!state.freeze) state.time += dt;
    draw(state.freeze ? 0 : dt);
    requestAnimationFrame(frame);
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const cssW = Math.max(1, window.innerWidth);
    const cssH = Math.max(1, window.innerHeight);
    state.dpr = dpr;
    state.cssW = cssW;
    state.cssH = cssH;
    const w = Math.round(cssW * dpr);
    const h = Math.round(cssH * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    rebuildStars();
  }

  function setSlider(el, unit) {
    el.value = String(Math.round(clamp(unit, 0, 1) * 1000));
  }

  function unitFromSlider(el) {
    return Number(el.value) / 1000;
  }

  function syncLabels() {
    f1Value.textContent = formatHz(state.f1);
    f2Value.textContent = formatHz(state.f2);
    f1Slider.setAttribute('aria-valuenow', String(Number(state.f1.toFixed(2))));
    f2Slider.setAttribute('aria-valuenow', String(Number(state.f2.toFixed(1))));
  }

  function applyFreqs(f1, f2, updateSliders) {
    if (Number.isFinite(f1)) state.f1 = clamp(f1, F1_MIN, F1_MAX);
    if (Number.isFinite(f2)) state.f2 = clamp(f2, F2_MIN, F2_MAX);
    if (updateSliders) {
      setSlider(f1Slider, beatScale.toUnit(state.f1));
      setSlider(f2Slider, carrierScale.toUnit(state.f2));
    }
    syncLabels();
    if (state.audio && state.playing) state.audio.update(state.f1, state.f2);
  }

  function setPlayingUI(on) {
    playBtn.classList.toggle('playing', on);
    playBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    playBtn.setAttribute('aria-label', on ? 'Pause' : 'Play');
    playLabel.textContent = on ? 'Pause' : 'Play';
    playIcon.classList.toggle('hidden', on);
    pauseIcon.classList.toggle('hidden', !on);
  }

  function createAudio() {
    const AC = window.AudioContext || window.webkitAudioContext;
    const ac = new AC();
    const oscL = ac.createOscillator();
    const oscR = ac.createOscillator();
    oscL.type = 'sine';
    oscR.type = 'sine';
    const panL = ac.createStereoPanner();
    const panR = ac.createStereoPanner();
    panL.pan.value = -1;
    panR.pan.value = 1;
    const master = ac.createGain();
    master.gain.value = 0.055;
    const analyser = ac.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.35;
    oscL.connect(panL);
    oscR.connect(panR);
    panL.connect(master);
    panR.connect(master);
    master.connect(analyser);
    analyser.connect(ac.destination);
    oscL.start();
    oscR.start();
    const buf = new Uint8Array(analyser.fftSize);
    const audio = {
      ac,
      oscL,
      oscR,
      master,
      analyser,
      buf,
      update(f1, f2) {
        const t = ac.currentTime;
        const left = f2;
        const right = f2 + f1;
        oscL.frequency.setTargetAtTime(left, t, 0.03);
        oscR.frequency.setTargetAtTime(right, t, 0.03);
      }
    };
    audio.update(state.f1, state.f2);
    return audio;
  }

  async function togglePlay() {
    try {
      if (!state.audio) state.audio = createAudio();
      const ac = state.audio.ac;
      if (!state.playing) {
        if (ac.state === 'suspended') await ac.resume();
        state.audio.update(state.f1, state.f2);
        state.playing = true;
        setPlayingUI(true);
      } else {
        if (ac.state === 'running') await ac.suspend();
        state.playing = false;
        setPlayingUI(false);
      }
    } catch (err) {
      console.error(err);
      state.playing = false;
      setPlayingUI(false);
    }
  }

  f1Slider.addEventListener('input', () => {
    applyFreqs(beatScale.fromUnit(unitFromSlider(f1Slider)), state.f2, false);
  });
  f2Slider.addEventListener('input', () => {
    applyFreqs(state.f1, carrierScale.fromUnit(unitFromSlider(f2Slider)), false);
  });
  playBtn.addEventListener('click', () => {
    togglePlay();
  });

  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 80));

  function setUI(show) {
    const ui = document.querySelector('.ui');
    if (ui) ui.style.display = show ? '' : 'none';
  }
  const uiParam = new URLSearchParams(location.search).get('ui');
  if (uiParam === '0' || uiParam === 'false') setUI(false);

  window.__pulsar = {
    version: VERSION,
    setUI,
    setFreqs(f1, f2) {
      applyFreqs(f1, f2, true);
    },
    setTime(t, opts) {
      if (Number.isFinite(t)) state.time = t;
      if (opts && opts.freeze != null) state.freeze = !!opts.freeze;
      for (let i = 0; i < rings.length; i++) {
        rings[i].phase = wrapAngle(rings[i]._basePhase + rings[i].speed * state.time);
      }
    },
    getState() {
      return {
        version: VERSION,
        f1: state.f1,
        f2: state.f2,
        time: state.time,
        playing: state.playing,
        audioLevel: state.audioLevel,
        cssW: state.cssW,
        cssH: state.cssH,
        dpr: state.dpr
      };
    }
  };

  for (const ring of rings) ring._basePhase = ring.phase;

  applyFreqs(F1_DEFAULT, F2_DEFAULT, true);
  resize();
  requestAnimationFrame(frame);

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }
})();
