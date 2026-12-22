/** Title screen, end screen and pause. In play they cover the space view only as far as they must */

import { PF_CENTER_X, PF_WIDTH, PF_Y_OFFSET, PIXEL_ASPECT, SCREEN_HEIGHT } from '../../constants';
import { MissionResult } from '../../types';
import { endScreenTexts } from '../EndScreenRenderer';
import { LEVEL_NAMES, TITLE_TEXTS, TitleScreen } from '../TitleScreen';
import { fillBar } from './Bars';
import { CHART_STRIP } from './ChartView';
import { drawKeyText } from './HelpView';
import { BLACK, COLORS, css, mix, pulse, roundRect } from './Paint';
import { drawText, textWidth, TextStyle } from './Text';

const MIDDLE = PF_CENTER_X;
const centered = { align: 'center', maxWidth: PF_WIDTH - 12 } as const;

/** Background of the title screen, also behind its help */
export function fillTitle(ctx: CanvasRenderingContext2D): void {
  fillBar(ctx, 0, SCREEN_HEIGHT, COLORS.bar);
}

export function drawTitleScreen(ctx: CanvasRenderingContext2D, { level, step, graphics }: TitleScreen): void {
  fillTitle(ctx);
  drawText(ctx, TITLE_TEXTS.name, MIDDLE, 40, { ...centered, size: 19, color: COLORS.orange, weight: 700, spacing: 0.04 });
  drawText(ctx, TITLE_TEXTS.subtitle, MIDDLE, 62, { ...centered, size: 6, color: COLORS.pink, spacing: 0.32 });
  drawText(ctx, TITLE_TEXTS.author, MIDDLE, 73, { ...centered, size: 5.2, color: COLORS.lightPink, spacing: 0.12 });

  drawText(ctx, TITLE_TEXTS.level, MIDDLE, 92, { ...centered, size: 5.2, color: COLORS.mint, spacing: 0.12 });
  const levelColor = mix(COLORS.orange, COLORS.pink, pulse(step, 60));
  drawText(ctx, LEVEL_NAMES[level], MIDDLE, 107, { ...centered, size: 10, color: levelColor, weight: 700, spacing: 0.03 });
  drawArrows(ctx, 107);
  LEVEL_NAMES.forEach((_, i) => {
    ctx.fillStyle = css(COLORS.mint, i === level ? 1 : 0.3);
    ctx.beginPath();
    ctx.arc(MIDDLE * PIXEL_ASPECT + (i - 1.5) * 7, 121, 1.4, 0, Math.PI * 2);
    ctx.fill();
  });

  drawKeyText(ctx, [['SPACE'], 'START'], MIDDLE, 145, 6.2);
  drawKeyText(ctx, [['V'], `${TITLE_TEXTS.graphics}: ${graphics.toUpperCase()}`], MIDDLE, 161, 5.2);
  drawKeyText(ctx, [['?', 'F1'], 'HELP'], MIDDLE, 175, 5.2);

  const credits: TextStyle = { ...centered, size: 4.4, color: mix(COLORS.bar, COLORS.mint, 0.75), spacing: 0.06 };
  drawText(ctx, TITLE_TEXTS.credits.join('   ·   '), MIDDLE, 207, credits);
}

/** Left and right of the mission level */
function drawArrows(ctx: CanvasRenderingContext2D, y: number): void {
  ctx.strokeStyle = css(COLORS.mint);
  ctx.lineWidth = 1.4;
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const side of [-1, 1]) {
    const x = MIDDLE * PIXEL_ASPECT + side * 58;
    ctx.beginPath();
    ctx.moveTo(x - side * 3.5, y - 5);
    ctx.lineTo(x, y);
    ctx.lineTo(x - side * 3.5, y + 5);
    ctx.stroke();
  }
}

/** Outcome and rank, over the star field */
export function drawEndScreen(ctx: CanvasRenderingContext2D, result: MissionResult, canContinue: boolean): void {
  const { outcome, rankIntro, rank, rankClass } = endScreenTexts(result);
  drawText(ctx, outcome.join(' '), MIDDLE, PF_Y_OFFSET + 40, {
    ...centered, size: 11, color: COLORS.orange, weight: 700, spacing: 0.03,
  });
  drawText(ctx, rankIntro, MIDDLE, PF_Y_OFFSET + 71, { ...centered, size: 5.2, color: COLORS.pink, spacing: 0.12 });
  drawText(ctx, rank, MIDDLE, PF_Y_OFFSET + 88, { ...centered, size: 12.5, color: COLORS.lightPink, weight: 700, spacing: 0.02 });
  drawText(ctx, rankClass, MIDDLE, PF_Y_OFFSET + 106, { ...centered, size: 7, color: COLORS.pink, spacing: 0.06 });
  if (canContinue) drawKeyText(ctx, [['SPACE'], 'CONTINUE'], MIDDLE, PF_Y_OFFSET + 130, 6);
}

/**
 * Over a view that may show anything, so the word brings its own background. The Galactic Chart
 * stays as it is, and the word stands above it: a pause is a good time to plan
 */
export function drawPause(ctx: CanvasRenderingContext2D, isChart: boolean): void {
  if (!isChart) {
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(0, PF_Y_OFFSET, PF_WIDTH * PIXEL_ASPECT, SCREEN_HEIGHT - 2 * PF_Y_OFFSET);
  }
  const [y, size] = isChart ? [CHART_STRIP, 6.2] : [SCREEN_HEIGHT / 2, 11];
  const style: TextStyle = { size, color: COLORS.orange, weight: 700, align: 'center', spacing: 0.12 };
  const height = size * 2.1;
  const width = textWidth(ctx, 'PAUSED', style) * PIXEL_ASPECT + size * 2.4;
  ctx.fillStyle = css(mix(COLORS.bar, BLACK, 0.35), 0.85);
  ctx.beginPath();
  roundRect(ctx, MIDDLE * PIXEL_ASPECT - width / 2, y - height / 2, width, height, size * 0.36);
  ctx.fill();
  drawText(ctx, 'PAUSED', MIDDLE, y, style);
}
