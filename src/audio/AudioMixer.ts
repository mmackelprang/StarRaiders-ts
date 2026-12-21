/**
 * Web Audio output for the three voices that PokeyDriver produces.
 *
 * All nodes are created once; playing only changes their pitch and volume. Without
 * audio, or while the browser blocks it, every call does nothing.
 */

import { Voice } from './PokeyDriver';

const VOICES = 3;
/** Loudness of one voice at full volume. Three voices together stay below 1 */
export const VOICE_LEVEL = 0.15;

/** Random levels in the noise buffer, and samples for which each is held */
const NOISE_LEVELS = 1 << 15;
const SAMPLES_PER_LEVEL = 8;

interface VoiceNodes {
  tone: OscillatorNode;
  toneGain: GainNode;
  noise: AudioBufferSourceNode;
  noiseGain: GainNode;
  playing: Voice;
}

export class AudioMixer {
  private ctx: BaseAudioContext | null = null;
  private nodes: VoiceNodes[] = [];

  constructor(private createContext: () => BaseAudioContext = () => new AudioContext()) {}

  /**
   * Create the audio output if there is none, and start it if it is stopped. The browser
   * allows this only after a key press or click, so call it on each of them.
   */
  start(): void {
    try {
      if (!this.ctx) this.build(this.createContext());
      const ctx = this.ctx as AudioContext | null;
      if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {}); // Blocked: play without sound
    } catch {
      // No audio on this device: play without sound
    }
  }

  /** Stop the output, until start() */
  suspend(): void {
    const ctx = this.ctx as AudioContext | null;
    if (ctx?.state === 'running') ctx.suspend().catch(() => {});
  }

  /** Create the nodes, all silent */
  build(ctx: BaseAudioContext): void {
    const buffer = ctx.createBuffer(1, NOISE_LEVELS * SAMPLES_PER_LEVEL, ctx.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < NOISE_LEVELS; i++) {
      const start = i * SAMPLES_PER_LEVEL;
      samples.fill(Math.random() < 0.5 ? -1 : 1, start, start + SAMPLES_PER_LEVEL);
    }

    const nodes: VoiceNodes[] = [];
    for (let i = 0; i < VOICES; i++) {
      const tone = ctx.createOscillator();
      tone.type = 'square';
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;
      noise.loop = true;
      const [toneGain, noiseGain] = [tone, noise].map(source => {
        const gain = ctx.createGain();
        gain.gain.value = 0;
        source.connect(gain);
        gain.connect(ctx.destination);
        source.start();
        return gain;
      });
      nodes.push({ tone, toneGain, noise, noiseGain, playing: { hz: 0, isNoise: false, volume: 0 } });
    }
    this.nodes = nodes;
    this.ctx = ctx;
  }

  /** Play these voices from now on */
  play(voices: readonly Voice[]): void {
    if (this.ctx?.state === 'running') this.playAt(voices, this.ctx.currentTime);
  }

  /** Play these voices from a given time on */
  playAt(voices: readonly Voice[], time: number): void {
    const { ctx } = this;
    if (!ctx) return;
    this.nodes.forEach((n, i) => {
      const { hz, isNoise, volume } = voices[i];
      const old = n.playing;
      if (hz === old.hz && isNoise === old.isNoise && volume === old.volume) return;
      n.playing = voices[i];

      if (isNoise) {
        n.noise.playbackRate.setValueAtTime(2 * hz * SAMPLES_PER_LEVEL / ctx.sampleRate, time);
      } else {
        n.tone.frequency.setValueAtTime(Math.min(hz, ctx.sampleRate / 2), time);
      }
      const level = VOICE_LEVEL * volume / 15;
      n.toneGain.gain.setValueAtTime(isNoise ? 0 : level, time);
      n.noiseGain.gain.setValueAtTime(isNoise ? level : 0, time);
    });
  }
}
