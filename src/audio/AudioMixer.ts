/**
 * Web Audio API mixer — provides 4 audio channels mimicking POKEY.
 *
 * Channel 4: Beeper (square wave tones).
 * Channels 1-3: Noise/engine (noise buffer or square wave).
 *
 * The AudioContext is created lazily on first user gesture.
 */

export class AudioMixer {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;

  /** 4 oscillator channels (0-indexed: ch1=0, ch2=1, ch3=2, ch4=3) */
  private osc: (OscillatorNode | null)[] = [null, null, null, null];
  private gain: (GainNode | null)[] = [null, null, null, null];

  /** Noise source for explosion/engine sounds */
  private noiseBuffer: AudioBuffer | null = null;
  private noiseSrc: (AudioBufferSourceNode | null)[] = [null, null, null];

  private initialized = false;

  /** Initialize audio context (call on first user gesture). */
  init(): void {
    if (this.initialized) return;
    try {
      this.ctx = new AudioContext();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.15; // Keep it quiet
      this.masterGain.connect(this.ctx.destination);

      // Create noise buffer (1 second of white noise)
      const sampleRate = this.ctx.sampleRate;
      this.noiseBuffer = this.ctx.createBuffer(1, sampleRate, sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < sampleRate; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      // Create gain nodes for each channel
      for (let i = 0; i < 4; i++) {
        this.gain[i] = this.ctx.createGain();
        this.gain[i]!.gain.value = 0;
        this.gain[i]!.connect(this.masterGain);
      }

      this.initialized = true;
    } catch {
      // Audio not available
    }
  }

  /**
   * Set a channel to play a tone (square wave).
   * @param ch Channel 0-3
   * @param freq Frequency in Hz (0 = silent)
   * @param volume 0-15 (POKEY volume range)
   */
  setTone(ch: number, freq: number, volume: number): void {
    if (!this.ctx || !this.masterGain) return;
    if (ch < 0 || ch > 3) return;

    const gainNode = this.gain[ch];
    if (!gainNode) return;

    // Set volume (0-15 → 0.0-1.0)
    gainNode.gain.value = Math.min(volume / 15, 1);

    if (freq <= 0 || volume === 0) {
      // Silent
      this.stopOsc(ch);
      gainNode.gain.value = 0;
      return;
    }

    // Create or update oscillator
    if (!this.osc[ch]) {
      const osc = this.ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.value = freq;
      osc.connect(gainNode);
      osc.start();
      this.osc[ch] = osc;
    } else {
      this.osc[ch]!.frequency.value = freq;
    }
  }

  /**
   * Set a channel to play noise.
   * @param ch Channel 0-2 (noise only on first 3 channels)
   * @param volume 0-15
   */
  setNoise(ch: number, volume: number): void {
    if (!this.ctx || !this.noiseBuffer || !this.masterGain) return;
    if (ch < 0 || ch > 2) return;

    const gainNode = this.gain[ch];
    if (!gainNode) return;

    gainNode.gain.value = Math.min(volume / 15, 1);

    if (volume === 0) {
      this.stopNoise(ch);
      gainNode.gain.value = 0;
      return;
    }

    // Stop any existing tone on this channel
    this.stopOsc(ch);

    if (!this.noiseSrc[ch]) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;
      src.connect(gainNode);
      src.start();
      this.noiseSrc[ch] = src;
    }
  }

  /** Silence a channel completely. */
  silence(ch: number): void {
    this.stopOsc(ch);
    this.stopNoise(ch);
    if (this.gain[ch]) this.gain[ch]!.gain.value = 0;
  }

  /** Silence all channels. */
  silenceAll(): void {
    for (let i = 0; i < 4; i++) this.silence(i);
  }

  /** Resume audio context (needed after user gesture). */
  resume(): void {
    if (this.ctx?.state === 'suspended') {
      this.ctx.resume();
    }
  }

  private stopOsc(ch: number): void {
    if (this.osc[ch]) {
      this.osc[ch]!.stop();
      this.osc[ch]!.disconnect();
      this.osc[ch] = null;
    }
  }

  private stopNoise(ch: number): void {
    if (ch < 3 && this.noiseSrc[ch]) {
      this.noiseSrc[ch]!.stop();
      this.noiseSrc[ch]!.disconnect();
      this.noiseSrc[ch] = null;
    }
  }

  /**
   * Convert POKEY AUDF register value to Hz.
   * Approximate: freq ≈ 1789773 / (2 × (AUDF + 1)) for 1.79MHz clock.
   */
  static audfToHz(audf: number): number {
    if (audf === 0) return 0;
    return 1789773 / (2 * (audf + 1));
  }
}
