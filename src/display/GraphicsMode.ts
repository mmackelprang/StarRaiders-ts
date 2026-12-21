/**
 * Classic or modern graphics, remembered between visits.
 */

export type GraphicsMode = 'classic' | 'modern';

const STORAGE_KEY = 'star-raiders-graphics';

/** The saved choice. Classic on the first visit, and when storage cannot be read */
export function loadGraphicsMode(): GraphicsMode {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'modern' ? 'modern' : 'classic';
  } catch {
    return 'classic';
  }
}

export function saveGraphicsMode(mode: GraphicsMode): void {
  try {
    localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    // Storage is blocked or full: the choice lasts until the page is closed
  }
}
