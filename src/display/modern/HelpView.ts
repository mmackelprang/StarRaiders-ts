/**
 * Help overlay of modern graphics, with the same content as the classic one (helpGroups).
 *
 * During a mission it stands in two see-through panels at the sides, which leave free what a
 * player looks at: the crosshairs, the Attack Computer and the bars. On the Galactic Chart it
 * stands in the empty strip at the bottom, so that every sector can be seen. The title screen shows all keys in two wide panels, the end screen its few
 * keys in one below the rank.
 */

import { PF_WIDTH, PF_Y_OFFSET, PIXEL_ASPECT, SCREEN_HEIGHT } from '../../constants';
import { chartHelp, HelpGroup, HelpLine, HelpScreen, helpGroups } from '../../input/KeyBindings';
import { BLACK, COLORS, css, mix, roundRect, RGB } from './Paint';
import { drawText, textWidth, TextStyle } from './Text';

/** Sizes in scan lines, except where they say columns */
interface PanelStyle {
  text: number;
  row: number;
  /** Extra space above a heading */
  groupGap: number;
  isLong: boolean;
}

export interface HelpPanel extends PanelStyle {
  groups: HelpGroup[];
  /** Column and scan line of the top left corner */
  left: number;
  top: number;
  /** In columns */
  width: number;
  height: number;
}

const PADDING = 5.5;
const PANEL_COLOR: RGB = mix(COLORS.bar, BLACK, 0.55);
/** Dark enough to read on a red alert, clear enough to see a ship behind it */
const OPACITY = 0.7;
const KEY_GAP = 3; // Columns
const HEADINGS: Partial<Record<HelpGroup['name'], string>> = { START: 'TITLE SCREEN' };

const MISSION: PanelStyle = { text: 4.4, row: 8.6, groupGap: 4, isLong: false };
const TITLE: PanelStyle = { text: 5, row: 10.4, groupGap: 6, isLong: true };
const END: PanelStyle = { text: 4.6, row: 9, groupGap: 0, isLong: false };
/** Widths of the panels in columns: left and right, or the only one */
const WIDTHS = { mission: [33, 48], title: [72, 72], end: [48] } as const;

function height({ groups, row, groupGap }: PanelStyle & { groups: HelpGroup[] }, hasHeadings = true): number {
  const rows = groups.reduce((sum, g) => sum + g.lines.length + (hasHeadings ? 1 : 0), 0);
  return rows * row + (groups.length - 1) * groupGap + 2 * PADDING;
}

/** Where the help shows what */
export function helpPanels(screen: HelpScreen, hasGamepad: boolean): HelpPanel[] {
  const groups = helpGroups(screen, hasGamepad);
  if (screen === 'end') {
    const lines = groups.flatMap(g => g.lines);
    const panel = { ...END, groups: [{ name: 'GAME', lines }] as HelpGroup[] };
    const size = height(panel, false);
    const [width] = WIDTHS.end;
    return [{ ...panel, width, left: (PF_WIDTH - width) / 2, top: 205 - size, height: size }];
  }
  const sideOf = (name: HelpGroup['name']) =>
    (screen === 'title' ? ['START', 'FLIGHT', 'GAMEPAD'] : ['VIEWS', 'SYSTEMS']).includes(name);
  const style = screen === 'title' ? TITLE : MISSION;
  const panels = [true, false].map(isLeft => {
    const panel = { ...style, groups: groups.filter(g => sideOf(g.name) === isLeft) };
    const width = WIDTHS[screen][isLeft ? 0 : 1];
    const margin = screen === 'title' ? 6 : 2;
    return {
      ...panel,
      width,
      left: isLeft ? margin : PF_WIDTH - margin - width,
      top: PF_Y_OFFSET + 4,
      height: height(panel),
    };
  });
  if (screen !== 'title') return panels;
  const top = (SCREEN_HEIGHT - Math.max(...panels.map(p => p.height))) / 2;
  return panels.map(panel => ({ ...panel, top }));
}

/** Draw the help over a finished picture */
export function drawHelp(ctx: CanvasRenderingContext2D, screen: HelpScreen, hasGamepad: boolean): void {
  for (const panel of helpPanels(screen, hasGamepad)) drawPanel(ctx, panel, screen !== 'end');
}

/** The strip below the values of the Galactic Chart, in columns and scan lines */
export const CHART_PANEL = { left: 2, top: 204.5, width: 156, height: 18 };
const CHART_TEXT = { size: 4.2, row: 7.6, padding: 3, keyGap: 1.4, minimumGap: 3 };

/** Draw the help over the finished picture of the Galactic Chart: two rows of keys */
export function drawChartHelp(ctx: CanvasRenderingContext2D, hasGamepad: boolean): void {
  const { left, top, width, height } = CHART_PANEL;
  const { row, padding, keyGap, minimumGap } = CHART_TEXT;
  drawBackground(ctx, CHART_PANEL);

  const lines = chartHelp(hasGamepad);
  const keyStyle = (size: number): TextStyle => ({ size, color: COLORS.orange, weight: 700 });
  const actionStyle = (size: number): TextStyle => ({ size, color: COLORS.light });
  const widthOf = (l: HelpLine, size: number) =>
    textWidth(ctx, keysOf(l), keyStyle(size)) + keyGap + textWidth(ctx, l.action, actionStyle(size));
  const sum = (entries: HelpLine[], size: number) => entries.reduce((all, l) => all + widthOf(l, size) + minimumGap, -minimumGap);

  // Divide the keys where the longer row is shortest. A wide font is drawn smaller
  const room = width - 2 * padding;
  const longer = (at: number) => Math.max(sum(lines.slice(0, at), CHART_TEXT.size), sum(lines.slice(at), CHART_TEXT.size));
  const middle = lines.map((_, i) => i).slice(1).reduce((best, i) => (longer(i) < longer(best) ? i : best));
  const size = CHART_TEXT.size * Math.min(1, room / longer(middle));
  [lines.slice(0, middle), lines.slice(middle)].forEach((entries, i) => {
    const gap = minimumGap + (room - sum(entries, size)) / (entries.length - 1);
    const y = top + height / 2 + (i - 0.5) * row;
    let x = left + padding;
    for (const l of entries) {
      drawText(ctx, keysOf(l), x, y, keyStyle(size));
      drawText(ctx, l.action, x + textWidth(ctx, keysOf(l), keyStyle(size)) + keyGap, y, actionStyle(size));
      x += widthOf(l, size) + gap;
    }
  });
}

function drawBackground(ctx: CanvasRenderingContext2D, { left, top, width, height }: Pick<HelpPanel, 'left' | 'top' | 'width' | 'height'>): void {
  ctx.beginPath();
  roundRect(ctx, left * PIXEL_ASPECT, top, width * PIXEL_ASPECT, height, 3.5);
  ctx.fillStyle = css(PANEL_COLOR, OPACITY);
  ctx.fill();
  ctx.lineWidth = 0.4;
  ctx.strokeStyle = css(COLORS.mint, 0.35);
  ctx.stroke();
}

/** Names of keys, set a little further apart than words */
export const keysOf = ({ keyLabel }: HelpLine) => keyLabel.split(' ').join('  ');

function drawPanel(ctx: CanvasRenderingContext2D, panel: HelpPanel, hasHeadings: boolean): void {
  const { groups, left, top, width, text, row, groupGap, isLong } = panel;
  drawBackground(ctx, panel);

  const inside = PADDING / PIXEL_ASPECT;
  const keyStyle: TextStyle = { size: text, color: COLORS.orange, weight: 700 };
  const keyWidth = (lines: HelpLine[]) => Math.max(...lines.map(l => textWidth(ctx, keysOf(l), keyStyle)));
  const textOf = ({ action, longAction }: HelpLine) => (isLong ? longAction ?? action : action);
  // What the keys do stands in one line below each other: in the whole panel if there is room, or else in a group
  const all = groups.flatMap(g => g.lines);
  const actionWidth = Math.max(...all.map(l => textWidth(ctx, textOf(l), { size: text, color: COLORS.light })));
  const fits = keyWidth(all) + KEY_GAP + actionWidth <= width - 2 * inside;
  let y = top + PADDING + row / 2;
  for (const { name, lines } of groups) {
    if (hasHeadings) {
      drawText(ctx, HEADINGS[name] ?? name, left + inside, y, { size: text * 0.85, color: COLORS.lightPink, weight: 700, spacing: 0.12 });
      y += row;
    }
    const indent = inside + keyWidth(fits ? all : lines) + KEY_GAP;
    for (const line of lines) {
      drawText(ctx, keysOf(line), left + inside, y, keyStyle);
      drawText(ctx, textOf(line), left + indent, y, { size: text, color: COLORS.light, maxWidth: width - inside - indent });
      y += row;
    }
    y += groupGap;
  }
}

/** Keys as key caps, and what they do behind them, together centred on a column */
export function drawKeyText(
  ctx: CanvasRenderingContext2D, [keys, text]: [keys: string[], text: string], column: number, y: number, size: number,
): void {
  const keyStyle: TextStyle = { size: size * 0.86, color: COLORS.orange, weight: 700, align: 'center' };
  const textStyle: TextStyle = { size, color: COLORS.light, spacing: 0.04 };
  const gap = size * 0.55;
  const capHeight = size * 2;
  const caps = keys.map(key => Math.max(capHeight, textWidth(ctx, key, keyStyle) * PIXEL_ASPECT + size * 1.5));
  const all = caps.reduce((sum, w) => sum + w + gap, gap) + textWidth(ctx, text, textStyle) * PIXEL_ASPECT;
  let x = column * PIXEL_ASPECT - all / 2;
  keys.forEach((key, i) => {
    ctx.beginPath();
    roundRect(ctx, x, y - capHeight / 2, caps[i], capHeight, size * 0.42);
    ctx.fillStyle = css(BLACK, 0.3);
    ctx.fill();
    ctx.lineWidth = 0.6;
    ctx.strokeStyle = css(COLORS.orange, 0.75);
    ctx.stroke();
    drawText(ctx, key, (x + caps[i] / 2) / PIXEL_ASPECT, y, keyStyle);
    x += caps[i] + gap;
  });
  drawText(ctx, text, (x + gap) / PIXEL_ASPECT, y, textStyle);
}
