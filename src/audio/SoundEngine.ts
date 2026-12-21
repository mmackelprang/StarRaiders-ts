/**
 * Plays the sounds of the game: takes the events that game code has put into
 * GameState.soundQueue, once per frame.
 */

import { GameState } from '../core/GameState';
import { AudioMixer } from './AudioMixer';
import { PokeyDriver, Voice } from './PokeyDriver';

const SILENCE: Voice = { hz: 0, isNoise: false, volume: 0 };
const ALL_SILENT: readonly Voice[] = [SILENCE, SILENCE, SILENCE];

export class SoundEngine {
  private driver = new PokeyDriver();

  constructor(private mixer = new AudioMixer()) {}

  /** Switch the sound on, if the browser allows it. Call on every key press or click */
  start(): void {
    this.mixer.start();
  }

  /** Switch the sound off while nobody sees the game */
  suspend(): void {
    this.mixer.suspend();
  }

  /** End all sounds */
  silence(): void {
    this.driver = new PokeyDriver();
    this.mixer.play(ALL_SILENT);
  }

  /** Play one frame. Empties the queue even if there is no audio */
  update(state: GameState): void {
    for (const event of state.soundQueue.splice(0)) this.driver.handle(event);
    if (state.isPaused) { // Sounds go on where they stopped
      this.mixer.play(ALL_SILENT);
      return;
    }
    if (state.isGameOver) this.driver.stopBeeper();
    this.driver.tick(state.velocityLo, state.count8);
    this.mixer.play(this.driver.voices());
  }
}
