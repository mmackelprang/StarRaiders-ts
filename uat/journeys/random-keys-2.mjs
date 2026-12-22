import { playAtRandom } from '../lib/random-session.mjs';

export const name = 'random-keys-2';
export const stage = 1;
export const meteors = true;
export const slow = 1;
/** To begin with: V is among the keys */
export const graphics = 'modern';

/** Two sessions side by side take half the time of one long one */
export const run = game => playAtRandom(game, (game.seed + 127) % 255 + 1); // Another one of 1 to 255
