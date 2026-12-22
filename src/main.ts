/**
 * Star Raiders — TypeScript Port
 * Main entry point: bootstraps canvas, game state, input, and the game loop.
 */

import { GameState } from './core/GameState';
import { GameLoop } from './core/GameLoop';
import { Clock } from './core/Clock';
import { ScreenGeometry } from './display/ScreenGeometry';
import { CompositeRenderer } from './display/CompositeRenderer';
import { GraphicsMode } from './display/GraphicsMode';
import { ModernRenderer } from './display/modern/ModernRenderer';
import { Motion } from './display/modern/Motion';
import { Renderer } from './display/Renderer';
import { DisplayOptions } from './display/DisplayOptions';
import { renderHelp } from './display/HelpRenderer';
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
import { installUatHook } from './dev/UatHook';

// --- Bootstrap ---
const canvas = document.getElementById('screen') as HTMLCanvasElement;
if (!canvas) throw new Error('Canvas element #screen not found');

const screen = new ScreenGeometry(canvas);
const options = new DisplayOptions();
const classicRenderer = new CompositeRenderer(screen, options);
const motion = new Motion();
const renderers: Record<GraphicsMode, Renderer> = {
  classic: classicRenderer,
  modern: new ModernRenderer(screen, classicRenderer, motion),
};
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
window.addEventListener('resize', () => renderers[options.graphics].resize());

// Browsers allow sound only after a key press or click, and may stop it later
document.addEventListener('keydown', () => sound.start());
document.addEventListener('click', () => sound.start());

// Without frames there is nothing to end a sound
document.addEventListener('visibilitychange', () => {
  if (document.hidden) sound.suspend();
  else sound.start();
});

// ============================================================
// Startup / Title Screen
// ============================================================

const DIFFICULTY_NAMES = ['NOVICE', 'PILOT', 'WARRIOR', 'COMMANDER'];
let appState: 'title' | 'playing' = 'title';
let selectedDifficulty = 0; // 0=Novice, 1=Pilot, 2=Warrior, 3=Commander
let titleBlink = 0;
let titleInputCooldown = 0;
let titleTriggerPrev = false;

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
  drawRomText('STAR RAIDERS', imageData, 32, bright, true);

  // Subtitle
  drawRomText('TYPESCRIPT PORT', imageData, 60, medium);

  // Difficulty selection
  drawRomText('MISSION LEVEL:', imageData, 88, dim);
  const blink = titleBlink < 30;
  const diffColor: [number, number, number] = blink ? bright : medium;
  drawRomText('< ' + DIFFICULTY_NAMES[selectedDifficulty] + ' >', imageData, 102, diffColor);

  // Graphics mode
  drawRomText('V GRAPHICS: ' + options.graphics.toUpperCase(), imageData, 126, dim);

  // Instructions
  drawRomText('PRESS SPACE TO START', imageData, 140, medium);
  drawRomText('? OR F1 FOR HELP', imageData, 154, medium);

  // Credits
  drawRomText('ORIGINAL: D.NEUBAUER', imageData, 176, dim);
  drawRomText('ATARI 1979', imageData, 188, dim);

  if (options.isHelpOpen) renderHelp(imageData, 'title', options.hasGamepad);
  screen.ctx.putImageData(imageData, 0, 0);
  screen.showBuffer();
}

/** Handle title screen input */
function updateTitleScreen(): void {
  titleBlink = (titleBlink + 1) % 60;
  if (titleInputCooldown > 0) titleInputCooldown--;

  pollInput();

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

  // A new press of the trigger, or Enter, starts the game
  if (input.start || (input.trigger && !titleTriggerPrev)) startGame();
  titleTriggerPrev = input.trigger;
}

function startGame(): void {
  appState = 'playing';
  state.reset(selectedDifficulty as MissionLevel);
  state.newTitlePhrase = 0xF0; // "FRONT VIEW"
  state.oldTrig0 = 0; // The press that starts the mission does not fire
  motion.reset();
  motion.capture(state);
}

/** Leave the end screen */
function returnToTitle(): void {
  state.reset();
  sound.silence();
  options.showScreen('title');
  titleTriggerPrev = true; // Starting a new mission takes another press
  appState = 'title';
}

/** Read the input devices, and carry out the commands that work on every screen */
function pollInput(): void {
  input.resetFrame();
  keyboard.poll(input);
  gamepad.poll(input);
  options.handle(input.commands);
  options.hasGamepad = gamepad.isConnected;
}

// --- One game step ---
function onTick(): void {
  if (appState === 'title') {
    updateTitleScreen();
    return;
  }

  pollInput();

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
  motion.capture(state);

  // Update audio
  sound.update(state);

  options.showScreen(state.isGameOver ? 'end' : 'mission');
}

// --- One display refresh ---
function onFrame(alpha: number): void {
  screen.checkDensity();
  if (appState === 'title') renderTitleScreen();
  else renderers[options.graphics].render(state, alpha);
}

// Start the frame loop
clock.start(onTick, onFrame);
if (__UAT_HOOK__) {
  installUatHook({ state, clock, onTick, onFrame, screen: () => appState, graphics: () => options.graphics });
}
