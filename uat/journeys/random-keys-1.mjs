import { playAtRandom } from '../lib/random-session.mjs';

export const name = 'random-keys-1';
export const stage = 1;
export const meteors = true;
export const slow = 1;

/** Two sessions side by side take half the time of one long one */
export const run = game => playAtRandom(game, game.seed);
