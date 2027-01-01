import type { EnvironmentPreset } from './rules';
import type { AudioZone } from './worldData';

/**
 * Procedural Web Audio synthesizer (zero external MP3 downloads):
 * - Engine inline-6 note, drift tire screech (slip-angle pitch), boost turbine
 * - Location & weather spatial ambience crossfading (ocean waves, city hum,
 *   park/hill wind + bird chirps, rain patter + distant thunder, night crickets)
 * - Interactive SFX: door thud [E], cash register, robbery alarm chime,
 *   spatial wobbling police siren, horn, checkpoint chime, impact thud
 */
export class GameAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private skidSource: AudioBufferSourceNode | null = null;
  private skidFilter: BiquadFilterNode | null = null;
  private skidGain: GainNode | null = null;
  private boostOsc: OscillatorNode | null = null;
  private boostGain: GainNode | null = null;

  // Spatial environment ambience loops
  private oceanSource: AudioBufferSourceNode | null = null;
  private oceanGain: GainNode | null = null;
  private oceanLfo: OscillatorNode | null = null;
  private citySource: AudioBufferSourceNode | null = null;
  private cityGain: GainNode | null = null;
  private windSource: AudioBufferSourceNode | null = null;
  private windGain: GainNode | null = null;
  private rainSource: AudioBufferSourceNode | null = null;
  private rainGain: GainNode | null = null;

  // Spatial wobbling police siren
  private sirenOsc: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;
  private sirenPhase = 0;

  // Timers for sparse natural ambience events (birds, gulls, crickets, thunder, distant city siren)
  private birdTimer = 2.5;
  private gullTimer = 4.0;
  private cricketTimer = 1.1;
  private thunderTimer = 11.0;
  private distantSirenTimer = 14.0;

  private muted = false;
  private initialized = false;
  private active = false;

  unlock(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.34;
      master.connect(ctx.destination);
      this.masterGain = master;

      // Engine harmonic drone (dual saw/triangle through resonant lowpass)
      const engFilter = ctx.createBiquadFilter();
      engFilter.type = 'lowpass';
      engFilter.frequency.value = 280;
      engFilter.Q.value = 2.2;

      const engGain = ctx.createGain();
      engGain.gain.value = 0;

      const osc1 = ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc1.frequency.value = 54;

      const osc2 = ctx.createOscillator();
      osc2.type = 'triangle';
      osc2.frequency.value = 108;

      osc1.connect(engFilter);
      osc2.connect(engFilter);
      engFilter.connect(engGain);
      engGain.connect(master);

      osc1.start();
      osc2.start();

      this.engineOsc1 = osc1;
      this.engineOsc2 = osc2;
      this.engineFilter = engFilter;
      this.engineGain = engGain;

      // Shared white-noise & warm pink-noise buffers
      const bufSize = ctx.sampleRate * 2;
      const whiteBuf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const pinkBuf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const wData = whiteBuf.getChannelData(0);
      const pData = pinkBuf.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < bufSize; i++) {
        const w = Math.random() * 2 - 1;
        wData[i] = w;
        b0 = 0.997 * b0 + w * 0.029;
        b1 = 0.985 * b1 + w * 0.032;
        b2 = 0.95 * b2 + w * 0.048;
        pData[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + w * 0.14) * 0.65));
      }

      // Drift tire screech loop
      const skidSource = ctx.createBufferSource();
      skidSource.buffer = whiteBuf;
      skidSource.loop = true;

      const skidFilter = ctx.createBiquadFilter();
      skidFilter.type = 'bandpass';
      skidFilter.frequency.value = 1350;
      skidFilter.Q.value = 4.5;

      const skidGain = ctx.createGain();
      skidGain.gain.value = 0;

      skidSource.connect(skidFilter);
      skidFilter.connect(skidGain);
      skidGain.connect(master);
      skidSource.start();

      this.skidSource = skidSource;
      this.skidFilter = skidFilter;
      this.skidGain = skidGain;

      // Subtle turbo/boost whine
      const boostOsc = ctx.createOscillator();
      boostOsc.type = 'sine';
      boostOsc.frequency.value = 180;

      const boostGain = ctx.createGain();
      boostGain.gain.value = 0;

      boostOsc.connect(boostGain);
      boostGain.connect(master);
      boostOsc.start();

      this.boostOsc = boostOsc;
      this.boostGain = boostGain;

      // 1. Ocean Waves (lowpass pink noise modulated by slow rolling swell LFO)
      const oceanSource = ctx.createBufferSource();
      oceanSource.buffer = pinkBuf;
      oceanSource.loop = true;
      const oceanFilter = ctx.createBiquadFilter();
      oceanFilter.type = 'lowpass';
      oceanFilter.frequency.value = 340;
      const oceanLfo = ctx.createOscillator();
      oceanLfo.frequency.value = 0.14;
      const oceanLfoDepth = ctx.createGain();
      oceanLfoDepth.gain.value = 190;
      oceanLfo.connect(oceanLfoDepth);
      oceanLfoDepth.connect(oceanFilter.frequency);
      const oceanGain = ctx.createGain();
      oceanGain.gain.value = 0;
      oceanSource.connect(oceanFilter);
      oceanFilter.connect(oceanGain);
      oceanGain.connect(master);
      oceanSource.start();
      oceanLfo.start();
      this.oceanSource = oceanSource;
      this.oceanGain = oceanGain;
      this.oceanLfo = oceanLfo;

      // 2. City Traffic Hum (warm distant urban bandpass drone)
      const citySource = ctx.createBufferSource();
      citySource.buffer = pinkBuf;
      citySource.loop = true;
      const cityFilter = ctx.createBiquadFilter();
      cityFilter.type = 'bandpass';
      cityFilter.frequency.value = 165;
      cityFilter.Q.value = 0.9;
      const cityGain = ctx.createGain();
      cityGain.gain.value = 0;
      citySource.connect(cityFilter);
      cityFilter.connect(cityGain);
      cityGain.connect(master);
      citySource.start();
      this.citySource = citySource;
      this.cityGain = cityGain;

      // 3. Park & Coastal Hill Wind Breeze
      const windSource = ctx.createBufferSource();
      windSource.buffer = pinkBuf;
      windSource.loop = true;
      const windFilter = ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 540;
      windFilter.Q.value = 1.8;
      const windGain = ctx.createGain();
      windGain.gain.value = 0;
      windSource.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(master);
      windSource.start();
      this.windSource = windSource;
      this.windGain = windGain;

      // 4. Rain Patter (crisp high-shelf noise bed)
      const rainSource = ctx.createBufferSource();
      rainSource.buffer = whiteBuf;
      rainSource.loop = true;
      const rainFilter = ctx.createBiquadFilter();
      rainFilter.type = 'bandpass';
      rainFilter.frequency.value = 2650;
      rainFilter.Q.value = 0.65;
      const rainGain = ctx.createGain();
      rainGain.gain.value = 0;
      rainSource.connect(rainFilter);
      rainFilter.connect(rainGain);
      rainGain.connect(master);
      rainSource.start();
      this.rainSource = rainSource;
      this.rainGain = rainGain;

      // 5. Spatial Police Siren (wobbling dual-tone wail scaled by cruiser proximity)
      const sirenOsc = ctx.createOscillator();
      sirenOsc.type = 'triangle';
      sirenOsc.frequency.value = 720;
      const sirenGain = ctx.createGain();
      sirenGain.gain.value = 0;
      sirenOsc.connect(sirenGain);
      sirenGain.connect(master);
      sirenOsc.start();
      this.sirenOsc = sirenOsc;
      this.sirenGain = sirenGain;

      this.initialized = true;
    } catch {
      // Audio unavailable (headless / restricted environment)
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.34, this.ctx.currentTime, 0.04);
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  setActive(active: boolean): void {
    this.active = active;
    if (!active) {
      this.silenceLoops();
    }
  }

  private silenceLoops(): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.engineGain?.gain.setTargetAtTime(0, t, 0.06);
    this.skidGain?.gain.setTargetAtTime(0, t, 0.05);
    this.boostGain?.gain.setTargetAtTime(0, t, 0.05);
    this.sirenGain?.gain.setTargetAtTime(0, t, 0.08);
  }

  update(
    speedMs: number,
    driftIntensity: number,
    isBoosting: boolean,
    isAccelerating: boolean,
    rpm = 1200,
    slipAngle = 0
  ): void {
    if (!this.initialized || !this.ctx || !this.active) return;
    if (this.ctx.state === 'suspended') return;

    const t = this.ctx.currentTime;
    const absSpeed = Math.abs(speedMs);
    const speedNorm = Math.min(1, absSpeed / 70);
    const rpmNorm = Math.max(0, Math.min(1, (rpm - 850) / 6800));

    // Sawtooth + perfect-fifth harmonic for classic BMW E36 inline-6 rasp mapped to real RPM
    const baseFreq = 46 + rpmNorm * 116 + (isBoosting ? 22 : 0);

    this.engineOsc1?.frequency.setTargetAtTime(baseFreq, t, 0.035);
    this.engineOsc2?.frequency.setTargetAtTime(baseFreq * 1.498, t, 0.035);
    this.engineFilter?.frequency.setTargetAtTime(
      240 + rpmNorm * 1240 + (isAccelerating ? 320 : 0),
      t,
      0.045
    );
    this.engineGain?.gain.setTargetAtTime(
      0.075 + rpmNorm * 0.14 + (isAccelerating ? 0.055 : 0),
      t,
      0.045
    );

    // Tire screech pitch tied cleanly to drift slip angle
    const slipNorm = Math.min(1, Math.abs(slipAngle) / 0.85);
    const skidAmt = driftIntensity > 0.12 ? Math.min(0.24, driftIntensity * 0.21) : 0;
    this.skidGain?.gain.setTargetAtTime(skidAmt, t, 0.03);
    this.skidFilter?.frequency.setTargetAtTime(
      1080 + driftIntensity * 340 + slipNorm * 580,
      t,
      0.04
    );

    // Boost turbine whistle
    this.boostGain?.gain.setTargetAtTime(isBoosting ? 0.085 : 0, t, 0.04);
    this.boostOsc?.frequency.setTargetAtTime(210 + speedNorm * 460, t, 0.05);
  }

  /**
   * Real-time spatial ambience crossfader driven by location zone and active weather preset.
   */
  updateAmbience(envId: EnvironmentPreset, zone: AudioZone, dt: number): void {
    if (!this.initialized || !this.ctx || !this.masterGain) return;
    if (this.ctx.state === 'suspended' || this.muted) return;

    const t = this.ctx.currentTime;
    const isRain = envId === 'rain';
    const isNight = envId === 'night';
    const isDayOrSunset = envId === 'day' || envId === 'sunset';

    const oceanTarget = zone === 'coast' ? 0.19 : zone === 'hill' ? 0.08 : 0.025;
    const cityTarget = zone === 'city' ? 0.11 : zone === 'park' ? 0.045 : 0.02;
    const windTarget = zone === 'hill' ? 0.12 : zone === 'park' ? 0.065 : isRain ? 0.08 : 0.02;
    const rainTarget = isRain ? 0.14 : 0.0;

    this.oceanGain?.gain.setTargetAtTime(oceanTarget, t, 0.35);
    this.cityGain?.gain.setTargetAtTime(cityTarget, t, 0.35);
    this.windGain?.gain.setTargetAtTime(windTarget, t, 0.35);
    this.rainGain?.gain.setTargetAtTime(rainTarget, t, 0.3);

    // Sparse natural bird chirps in park & hills during Day / Sunset
    if (isDayOrSunset && (zone === 'park' || zone === 'hill')) {
      this.birdTimer -= dt;
      if (this.birdTimer <= 0) {
        this.birdTimer = 2.6 + Math.random() * 4.2;
        this.playBirdChirp();
      }
    }

    // Coastal seagull cries along Miami Beach, causeway & harbor
    if (isDayOrSunset && zone === 'coast') {
      this.gullTimer -= dt;
      if (this.gullTimer <= 0) {
        this.gullTimer = 4.2 + Math.random() * 5.5;
        this.playSeagullCry();
      }
    }

    // Faint distant city siren echo in Downtown at night for big-city atmosphere
    if (isNight && zone === 'city') {
      this.distantSirenTimer -= dt;
      if (this.distantSirenTimer <= 0) {
        this.distantSirenTimer = 16 + Math.random() * 20;
        this.playDistantCitySiren();
      }
    }

    // Soft rhythmic night crickets in parks, hills & quiet night streets
    if (isNight && (zone === 'park' || zone === 'hill' || zone === 'coast')) {
      this.cricketTimer -= dt;
      if (this.cricketTimer <= 0) {
        this.cricketTimer = 1.4 + Math.random() * 2.1;
        this.playCricketTrill();
      }
    }

    // Distant rolling thunder during Rain preset
    if (isRain) {
      this.thunderTimer -= dt;
      if (this.thunderTimer <= 0) {
        this.thunderTimer = 10 + Math.random() * 14;
        this.playDistantThunder();
      }
    }
  }

  private playBirdChirp(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const base = 2600 + Math.random() * 1200;
    for (let i = 0; i < 2; i++) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      const st = t + i * 0.11;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(base, st);
      osc.frequency.exponentialRampToValueAtTime(base * 1.42, st + 0.06);
      osc.frequency.exponentialRampToValueAtTime(base * 0.92, st + 0.1);
      g.gain.setValueAtTime(0.0005, st);
      g.gain.linearRampToValueAtTime(0.032, st + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0005, st + 0.11);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(st);
      osc.stop(st + 0.12);
    }
  }

  private playCricketTrill(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    for (let i = 0; i < 4; i++) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      const st = t + i * 0.055;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(4150 + Math.random() * 180, st);
      g.gain.setValueAtTime(0.0004, st);
      g.gain.linearRampToValueAtTime(0.018, st + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0004, st + 0.042);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(st);
      osc.stop(st + 0.048);
    }
  }

  private playDistantThunder(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 110;
    osc.frequency.setValueAtTime(52, t);
    osc.frequency.exponentialRampToValueAtTime(28, t + 2.2);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.14, t + 0.25);
    g.gain.exponentialRampToValueAtTime(0.001, t + 2.6);
    osc.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 2.7);
  }

  private playSeagullCry(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    const base = 1480 + Math.random() * 340;
    osc.frequency.setValueAtTime(base * 0.88, t);
    osc.frequency.exponentialRampToValueAtTime(base * 1.18, t + 0.16);
    osc.frequency.exponentialRampToValueAtTime(base * 0.72, t + 0.56);
    g.gain.setValueAtTime(0.0005, t);
    g.gain.linearRampToValueAtTime(0.022, t + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0005, t + 0.6);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.64);
  }

  private playDistantCitySiren(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    filter.type = 'lowpass';
    filter.frequency.value = 950;
    osc.frequency.setValueAtTime(580, t);
    osc.frequency.linearRampToValueAtTime(840, t + 1.1);
    osc.frequency.linearRampToValueAtTime(590, t + 2.2);
    g.gain.setValueAtTime(0.0004, t);
    g.gain.linearRampToValueAtTime(0.018, t + 0.6);
    g.gain.exponentialRampToValueAtTime(0.0004, t + 2.5);
    osc.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 2.6);
  }

  /**
   * Spatial police siren wobble getting louder and clearer as cruisers close in.
   */
  updatePoliceSiren(nearestDist: number, active: boolean, dt: number): void {
    if (!this.initialized || !this.ctx || !this.sirenOsc || !this.sirenGain) return;
    const t = this.ctx.currentTime;
    if (!active || this.muted || !Number.isFinite(nearestDist)) {
      this.sirenGain.gain.setTargetAtTime(0, t, 0.08);
      return;
    }
    this.sirenPhase += dt * 4.4;
    const prox = Math.max(0, Math.min(1, 1 - nearestDist / 160));
    const freq = 670 + Math.sin(this.sirenPhase) * 230;
    this.sirenOsc.frequency.setTargetAtTime(freq, t, 0.03);
    this.sirenGain.gain.setTargetAtTime(prox * prox * 0.14, t, 0.06);
  }

  /**
   * Muffled BMW door thud + metallic latch click on [E] enter/exit.
   */
  playDoorThud(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.11);
    g.gain.setValueAtTime(0.32, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.15);

    // Metallic latch click
    const latch = this.ctx.createOscillator();
    const lg = this.ctx.createGain();
    latch.type = 'square';
    latch.frequency.setValueAtTime(1180, t + 0.015);
    latch.frequency.exponentialRampToValueAtTime(520, t + 0.045);
    lg.gain.setValueAtTime(0.06, t + 0.015);
    lg.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    latch.connect(lg);
    lg.connect(this.masterGain);
    latch.start(t + 0.015);
    latch.stop(t + 0.055);
  }

  /**
   * Classic metallic cash register cha-ching bell on mission rewards & robberies.
   */
  playCashRegister(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const bells = [
      { f: 1567.98, dt: 0, d: 0.45 },
      { f: 2093.0, dt: 0.075, d: 0.65 },
      { f: 3135.96, dt: 0.08, d: 0.55 },
    ];
    for (const b of bells) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(b.f, t + b.dt);
      g.gain.setValueAtTime(0.001, t + b.dt);
      g.gain.linearRampToValueAtTime(0.22, t + b.dt + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, t + b.dt + b.d);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t + b.dt);
      osc.stop(t + b.dt + b.d + 0.02);
    }
  }

  /**
   * Two-tone store robbery alarm pulse.
   */
  playAlarmChime(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      const st = t + i * 0.22;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(i % 2 === 0 ? 880 : 660, st);
      g.gain.setValueAtTime(0.001, st);
      g.gain.linearRampToValueAtTime(0.18, st + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, st + 0.18);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(st);
      osc.stop(st + 0.2);
    }
  }

  playCheckpoint(isFinalOfLap: boolean): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const notes = isFinalOfLap ? [523.25, 659.25, 783.99, 1046.5] : [587.33, 880];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      const start = t + idx * 0.065;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.26, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.36);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(start);
      osc.stop(start + 0.38);
    });
  }

  playImpact(strength: number): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    const clamped = Math.min(1, Math.max(0.15, strength));
    osc.frequency.setValueAtTime(115, t);
    osc.frequency.exponentialRampToValueAtTime(36, t + 0.14);
    gain.gain.setValueAtTime(0.32 * clamped, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.2);
  }

  playHorn(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const bursts: [number, number][] = [
      [t, 0.14],
      [t + 0.19, 0.2],
    ];
    for (const [start, dur] of bursts) {
      for (const freq of [392, 494]) {
        const osc = this.ctx.createOscillator();
        const filter = this.ctx.createBiquadFilter();
        const gain = this.ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, start);
        filter.type = 'bandpass';
        filter.frequency.value = 920;
        filter.Q.value = 1.6;
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.095, start + 0.015);
        gain.gain.setValueAtTime(0.085, start + dur - 0.025);
        gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.masterGain);
        osc.start(start);
        osc.stop(start + dur + 0.02);
      }
    }
  }

  dispose(): void {
    try {
      this.engineOsc1?.stop();
      this.engineOsc2?.stop();
      this.skidSource?.stop();
      this.boostOsc?.stop();
      this.oceanSource?.stop();
      this.oceanLfo?.stop();
      this.citySource?.stop();
      this.windSource?.stop();
      this.rainSource?.stop();
      this.sirenOsc?.stop();
      void this.ctx?.close();
    } catch {
      // Ignore already-stopped nodes
    }
    this.ctx = null;
    this.initialized = false;
  }
}
