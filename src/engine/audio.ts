import * as THREE from 'three';
import { WeaponId } from './types';

export type SfxKey =
  | 'hydra_fire_primary'
  | 'hydra_fire_alt'
  | 'hydra_travel'
  | 'hydra_hit'
  | 'shredder_fire_primary'
  | 'shredder_fire_alt'
  | 'shredder_travel'
  | 'shredder_hit'
  | 'prism_fire_primary'
  | 'prism_fire_alt'
  | 'prism_orb_travel'
  | 'prism_hit'
  | 'prism_combo_hit'
  | 'cleaver_fire_primary'
  | 'cleaver_fire_alt'
  | 'cleaver_travel'
  | 'cleaver_ricochet'
  | 'cleaver_hit_exp'
  | 'sludge_fire_primary'
  | 'sludge_fire_alt'
  | 'sludge_travel'
  | 'sludge_hit'
  | 'railgun_fire_primary'
  | 'railgun_zoom'
  | 'railgun_hit'
  | 'singularity_fire_primary'
  | 'singularity_fire_alt'
  | 'singularity_travel'
  | 'singularity_hit';

const SFX_FILES: Record<SfxKey, string> = {
  hydra_fire_primary: './audio/sfx/hydra_fire_primary.ogg?v=20261210_1',
  hydra_fire_alt: './audio/sfx/hydra_fire_alt.ogg?v=20261210_1',
  hydra_travel: './audio/sfx/hydra_travel.ogg?v=20261210_1',
  hydra_hit: './audio/sfx/hydra_hit.ogg?v=20261210_1',
  shredder_fire_primary: './audio/sfx/shredder_fire_primary.ogg?v=20261210_1',
  shredder_fire_alt: './audio/sfx/shredder_fire_alt.ogg?v=20261210_1',
  shredder_travel: './audio/sfx/shredder_travel.ogg?v=20261210_1',
  shredder_hit: './audio/sfx/shredder_hit.ogg?v=20261210_1',
  prism_fire_primary: './audio/sfx/prism_fire_primary.ogg?v=20261210_1',
  prism_fire_alt: './audio/sfx/prism_fire_alt.ogg?v=20261210_1',
  prism_orb_travel: './audio/sfx/prism_orb_travel.ogg?v=20261210_1',
  prism_hit: './audio/sfx/prism_hit.ogg?v=20261210_1',
  prism_combo_hit: './audio/sfx/prism_combo_hit.ogg?v=20261210_1',
  cleaver_fire_primary: './audio/sfx/cleaver_fire_primary.ogg?v=20261210_1',
  cleaver_fire_alt: './audio/sfx/cleaver_fire_alt.ogg?v=20261210_1',
  cleaver_travel: './audio/sfx/cleaver_travel.ogg?v=20261210_1',
  cleaver_ricochet: './audio/sfx/cleaver_ricochet.ogg?v=20261210_1',
  cleaver_hit_exp: './audio/sfx/cleaver_hit_exp.ogg?v=20261210_1',
  sludge_fire_primary: './audio/sfx/sludge_fire_primary.ogg?v=20261210_1',
  sludge_fire_alt: './audio/sfx/sludge_fire_alt.ogg?v=20261210_1',
  sludge_travel: './audio/sfx/sludge_travel.ogg?v=20261210_1',
  sludge_hit: './audio/sfx/sludge_hit.ogg?v=20261210_1',
  railgun_fire_primary: './audio/sfx/railgun_fire_primary.ogg?v=20261210_1',
  railgun_zoom: './audio/sfx/railgun_zoom.ogg?v=20261210_1',
  railgun_hit: './audio/sfx/railgun_hit.ogg?v=20261210_1',
  singularity_fire_primary: './audio/sfx/singularity_fire_primary.ogg?v=20261210_1',
  singularity_fire_alt: './audio/sfx/singularity_fire_alt.ogg?v=20261210_1',
  singularity_travel: './audio/sfx/singularity_travel.ogg?v=20261210_1',
  singularity_hit: './audio/sfx/singularity_hit.ogg?v=20261210_1',
};

const MAX_TRAVEL_VOICES = 6;

export type AnnouncerKey =
  | 'eliminate_hostiles'
  | 'stage_cleared'
  | 'deathmatch_start'
  | 'ctf_start'
  | 'first_scrap'
  | 'twin_wreck'
  | 'triple_shred'
  | 'slagstorm'
  | 'carnage'
  | 'apex_overlord'
  | 'skullcrack'
  | 'overcharge'
  | 'velocity_boost'
  | 'red_flag_taken'
  | 'blue_flag_taken'
  | 'red_flag_returned'
  | 'blue_flag_returned'
  | 'red_scores'
  | 'blue_scores';

const ANNOUNCER_FILES: Record<AnnouncerKey, string> = {
  eliminate_hostiles: './audio/announcer/eliminate_hostiles.ogg?v=20261212_1',
  stage_cleared: './audio/announcer/stage_cleared.ogg?v=20261212_1',
  deathmatch_start: './audio/announcer/deathmatch_start.ogg?v=20261212_1',
  ctf_start: './audio/announcer/ctf_start.ogg?v=20261212_1',
  first_scrap: './audio/announcer/first_scrap.ogg?v=20261212_1',
  twin_wreck: './audio/announcer/twin_wreck.ogg?v=20261212_1',
  triple_shred: './audio/announcer/triple_shred.ogg?v=20261212_1',
  slagstorm: './audio/announcer/slagstorm.ogg?v=20261212_1',
  carnage: './audio/announcer/carnage.ogg?v=20261212_1',
  apex_overlord: './audio/announcer/apex_overlord.ogg?v=20261212_1',
  skullcrack: './audio/announcer/skullcrack.ogg?v=20261212_1',
  overcharge: './audio/announcer/overcharge.ogg?v=20261212_1',
  velocity_boost: './audio/announcer/velocity_boost.ogg?v=20261212_1',
  red_flag_taken: './audio/announcer/red_flag_taken.ogg?v=20261212_1',
  blue_flag_taken: './audio/announcer/blue_flag_taken.ogg?v=20261212_1',
  red_flag_returned: './audio/announcer/red_flag_returned.ogg?v=20261212_1',
  blue_flag_returned: './audio/announcer/blue_flag_returned.ogg?v=20261212_1',
  red_scores: './audio/announcer/red_scores.ogg?v=20261212_1',
  blue_scores: './audio/announcer/blue_scores.ogg?v=20261212_1',
};

export type TauntVoice = 'optimus' | 'cartman' | 'spongebob';

const TAUNT_FILES: Record<TauntVoice, string[]> = {
  optimus: [
    './audio/taunts/optimus_1.ogg?v=20261213_1',
    './audio/taunts/optimus_2.ogg?v=20261213_1',
    './audio/taunts/optimus_3.ogg?v=20261213_1',
    './audio/taunts/optimus_4.ogg?v=20261213_1',
    './audio/taunts/optimus_5.ogg?v=20261213_1',
  ],
  cartman: [
    './audio/taunts/cartman_1.ogg?v=20261213_1',
    './audio/taunts/cartman_2.ogg?v=20261213_1',
    './audio/taunts/cartman_3.ogg?v=20261213_1',
    './audio/taunts/cartman_4.ogg?v=20261213_1',
    './audio/taunts/cartman_5.ogg?v=20261213_1',
  ],
  spongebob: [
    './audio/taunts/spongebob_1.ogg?v=20261213_1',
    './audio/taunts/spongebob_2.ogg?v=20261213_1',
    './audio/taunts/spongebob_3.ogg?v=20261213_1',
    './audio/taunts/spongebob_4.ogg?v=20261213_1',
    './audio/taunts/spongebob_5.ogg?v=20261213_1',
  ],
};

interface TravelVoice {
  src: AudioBufferSourceNode;
  panner: PannerNode;
  gain: GainNode;
}

const STAGE_TRACKS = [
  './audio/stage_1.mp3?v=20261210_1',
  './audio/stage_2.mp3?v=20261210_1',
  './audio/stage_3.mp3?v=20261210_1',
  './audio/stage_4.mp3?v=20261210_1',
];

class SoundEngine {
  private ctx: AudioContext | null = null;
  private sfxGain: GainNode | null = null;
  private announcerGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private sfxBuffers = new Map<SfxKey, AudioBuffer>();
  private announcerBuffers = new Map<AnnouncerKey, AudioBuffer>();
  private tauntBuffers = new Map<string, AudioBuffer>();
  private musicBuffers = new Map<string, AudioBuffer>();
  private musicLoading = new Map<string, Promise<AudioBuffer | null>>();
  private activeMusicSrc: AudioBufferSourceNode | null = null;
  private activeMusicUrl = '';
  private activeMusicOffset = 0;
  private activeMusicStartTime = 0;
  private musicToken = 0;
  private announcerCurrentSrc: AudioBufferSourceNode | null = null;
  private tauntCurrentSrc: AudioBufferSourceNode | null = null;
  private lastTauntTime = 0;
  private lastTauntUrl = '';
  private duckCount = 0;
  private sfxPreloadStarted = false;
  private travelVoices = new Map<number, TravelVoice>();
  private rawAudioCache = new Map<string, ArrayBuffer>();
  private rawPrefetchStarted = false;
  private lastSpatialAt = new Map<string, number>();
  private activeSpatialVoices = 0;
  private sfxVol = 0.42;
  private musicVol = 0.75;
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
      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.knee.value = 12;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.12;
      compressor.connect(this.ctx.destination);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.sfxVol;
      this.sfxGain.connect(compressor);
      this.announcerGain = this.ctx.createGain();
      this.announcerGain.gain.value = 1.0;
      this.announcerGain.connect(compressor);
      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.musicVol;
      this.musicGain.connect(compressor);
      this.createNoiseBuffer();
      this.preloadSfx();
      this.loadMusicBuffer('./audio/menu_theme.mp3?v=20261210_1');
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public unlockAudio(): void {
    this.init();
    if (this.menuMusicWanted && this.menuAudio && this.menuAudio.paused && !this.activeMusicSrc) {
      this.menuAudio.play().catch(() => {});
    }
    if (this.stageMusicWanted && this.stageAudio && this.stageAudio.paused && !this.activeMusicSrc) {
      this.stageAudio.play().catch(() => {});
    }
  }

  private loadMusicBuffer(url: string): Promise<AudioBuffer | null> {
    const cached = this.musicBuffers.get(url);
    if (cached) return Promise.resolve(cached);
    const inflight = this.musicLoading.get(url);
    if (inflight) return inflight;
    const p = fetch(url)
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((buf) => (buf && this.ctx ? this.ctx.decodeAudioData(buf) : null))
      .then((decoded) => {
        if (decoded) this.musicBuffers.set(url, decoded);
        return decoded;
      })
      .catch(() => null);
    this.musicLoading.set(url, p);
    return p;
  }

  private stopWebMusic(preserveOffset = false): void {
    if (this.activeMusicSrc) {
      if (preserveOffset && this.ctx) {
        this.activeMusicOffset = Math.max(0, this.ctx.currentTime - this.activeMusicStartTime);
      } else {
        this.activeMusicOffset = 0;
      }
      try {
        this.activeMusicSrc.stop();
        this.activeMusicSrc.disconnect();
      } catch {
        // ignore
      }
      this.activeMusicSrc = null;
    }
  }

  private playWebMusic(url: string, restart: boolean, onFail: () => void): void {
    this.init();
    const token = ++this.musicToken;
    if (restart) {
      this.activeMusicOffset = 0;
    }
    this.activeMusicUrl = url;
    this.loadMusicBuffer(url).then((buf) => {
      if (token !== this.musicToken) return;
      const wanted = url.includes('menu_theme') ? this.menuMusicWanted : this.stageMusicWanted;
      if (!wanted) return;
      if (!buf || !this.ctx || !this.musicGain) {
        onFail();
        return;
      }
      this.stopWebMusic(false);
      // Stop HTMLAudio fallback if Web Audio buffer is ready
      if (this.menuAudio && !this.menuAudio.paused) this.menuAudio.pause();
      if (this.stageAudio && !this.stageAudio.paused) this.stageAudio.pause();
      this.stopSynthFallback();

      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const offset = this.activeMusicOffset % Math.max(0.01, buf.duration);
      src.connect(this.musicGain);
      src.start(0, offset);
      this.activeMusicSrc = src;
      this.activeMusicStartTime = this.ctx.currentTime - offset;
    });
  }

  public prefetchRawAudio(): void {
    if (this.rawPrefetchStarted || typeof window === 'undefined') return;
    this.rawPrefetchStarted = true;
    const urls: string[] = [
      ...Object.values(SFX_FILES),
      ...Object.values(ANNOUNCER_FILES),
      ...Object.values(TAUNT_FILES).flat(),
    ];
    let idx = 0;
    const pump = () => {
      const batch = urls.slice(idx, idx + 3);
      idx += 3;
      if (batch.length === 0) return;
      Promise.all(
        batch.map((url) =>
          this.rawAudioCache.has(url)
            ? Promise.resolve()
            : fetch(url)
                .then((r) => (r.ok ? r.arrayBuffer() : null))
                .then((ab) => {
                  if (ab) this.rawAudioCache.set(url, ab);
                })
                .catch(() => {})
        )
      ).finally(() => {
        if (idx < urls.length) window.setTimeout(pump, 60);
      });
    };
    window.setTimeout(pump, 500);
  }

  private preloadSfx(): void {
    if (this.sfxPreloadStarted || !this.ctx) return;
    this.sfxPreloadStarted = true;
    const ctx = this.ctx;
    const tasks: Array<() => Promise<void>> = [];

    const enqueue = (url: string, onDecoded: (b: AudioBuffer) => void) => {
      tasks.push(async () => {
        try {
          let raw = this.rawAudioCache.get(url);
          if (!raw) {
            const res = await fetch(url);
            if (!res.ok) return;
            raw = await res.arrayBuffer();
            this.rawAudioCache.set(url, raw);
          }
          const decoded = await ctx.decodeAudioData(raw.slice(0));
          if (decoded) onDecoded(decoded);
        } catch {
          // ignore
        }
      });
    };

    for (const [key, url] of Object.entries(SFX_FILES) as [SfxKey, string][]) {
      enqueue(url, (b) => {
        this.sfxBuffers.set(key, b);
      });
    }
    for (const [key, url] of Object.entries(ANNOUNCER_FILES) as [AnnouncerKey, string][]) {
      enqueue(url, (b) => {
        this.announcerBuffers.set(key, b);
      });
    }
    for (const urls of Object.values(TAUNT_FILES)) {
      for (const url of urls) {
        enqueue(url, (b) => {
          this.tauntBuffers.set(url, b);
        });
      }
    }

    let cursor = 0;
    const step = () => {
      const slice = tasks.slice(cursor, cursor + 3);
      cursor += 3;
      if (slice.length === 0) return;
      Promise.all(slice.map((fn) => fn())).finally(() => {
        if (cursor < tasks.length) {
          window.setTimeout(step, 45);
        }
      });
    };
    step();
  }

  private applyMixLevels(): void {
    const duckFactor = this.duckCount > 0 ? 0.62 : 1.0;
    if (this.sfxGain) {
      this.sfxGain.gain.value = this.sfxVol * duckFactor;
    }
    if (this.musicGain) {
      this.musicGain.gain.value = this.musicVol * duckFactor;
    }
    if (this.menuAudio) {
      this.menuAudio.volume = this.musicVol * duckFactor;
    }
    if (this.stageAudio) {
      this.stageAudio.volume = this.musicVol * duckFactor;
    }
  }

  setVolumes(sfx: number, music: number): void {
    this.sfxVol = Math.max(0, Math.min(1, sfx));
    this.musicVol = Math.max(0, Math.min(1, music));
    this.applyMixLevels();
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
    const menuUrl = './audio/menu_theme.mp3?v=20261210_1';
    this.playWebMusic(menuUrl, restart, () => {
      if (!this.menuMusicWanted) return;
      const audio = this.ensureMenuAudio();
      audio.volume = this.musicVol;
      if (restart) audio.currentTime = 0;
      if (audio.paused) {
        audio.play().catch(() => {
          this.bindMenuUnlock();
        });
      }
    });
    // Also attempt HTMLAudio immediately in case ctx is still suspended pre-gesture
    if (!this.activeMusicSrc && (!this.ctx || this.ctx.state !== 'running')) {
      const audio = this.ensureMenuAudio();
      audio.volume = this.musicVol;
      if (restart) audio.currentTime = 0;
      if (audio.paused) {
        audio.play().catch(() => {
          this.bindMenuUnlock();
        });
      }
    }
  }

  pauseMenuMusic(): void {
    this.musicToken++;
    this.stopWebMusic(true);
    if (this.menuAudio && !this.menuAudio.paused) {
      this.menuAudio.pause();
    }
  }

  stopMenuMusic(): void {
    this.menuMusicWanted = false;
    this.musicToken++;
    this.stopWebMusic(false);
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

  private playBuffer(key: SfxKey, gainVal = 0.8, playbackRate = 1.0): boolean {
    if (!this.ctx || !this.sfxGain || this.sfxVol <= 0.01) return false;
    const buf = this.sfxBuffers.get(key);
    if (!buf) return false;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = playbackRate;
    const gain = this.ctx.createGain();
    gain.gain.value = gainVal;
    src.connect(gain);
    gain.connect(this.sfxGain);
    src.start();
    return true;
  }

  private playBufferAt(key: SfxKey, pos: THREE.Vector3, gainVal = 0.85, playbackRate = 1.0): boolean {
    if (!this.ctx || !this.sfxGain || this.sfxVol <= 0.01) return false;
    if (this.activeSpatialVoices >= 18) return false;
    const nowMs = performance.now();
    const lastMs = this.lastSpatialAt.get(key) ?? 0;
    if (nowMs - lastMs < 45) return false;
    this.lastSpatialAt.set(key, nowMs);

    const buf = this.sfxBuffers.get(key);
    if (!buf) return false;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = playbackRate;
    const panner = this.ctx.createPanner();
    panner.panningModel = 'equalpower';
    panner.distanceModel = 'inverse';
    panner.refDistance = 5;
    panner.maxDistance = 75;
    panner.rolloffFactor = 1.1;
    panner.positionX.value = pos.x;
    panner.positionY.value = pos.y;
    panner.positionZ.value = pos.z;
    const gain = this.ctx.createGain();
    gain.gain.value = gainVal;
    src.connect(panner);
    panner.connect(gain);
    gain.connect(this.sfxGain);
    this.activeSpatialVoices++;
    src.onended = () => {
      this.activeSpatialVoices = Math.max(0, this.activeSpatialVoices - 1);
      try {
        src.disconnect();
        panner.disconnect();
        gain.disconnect();
      } catch {
        // ignore
      }
    };
    src.start();
    return true;
  }

  updateListener(pos: THREE.Vector3, forward: THREE.Vector3): void {
    if (!this.ctx) return;
    const l = this.ctx.listener;
    if (l.positionX) {
      l.positionX.value = pos.x;
      l.positionY.value = pos.y;
      l.positionZ.value = pos.z;
      l.forwardX.value = forward.x;
      l.forwardY.value = forward.y;
      l.forwardZ.value = forward.z;
      l.upX.value = 0;
      l.upY.value = 1;
      l.upZ.value = 0;
    } else if (l.setPosition) {
      l.setPosition(pos.x, pos.y, pos.z);
      l.setOrientation(forward.x, forward.y, forward.z, 0, 1, 0);
    }
  }

  private static travelKeyForKind(kind: string): SfxKey | null {
    switch (kind) {
      case 'rocket':
      case 'micro_rocket':
        return 'hydra_travel';
      case 'shard':
      case 'canister':
        return 'shredder_travel';
      case 'prism_orb':
        return 'prism_orb_travel';
      case 'cleaver':
      case 'cleaver_exp':
        return 'cleaver_travel';
      case 'sludge':
      case 'sludge_mega':
        return 'sludge_travel';
      case 'singularity':
        return 'singularity_travel';
      default:
        return null;
    }
  }

  syncProjectileTravelLoops(
    projectiles: Array<{ id: number; kind: string; pos: THREE.Vector3 }>,
    listenerPos: THREE.Vector3
  ): void {
    if (!this.ctx || !this.sfxGain || this.sfxVol <= 0.01) {
      this.stopAllProjectileLoops();
      return;
    }

    const candidates: Array<{ id: number; key: SfxKey; pos: THREE.Vector3; distSq: number }> = [];
    const maxDistSq = 55 * 55;
    for (const p of projectiles) {
      const key = SoundEngine.travelKeyForKind(p.kind);
      if (!key || !this.sfxBuffers.has(key)) continue;
      const dSq = p.pos.distanceToSquared(listenerPos);
      if (dSq <= maxDistSq) {
        candidates.push({ id: p.id, key, pos: p.pos, distSq: dSq });
      }
    }

    candidates.sort((a, b) => a.distSq - b.distSq);
    const active = candidates.slice(0, MAX_TRAVEL_VOICES);
    const activeIds = new Set(active.map((c) => c.id));

    for (const [id, voice] of this.travelVoices) {
      if (!activeIds.has(id)) {
        try {
          voice.src.stop();
          voice.src.disconnect();
          voice.panner.disconnect();
          voice.gain.disconnect();
        } catch {
          // Ignore already stopped
        }
        this.travelVoices.delete(id);
      }
    }

    for (const c of active) {
      let voice = this.travelVoices.get(c.id);
      if (!voice) {
        const buf = this.sfxBuffers.get(c.key);
        if (!buf) continue;
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        const panner = this.ctx.createPanner();
        panner.panningModel = 'equalpower';
        panner.distanceModel = 'inverse';
        panner.refDistance = 4;
        panner.maxDistance = 55;
        panner.rolloffFactor = 1.25;
        const gain = this.ctx.createGain();
        gain.gain.value = 0.42;
        src.connect(panner);
        panner.connect(gain);
        gain.connect(this.sfxGain);
        src.start(0, Math.random() * Math.max(0.1, buf.duration * 0.5));
        voice = { src, panner, gain };
        this.travelVoices.set(c.id, voice);
      }
      voice.panner.positionX.value = c.pos.x;
      voice.panner.positionY.value = c.pos.y;
      voice.panner.positionZ.value = c.pos.z;
    }
  }

  stopAllProjectileLoops(): void {
    for (const [, voice] of this.travelVoices) {
      try {
        voice.src.stop();
        voice.src.disconnect();
        voice.panner.disconnect();
        voice.gain.disconnect();
      } catch {
        // Ignore already stopped
      }
    }
    this.travelVoices.clear();
  }

  playWeaponFire(weapon: WeaponId, alt: boolean): void {
    this.init();
    const rate = 0.96 + Math.random() * 0.08;
    const keyMap: Record<WeaponId, SfxKey> = {
      hydra: alt ? 'hydra_fire_alt' : 'hydra_fire_primary',
      shredder: alt ? 'shredder_fire_alt' : 'shredder_fire_primary',
      prism: alt ? 'prism_fire_alt' : 'prism_fire_primary',
      cleaver: alt ? 'cleaver_fire_alt' : 'cleaver_fire_primary',
      sludge: alt ? 'sludge_fire_alt' : 'sludge_fire_primary',
      railgun: 'railgun_fire_primary',
      singularity: alt ? 'singularity_fire_alt' : 'singularity_fire_primary',
    };
    if (this.playBuffer(keyMap[weapon], 0.85, rate)) {
      return;
    }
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

  playRailgunZoom(): void {
    this.init();
    if (!this.playBuffer('railgun_zoom', 0.7)) {
      this.playTone(680, 1120, 0.05, 'sine', 0.14);
    }
  }

  playHitscanImpact(weapon: 'prism' | 'railgun', pos?: THREE.Vector3): void {
    this.init();
    const key: SfxKey = weapon === 'railgun' ? 'railgun_hit' : 'prism_hit';
    const played = pos ? this.playBufferAt(key, pos, 0.75) : this.playBuffer(key, 0.75);
    if (!played) {
      this.playTone(weapon === 'railgun' ? 880 : 1200, 220, 0.1, 'triangle', 0.18);
    }
  }

  playProjectileHit(kind: string, pos?: THREE.Vector3): void {
    this.init();
    let key: SfxKey = 'hydra_hit';
    switch (kind) {
      case 'rocket':
      case 'micro_rocket':
        key = 'hydra_hit';
        break;
      case 'shard':
      case 'canister':
        key = 'shredder_hit';
        break;
      case 'prism_orb':
        key = 'prism_hit';
        break;
      case 'cleaver':
        key = 'cleaver_ricochet';
        break;
      case 'cleaver_exp':
        key = 'cleaver_hit_exp';
        break;
      case 'sludge':
      case 'sludge_mega':
        key = 'sludge_hit';
        break;
      case 'singularity':
        key = 'singularity_hit';
        break;
      default:
        this.playExplosion(false);
        return;
    }
    const rate = 0.94 + Math.random() * 0.12;
    const played = pos ? this.playBufferAt(key, pos, 0.85, rate) : this.playBuffer(key, 0.85, rate);
    if (!played) {
      this.playExplosion(kind === 'singularity');
    }
  }

  playHydraLoad(count: number): void {
    this.init();
    this.playTone(340 + count * 65, 420 + count * 65, 0.06, 'square', 0.22);
  }

  playExplosion(heavy = false): void {
    this.init();
    if (this.playBuffer(heavy ? 'singularity_hit' : 'hydra_hit', heavy ? 0.9 : 0.75)) {
      return;
    }
    this.playTone(heavy ? 110 : 140, 24, heavy ? 0.65 : 0.42, 'sawtooth', heavy ? 0.6 : 0.45);
    this.playNoise(heavy ? 0.7 : 0.45, heavy ? 600 : 950, 'lowpass', heavy ? 0.7 : 0.55);
  }

  playResonanceCombo(pos?: THREE.Vector3): void {
    this.init();
    const played = pos
      ? this.playBufferAt('prism_combo_hit', pos, 0.95)
      : this.playBuffer('prism_combo_hit', 0.95);
    if (played) return;
    this.playTone(1200, 60, 0.75, 'sawtooth', 0.55);
    this.playTone(600, 45, 0.85, 'sine', 0.5);
    this.playNoise(0.65, 1800, 'bandpass', 0.65);
  }

  playRicochet(kind?: string, pos?: THREE.Vector3): void {
    this.init();
    const key: SfxKey = kind === 'cleaver' ? 'cleaver_ricochet' : 'shredder_hit';
    const rate = 0.92 + Math.random() * 0.16;
    const played = pos ? this.playBufferAt(key, pos, 0.6, rate) : this.playBuffer(key, 0.6, rate);
    if (!played) {
      this.playTone(1600 + Math.random() * 600, 650, 0.08, 'triangle', 0.16);
    }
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

  private static mapAnnouncementKey(text: string): AnnouncerKey | null {
    const upper = text.trim().toUpperCase();
    if (upper.includes('ELIMINATE HOSTILES')) return 'eliminate_hostiles';
    switch (upper) {
      case 'STAGE CLEARED!':
        return 'stage_cleared';
      case 'DEATHMATCH — 25 FRAGS TO WIN':
        return 'deathmatch_start';
      case 'CAPTURE THE FLAG — 3 CAPTURES':
        return 'ctf_start';
      case 'FIRST SCRAP!':
      case 'FIRST BLOOD!':
        return 'first_scrap';
      case 'TWIN WRECK!':
      case 'DOUBLE KILL!':
        return 'twin_wreck';
      case 'TRIPLE SHRED!':
      case 'MULTI KILL!':
        return 'triple_shred';
      case 'SLAGSTORM!':
      case 'MEGA KILL!':
        return 'slagstorm';
      case 'CARNAGE!':
      case 'MONSTER KILL!':
        return 'carnage';
      case 'APEX OVERLORD!':
      case 'GODLIKE!':
        return 'apex_overlord';
      case 'SKULLCRACK!':
      case 'HEADSHOT!':
        return 'skullcrack';
      case 'OVERCHARGE — 2X DAMAGE!':
        return 'overcharge';
      case 'VELOCITY BOOST!':
        return 'velocity_boost';
      case 'RED FLAG TAKEN!':
        return 'red_flag_taken';
      case 'BLUE FLAG TAKEN!':
        return 'blue_flag_taken';
      case 'RED FLAG RETURNED!':
        return 'red_flag_returned';
      case 'BLUE FLAG RETURNED!':
        return 'blue_flag_returned';
      case 'RED SCORES!':
        return 'red_scores';
      case 'BLUE SCORES!':
        return 'blue_scores';
      default:
        return null;
    }
  }

  private playAnnouncerBuffer(buf: AudioBuffer): void {
    if (!this.ctx || !this.announcerGain) return;
    if (this.announcerCurrentSrc) {
      try {
        this.announcerCurrentSrc.stop();
        this.announcerCurrentSrc.disconnect();
      } catch {
        // Ignore already stopped
      }
      this.announcerCurrentSrc = null;
      this.duckCount = Math.max(0, this.duckCount - 1);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const gain = this.ctx.createGain();
    gain.gain.value = 1.05;
    src.connect(gain);
    gain.connect(this.announcerGain);
    this.duckCount++;
    this.applyMixLevels();
    src.onended = () => {
      if (this.announcerCurrentSrc === src) {
        this.announcerCurrentSrc = null;
      }
      this.duckCount = Math.max(0, this.duckCount - 1);
      this.applyMixLevels();
    };
    this.announcerCurrentSrc = src;
    src.start();
  }

  playTaunt(voice?: TauntVoice, bypassCooldown = false): void {
    this.init();
    if (!this.ctx || !this.announcerGain) return;
    if (this.announcerCurrentSrc) return; // Announcer has priority
    const now = performance.now();
    if (!bypassCooldown && now - this.lastTauntTime < 6500) return;

    const voices: TauntVoice[] = ['optimus', 'cartman', 'spongebob'];
    const chosenVoice = voice ?? voices[Math.floor(Math.random() * voices.length)];
    const pool = TAUNT_FILES[chosenVoice];
    const candidates = pool.filter((u) => u !== this.lastTauntUrl);
    const url = candidates[Math.floor(Math.random() * candidates.length)] ?? pool[0];
    const buf = this.tauntBuffers.get(url);
    if (!buf) return;

    if (this.tauntCurrentSrc) {
      try {
        this.tauntCurrentSrc.stop();
        this.tauntCurrentSrc.disconnect();
      } catch {
        // Ignore
      }
      this.tauntCurrentSrc = null;
      this.duckCount = Math.max(0, this.duckCount - 1);
    }

    this.lastTauntTime = now;
    this.lastTauntUrl = url;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.88;
    src.connect(gain);
    gain.connect(this.announcerGain);
    this.duckCount++;
    this.applyMixLevels();
    src.onended = () => {
      if (this.tauntCurrentSrc === src) {
        this.tauntCurrentSrc = null;
      }
      this.duckCount = Math.max(0, this.duckCount - 1);
      this.applyMixLevels();
    };
    this.tauntCurrentSrc = src;
    src.start();
  }

  announce(text: string): void {
    this.init();
    if (this.sfxVol <= 0.01) return;
    const key = SoundEngine.mapAnnouncementKey(text);
    if (key) {
      const cached = this.announcerBuffers.get(key);
      if (cached) {
        this.playAnnouncerBuffer(cached);
        return;
      }
      // If still decoding on very first call, fetch/decode and play right away
      const ctx = this.ctx;
      if (ctx) {
        fetch(ANNOUNCER_FILES[key])
          .then((res) => (res.ok ? res.arrayBuffer() : null))
          .then((buf) => (buf ? ctx.decodeAudioData(buf) : null))
          .then((decoded) => {
            if (decoded) {
              this.announcerBuffers.set(key, decoded);
              this.playAnnouncerBuffer(decoded);
            }
          })
          .catch(() => {});
        return;
      }
    }
    this.playTone(220, 440, 0.15, 'sawtooth', 0.16);
    if ('speechSynthesis' in window) {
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

    if (!forceNewTrack && this.activeMusicUrl && !this.activeMusicUrl.includes('menu_theme')) {
      this.playWebMusic(this.activeMusicUrl, false, () => {
        if (this.stageAudio && this.stageAudio.paused && this.stageMusicWanted) {
          this.stageAudio.play().catch(() => this.bindStageUnlock());
        }
      });
      return;
    }

    this.stopSynthFallback();
    const idx = this.pickNextStageTrackIdx();
    const trackUrl = STAGE_TRACKS[idx];
    this.playWebMusic(trackUrl, true, () => {
      if (!this.stageMusicWanted) return;
      if (!this.stageAudio) {
        const audio = new Audio();
        audio.loop = true;
        audio.preload = 'auto';
        audio.addEventListener('error', () => {
          if (this.stageMusicWanted && !this.activeMusicSrc) {
            this.startSynthFallback();
          }
        });
        this.stageAudio = audio;
      }
      this.stageAudio.pause();
      this.stageAudio.src = trackUrl;
      this.stageAudio.currentTime = 0;
      this.stageAudio.volume = this.musicVol;
      this.stageAudio.play().catch((err) => {
        if (err && err.name === 'NotAllowedError') {
          this.bindStageUnlock();
        } else if (err && err.name !== 'AbortError') {
          this.startSynthFallback();
        }
      });
    });
  }

  pauseMusic(): void {
    this.stageMusicWanted = false;
    this.musicToken++;
    this.stopWebMusic(true);
    this.stopAllProjectileLoops();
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
    this.musicToken++;
    this.stopWebMusic(false);
    this.stopAllProjectileLoops();
    if (this.stageAudio) {
      this.stageAudio.pause();
      this.stageAudio.currentTime = 0;
    }
    this.stopSynthFallback();
  }
}

export const soundEngine = new SoundEngine();
