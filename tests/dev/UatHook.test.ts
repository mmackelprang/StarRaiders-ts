import { afterEach, describe, expect, it, vi } from 'vitest';
import { build } from 'vite';
import { installUatHook, UatApi, UatHost } from '../../src/dev/UatHook';
import { GameState } from '../../src/core/GameState';
import { ViewMode } from '../../src/types';

function install(search: string) {
  const state = new GameState();
  state.reset();
  const onTick = vi.fn();
  const onFrame = vi.fn();
  const [advance, draw] = [vi.fn(), vi.fn()];
  const pacerHost = { isRunning: () => true, step: () => 0, blank: vi.fn() };
  const clock = { start: vi.fn(), stop: vi.fn() };
  const host: UatHost = { location: { search } };
  installUatHook({ state, clock, onTick, onFrame, pacerHost, advance, draw, screen: () => 'playing', graphics: () => 'modern' }, host);
  return { state, onTick, onFrame, pacerHost, advance, draw, clock, host, api: host.__uat as UatApi };
}

describe('installing the UAT hook', () => {
  it('is absent without ?uat', () => {
    for (const search of ['', '?', '?other=1', '?nouat']) {
      expect(install(search).host).not.toHaveProperty('__uat');
    }
  });

  it('is present with ?uat', () => {
    expect(install('?uat').api).toBeDefined();
    expect(install('?x=1&uat=1').api).toBeDefined();
  });
});

describe('a build', () => {
  afterEach(() => { vi.unstubAllEnvs(); });

  it.each(['production', 'development'])('with NODE_ENV=%s contains the game but not the hook', async env => {
    vi.stubEnv('NODE_ENV', env);
    const output = await build({
      logLevel: 'silent',
      build: { write: false },
    });
    const chunks = [output].flat().flatMap(o => ('output' in o ? o.output : []));
    const code = chunks.map(c => (c.type === 'chunk' ? c.code : '')).join('\n');
    expect(code).toContain('PRESS SPACE TO START');
    expect(code).not.toContain('__uat');
  });
});

describe('controlling time', () => {
  it('runs whole steps and draws the last one, only while frozen', () => {
    const { api, onTick, onFrame, advance, draw, clock } = install('?uat');
    expect(() => api.step(1)).toThrow(/freeze/);
    expect(advance).not.toHaveBeenCalled();

    api.freeze(true);
    expect(clock.stop).toHaveBeenCalledOnce();
    api.step(3);
    expect(advance).toHaveBeenCalledTimes(3);
    expect(draw).toHaveBeenCalledOnce();

    api.freeze(false);
    expect(clock.start).toHaveBeenCalledExactlyOnceWith(onTick, onFrame);
  });

  it('tells the frames, and calls a listener after each of them', () => {
    const { api, state, pacerHost } = install('?uat');
    const { blank } = pacerHost;
    state.frame = 12;
    expect(api.frames()).toBe(12);
    const listener = vi.fn();
    api.everyFrame(listener);
    pacerHost.blank();
    expect(blank).toHaveBeenCalledOnce();
    expect(listener).toHaveBeenCalledOnce();
  });

  it('gives the same game for the same seed', () => {
    const { api, state } = install('?uat');
    const chart = (seed: number) => { api.seed(seed); state.reset(); return api.snapshot().chart; };
    const first = chart(7);
    expect(chart(8)).not.toEqual(first);
    expect(chart(7)).toEqual(first);
  });
});

describe('snapshot', () => {
  it('describes the game in plain values', () => {
    const { api, state } = install('?uat');
    state.viewMode = ViewMode.Aft;
    state.energyHi = 0x12;
    state.energyLo = 0x34;
    state.titlePhrase = 0x07;
    state.galaxyMap.fill(0);
    state.galaxyMap[3] = 4;
    state.galaxyMap[9] = 5;
    api.set({ objects: { 0: { kind: 'zylon fighter', x: -300, y: 20, z: 4000 } } });

    const s = api.snapshot();
    expect(s).toMatchObject({
      screen: 'playing', graphics: 'modern', view: 'aft', energy: 1234, message: 'SHIELDS ON',
      zylonsLeft: 4, starbases: 1, over: false, result: null,
    });
    expect(s.objects[0]).toMatchObject({ kind: 'zylon fighter', x: -300, y: 20, z: 4000, active: true });
    expect(s.objects[1].active).toBe(false);
    expect(s.nextBarrel).toBe('left');
    state.barrelNr = 1;
    expect(api.snapshot().nextBarrel).toBe('right');
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
  });

  it('does not hide bad energy digits or a message without text', () => {
    const { api, state } = install('?uat');
    state.energyLo = 0x3A;
    state.titlePhrase = 0xEE;
    const s = api.snapshot();
    expect(s.energy).toBeNull();
    expect(s.energyDigits).toBe('993a');
    expect(s.message).toBe('(no text for phrase $ee)');
  });

  it('reads the title bar as the player does', () => {
    const { api, state } = install('?uat');
    state.titlePhrase = 0x52; // A blank part of the damage report
    expect(api.snapshot().message).toBeNull();
    state.titlePhrase = 0x07;
    state.isPaused = true;
    expect(api.snapshot().message).toBe('PAUSED');
  });

  it('reports why a mission ended, once the game records it', () => {
    const { api, state } = install('?uat');
    Object.assign(state, { missionResult: { reason: 'aborted' } });
    expect(api.snapshot().result).toBe('aborted');
  });
});

describe('set', () => {
  it('changes plain fields, array entries and objects', () => {
    const { api, state } = install('?uat');
    api.set({ newVelocity: 0, galaxyMap: { 5: 2 }, objects: { 2: { z: -512, vz: -80 } } });
    expect(state.newVelocity).toBe(0);
    expect(state.galaxyMap[5]).toBe(2);
    expect(api.snapshot().objects[2]).toMatchObject({ z: -512 });
    expect(state.obj.zVel[2]).toBe(0x80 | 80);
  });

  it('refuses names, types and shapes it does not know', () => {
    const { api } = install('?uat');
    expect(() => api.set({ noSuchField: 1 })).toThrow(/noSuchField/);
    expect(() => api.set({ newVelocity: 'fast' })).toThrow(/newVelocity/);
    expect(() => api.set({ galaxyMap: { 500: 1 } })).toThrow(/500/);
    expect(() => api.set({ objects: { 0: { kind: 'teapot' } } })).toThrow(/teapot/);
    expect(() => api.set({ objects: { 0: { colour: 1 } } })).toThrow(/colour/);
  });
});
