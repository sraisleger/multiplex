import { ALL_STYLE_KEYS, Album, AlbumStyleInfo, StyleKey } from '../types/album';

/**
 * Encode an AudioBuffer into standard 16-bit PCM WAV Blob
 */
export function audioBufferToWavBlob(buffer: AudioBuffer): Blob {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const format = 1; // PCM
  const bitDepth = 16;
  const bytesPerSample = bitDepth / 8;
  const blockAlign = numChannels * bytesPerSample;

  const length = buffer.length * blockAlign;
  const arrayBuffer = new ArrayBuffer(44 + length);
  const view = new DataView(arrayBuffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + length, true);
  writeString(8, 'WAVE');

  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, format, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitDepth, true);

  writeString(36, 'data');
  view.setUint32(40, length, true);

  const channels: Float32Array[] = [];
  for (let c = 0; c < numChannels; c++) {
    channels.push(buffer.getChannelData(c));
  }

  let offset = 44;
  for (let i = 0; i < buffer.length; i++) {
    for (let c = 0; c < numChannels; c++) {
      let sample = channels[c][i];
      sample = Math.max(-1, Math.min(1, sample));
      const intSample = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
      view.setInt16(offset, intSample, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

const CHORDS = [
  [130.81, 155.56, 196.0, 233.08, 293.66], // Cm9
  [103.83, 130.81, 155.56, 196.0, 261.63], // Abmaj7
  [77.78, 98.0, 116.54, 155.56, 196.0],    // Eb
  [116.54, 146.83, 174.61, 233.08, 293.66], // Bb
];

/**
 * Procedurally synthesize stems for any of the 9 variations (v1..v9) with matched BPM & measures.
 */
export async function renderDemoStemAudio(
  style: StyleKey,
  songIndex: number,
  durationSeconds = 32
): Promise<string> {
  const sampleRate = 44100;
  const ctx = new OfflineAudioContext(2, sampleRate * durationSeconds, sampleRate);

  const bpm = 90 + (songIndex % 6) * 10; // Matched per-song BPM
  const beatSec = 60 / bpm;
  const chordDuration = beatSec * 4;
  const totalChords = Math.ceil(durationSeconds / chordDuration);

  const masterGain = ctx.createGain();
  masterGain.gain.setValueAtTime(0.68, 0);
  masterGain.connect(ctx.destination);

  if (style === 'v1' || style === 'v8') {
    // Acoustic / Organic & Felt Piano variations
    const isPiano = style === 'v8';
    for (let chordIdx = 0; chordIdx < totalChords; chordIdx++) {
      const chord = CHORDS[chordIdx % CHORDS.length];
      const chordStart = chordIdx * chordDuration;
      const numNotes = isPiano ? 4 : 8;
      const noteStep = chordDuration / numNotes;

      for (let n = 0; n < numNotes; n++) {
        const noteTime = chordStart + n * noteStep;
        if (noteTime >= durationSeconds - 0.5) break;

        const freq = chord[(n * (isPiano ? 1 : 2) + (songIndex % 2)) % chord.length] * (isPiano ? 1.5 : 1);
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const pluckGain = ctx.createGain();
        const pluckFilter = ctx.createBiquadFilter();

        osc1.type = isPiano ? 'sine' : 'triangle';
        osc2.type = 'sine';
        osc1.frequency.setValueAtTime(freq, noteTime);
        osc2.frequency.setValueAtTime(freq * (isPiano ? 2 : 1.002), noteTime);

        pluckFilter.type = 'lowpass';
        pluckFilter.frequency.setValueAtTime(isPiano ? 900 : 1200 + (n % 4) * 350, noteTime);
        pluckFilter.frequency.exponentialRampToValueAtTime(260, noteTime + 0.6);

        pluckGain.gain.setValueAtTime(0.0001, noteTime);
        pluckGain.gain.exponentialRampToValueAtTime(isPiano ? 0.22 : 0.28, noteTime + 0.02);
        pluckGain.gain.exponentialRampToValueAtTime(0.001, noteTime + noteStep * 1.9);

        const panner = ctx.createStereoPanner();
        panner.pan.setValueAtTime(((n % 4) - 1.5) * 0.3, noteTime);

        osc1.connect(pluckFilter);
        osc2.connect(pluckFilter);
        pluckFilter.connect(pluckGain);
        pluckGain.connect(panner);
        panner.connect(masterGain);

        osc1.start(noteTime);
        osc2.start(noteTime);
        osc1.stop(noteTime + noteStep * 2);
        osc2.stop(noteTime + noteStep * 2);
      }

      const bassOsc = ctx.createOscillator();
      const bassGain = ctx.createGain();
      bassOsc.type = 'sine';
      bassOsc.frequency.setValueAtTime(chord[0] * 0.5, chordStart);
      bassGain.gain.setValueAtTime(0.32, chordStart);
      bassGain.gain.exponentialRampToValueAtTime(0.001, chordStart + chordDuration * 0.9);
      bassOsc.connect(bassGain);
      bassGain.connect(masterGain);
      bassOsc.start(chordStart);
      bassOsc.stop(chordStart + chordDuration);
    }
  } else if (style === 'v2' || style === 'v6' || style === 'v7') {
    // Electronic / Industrial / Dub variations
    const isIndustrial = style === 'v6';
    const isDub = style === 'v7';

    for (let chordIdx = 0; chordIdx < totalChords; chordIdx++) {
      const chord = CHORDS[chordIdx % CHORDS.length];
      const chordStart = chordIdx * chordDuration;

      for (let beat = 0; beat < 4; beat++) {
        const beatTime = chordStart + beat * beatSec;
        if (beatTime >= durationSeconds - 0.2) break;

        if (beat === 0 || (beat === 2 && !isDub)) {
          const kickOsc = ctx.createOscillator();
          const kickGain = ctx.createGain();
          kickOsc.frequency.setValueAtTime(isIndustrial ? 180 : 140, beatTime);
          kickOsc.frequency.exponentialRampToValueAtTime(isDub ? 32 : 38, beatTime + 0.14);
          kickGain.gain.setValueAtTime(isDub ? 0.85 : 0.7, beatTime);
          kickGain.gain.exponentialRampToValueAtTime(0.001, beatTime + 0.3);
          kickOsc.connect(kickGain);
          kickGain.connect(masterGain);
          kickOsc.start(beatTime);
          kickOsc.stop(beatTime + 0.32);
        }

        if (beat === 1 || beat === 3) {
          const snareOsc = ctx.createOscillator();
          const snareGain = ctx.createGain();
          snareOsc.type = isIndustrial ? 'sawtooth' : 'triangle';
          snareOsc.frequency.setValueAtTime(isIndustrial ? 260 : 190, beatTime);
          snareOsc.frequency.exponentialRampToValueAtTime(75, beatTime + 0.15);
          snareGain.gain.setValueAtTime(isDub ? 0.25 : 0.34, beatTime);
          snareGain.gain.exponentialRampToValueAtTime(0.001, beatTime + 0.18);
          snareOsc.connect(snareGain);
          snareGain.connect(masterGain);
          snareOsc.start(beatTime);
          snareOsc.stop(beatTime + 0.2);
        }

        if (!isDub) {
          for (let sub = 0; sub < 2; sub++) {
            const hatTime = beatTime + (sub * beatSec) / 2;
            const hatFilter = ctx.createBiquadFilter();
            hatFilter.type = 'highpass';
            hatFilter.frequency.setValueAtTime(7000, hatTime);

            const hatOsc = ctx.createOscillator();
            hatOsc.type = 'sawtooth';
            hatOsc.frequency.setValueAtTime(9000, hatTime);
            const hatGain = ctx.createGain();
            hatGain.gain.setValueAtTime(sub === 1 ? 0.08 : 0.04, hatTime);
            hatGain.gain.exponentialRampToValueAtTime(0.0001, hatTime + 0.05);

            hatOsc.connect(hatFilter);
            hatFilter.connect(hatGain);
            hatGain.connect(masterGain);
            hatOsc.start(hatTime);
            hatOsc.stop(hatTime + 0.06);
          }
        }
      }

      const bassSteps = isDub ? 4 : 8;
      for (let b = 0; b < bassSteps; b++) {
        const bassTime = chordStart + (b * chordDuration) / bassSteps;
        if (bassTime >= durationSeconds - 0.2) break;
        const bOsc = ctx.createOscillator();
        const bFilter = ctx.createBiquadFilter();
        const bGain = ctx.createGain();

        bOsc.type = isDub ? 'sine' : isIndustrial ? 'square' : 'sawtooth';
        bOsc.frequency.setValueAtTime(chord[0] * (isDub ? 0.45 : 0.5), bassTime);

        bFilter.type = 'lowpass';
        bFilter.frequency.setValueAtTime(isIndustrial ? 1400 : 850, bassTime);
        bFilter.frequency.exponentialRampToValueAtTime(220, bassTime + 0.2);

        bGain.gain.setValueAtTime(isDub ? 0.35 : 0.22, bassTime);
        bGain.gain.exponentialRampToValueAtTime(0.001, bassTime + (chordDuration / bassSteps) * 0.9);

        bOsc.connect(bFilter);
        bFilter.connect(bGain);
        bGain.connect(masterGain);
        bOsc.start(bassTime);
        bOsc.stop(bassTime + chordDuration / bassSteps);
      }

      const synthOsc = ctx.createOscillator();
      const synthGain = ctx.createGain();
      const synthFilter = ctx.createBiquadFilter();
      synthOsc.type = isIndustrial ? 'square' : 'sawtooth';
      synthOsc.frequency.setValueAtTime(chord[2] * (isDub ? 1 : 2), chordStart);
      synthFilter.type = 'lowpass';
      synthFilter.frequency.setValueAtTime(isDub ? 900 : 2100, chordStart);
      synthGain.gain.setValueAtTime(0.001, chordStart);
      synthGain.gain.linearRampToValueAtTime(0.11, chordStart + 0.18);
      synthGain.gain.exponentialRampToValueAtTime(0.001, chordStart + chordDuration - 0.05);

      synthOsc.connect(synthFilter);
      synthFilter.connect(synthGain);
      synthGain.connect(masterGain);
      synthOsc.start(chordStart);
      synthOsc.stop(chordStart + chordDuration);
    }
  } else {
    // v3 Ambient / v4 Lo-Fi Tape / v5 Orchestral / v9 Astral Choir variations
    const isOrchestral = style === 'v5';
    const isLoFi = style === 'v4';
    const isChoir = style === 'v9';

    for (let chordIdx = 0; chordIdx < totalChords; chordIdx++) {
      const chord = CHORDS[chordIdx % CHORDS.length];
      const chordStart = chordIdx * chordDuration;

      chord.forEach((freq, i) => {
        const droneOsc = ctx.createOscillator();
        const droneGain = ctx.createGain();
        const droneFilter = ctx.createBiquadFilter();
        const panner = ctx.createStereoPanner();

        droneOsc.type = isOrchestral ? 'sawtooth' : isLoFi ? 'triangle' : 'sine';
        const multiplier = i === 0 ? 0.5 : isChoir ? 2 : 1;
        droneOsc.frequency.setValueAtTime(freq * multiplier, chordStart);

        droneFilter.type = 'lowpass';
        droneFilter.frequency.setValueAtTime(isLoFi ? 650 : isOrchestral ? 1300 : 900 + i * 200, chordStart);

        droneGain.gain.setValueAtTime(0.0001, chordStart);
        droneGain.gain.linearRampToValueAtTime(0.15 / (i + 1), chordStart + chordDuration * 0.35);
        droneGain.gain.linearRampToValueAtTime(0.0001, chordStart + chordDuration * 1.05);

        panner.pan.setValueAtTime((i % 2 === 0 ? -1 : 1) * 0.45, chordStart);

        droneOsc.connect(droneFilter);
        droneFilter.connect(droneGain);
        droneGain.connect(panner);
        panner.connect(masterGain);

        droneOsc.start(chordStart);
        droneOsc.stop(chordStart + chordDuration * 1.1);
      });

      const bellTime = chordStart + chordDuration * 0.45;
      if (bellTime < durationSeconds - 1) {
        const bellOsc = ctx.createOscillator();
        const bellGain = ctx.createGain();
        bellOsc.type = 'sine';
        bellOsc.frequency.setValueAtTime(chord[chord.length - 1] * (isChoir ? 3 : 4), bellTime);
        bellGain.gain.setValueAtTime(0.075, bellTime);
        bellGain.gain.exponentialRampToValueAtTime(0.0001, bellTime + 3.0);

        const bellPan = ctx.createStereoPanner();
        bellPan.pan.setValueAtTime(0.5, bellTime);

        bellOsc.connect(bellGain);
        bellGain.connect(bellPan);
        bellPan.connect(masterGain);
        bellOsc.start(bellTime);
        bellOsc.stop(bellTime + 3.2);
      }
    }
  }

  const renderedBuffer = await ctx.startRendering();
  const wavBlob = audioBufferToWavBlob(renderedBuffer);
  return URL.createObjectURL(wavBlob);
}

export const DEFAULT_STYLES: Record<StyleKey, AlbumStyleInfo> = {
  v1: {
    key: 'v1',
    name: 'Acoustic / Organic',
    subtitle: 'Earth, Wood & Bone',
    badge: 'Unplugged',
    description: 'Handcrafted wooden guitars, intimate parlour reverb, natural harmonics, and raw campfire breath.',
    theme: {
      name: 'Amber Wood',
      primaryHex: '#f59e0b',
      accentHex: '#d97706',
      glowHex: 'rgba(245, 158, 11, 0.4)',
      gradientBg: 'from-amber-950/70 via-stone-900 to-amber-950/30',
      borderGlow: 'border-amber-500/50',
      tagBg: 'bg-amber-500/20',
      tagText: 'text-amber-300',
    },
    coverArtwork: '/triptych-closed.jpeg',
    tags: ['Analog', 'Fingerstyle', 'Natural Reverb'],
  },
  v2: {
    key: 'v2',
    name: 'Studio / Electronic',
    subtitle: 'Neon, Voltage & Voodoo',
    badge: 'Club Drive',
    description: 'Pumping drum machines, saturated saw leads, heavy sub voltage, and rhythmic occult hypnosis.',
    theme: {
      name: 'Cyber Violet',
      primaryHex: '#a855f7',
      accentHex: '#ec4899',
      glowHex: 'rgba(168, 85, 247, 0.4)',
      gradientBg: 'from-purple-950/70 via-slate-900 to-fuchsia-950/30',
      borderGlow: 'border-purple-500/50',
      tagBg: 'bg-purple-500/20',
      tagText: 'text-purple-300',
    },
    coverArtwork: '/the_devil.png',
    tags: ['Synthesizers', 'Sidechain Pulse', 'Modern Bass'],
  },
  v3: {
    key: 'v3',
    name: 'Ambient / Ethereal',
    subtitle: 'Cosmos, Drone & Shimmer',
    badge: 'Spatial',
    description: 'Infinite shimmer reverbs, time-stretched overtones, binaural panning, and celestial weightlessness.',
    theme: {
      name: 'Astral Teal',
      primaryHex: '#06b6d4',
      accentHex: '#3b82f6',
      glowHex: 'rgba(6, 182, 212, 0.4)',
      gradientBg: 'from-cyan-950/70 via-neutral-900 to-blue-950/30',
      borderGlow: 'border-cyan-500/50',
      tagBg: 'bg-cyan-500/20',
      tagText: 'text-cyan-300',
    },
    coverArtwork: '/Gemini_Generated_Image_dybbdrdybbdrdybb.jpeg',
    tags: ['Infinite Reverb', 'Drone', 'Harmonic Crystals'],
  },
  v4: {
    key: 'v4',
    name: 'Lo-Fi / Tape Dust',
    subtitle: 'Cassette Warmth & Grain',
    badge: 'Analog Tape',
    description: 'Saturated cassette flutter, vinyl crackle, muted highs, and late-night bedroom intimacy.',
    theme: {
      name: 'Crimson Dust',
      primaryHex: '#f43f5e',
      accentHex: '#e11d48',
      glowHex: 'rgba(244, 63, 94, 0.4)',
      gradientBg: 'from-rose-950/70 via-neutral-900 to-stone-950/40',
      borderGlow: 'border-rose-500/50',
      tagBg: 'bg-rose-500/20',
      tagText: 'text-rose-300',
    },
    coverArtwork: '/the_saloon.png',
    tags: ['Cassette', 'Tape Saturation', 'Vinyl Grain'],
  },
  v5: {
    key: 'v5',
    name: 'Orchestral / Score',
    subtitle: 'Strings, Brass & Horizon',
    badge: 'Cinematic',
    description: 'Sweeping chamber strings, low brass swells, and wide hall percussion arranged for dramatic scale.',
    theme: {
      name: 'Verdant Brass',
      primaryHex: '#10b981',
      accentHex: '#059669',
      glowHex: 'rgba(16, 185, 129, 0.4)',
      gradientBg: 'from-emerald-950/70 via-neutral-900 to-teal-950/30',
      borderGlow: 'border-emerald-500/50',
      tagBg: 'bg-emerald-500/20',
      tagText: 'text-emerald-300',
    },
    coverArtwork: '/the_tower.png',
    tags: ['Chamber Strings', 'Brass Swell', 'Widescreen'],
  },
  v6: {
    key: 'v6',
    name: 'Industrial / Grit',
    subtitle: 'Iron, Distortion & Spark',
    badge: 'Overdrive',
    description: 'Crushed metallic percussion, distorted modular basslines, and relentless mechanical momentum.',
    theme: {
      name: 'Forge Copper',
      primaryHex: '#f97316',
      accentHex: '#ea580c',
      glowHex: 'rgba(249, 115, 22, 0.4)',
      gradientBg: 'from-orange-950/70 via-neutral-900 to-red-950/30',
      borderGlow: 'border-orange-500/50',
      tagBg: 'bg-orange-500/20',
      tagText: 'text-orange-300',
    },
    coverArtwork: '/the_wasteland.png',
    tags: ['Distortion', 'Modular', 'Heavy Grit'],
  },
  v7: {
    key: 'v7',
    name: 'Dub / Sub-Bass',
    subtitle: 'Echo Chambers & Pressure',
    badge: 'Deep Sub',
    description: 'Spring-reverb snare tails, deep sub-octave pressure, and hypnotic tape-delay space.',
    theme: {
      name: 'Midnight Indigo',
      primaryHex: '#6366f1',
      accentHex: '#4f46e5',
      glowHex: 'rgba(99, 102, 241, 0.4)',
      gradientBg: 'from-indigo-950/70 via-neutral-900 to-slate-950/40',
      borderGlow: 'border-indigo-500/50',
      tagBg: 'bg-indigo-500/20',
      tagText: 'text-indigo-300',
    },
    coverArtwork: '/the_underground.png',
    tags: ['Sub-Bass', 'Spring Delay', 'Dub Mix'],
  },
  v8: {
    key: 'v8',
    name: 'Nocturne / Felt Piano',
    subtitle: 'Midnight Keys & Silence',
    badge: 'Intimate',
    description: 'Close-miked felt hammers, pedal resonance, and stripped-back harmonic stillness.',
    theme: {
      name: 'Silver Jade',
      primaryHex: '#14b8a6',
      accentHex: '#0d9488',
      glowHex: 'rgba(20, 184, 166, 0.4)',
      gradientBg: 'from-teal-950/70 via-neutral-900 to-stone-950/40',
      borderGlow: 'border-teal-500/50',
      tagBg: 'bg-teal-500/20',
      tagText: 'text-teal-300',
    },
    coverArtwork: '/purgatory.png',
    tags: ['Felt Piano', 'Minimal', 'Close Mic'],
  },
  v9: {
    key: 'v9',
    name: 'Astral / Choir',
    subtitle: 'Vocal Mist & Overtones',
    badge: 'Transcendent',
    description: 'Layered vocal harmonies, crystalline bell overtones, and suspended atmospheric lift.',
    theme: {
      name: 'Rose Nebula',
      primaryHex: '#ec4899',
      accentHex: '#db2777',
      glowHex: 'rgba(236, 72, 153, 0.4)',
      gradientBg: 'from-pink-950/70 via-neutral-900 to-purple-950/30',
      borderGlow: 'border-pink-500/50',
      tagBg: 'bg-pink-500/20',
      tagText: 'text-pink-300',
    },
    coverArtwork: '/voodoo.png',
    tags: ['Vocal Choir', 'Bells', 'Overtones'],
  },
};

export function createDefaultStyleRecord(): Record<StyleKey, AlbumStyleInfo> {
  const copy = {} as Record<StyleKey, AlbumStyleInfo>;
  ALL_STYLE_KEYS.forEach((key) => {
    copy[key] = { ...DEFAULT_STYLES[key], theme: { ...DEFAULT_STYLES[key].theme }, tags: [...DEFAULT_STYLES[key].tags] };
  });
  return copy;
}

export const INITIAL_ALBUM: Album = {
  id: 'multiplex-album-01',
  title: 'MULTIPLEX: OCCULT REALMS',
  artist: 'SRaisleger',
  year: '2026',
  genre: 'Western Gothic / Parallel Multiplex',
  isLocked: false,
  styles: createDefaultStyleRecord(),
  tracks: [
    {
      id: 'track-1',
      trackNumber: 1,
      title: 'Contrition',
      artist: 'SRaisleger',
      duration: 32,
      activeVariations: ['v1', 'v2', 'v3', 'v4'],
      stems: {
        v1: { id: 'stem-1-v1', type: 'demo', name: 'Contrition (Acoustic -1)', duration: 32 },
        v2: { id: 'stem-1-v2', type: 'demo', name: 'Contrition (Studio -2)', duration: 32 },
        v3: { id: 'stem-1-v3', type: 'demo', name: 'Contrition (Ambient -3)', duration: 32 },
        v4: { id: 'stem-1-v4', type: 'demo', name: 'Contrition (Tape Dust -4)', duration: 32 },
      },
      artwork: {
        v1: '/assets/aistudio/contrition_5ae7df98.webp',
        v2: '/ace_of_swords.png',
        v3: '/death.png',
        v4: '/the_tower.png',
      },
      syncOffsets: { v1: 0, v2: 0, v3: 0, v4: 0 },
      descriptions: {
        v1: 'Nylon fingerpicking with soft wooden body percussive taps and ribbon mic warmth.',
        v2: 'High-voltage synth bassline, vintage 808 sidechain pulse, and arpeggiated bells.',
        v3: 'Endless granular shimmer wash with sub-bass resonance and binaural drifts.',
        v4: 'Warm saturated cassette dub with subtle flutter and late-night room hiss.',
      },
    },
    {
      id: 'track-2',
      trackNumber: 2,
      title: 'Next Move Is On You',
      artist: 'SRaisleger',
      duration: 32,
      activeVariations: ['v1', 'v2', 'v3'],
      stems: {
        v1: { id: 'stem-2-v1', type: 'demo', name: 'Next Move (Intimate Strings -1)', duration: 32 },
        v2: { id: 'stem-2-v2', type: 'demo', name: 'Next Move (Electro Voodoo -2)', duration: 32 },
        v3: { id: 'stem-2-v3', type: 'demo', name: 'Next Move (Liminal Drift -3)', duration: 32 },
      },
      artwork: {
        v1: '/the_lovers.png',
        v2: '/the_devil.png',
        v3: '/voodoo.png',
      },
      syncOffsets: { v1: 0, v2: 0, v3: 0 },
      descriptions: {
        v1: 'Felt piano with acoustic upright bass and natural room resonance.',
        v2: 'Acid-inflected filter sweeps, snappy analog snare, and syncopated stabs.',
        v3: 'Low drone frequencies with celestial overtone choirs and glass bells.',
      },
    },
    {
      id: 'track-3',
      trackNumber: 3,
      title: 'The Saloon',
      artist: 'SRaisleger',
      duration: 32,
      activeVariations: ['v1', 'v2', 'v3', 'v5', 'v7'],
      stems: {
        v1: { id: 'stem-3-v1', type: 'demo', name: 'The Saloon (Dusty Parlour -1)', duration: 32 },
        v2: { id: 'stem-3-v2', type: 'demo', name: 'The Saloon (Subterranean Pulse -2)', duration: 32 },
        v3: { id: 'stem-3-v3', type: 'demo', name: 'The Saloon (Smoke & Reverb -3)', duration: 32 },
        v5: { id: 'stem-3-v5', type: 'demo', name: 'The Saloon (Widescreen Score -5)', duration: 32 },
        v7: { id: 'stem-3-v7', type: 'demo', name: 'The Saloon (Midnight Dub -7)', duration: 32 },
      },
      artwork: {
        v1: '/the_saloon.png',
        v2: '/the_underground.png',
        v3: '/purgatory.png',
        v5: '/the_tower.png',
        v7: '/death.png',
      },
      syncOffsets: { v1: 0, v2: 0, v3: 0, v5: 0, v7: 0 },
      descriptions: {
        v1: 'Honky-tonk piano, slide resonator acoustic guitar, and foot stomps.',
        v2: 'Heavy distorted 808 kick, metallic percussion, and analog leads.',
        v3: 'Spacious ghost saloon reverb with distant harmonicas and drone beds.',
        v5: 'Sweeping chamber strings and low brass underscoring the frontier standoff.',
        v7: 'Deep sub-octave dub plate with spring reverb trails.',
      },
    },
    {
      id: 'track-4',
      trackNumber: 4,
      title: 'The Wasteland',
      artist: 'SRaisleger',
      duration: 32,
      activeVariations: ['v1', 'v3', 'v6'],
      stems: {
        v1: { id: 'stem-4-v1', type: 'demo', name: 'The Wasteland (Desert Strings -1)', duration: 32 },
        v3: { id: 'stem-4-v3', type: 'demo', name: 'The Wasteland (Infinite Horizon -3)', duration: 32 },
        v6: { id: 'stem-4-v6', type: 'demo', name: 'The Wasteland (Industrial Grit -6)', duration: 32 },
      },
      artwork: {
        v1: '/the_wasteland.png',
        v3: '/Gemini_Generated_Image_i74sdpi74sdpi74s.jpeg',
        v6: '/the_tower.png',
      },
      syncOffsets: { v1: 0, v3: 0, v6: 0 },
      descriptions: {
        v1: 'Open D steel guitar, wind whispers, and bone rattles.',
        v3: 'Warm drone pads stretching across wide stereo panorama.',
        v6: 'Crushed industrial synth arpeggios, driving kick, and lightning crackles.',
      },
    },
    {
      id: 'track-5',
      trackNumber: 5,
      title: 'Purgatory',
      artist: 'SRaisleger',
      duration: 32,
      activeVariations: ['v1', 'v2', 'v3', 'v4', 'v8', 'v9'],
      stems: {
        v1: { id: 'stem-5-v1', type: 'demo', name: 'Purgatory (Solo Cello -1)', duration: 32 },
        v2: { id: 'stem-5-v2', type: 'demo', name: 'Purgatory (Dark Techno -2)', duration: 32 },
        v3: { id: 'stem-5-v3', type: 'demo', name: 'Purgatory (Liminal Void -3)', duration: 32 },
        v4: { id: 'stem-5-v4', type: 'demo', name: 'Purgatory (Cassette Tape -4)', duration: 32 },
        v8: { id: 'stem-5-v8', type: 'demo', name: 'Purgatory (Felt Piano -8)', duration: 32 },
        v9: { id: 'stem-5-v9', type: 'demo', name: 'Purgatory (Astral Choir -9)', duration: 32 },
      },
      artwork: {
        v1: '/purgatory.png',
        v2: '/voodoo.png',
        v3: '/death.png',
        v4: '/the_saloon.png',
        v8: '/the_lovers.png',
        v9: '/ace_of_swords.png',
      },
      syncOffsets: { v1: 0, v2: 0, v3: 0, v4: 0, v8: 0, v9: 0 },
      descriptions: {
        v1: 'Plucked cello harmonics with wooden shaker rhythms.',
        v2: 'Hypnotic syncopated voodoo drums and modulated square bass.',
        v3: 'Weightless floating frequencies and binaural room swells.',
        v4: 'Lo-fi tape hiss and degraded dusty guitar harmonics.',
        v8: 'Close-miked felt piano echoing through empty twilight corridors.',
        v9: 'Transcendent choir harmonies hovering above crystalline bells.',
      },
    },
    {
      id: 'track-6',
      trackNumber: 6,
      title: 'The Underground',
      artist: 'SRaisleger',
      duration: 32,
      activeVariations: ['v1', 'v2', 'v7'],
      stems: {
        v1: { id: 'stem-6-v1', type: 'demo', name: 'The Underground (Tunnel Acoustic -1)', duration: 32 },
        v2: { id: 'stem-6-v2', type: 'demo', name: 'The Underground (Cyber Bass -2)', duration: 32 },
        v7: { id: 'stem-6-v7', type: 'demo', name: 'The Underground (Sub Cavern -7)', duration: 32 },
      },
      artwork: {
        v1: '/the_underground.png',
        v2: '/the_devil.png',
        v7: '/ace_of_swords.png',
      },
      syncOffsets: { v1: 0, v2: 0, v7: 0 },
      descriptions: {
        v1: 'Tiled tunnel acoustic reverberation and percussive pick slaps.',
        v2: 'Relentless rolling 16th sub-bass and crisp neon hi-hats.',
        v7: 'Deep resonant cavern sub-drone with echo chamber hits.',
      },
    },
  ],
};
