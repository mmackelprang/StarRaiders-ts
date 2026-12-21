/**
 * Star Raiders — TypeScript Port
 * Main entry point: bootstraps canvas, game state, input, and the game loop.
 */

import { GameState } from './core/GameState';
import { GameLoop } from './core/GameLoop';
import { Clock } from './core/Clock';
import { ScreenGeometry } from './display/ScreenGeometry';
import { CompositeRenderer } from './display/CompositeRenderer';
import { drawRomText } from './display/RomText';
import { InputState } from './input/InputState';
import { KeyboardInput } from './input/KeyboardInput';
import { GamepadInput } from './input/GamepadInput';
import { MissionLevel } from './types';
import { seedRandom } from './math/FixedPoint';
import { controlShip } from './game/Commands';
import { updateEndScreen } from './game/Mission';
import { SoundEngine } from './audio/SoundEngine';
import { PFCOLORTAB } from './data/ColorTables';
import { atariColorToRGB } from './display/AtariPalette';
import { PF_WIDTH, SCREEN_HEIGHT } from './constants';

// --- Bootstrap ---
const canvas = document.getElementById('screen') as HTMLCanvasElement;
if (!canvas) throw new Error('Canvas element #screen not found');

const screen = new ScreenGeometry(canvas);
const renderer = new CompositeRenderer(screen);
const state = new GameState();
const gameLoop = new GameLoop(state);
const clock = new Clock();
const input = new InputState();
const keyboard = new KeyboardInput();
const gamepad = new GamepadInput();
const sound = new SoundEngine();

// Seed RNG from current time
seedRandom(Date.now() & 0xFF);

// Handle window resize
window.addEventListener('resize', () => screen.resize());

// Initialize audio on first user interaction
let audioReady = false;
const initAudio = () => {
  if (audioReady) return;
  sound.init();
  sound.resume();
  audioReady = true;
  document.removeEventListener('keydown', initAudio);
  document.removeEventListener('click', initAudio);
};
document.addEventListener('keydown', initAudio);
document.addEventListener('click', initAudio);

// ============================================================
// Startup / Title Screen
// ============================================================

const DIFFICULTY_NAMES = ['NOVICE', 'PILOT', 'WARRIOR', 'COMMANDER'];
let appState: 'title' | 'playing' = 'title';
let selectedDifficulty = 0; // 0=Novice, 1=Pilot, 2=Warrior, 3=Commander
let titleBlink = 0;
let titleInputCooldown = 0;
let titleTriggerPrev = false;
let titleStartPending = false;

// Listen for Space/Enter keydown events to catch fast key presses
document.addEventListener('keydown', (e: KeyboardEvent) => {
  if (appState !== 'title' || e.repeat) return;
  if (e.code === 'Space' || e.code === 'Enter') {
    titleStartPending = true;
    e.preventDefault();
  }
});

/** Render the title screen */
function renderTitleScreen(): void {
  const imageData = screen.ctx.createImageData(PF_WIDTH, SCREEN_HEIGHT);
  const data = imageData.data;

  // Fill with dark blue background
  const bg = atariColorToRGB(PFCOLORTAB[9]);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = bg[0]; data[i + 1] = bg[1]; data[i + 2] = bg[2]; data[i + 3] = 255;
  }

  const bright: [number, number, number] = atariColorToRGB(PFCOLORTAB[7]);  // PF2 bright
  const medium: [number, number, number] = atariColorToRGB(PFCOLORTAB[6]);  // PF1
  const dim: [number, number, number] = atariColorToRGB(PFCOLORTAB[5]);     // PF0

  // Title: "STAR RAIDERS" in double-height
  drawRomText('STAR RAIDERS', imageData, 10, bright, true);

  // Subtitle
  drawRomText('TYPESCRIPT PORT', imageData, 32, medium);

  // Difficulty selection
  drawRomText('MISSION LEVEL:', imageData, 52, dim);
  const blink = titleBlink < 30;
  const diffColor: [number, number, number] = blink ? bright : medium;
  drawRomText('< ' + DIFFICULTY_NAMES[selectedDifficulty] + ' >', imageData, 64, diffColor);

  // Instructions
  drawRomText('PRESS SPACE TO START', imageData, 84, medium);

  // Credits
  drawRomText('ORIGINAL: D.NEUBAUER', imageData, 104, dim);
  drawRomText('ATARI 1979', imageData, 114, dim);

  screen.ctx.putImageData(imageData, 0, 0);
}

/** Handle title screen input */
function updateTitleScreen(): void {
  titleBlink = (titleBlink + 1) % 60;
  if (titleInputCooldown > 0) titleInputCooldown--;

  input.resetFrame();
  keyboard.poll(input);
  gamepad.poll(input);

  // Left/right arrow changes difficulty (debounced)
  if (titleInputCooldown === 0) {
    if (input.joystickX < 0) {
      selectedDifficulty = (selectedDifficulty + 3) % 4;
      titleInputCooldown = 15; // ~250ms at 60fps
    } else if (input.joystickX > 0) {
      selectedDifficulty = (selectedDifficulty + 1) % 4;
      titleInputCooldown = 15;
    }
  }

  // Space bar or Enter starts the game (edge-triggered)
  if (titleStartPending) {
    titleStartPending = false;
    startGame();
    return;
  }
  const triggerNow = input.trigger;
  if (triggerNow && !titleTriggerPrev) {
    startGame();
  }
  titleTriggerPrev = triggerNow;
}

function startGame(): void {
  appState = 'playing';
  state.reset();
  state.missionLevel = selectedDifficulty as MissionLevel;
  state.newTitlePhrase = 0xF0; // "FRONT VIEW"
  state.oldTrig0 = 0; // The press that starts the mission does not fire
}

/** Leave the end screen */
function returnToTitle(): void {
  state.reset();
  sound.update(state); // Silences the engines
  titleTriggerPrev = true; // Starting a new mission takes another press
  titleStartPending = false;
  appState = 'title';
}

// --- Main frame callback ---
function onFrame(): void {
  if (appState === 'title') {
    updateTitleScreen();
    renderTitleScreen();
    return;
  }

  // Poll input
  input.resetFrame();
  keyboard.poll(input);
  gamepad.poll(input);

  if (state.isGameOver) {
    if (updateEndScreen(state, input.trigger)) {
      returnToTitle();
      return;
    }
  } else {
    controlShip(state, gameLoop, input);
  }

  // Run game logic
  gameLoop.tick();

  // Update audio
  sound.update(state);

  // Render
  renderer.render(state);
}

// Start the frame loop
clock.start(onFrame);
