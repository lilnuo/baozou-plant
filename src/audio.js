/* 暴走植物园 · 零依赖 Web Audio 合成音效引擎 */
(function () {
  'use strict';

  let actx = null;
  let muted = false;
  const lastPlay = {};

  try {
    muted = localStorage.getItem('bz_toy_muted') === '1';
  } catch (e) {}

  function ensure() {
    if (muted) return null;
    if (!actx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      actx = new AC();
    }
    if (actx.state === 'suspended') {
      actx.resume().catch(() => {});
    }
    return actx;
  }

  function throttle(key, ms) {
    const now = performance.now();
    if (lastPlay[key] && now - lastPlay[key] < ms) return false;
    lastPlay[key] = now;
    return true;
  }

  function tone(c, type, f0, f1, dur, vol, delay) {
    const t0 = c.currentTime + (delay || 0);
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(30, f0), t0);
    if (f1 && f1 !== f0) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t0 + dur);
    }
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(c.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  function noise(c, dur, vol, freq, q, delay) {
    const t0 = c.currentTime + (delay || 0);
    const len = Math.max(1, Math.floor(c.sampleRate * dur));
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource();
    src.buffer = buf;
    const flt = c.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.setValueAtTime(freq || 1200, t0);
    flt.Q.setValueAtTime(q || 1.2, t0);
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(flt);
    flt.connect(g);
    g.connect(c.destination);
    src.start(t0);
  }

  const SFX = {
    isMuted() { return muted; },
    toggleMute() {
      muted = !muted;
      try { localStorage.setItem('bz_toy_muted', muted ? '1' : '0'); } catch (e) {}
      if (!muted) SFX.click();
      return muted;
    },
    unlock() { ensure(); },

    click() {
      const c = ensure(); if (!c || !throttle('click', 35)) return;
      tone(c, 'triangle', 520, 740, 0.05, 0.08);
    },

    plant() {
      const c = ensure(); if (!c || !throttle('plant', 40)) return;
      tone(c, 'sine', 240, 480, 0.08, 0.12);
      tone(c, 'triangle', 480, 680, 0.09, 0.08, 0.05);
    },

    swap() {
      const c = ensure(); if (!c || !throttle('swap', 50)) return;
      tone(c, 'sine', 360, 540, 0.07, 0.09);
    },

    merge(star) {
      const c = ensure(); if (!c) return;
      const base = star >= 3 ? 523.25 : 440;
      [1, 1.25, 1.5, 2].forEach((m, i) => {
        tone(c, 'triangle', base * m, base * m * 1.03, 0.18, 0.13, i * 0.055);
      });
    },

    pea() {
      const c = ensure(); if (!c || !throttle('pea', 75)) return;
      tone(c, 'sine', 520 + Math.random() * 90, 220, 0.055, 0.055);
    },

    hero() {
      const c = ensure(); if (!c || !throttle('hero', 85)) return;
      tone(c, 'triangle', 680, 310, 0.05, 0.05);
    },

    needle() {
      const c = ensure(); if (!c || !throttle('needle', 90)) return;
      tone(c, 'sawtooth', 980, 420, 0.06, 0.04);
    },

    laser() {
      const c = ensure(); if (!c || !throttle('laser', 120)) return;
      tone(c, 'sawtooth', 760, 520, 0.12, 0.045);
      tone(c, 'sine', 1140, 860, 0.11, 0.03);
    },

    chain() {
      const c = ensure(); if (!c || !throttle('chain', 110)) return;
      noise(c, 0.09, 0.07, 3200, 2.2);
      tone(c, 'square', 920, 1480, 0.08, 0.045);
    },

    frost() {
      const c = ensure(); if (!c || !throttle('frost', 130)) return;
      tone(c, 'sine', 1240, 1760, 0.14, 0.06);
      tone(c, 'triangle', 1660, 980, 0.16, 0.05, 0.04);
    },

    flame() {
      const c = ensure(); if (!c || !throttle('flame', 140)) return;
      noise(c, 0.12, 0.055, 620, 0.9);
    },

    boom() {
      const c = ensure(); if (!c || !throttle('boom', 100)) return;
      tone(c, 'sine', 160, 42, 0.28, 0.18);
      noise(c, 0.24, 0.12, 420, 0.8);
    },

    devour() {
      const c = ensure(); if (!c || !throttle('devour', 120)) return;
      tone(c, 'sawtooth', 260, 95, 0.11, 0.1);
      tone(c, 'sine', 180, 320, 0.09, 0.08, 0.08);
    },

    kill(combo) {
      const c = ensure(); if (!c || !throttle('kill', 55)) return;
      const step = Math.min(12, combo || 0);
      const f = 360 * Math.pow(1.06, step);
      tone(c, 'sine', f, f * 1.28, 0.07, 0.06);
    },

    reaction(kind) {
      const c = ensure(); if (!c || !throttle('rx_' + kind, 140)) return;
      if (kind === 'melt') {
        tone(c, 'triangle', 660, 1180, 0.14, 0.1);
        noise(c, 0.12, 0.07, 1900, 1.5);
      } else if (kind === 'superconduct') {
        tone(c, 'square', 880, 1620, 0.12, 0.075);
        tone(c, 'sine', 1320, 1980, 0.14, 0.07, 0.04);
      } else if (kind === 'overload') {
        tone(c, 'sawtooth', 220, 58, 0.24, 0.14);
        noise(c, 0.18, 0.1, 700, 1.0);
      } else {
        tone(c, 'sine', 587, 880, 0.12, 0.085);
      }
    },

    rage() {
      const c = ensure(); if (!c) return;
      [220, 330, 440, 660, 880].forEach((f, i) => {
        tone(c, 'sawtooth', f, f * 1.06, 0.24, 0.085, i * 0.045);
      });
      tone(c, 'sine', 130, 65, 0.35, 0.16);
    },

    levelup() {
      const c = ensure(); if (!c) return;
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        tone(c, 'triangle', f, f, 0.16, 0.11, i * 0.06);
      });
    },

    hitBase() {
      const c = ensure(); if (!c || !throttle('hitBase', 150)) return;
      tone(c, 'sawtooth', 140, 65, 0.22, 0.15);
    },

    win() {
      const c = ensure(); if (!c) return;
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
        tone(c, 'triangle', f, f * 1.01, 0.24, 0.12, i * 0.08);
      });
    },

    lose() {
      const c = ensure(); if (!c) return;
      [392, 349.23, 311.13, 261.63].forEach((f, i) => {
        tone(c, 'sawtooth', f, f * 0.94, 0.24, 0.09, i * 0.12);
      });
    },
  };

  window.SFX = SFX;
})();
