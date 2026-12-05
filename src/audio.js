// Procedural WebAudio: every sound effect and the music-box soundtrack are synthesised at runtime.
export class Audio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.hostMuted = false;
    this.vol = { master: 0.8, music: 0.55, sfx: 0.9 };
    this.musicOn = false;
    this.nextNote = 0;
    this.step = 0;
    this.song = 0;
    this.rewinding = false;
    this.duck = 1;
  }

  // Audio must never break input: every entry point swallows its own failures.
  init() { try { this._init(); } catch { /* no audio on this page */ } }
  _init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') { const r = this.ctx.resume(); if (r && r.catch) r.catch(() => {}); } return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { this.ctx = new AC(); } catch { return; }
    const c = this.ctx;
    this.master = c.createGain();
    this.comp = c.createDynamicsCompressor();
    this.comp.threshold.value = -14; this.comp.ratio.value = 4;
    this.master.connect(this.comp); this.comp.connect(c.destination);
    this.musicGain = c.createGain();
    this.musicFilter = c.createBiquadFilter(); this.musicFilter.type = 'lowpass'; this.musicFilter.frequency.value = 12000;
    this.musicGain.connect(this.musicFilter); this.musicFilter.connect(this.master);
    this.sfxGain = c.createGain(); this.sfxGain.connect(this.master);
    // shared reverb-ish echo for the music box
    this.delay = c.createDelay(1.0); this.delay.delayTime.value = 0.33;
    this.fb = c.createGain(); this.fb.gain.value = 0.28;
    this.delayOut = c.createGain(); this.delayOut.gain.value = 0.35;
    this.delay.connect(this.fb); this.fb.connect(this.delay); this.delay.connect(this.delayOut); this.delayOut.connect(this.musicGain);
    // noise buffer
    const len = c.sampleRate * 1.5;
    this.noise = c.createBuffer(1, len, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.applyVolumes();
    this.scheduler = setInterval(() => { try { this.schedule(); } catch { /* ignore */ } }, 25);
  }

  applyVolumes() { try { this._applyVolumes(); } catch { /* ignore */ } }
  _applyVolumes() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const m = this.muted || this.hostMuted ? 0 : this.vol.master;
    this.master.gain.setTargetAtTime(m, t, 0.05);
    this.musicGain.gain.setTargetAtTime(this.vol.music * 0.5 * this.duck, t, 0.15);
    this.sfxGain.gain.setTargetAtTime(this.vol.sfx, t, 0.05);
  }

  setMuted(m) { this.muted = m; this.applyVolumes(); }

  // ---------- primitives
  tone({ type = 'sine', f0 = 440, f1 = null, dur = 0.2, vol = 0.3, attack = 0.005, when = 0, out = null, detune = 0 }) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime + when;
    const o = c.createOscillator(); o.type = type; o.detune.value = detune;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== null) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(out || this.sfxGain);
    o.start(t); o.stop(t + dur + 0.05);
  }
  noiseHit({ dur = 0.15, vol = 0.3, type = 'lowpass', f0 = 1200, f1 = null, q = 1, when = 0, out = null }) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime + when;
    const s = c.createBufferSource(); s.buffer = this.noise;
    s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = c.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(out || this.sfxGain);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
  }
  bell(freq, vol = 0.2, when = 0, dur = 1.2, out = null) {
    // inharmonic partials = metallic bell
    for (const [ratio, a] of [[1, 1], [2.76, 0.4], [5.4, 0.18], [8.9, 0.08]]) this.tone({ f0: freq * ratio, dur: dur / Math.sqrt(ratio), vol: vol * a, when, out });
  }

  // ---------- game sounds
  play(name, opt = {}) { try { this._play(name, opt); } catch { /* ignore */ } }
  _play(name, opt = {}) {
    if (!this.ctx) return;
    switch (name) {
      case 'jump':
        this.tone({ type: 'square', f0: 260, f1: 520, dur: 0.11, vol: 0.06 });
        this.tone({ f0: 520, f1: 900, dur: 0.12, vol: 0.12 });
        this.noiseHit({ dur: 0.05, vol: 0.08, type: 'highpass', f0: 3000 });
        break;
      case 'djump':
        this.tone({ f0: 600, f1: 1400, dur: 0.18, vol: 0.14 });
        this.tone({ type: 'triangle', f0: 900, f1: 1800, dur: 0.14, vol: 0.08, when: 0.03 });
        this.noiseHit({ dur: 0.12, vol: 0.1, type: 'bandpass', f0: 2500, f1: 6000, q: 2 });
        break;
      case 'land': {
        const v = Math.min(1, (opt.speed || 8) / 22);
        this.tone({ f0: 140, f1: 50, dur: 0.12, vol: 0.18 * v + 0.04 });
        this.noiseHit({ dur: 0.08, vol: 0.12 * v + 0.03, f0: 900 });
        this.tone({ type: 'triangle', f0: 1800, dur: 0.04, vol: 0.03 * v });
        break;
      }
      case 'step':
        this.noiseHit({ dur: 0.03, vol: 0.035, type: 'bandpass', f0: 2600 + Math.random() * 800, q: 3 });
        this.tone({ type: 'triangle', f0: 1200 + Math.random() * 300, dur: 0.025, vol: 0.02 });
        break;
      case 'gear':
        [0, 4, 7, 12].forEach((s, i) => this.bell(1046.5 * Math.pow(2, s / 12), 0.09, i * 0.06, 0.9));
        break;
      case 'cog':
        this.bell(1568, 0.07, 0, 0.5); this.bell(2093, 0.05, 0.05, 0.4);
        break;
      case 'plate':
        this.tone({ type: 'sine', f0: 1046, f1: 1320, dur: 0.16, vol: 0.045 });
        this.tone({ type: 'triangle', f0: 1568, dur: 0.22, vol: 0.025, when: 0.035 });
        break;
      case 'checkpoint':
        this.bell(784, 0.12, 0, 1.6); this.bell(1175, 0.1, 0.12, 1.6);
        this.noiseHit({ dur: 0.3, vol: 0.05, type: 'bandpass', f0: 4000, q: 1 });
        break;
      case 'power':
        [0, 4, 7, 11, 14, 19].forEach((s, i) => this.bell(523 * Math.pow(2, s / 12), 0.08, i * 0.07, 1.2));
        break;
      case 'spring':
        this.tone({ f0: 180, f1: 900, dur: 0.35, vol: 0.18 });
        this.tone({ type: 'triangle', f0: 220, f1: 1100, dur: 0.3, vol: 0.08, detune: 30 });
        break;
      case 'hit':
        this.bell(220, 0.25, 0, 0.7);
        this.noiseHit({ dur: 0.25, vol: 0.35, f0: 2500, f1: 300 });
        this.tone({ f0: 90, f1: 40, dur: 0.3, vol: 0.3 });
        break;
      case 'bonk':
        this.tone({ type: 'square', f0: 180, f1: 120, dur: 0.07, vol: 0.06 });
        break;
      case 'crumble':
        this.noiseHit({ dur: 0.5, vol: 0.18, f0: 600, f1: 200 });
        for (let i = 0; i < 4; i++) this.noiseHit({ dur: 0.05, vol: 0.08, type: 'bandpass', f0: 1500 + Math.random() * 2000, q: 4, when: i * 0.09 });
        break;
      case 'death':
        this.tone({ type: 'sawtooth', f0: 420, f1: 45, dur: 0.75, vol: 0.12 });
        this.tone({ f0: 300, f1: 40, dur: 0.75, vol: 0.12 });
        this.noiseHit({ dur: 0.4, vol: 0.12, f0: 800, f1: 100, when: 0.35 });
        break;
      case 'respawn':
        this.tone({ f0: 200, f1: 800, dur: 0.35, vol: 0.12 });
        this.bell(880, 0.06, 0.2, 0.8);
        break;
      case 'rewindStart':
        this.tone({ type: 'sawtooth', f0: 900, f1: 260, dur: 0.25, vol: 0.05 });
        break;
      case 'rewindEnd':
        this.tone({ f0: 260, f1: 700, dur: 0.18, vol: 0.08 });
        this.noiseHit({ dur: 0.06, vol: 0.07, type: 'highpass', f0: 4000 });
        break;
      case 'empty':
        this.tone({ type: 'square', f0: 160, dur: 0.12, vol: 0.06 }); this.tone({ type: 'square', f0: 120, dur: 0.14, vol: 0.06, when: 0.13 });
        break;
      case 'ui':
        this.tone({ type: 'triangle', f0: 1400, dur: 0.05, vol: 0.06 }); this.noiseHit({ dur: 0.03, vol: 0.04, type: 'highpass', f0: 5000 });
        break;
      case 'complete':
        [0, 4, 7, 12, 16, 19, 24].forEach((s, i) => this.bell(523.25 * Math.pow(2, s / 12), 0.1, i * 0.09, 1.6));
        [0, 7, 12].forEach((s) => this.tone({ type: 'triangle', f0: 130.8 * Math.pow(2, s / 12), dur: 1.8, vol: 0.08, when: 0.6, attack: 0.05 }));
        break;
      case 'slam':
        this.noiseHit({ dur: 0.18, vol: 0.25 * (opt.vol ?? 1), f0: 700, f1: 120 });
        this.tone({ f0: 110, f1: 45, dur: 0.18, vol: 0.2 * (opt.vol ?? 1) });
        this.noiseHit({ dur: 0.35, vol: 0.06 * (opt.vol ?? 1), type: 'highpass', f0: 3500, when: 0.05 }); // steam hiss
        break;
      default: break;
    }
  }

  // continuous rewind sound
  setRewind(on) { try { this._setRewind(on); } catch { this.rewinding = on; } }
  _setRewind(on) {
    if (!this.ctx || on === this.rewinding) return;
    this.rewinding = on;
    const c = this.ctx, t = c.currentTime;
    if (on) {
      const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true;
      const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 6; f.frequency.value = 1800;
      const lfo = c.createOscillator(); lfo.frequency.value = 7; const lg = c.createGain(); lg.gain.value = 900;
      lfo.connect(lg); lg.connect(f.frequency);
      const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12, t + 0.1);
      s.connect(f); f.connect(g); g.connect(this.sfxGain);
      // fast reversed ticking
      const tick = c.createOscillator(); tick.type = 'square'; tick.frequency.value = 14;
      const tg = c.createGain(); tg.gain.value = 0.0;
      const tickF = c.createBiquadFilter(); tickF.type = 'highpass'; tickF.frequency.value = 3000;
      tick.connect(tickF); tickF.connect(tg); tg.connect(this.sfxGain);
      tg.gain.setValueAtTime(0.012, t);
      s.start(); lfo.start(); tick.start();
      this.rw = { s, lfo, g, tick, tg };
      this.duck = 0.35; this.musicFilter.frequency.setTargetAtTime(700, t, 0.1);
      this.play('rewindStart');
    } else if (this.rw) {
      const { s, lfo, g, tick, tg } = this.rw;
      g.gain.setTargetAtTime(0.0001, t, 0.04); tg.gain.setTargetAtTime(0.0001, t, 0.02);
      s.stop(t + 0.25); lfo.stop(t + 0.25); tick.stop(t + 0.25);
      this.rw = null;
      this.duck = 1; this.musicFilter.frequency.setTargetAtTime(12000, t, 0.2);
      this.play('rewindEnd');
    }
    this.applyVolumes();
  }

  // ---------- music box
  startMusic(song = 0) {
    this.song = song;
    this.musicOn = true;
    if (this.ctx) this.nextNote = this.ctx.currentTime + 0.1;
    this.step = 0;
  }
  stopMusic() { this.musicOn = false; }

  schedule() {
    if (!this.ctx || !this.musicOn) return;
    const c = this.ctx;
    const songs = [
      { bpm: 96, root: 57, prog: [[0, 3, 7], [-4, 0, 3], [3, 7, 10], [-2, 2, 5]] }, // Am F C G
      { bpm: 104, root: 55, prog: [[0, 4, 7], [5, 9, 12], [-3, 0, 4], [7, 11, 14]] }, // G C Em D
      { bpm: 92, root: 52, prog: [[0, 3, 7], [5, 8, 12], [-2, 2, 5], [3, 7, 10]] }, // Em Am D G
      { bpm: 88, root: 50, prog: [[0, 3, 7], [-4, 0, 3], [-2, 2, 5], [-5, -1, 2]] }, // Dm Bb C A
      { bpm: 100, root: 54, prog: [[0, 3, 7], [3, 7, 10], [8, 12, 15], [7, 10, 14]] },
      { bpm: 112, root: 53, prog: [[0, 3, 7], [-4, 0, 3], [-7, -3, 0], [-5, -1, 2]] },
    ];
    const S = songs[this.song % songs.length];
    const spb = 60 / S.bpm / 2; // eighth notes
    if (this.nextNote < c.currentTime - 0.3) this.nextNote = c.currentTime + 0.05;
    while (this.nextNote < c.currentTime + 0.12) {
      const st = this.step;
      const bar = Math.floor(st / 8) % 4;
      const beat = st % 8;
      const chord = S.prog[bar];
      const when = this.nextNote - c.currentTime;
      const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
      // music-box melody: arpeggio pattern with seeded variation
      const pattern = [0, 1, 2, 1, 2, 0, 1, 2];
      const phrase = Math.floor(st / 32) % 2;
      const hashv = Math.sin((st + this.song * 13) * 91.7) * 1000;
      const r = hashv - Math.floor(hashv);
      if (beat !== 7 || r > 0.5) {
        const deg = chord[pattern[(beat + phrase * 3) % 8]];
        const octave = 12 + (r > 0.75 ? 12 : 0);
        const f = mtof(S.root + deg + octave);
        this.tone({ f0: f, dur: 0.9, vol: 0.09, when, out: this.musicGain });
        this.tone({ f0: f * 2, dur: 0.35, vol: 0.03, when, out: this.musicGain });
        this.tone({ f0: f, dur: 0.6, vol: 0.03, when, out: this.delay });
      }
      // bass on beats 0 and 4
      if (beat === 0 || beat === 4) this.tone({ type: 'triangle', f0: mtof(S.root - 12 + chord[0] - (beat === 4 ? 0 : 0)), dur: spb * 3.6, vol: 0.1, when, attack: 0.02, out: this.musicGain });
      // clock tick-tock
      if (beat % 2 === 0) this.noiseHit({ dur: 0.025, vol: beat % 4 === 0 ? 0.05 : 0.03, type: 'bandpass', f0: beat % 4 === 0 ? 3200 : 2200, q: 8, when, out: this.musicGain });
      // soft pad swell at the start of each bar
      if (beat === 0) chord.forEach((d) => this.tone({ type: 'sine', f0: mtof(S.root + d), dur: spb * 7.5, vol: 0.022, when, attack: 0.4, out: this.musicGain }));
      this.nextNote += spb;
      this.step++;
    }
  }
}
