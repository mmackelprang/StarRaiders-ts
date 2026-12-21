import { beforeEach, describe, it, expect } from 'vitest';
import { AudioMixer } from '../../src/audio/AudioMixer';
import { PokeyDriver, Voice } from '../../src/audio/PokeyDriver';
import { SoundEngine } from '../../src/audio/SoundEngine';
import { GameLoop } from '../../src/core/GameLoop';
import { GameState } from '../../src/core/GameState';
import { NOISEPATTAB } from '../../src/data/SoundTables';
import { fireTorpedo, processHit, processPlayerHit } from '../../src/game/Combat';
import { processCommands } from '../../src/game/Commands';
import { spawnStarbase } from '../../src/game/Docking';
import { updateGalaxyMovement } from '../../src/game/GalaxyMap';
import { engageHyperwarp } from '../../src/game/Hyperwarp';
import { coordFromSigned } from '../../src/math/PositionVector';
import { FakeAudioContext } from '../helpers/Audio';
import { BeepPattern, GameCommand, NoisePattern, SoundEvent } from '../../src/types';

const beep = (pattern: BeepPattern): SoundEvent => ({ type: 'beep', pattern });
const noise = (pattern: NoisePattern): SoundEvent => ({ type: 'noise', pattern });

/** Voices of each TICK after these events */
function record(events: SoundEvent[], ticks: number, velocity = 0, driver = new PokeyDriver()): Voice[][] {
  events.forEach(e => driver.handle(e));
  return Array.from({ length: ticks }, (_, t) => {
    driver.tick(velocity, t & 7);
    return driver.voices();
  });
}

/** Tones of the beeper as [Hz, TICKs]; 0 Hz is a pause */
function beeperTones(events: SoundEvent[], ticks = 1000): number[][] {
  const tones: number[][] = [];
  for (const [, , { hz, volume, isNoise }] of record(events, ticks)) {
    expect(isNoise && volume > 0).toBe(false);
    expect([0, 8]).toContain(volume);
    const pitch = volume === 0 ? 0 : Math.round(hz);
    const last = tones[tones.length - 1];
    if (last?.[0] === pitch) last[1]++;
    else tones.push([pitch, 1]);
  }
  if (tones[tones.length - 1][0] === 0) tones.pop(); // Silence at the end
  return tones;
}

const repeat = <T>(times: number, items: T[]) => Array.from({ length: times }, () => items).flat();

describe('beeper patterns (asm lines 11304-11385, f = 63921 / 2 / (AUDF + 1))', () => {
  it('hyperwarp transit: 13 high beeps', () => {
    const tones = beeperTones([beep(BeepPattern.HyperwarpTransit)]);
    expect(tones).toEqual(repeat(13, [[1278, 4], [0, 3]]).slice(0, -1));
  });

  it('red alert: 8 times high and low, without pauses', () => {
    expect(beeperTones([beep(BeepPattern.RedAlert)])).toEqual(repeat(8, [[492, 17], [329, 17]]));
  });

  it('acknowledge: three short beeps', () => {
    expect(beeperTones([beep(BeepPattern.Acknowledge)]))
      .toEqual([[1880, 3], [0, 3], [1880, 3], [0, 3], [1880, 3]]);
  });

  it('damage report: 3 times low and high', () => {
    expect(beeperTones([beep(BeepPattern.DamageReport)])).toEqual(repeat(3, [[492, 33], [969, 33]]));
  });

  it('message from starbase: three tones', () => {
    expect(beeperTones([beep(BeepPattern.StarbaseMessage)]))
      .toEqual([[438, 33], [0, 9], [492, 33], [0, 9], [390, 33]]);
  });

  it('plays a later pattern of higher priority, and not one of lower priority', () => {
    const both = beeperTones([beep(BeepPattern.DamageReport), beep(BeepPattern.HyperwarpTransit)]);
    expect(both[0][0]).toBe(492);
    expect(beeperTones([beep(BeepPattern.HyperwarpTransit), beep(BeepPattern.DamageReport)])[0][0]).toBe(492);
  });
});

describe('noise patterns (asm lines 8204-8284, 11299-11301)', () => {
  it('torpedo: 7 TICKs of whoosh, then a tone that falls and fades', () => {
    const ticks = record([noise(NoisePattern.TorpedoLaunched)], 60);
    expect(ticks.slice(0, 8).map(v => v[1].volume)).toEqual([3, 5, 7, 9, 11, 13, 15, 10]);
    expect(ticks.slice(0, 8).every(v => v[1].isNoise)).toBe(true);
    expect(ticks.slice(0, 7).every(v => v[0].volume === 0)).toBe(true);
    expect(ticks[7][0]).toMatchObject({ isNoise: false, volume: 15 });
    // AUDF1/2 := $0202 + $FF at that TICK, then + $FF per TICK: the pitch falls
    expect(ticks[7][0].hz).toBeCloseTo(1789790 / 2 / (0x0202 + 0xFF + 7), 3);
    expect(ticks[8][0].hz).toBeCloseTo(1789790 / 2 / (0x0202 + 2 * 0xFF + 7), 3);
    expect(ticks[30][0].volume).toBeLessThan(15);
    expect(ticks[59].every(v => v.volume === 0)).toBe(true);
  });

  it('Zylon explosion: starts softly and then roars for 96 TICKs', () => {
    const ticks = record([noise(NoisePattern.ZylonExplosion)], 120);
    expect(ticks.slice(0, 3).map(v => v[0])).toEqual(
      ticks.slice(0, 3).map(v => ({ hz: v[0].hz, isNoise: false, volume: 8 })));
    expect(ticks[3][0]).toMatchObject({ isNoise: true, volume: 15 });
    expect(ticks[3][1].volume).toBe(4);
    expect(ticks[60][0].volume).toBe(15);
    expect(ticks[80][0].volume).toBeLessThan(15);
    expect(ticks[97].every(v => v.volume === 0)).toBe(true);
  });

  it('shield explosion: longer and louder', () => {
    const ticks = record([noise(NoisePattern.ShieldExplosion)], 140);
    expect(ticks[0][0]).toMatchObject({ isNoise: false, volume: 15 });
    expect(ticks[7][0]).toMatchObject({ isNoise: true, volume: 15 });
    expect(ticks[7][1]).toMatchObject({ isNoise: true, volume: 8 });
    expect(ticks[90][0].volume).toBe(15);
    expect(ticks[129].every(v => v.volume === 0)).toBe(true);
  });

  it('explosions start audio channel 3 at the pitch in byte 9 (asm lines 6619-6622)', () => {
    for (const pattern of [NoisePattern.ShieldExplosion, NoisePattern.ZylonExplosion]) {
      expect(record([noise(pattern)], 1)[0][1].hz).toBeCloseTo(63921 / 2 / (4 + 1), 3); // Slow clock
    }
  });

  it('has AUDCTL in byte 8 and AUDF3 in byte 9', () => {
    // Not heard for the torpedo: its whoosh sets AUDF3 again in the same TICK (asm lines 8229-8230)
    expect(NOISEPATTAB.map(pattern => pattern.slice(8))).toEqual([[0x50, 0x00], [0x50, 0x04], [0x50, 0x04]]);
  });

  it('a hit is heard after a delay: the age of the torpedo', () => {
    const ticks = record([{ type: 'targetHit', torpedoAge: 10 }], 20);
    expect(ticks.findIndex(v => v[0].volume > 0)).toBe(9);
    expect(record([{ type: 'targetHit', torpedoAge: 0 }], 300).flat().some(v => v.volume > 0)).toBe(false);
  });

  it('a new torpedo does not restart the sound of one just launched', () => {
    const driver = new PokeyDriver();
    record([noise(NoisePattern.ShieldExplosion)], 10, 0, driver);
    const [[main]] = record([noise(NoisePattern.TorpedoLaunched)], 1, 0, driver);
    expect(main).toMatchObject({ isNoise: true, volume: 15 }); // Still the explosion
  });

  it('our ship explodes with random pitches', () => {
    const ticks = record([{ type: 'shipDestroyed' }, noise(NoisePattern.ShieldExplosion)], 64);
    expect(new Set(ticks.map(v => v[1].hz)).size).toBeGreaterThan(30);
    expect(new Set(ticks.map(v => v[1].isNoise)).size).toBe(2);
  });
});

describe('Engines (asm lines 8161-8202)', () => {
  const engine = (velocity: number) => record([], 1, velocity)[0];

  it('are silent at rest, and louder and higher with speed', () => {
    expect(engine(0).every(v => v.volume === 0)).toBe(true);
    let last = engine(1)[0];
    for (const velocity of [16, 32, 64, 96, 112, 200, 254]) {
      const [main] = engine(velocity);
      expect(main.isNoise).toBe(true);
      expect(main.hz).toBeGreaterThan(last.hz);
      expect(main.volume).toBeGreaterThan(last.volume);
      last = main;
    }
    // Velocity 112: base value $71, so AUDF1/2 = $8E << 5 and volume 7
    expect(engine(112)[0].hz).toBeCloseTo(1789790 / 2 / (0x8E * 32 + 7), 3);
    expect(engine(112).map(v => v.volume)).toEqual([7, 7, 0]);
  });

  it('are covered by a noise until it is softer', () => {
    const ticks = record([noise(NoisePattern.ZylonExplosion)], 200, 112);
    expect(ticks[50][0].volume).toBe(15);
    expect(ticks[199][0].volume).toBe(7);
  });
});

describe('triggers', () => {
  let state: GameState;
  let loop: GameLoop;

  beforeEach(() => {
    state = new GameState();
    state.reset();
    loop = new GameLoop(state);
  });

  it('launching a torpedo, but not a refused launch (asm line 6568)', () => {
    fireTorpedo(state);
    expect(state.soundQueue).toEqual([noise(NoisePattern.TorpedoLaunched)]);
    state.barrelNr = 0;
    fireTorpedo(state);
    expect(state.soundQueue).toHaveLength(1);
  });

  it('T, S and C (asm line 7247), and no other key', () => {
    processCommands(state, [GameCommand.Tracking, GameCommand.Shields, GameCommand.Computer]);
    expect(state.soundQueue).toEqual(Array(3).fill(beep(BeepPattern.Acknowledge)));
    state.soundQueue = [];
    processCommands(state, [GameCommand.FrontView, GameCommand.Speed5, GameCommand.Unknown]);
    expect(state.soundQueue).toEqual([]);
  });

  it('hyperspace and red alert (asm lines 4809 and 4881)', () => {
    state.warpArrivalColumn = 0x4B;
    engageHyperwarp(state);
    state.galaxyMap[0x49] = 2;
    for (let f = 0; f < 900 && (f === 0 || state.warpState !== 0); f++) loop.tick();
    expect(state.soundQueue).toEqual([beep(BeepPattern.HyperwarpTransit), beep(BeepPattern.RedAlert)]);
  });

  it('a hit on a target (asm line 7007)', () => {
    state.hitTorpedoAge = 12;
    state.galaxyMap[state.currentSector] = 2;
    processHit(state, 0);
    expect(state.soundQueue).toEqual([{ type: 'targetHit', torpedoAge: 12 }]);
  });

  it('a hit on our shields (asm line 3968)', () => {
    state.shieldsColor = 0xA0;
    processPlayerHit(state);
    expect(state.soundQueue).toContainEqual(noise(NoisePattern.ShieldExplosion));
    expect(state.soundQueue).not.toContainEqual({ type: 'shipDestroyed' });
  });

  it('the end of our ship (asm lines 3954 and 3968)', () => {
    processPlayerHit(state);
    expect(state.soundQueue).toEqual([{ type: 'shipDestroyed' }, noise(NoisePattern.ShieldExplosion)]);
  });

  it('a lost starbase in our sector (asm line 6196) and a finished transfer (asm line 6289)', () => {
    state.newVelocity = 0;
    state.galaxyMap[state.currentSector] = 5;
    spawnStarbase(state);
    state.setX(2, coordFromSigned(0));
    state.setY(2, coordFromSigned(10));
    state.setZ(2, coordFromSigned(300));
    for (let f = 0; f < 760; f++) loop.tick();
    expect(state.soundQueue).toEqual([beep(BeepPattern.Acknowledge)]);
    state.soundQueue = [];
    state.galaxyMap[state.currentSector] = 0;
    loop.tick();
    expect(state.soundQueue).toEqual([noise(NoisePattern.ShieldExplosion)]);
  });

  it('messages from a starbase (asm lines 8935 and 9007)', () => {
    for (const north of [0x25, 0x15]) { // Destroyed; surrounded once the first Zylon has moved
      state.soundQueue = [];
      state.galaxyMap.fill(0);
      state.galaxyMap[0x35] = 5;
      state.huntSector = 0x35;
      state.huntTimer = 7;
      for (const sector of [north, 0x34, 0x45, 0x36]) state.galaxyMap[sector] = 1;
      state.zylonUnitTimer = 0;
      state.clockTimer = 0;
      updateGalaxyMovement(state);
      expect(state.soundQueue).toEqual([beep(BeepPattern.StarbaseMessage)]);
    }
  });

  it('are forgotten with the mission', () => {
    fireTorpedo(state);
    state.reset();
    expect(state.soundQueue).toEqual([]);
  });
});

describe('SoundEngine', () => {
  class FakeMixer extends AudioMixer {
    played: readonly Voice[] = [];
    override play(voices: readonly Voice[]): void { this.played = voices; }
    get isSilent() { return this.played.every(v => v.volume === 0); }
  }
  let state: GameState;
  let mixer: FakeMixer;
  let engine: SoundEngine;

  beforeEach(() => {
    state = new GameState();
    state.reset();
    mixer = new FakeMixer();
    engine = new SoundEngine(mixer);
  });

  it('empties the queue without audio', () => {
    state.soundQueue.push(noise(NoisePattern.ShieldExplosion));
    new SoundEngine().update(state);
    expect(state.soundQueue).toEqual([]);
  });

  it('is silent while paused, and then goes on', () => {
    state.velocityLo = 100;
    engine.update(state);
    expect(mixer.isSilent).toBe(false);
    state.isPaused = true;
    engine.update(state);
    expect(mixer.isSilent).toBe(true);
    state.isPaused = false;
    engine.update(state);
    expect(mixer.isSilent).toBe(false);
  });

  it('fades out after the end of a mission and stays silent', () => {
    const loop = new GameLoop(state);
    state.velocityLo = 100;
    state.soundQueue.push(beep(BeepPattern.RedAlert));
    processPlayerHit(state);
    const frame = () => { loop.tick(); engine.update(state); };
    frame();
    expect(mixer.isSilent).toBe(false);
    expect(mixer.played[2].volume).toBe(0); // The beeper stops at once (asm lines 7436-7439)
    for (let f = 0; f < 200; f++) frame();
    for (let f = 0; f < 200; f++) {
      frame();
      expect(mixer.isSilent).toBe(true);
    }
  });

  it('forgets everything when silenced', () => {
    state.soundQueue.push(beep(BeepPattern.RedAlert), noise(NoisePattern.ShieldExplosion));
    engine.update(state);
    engine.silence();
    expect(mixer.isSilent).toBe(true);
    engine.update(state);
    expect(mixer.isSilent).toBe(true);
  });
});

describe('AudioMixer', () => {
  it('plays each voice at its loudness and pitch', () => {
    const mixer = new AudioMixer(() => new FakeAudioContext() as unknown as AudioContext);
    mixer.start();
    mixer.play([
      { hz: 500, isNoise: true, volume: 15 },
      { hz: 440, isNoise: false, volume: 5 },
      { hz: 300, isNoise: false, volume: 0 },
    ]);
    const [tone, noise] = FakeAudioContext.last!.heard().sort((a, b) => a.level - b.level);
    expect(FakeAudioContext.last!.heard()).toHaveLength(2);
    expect(tone).toMatchObject({ kind: 'tone', hz: 440 });
    expect(tone.level).toBeCloseTo(0.05);
    expect(noise.kind).toBe('noise');
    expect(noise.level).toBeCloseTo(0.15);

    // POKEY noise picks a new level twice per period of the tone with the same divider
    const samples = (noise.buffer as AudioBuffer).getChannelData(0);
    let changes = 0;
    for (let i = 1; i < samples.length; i++) if (samples[i] !== samples[i - 1]) changes++;
    const levelsPerSecond = 2 * changes / samples.length * 48000 * noise.rate; // Half of them repeat
    expect(levelsPerSecond / 1000).toBeGreaterThan(0.95);
    expect(levelsPerSecond / 1000).toBeLessThan(1.05);
  });

  it('lets the game run when there is no audio or the browser blocks it', async () => {
    const throwing = new AudioMixer(() => { throw new Error('No audio device'); });
    expect(() => { throwing.start(); throwing.play([]); throwing.suspend(); }).not.toThrow();

    const param = () => ({ value: 0, setValueAtTime: () => { throw new Error('Must not play yet'); } });
    const node = () => ({ connect() {}, start() {}, gain: param(), frequency: param(), playbackRate: param() });
    let attempts = 0;
    const blocked = {
      state: 'suspended', sampleRate: 48000, currentTime: 0,
      createOscillator: node, createBufferSource: node, createGain: node,
      createBuffer: (_: number, length: number) => ({ getChannelData: () => new Float32Array(length) }),
      resume: () => { attempts++; return Promise.reject(new Error('Not allowed')); },
    } as unknown as AudioContext;
    const mixer = new AudioMixer(() => blocked);
    mixer.start();
    mixer.play([{ hz: 440, isNoise: false, volume: 8 }]);
    mixer.start(); // The next key press tries again
    await Promise.resolve();
    expect(attempts).toBe(2);
  });
});
