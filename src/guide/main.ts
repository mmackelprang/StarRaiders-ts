/**
 * The player guide (guide.html): fills in the controls from the key list. Opened over the game
 * (GuideOverlay), its buttons and Esc go back to the game instead of loading it anew.
 */

import './guide.css';
import { controlSections } from './Controls';
import { CLOSE_GUIDE } from './GuideOverlay';

const isOverGame = window.parent !== window;
if (isOverGame) {
  const back = () => window.parent.postMessage(CLOSE_GUIDE, location.origin);
  for (const link of document.querySelectorAll<HTMLAnchorElement>('a.play')) {
    link.textContent = 'Back to the game';
    link.addEventListener('click', e => { e.preventDefault(); back(); });
  }
  window.addEventListener('keydown', e => { if (e.code === 'Escape') back(); });
}
// Other sites open beside the game, never in its place
for (const link of document.querySelectorAll<HTMLAnchorElement>('a[href^="http"]')) {
  link.target = '_blank';
  link.rel = 'noopener';
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  return el;
}

const target = document.getElementById('controls-table');
if (target) {
  for (const section of controlSections()) {
    const table = element('table');
    table.className = 'controls';
    table.append(element('caption', section.title));
    const body = element('tbody');
    for (const row of section.rows) {
      const tr = element('tr');
      const keys = element('td');
      keys.className = 'keys';
      keys.append(...row.keys.map(k => element('kbd', k)));
      tr.append(keys, element('td', row.description));
      body.append(tr);
    }
    table.append(body);
    target.append(table);
  }
}
