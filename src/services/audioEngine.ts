import { ALL_STYLE_KEYS, StyleKey, Track } from '../types/album';

export type CrossfadeDuration = 0 | 0.15 | 0.45;

export interface AudioEngineListeners {
  onTimeUpdate: (currentTime: number, duration: number) => void;
  onPlayStateChange: (isPlaying: boolean) => void;
  onTrackEnd: () => void;
  onSyncDriftUpdate: (driftMs: number) => void;
  onError: (error: string) => void;
}

class MultiplexAudioEngine {
  private audioContext: AudioContext | null = null;
  private audioElements: Partial<Record<StyleKey, HTMLAudioElement>> = {};
  private mediaNodes: Partial<Record<StyleKey, MediaElementAudioSourceNode>> = {};
  private gainNodes: Partial<Record<StyleKey, GainNode>> = {};
  private analyserNodes: Partial<Record<StyleKey, AnalyserNode>> = {};
  private masterGain: GainNode | null = null;

  private activeStyle: StyleKey = 'v1';
  private isPlaying = false;
  private pendingPlay = false;
  private volume = 0.85;
  private isMuted = false;
  private crossfadeDuration: CrossfadeDuration = 0.15;
  private playbackRate = 1.0;
  private currentTrack: Track | null = null;
  private listeners: AudioEngineListeners | null = null;
  private syncCheckInterval: number | null = null;
  private loadGeneration = 0;
  private radioTunerMode = false;
  private activeNoiseSource: AudioBufferSourceNode | null = null;
  private activeBurstGain: GainNode | null = null;
  private activeSampleSource: AudioBufferSourceNode | null = null;
  private activeSampleGain: GainNode | null = null;
  private tunerSampleBuffer: AudioBuffer | null = null;
  private tunerSampleLoading = false;

  public init(listeners: AudioEngineListeners) {
    this.listeners = listeners;
    this.setupAudioContext();
  }

  private getTrackStyles(): StyleKey[] {
    if (this.currentTrack?.activeVariations?.length) {
      return this.currentTrack.activeVariations;
    }
    return ['v1'];
  }

  private setupAudioContext() {
    if (this.audioContext) return;
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.audioContext = new AudioCtx();
    const ctx = this.audioContext;

    this.masterGain = ctx.createGain();
    this.masterGain.gain.setValueAtTime(this.isMuted ? 0 : this.volume, ctx.currentTime);
    this.masterGain.connect(ctx.destination);

    ALL_STYLE_KEYS.forEach((style) => {
      const audio = new Audio();
      audio.crossOrigin = 'anonymous';
      audio.preload = 'auto';
      audio.preservesPitch = true;

      audio.addEventListener('timeupdate', () => {
        if (style === this.activeStyle && this.listeners) {
          const dur =
            Number.isFinite(audio.duration) && audio.duration > 0
              ? audio.duration
              : this.currentTrack?.duration || 0;
          this.listeners.onTimeUpdate(audio.currentTime, dur);
        }
      });

      audio.addEventListener('loadedmetadata', () => {
        if (style === this.activeStyle && this.listeners) {
          const dur =
            Number.isFinite(audio.duration) && audio.duration > 0
              ? audio.duration
              : this.currentTrack?.duration || 0;
          this.listeners.onTimeUpdate(audio.currentTime, dur);
        }
      });

      audio.addEventListener('ended', () => {
        if (style === this.activeStyle && this.listeners) {
          this.listeners.onTrackEnd();
        }
      });

      audio.addEventListener('error', () => {
        if (audio.src && audio.src !== window.location.href && !audio.src.endsWith('/')) {
          console.warn(`Audio load warning for variation ${style}:`, audio.error);
          if (style === this.activeStyle && this.listeners) {
            this.listeners.onError(`Failed to load audio for variation ${style}`);
          }
        }
      });

      this.audioElements[style] = audio;

      try {
        const sourceNode = ctx.createMediaElementSource(audio);
        const gainNode = ctx.createGain();
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 128;
        analyser.smoothingTimeConstant = 0.8;

        gainNode.gain.setValueAtTime(style === this.activeStyle ? 1 : 0, ctx.currentTime);

        sourceNode.connect(analyser);
        analyser.connect(gainNode);
        gainNode.connect(this.masterGain!);

        this.mediaNodes[style] = sourceNode;
        this.gainNodes[style] = gainNode;
        this.analyserNodes[style] = analyser;
      } catch (err) {
        console.warn(`Could not connect Web Audio nodes for ${style}:`, err);
      }
    });

    this.startSyncGuard();
  }

  private startSyncGuard() {
    if (this.syncCheckInterval) clearInterval(this.syncCheckInterval);

    this.syncCheckInterval = window.setInterval(() => {
      if (!this.isPlaying || !this.currentTrack) return;

      const masterAudio = this.audioElements[this.activeStyle];
      if (!masterAudio || isNaN(masterAudio.currentTime)) return;

      if (this.listeners && !masterAudio.paused) {
        const dur =
          Number.isFinite(masterAudio.duration) && masterAudio.duration > 0
            ? masterAudio.duration
            : this.currentTrack?.duration || 0;
        this.listeners.onTimeUpdate(masterAudio.currentTime, dur);
      }

      const masterBaseTime = masterAudio.currentTime - (this.currentTrack.syncOffsets[this.activeStyle] || 0);
      let maxDrift = 0;

      this.getTrackStyles().forEach((style) => {
        if (style === this.activeStyle) return;
        const targetAudio = this.audioElements[style];
        if (!targetAudio || !targetAudio.src || targetAudio.readyState < 2) return;

        const targetOffset = this.currentTrack?.syncOffsets[style] || 0;
        const expectedTargetTime = masterBaseTime + targetOffset;
        const drift = Math.abs(targetAudio.currentTime - expectedTargetTime);

        if (drift > maxDrift) {
          maxDrift = drift;
        }

        if (drift > 0.035 && !targetAudio.seeking && !masterAudio.seeking) {
          targetAudio.currentTime = Math.max(0, expectedTargetTime);
        }
      });

      if (this.listeners) {
        this.listeners.onSyncDriftUpdate(Math.round(maxDrift * 1000));
      }
    }, 100);
  }

  public async loadTrack(
    track: Track,
    resolvedStemUrls: Partial<Record<StyleKey, string | null>>,
    preferredStyle?: StyleKey
  ) {
    this.setupAudioContext();
    const myGen = ++this.loadGeneration;
    this.currentTrack = track;
    const shouldResumePlay = this.isPlaying || this.pendingPlay;

    const validVariations = track.activeVariations?.length ? track.activeVariations : (['v1'] as StyleKey[]);
    if (preferredStyle && validVariations.includes(preferredStyle)) {
      this.activeStyle = preferredStyle;
    } else if (!validVariations.includes(this.activeStyle)) {
      this.activeStyle = validVariations[0];
    }

    // Update gains immediately for active style
    const ctx = this.audioContext;
    if (ctx) {
      const now = ctx.currentTime;
      ALL_STYLE_KEYS.forEach((style) => {
        const gainNode = this.gainNodes[style];
        if (gainNode) {
          gainNode.gain.cancelScheduledValues(now);
          gainNode.gain.setValueAtTime(style === this.activeStyle ? 1 : 0, now);
        }
      });
    }

    ALL_STYLE_KEYS.forEach((style) => {
      const audio = this.audioElements[style];
      if (audio) {
        audio.pause();
      }
    });

    const loadPromises = ALL_STYLE_KEYS.map((style) => {
      const audio = this.audioElements[style];
      if (!audio) return Promise.resolve();

      const isEnabled = validVariations.includes(style);
      const url = isEnabled ? resolvedStemUrls[style] : null;
      if (!url) {
        audio.removeAttribute('src');
        audio.load();
        return Promise.resolve();
      }

      return new Promise<void>((resolve) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          audio.removeEventListener('canplay', finish);
          audio.removeEventListener('loadedmetadata', finish);
          audio.removeEventListener('error', finish);
          resolve();
        };

        const timeout = window.setTimeout(finish, 3000);
        const onDone = () => {
          clearTimeout(timeout);
          finish();
        };

        audio.addEventListener('canplay', onDone, { once: true });
        audio.addEventListener('loadedmetadata', onDone, { once: true });
        audio.addEventListener('error', onDone, { once: true });

        audio.src = url;
        audio.playbackRate = this.playbackRate;
        audio.currentTime = 0;
        audio.load();
      });
    });

    await Promise.all(loadPromises);

    if (myGen !== this.loadGeneration) return;

    const activeAudio = this.audioElements[this.activeStyle];
    const initialDur =
      activeAudio && Number.isFinite(activeAudio.duration) && activeAudio.duration > 0
        ? activeAudio.duration
        : track.duration || 0;
    if (this.listeners) {
      this.listeners.onTimeUpdate(0, initialDur);
    }

    if (shouldResumePlay) {
      this.pendingPlay = false;
      await this.play();
    }
  }

  public setRadioTunerMode(enabled: boolean) {
    this.radioTunerMode = enabled;
    if (enabled) {
      void this.preloadTunerSample();
    }
  }

  private async preloadTunerSample(): Promise<void> {
    if (this.tunerSampleBuffer || this.tunerSampleLoading) return;
    this.setupAudioContext();
    const ctx = this.audioContext;
    if (!ctx) return;

    this.tunerSampleLoading = true;
    try {
      const response = await fetch(
        '/assets/aistudio/Y2Mate.is_-_Radio_Tuning_Noise_Static_Sound_Effect_no_copyright_a16a4e44.mp3'
      );
      if (!response.ok) return;
      const arrayBuf = await response.arrayBuffer();
      this.tunerSampleBuffer = await ctx.decodeAudioData(arrayBuf);
    } catch (err) {
      console.warn('Could not preload radio tuning compilation MP3:', err);
    } finally {
      this.tunerSampleLoading = false;
    }
  }

  private pickTunerSampleOffset(bufferDuration: number, clipDuration: number): number {
    // Prefer rich radio tuning & static hiss sections over the 10-20s steady hum test tone
    const windows: Array<[number, number]> = [];
    if (bufferDuration > 22) {
      windows.push([21.2, Math.min(45.5, bufferDuration - 0.3)]);
    }
    if (bufferDuration > 4.6) {
      windows.push([0.15, 4.6]);
    }
    if (bufferDuration > 9.5) {
      windows.push([5.1, 9.4]);
    }

    const eligible = windows.filter(([start, end]) => end - start >= clipDuration + 0.15);
    if (eligible.length > 0) {
      const [start, end] = eligible[Math.floor(Math.random() * eligible.length)];
      return start + Math.random() * Math.max(0, end - start - clipDuration);
    }
    return Math.random() * Math.max(0, bufferDuration - clipDuration);
  }

  public triggerTunerBurst(durationSec = 1.6, sweepDirection: -1 | 0 | 1 = 0, intensity = 0.28) {
    this.setupAudioContext();
    const ctx = this.audioContext;
    const masterGain = this.masterGain;
    if (!ctx || !masterGain) return;

    if (!this.tunerSampleBuffer && !this.tunerSampleLoading) {
      void this.preloadTunerSample();
    }

    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;

    // Fade out any overlapping burst/sample if user tunes rapidly
    if (this.activeBurstGain && this.activeNoiseSource) {
      try {
        this.activeBurstGain.gain.cancelScheduledValues(now);
        this.activeBurstGain.gain.setTargetAtTime(0.0001, now, 0.04);
        this.activeNoiseSource.stop(now + 0.1);
      } catch {
        // Ignore already-stopped node
      }
    }
    if (this.activeSampleGain && this.activeSampleSource) {
      try {
        this.activeSampleGain.gain.cancelScheduledValues(now);
        this.activeSampleGain.gain.setTargetAtTime(0.0001, now, 0.04);
        this.activeSampleSource.stop(now + 0.1);
      } catch {
        // Ignore already-stopped node
      }
    }

    const safeDuration = Math.max(0.35, Math.min(5.5, durationSec));
    const length = Math.max(1024, Math.floor(ctx.sampleRate * (safeDuration + 0.08)));
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);

    // Warm pink/tube noise + gentle analog crackle impulses
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.95 * b2 + white * 0.048;
        const crackle = Math.random() < 0.002 ? (Math.random() * 2 - 1) * 0.55 : 0;
        data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2) * 1.32 + white * 0.1 + crackle));
      }
    }

    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = buffer;

    const bandpass = ctx.createBiquadFilter();
    bandpass.type = 'bandpass';
    bandpass.Q.setValueAtTime(1.7, now);
    const startFreq = sweepDirection < 0 ? 2350 : 540;
    const midFreq = 1320;
    const endFreq = sweepDirection < 0 ? 580 : 2450;
    bandpass.frequency.setValueAtTime(startFreq, now);
    bandpass.frequency.exponentialRampToValueAtTime(midFreq, now + safeDuration * 0.48);
    bandpass.frequency.exponentialRampToValueAtTime(endFreq, now + safeDuration * 0.94);

    const warmthFilter = ctx.createBiquadFilter();
    warmthFilter.type = 'lowpass';
    warmthFilter.frequency.setValueAtTime(3200, now);

    const burstGain = ctx.createGain();
    const peakGain = this.isMuted ? 0 : Math.min(0.42, intensity * 0.85);
    burstGain.gain.setValueAtTime(0.0001, now);
    burstGain.gain.linearRampToValueAtTime(peakGain, now + safeDuration * 0.22);
    burstGain.gain.linearRampToValueAtTime(peakGain * 0.72, now + safeDuration * 0.55);
    burstGain.gain.exponentialRampToValueAtTime(0.0001, now + safeDuration);

    noiseSrc.connect(bandpass);
    bandpass.connect(warmthFilter);
    warmthFilter.connect(burstGain);
    burstGain.connect(masterGain);

    this.activeNoiseSource = noiseSrc;
    this.activeBurstGain = burstGain;

    noiseSrc.start(now);
    noiseSrc.stop(now + safeDuration + 0.04);

    // Layer random chunk from the uploaded radio tuning MP3 compilation
    if (this.tunerSampleBuffer && !this.isMuted) {
      const sampleBuf = this.tunerSampleBuffer;
      const offset = this.pickTunerSampleOffset(sampleBuf.duration, safeDuration);

      const sampleSrc = ctx.createBufferSource();
      sampleSrc.buffer = sampleBuf;
      sampleSrc.loop = offset + safeDuration > sampleBuf.duration;

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(280, now);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(3600, now);

      const sampleGain = ctx.createGain();
      const samplePeak = Math.min(0.5, intensity * 1.15);
      sampleGain.gain.setValueAtTime(0.0001, now);
      sampleGain.gain.linearRampToValueAtTime(samplePeak, now + safeDuration * 0.2);
      sampleGain.gain.linearRampToValueAtTime(samplePeak * 0.92, now + safeDuration * 0.52);
      sampleGain.gain.exponentialRampToValueAtTime(0.0001, now + safeDuration);

      sampleSrc.connect(hp);
      hp.connect(lp);
      lp.connect(sampleGain);
      sampleGain.connect(masterGain);

      this.activeSampleSource = sampleSrc;
      this.activeSampleGain = sampleGain;

      sampleSrc.start(now, offset, safeDuration + 0.05);
      sampleSrc.stop(now + safeDuration + 0.06);
    }
  }

  public switchStyle(targetStyle: StyleKey, customDurationSec?: number) {
    if (this.activeStyle === targetStyle) return;

    if (this.audioContext && this.audioContext.state === 'suspended') {
      this.audioContext.resume().catch(() => {});
    }

    const prevStyle = this.activeStyle;
    this.activeStyle = targetStyle;

    const prevIdx = ALL_STYLE_KEYS.indexOf(prevStyle);
    const nextIdx = ALL_STYLE_KEYS.indexOf(targetStyle);
    const sweepDir: -1 | 0 | 1 = nextIdx > prevIdx ? 1 : nextIdx < prevIdx ? -1 : 0;

    const ctx = this.audioContext;
    const now = ctx ? ctx.currentTime : 0;
    const duration = this.radioTunerMode
      ? Math.max(0.8, Math.min(5.2, customDurationSec ?? 1.6))
      : customDurationSec ?? this.crossfadeDuration;

    if (this.radioTunerMode && this.isPlaying) {
      this.triggerTunerBurst(duration, sweepDir, 0.28);
    }

    ALL_STYLE_KEYS.forEach((style) => {
      const gainNode = this.gainNodes[style];
      if (!gainNode || !ctx) {
        const audio = this.audioElements[style];
        if (audio) audio.volume = style === targetStyle ? (this.isMuted ? 0 : this.volume) : 0;
        return;
      }

      gainNode.gain.cancelScheduledValues(now);

      if (style === targetStyle) {
        if (duration <= 0.01) {
          gainNode.gain.setValueAtTime(1, now);
        } else if (this.radioTunerMode) {
          // Stay tucked behind rising static & tuning sweep, then fade in cleanly as static clears
          gainNode.gain.setValueAtTime(Math.max(0.015, gainNode.gain.value), now);
          gainNode.gain.linearRampToValueAtTime(0.05, now + duration * 0.42);
          gainNode.gain.linearRampToValueAtTime(0.42, now + duration * 0.72);
          gainNode.gain.linearRampToValueAtTime(1, now + duration);
        } else {
          gainNode.gain.setValueAtTime(gainNode.gain.value, now);
          gainNode.gain.linearRampToValueAtTime(1, now + duration);
        }
      } else {
        if (duration <= 0.01) {
          gainNode.gain.setValueAtTime(0, now);
        } else if (this.radioTunerMode && style === prevStyle) {
          // Outgoing variation dims gradually into the radio static
          gainNode.gain.setValueAtTime(gainNode.gain.value, now);
          gainNode.gain.linearRampToValueAtTime(0.18, now + duration * 0.25);
          gainNode.gain.linearRampToValueAtTime(0, now + duration * 0.56);
        } else {
          gainNode.gain.setValueAtTime(gainNode.gain.value, now);
          gainNode.gain.linearRampToValueAtTime(0, now + duration * 0.38);
        }
      }
    });

    const prevAudio = this.audioElements[prevStyle];
    const targetAudio = this.audioElements[targetStyle];
    if (prevAudio && targetAudio && this.currentTrack) {
      const prevOffset = this.currentTrack.syncOffsets[prevStyle] || 0;
      const targetOffset = this.currentTrack.syncOffsets[targetStyle] || 0;
      const masterTime = prevAudio.currentTime - prevOffset;
      const targetTime = masterTime + targetOffset;

      if (Math.abs(targetAudio.currentTime - targetTime) > 0.02) {
        targetAudio.currentTime = Math.max(0, targetTime);
      }
    }
  }

  public async play() {
    this.setupAudioContext();

    if (this.audioContext && this.audioContext.state === 'suspended') {
      this.audioContext.resume().catch((err) => {
        console.warn('AudioContext resume warning:', err);
      });
    }

    const trackStyles = this.getTrackStyles();
    const masterAudio = this.audioElements[this.activeStyle];
    const hasAnySrc = trackStyles.some((style) => {
      const a = this.audioElements[style];
      return Boolean(a && a.src && a.src !== window.location.href);
    });

    if (!hasAnySrc) {
      this.pendingPlay = true;
      this.isPlaying = true;
      if (this.listeners) this.listeners.onPlayStateChange(true);
      return;
    }

    this.pendingPlay = false;
    this.isPlaying = true;

    const baseTime = masterAudio
      ? masterAudio.currentTime - (this.currentTrack?.syncOffsets[this.activeStyle] || 0)
      : 0;

    let anyStarted = false;
    const playPromises = trackStyles.map(async (style) => {
      const audio = this.audioElements[style];
      if (audio && audio.src && audio.src !== window.location.href) {
        const offset = this.currentTrack?.syncOffsets[style] || 0;
        const desiredTime = Math.max(0, baseTime + offset);
        if (Math.abs(audio.currentTime - desiredTime) > 0.05) {
          audio.currentTime = desiredTime;
        }
        try {
          await audio.play();
          anyStarted = true;
        } catch (e) {
          console.warn(`Audio play deferred or interrupted for ${style}:`, e);
        }
      }
    });

    await Promise.all(playPromises);

    if (!anyStarted) {
      this.isPlaying = false;
      if (this.listeners) {
        this.listeners.onPlayStateChange(false);
        this.listeners.onError('Playback blocked or audio source not ready. Click Play to retry.');
      }
      return;
    }

    if (this.listeners) this.listeners.onPlayStateChange(true);
  }

  public pause() {
    this.isPlaying = false;
    this.pendingPlay = false;
    ALL_STYLE_KEYS.forEach((style) => {
      const audio = this.audioElements[style];
      if (audio) {
        audio.pause();
      }
    });
    if (this.listeners) this.listeners.onPlayStateChange(false);
  }

  public seek(seconds: number) {
    if (!this.currentTrack) return;
    const baseTime = seconds;

    this.getTrackStyles().forEach((style) => {
      const audio = this.audioElements[style];
      if (audio && audio.src && audio.src !== window.location.href) {
        const offset = this.currentTrack?.syncOffsets[style] || 0;
        audio.currentTime = Math.max(0, baseTime + offset);
      }
    });

    if (this.listeners) {
      const activeAudio = this.audioElements[this.activeStyle];
      const dur =
        activeAudio && Number.isFinite(activeAudio.duration) && activeAudio.duration > 0
          ? activeAudio.duration
          : this.currentTrack.duration;
      this.listeners.onTimeUpdate(seconds, dur);
    }
  }

  public setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.audioContext) {
      this.masterGain.gain.setValueAtTime(this.isMuted ? 0 : this.volume, this.audioContext.currentTime);
    } else {
      ALL_STYLE_KEYS.forEach((style) => {
        const audio = this.audioElements[style];
        if (audio && style === this.activeStyle) {
          audio.volume = this.isMuted ? 0 : this.volume;
        }
      });
    }
  }

  public setMuted(muted: boolean) {
    this.isMuted = muted;
    this.setVolume(this.volume);
  }

  public setCrossfadeDuration(duration: CrossfadeDuration) {
    this.crossfadeDuration = duration;
  }

  public setPlaybackRate(rate: number) {
    this.playbackRate = rate;
    ALL_STYLE_KEYS.forEach((style) => {
      const audio = this.audioElements[style];
      if (audio) {
        audio.playbackRate = rate;
      }
    });
  }

  public getFrequencyData(style: StyleKey): Uint8Array {
    const analyser = this.analyserNodes[style];
    if (!analyser) return new Uint8Array(64);

    const data = new Uint8Array(analyser.frequencyBinCount);
    analyser.getByteFrequencyData(data);
    return data;
  }

  public getActiveStyle(): StyleKey {
    return this.activeStyle;
  }

  public destroy() {
    if (this.syncCheckInterval) {
      clearInterval(this.syncCheckInterval);
      this.syncCheckInterval = null;
    }
    this.isPlaying = false;
    this.pendingPlay = false;
    this.loadGeneration++;
    ALL_STYLE_KEYS.forEach((style) => {
      const audio = this.audioElements[style];
      if (audio) {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
      }
      delete this.audioElements[style];
      delete this.mediaNodes[style];
      delete this.gainNodes[style];
      delete this.analyserNodes[style];
    });
    if (this.audioContext) {
      this.audioContext.close().catch(() => {});
      this.audioContext = null;
      this.masterGain = null;
    }
  }
}

export const audioEngine = new MultiplexAudioEngine();
