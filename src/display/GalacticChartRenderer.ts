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
 * The current sector is highlighted by flashing or different color.
 */

import { GameState } from '../core/GameState';
import { CHARSET } from '../data/CharacterSet';
import { SECTORCHARTAB, GCTXTTAB } from '../data/PanelLayout';
import { PFCOLORTAB } from '../data/ColorTables';
import { atariColorToRGB } from './AtariPalette';
import { romCharBitmap } from '../data/RomCharset';
import { GC_COLUMNS, GC_ROWS } from '../constants';
import { ViewMode } from '../types';

/** Grid layout constants */
const CHAR_W = 8;
const CHAR_H = 8;
const GRID_COLS = 20;  // 20 chars per row (border + 16 sectors + padding)
const GRID_ROWS = 9;   // 1 top border + 8 sector rows
const GRID_LINES_PER_DOT = 2; // GR2 characters are 16 lines tall
const PANEL_LINE = 160; // First line of the panel text
const PANEL_ROWS = 3;  // 3 panel text rows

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
        const sectorVal = state.galaxyMap[sector];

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

        // Highlight current sector with color modifier
        const currentSectorRow = Math.floor(state.currentSector / GC_COLUMNS);
        const currentSectorCol = state.currentSector % GC_COLUMNS;
        if (sRow === currentSectorRow && sCol === currentSectorCol) {
          // Flash current sector using different color register (COL2)
          charIdx = charIdx | ((state.count8 < 4) ? 0x80 : 0x00);
        }

        buf[rowStart + 2 + sCol] = charIdx;
      }

      // Right border at column 18
      buf[rowStart + 18] = CCS_BORDERW;
    }

    return buf;
  }

  /** Build GC panel text from GCTXTTAB template with live values */
  private buildPanel(_state: GameState): number[] {
    const buf = [...GCTXTTAB];

    // Update warp energy display (row 1, chars 13-15)
    // For now, show "  0" (default) — will be updated in Phase 8

    // Update star date (row 3, chars 10-14)
    // Star date format: XX.XX
    // For now, show "00.00" (default) — will be updated in Phase 5

    return buf;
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
