/**
 * Star Raiders — TypeScript Port
 * Main entry point: bootstraps canvas, game state, input, and the game loop.
 */

import { GameState } from './core/GameState';
import { GameLoop } from './core/GameLoop';
import { Clock } from './core/Clock';
import { ScreenGeometry } from './display/ScreenGeometry';
import { CompositeRenderer } from './display/CompositeRenderer';
import { InputState } from './input/InputState';
import { KeyboardInput } from './input/KeyboardInput';
import { GamepadInput } from './input/GamepadInput';
import { GameCommand, ViewMode, MissionLevel } from './types';
import { VELOCITYTAB, DRAINRATETAB } from './data/VelocityTables';
import { seedRandom } from './math/FixedPoint';
import { fireTorpedo } from './game/Combat';
import { engageHyperwarp, abortHyperwarp, selectWarp } from './game/Hyperwarp';
import { SoundEngine } from './audio/SoundEngine';
import { romCharBitmap } from './data/RomCharset';
import { PFCOLORTAB } from './data/ColorTables';
import { atariColorToRGB } from './display/AtariPalette';
import { PF_WIDTH, SCREEN_HEIGHT } from './constants';
import { installUatHook } from './dev/UatHook';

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
  if (appState !== 'title') return;
  if (e.code === 'Space' || e.code === 'Enter') {
    titleStartPending = true;
    e.preventDefault();
  }
});

/** Render a line of ROM text centered on the canvas ImageData */
function drawRomText(
  text: string,
  imageData: ImageData,
  row: number,
  color: [number, number, number],
  doubleHeight = false,
): void {
  const data = imageData.data;
  const imgWidth = imageData.width;
  const charWidth = 8;
  const maxChars = Math.floor(imgWidth / charWidth);
  const startCol = Math.floor((maxChars - text.length) / 2);

  for (let i = 0; i < text.length; i++) {
    const asciiCode = text.charCodeAt(i);
    const bitmap = romCharBitmap(asciiCode);
    const charX = (startCol + i) * charWidth;

    const vScale = doubleHeight ? 2 : 1;
    for (let fontRow = 0; fontRow < 8; fontRow++) {
      const byte = bitmap[fontRow];
      for (let dbl = 0; dbl < vScale; dbl++) {
        const scanRow = row + fontRow * vScale + dbl;
        if (scanRow < 0 || scanRow >= imageData.height) continue;
        for (let bit = 0; bit < 8; bit++) {
          const pixCol = charX + bit;
          if (pixCol < 0 || pixCol >= imgWidth) continue;
          if (byte & (0x80 >> bit)) {
            const idx = (scanRow * imgWidth + pixCol) * 4;
            data[idx] = color[0];
            data[idx + 1] = color[1];
            data[idx + 2] = color[2];
            data[idx + 3] = 255;
          }
        }
      }
    }
  }
}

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
}

// --- Process input commands ---
function processCommands(): void {
  switch (input.command) {
    case GameCommand.Speed0:
    case GameCommand.Speed1:
    case GameCommand.Speed2:
    case GameCommand.Speed3:
    case GameCommand.Speed4:
    case GameCommand.Speed5:
    case GameCommand.Speed6:
    case GameCommand.Speed7:
    case GameCommand.Speed8:
    case GameCommand.Speed9: {
      const speedKey = input.command - GameCommand.Speed0;
      state.newVelocity = VELOCITYTAB[speedKey];
      state.drainEngines = DRAINRATETAB[speedKey];
      break;
    }
    case GameCommand.FrontView:
      state.viewMode = ViewMode.Front;
      state.initStars();
      state.shipView = 0;
      state.newTitlePhrase = 0xF0; // "FRONT VIEW"
      break;
    case GameCommand.AftView:
      state.viewMode = ViewMode.Aft;
      state.initStars();
      state.shipView = 1;
      state.newTitlePhrase = 0xF1; // "AFT VIEW"
      break;
    case GameCommand.LongRangeScanView:
      state.viewMode = ViewMode.LongRangeScan;
      state.initStars();
      state.newTitlePhrase = 0xF2; // "LONG RANGE SCAN"
      break;
    case GameCommand.GalacticChartView:
      state.viewMode = ViewMode.GalacticChart;
      state.initStars();
      state.newTitlePhrase = 0xF3; // "GALACTIC CHART"
      break;
    case GameCommand.Shields:
      if (state.drainShields === 0) {
        state.drainShields = 8;
        state.shieldsColor = 0xA0;
        state.newTitlePhrase = 0x07; // "SHIELDS ON"
      } else {
        state.drainShields = 0;
        state.shieldsColor = 0;
        state.newTitlePhrase = 0x09; // "SHIELDS OFF"
      }
      break;
    case GameCommand.Computer:
      if (state.drainAttComp === 0) {
        state.drainAttComp = 2;
        state.newTitlePhrase = 0x01; // "ATTACK COMPUTER ON"
      } else {
        state.drainAttComp = 0;
        state.newTitlePhrase = 0x04; // "ATTACK COMPUTER OFF"
      }
      break;
    case GameCommand.Tracking:
      state.isTrackCompOn = !state.isTrackCompOn;
      state.newTitlePhrase = state.isTrackCompOn ? 0x0B : 0x0E;
      break;
    case GameCommand.Hyperwarp:
      engageHyperwarp(state);
      break;
    case GameCommand.Pause:
      state.isPaused = !state.isPaused;
      break;
    default:
      break;
  }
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

  // Process commands
  processCommands();

  // Fire torpedo on trigger press (edge-triggered)
  if (input.trigger && state.oldTrig0 === 1) {
    if (state.warpState !== 0) {
      abortHyperwarp(state);
    } else {
      fireTorpedo(state);
    }
  }
  state.oldTrig0 = input.trigger ? 0 : 1;

  // Move warp marker on Galactic Chart, or rotate star field
  if (input.joystickX !== 0 || input.joystickY !== 0) {
    selectWarp(state, input.joystickX, input.joystickY);
    gameLoop.rotateField(input.joystickX, input.joystickY);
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
if (import.meta.env.DEV) installUatHook({ state, clock, onFrame, screen: () => appState });
