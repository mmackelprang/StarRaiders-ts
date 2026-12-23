/**
 * Development-only control panel for the UAT suite (uat/) and for live
 * exploration. Installed as window.__uat when the page URL contains ?uat.
 * The guarded call in main.ts keeps it out of every build: only the dev server
 * defines __UAT_HOOK__ as true (vite.config.ts).
 */

import { GameState } from '../core/GameState';
import { PacerHost } from '../core/Pacer';
import { TITLE_PHRASES } from '../data/PhraseTable';
import { titleText } from '../display/TitleLineRenderer';
import { seedRandom, signedToVel } from '../math/FixedPoint';
import { coordFromSigned, coordToSigned } from '../math/PositionVector';
import { NUM_PLAYER_OBJECTS } from '../constants';
import { ViewMode } from '../types';

/** What main.ts hands over */
export interface UatTarget {
  state: GameState;
  clock: { start(onTick: () => void, onFrame: (alpha: number) => void): void; stop(): void };
  onTick: () => void;
  onFrame: (alpha: number) => void;
  pacerHost: PacerHost;
  /** Play up to the end of the next game step, or one frame while the game stands still */
  advance: () => void;
  /** Draw the state after the last step */
  draw: () => void;
  /** Which screen is showing, e.g. 'title' or 'playing' */
  screen: () => string;
  /** The graphics in use: 'classic' or 'modern' */
  graphics: () => string;
}

export interface UatHost {
  location: { search: string };
  __uat?: UatApi;
}

/** Shape type numbers in words, in ShapeType order */
const KINDS = [
  'torpedo', 'zylon fighter', 'starbase right', 'starbase center', 'starbase left',
  'transfer vessel', 'meteor', 'zylon cruiser', 'zylon basestar', 'warp marker',
];

const VIEWS: Record<number, string> = {
  [ViewMode.Front]: 'front',
  [ViewMode.Aft]: 'aft',
  [ViewMode.LongRangeScan]: 'scan',
  [ViewMode.GalacticChart]: 'chart',
};

const WARP_STATES: Record<number, string> = { 0: 'off', 0x7F: 'engaged', 0xFF: 'hyperspace' };

const hex = (byte: number) => byte.toString(16).padStart(2, '0');

/** What the title bar says; null for nothing, also for the blank parts of a message */
function messageText(s: GameState): string | null {
  if (!s.isPaused && s.titlePhrase !== 0xFF && !(s.titlePhrase in TITLE_PHRASES)) {
    return `(no text for phrase $${hex(s.titlePhrase)})`;
  }
  return titleText(s) || null;
}

/** PLAYER slots 0-4: Zylon ships, Zylon torpedo or starbase, our torpedoes */
function describeObject(s: GameState, i: number) {
  const kind = KINDS[s.shapeType[i]] ?? `unknown shape ${s.shapeType[i]}`;
  const z = coordToSigned(s.getZ(i));
  const isOurTorpedo = i >= 3 && kind === 'torpedo';
  return {
    kind,
    active: isOurTorpedo ? s.torpedoLife[i - 3] > 0 : s.obj.zHi[i] !== 0 || s.obj.zLo[i] !== 0,
    x: coordToSigned(s.getX(i)),
    y: coordToSigned(s.getY(i)),
    z,
    /** Position in the 160x96 space view, -1 when not in view */
    column: s.pixelColumn[i],
    row: s.pixelRow[i],
  };
}

function takeSnapshot({ state: s, screen, graphics }: UatTarget) {
  const energyDigits = hex(s.energyHi) + hex(s.energyLo);
  const chart = Array.from(s.galaxyMap);
  const missionResult = (s as { missionResult?: { reason: string } | null }).missionResult;
  return {
    screen: screen(),
    graphics: graphics(),
    /** Changes every game step; stands still while paused */
    tick: s.count256,
    level: s.missionLevel as number,
    view: VIEWS[s.viewMode] ?? `unknown view ${s.viewMode}`,
    paused: s.isPaused,
    over: s.isGameOver,
    godMode: s.godMode,
    /** Why the mission ended; null while the game does not record a reason */
    result: missionResult?.reason ?? null,
    message: messageText(s),
    speed: (s.velocityHi << 8) | s.velocityLo,
    targetSpeed: s.newVelocity,
    /** Null when the digits are not decimal: see energyDigits */
    energy: /^\d{4}$/.test(energyDigits) ? Number(energyDigits) : null,
    energyDigits,
    shieldsOn: s.shieldsColor !== 0,
    computerOn: s.drainAttComp !== 0,
    trackingOn: s.isTrackCompOn,
    damage: Array.from(s.subsystemDamage),
    kills: s.killCount,
    score: s.score,
    exploding: s.explLife > 0,
    /** The side the next torpedo leaves from */
    nextBarrel: s.barrelNr === 1 ? 'right' : 'left',
    sector: s.currentSector,
    /** 128 sectors: 0 empty, 1-4 Zylons, 5 starbase */
    chart,
    zylonsLeft: chart.reduce((sum, v) => sum + (v >= 1 && v <= 4 ? v : 0), 0),
    starbases: chart.filter(v => v === 5 || v >= 0x80).length,
    warp: WARP_STATES[s.warpState] ?? `unknown warp state ${s.warpState}`,
    warpEnergy: s.warpEnergy * 10,
    warpMarker: { column: s.warpArrivalColumn, row: s.warpArrivalRow },
    docking: s.dockState as number,
    inStarbaseSector: s.isStarbaseSector,
    objects: Array.from({ length: NUM_PLAYER_OBJECTS }, (_, i) => describeObject(s, i)),
  };
}

export type UatSnapshot = ReturnType<typeof takeSnapshot>;

type Fields = Record<string, unknown>;

function checkNumber(name: string, value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    throw new Error(`set: ${name} needs a whole number, got ${String(value)}`);
  }
  return value;
}

function setObject(s: GameState, i: number, fields: Fields): void {
  if (!(i >= 0 && i < NUM_PLAYER_OBJECTS)) throw new Error(`set: no object ${i}`);
  for (const [name, value] of Object.entries(fields)) {
    if (name === 'kind') {
      const shape = KINDS.indexOf(String(value));
      if (shape < 0) throw new Error(`set: unknown kind ${String(value)}`);
      s.shapeType[i] = shape;
      continue;
    }
    const n = checkNumber(name, value);
    switch (name) {
      case 'x': s.setX(i, coordFromSigned(n)); break;
      case 'y': s.setY(i, coordFromSigned(n)); break;
      case 'z': s.setZ(i, coordFromSigned(n)); break;
      case 'vx': s.obj.xVel[i] = signedToVel(n); break;
      case 'vy': s.obj.yVel[i] = signedToVel(n); break;
      case 'vz': s.obj.zVel[i] = signedToVel(n); break;
      default: throw new Error(`set: unknown object field ${name}`);
    }
  }
}

/** Unknown names throw, so that a renamed field breaks a journey instead of weakening it */
function setState(s: GameState, partial: Fields): void {
  const fields = s as unknown as Fields;
  for (const [name, value] of Object.entries(partial)) {
    if (name === 'objects') {
      for (const [i, object] of Object.entries(value as Record<string, Fields>)) {
        setObject(s, Number(i), object);
      }
      continue;
    }
    const current = Object.prototype.hasOwnProperty.call(fields, name) ? fields[name] : undefined;
    if (current instanceof Uint8Array || current instanceof Int8Array || Array.isArray(current)) {
      for (const [i, entry] of Object.entries(value as Fields)) {
        if (!(Number(i) in current)) throw new Error(`set: ${name} has no entry ${i}`);
        current[Number(i)] = checkNumber(`${name}[${i}]`, entry);
      }
    } else if (typeof current === 'number') {
      fields[name] = checkNumber(name, value);
    } else if (typeof current === 'boolean' && typeof value === 'boolean') {
      fields[name] = value;
    } else {
      throw new Error(`set: cannot set ${name} to ${String(value)}`);
    }
  }
}

function createApi(target: UatTarget) {
  let frozen = false;
  return {
    /** The game in plain values, safe to pass out of the page */
    snapshot: () => takeSnapshot(target),
    /** Seed the game's randomness with a whole number. Takes effect from the next random number */
    seed: (n: number) => seedRandom(n),
    /** Stop or restart the game's own clock */
    freeze(on: boolean): void {
      if (on === frozen) return;
      frozen = on;
      if (on) target.clock.stop();
      else target.clock.start(target.onTick, target.onFrame);
    },
    /**
     * Run whole game steps, then draw the last one. A step takes 1 to 5 frames, see frames().
     * On the title screen and while paused there are no steps, so this counts frames there
     */
    step(count: number): void {
      if (!frozen) throw new Error('step: call freeze(true) first');
      for (let n = 0; n < count; n++) target.advance();
      target.draw();
    },
    /** Frames of 1/60 second since the page was loaded, without the title screen */
    frames: () => target.state.frame,
    /** Have a function called after every frame, also those within a step */
    everyFrame(listener: () => void): void {
      const { blank } = target.pacerHost;
      target.pacerHost.blank = () => { blank(); listener(); };
    },
    /** Arrange a situation. Never use it for the behaviour under test */
    set: (partial: Fields) => setState(target.state, partial),
  };
}

export type UatApi = ReturnType<typeof createApi>;

export function installUatHook(
  target: UatTarget,
  host: UatHost = window as unknown as UatHost,
): void {
  if (!new URLSearchParams(host.location.search).has('uat')) return;
  host.__uat = createApi(target);
}
