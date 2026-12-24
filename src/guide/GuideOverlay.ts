/**
 * The player guide over the game: a "How to play" button opens guide.html in a frame on the
 * game page, so that a mission waits paused and goes on where it was. Esc or the guide's own
 * button closes it again.
 */

/** What the guide in the frame sends to close itself */
export const CLOSE_GUIDE = 'star-raiders:close-guide';

export interface GuideMoment {
  isTitle: boolean;
  isGameOver: boolean;
  isPaused: boolean;
  isHelpOpen: boolean;
}

/** The button stays off the view while the player flies; it shows wherever the game waits */
export function showsGuideButton(m: GuideMoment): boolean {
  return m.isTitle || m.isGameOver || m.isPaused || m.isHelpOpen;
}

export interface GuideHooks {
  onOpen(): void;
  onClose(): void;
}

export class GuideOverlay {
  isOpen = false;
  private readonly button: HTMLButtonElement;
  private readonly panel: HTMLDivElement;
  private frame: HTMLIFrameElement | null = null;

  constructor(private readonly hooks: GuideHooks) {
    this.button = document.createElement('button');
    this.button.id = 'guide-button';
    this.button.type = 'button';
    this.button.textContent = 'How to play';
    // Never keeps the focus: Space and Enter belong to the game
    this.button.tabIndex = -1;
    this.button.addEventListener('mousedown', e => e.preventDefault());
    this.button.addEventListener('click', () => this.open());

    this.panel = document.createElement('div');
    this.panel.id = 'guide-panel';
    this.panel.hidden = true;
    this.panel.setAttribute('role', 'dialog');
    this.panel.setAttribute('aria-modal', 'true');
    this.panel.setAttribute('aria-label', 'How to play');
    document.body.append(this.button, this.panel);

    window.addEventListener('message', e => {
      if (e.origin === location.origin && e.source === this.frame?.contentWindow && e.data === CLOSE_GUIDE) this.close();
    });
    // Before the game's own listeners: while the guide is open no key reaches the game, and Esc
    // closes the guide instead of ending the mission
    const keep = (e: KeyboardEvent) => {
      if (!this.isOpen) return;
      e.stopImmediatePropagation();
      if (e.type === 'keydown' && e.code === 'Escape') this.close();
    };
    window.addEventListener('keydown', keep, true);
    window.addEventListener('keyup', keep, true);
  }

  open(): void {
    if (this.isOpen) return;
    if (!this.frame) {
      this.frame = document.createElement('iframe');
      this.frame.title = 'How to play';
      this.frame.src = 'guide.html';
      this.frame.addEventListener('load', () => { if (this.isOpen) this.frame?.contentWindow?.focus(); });
      this.panel.append(this.frame);
    }
    this.isOpen = true;
    this.panel.hidden = false;
    this.button.hidden = true;
    this.frame.contentWindow?.focus();
    this.hooks.onOpen();
  }

  close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    // The frame keeps the focus otherwise, and with it the keys
    (document.activeElement as HTMLElement | null)?.blur();
    this.panel.hidden = true;
    window.focus();
    this.hooks.onClose();
  }

  /** Called every display refresh; touches the page only on a change */
  showButton(show: boolean): void {
    const hidden = !show || this.isOpen;
    if (this.button.hidden !== hidden) this.button.hidden = hidden;
  }
}
