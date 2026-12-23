/**
 * What the player's input does during a mission.
 *
 * Asm reference: KEYBOARD at lines 7170-7340. Unlike the ROM, which waits for the
 * joystick, P resumes a paused game (asm lines 7331-7336).
 */

import { GameLoop } from '../core/GameLoop';
import { GameState } from '../core/GameState';
import { InputState } from '../input/InputState';
import { BeepPattern, GameCommand, ViewMode } from '../types';
import { clearAttackComputer } from './AttackComputer';
import { fireSecondTorpedo, fireTorpedo, SECOND_SHOT } from './Combat';
import { setSpeed, toggleShields } from './Controls';
import { clearSector } from './GodMode';
import { engageHyperwarp, selectWarp } from './Hyperwarp';
import { endMission } from './Mission';
import { switchTarget, viewKeyForTarget } from './Tracking';

const NO_PHRASE = 0xFF;

/** Commands that work while the game is paused */
export const WORKS_WHILE_PAUSED: readonly GameCommand[] = [GameCommand.Pause, GameCommand.AbortMission];

/** Carry out the commands of one frame in the order in which their keys were pressed */
export function processCommands(state: GameState, commands: readonly GameCommand[]): void {
  for (const command of commands) {
    if (state.isGameOver) return;
    if (state.isPaused && !WORKS_WHILE_PAUSED.includes(command)) continue;
    processCommand(state, command);
  }
}

/** Beep for the T, S and C keys, which also draw the view anew (asm lines 7247-7267) */
function acknowledge(state: GameState): void {
  clearAttackComputer(state);
  state.soundQueue.push({ type: 'beep', pattern: BeepPattern.Acknowledge });
}

function changeView(state: GameState, viewMode: ViewMode): void {
  state.viewMode = viewMode;
  state.initStars();
  clearAttackComputer(state);
  // The ROM would still launch the second torpedo, backwards in the aft view
  if (state.oldTrig0 === SECOND_SHOT) state.oldTrig0 = 0;
}

function processCommand(state: GameState, command: GameCommand): void {
  switch (command) {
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
      setSpeed(state, command - GameCommand.Speed0);
      break;
    case GameCommand.FrontView:
      changeView(state, ViewMode.Front);
      state.shipView = 0;
      state.newTitlePhrase = 0xF0; // "FRONT VIEW"
      break;
    case GameCommand.AftView:
      changeView(state, ViewMode.Aft);
      state.shipView = 1;
      state.newTitlePhrase = 0xF1; // "AFT VIEW"
      break;
    case GameCommand.LongRangeScanView:
      changeView(state, ViewMode.LongRangeScan);
      state.newTitlePhrase = 0xF2; // "LONG RANGE SCAN"
      break;
    case GameCommand.GalacticChartView:
      changeView(state, ViewMode.GalacticChart);
      state.newTitlePhrase = 0xF3; // "GALACTIC CHART"
      break;
    case GameCommand.Shields:
      toggleShields(state);
      acknowledge(state);
      break;
    case GameCommand.Computer:
      if (state.drainAttComp === 0) {
        state.drainAttComp = 2;
        state.newTitlePhrase = 0x01; // "ATTACK COMPUTER ON"
      } else {
        state.drainAttComp = 0;
        state.newTitlePhrase = 0x04; // "ATTACK COMPUTER OFF"
      }
      acknowledge(state);
      break;
    case GameCommand.Tracking:
      state.isTrackCompOn = !state.isTrackCompOn;
      state.newTitlePhrase = state.isTrackCompOn ? 0x0B : 0x0E;
      acknowledge(state);
      break;
    case GameCommand.Hyperwarp: {
      const isNewWarp = state.warpState === 0;
      engageHyperwarp(state);
      // The player has to see the target marker to steer. In the ROM the chart stays open
      if (isNewWarp && state.viewMode === ViewMode.GalacticChart) {
        changeView(state, ViewMode.Front);
        state.shipView = 0;
      }
      break;
    }
    case GameCommand.ManualTarget:
      switchTarget(state);
      break;
    case GameCommand.Pause:
      state.isPaused = !state.isPaused;
      break;
    case GameCommand.AbortMission:
      endMission(state, 'aborted');
      break;
    case GameCommand.ClearSector:
      clearSector(state); // God mode only: KeyboardInput sends it for B only then
      break;
    case GameCommand.Unknown:
      state.newTitlePhrase = 0x10; // "WHATS WRONG?" (asm lines 7191-7192)
      break;
    default:
      break;
  }
}

/** The names of the front and aft view */
const VIEW_NAMES: readonly number[] = [0xF0, 0xF1];

/**
 * The tracking computer presses F or A for the player. The ROM shows no message for these keys. Here it
 * names the view, but never takes away a message of the game. A damage report comes back by itself.
 */
function followTarget(state: GameState): void {
  const key = viewKeyForTarget(state);
  if (key === null || state.isPaused) return;

  const { newTitlePhrase, titlePhrase, queuedTitlePhrase } = state;
  const isFree = newTitlePhrase === NO_PHRASE && [NO_PHRASE, queuedTitlePhrase, ...VIEW_NAMES].includes(titlePhrase);
  processCommand(state, key);
  if (!isFree) state.newTitlePhrase = newTitlePhrase;
}

/** Apply one frame of commands, trigger and joystick to our ship */
export function controlShip(state: GameState, gameLoop: GameLoop, input: InputState): void {
  const wasPaused = state.isPaused;
  // The ROM keeps one key at a time, and one that is pressed replaces that of the computer
  if (input.commands.length > 0) processCommands(state, input.commands);
  else followTarget(state);
  if (state.isGameOver) return; // Aborted

  // A new press fires. One made while paused is only remembered, so that it does not count later
  const isNewPress = input.trigger && state.oldTrig0 === 1;
  const isStillPressed = input.trigger && state.oldTrig0 === SECOND_SHOT;
  state.oldTrig0 = input.trigger ? 0 : 1;
  if (wasPaused || state.isPaused) return;
  state.joystickX = input.joystickX;
  state.joystickY = input.joystickY;
  if (isNewPress) fireTorpedo(state);
  if (isStillPressed) fireSecondTorpedo(state);

  // Move warp marker on Galactic Chart, or rotate star field
  if (input.joystickX !== 0 || input.joystickY !== 0) {
    selectWarp(state, input.joystickX, input.joystickY);
    gameLoop.rotateField(input.joystickX, input.joystickY);
  }
}
