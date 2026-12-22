/**
 * Galactic Chart (GC) renderer — 16×8 sector grid with 3-row status panel.
 *
 * Asm reference: DRAWGC at lines 8595-8642, GCTXTTAB at lines 10718-10785.
 *
 * Display layout, in scan lines below the title bar. As in the ROM's display list (asm
 * lines 2731-2748) the grid is GR2 text, 16 lines tall, and the panel GR1 text, 8 lines tall:
 *   Lines   0-143: Sector grid (9 char rows: 1 border + 8 sector rows)
 *   Lines 160-183: GC panel (3 char rows: warp energy, targets, star date)
 *
 * Each sector is one custom charset character showing its contents:
 *   Empty → bordered cell, 1-2 Zylons → pattern, 3 Zylons → pattern,
 *   4 Zylons → pattern, Starbase → starbase symbol.
 *
 * Two dots that change colour at random mark our position and the chosen destination.
 */

import { GameState } from '../core/GameState';
import { CCS_COL2, CCS_COL3, CHARSET } from '../data/CharacterSet';
import { SECTORCHARTAB, GCTXTTAB, ROM } from '../data/PanelLayout';
import { PLSHAPOFFTAB, shapeLines } from '../data/ShapeMetadata';
import { PLSHAP1TAB } from '../data/ShapeTables';
import { PFCOLORTAB } from '../data/ColorTables';
import { atariColorToRGB } from './AtariPalette';
import { romCharBitmap } from '../data/RomCharset';
import { GC_COLUMNS, GC_ROWS } from '../constants';
import { ShapeType, ViewMode } from '../types';
import { renderShape } from './PlayerRenderer';
import { shimmer } from './Shimmer';

/** Grid layout constants */
const CHAR_W = 8;
const CHAR_H = 8;
const GRID_COLS = 20;  // 20 chars per row (border + 16 sectors + padding)
const GRID_ROWS = 9;   // 1 top border + 8 sector rows
const GRID_LINES_PER_DOT = 2; // GR2 characters are 16 lines tall
const PANEL_LINE = 160; // First line of the panel text
const PANEL_ROWS = 3;  // 3 panel text rows

/** Letter of a subsystem that works, is damaged or is destroyed: the top bits of its status byte */
const DAMAGE_COLORS = [0, CCS_COL2, CCS_COL3];

/**
 * A marker at column 0, row 0 of the 128x128 positions. The ROM's PLAYER column 61 is pixel 13,
 * and its row 63 the last line before the sectors, which start in scan line 64 (asm line 2731).
 */
const MARKER_LEFT = 13;
const MARKER_TOP = 15;
/** Shape cell 6, as the dots of the Long-Range Scan */
const MARKER_OFFSET = PLSHAPOFFTAB[ShapeType.PhotonTorpedo][6];
const MARKER_SHAPE = PLSHAP1TAB.slice(MARKER_OFFSET, MARKER_OFFSET + shapeLines(ShapeType.PhotonTorpedo, 6));

export class GalacticChartRenderer {
  /**
   * Render the Galactic Chart into the playfield + panel area.
   *
   * @param state Game state
   * @param imageData Target image buffer
   * @param pfYOffset Y offset where playfield area starts
   * @param background Atari color
   */
  render(state: GameState, imageData: ImageData, pfYOffset: number, background = PFCOLORTAB[9]): void {
    if (state.viewMode !== ViewMode.GalacticChart) return;

    // DLI colors for GC (uses same DLI color set as title/panel)
    const fgColors: [number, number, number][] = [
      atariColorToRGB(PFCOLORTAB[5]),  // PF0
      atariColorToRGB(PFCOLORTAB[6]),  // PF1
      atariColorToRGB(PFCOLORTAB[7]),  // PF2
      atariColorToRGB(PFCOLORTAB[8]),  // PF3
    ];
    const bgColor = atariColorToRGB(background);

    // Build the 20×9 character grid
    const grid = this.buildGrid(state);

    // Render sector grid (lines 0-143)
    this.renderCharGrid(grid, GRID_ROWS, fgColors, bgColor, imageData, pfYOffset);

    // Build GC panel text (3 rows × 20 chars)
    const panelBuf = this.buildPanel(state);

    // Render GC panel (lines 160-183) — uses ROM charset
    this.renderRomCharGrid(panelBuf, PANEL_ROWS, fgColors, bgColor, imageData, pfYOffset + PANEL_LINE);

    this.renderMarkers(state, imageData, pfYOffset);
  }

  /** Build the 20×9 character grid from galaxy map data */
  private buildGrid(state: GameState): number[] {
    const CCS_BORDERS = 24;   // BORDER S
    const CCS_BORDERW = 25;   // BORDER W
    const CCS_CORNERSW = 26;  // CORNER SW
    const CCS_SPC = 10;       // Space

    const buf = new Array<number>(GRID_COLS * GRID_ROWS).fill(CCS_SPC);

    // Top border row (row 0): 2 spaces + 16 border-south + NE corner + space
    // Asm: BORDERS at GCPFMEM+2..+17, CORNERSW at GCPFMEM+18
    for (let col = 2; col <= 17; col++) {
      buf[col] = CCS_BORDERS;
    }
    buf[18] = CCS_CORNERSW;

    // Sector rows (rows 1-8)
    for (let sRow = 0; sRow < GC_ROWS; sRow++) {
      const gridRow = sRow + 1;
      const rowStart = gridRow * GRID_COLS;

      // 16 sector characters at columns 2-17
      for (let sCol = 0; sCol < GC_COLUMNS; sCol++) {
        const sector = sRow * GC_COLUMNS + sCol;
        const sectorVal = state.chartMap[sector];

        // Map sector type to character
        let charIdx: number;
        if (sectorVal >= 0x80) {
          // Starbase (high bit set in some representations)
          charIdx = SECTORCHARTAB[5];
        } else if (sectorVal <= 5) {
          charIdx = SECTORCHARTAB[sectorVal];
        } else {
          charIdx = SECTORCHARTAB[0]; // Empty
        }

        buf[rowStart + 2 + sCol] = charIdx;
      }

      // Right border at column 18
      buf[rowStart + 18] = CCS_BORDERW;
    }

    return buf;
  }

  /** Build GC panel text from GCTXTTAB template with live values */
  private buildPanel(state: GameState): number[] {
    const buf = [...GCTXTTAB];
    const write = (index: number, digits: string, color = 0) => {
      for (const [i, digit] of [...digits].entries()) buf[index + i] = color | (ROM['0'] + Number(digit));
    };

    write(12, String(state.chartEnergy).padStart(3, '0')); // The text has a 0 behind it: units of 10
    write(28, String(state.chartTargets), CCS_COL2);
    state.subsystemDamage.forEach((damage, i) => { buf[33 + i] |= DAMAGE_COLORS[damage]; });

    const date = String(state.starDate).padStart(4, '0');
    write(50, date.slice(0, 2), CCS_COL3);
    write(53, date.slice(2), CCS_COL3);
    return buf;
  }

  /** Dots of PLAYER3 and PLAYER4 (asm lines 7551-7578 and 3681-3689) */
  private renderMarkers(state: GameState, imageData: ImageData, pfYOffset: number): void {
    const markers = [
      [state.warpDepartureColumn, state.warpDepartureRow],
      [state.warpArrivalColumn, state.warpArrivalRow],
    ];
    markers.forEach(([column, row], i) => {
      const shape = { left: MARKER_LEFT + column, top: MARKER_TOP + row, bytes: MARKER_SHAPE };
      // Display only. The bright half of the colours, to be seen on any background
      const color = Math.floor(shimmer(state.count256 * 2 + i) * 256) | 0x08;
      renderShape(shape, color, imageData, pfYOffset);
    });
  }

  /** Render a double-height character grid using custom charset into the image data */
  private renderCharGrid(
    charBuf: number[],
    rows: number,
    fgColors: [number, number, number][],
    bgColor: [number, number, number],
    imageData: ImageData,
    yOffset: number,
  ): void {
    const data = imageData.data;
    const imgWidth = imageData.width;
    const cols = 20; // chars per row

    for (let charRow = 0; charRow < rows; charRow++) {
      for (let charCol = 0; charCol < cols; charCol++) {
        const entry = charBuf[charRow * cols + charCol];

        // Extract color modifier and character index
        const colorMod = (entry >> 6) & 3;
        const charIdx = entry & 0x3F;

        const charBitmap = CHARSET[charIdx];
        if (!charBitmap) continue;

        const [fgR, fgG, fgB] = fgColors[colorMod];

        const charLines = CHAR_H * GRID_LINES_PER_DOT;
        for (let line = 0; line < charLines; line++) {
          const byte = charBitmap[Math.floor(line / GRID_LINES_PER_DOT)];
          for (let bit = 0; bit < CHAR_W; bit++) {
            const pixCol = charCol * CHAR_W + bit;
            const pixRow = yOffset + charRow * charLines + line;

            if (pixCol >= imgWidth || pixRow >= imageData.height) continue;

            const idx = (pixRow * imgWidth + pixCol) * 4;

            if (byte & (0x80 >> bit)) {
              data[idx] = fgR;
              data[idx + 1] = fgG;
              data[idx + 2] = fgB;
            } else {
              data[idx] = bgColor[0];
              data[idx + 1] = bgColor[1];
              data[idx + 2] = bgColor[2];
            }
            data[idx + 3] = 255;
          }
        }
      }
    }
  }

  /**
   * Render a character grid using ROM charset (for GC panel text).
   * Atari internal codes are converted to ASCII by adding 0x20.
   */
  private renderRomCharGrid(
    charBuf: number[],
    rows: number,
    fgColors: [number, number, number][],
    bgColor: [number, number, number],
    imageData: ImageData,
    yOffset: number,
  ): void {
    const data = imageData.data;
    const imgWidth = imageData.width;
    const cols = 20;

    for (let charRow = 0; charRow < rows; charRow++) {
      for (let charCol = 0; charCol < cols; charCol++) {
        const entry = charBuf[charRow * cols + charCol];

        const colorMod = (entry >> 6) & 3;
        const internalCode = entry & 0x3F;

        // Convert Atari internal code → ASCII (internal + 0x20)
        const asciiCode = internalCode + 0x20;
        const charBitmap = romCharBitmap(asciiCode);

        const [fgR, fgG, fgB] = fgColors[colorMod];

        for (let line = 0; line < CHAR_H; line++) {
          const byte = charBitmap[line];
          for (let bit = 0; bit < CHAR_W; bit++) {
            const pixCol = charCol * CHAR_W + bit;
            const pixRow = yOffset + charRow * CHAR_H + line;

            if (pixCol >= imgWidth || pixRow >= imageData.height) continue;

            const idx = (pixRow * imgWidth + pixCol) * 4;

            if (byte & (0x80 >> bit)) {
              data[idx] = fgR;
              data[idx + 1] = fgG;
              data[idx + 2] = fgB;
            } else {
              data[idx] = bgColor[0];
              data[idx + 1] = bgColor[1];
              data[idx + 2] = bgColor[2];
            }
            data[idx + 3] = 255;
          }
        }
      }
    }
  }
}
