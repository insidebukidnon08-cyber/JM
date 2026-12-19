// Polyphonic Web Audio music-box & festive chimes synthesizer
// Plays classic public-domain melodies cleanly offline with zero external audio dependencies.

type NoteEvent = [freq: string | null, beats: number, chord?: string[]];

const NOTE_FREQS: Record<string, number> = {
  C3: 130.81, D3: 146.83, E3: 164.81, F3: 174.61, G3: 196.0, A3: 220.0, Bb3: 233.08, B3: 246.94,
  C4: 261.63, Cs4: 277.18, D4: 293.66, Eb4: 311.13, E4: 329.63, F4: 349.23, Fs4: 369.99, G4: 392.0,
  Ab4: 415.3, A4: 440.0, Bb4: 466.16, B4: 493.88,
  C5: 523.25, Cs5: 554.37, D5: 587.33, Eb5: 622.25, E5: 659.25, F5: 698.46, Fs5: 739.99, G5: 783.99,
  Ab5: 830.61, A5: 880.0, Bb5: 932.33, B5: 987.77,
  C6: 1046.5, D6: 1174.66, E6: 1318.51,
};

interface TrackScore {
  bpm: number;
  sleighBells?: boolean;
  notes: NoteEvent[];
}

const SCORES: Record<string, TrackScore> = {
  // Jingle Bells (C Major)
  'christmas-jingle': {
    bpm: 132,
    sleighBells: true,
    notes: [
      ['E5', 1, ['C4', 'E4', 'G4']], ['E5', 1], ['E5', 2],
      ['E5', 1, ['C4', 'E4', 'G4']], ['E5', 1], ['E5', 2],
      ['E5', 1, ['C4', 'E4', 'G4']], ['G5', 1], ['C5', 1.5], ['D5', 0.5],
      ['E5', 4, ['C4', 'E4', 'G4']],
      ['F5', 1, ['F4', 'A4', 'C4']], ['F5', 1], ['F5', 1.5], ['F5', 0.5],
      ['F5', 1, ['C4', 'E4', 'G4']], ['E5', 1], ['E5', 1], ['E5', 0.5], ['E5', 0.5],
      ['E5', 1, ['D4', 'Fs4', 'A4']], ['D5', 1], ['D5', 1], ['E5', 1],
      ['D5', 2, ['G3', 'B3', 'D4']], ['G5', 2],
      ['E5', 1, ['C4', 'E4', 'G4']], ['E5', 1], ['E5', 2],
      ['E5', 1, ['C4', 'E4', 'G4']], ['E5', 1], ['E5', 2],
      ['E5', 1, ['C4', 'E4', 'G4']], ['G5', 1], ['C5', 1.5], ['D5', 0.5],
      ['E5', 4, ['C4', 'E4', 'G4']],
      ['F5', 1, ['F4', 'A4', 'C4']], ['F5', 1], ['F5', 1.5], ['F5', 0.5],
      ['F5', 1, ['C4', 'E4', 'G4']], ['E5', 1], ['E5', 1], ['E5', 0.5], ['E5', 0.5],
      ['G5', 1, ['G3', 'B3', 'D4']], ['G5', 1], ['F5', 1], ['D5', 1],
      ['C5', 4, ['C4', 'E4', 'G4']],
      [null, 1],
    ],
  },

  // Silent Night (C Major, 3/4 feel)
  'christmas-silent': {
    bpm: 86,
    notes: [
      ['G4', 1.5, ['C4', 'E4', 'G4']], ['A4', 0.5], ['G4', 1],
      ['E4', 3, ['C4', 'E4', 'G4']],
      ['G4', 1.5, ['C4', 'E4', 'G4']], ['A4', 0.5], ['G4', 1],
      ['E4', 3, ['C4', 'E4', 'G4']],
      ['D5', 2, ['G3', 'B3', 'D4']], ['D5', 1],
      ['B4', 3, ['G3', 'B3', 'D4']],
      ['C5', 2, ['C4', 'E4', 'G4']], ['C5', 1],
      ['G4', 3, ['C4', 'E4', 'G4']],
      ['A4', 2, ['F4', 'A4', 'C4']], ['A4', 1],
      ['C5', 1.5, ['F4', 'A4', 'C4']], ['B4', 0.5], ['A4', 1],
      ['G4', 1.5, ['C4', 'E4', 'G4']], ['A4', 0.5], ['G4', 1],
      ['E4', 3, ['C4', 'E4', 'G4']],
      ['D5', 2, ['G3', 'B3', 'D4']], ['D5', 1],
      ['F5', 1.5, ['G3', 'B3', 'D4']], ['D5', 0.5], ['B4', 1],
      ['C5', 3, ['C4', 'E4', 'G4']],
      ['E5', 3, ['C4', 'E4', 'G4']],
      ['C5', 1.5, ['C4', 'E4', 'G4']], ['G4', 0.5], ['E4', 1],
      ['G4', 1.5, ['G3', 'B3', 'D4']], ['F4', 0.5], ['D4', 1],
      ['C4', 4, ['C4', 'E4', 'G4']],
      [null, 1.5],
    ],
  },

  // We Wish You a Merry Christmas (F Major)
  'christmas-wish': {
    bpm: 132,
    sleighBells: true,
    notes: [
      ['C5', 1, ['F4', 'A4', 'C4']],
      ['F5', 1], ['F5', 0.5], ['G5', 0.5], ['F5', 0.5], ['E5', 0.5],
      ['D5', 1, ['D4', 'F4', 'A4']], ['D5', 1], ['D5', 1],
      ['G5', 1, ['G3', 'Bb3', 'D4']], ['G5', 0.5], ['A5', 0.5], ['G5', 0.5], ['F5', 0.5],
      ['E5', 1, ['C4', 'E4', 'G4']], ['C5', 1], ['C5', 1],
      ['A5', 1, ['F4', 'A4', 'C4']], ['A5', 0.5], ['Bb5', 0.5], ['A5', 0.5], ['G5', 0.5],
      ['F5', 1, ['D4', 'F4', 'A4']], ['D5', 1], ['C5', 0.5], ['C5', 0.5],
      ['D5', 1, ['G3', 'Bb3', 'D4']], ['G5', 1], ['E5', 1],
      ['F5', 2, ['F4', 'A4', 'C4']], ['C5', 1],
      ['F5', 1, ['F4', 'A4', 'C4']], ['F5', 1], ['F5', 1],
      ['E5', 2, ['C4', 'E4', 'G4']], ['E5', 1],
      ['F5', 1, ['D4', 'F4', 'A4']], ['E5', 1], ['D5', 1],
      ['C5', 2, ['C4', 'E4', 'G4']], ['G5', 1],
      ['A5', 1, ['F4', 'A4', 'C4']], ['G5', 1], ['F5', 1],
      ['C6', 1, ['C4', 'E4', 'G4']], ['C5', 1], ['C5', 0.5], ['C5', 0.5],
      ['D5', 1, ['G3', 'Bb3', 'D4']], ['G5', 1], ['E5', 1],
      ['F5', 3, ['F4', 'A4', 'C4']],
      [null, 1],
    ],
  },

  // Auld Lang Syne (F Major)
  'newyear-auld': {
    bpm: 92,
    notes: [
      ['C4', 1, ['F3', 'A3', 'C4']],
      ['F4', 1.5, ['F3', 'A3', 'C4']], ['F4', 0.5], ['F4', 1], ['A4', 1],
      ['G4', 1.5, ['C4', 'E4', 'G4']], ['F4', 0.5], ['G4', 1], ['A4', 1],
      ['F4', 1.5, ['F3', 'A3', 'C4']], ['F4', 0.5], ['A4', 1], ['C5', 1],
      ['D5', 3, ['Bb3', 'D4', 'F4']], ['D5', 1],
      ['C5', 1.5, ['F3', 'A3', 'C4']], ['A4', 0.5], ['A4', 1], ['F4', 1],
      ['G4', 1.5, ['C4', 'E4', 'G4']], ['F4', 0.5], ['G4', 1], ['A4', 1],
      ['F4', 1.5, ['D4', 'F4', 'A4']], ['D4', 0.5], ['D4', 1], ['C4', 1],
      ['F4', 3, ['F3', 'A3', 'C4']], ['D5', 1],
      ['C5', 1.5, ['F3', 'A3', 'C4']], ['A4', 0.5], ['A4', 1], ['F4', 1],
      ['G4', 1.5, ['C4', 'E4', 'G4']], ['F4', 0.5], ['G4', 1], ['D5', 1],
      ['C5', 1.5, ['F3', 'A3', 'C4']], ['A4', 0.5], ['A4', 1], ['C5', 1],
      ['D5', 3, ['Bb3', 'D4', 'F4']], ['D5', 1],
      ['C5', 1.5, ['F3', 'A3', 'C4']], ['A4', 0.5], ['A4', 1], ['F4', 1],
      ['G4', 1.5, ['C4', 'E4', 'G4']], ['F4', 0.5], ['G4', 1], ['A4', 1],
      ['F4', 1.5, ['D4', 'F4', 'A4']], ['D4', 0.5], ['D4', 1], ['C4', 1],
      ['F4', 3.5, ['F3', 'A3', 'C4']],
      [null, 1.5],
    ],
  },

  // Midnight Celebration Chimes (Original sparkling arpeggio loop)
  'newyear-sparkle': {
    bpm: 118,
    notes: [
      ['C5', 0.5, ['C4', 'E4', 'G4']], ['E5', 0.5], ['G5', 0.5], ['C6', 1.5], ['G5', 1],
      ['A5', 0.5, ['A3', 'C4', 'E4']], ['E5', 0.5], ['C5', 0.5], ['G5', 1.5], ['E5', 1],
      ['F5', 0.5, ['F3', 'A3', 'C4']], ['A5', 0.5], ['C6', 0.5], ['A5', 1.5], ['F5', 1],
      ['G5', 0.5, ['G3', 'B3', 'D4']], ['B5', 0.5], ['D6', 1], ['B5', 1], ['G5', 1],
      ['E5', 0.5, ['C4', 'E4', 'G4']], ['G5', 0.5], ['C6', 1], ['E6', 1.5], ['C6', 0.5],
      ['D6', 0.5, ['G3', 'B3', 'D4']], ['B5', 0.5], ['G5', 1], ['A5', 1], ['B5', 1],
      ['C6', 3, ['C4', 'E4', 'G4']], [null, 1],
    ],
  },

  // Joy to the World (C Major)
  'holiday-joy': {
    bpm: 108,
    notes: [
      ['C6', 1.5, ['C4', 'E4', 'G4']], ['B5', 0.75], ['A5', 0.25],
      ['G5', 1.5, ['C4', 'E4', 'G4']], ['F5', 0.5],
      ['E5', 1, ['C4', 'E4', 'G4']], ['D5', 1, ['G3', 'B3', 'D4']],
      ['C5', 1.5, ['C4', 'E4', 'G4']], ['G5', 0.5],
      ['A5', 1.5, ['F4', 'A4', 'C4']], ['A5', 0.5],
      ['B5', 1.5, ['G3', 'B3', 'D4']], ['B5', 0.5],
      ['C6', 2, ['C4', 'E4', 'G4']], ['C6', 0.5],
      ['C6', 0.5], ['B5', 0.5], ['A5', 0.5], ['G5', 0.5],
      ['G5', 0.75, ['C4', 'E4', 'G4']], ['F5', 0.25], ['E5', 0.5], ['C6', 0.5],
      ['C6', 0.5], ['B5', 0.5], ['A5', 0.5], ['G5', 0.5],
      ['G5', 0.75, ['G3', 'B3', 'D4']], ['F5', 0.25], ['E5', 0.5], ['E5', 0.5],
      ['E5', 0.5, ['C4', 'E4', 'G4']], ['E5', 0.5], ['E5', 0.5], ['E5', 0.25], ['F5', 0.25],
      ['G5', 1.5, ['C4', 'E4', 'G4']], ['F5', 0.25], ['E5', 0.25],
      ['D5', 0.5, ['G3', 'B3', 'D4']], ['D5', 0.5], ['D5', 0.5], ['D5', 0.25], ['E5', 0.25],
      ['F5', 1.5, ['G3', 'B3', 'D4']], ['E5', 0.25], ['D5', 0.25],
      ['C5', 0.5, ['C4', 'E4', 'G4']], ['C6', 1], ['A5', 0.5],
      ['G5', 0.75, ['C4', 'E4', 'G4']], ['F5', 0.25], ['E5', 0.5], ['F5', 0.5],
      ['E5', 1, ['G3', 'B3', 'D4']], ['D5', 1],
      ['C5', 3, ['C4', 'E4', 'G4']],
      [null, 1],
    ],
  },

  // Deck the Halls (F Major)
  'holiday-deck': {
    bpm: 122,
    sleighBells: true,
    notes: [
      ['C5', 1.5, ['F4', 'A4', 'C4']], ['Bb4', 0.5], ['A4', 1], ['G4', 1],
      ['F4', 1, ['F4', 'A4', 'C4']], ['G4', 1], ['A4', 1], ['F4', 1],
      ['G4', 0.5, ['C4', 'E4', 'G4']], ['A4', 0.5], ['Bb4', 0.5], ['G4', 0.5], ['A4', 1.5], ['G4', 0.5],
      ['F4', 1, ['F4', 'A4', 'C4']], ['E4', 1], ['F4', 2],
      ['C5', 1.5, ['F4', 'A4', 'C4']], ['Bb4', 0.5], ['A4', 1], ['G4', 1],
      ['F4', 1, ['F4', 'A4', 'C4']], ['G4', 1], ['A4', 1], ['F4', 1],
      ['G4', 0.5, ['C4', 'E4', 'G4']], ['A4', 0.5], ['Bb4', 0.5], ['G4', 0.5], ['A4', 1.5], ['G4', 0.5],
      ['F4', 1, ['F4', 'A4', 'C4']], ['E4', 1], ['F4', 2],
      ['G4', 1.5, ['C4', 'E4', 'G4']], ['A4', 0.5], ['Bb4', 1], ['G4', 1],
      ['A4', 1.5, ['F4', 'A4', 'C4']], ['Bb4', 0.5], ['C5', 1], ['G4', 1],
      ['A4', 0.5, ['D4', 'F4', 'A4']], ['B4', 0.5], ['C5', 1], ['D5', 0.5], ['E5', 0.5], ['F5', 1],
      ['E5', 1, ['C4', 'E4', 'G4']], ['D5', 1], ['C5', 2],
      ['C5', 1.5, ['F4', 'A4', 'C4']], ['Bb4', 0.5], ['A4', 1], ['G4', 1],
      ['F4', 1, ['F4', 'A4', 'C4']], ['G4', 1], ['A4', 1], ['F4', 1],
      ['D5', 0.5, ['Bb3', 'D4', 'F4']], ['D5', 0.5], ['D5', 0.5], ['D5', 0.5], ['C5', 1.5], ['Bb4', 0.5],
      ['A4', 1, ['F4', 'A4', 'C4']], ['G4', 1], ['F4', 2],
      [null, 1],
    ],
  },

  // Cozy Holiday Bells (Gentle ambient original)
  'holiday-warm': {
    bpm: 84,
    notes: [
      ['E5', 1.5, ['C4', 'G4', 'B4']], ['G5', 1.5], ['D5', 1],
      ['C5', 2, ['A3', 'E4', 'G4']], ['E5', 1], ['B4', 1],
      ['A4', 1.5, ['F3', 'C4', 'E4']], ['C5', 1.5], ['G4', 1],
      ['G4', 2, ['G3', 'D4', 'F4']], ['B4', 2],
      ['C5', 1.5, ['C4', 'E4', 'G4']], ['E5', 1.5], ['G5', 1],
      ['F5', 2, ['F3', 'A3', 'C4']], ['E5', 1], ['D5', 1],
      ['C5', 3, ['C4', 'E4', 'G4']], [null, 1],
    ],
  },
};

class SeasonalMusicSynth {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private timer: number | null = null;
  private active = false;
  private currentTrackId = 'christmas-jingle';
  private volume = 0.35;
  private stepIdx = 0;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = Math.max(0.0001, this.volume * 0.45);
      this.masterGain.connect(this.ctx.destination);

      // Build a short soft white-noise buffer for delicate sleigh-bell shimmer
      const length = Math.floor(this.ctx.sampleRate * 0.14);
      const buf = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / length);
      }
      this.noiseBuffer = buf;
    }
    return this.ctx;
  }

  public setVolume(vol01: number): void {
    this.volume = Math.min(1, Math.max(0, vol01));
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(this.volume * 0.45, now, 0.06);
    }
  }

  public async play(trackId: string, vol01: number): Promise<boolean> {
    this.stop();
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return false;

    this.currentTrackId = SCORES[trackId] ? trackId : 'christmas-jingle';
    this.setVolume(vol01);
    this.stepIdx = 0;
    this.active = true;

    try {
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
    } catch {
      this.active = false;
      return false;
    }

    if (ctx.state !== 'running') {
      this.active = false;
      return false;
    }

    this.scheduleNext();
    return true;
  }

  public stop(): void {
    this.active = false;
    if (this.timer !== null) {
      window.clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private playBellNote(freq: number, durSec: number, when: number): void {
    const ctx = this.ctx;
    const master = this.masterGain;
    if (!ctx || !master) return;

    // Warm sine fundamental (music box)
    const osc1 = ctx.createOscillator();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(freq, when);

    // Subtle crystalline overtone
    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(freq * 2, when);

    const g1 = ctx.createGain();
    g1.gain.setValueAtTime(0.0001, when);
    g1.gain.linearRampToValueAtTime(0.42, when + 0.015);
    g1.gain.exponentialRampToValueAtTime(0.0008, when + Math.max(0.28, durSec * 1.45));

    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.0001, when);
    g2.gain.linearRampToValueAtTime(0.09, when + 0.01);
    g2.gain.exponentialRampToValueAtTime(0.0005, when + Math.max(0.18, durSec * 0.75));

    osc1.connect(g1).connect(master);
    osc2.connect(g2).connect(master);

    osc1.start(when);
    osc2.start(when);
    const stopAt = when + Math.max(0.32, durSec * 1.55);
    osc1.stop(stopAt);
    osc2.stop(stopAt);
  }

  private playChordPad(notes: string[], durSec: number, when: number): void {
    const ctx = this.ctx;
    const master = this.masterGain;
    if (!ctx || !master) return;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(680, when);
    filter.connect(master);

    const perVoice = 0.085 / Math.max(1, notes.length);
    for (const n of notes) {
      const freq = NOTE_FREQS[n];
      if (!freq) continue;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, when);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, when);
      g.gain.linearRampToValueAtTime(perVoice, when + 0.08);
      g.gain.exponentialRampToValueAtTime(0.0005, when + Math.max(0.9, durSec));

      osc.connect(g).connect(filter);
      osc.start(when);
      osc.stop(when + Math.max(1.0, durSec + 0.1));
    }
  }

  private playSleighBell(when: number): void {
    const ctx = this.ctx;
    const master = this.masterGain;
    if (!ctx || !master || !this.noiseBuffer) return;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const hp = ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(6800, when);
    hp.Q.setValueAtTime(2.6, when);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(0.055, when + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0005, when + 0.12);

    src.connect(hp).connect(g).connect(master);
    src.start(when);
  }

  private scheduleNext(): void {
    if (!this.active || !this.ctx) return;
    const score = SCORES[this.currentTrackId] || SCORES['christmas-jingle'];
    const beatSec = 60 / score.bpm;
    const event = score.notes[this.stepIdx];
    const [noteName, beats, chord] = event;
    const durSec = beats * beatSec;
    const now = this.ctx.currentTime + 0.03;

    if (chord && chord.length > 0) {
      this.playChordPad(chord, beatSec * 3.8, now);
    }

    if (noteName && NOTE_FREQS[noteName]) {
      this.playBellNote(NOTE_FREQS[noteName], durSec, now);
    }

    if (score.sleighBells && (this.stepIdx % 2 === 0 || beats >= 1)) {
      this.playSleighBell(now);
    }

    this.stepIdx = (this.stepIdx + 1) % score.notes.length;
    this.timer = window.setTimeout(() => this.scheduleNext(), Math.max(80, durSec * 1000));
  }
}

export const seasonalMusicSynth = new SeasonalMusicSynth();
