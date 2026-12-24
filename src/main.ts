/**
 * Star Raiders — TypeScript Port
 * Main entry point: bootstraps canvas, game state, input, and the game loop.
 */

import { GameState } from './core/GameState';
import { GameLoop } from './core/GameLoop';
import { Clock } from './core/Clock';
import { Pacer, PacerHost } from './core/Pacer';
import { ScreenGeometry } from './display/ScreenGeometry';
import { CompositeRenderer } from './display/CompositeRenderer';
import { GraphicsMode } from './display/GraphicsMode';
import { ModernRenderer } from './display/modern/ModernRenderer';
import { Motion } from './display/modern/Motion';
import { loadFont } from './display/modern/Text';
import { Renderer } from './display/Renderer';
import { DisplayOptions } from './display/DisplayOptions';
import { InputState } from './input/InputState';
import { KeyboardInput } from './input/KeyboardInput';
import { GamepadInput } from './input/GamepadInput';
import { StepInput } from './input/StepInput';
import { GameCommand, MissionLevel } from './types';
import { seedRandom } from './math/FixedPoint';
import { controlShip } from './game/Commands';
import { toggleGod } from './game/GodMode';
import { updateEndScreen } from './game/Mission';
import { SoundEngine } from './audio/SoundEngine';
import { installUatHook } from './dev/UatHook';
import { GuideOverlay, showsGuideButton } from './guide/GuideOverlay';

// --- Bootstrap ---
const canvas = document.getElementById('screen') as HTMLCanvasElement;
if (!canvas) throw new Error('Canvas element #screen not found');

const screen = new ScreenGeometry(canvas);
const options = new DisplayOptions();
const classicRenderer = new CompositeRenderer(screen, options);
const motion = new Motion();
const renderers: Record<GraphicsMode, Renderer> = {
  classic: classicRenderer,
  modern: new ModernRenderer(screen, classicRenderer, motion, options),
};
const state = new GameState();
const gameLoop = new GameLoop(state);
const clock = new Clock();
/** What the devices say in this frame */
const input = new InputState();
const stepInput = new StepInput();
const keyboard = new KeyboardInput(() => state.godMode);
const gamepad = new GamepadInput();
const sound = new SoundEngine();

// The player guide over the game. A mission that was running waits for it, paused
let pausedByGuide = false;
const guide = document.body ? new GuideOverlay({
  onOpen() {
    if (appState !== 'playing' || state.isGameOver || state.isPaused) return;
    state.isPaused = true;
    pausedByGuide = true;
  },
  onClose() {
    if (pausedByGuide && appState === 'playing') state.isPaused = false;
    pausedByGuide = false;
  },
}) : null;

// The hidden god mode, from the start (GodMode.ts)
if (new URLSearchParams(location.search).has('god')) state.godMode = true;

// Seed RNG from current time
seedRandom(Date.now());

// Also in classic graphics, so that it is there when the player presses V
loadFont();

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

let appState: 'title' | 'playing' = 'title';
let selectedDifficulty = 0; // 0=Novice, 1=Pilot, 2=Warrior, 3=Commander
let titleBlink = 0;
let titleInputCooldown = 0;
let titleTriggerPrev = false;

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
  stepInput.reset();
  pacer.reset();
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
  // While the guide is open no device reaches the game: its frame has the keys, and a gamepad waits
  if (guide?.isOpen) {
    input.joystickX = 0;
    input.joystickY = 0;
    return;
  }
  keyboard.poll(input);
  // Works on every screen, also while paused
  if (input.commands.includes(GameCommand.ToggleGod)) {
    toggleGod(state);
    input.commands = input.commands.filter(c => c !== GameCommand.ToggleGod);
  }
  gamepad.poll(input);
  options.handle(input.commands);
  options.hasGamepad = gamepad.isConnected;
}

/** Read the devices during a mission. Pause and abort work at once, the rest waits for the next game step */
function readInput(): void {
  pollInput();
  if (!state.isGameOver) stepInput.collect(input, state);
}

/** One game step. Returns its work, which decides how long it lasts */
function gameStep(): number {
  if (!state.isGameOver) controlShip(state, gameLoop, stepInput.take(state));
  gameLoop.tick();
  motion.capture(state);
  const { work } = state;
  state.work = 0;
  return work;
}

/** 60 times a second, at any pace of the game: input, sound, and the time on the end screen */
function onBlank(): void {
  if (appState === 'title') {
    updateTitleScreen();
    // For the beep of god mode. The engines are silent at speed 0, which reset() leaves
    sound.update(state);
    return;
  }

  state.frame++;
  const wasOver = state.isGameOver;
  readInput();
  if (wasOver && updateEndScreen(state, input.trigger)) {
    returnToTitle();
    return;
  }

  // As in the ROM, before a game step that starts with this frame (VBIHNDLR, asm line 4066)
  sound.update(state);
}

const pacerHost: PacerHost = {
  isRunning: () => appState === 'playing' && !state.isPaused,
  step: gameStep,
  blank: onBlank,
};
const pacer = new Pacer(pacerHost);

/** One frame of 1/60 second is over */
function onTick(): void {
  pacer.runFrame();
}

/** One display refresh, `alpha` of a frame after the last one */
function onFrame(alpha: number): void {
  pacer.runUntil(alpha);
  draw(pacer.progress(alpha), alpha);
}

/** @param progress How much of the present game step has passed, 0 to 1 */
function draw(progress: number, alpha: number): void {
  screen.checkDensity();
  if (appState === 'playing') options.showScreen(state.isGameOver ? 'end' : 'mission');
  const renderer = renderers[options.graphics];
  if (appState === 'title') renderer.renderTitle({ level: selectedDifficulty, step: titleBlink, graphics: options.graphics, godMode: state.godMode });
  else renderer.render(state, progress, state.frame + alpha);
  guide?.showButton(showsGuideButton({
    isTitle: appState === 'title', isGameOver: state.isGameOver, isPaused: state.isPaused, isHelpOpen: options.isHelpOpen,
  }));
}

// Start the frame loop
clock.start(onTick, onFrame);
if (__UAT_HOOK__) {
  installUatHook({
    state, clock, onTick, onFrame, pacerHost,
    advance: () => {
      if (appState === 'playing' && !state.isGameOver) readInput(); // A key counts for the next step, however soon it is
      pacer.advance();
    },
    draw: () => draw(1, 1),
    screen: () => appState,
    graphics: () => options.graphics,
  });
}
