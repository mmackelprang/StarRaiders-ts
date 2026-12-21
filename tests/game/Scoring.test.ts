import { describe, it, expect } from 'vitest';
import { GameState } from '../../src/core/GameState';
import { calculateFinalScore, gameOver, GameOverOutcome } from '../../src/game/Scoring';
import { MissionLevel } from '../../src/types';

describe('Scoring', () => {
  describe('calculateFinalScore', () => {
    it('adds mission complete bonus', () => {
      const state = new GameState();
      state.reset();
      state.score = 50;
      state.missionLevel = MissionLevel.Novice;

      const result = calculateFinalScore(state, GameOverOutcome.MissionComplete);

      // Novice complete bonus = 80
      expect(result.totalScore).toBe(130);
    });

    it('adds commander bonus correctly', () => {
      const state = new GameState();
      state.reset();
      state.score = 100;
      state.missionLevel = MissionLevel.Commander;

      const result = calculateFinalScore(state, GameOverOutcome.MissionComplete);

      // Commander complete bonus = 111
      expect(result.totalScore).toBe(211);
    });

    it('returns rank from score bracket', () => {
      const state = new GameState();
      state.reset();
      state.score = 0;
      state.missionLevel = MissionLevel.Novice;

      // Score 0 + 80 bonus = 80, rankIndex = (80 >>> 4) = 5
      const result = calculateFinalScore(state, GameOverOutcome.MissionComplete);
      expect(result.rankIndex).toBe(5);
      expect(result.rankName).toBe('NOVICE');
    });

    it('returns class from score', () => {
      const state = new GameState();
      state.reset();
      state.score = 0;
      state.missionLevel = MissionLevel.Novice;

      const result = calculateFinalScore(state, GameOverOutcome.MissionComplete);
      expect(result.classNumber).toBeGreaterThanOrEqual(1);
      expect(result.classNumber).toBeLessThanOrEqual(5);
    });

    it('clamps score to 0 minimum', () => {
      const state = new GameState();
      state.reset();
      state.score = -200;
      state.missionLevel = MissionLevel.Novice;

      const result = calculateFinalScore(state, GameOverOutcome.ShipDestroyed);
      expect(result.totalScore).toBe(0);
    });

    it('ranks Star Commander at very high score', () => {
      const state = new GameState();
      state.reset();
      state.score = 200;
      state.missionLevel = MissionLevel.Commander;

      // 200 + 111 = 311, rankIndex = (311 >>> 4) = 19, clamped to 18
      const result = calculateFinalScore(state, GameOverOutcome.MissionComplete);
      expect(result.rankIndex).toBe(18);
      expect(result.rankName).toBe('STAR COMMANDER');
    });
  });

  describe('gameOver', () => {
    it('sets game over state', () => {
      const state = new GameState();
      state.reset();
      state.score = 50;

      const result = gameOver(state, GameOverOutcome.MissionAborted);

      expect(state.isGameOver).toBe(true);
      expect(state.isDemoMode).toBe(true);
      expect(state.newVelocity).toBe(0);
      expect(result.totalScore).toBeGreaterThan(0);
    });
  });
});
