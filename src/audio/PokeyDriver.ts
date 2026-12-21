/**
 * Sound driver: turns sound events into the POKEY register values that the ROM writes
 * once per TICK, and these into pitch and volume. Makes no sound itself.
 *
 * Asm reference: NOISE at lines 6605-6624, SOUND at 8114-8286, BEEP at 8316-8327.
 */

import {
  BEEPFRQTAB, BEEPPATTAB, NOISEPATTAB, NOISETORPFRQTAB, NOISETORPVOLTAB,
} from '../data/SoundTables';
import { BeepPattern, NoisePattern, SoundEvent } from '../types';

/** What one voice plays */
export interface Voice {
  /** Frequency of the square wave, or half the rate at which noise picks a new random level */
  hz: number;
  isNoise: boolean;
  /** 0..15 */
  volume: number;
}

/** POKEY clocks (NTSC), in Hz */
const FAST_CLOCK = 1_789_790;
const SLOW_CLOCK = 63_921;

/** Bits of AUDCTL. Both values the ROM uses also join channels 1 and 2 at the fast clock */
const AUDCTL_CH3_FAST = 0x20;

/** Bit of AUDC that selects a pure tone in place of noise */
const PURE_TONE = 0x20;

/** Our ship's explosion lasts this many TICKs (asm line 3954) */
const SHIP_EXPLOSION_LIFE = 64;

/** A torpedo sound can be replaced when it has less than this left (asm line 6609) */
const TORPEDO_NOISE_THROTTLE = 24;

export class PokeyDriver {
  // POKEY registers
  private audf1 = 0;
  private audf2 = 0;
  private audf3 = 0;
  private audf4 = 0;
  private audc2 = 0;
  private audc3 = 0;
  private audc4 = 0;
  private audctl = 0;

  // Beeper pattern, $D2..$D9
  private beepFreqIndex = 0;
  private beepRepeat = 0;
  private beepToneLife = 0;
  private beepPauseLife = 0;
  private beepPriority = 0;
  private beepFreqStart = 0;
  private beepLife = 0;
  private isBeepToneDone = false;

  // Noise pattern, $DA..$E3
  private noiseTorpedoTimer = 0;
  private noiseExplosionTimer = 0;
  private noiseAudc2 = 0;
  private noiseAudc3 = 0;
  private noiseAudf1 = 0;
  private noiseAudf2 = 0;
  private noiseFreqInc = 0;
  private noiseLife = 0;
  private noiseZylonTimer = 0;
  private noiseHitLife = 0;

  /** Start the sound of an event */
  handle(event: SoundEvent): void {
    switch (event.type) {
      case 'beep': this.startBeep(event.pattern); break;
      case 'noise': this.startNoise(event.pattern); break;
      case 'targetHit': this.noiseZylonTimer = event.torpedoAge; break;
      case 'shipDestroyed': this.noiseHitLife = SHIP_EXPLOSION_LIFE; break;
    }
  }

  /** End the beeper pattern (GAMEOVER, asm lines 7436-7439) */
  stopBeeper(): void {
    this.beepPriority = 0;
    this.audc4 = 0;
  }

  /** The bytes of a pattern are stored in reverse order of their addresses */
  private startBeep(pattern: BeepPattern): void {
    const p = BEEPPATTAB[pattern];
    // The ROM compares the frequency index, not the priority, with the pattern that plays
    if (p[0] < this.beepPriority) return;
    [this.beepFreqStart, this.beepPriority, this.beepPauseLife,
      this.beepToneLife, this.beepRepeat, this.beepFreqIndex] = p;
    // BEEPLIFE is left alone: a tone or pause of the pattern before is played to its end
  }

  private startNoise(pattern: NoisePattern): void {
    if (pattern === NoisePattern.TorpedoLaunched && this.noiseLife >= TORPEDO_NOISE_THROTTLE) return;
    [this.noiseLife, this.noiseFreqInc, this.noiseAudf2, this.noiseAudf1, this.noiseAudc3,
      this.noiseAudc2, this.noiseExplosionTimer, this.noiseTorpedoTimer,
      this.audctl, this.audf3] = NOISEPATTAB[pattern];
  }

  /** One TICK of SOUND */
  tick(velocityLo: number, count8: number): void {
    this.updateBeeper();

    if (this.noiseZylonTimer > 0 && --this.noiseZylonTimer === 0) {
      this.startNoise(NoisePattern.ZylonExplosion);
    }

    if (velocityLo >> 5 >= this.noiseLife) this.updateEngines(velocityLo);
    else this.updateNoise(count8);
  }

  private updateBeeper(): void {
    if (this.beepPriority === 0 || --this.beepLife >= 0) return;

    if (this.isBeepToneDone && this.beepPauseLife < 0x80) {
      this.beepLife = this.beepPauseLife;
      this.audc4 = 0;
      this.isBeepToneDone = false;
      return;
    }

    do {
      this.beepLife = this.beepToneLife;
      this.audf4 = BEEPFRQTAB[this.beepFreqIndex++];
      if (this.audf4 !== 0xFF) {
        this.audc4 = 0xA8;
        this.isBeepToneDone = true;
        return;
      }
      this.beepFreqIndex = this.beepFreqStart;
    } while (--this.beepRepeat >= 0);

    this.stopBeeper();
    this.isBeepToneDone = false;
  }

  /** The Engines end every noise that is softer (asm lines 8161-8202) */
  private updateEngines(velocityLo: number): void {
    this.noiseLife = 0;
    const inverted = ((velocityLo + 1) & 0xFF) ^ 0xFF;
    this.audf3 = inverted;
    this.audf1 = (inverted << 5) & 0xFF;
    this.audf2 = inverted >> 3;
    this.audc2 = (inverted >> 4) ^ 0x8F;
    this.audc3 = this.audc2 & 0x87;
    this.audctl = 0x70;
  }

  private updateNoise(count8: number): void {
    if (this.noiseExplosionTimer > 0 && --this.noiseExplosionTimer === 0) this.noiseAudc2 = 0x8F;

    if (this.noiseTorpedoTimer > 0) {
      const step = --this.noiseTorpedoTimer;
      if (step === 0) {
        this.noiseAudc2 = 0xAF;
        this.noiseAudf1 = this.noiseAudf2 = 0x02;
      }
      this.noiseAudc3 = NOISETORPVOLTAB[step];
      this.audf3 = NOISETORPFRQTAB[step];
    }

    if (this.noiseHitLife > 0) {
      this.noiseHitLife--;
      // Not the random numbers of the game, which sound must not change
      this.audf3 = Math.floor(Math.random() * 256);
      this.noiseAudc3 ^= this.audf3 & PURE_TONE;
    }

    const audf1 = this.noiseAudf1 + this.noiseFreqInc;
    this.audf1 = this.noiseAudf1 = audf1 & 0xFF;
    this.audf2 = this.noiseAudf2 = (this.noiseAudf2 + (audf1 >> 8)) & 0xFF;

    // Fade out during the last 16 of its lifetime, which counts down every other TICK
    if ((count8 & 1) === 1 && this.noiseLife > 0 && this.noiseLife-- < 17) {
      if ((this.noiseAudc2 & 0x0F) > 0) this.noiseAudc2--;
      if ((this.noiseAudc3 & 0x0F) > 0) this.noiseAudc3--;
    }
    this.audc2 = this.noiseAudc2;
    this.audc3 = this.noiseAudc3;
  }

  /** What is heard now: joined channels 1 and 2, channel 3, and the beeper on channel 4 */
  voices(): Voice[] {
    const divider3 = (this.audctl & AUDCTL_CH3_FAST) !== 0
      ? FAST_CLOCK / (this.audf3 + 4) : SLOW_CLOCK / (this.audf3 + 1);
    return [
      voice(FAST_CLOCK / ((this.audf2 << 8 | this.audf1) + 7), this.audc2),
      voice(divider3, this.audc3),
      voice(SLOW_CLOCK / (this.audf4 + 1), this.audc4),
    ];
  }
}

function voice(dividerRate: number, audc: number): Voice {
  return { hz: dividerRate / 2, isNoise: (audc & PURE_TONE) === 0, volume: audc & 0x0F };
}
