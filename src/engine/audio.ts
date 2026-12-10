import { WeaponId } from './types';

const STAGE_TRACKS = [
  './audio/stage_1.mp3?v=20261210_1',
  './audio/stage_2.mp3?v=20261210_1',
  './audio/stage_3.mp3?v=20261210_1',
  './audio/stage_4.mp3?v=20261210_1',
];

class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private sfxVol = 0.7;
  private musicVol = 0.35;
  private musicTimer: number | null = null;
  private musicStep = 0;
  private menuAudio: HTMLAudioElement | null = null;
  private menuMusicWanted = false;
  private menuUnlockBound = false;
  private stageAudio: HTMLAudioElement | null = null;
  private stageMusicWanted = false;
  private stageUnlockBound = false;
  private lastStageTrackIdx = -1;

  init(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.createNoiseBuffer();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setVolumes(sfx: number, music: number): void {
    this.sfxVol = Math.max(0, Math.min(1, sfx));
    this.musicVol = Math.max(0, Math.min(1, music));
    if (this.menuAudio) {
      this.menuAudio.volume = this.musicVol;
    }
    if (this.stageAudio) {
      this.stageAudio.volume = this.musicVol;
    }
  }

  private ensureMenuAudio(): HTMLAudioElement {
    if (!this.menuAudio) {
      const audio = new Audio('./audio/menu_theme.mp3?v=20261210_1');
      audio.loop = true;
      audio.preload = 'auto';
      audio.volume = this.musicVol;
      this.menuAudio = audio;
    }
    return this.menuAudio;
  }

  private bindMenuUnlock(): void {
    if (this.menuUnlockBound) return;
    this.menuUnlockBound = true;
    const tryUnlock = () => {
      this.menuUnlockBound = false;
      window.removeEventListener('pointerdown', tryUnlock);
      window.removeEventListener('keydown', tryUnlock);
      window.removeEventListener('touchstart', tryUnlock);
      if (this.menuMusicWanted && this.menuAudio && this.menuAudio.paused) {
        this.menuAudio.play().catch(() => {});
      }
    };
    window.addEventListener('pointerdown', tryUnlock, { passive: true });
    window.addEventListener('keydown', tryUnlock, { passive: true });
    window.addEventListener('touchstart', tryUnlock, { passive: true });
  }

  startMenuMusic(restart = false): void {
    this.menuMusicWanted = true;
    const audio = this.ensureMenuAudio();
    audio.volume = this.musicVol;
    if (restart) {
      audio.currentTime = 0;
    }
    if (audio.paused) {
      audio.play().catch(() => {
        this.bindMenuUnlock();
      });
    }
  }

  pauseMenuMusic(): void {
    if (this.menuAudio && !this.menuAudio.paused) {
      this.menuAudio.pause();
    }
  }

  stopMenuMusic(): void {
    this.menuMusicWanted = false;
    if (this.menuAudio) {
      this.menuAudio.pause();
      this.menuAudio.currentTime = 0;
    }
  }

  private createNoiseBuffer(): void {
    if (!this.ctx) return;
    const len = this.ctx.sampleRate * 1.5;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType,
    gainVal: number,
    delay = 0
  ): void {
    if (!this.ctx || this.sfxVol <= 0.01) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);

    gain.gain.setValueAtTime(gainVal * this.sfxVol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  private playNoise(duration: number, filterFreq: number, filterType: BiquadFilterType, gainVal: number, delay = 0): void {
    if (!this.ctx || !this.noiseBuffer || this.sfxVol <= 0.01) return;
    const now = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq, now);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(gainVal * this.sfxVol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + duration);
  }

  playWeaponFire(weapon: WeaponId, alt: boolean): void {
    this.init();
    switch (weapon) {
      case 'hydra':
        this.playTone(180, 45, 0.24, 'sawtooth', 0.35);
        this.playNoise(0.28, 900, 'lowpass', 0.45);
        break;
      case 'shredder':
        this.playNoise(alt ? 0.25 : 0.16, alt ? 1200 : 2400, 'bandpass', 0.55);
        this.playTone(alt ? 160 : 260, 55, 0.15, 'square', 0.35);
        break;
      case 'prism':
        if (alt) {
          this.playTone(520, 220, 0.25, 'sine', 0.3);
          this.playTone(780, 330, 0.25, 'triangle', 0.2);
        } else {
          this.playTone(980, 240, 0.14, 'sawtooth', 0.3);
          this.playNoise(0.1, 3500, 'highpass', 0.2);
        }
        break;
      case 'cleaver':
        this.playTone(620, 940, 0.12, 'sawtooth', 0.25);
        this.playNoise(0.09, 4200, 'bandpass', 0.25);
        break;
      case 'sludge':
        this.playTone(240, 110, alt ? 0.28 : 0.14, 'triangle', 0.35);
        this.playNoise(0.15, 700, 'bandpass', 0.25);
        break;
      case 'railgun':
        this.playTone(1400, 90, 0.32, 'sawtooth', 0.4);
        this.playNoise(0.22, 2200, 'highpass', 0.4);
        break;
      case 'singularity':
        if (alt) {
          this.playTone(120, 680, 0.35, 'sawtooth', 0.35);
          this.playNoise(0.25, 1400, 'bandpass', 0.35);
        } else {
          this.playTone(90, 32, 0.55, 'sine', 0.5);
          this.playTone(320, 80, 0.45, 'sawtooth', 0.25);
        }
        break;
    }
  }

  playHydraLoad(count: number): void {
    this.init();
    this.playTone(340 + count * 65, 420 + count * 65, 0.06, 'square', 0.22);
  }

  playExplosion(heavy = false): void {
    this.init();
    this.playTone(heavy ? 110 : 140, 24, heavy ? 0.65 : 0.42, 'sawtooth', heavy ? 0.6 : 0.45);
    this.playNoise(heavy ? 0.7 : 0.45, heavy ? 600 : 950, 'lowpass', heavy ? 0.7 : 0.55);
  }

  playResonanceCombo(): void {
    this.init();
    this.playTone(1200, 60, 0.75, 'sawtooth', 0.55);
    this.playTone(600, 45, 0.85, 'sine', 0.5);
    this.playNoise(0.65, 1800, 'bandpass', 0.65);
  }

  playRicochet(): void {
    this.init();
    this.playTone(1600 + Math.random() * 600, 650, 0.08, 'triangle', 0.16);
  }

  playDodge(): void {
    this.init();
    this.playNoise(0.14, 1600, 'bandpass', 0.28);
    this.playTone(220, 480, 0.1, 'sine', 0.16);
  }

  playJumpPad(): void {
    this.init();
    this.playTone(160, 760, 0.32, 'sawtooth', 0.26);
    this.playNoise(0.28, 1800, 'bandpass', 0.22);
  }

  playTeleporter(): void {
    this.init();
    this.playTone(280, 1180, 0.25, 'sine', 0.25);
    this.playTone(560, 140, 0.25, 'triangle', 0.2, 0.05);
  }

  playPickup(): void {
    this.init();
    this.playTone(520, 880, 0.09, 'square', 0.2);
    this.playTone(780, 1240, 0.12, 'square', 0.2, 0.07);
  }

  playHitMarker(kill = false): void {
    this.init();
    if (kill) {
      this.playTone(920, 1480, 0.09, 'triangle', 0.3);
      this.playTone(1380, 1960, 0.12, 'sine', 0.25, 0.05);
    } else {
      this.playTone(1100, 720, 0.045, 'triangle', 0.18);
    }
  }

  playGib(): void {
    this.init();
    this.playNoise(0.18, 650, 'bandpass', 0.35);
    this.playTone(140, 48, 0.15, 'sawtooth', 0.22);
  }

  playUiHover(): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    this.playTone(680, 940, 0.035, 'triangle', 0.08);
  }

  playUiClick(): void {
    this.init();
    this.playTone(320, 140, 0.06, 'square', 0.16);
  }

  playUiLaunch(): void {
    this.init();
    this.playTone(110, 440, 0.32, 'sawtooth', 0.28);
    this.playTone(220, 660, 0.28, 'triangle', 0.2, 0.04);
    this.playNoise(0.28, 1200, 'bandpass', 0.22);
  }

  announce(text: string): void {
    this.init();
    // Dramatic synth sting + Web Speech API arena voice
    this.playTone(220, 440, 0.15, 'sawtooth', 0.16);
    if ('speechSynthesis' in window && this.sfxVol > 0.05) {
      try {
        window.speechSynthesis.cancel();
        const utt = new SpeechSynthesisUtterance(text);
        utt.rate = 1.08;
        utt.pitch = 0.62;
        utt.volume = Math.min(1, this.sfxVol * 0.95);
        window.speechSynthesis.speak(utt);
      } catch {
        // Ignore if speechSynthesis is blocked
      }
    }
  }

  private pickNextStageTrackIdx(): number {
    if (STAGE_TRACKS.length <= 1) {
      this.lastStageTrackIdx = 0;
      return 0;
    }
    const candidates: number[] = [];
    for (let i = 0; i < STAGE_TRACKS.length; i++) {
      if (i !== this.lastStageTrackIdx) candidates.push(i);
    }
    const chosen = candidates[Math.floor(Math.random() * candidates.length)];
    this.lastStageTrackIdx = chosen;
    return chosen;
  }

  private bindStageUnlock(): void {
    if (this.stageUnlockBound) return;
    this.stageUnlockBound = true;
    const tryUnlock = () => {
      this.stageUnlockBound = false;
      window.removeEventListener('pointerdown', tryUnlock);
      window.removeEventListener('keydown', tryUnlock);
      window.removeEventListener('touchstart', tryUnlock);
      if (this.stageMusicWanted && this.stageAudio && this.stageAudio.paused) {
        this.stageAudio.play().catch(() => {});
      }
    };
    window.addEventListener('pointerdown', tryUnlock, { passive: true });
    window.addEventListener('keydown', tryUnlock, { passive: true });
    window.addEventListener('touchstart', tryUnlock, { passive: true });
  }

  startMusic(forceNewTrack = false): void {
    this.stopMenuMusic();
    this.init();
    this.stageMusicWanted = true;

    if (!forceNewTrack && this.stageAudio) {
      this.stageAudio.volume = this.musicVol;
      if (this.stageAudio.paused) {
        this.stageAudio.play().catch((err) => {
          if (err && err.name === 'NotAllowedError') {
            this.bindStageUnlock();
          } else {
            this.startSynthFallback();
          }
        });
      }
      return;
    }

    this.stopSynthFallback();
    const idx = this.pickNextStageTrackIdx();
    if (!this.stageAudio) {
      const audio = new Audio();
      audio.loop = true;
      audio.preload = 'auto';
      audio.addEventListener('error', () => {
        if (this.stageMusicWanted) {
          this.startSynthFallback();
        }
      });
      this.stageAudio = audio;
    }

    this.stageAudio.pause();
    this.stageAudio.src = STAGE_TRACKS[idx];
    this.stageAudio.currentTime = 0;
    this.stageAudio.volume = this.musicVol;
    this.stageAudio.play().catch((err) => {
      if (err && err.name === 'NotAllowedError') {
        this.bindStageUnlock();
      } else {
        this.startSynthFallback();
      }
    });
  }

  pauseMusic(): void {
    this.stageMusicWanted = false;
    if (this.stageAudio && !this.stageAudio.paused) {
      this.stageAudio.pause();
    }
    this.stopSynthFallback();
  }

  resumeMusic(): void {
    this.startMusic(false);
  }

  private startSynthFallback(): void {
    this.init();
    if (this.musicTimer !== null) return;
    const bassNotes = [55, 55, 65.4, 55, 73.4, 55, 82.4, 65.4];
    const leadNotes = [220, 0, 261.6, 220, 293.6, 0, 329.6, 261.6];

    this.musicTimer = window.setInterval(() => {
      if (!this.ctx || this.ctx.state !== 'running' || this.musicVol <= 0.01) return;
      const now = this.ctx.currentTime;
      const step = this.musicStep % 8;

      // Industrial kick on 0, 2, 4, 6
      if (step % 2 === 0) {
        const kick = this.ctx.createOscillator();
        const kg = this.ctx.createGain();
        kick.type = 'sine';
        kick.frequency.setValueAtTime(115, now);
        kick.frequency.exponentialRampToValueAtTime(34, now + 0.12);
        kg.gain.setValueAtTime(0.32 * this.musicVol, now);
        kg.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        kick.connect(kg);
        kg.connect(this.ctx.destination);
        kick.start(now);
        kick.stop(now + 0.15);
      }

      // Driving synthwave bass
      const bass = this.ctx.createOscillator();
      const bg = this.ctx.createGain();
      const bf = this.ctx.createBiquadFilter();
      bass.type = 'sawtooth';
      bass.frequency.setValueAtTime(bassNotes[step], now);
      bf.type = 'lowpass';
      bf.frequency.setValueAtTime(420, now);
      bg.gain.setValueAtTime(0.18 * this.musicVol, now);
      bg.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      bass.connect(bf);
      bf.connect(bg);
      bg.connect(this.ctx.destination);
      bass.start(now);
      bass.stop(now + 0.17);

      // Lead stab
      const leadFreq = leadNotes[step];
      if (leadFreq > 0 && this.musicStep % 16 >= 8) {
        const lead = this.ctx.createOscillator();
        const lg = this.ctx.createGain();
        lead.type = 'square';
        lead.frequency.setValueAtTime(leadFreq, now);
        lg.gain.setValueAtTime(0.07 * this.musicVol, now);
        lg.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        lead.connect(lg);
        lg.connect(this.ctx.destination);
        lead.start(now);
        lead.stop(now + 0.15);
      }

      this.musicStep++;
    }, 175);
  }

  private stopSynthFallback(): void {
    if (this.musicTimer !== null) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  stopMusic(): void {
    this.stageMusicWanted = false;
    if (this.stageAudio) {
      this.stageAudio.pause();
      this.stageAudio.currentTime = 0;
    }
    this.stopSynthFallback();
  }
}

export const soundEngine = new SoundEngine();
