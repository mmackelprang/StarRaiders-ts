import { describe, expect, it } from 'vitest';
import { controlSections, DESCRIPTIONS, keyCaps } from '../../src/guide/Controls';
import { helpGroups } from '../../src/input/KeyBindings';

describe('guide controls', () => {
  it('describes every action of the key list, so the guide cannot fall behind it', () => {
    const actions = helpGroups('title', true).flatMap(g => g.lines.map(l => l.action));
    const missing = actions.filter(a => !(a in DESCRIPTIONS));
    expect(missing).toEqual([]);
  });

  it('has a row for every line of the help, with keys and words', () => {
    const lines = helpGroups('title', true).flatMap(g => g.lines).length;
    const rows = controlSections().flatMap(s => s.rows);
    expect(rows).toHaveLength(lines);
    for (const row of rows) {
      expect(row.keys.length).toBeGreaterThan(0);
      expect(row.description.length).toBeGreaterThan(0);
    }
  });

  it('names the sections in plain words, start first and gamepad last', () => {
    const titles = controlSections().map(s => s.title);
    expect(titles[0]).toBe('Getting started');
    expect(titles).toContain('Flying');
    expect(titles[titles.length - 1]).toBe('Gamepad');
  });

  it('keeps gamepad buttons out of the keyboard sections', () => {
    const [start, ...rest] = controlSections();
    const pad = rest[rest.length - 1];
    expect(start.rows.flatMap(r => r.keys)).not.toContain('D-pad');
    expect(pad.rows.map(r => r.description)).toContain(DESCRIPTIONS.START);
    expect(pad.rows.map(r => r.description)).toContain(DESCRIPTIONS.FIRE);
  });

  it('shows Space as the fire key', () => {
    const fire = controlSections().flatMap(s => s.rows).find(r => r.description.startsWith('Fire'));
    expect(fire?.keys).toEqual(['Space']);
  });

  it('turns key labels into key caps', () => {
    expect(keyCaps('ARROWS IJKN')).toEqual(['Arrow keys', 'I', 'J', 'K', 'N']);
    expect(keyCaps('LEFT RIGHT J K')).toEqual(['←', '→', 'J', 'K']);
    expect(keyCaps('SPACE ENTER')).toEqual(['Space', 'Enter']);
    expect(keyCaps('F1 ?')).toEqual(['F1', '?']);
    expect(keyCaps('ESC')).toEqual(['Esc']);
    expect(keyCaps('0-9')).toEqual(['0–9']);
    expect(keyCaps('STICK D-PAD')).toEqual(['Left stick', 'D-pad']);
    expect(keyCaps('PAD A B')).toEqual(['A', 'B']);
  });

  it('keeps the hidden god mode out of the guide', () => {
    const text = JSON.stringify(controlSections()).toLowerCase();
    expect(text).not.toContain('god');
    expect(text).not.toContain('xxxxx');
  });
});
