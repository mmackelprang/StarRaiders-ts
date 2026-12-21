/**
 * Sound engine — drives POKEY-style sounds each frame.
 *
 * Asm reference: SOUND at $B2AB (lines 7907-8286).
 *
 * Manages: beeper patterns (ch4), noise patterns (ch1-3), engine hum.
 * Called once per frame from the game loop.
 */

import { GameState } from '../core/GameState';
import { AudioMixer } from './AudioMixer';
import { BEEPPATTAB, BEEPFRQTAB, NOISEPATTAB, NOISETORPVOLTAB } from '../data/SoundTables';
import { BeepPattern, NoisePattern } from '../types';

export class SoundEngine {
  private mixer: AudioMixer;

  // Beeper state (channel 4)
  private beepPriority = 0;
  private beepFreqIndex = 0;
  private beepFreqStart = 0;
  private beepRepeat = 0;
  private beepToneLife = 0;
  private beepPauseLife = 0;
  private beepLife = 0;
  private beepToggle = 0;

  // Noise state (channels 1-3)
  private noiseLife = 0;
  private noiseFreqInc = 0;
  private noiseAudf1 = 0;
  private noiseAudf2 = 0;
  private noiseAudc2 = 0;
  private noiseAudc3 = 0;
  private noiseTorpTim = 0;
  private noiseExplTim = 0;
  private noiseHitLife = 0;

  constructor() {
    this.mixer = new AudioMixer();
  }

  /** Initialize on first user interaction. */
  init(): void {
    this.mixer.init();
  }

  /** Resume after user gesture. */
  resume(): void {
    this.mixer.resume();
  }

  /** Start a beeper sound pattern. */
  playBeep(pattern: BeepPattern): void {
    const pat = BEEPPATTAB[pattern];
    if (!pat) return;

    const priority = pat[4];
    if (priority <= this.beepPriority) return; // Lower priority blocked

    this.beepFreqIndex = pat[0];
    this.beepRepeat = pat[1];
    this.beepToneLife = pat[2];
    this.beepPauseLife = pat[3];
    this.beepPriority = priority;
    this.beepFreqStart = pat[5];
    this.beepLife = 0;
    this.beepToggle = 0;
  }

  /** Start a noise sound pattern. */
  playNoise(pattern: NoisePattern): void {
    const pat = NOISEPATTAB[pattern];
    if (!pat) return;

    this.noiseLife = pat[0];
    this.noiseFreqInc = pat[1];
    this.noiseAudf2 = pat[2];
    this.noiseAudc3 = pat[3];
    this.noiseAudc2 = pat[4];
    this.noiseAudf1 = pat[5]; // mapped from pat byte
    this.noiseExplTim = pat[6];
    this.noiseTorpTim = pat[7];
  }

  /** Set starship explosion noise. */
  setHitNoise(life: number): void {
    this.noiseHitLife = life;
  }

  /**
   * Update all sounds for one frame.
   * Called from the game loop.
   */
  update(state: GameState): void {
    this.updateBeeper();
    this.updateNoise(state);
    this.updateEngine(state);
  }

  /** Step 1: Update beeper pattern (channel 4). */
  private updateBeeper(): void {
    if (this.beepPriority === 0) {
      this.mixer.setTone(3, 0, 0);
      return;
    }

    this.beepLife--;
    if (this.beepLife > 0) return;

    if (this.beepToggle !== 0) {
      // Pause phase
      if (this.beepPauseLife !== 0xFF) {
        this.beepLife = this.beepPauseLife;
        this.mixer.setTone(3, 0, 0);
        this.beepToggle = 0;
        return;
      }
    }

    // Tone phase
    this.beepLife = this.beepToneLife;
    const freq = BEEPFRQTAB[this.beepFreqIndex];
    this.beepFreqIndex++;

    if (freq === 0xFF) {
      // End of pattern — repeat or stop
      this.beepFreqIndex = this.beepFreqStart;
      this.beepRepeat--;
      if (this.beepRepeat < 0) {
        this.beepPriority = 0;
        this.mixer.setTone(3, 0, 0);
        return;
      }
      // Replay
      const nextFreq = BEEPFRQTAB[this.beepFreqIndex];
      this.beepFreqIndex++;
      this.mixer.setTone(3, AudioMixer.audfToHz(nextFreq), 10);
    } else {
      this.mixer.setTone(3, AudioMixer.audfToHz(freq), 10);
    }

    this.beepToggle = 1;
  }

  /** Steps 2-6: Update noise patterns (channels 1-3). */
  private updateNoise(state: GameState): void {
    // Torpedo launch noise (torpedo volume envelope)
    if (this.noiseTorpTim > 0) {
      this.noiseTorpTim--;
      const envIdx = Math.min(this.noiseTorpTim, NOISETORPVOLTAB.length - 1);
      const vol = NOISETORPVOLTAB[envIdx] & 0x0F;
      this.mixer.setNoise(0, vol);
    }

    // Explosion noise timer
    if (this.noiseExplTim > 0) {
      this.noiseExplTim--;
      if (this.noiseExplTim === 0) {
        this.noiseAudc2 = 0x8F; // Max volume noise
      }
    }

    // Starship explosion (random noise)
    if (this.noiseHitLife > 0) {
      this.noiseHitLife--;
      const vol = Math.min(this.noiseHitLife >>> 2, 15);
      this.mixer.setNoise(2, vol);
    } else {
      this.mixer.setNoise(2, 0);
    }

    // Main noise pattern lifetime
    if (this.noiseLife > 0) {
      this.noiseLife--;
      // Frequency sweep
      this.noiseAudf1 += this.noiseFreqInc;
      if (this.noiseAudf1 > 255) {
        this.noiseAudf1 &= 0xFF;
        this.noiseAudf2++;
      }

      const vol2 = this.noiseAudc2 & 0x0F;
      const vol3 = this.noiseAudc3 & 0x0F;
      const isNoise2 = (this.noiseAudc2 & 0x80) !== 0;
      const isNoise3 = (this.noiseAudc3 & 0x80) !== 0;

      // Gradual fade in last 16 ticks
      let fadeVol2 = vol2;
      let fadeVol3 = vol3;
      if (this.noiseLife < 16 && (state.count8 & 1) === 0) {
        fadeVol2 = Math.max(0, vol2 - 1);
        fadeVol3 = Math.max(0, vol3 - 1);
        this.noiseAudc2 = (this.noiseAudc2 & 0xF0) | fadeVol2;
        this.noiseAudc3 = (this.noiseAudc3 & 0xF0) | fadeVol3;
      }

      if (isNoise2) {
        this.mixer.setNoise(0, fadeVol2);
      } else {
        const hz = AudioMixer.audfToHz(this.noiseAudf1);
        this.mixer.setTone(0, hz, fadeVol2);
      }

      if (isNoise3) {
        this.mixer.setNoise(1, fadeVol3);
      } else {
        const hz = AudioMixer.audfToHz(this.noiseAudf2);
        this.mixer.setTone(1, hz, fadeVol3);
      }
    } else {
      // No noise pattern playing
      if (this.noiseTorpTim === 0 && this.noiseHitLife === 0) {
        this.mixer.silence(0);
        this.mixer.silence(1);
      }
    }
  }

  /** Step 3: Update engine sound based on velocity. */
  private updateEngine(state: GameState): void {
    const vel = state.velocityLo;
    if (vel === 0) return; // No engine sound at zero velocity

    // Only play engine if louder than current noise
    const enginePriority = vel >>> 5;
    if (enginePriority < this.noiseLife) return;

    const base = (vel + 1) & 0xFF;
    const volume = Math.min(base >>> 4, 15);

    // Engine on channel 2 (index 1)
    if (this.noiseLife === 0) {
      this.mixer.setNoise(1, volume);
    }
  }
}
