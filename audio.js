// ============================================================================
// audio.js — Moteur musical procédural Web Audio API (120+ BPM) & SFX
// Optimisé Safari iOS (déblocage propre au premier touchstart/pointerdown)
// ============================================================================

const NOTE_FREQ = {
  E1: 41.20, F1: 43.65, G1: 49.00, A1: 55.00, B1: 61.74,
  C2: 65.41, D2: 73.42, E2: 82.41, F2: 87.31, G2: 98.00, A2: 110.00, B2: 123.47,
  C3: 130.81, D3: 146.83, E3: 164.81, F3: 174.61, G3: 196.00, A3: 220.00, B3: 246.94,
  C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.00, A4: 440.00, B4: 493.88,
  C5: 523.25, D5: 587.33, E5: 659.25, G5: 783.99, A5: 880.00,
};

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.compressor = null;
    this.noiseBuffer = null;
    this.distortionCurve = null;

    this.unlocked = false;
    this.muted = false;
    this.isPlayingMusic = false;

    this.instrument = 'guitar'; // 'guitar' | 'dj' | 'synth'
    this.baseBpm = 120;
    this.bpm = 120;
    this.intensity = 0; // 0..3 selon le nombre de geysers contrôlés

    // Horloge musicale interne (fonctionne aussi avant déblocage audio pour la danse)
    this.stepIndex = 0;
    this.nextStepTime = 0;
    this.schedulerTimer = null;
    this.lookaheadMs = 25;
    this.scheduleAheadSec = 0.12;

    this.fallbackStartMs = performance.now();
    this.musicStartCtxTime = 0;
    this.beatCount = 0;
    this.lastBeatTrigger = -1;
    this.onBeatCallback = null;

    this._bindUnlockListeners();
  }

  _bindUnlockListeners() {
    const unlockHandler = () => {
      this.unlock();
    };
    window.addEventListener('touchstart', unlockHandler, { passive: true });
    window.addEventListener('pointerdown', unlockHandler, { passive: true });
    window.addEventListener('keydown', unlockHandler, { passive: true });
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return false;
      this.ctx = new AudioCtx();

      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -14;
      this.compressor.knee.value = 18;
      this.compressor.ratio.value = 6;
      this.compressor.attack.value = 0.003;
      this.compressor.release.value = 0.18;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.85;

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0.56;

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = 0.85;

      this.musicGain.connect(this.compressor);
      this.sfxGain.connect(this.compressor);
      this.compressor.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      this.noiseBuffer = this._createNoiseBuffer();
      this.distortionCurve = this._makeDistortionCurve(32);
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    if (!this.unlocked && this.ctx) {
      // Buffer silencieux pour débloquer Safari iOS dès le 1er geste
      try {
        const buffer = this.ctx.createBuffer(1, 1, 22050);
        const src = this.ctx.createBufferSource();
        src.buffer = buffer;
        src.connect(this.ctx.destination);
        src.start(0);
        this.unlocked = true;
      } catch (_) {
        // Ignorer si déjà actif
      }
    }

    return true;
  }

  _createNoiseBuffer() {
    const length = this.ctx.sampleRate * 1.5;
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  _makeDistortionCurve(amount) {
    const samples = 256;
    const curve = new Float32Array(samples);
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / samples - 1;
      curve[i] = ((3 + amount) * x * 20 * (Math.PI / 180)) / (Math.PI + amount * Math.abs(x));
    }
    return curve;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.85, this.ctx.currentTime, 0.02);
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  setInstrument(instrumentId) {
    this.instrument = instrumentId || 'guitar';
  }

  setIntensity(geysersControlled) {
    const clamped = Math.max(0, Math.min(3, geysersControlled));
    this.intensity = clamped;
    // Le tempo reste centré sur 120 BPM et monte légèrement avec l'euphorie de la foule
    this.bpm = this.baseBpm + clamped * 3;
  }

  setOnBeat(callback) {
    this.onBeatCallback = callback;
  }

  startMusic(instrumentId = this.instrument) {
    this.instrument = instrumentId;
    this.unlock();
    this.isPlayingMusic = true;
    this.stepIndex = 0;
    this.beatCount = 0;
    this.lastBeatTrigger = -1;
    this.fallbackStartMs = performance.now();

    if (this.ctx) {
      this.nextStepTime = this.ctx.currentTime + 0.06;
      this.musicStartCtxTime = this.nextStepTime;
    }

    if (this.schedulerTimer) clearInterval(this.schedulerTimer);
    this.schedulerTimer = setInterval(() => this._scheduler(), this.lookaheadMs);
  }

  stopMusic() {
    this.isPlayingMusic = false;
    if (this.schedulerTimer) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
  }

  /**
   * Retourne la phase musicale continue [0..1) pour synchroniser la danse 3D,
   * les lasers, la foule et le cooldown du Pointé (4 temps).
   */
  getBeatState() {
    const secPerBeat = 60 / this.bpm;
    let elapsedSec;
    if (this.ctx && this.isPlayingMusic && this.ctx.state === 'running') {
      elapsedSec = Math.max(0, this.ctx.currentTime - this.musicStartCtxTime);
    } else {
      elapsedSec = (performance.now() - this.fallbackStartMs) / 1000;
    }
    const exactBeats = elapsedSec / secPerBeat;
    const beatIndex = Math.floor(exactBeats);
    const beatPhase = exactBeats - beatIndex;
    const beatPulse = Math.pow(1 - beatPhase, 3); // Pic vif sur chaque temps

    if (beatIndex !== this.lastBeatTrigger) {
      this.lastBeatTrigger = beatIndex;
      this.beatCount = beatIndex;
      if (this.onBeatCallback) {
        this.onBeatCallback(beatIndex, this.bpm);
      }
    }

    return {
      bpm: this.bpm,
      secPerBeat,
      exactBeats,
      beatIndex,
      beatPhase,
      beatPulse,
      intensity: this.intensity,
    };
  }

  _scheduler() {
    if (!this.isPlayingMusic || !this.ctx || this.ctx.state !== 'running') return;
    while (this.nextStepTime < this.ctx.currentTime + this.scheduleAheadSec) {
      this._scheduleStep(this.stepIndex, this.nextStepTime);
      const secPer16th = 60 / this.bpm / 4;
      this.nextStepTime += secPer16th;
      this.stepIndex = (this.stepIndex + 1) % 32;
    }
  }

  _scheduleStep(step, time) {
    const step16 = step % 16;

    if (this.instrument === 'guitar') {
      this._scheduleRockStep(step, step16, time);
    } else if (this.instrument === 'dj') {
      this._scheduleElectroStep(step, step16, time);
    } else {
      this._scheduleSynthwaveStep(step, step16, time);
    }
  }

  // ---------- 1. GUITARE ÉLECTRIQUE (Rock / Metal) ----------
  _scheduleRockStep(step, s, time) {
    // Batterie rock énergique
    if (s === 0 || s === 6 || s === 8 || (this.intensity >= 2 && s === 14)) {
      this._kick(time, 0.78, 128, 42);
    }
    if (s === 4 || s === 12) {
      this._snare(time, 0.45, 210);
    }
    if (s % 2 === 0 || (this.intensity >= 1 && s % 2 === 1)) {
      this._hihat(time, s % 4 === 2 ? 0.14 : 0.08, s % 4 === 2 ? 0.08 : 0.035);
    }

    // Basse & Power Chords saturés
    const bassProg = [
      NOTE_FREQ.E1, 0, NOTE_FREQ.E1, 0, NOTE_FREQ.G1, 0, NOTE_FREQ.E1, NOTE_FREQ.A1,
      NOTE_FREQ.E1, 0, NOTE_FREQ.E1, 0, NOTE_FREQ.B1, 0, NOTE_FREQ.A1, NOTE_FREQ.G1,
    ];
    const bassNote = bassProg[s];
    if (bassNote) {
      this._rockGuitarNote(time, bassNote, 0.22, 0.24, true);
      if (s === 0 || s === 4 || s === 8 || s === 12) {
        // Quinte power-chord
        this._rockGuitarNote(time, bassNote * 1.5, 0.2, 0.14, true);
      }
    }

    // Riff lead supplémentaire quand le joueur contrôle des geysers
    if (this.intensity >= 1) {
      const riff = [
        NOTE_FREQ.E3, 0, NOTE_FREQ.G3, 0, NOTE_FREQ.A3, NOTE_FREQ.G3, NOTE_FREQ.E3, 0,
        NOTE_FREQ.B3, 0, NOTE_FREQ.A3, 0, NOTE_FREQ.G3, 0, NOTE_FREQ.E3, NOTE_FREQ.D3,
      ];
      const lead = riff[s];
      if (lead && (this.intensity >= 2 || s % 4 === 0 || s === 6)) {
        this._rockGuitarNote(time, lead, 0.18, 0.11 + this.intensity * 0.025, false);
      }
    }
  }

  // ---------- 2. PLATINES DJ (Électro / Bass) ----------
  _scheduleElectroStep(step, s, time) {
    // 4-on-the-floor massif
    if (s % 4 === 0) {
      this._kick(time, 0.88, 155, 38);
    }
    if (s === 4 || s === 12) {
      this._clap(time, 0.32);
    }
    if (s % 4 === 2) {
      this._hihat(time, 0.16, 0.11);
    } else if (this.intensity >= 1 && s % 2 === 1) {
      this._hihat(time, 0.07, 0.03);
    }

    // Sub wobble bass
    const bassLine = [
      NOTE_FREQ.F1, 0, NOTE_FREQ.F1, NOTE_FREQ.G1, 0, 0, NOTE_FREQ.F1, 0,
      NOTE_FREQ.C2, 0, NOTE_FREQ.A1, 0, NOTE_FREQ.G1, 0, NOTE_FREQ.F1, NOTE_FREQ.E1,
    ];
    const bNote = bassLine[s];
    if (bNote) {
      this._wobbleBass(time, bNote, 0.24, 0.32);
    }

    // Stabs électro acides
    if (this.intensity >= 1 || s === 0 || s === 6 || s === 10) {
      const stabs = [
        NOTE_FREQ.C4, 0, 0, NOTE_FREQ.F4, 0, 0, NOTE_FREQ.G4, 0,
        0, 0, NOTE_FREQ.A4, 0, NOTE_FREQ.G4, 0, NOTE_FREQ.F4, 0,
      ];
      const stab = stabs[s];
      if (stab) {
        this._electroStab(time, stab, 0.13, 0.11 + this.intensity * 0.025);
      }
    }
  }

  // ---------- 3. SYNTHÉTISEUR (Synthwave) ----------
  _scheduleSynthwaveStep(step, s, time) {
    if (s % 4 === 0) {
      this._kick(time, 0.78, 138, 44);
    }
    if (s === 4 || s === 12) {
      this._snare(time, 0.48, 185, 0.22); // Snare gated rétro
    }
    if (s % 2 === 0) {
      this._hihat(time, 0.09, 0.04);
    }

    // Basse analogique en croches (8th notes)
    const bar = Math.floor(step / 16);
    const root = bar === 0
      ? (s < 8 ? NOTE_FREQ.A1 : NOTE_FREQ.F1)
      : (s < 8 ? NOTE_FREQ.C2 : NOTE_FREQ.G1);
    if (s % 2 === 0) {
      this._synthBass(time, root, 0.19, 0.28);
    }

    // Arpège synthwave lumineux
    const arpChords = bar === 0
      ? (s < 8 ? [NOTE_FREQ.A3, NOTE_FREQ.C4, NOTE_FREQ.E4, NOTE_FREQ.A4] : [NOTE_FREQ.F3, NOTE_FREQ.A3, NOTE_FREQ.C4, NOTE_FREQ.F4])
      : (s < 8 ? [NOTE_FREQ.C4, NOTE_FREQ.E4, NOTE_FREQ.G4, NOTE_FREQ.C5] : [NOTE_FREQ.G3, NOTE_FREQ.B3, NOTE_FREQ.D4, NOTE_FREQ.G4]);

    if (this.intensity >= 1 || s % 2 === 0) {
      const note = arpChords[s % 4];
      this._synthArp(time, note, 0.16, 0.09 + this.intensity * 0.024);
    }
  }

  // ---------- Voix de synthèse légères ----------

  _kick(time, gainVal, startFreq, endFreq) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startFreq, time);
    osc.frequency.exponentialRampToValueAtTime(endFreq, time + 0.11);

    gain.gain.setValueAtTime(gainVal, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.22);

    osc.connect(gain);
    gain.connect(this.musicGain);
    osc.start(time);
    osc.stop(time + 0.23);
  }

  _snare(time, gainVal, toneFreq = 200, decay = 0.16) {
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 1100;

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(gainVal, time);
    nGain.gain.exponentialRampToValueAtTime(0.001, time + decay);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.musicGain);
    noise.start(time);
    noise.stop(time + decay + 0.02);

    const osc = this.ctx.createOscillator();
    const oGain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(toneFreq, time);
    osc.frequency.exponentialRampToValueAtTime(90, time + 0.09);
    oGain.gain.setValueAtTime(gainVal * 0.7, time);
    oGain.gain.exponentialRampToValueAtTime(0.001, time + 0.1);
    osc.connect(oGain);
    oGain.connect(this.musicGain);
    osc.start(time);
    osc.stop(time + 0.11);
  }

  _clap(time, gainVal) {
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1600;
    filter.Q.value = 1.6;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(gainVal, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.12);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicGain);
    noise.start(time);
    noise.stop(time + 0.13);
  }

  _hihat(time, gainVal, decay) {
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 6800;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(gainVal, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + decay);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicGain);
    noise.start(time);
    noise.stop(time + decay + 0.01);
  }

  _rockGuitarNote(time, freq, dur, gainVal, heavy) {
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);

    const shaper = this.ctx.createWaveShaper();
    shaper.curve = this.distortionCurve;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(heavy ? 1150 + this.intensity * 300 : 2400, time);
    filter.Q.value = 2.2;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(gainVal, time + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);

    osc.connect(shaper);
    shaper.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicGain);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  _wobbleBass(time, freq, dur, gainVal) {
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 5.5;
    filter.frequency.setValueAtTime(160, time);
    filter.frequency.exponentialRampToValueAtTime(900 + this.intensity * 260, time + dur * 0.45);
    filter.frequency.exponentialRampToValueAtTime(180, time + dur);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(gainVal, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicGain);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  _electroStab(time, freq, dur, gainVal) {
    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(freq, time);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freq * 2.2, time);
    filter.Q.value = 2.4;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(gainVal, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicGain);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  _synthBass(time, freq, dur, gainVal) {
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(720 + this.intensity * 220, time);
    filter.frequency.exponentialRampToValueAtTime(180, time + dur);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(gainVal, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicGain);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  _synthArp(time, freq, dur, gainVal) {
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(gainVal, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);
    osc.connect(gain);
    gain.connect(this.musicGain);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  // ---------- SFX DIÉGÉTIQUES (Pointé, Explosions, Foule, Éditeur) ----------

  playPlaceModule(type) {
    if (!this.unlock() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const pitchMap = { structure: 180, amp: 130, laser: 520, pyro: 260 };
    const base = pitchMap[type] || 240;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type === 'laser' ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.9, now + 0.11);
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  playRemoveModule() {
    if (!this.unlock() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.11);
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  playError() {
    if (!this.unlock() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.setValueAtTime(110, now + 0.06);
    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  playInstrumentPreview(instrumentId) {
    if (!this.unlock() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const notes = instrumentId === 'guitar'
      ? [NOTE_FREQ.E2, NOTE_FREQ.B2, NOTE_FREQ.E3]
      : instrumentId === 'dj'
        ? [NOTE_FREQ.F2, NOTE_FREQ.C3, NOTE_FREQ.F3]
        : [NOTE_FREQ.A3, NOTE_FREQ.C4, NOTE_FREQ.E4, NOTE_FREQ.A4];

    notes.forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = instrumentId === 'guitar' ? 'sawtooth' : instrumentId === 'dj' ? 'square' : 'triangle';
      const t = now + idx * 0.055;
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.18, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.25);
    });
  }

  playConcertLaunch() {
    if (!this.unlock() || !this.ctx) return;
    const now = this.ctx.currentTime;
    // Rugissement de la foule + explosion pyrotechnique d'ouverture
    this._crowdRoar(now, 1.3, 0.36);
    this.playExplosion(true);
    this.playInstrumentPreview(this.instrument);
  }

  playPointShot(groove = 0) {
    if (!this.unlock() || !this.ctx) return;
    const now = this.ctx.currentTime;

    // Laser / onde sonore signature du Pointé Destructeur
    const osc = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc2.type = 'sine';
    const topFreq = 1150 + groove * 450;
    osc.frequency.setValueAtTime(topFreq, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.34);

    osc2.frequency.setValueAtTime(topFreq * 1.5, now);
    osc2.frequency.exponentialRampToValueAtTime(75, now + 0.34);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1600, now);
    filter.frequency.exponentialRampToValueAtTime(280, now + 0.32);
    filter.Q.value = 3.2;

    gain.gain.setValueAtTime(0.45 + groove * 0.15, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

    osc.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);

    osc.start(now);
    osc2.start(now);
    osc.stop(now + 0.38);
    osc2.stop(now + 0.38);
  }

  playExplosion(big = false) {
    if (!this.unlock() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const dur = big ? 0.9 : 0.52;

    // Onde de bruit filtrée (explosion physique)
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(big ? 1900 : 1400, now);
    filter.frequency.exponentialRampToValueAtTime(95, now + dur);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(big ? 0.72 : 0.48, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    noise.start(now);
    noise.stop(now + dur + 0.04);

    // Impact sub-bass
    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(big ? 120 : 95, now);
    sub.frequency.exponentialRampToValueAtTime(26, now + dur * 0.7);
    subGain.gain.setValueAtTime(big ? 0.75 : 0.5, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + dur * 0.75);
    sub.connect(subGain);
    subGain.connect(this.sfxGain);
    sub.start(now);
    sub.stop(now + dur * 0.78);
  }

  playAmpPulse() {
    if (!this.unlock() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(92, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.24);
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.28);
  }

  playPyroShot() {
    if (!this.unlock() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(900, now);
    filter.frequency.exponentialRampToValueAtTime(220, now + 0.24);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    noise.start(now);
    noise.stop(now + 0.27);
  }

  playGeyserCapture(isPlayer) {
    if (!this.unlock() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const notes = isPlayer
      ? [NOTE_FREQ.C4, NOTE_FREQ.E4, NOTE_FREQ.G4, NOTE_FREQ.C5]
      : [NOTE_FREQ.E3, NOTE_FREQ.D3, NOTE_FREQ.C3];

    notes.forEach((f, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = isPlayer ? 'triangle' : 'sawtooth';
      const t = now + i * 0.06;
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.2, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.3);
    });

    if (isPlayer) {
      this._crowdRoar(now, 0.85, 0.24);
    }
  }

  playSummon() {
    if (!this.unlock() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(260, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.14);
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  playOrder(orderMode) {
    if (!this.unlock() || !this.ctx) return;
    const now = this.ctx.currentTime;
    const freqs = orderMode === 'charge' ? [330, 495] : [440, 330];
    freqs.forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      const t = now + idx * 0.07;
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.2, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.15);
    });
  }

  playVictory() {
    if (!this.unlock() || !this.ctx) return;
    const now = this.ctx.currentTime;
    this._crowdRoar(now, 2.0, 0.42);
    [NOTE_FREQ.C4, NOTE_FREQ.E4, NOTE_FREQ.G4, NOTE_FREQ.C5, NOTE_FREQ.E5].forEach((f, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.09;
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.24, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.65);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.68);
    });
  }

  playDefeat() {
    if (!this.unlock() || !this.ctx) return;
    const now = this.ctx.currentTime;
    [NOTE_FREQ.E3, NOTE_FREQ.D3, NOTE_FREQ.C3, NOTE_FREQ.B2].forEach((f, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      const t = now + i * 0.14;
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.18, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.45);
    });
  }

  _crowdRoar(startTime, duration, gainVal) {
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(650, startTime);
    filter.frequency.linearRampToValueAtTime(1150, startTime + duration * 0.4);
    filter.frequency.linearRampToValueAtTime(520, startTime + duration);
    filter.Q.value = 1.2;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.linearRampToValueAtTime(gainVal, startTime + 0.18);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    noise.start(startTime);
    noise.stop(startTime + duration + 0.05);
  }
}
