class GameAudioEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private volume = 0.6;
  private musicMuted = false;
  private musicVolume = 0.25;
  private musicTimer: number | null = null;
  private musicStep = 0;
  private isMusicPlaying = false;

  private silentUnlocked = false;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const ua = (
      navigator as Navigator & {userActivation?: {hasBeenActive?: boolean}}
    ).userActivation;
    if (ua && !ua.hasBeenActive && !this.ctx) {
      return null;
    }
    if (this.ctx && (this.ctx.state as string) === 'closed') {
      this.ctx = null;
      this.silentUnlocked = false;
    }
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as {webkitAudioContext?: typeof AudioContext})
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.silentUnlocked = false;
    }
    // iOS Safari can transition AudioContext to 'suspended' or 'interrupted' on app-switch
    if ((this.ctx.state as string) !== 'running') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if ((ctx.state as string) !== 'running') {
      void ctx.resume().catch(() => {});
    }
    if (!this.silentUnlocked) {
      try {
        const buffer = ctx.createBuffer(1, 1, 22050);
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(ctx.destination);
        source.start(0);
        this.silentUnlocked = true;
      } catch {
        // Ignore if browser blocks buffer playback before gesture activation
      }
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
  }

  public setMusicMuted(muted: boolean): void {
    this.musicMuted = muted;
    if (muted) {
      this.stopMusicLoop();
    } else if (this.isMusicPlaying) {
      this.startMusicLoop();
    }
  }

  public setMusicVolume(vol: number): void {
    this.musicVolume = Math.max(0, Math.min(1, vol));
  }

  public syncMusicPlaying(playing: boolean): void {
    this.isMusicPlaying = playing;
    if (playing && !this.musicMuted) {
      this.startMusicLoop();
    } else {
      this.stopMusicLoop();
    }
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    gainPeak = 0.25,
    delaySec = 0,
    endFreq?: number,
  ): void {
    if (this.muted || this.volume <= 0) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(20, endFreq),
        now + duration,
      );
    }

    const peak = Math.max(0.0001, gainPeak * this.volume);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public playCrispClick(): void {
    this.playTone(620, 0.055, 'triangle', 0.16, 0, 440);
  }

  public playConfirmSelect(): void {
    this.playTone(440, 0.08, 'triangle', 0.22, 0);
    this.playTone(660, 0.12, 'triangle', 0.24, 0.06);
  }

  public playCoinPickup(comboPitchBoost = 0): void {
    const semitoneFactor = Math.pow(2, (comboPitchBoost % 5) / 12);
    const f1 = 523.25 * semitoneFactor;
    const f2 = 783.99 * semitoneFactor;
    this.playTone(f1, 0.075, 'sine', 0.25, 0);
    this.playTone(f2, 0.12, 'triangle', 0.24, 0.055);
  }

  public playPowerupChime(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.playTone(n, 0.16, 'triangle', 0.24, idx * 0.065);
    });
  }

  public playCrashImpact(): void {
    this.playTone(170, 0.24, 'sawtooth', 0.3, 0, 48);
    this.playTone(110, 0.28, 'square', 0.18, 0.02, 36);
  }

  public playDefeatMotif(): void {
    const notes = [392.0, 349.23, 311.13, 261.63];
    notes.forEach((n, idx) => {
      this.playTone(n, 0.18, 'triangle', 0.2, idx * 0.11);
    });
  }

  public playVictoryFanfare(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((n, idx) => {
      this.playTone(n, 0.22, 'triangle', 0.25, idx * 0.085);
    });
  }

  private startMusicLoop(): void {
    if (this.musicTimer !== null || typeof window === 'undefined') return;
    // Gentle pentatonic arcade groove (C4-based) synthesized via Web Audio
    const melody = [
      261.63, 0, 329.63, 392.0, 523.25, 0, 392.0, 329.63, 293.66, 0, 349.23,
      440.0, 523.25, 0, 440.0, 349.23,
    ];
    const bass = [
      130.81, 0, 130.81, 0, 164.81, 0, 196.0, 0, 146.83, 0, 146.83, 0, 174.61,
      0, 196.0, 0,
    ];

    const stepMs = 190;
    this.musicTimer = window.setInterval(() => {
      if (!this.isMusicPlaying || this.musicMuted || this.musicVolume <= 0) {
        return;
      }
      const ctx = this.ensureContext();
      if (!ctx || ctx.state !== 'running') return;

      const idx = this.musicStep % melody.length;
      this.musicStep += 1;

      const mNote = melody[idx];
      const bNote = bass[idx];
      const now = ctx.currentTime;

      if (mNote > 0) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(mNote, now);
        const peak = 0.12 * this.musicVolume;
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(peak, now + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.18);
      }

      if (bNote > 0) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(bNote, now);
        const peak = 0.15 * this.musicVolume;
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(peak, now + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.26);
      }
    }, stepMs);
  }

  private stopMusicLoop(): void {
    if (this.musicTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }
}

export const gameAudio = new GameAudioEngine();
