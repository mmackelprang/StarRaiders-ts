/**
 * Star Raiders — TypeScript Port
 * Main entry point: bootstraps canvas, game state, input, and the game loop.
 */

import { GameState } from './core/GameState';
import { GameLoop } from './core/GameLoop';
import { Clock } from './core/Clock';
import { ScreenGeometry } from './display/ScreenGeometry';
import { CompositeRenderer } from './display/CompositeRenderer';
import { GraphicsMode, loadGraphicsMode, saveGraphicsMode } from './display/GraphicsMode';
import { ModernRenderer } from './display/modern/ModernRenderer';
import { Motion } from './display/modern/Motion';
import { Renderer } from './display/Renderer';
import { drawRomText } from './display/RomText';
import { InputState } from './input/InputState';
import { KeyboardInput } from './input/KeyboardInput';
import { GamepadInput } from './input/GamepadInput';
import { GameCommand, ViewMode, MissionLevel } from './types';
import { seedRandom } from './math/FixedPoint';
import { fireTorpedo } from './game/Combat';
import { setSpeed, toggleShields } from './game/Controls';
import { engageHyperwarp, selectWarp } from './game/Hyperwarp';
import { endMission, updateEndScreen } from './game/Mission';
import { SoundEngine } from './audio/SoundEngine';
import { PFCOLORTAB } from './data/ColorTables';
import { atariColorToRGB } from './display/AtariPalette';
import { PF_WIDTH, SCREEN_HEIGHT } from './constants';

// --- Bootstrap ---
const canvas = document.getElementById('screen') as HTMLCanvasElement;
if (!canvas) throw new Error('Canvas element #screen not found');

const screen = new ScreenGeometry(canvas);
const classicRenderer = new CompositeRenderer(screen);
const motion = new Motion();
const renderers: Record<GraphicsMode, Renderer> = {
  classic: classicRenderer,
  modern: new ModernRenderer(screen, classicRenderer, motion),
};
let graphicsMode = loadGraphicsMode();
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
window.addEventListener('resize', () => renderers[graphicsMode].resize());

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
  drawRomText('STAR RAIDERS', imageData, 32, bright, true);

  // Subtitle
  drawRomText('TYPESCRIPT PORT', imageData, 60, medium);

  // Difficulty selection
  drawRomText('MISSION LEVEL:', imageData, 88, dim);
  const blink = titleBlink < 30;
  const diffColor: [number, number, number] = blink ? bright : medium;
  drawRomText('< ' + DIFFICULTY_NAMES[selectedDifficulty] + ' >', imageData, 102, diffColor);

  // Graphics mode
  drawRomText('V GRAPHICS: ' + graphicsMode.toUpperCase(), imageData, 126, dim);

  // Instructions
  drawRomText('PRESS SPACE TO START', imageData, 150, medium);

  // Credits
  drawRomText('ORIGINAL: D.NEUBAUER', imageData, 176, dim);
  drawRomText('ATARI 1979', imageData, 188, dim);

  screen.ctx.putImageData(imageData, 0, 0);
  screen.showBuffer();
}

/** Read the controls. The graphics key works everywhere and is not a command to our ship */
function pollInput(): void {
  input.resetFrame();
  keyboard.poll(input);
  gamepad.poll(input);

  if (input.command === GameCommand.ToggleGraphics) {
    input.command = GameCommand.None;
    graphicsMode = graphicsMode === 'classic' ? 'modern' : 'classic';
    saveGraphicsMode(graphicsMode);
  }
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
  motion.reset();
  motion.capture(state);
}

/** Leave the end screen */
function returnToTitle(): void {
  state.reset();
  sound.update(state); // Silences the engines
  titleTriggerPrev = true; // Starting a new mission takes another press
  titleStartPending = false;
  appState = 'title';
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
    case GameCommand.Speed9:
      setSpeed(state, input.command - GameCommand.Speed0);
      break;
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
      toggleShields(state);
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
    case GameCommand.AbortMission:
      endMission(state, 'aborted');
      break;
    default:
      break;
  }
}

/** Apply commands, trigger and joystick to our ship */
function controlShip(): void {
  processCommands();
  if (state.isGameOver) return; // Aborted

  // Fire torpedo on trigger press (edge-triggered)
  if (input.trigger && state.oldTrig0 === 1) fireTorpedo(state);
  state.oldTrig0 = input.trigger ? 0 : 1;

  // Move warp marker on Galactic Chart, or rotate star field
  if (input.joystickX !== 0 || input.joystickY !== 0) {
    selectWarp(state, input.joystickX, input.joystickY);
    gameLoop.rotateField(input.joystickX, input.joystickY);
  }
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
    controlShip();
  }

  // Run game logic
  gameLoop.tick();
  motion.capture(state);

  // Update audio
  sound.update(state);
}

// --- One display refresh ---
function onFrame(alpha: number): void {
  screen.checkDensity();
  if (appState === 'title') renderTitleScreen();
  else renderers[graphicsMode].render(state, alpha);
}

// Start the frame loop
clock.start(onTick, onFrame);
