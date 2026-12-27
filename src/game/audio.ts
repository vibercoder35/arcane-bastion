/**
 * Tiny Web Audio synth. Every sound is built from oscillators and filtered
 * noise bursts, so the app ships no audio files and works offline.
 */

export type SfxName =
  | 'click'
  | 'select'
  | 'toggle'
  | 'bolt'
  | 'fireball'
  | 'nova'
  | 'lightning'
  | 'explosion'
  | 'crit'
  | 'hit'
  | 'kill'
  | 'bossDeath'
  | 'wallHit'
  | 'wallHeavy'
  | 'arrow'
  | 'windup'
  | 'ward'
  | 'heal'
  | 'blink'
  | 'enrage'
  | 'bossSpawn'
  | 'levelUp'
  | 'draftPick'
  | 'waveClear'
  | 'victory'
  | 'defeat'
  | 'learn'
  | 'buy'
  | 'deny'
  | 'import'
  | 'install'
  | 'aegis'
  | 'sigil'
  | 'sigilBlast'
  | 'lance'
  | 'sentry'
  | 'siphon'
  | 'curse'
  | 'portal';

/** Background music modes. `boss` adds a low pulse layer to the run track. */
export type MusicMode = 'silent' | 'menu' | 'run' | 'boss';

export interface MusicNote {
  /** Pitch in Hz. */
  freq: number;
  /** Start offset from the start of the bar, in seconds. */
  at: number;
  /** Length in seconds, including the release. */
  dur: number;
  type: OscillatorType;
  /** Peak gain. */
  vol: number;
  /** Attack time in seconds. */
  attack: number;
  /** Release time in seconds. */
  release: number;
  /** When set, the pitch slides to this frequency by the end of the note. */
  toFreq?: number;
  /** Low-pass cutoff in Hz. 0 or missing means no filter. */
  cutoff?: number;
  /** Detune in cents. */
  detune?: number;
}

/** Length of one music bar in seconds: four beats at 75 per minute. */
export const MUSIC_BAR_SECONDS = 3.2;
/** Music bus gain. Kept well below the master so music stays a quiet bed. */
export const MUSIC_VOLUME = 0.75;

interface MusicChord {
  pad: number[];
  arp: number[];
  bass: number;
}

/** A calm four-bar loop in A minor: Am, F, C, G. */
const MUSIC_CHORDS: MusicChord[] = [
  { pad: [110, 130.81, 164.81], arp: [220, 261.63, 329.63, 440, 329.63, 261.63, 220, 164.81], bass: 55 },
  { pad: [87.31, 110, 130.81], arp: [174.61, 220, 261.63, 349.23, 261.63, 220, 174.61, 130.81], bass: 43.65 },
  { pad: [130.81, 164.81, 196], arp: [261.63, 329.63, 392, 523.25, 392, 329.63, 261.63, 196], bass: 65.41 },
  { pad: [98, 123.47, 146.83], arp: [196, 246.94, 293.66, 392, 293.66, 246.94, 196, 146.83], bass: 49 },
];

/**
 * Pure note plan for one bar of music. The menu track is a soft pad with
 * sparse bells. Run adds a quiet arpeggio. Boss adds a low beat pulse and a
 * dark sustained fifth.
 */
export function musicBarPlan(mode: Exclude<MusicMode, 'silent'>, bar: number): MusicNote[] {
  const index = ((Math.floor(bar) % MUSIC_CHORDS.length) + MUSIC_CHORDS.length) % MUSIC_CHORDS.length;
  const chord = MUSIC_CHORDS[index];
  const notes: MusicNote[] = [];
  for (const freq of chord.pad) {
    notes.push({ freq, at: 0, dur: MUSIC_BAR_SECONDS, type: 'triangle', vol: 0.03, attack: 1.2, release: 0.95, cutoff: 900 });
    notes.push({ freq, at: 0, dur: MUSIC_BAR_SECONDS, type: 'sine', vol: 0.018, attack: 1.5, release: 0.9, cutoff: 1400, detune: 5 });
  }
  if (mode === 'menu') {
    notes.push({ freq: chord.pad[2] * 2, at: 0.2, dur: 2.3, type: 'sine', vol: 0.015, attack: 0.08, release: 0.9 });
    notes.push({ freq: chord.pad[1] * 4, at: 1.9, dur: 1.5, type: 'sine', vol: 0.01, attack: 0.06, release: 0.7 });
    return notes;
  }
  const step = MUSIC_BAR_SECONDS / 8;
  chord.arp.forEach((freq, i) => {
    notes.push({ freq, at: i * step, dur: step * 1.7, type: 'triangle', vol: 0.02, attack: 0.015, release: 0.16, cutoff: 1800 });
  });
  if (mode === 'boss') {
    const beat = MUSIC_BAR_SECONDS / 4;
    for (let i = 0; i < 4; i++) {
      notes.push({ freq: chord.bass * 1.5, at: i * beat, dur: 0.36, type: 'sine', vol: 0.1, attack: 0.008, release: 0.3, toFreq: chord.bass, cutoff: 420 });
    }
    notes.push({ freq: chord.pad[0] * 2, at: 0, dur: MUSIC_BAR_SECONDS, type: 'sawtooth', vol: 0.014, attack: 0.55, release: 0.9, cutoff: 520, detune: -6 });
    notes.push({ freq: chord.pad[2] * 2, at: 0, dur: MUSIC_BAR_SECONDS, type: 'sawtooth', vol: 0.009, attack: 0.75, release: 0.9, cutoff: 620, detune: 6 });
  }
  return notes;
}

const MASTER_VOLUME = 0.62;

const THROTTLE_MS: Partial<Record<SfxName, number>> = {
  click: 30,
  bolt: 48,
  fireball: 85,
  nova: 130,
  lightning: 75,
  explosion: 58,
  crit: 70,
  hit: 42,
  kill: 46,
  wallHit: 72,
  wallHeavy: 95,
  arrow: 90,
  windup: 180,
  ward: 120,
  heal: 160,
  blink: 90,
  aegis: 160,
  sigil: 100,
  sigilBlast: 95,
  lance: 95,
  sentry: 120,
  siphon: 140,
  curse: 180,
  portal: 160,
};

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private musicGain: GainNode | null = null;
  private muted: boolean;
  private musicEnabled: boolean;
  private musicMode: MusicMode = 'silent';
  private musicTimer: number | null = null;
  private nextBarAt = 0;
  private musicBar = 0;
  private lastPlayed = new Map<SfxName, number>();

  constructor(muted = false, music = true) {
    this.muted = muted;
    this.musicEnabled = music;
  }

  get isMuted(): boolean {
    return this.muted;
  }

  /** Call from a user gesture (pointerdown or keydown) to unlock audio. */
  unlock(): void {
    if (!this.ctx) {
      const Ctor: typeof AudioContext | undefined =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      try {
        const ctx = new Ctor();
        const master = ctx.createGain();
        master.gain.value = this.muted ? 0 : MASTER_VOLUME;
        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.value = -16;
        compressor.knee.value = 18;
        compressor.ratio.value = 5;
        compressor.attack.value = 0.004;
        compressor.release.value = 0.18;
        master.connect(compressor);
        compressor.connect(ctx.destination);
        this.ctx = ctx;
        this.master = master;

        // Music bus: its own gain under the master, faded in only while playing.
        const musicGain = ctx.createGain();
        musicGain.gain.value = 0;
        musicGain.connect(master);
        this.musicGain = musicGain;

        // One second of white noise, reused by every noise burst.
        const length = Math.floor(ctx.sampleRate * 1);
        const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
        this.noiseBuffer = buffer;
      } catch {
        return;
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }
    this.syncMusic();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : MASTER_VOLUME, this.ctx.currentTime, 0.02);
    }
  }

  /** Turns the background music on or off without touching sound effects. */
  setMusicEnabled(enabled: boolean): void {
    this.musicEnabled = enabled;
    this.syncMusic();
  }

  /** Picks the music track for the current screen or run state. */
  setMusicMode(mode: MusicMode): void {
    if (this.musicMode === mode) return;
    this.musicMode = mode;
    this.syncMusic();
  }

  /** True while the music scheduler is running (for diagnostics and checks). */
  isMusicRunning(): boolean {
    return this.musicTimer !== null;
  }

  getMusicMode(): MusicMode {
    return this.musicMode;
  }

  private syncMusic(): void {
    const ctx = this.ctx;
    const gain = this.musicGain;
    if (!ctx || !gain) return;
    if (this.musicEnabled && this.musicMode !== 'silent') {
      gain.gain.setTargetAtTime(MUSIC_VOLUME, ctx.currentTime, 0.5);
      if (this.musicTimer === null) {
        this.nextBarAt = ctx.currentTime + 0.08;
        this.musicTimer = window.setInterval(() => this.scheduleMusic(), 250);
        this.scheduleMusic();
      }
    } else {
      gain.gain.setTargetAtTime(0, ctx.currentTime, 0.2);
      if (this.musicTimer !== null) {
        window.clearInterval(this.musicTimer);
        this.musicTimer = null;
      }
    }
  }

  /** Schedules bars a little ahead of the audio clock so timing stays steady. */
  private scheduleMusic(): void {
    const ctx = this.ctx;
    if (!ctx || this.musicTimer === null) return;
    const hidden = typeof document !== 'undefined' && document.hidden;
    if (!this.musicEnabled || this.musicMode === 'silent' || ctx.state !== 'running' || hidden) {
      this.nextBarAt = ctx.currentTime + 0.1;
      return;
    }
    if (this.nextBarAt < ctx.currentTime - 0.25) this.nextBarAt = ctx.currentTime + 0.08;
    while (this.nextBarAt < ctx.currentTime + 0.7) {
      this.scheduleMusicBar(this.musicMode, this.musicBar, this.nextBarAt);
      this.musicBar += 1;
      this.nextBarAt += MUSIC_BAR_SECONDS;
    }
  }

  private scheduleMusicBar(mode: Exclude<MusicMode, 'silent'>, bar: number, startAt: number): void {
    const ctx = this.ctx;
    const out = this.musicGain;
    if (!ctx || !out) return;
    for (const note of musicBarPlan(mode, bar)) {
      const t0 = startAt + note.at;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = note.type;
      osc.frequency.setValueAtTime(Math.max(20, note.freq), t0);
      if (note.toFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, note.toFreq), t0 + note.dur);
      if (note.detune) osc.detune.setValueAtTime(note.detune, t0);
      const attack = Math.max(0.005, Math.min(note.attack, note.dur * 0.5));
      const release = Math.max(0.02, Math.min(note.release, note.dur - attack));
      const holdEnd = Math.max(t0 + attack, t0 + note.dur - release);
      const peak = Math.max(0.0002, note.vol);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(peak, t0 + attack);
      gain.gain.setValueAtTime(peak, holdEnd);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + note.dur);
      osc.connect(gain);
      if (note.cutoff) {
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(note.cutoff, t0);
        filter.Q.value = 0.7;
        gain.connect(filter);
        filter.connect(out);
      } else {
        gain.connect(out);
      }
      osc.start(t0);
      osc.stop(t0 + note.dur + 0.08);
    }
  }

  play(name: SfxName): void {
    const nowMs = performance.now();
    const gap = THROTTLE_MS[name] ?? 0;
    const last = this.lastPlayed.get(name) ?? -1e9;
    if (nowMs - last < gap) return;
    this.lastPlayed.set(name, nowMs);

    if (this.muted) return;
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || !this.master) return;
    this.voice(name, ctx);
  }

  private tone(
    freq: number,
    toFreq: number,
    dur: number,
    type: OscillatorType,
    vol: number,
    delay = 0,
    attack = 0.006,
  ): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), t0);
    if (toFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, toFreq), t0 + dur);
    }
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(Math.max(0.0002, vol), t0 + Math.min(attack, dur * 0.4));
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.04);
  }

  private noise(
    dur: number,
    vol: number,
    filterType: BiquadFilterType,
    freqStart: number,
    freqEnd = freqStart,
    q = 1,
    delay = 0,
  ): void {
    const ctx = this.ctx;
    const master = this.master;
    const buffer = this.noiseBuffer;
    if (!ctx || !master || !buffer) return;
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(Math.max(30, freqStart), t0);
    if (freqEnd !== freqStart) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), t0 + dur);
    }
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(Math.max(0.0002, vol), t0 + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    src.start(t0, Math.random() * 0.5);
    src.stop(t0 + dur + 0.04);
  }

  private voice(name: SfxName, _ctx: AudioContext): void {
    switch (name) {
      case 'click':
        this.tone(520, 660, 0.06, 'triangle', 0.05, 0, 0.004);
        this.noise(0.025, 0.014, 'highpass', 1800, 1800, 1, 0);
        break;
      case 'select':
        this.tone(660, 990, 0.1, 'sine', 0.055, 0, 0.005);
        break;
      case 'toggle':
        this.tone(440, 560, 0.06, 'sine', 0.045, 0, 0.004);
        break;
      case 'bolt':
        this.tone(1180, 740, 0.11, 'triangle', 0.042, 0, 0.004);
        this.tone(1680, 1240, 0.07, 'sine', 0.02, 0.005, 0.004);
        break;
      case 'fireball':
        this.noise(0.26, 0.055, 'lowpass', 760, 260, 1.2, 0);
        this.tone(190, 90, 0.28, 'sawtooth', 0.032, 0, 0.02);
        break;
      case 'nova':
        this.tone(760, 420, 0.42, 'sine', 0.055, 0, 0.01);
        this.tone(1140, 680, 0.36, 'triangle', 0.028, 0.04, 0.01);
        this.noise(0.32, 0.028, 'highpass', 3200, 2000, 0.7, 0.02);
        this.tone(1900, 1500, 0.2, 'sine', 0.016, 0.05, 0.01);
        break;
      case 'lightning':
        this.noise(0.13, 0.08, 'highpass', 2400, 900, 0.8, 0);
        this.noise(0.08, 0.055, 'bandpass', 1500, 600, 1.5, 0.012);
        this.tone(1300, 260, 0.14, 'sawtooth', 0.032, 0, 0.004);
        this.tone(2600, 520, 0.08, 'square', 0.016, 0.01, 0.004);
        break;
      case 'explosion':
        this.noise(0.44, 0.135, 'lowpass', 1400, 180, 0.9, 0);
        this.noise(0.2, 0.075, 'bandpass', 900, 250, 1.2, 0.012);
        this.tone(130, 45, 0.34, 'sine', 0.125, 0, 0.01);
        break;
      case 'crit':
        this.tone(880, 1320, 0.08, 'triangle', 0.045, 0, 0.004);
        this.tone(1760, 2200, 0.06, 'sine', 0.026, 0.022, 0.004);
        break;
      case 'hit':
        this.noise(0.045, 0.03, 'bandpass', 800, 500, 1.4, 0);
        break;
      case 'kill':
        this.noise(0.13, 0.052, 'bandpass', 680, 240, 1.1, 0);
        this.tone(360, 170, 0.11, 'triangle', 0.032, 0, 0.005);
        break;
      case 'bossDeath':
        this.noise(0.72, 0.15, 'lowpass', 1100, 120, 0.8, 0);
        this.tone(110, 36, 0.7, 'sine', 0.14, 0, 0.015);
        this.tone(220, 80, 0.45, 'sawtooth', 0.048, 0.05, 0.02);
        this.noise(0.4, 0.075, 'highpass', 2000, 600, 0.7, 0.14);
        break;
      case 'wallHit':
        this.tone(96, 48, 0.2, 'square', 0.055, 0, 0.004);
        this.noise(0.2, 0.065, 'lowpass', 420, 140, 1, 0);
        break;
      case 'wallHeavy':
        this.tone(72, 34, 0.34, 'square', 0.08, 0, 0.005);
        this.noise(0.3, 0.1, 'lowpass', 520, 120, 0.9, 0);
        this.tone(150, 60, 0.25, 'sawtooth', 0.032, 0.01, 0.01);
        break;
      case 'arrow':
        this.noise(0.085, 0.03, 'highpass', 1400, 2400, 1.1, 0);
        this.tone(760, 420, 0.06, 'triangle', 0.02, 0, 0.004);
        break;
      case 'windup':
        this.tone(110, 300, 0.46, 'sawtooth', 0.04, 0, 0.18);
        this.noise(0.46, 0.035, 'lowpass', 180, 800, 1, 0);
        this.tone(70, 150, 0.5, 'sine', 0.07, 0, 0.14);
        break;
      case 'ward':
        this.tone(520, 880, 0.3, 'sine', 0.05, 0, 0.012);
        this.tone(1040, 1320, 0.26, 'triangle', 0.03, 0.04, 0.012);
        this.noise(0.3, 0.02, 'highpass', 3000, 4200, 0.8, 0.02);
        break;
      case 'heal':
        this.tone(660, 880, 0.22, 'sine', 0.038, 0, 0.02);
        this.tone(990, 1180, 0.26, 'sine', 0.028, 0.06, 0.02);
        break;
      case 'blink':
        this.tone(920, 300, 0.16, 'triangle', 0.038, 0, 0.004);
        this.noise(0.12, 0.045, 'bandpass', 2400, 900, 1.4, 0);
        break;
      case 'enrage':
        this.tone(140, 70, 0.7, 'sawtooth', 0.065, 0, 0.05);
        this.tone(210, 105, 0.6, 'square', 0.028, 0.08, 0.05);
        this.noise(0.6, 0.055, 'lowpass', 700, 160, 0.9, 0);
        break;
      case 'bossSpawn':
        this.tone(84, 42, 0.9, 'sawtooth', 0.07, 0, 0.08);
        this.tone(126, 63, 0.8, 'sawtooth', 0.032, 0.15, 0.08);
        this.noise(0.9, 0.065, 'lowpass', 260, 110, 0.8, 0.05);
        this.tone(58, 40, 0.9, 'sine', 0.11, 0, 0.05);
        break;
      case 'levelUp':
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
          this.tone(f, f, 0.3, 'triangle', 0.05, i * 0.085, 0.01),
        );
        this.tone(1568, 1568, 0.4, 'sine', 0.019, 0.3, 0.02);
        break;
      case 'draftPick':
        this.tone(659, 880, 0.1, 'triangle', 0.052, 0, 0.005);
        this.tone(880, 1320, 0.14, 'sine', 0.038, 0.07, 0.005);
        this.noise(0.12, 0.018, 'highpass', 3000, 4000, 0.8, 0.03);
        break;
      case 'waveClear':
        [392, 523.25, 659.25].forEach((f, i) => this.tone(f, f, 0.26, 'sine', 0.038, i * 0.08, 0.012));
        break;
      case 'victory':
        [392, 493.88, 587.33, 783.99, 987.77, 1174.66].forEach((f, i) =>
          this.tone(f, f, 0.36, 'triangle', 0.052, i * 0.12, 0.012),
        );
        this.tone(98, 98, 1.4, 'sine', 0.065, 0, 0.2);
        this.noise(0.5, 0.024, 'highpass', 2800, 4200, 0.7, 0.5);
        break;
      case 'defeat':
        [329.63, 261.63, 196, 146.83].forEach((f, i) =>
          this.tone(f, f * 0.98, 0.55, 'triangle', 0.056, i * 0.18, 0.02),
        );
        this.tone(65, 40, 1.2, 'sine', 0.11, 0, 0.1);
        this.noise(0.8, 0.045, 'lowpass', 360, 90, 0.8, 0.1);
        break;
      case 'learn':
        [784, 1046.5, 1318.5].forEach((f, i) => this.tone(f, f, 0.22, 'sine', 0.042, i * 0.055, 0.008));
        break;
      case 'buy':
        this.tone(700, 1050, 0.1, 'triangle', 0.05, 0, 0.005);
        this.tone(1050, 1400, 0.12, 'sine', 0.032, 0.07, 0.006);
        this.noise(0.08, 0.016, 'highpass', 3500, 4000, 1, 0);
        break;
      case 'deny':
        this.tone(190, 150, 0.14, 'square', 0.032, 0, 0.006);
        break;
      case 'import':
        this.tone(520, 780, 0.12, 'triangle', 0.048, 0, 0.006);
        this.tone(780, 1040, 0.16, 'sine', 0.036, 0.08, 0.006);
        break;
      case 'install':
        this.tone(660, 990, 0.12, 'triangle', 0.048, 0, 0.006);
        this.tone(990, 1320, 0.16, 'sine', 0.036, 0.09, 0.006);
        break;
      case 'aegis':
        this.tone(523.25, 783.99, 0.5, 'sine', 0.05, 0, 0.04);
        this.tone(783.99, 1046.5, 0.46, 'triangle', 0.032, 0.07, 0.04);
        this.tone(1046.5, 1318.5, 0.4, 'sine', 0.024, 0.14, 0.04);
        this.noise(0.4, 0.02, 'highpass', 2600, 4200, 0.8, 0.03);
        break;
      case 'sigil':
        this.tone(880, 660, 0.12, 'triangle', 0.036, 0, 0.004);
        this.tone(440, 880, 0.16, 'sine', 0.03, 0.05, 0.01);
        this.noise(0.08, 0.02, 'bandpass', 1600, 2400, 1.4, 0);
        break;
      case 'sigilBlast':
        this.noise(0.26, 0.085, 'bandpass', 1800, 420, 0.9, 0);
        this.tone(520, 130, 0.24, 'triangle', 0.06, 0, 0.006);
        this.noise(0.18, 0.04, 'highpass', 3000, 1200, 0.8, 0.02);
        break;
      case 'lance':
        this.noise(0.2, 0.07, 'bandpass', 2500, 520, 1.1, 0);
        this.tone(1560, 230, 0.2, 'sawtooth', 0.034, 0, 0.004);
        this.tone(780, 140, 0.25, 'triangle', 0.05, 0.01, 0.008);
        this.tone(3120, 1240, 0.1, 'sine', 0.018, 0, 0.004);
        break;
      case 'sentry':
        this.tone(987.77, 1318.5, 0.14, 'triangle', 0.038, 0, 0.006);
        this.tone(1318.5, 1567.98, 0.2, 'sine', 0.028, 0.06, 0.006);
        this.noise(0.1, 0.016, 'highpass', 3200, 4200, 0.8, 0.02);
        break;
      case 'siphon':
        this.tone(150, 62, 0.52, 'sawtooth', 0.052, 0, 0.03);
        this.tone(300, 110, 0.36, 'triangle', 0.03, 0.06, 0.02);
        this.noise(0.42, 0.05, 'lowpass', 720, 160, 1.1, 0.02);
        this.tone(540, 180, 0.28, 'sine', 0.024, 0.1, 0.03);
        break;
      case 'curse':
        this.tone(420, 180, 0.42, 'sawtooth', 0.038, 0, 0.03);
        this.tone(210, 96, 0.5, 'triangle', 0.04, 0.04, 0.03);
        this.noise(0.45, 0.04, 'bandpass', 520, 240, 1.3, 0.02);
        this.tone(315, 150, 0.3, 'sine', 0.022, 0.12, 0.03);
        break;
      case 'portal':
        this.tone(180, 620, 0.34, 'sine', 0.045, 0, 0.04);
        this.tone(360, 1240, 0.3, 'triangle', 0.028, 0.04, 0.03);
        this.noise(0.34, 0.05, 'highpass', 900, 3200, 0.9, 0.02);
        this.tone(1560, 780, 0.22, 'sine', 0.02, 0.16, 0.02);
        break;
    }
  }
}
