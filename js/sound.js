/* Aurum Chess — synthesized sounds (Web Audio, no files, works offline). */
(function (root) {
  'use strict';
  var ctx = null;
  var enabled = true;
  var volume = 0.7;

  function ac() {
    if (!ctx) {
      var C = root.AudioContext || root.webkitAudioContext;
      if (!C) return null;
      ctx = new C();
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  // Short wooden "tock": filtered noise burst + low sine thump.
  function knock(t0, gain, pitch) {
    var c = ac(); if (!c) return;
    var len = 0.09;
    var buf = c.createBuffer(1, Math.floor(c.sampleRate * len), c.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 6);
    var src = c.createBufferSource(); src.buffer = buf;
    var bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = pitch * 6; bp.Q.value = 1.4;
    var g = c.createGain(); g.gain.value = gain * volume;
    src.connect(bp); bp.connect(g); g.connect(c.destination);
    src.start(t0);
    var o = c.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(pitch, t0);
    o.frequency.exponentialRampToValueAtTime(pitch * 0.5, t0 + 0.08);
    var og = c.createGain();
    og.gain.setValueAtTime(gain * volume * 0.8, t0);
    og.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.1);
    o.connect(og); og.connect(c.destination);
    o.start(t0); o.stop(t0 + 0.12);
  }

  function tone(t0, freq, dur, gain, type) {
    var c = ac(); if (!c) return;
    var o = c.createOscillator(); o.type = type || 'sine'; o.frequency.value = freq;
    var g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain * volume, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(c.destination);
    o.start(t0); o.stop(t0 + dur + 0.05);
  }

  var Sound = {
    setEnabled: function (v) { enabled = v; },
    setVolume: function (v) { volume = v; },
    unlock: function () { if (enabled) ac(); },
    play: function (kind) {
      if (!enabled) return;
      var c = ac(); if (!c) return;
      var t = c.currentTime + 0.01;
      switch (kind) {
        case 'move': knock(t, 0.9, 180); break;
        case 'capture': knock(t, 1.0, 150); knock(t + 0.055, 0.8, 230); break;
        case 'castle': knock(t, 0.8, 180); knock(t + 0.11, 0.8, 200); break;
        case 'check': tone(t, 880, 0.35, 0.18, 'triangle'); tone(t + 0.07, 1320, 0.4, 0.1, 'sine'); break;
        case 'promote': [523, 659, 784, 1047].forEach(function (f, i) { tone(t + i * 0.06, f, 0.3, 0.12, 'triangle'); }); break;
        case 'eliminate': tone(t, 392, 0.5, 0.18, 'sawtooth'); tone(t + 0.15, 294, 0.7, 0.16, 'sawtooth'); break;
        case 'end': [392, 494, 587, 784].forEach(function (f, i) { tone(t + i * 0.12, f, 0.9, 0.12, 'triangle'); }); break;
        case 'tick': tone(t, 1500, 0.05, 0.05, 'square'); break;
        case 'turn': tone(t, 660, 0.18, 0.08, 'sine'); tone(t + 0.09, 990, 0.25, 0.06, 'sine'); break;
        case 'illegal': tone(t, 160, 0.15, 0.12, 'square'); break;
        case 'click': knock(t, 0.35, 400); break;
      }
    }
  };
  root.Sound = Sound;
})(window);
