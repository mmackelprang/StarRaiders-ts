import { beforeEach, describe, expect, it } from 'vitest';
import { GameState } from '../../src/core/GameState';
import { processCommands } from '../../src/game/Commands';
import { GameCommand, MissionLevel, ViewMode } from '../../src/types';

/** The owner's decision of 2026-12-22. In the ROM the chart stays open */
describe('H on the Galactic Chart', () => {
  let state: GameState;
  beforeEach(() => {
    state = new GameState();
    state.reset(MissionLevel.Pilot);
    processCommands(state, [GameCommand.AftView, GameCommand.GalacticChartView]);
  });

  it('opens the front view', () => {
    processCommands(state, [GameCommand.Hyperwarp]);
    expect(state.warpState).toBe(0x7F);
    expect(state.viewMode).toBe(ViewMode.Front);
    expect(state.shipView).toBe(0);
    expect(state.newTitlePhrase).toBe(0x11); // HYPERWARP ENGAGED, not FRONT VIEW
  });

  it('starts the same warp as H in the front view', () => {
    const warp = (s: GameState) => [s.warpState, s.newVelocity, s.warpArrivalColumn, s.warpArrivalRow, s.warpEnergy,
      s.veerMask, s.shapeType[3], s.obj.zHi[3], s.obj.yHi[3]];
    const other = new GameState();
    other.reset(MissionLevel.Pilot);
    for (const s of [state, other]) Object.assign(s, { warpArrivalColumn: 90, warpArrivalRow: 60, warpEnergy: 100 });
    processCommands(other, [GameCommand.FrontView, GameCommand.Hyperwarp]);
    processCommands(state, [GameCommand.Hyperwarp]);
    expect(warp(state)).toEqual(warp(other));
  });

  it('leaves the chart open when it is opened again during the warp', () => {
    processCommands(state, [GameCommand.Hyperwarp, GameCommand.GalacticChartView, GameCommand.Hyperwarp]);
    expect(state.viewMode).toBe(ViewMode.GalacticChart);
  });

  it('does nothing while the game is paused', () => {
    processCommands(state, [GameCommand.Pause, GameCommand.Hyperwarp]);
    expect(state.warpState).toBe(0);
    expect(state.viewMode).toBe(ViewMode.GalacticChart);
  });

  it.each([ViewMode.Front, ViewMode.Aft, ViewMode.LongRangeScan])('does not change view %i', view => {
    state.viewMode = view;
    processCommands(state, [GameCommand.Hyperwarp]);
    expect(state.viewMode).toBe(view);
  });
});
