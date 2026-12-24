# Player guide — design

## Intent
Family players reach the game through the GitHub Pages link and see only the game. The in-game help lists keys, not how to play. The how-to-play text sits in the README, mixed with developer notes. Give players an easy-to-read guide next to the game.

## Approaches
1. **A guide page published with the game (chosen).** It is easy to read, works on phones, and the game links to it.
2. Link to the README on GitHub: almost free, but cluttered and full of developer material.
3. A landing page in front of the game: discoverable, but adds a step to every visit.
4. Expanding the in-game help only: only 20 columns of text, so strategy does not fit.

## Decisions (owner)
- Option 1, with a short kid-friendly "Quick start" first and the fuller detail below.
- The controls table is generated from `KeyBindings.ts`, like the in-game help.
- God mode is not mentioned.

## Design (my calls)
- `guide.html` is a second Vite page entry. It is built to `dist/guide.html` and served at `…/StarRaiders-ts/guide.html`.
- The guide prose is HTML in `guide.html`. That file is the one copy of the player documentation. The README's player sections move there, and the README links to the live guide. The README keeps only the developer sections and a short controls pointer.
- `src/guide/Controls.ts` (pure) turns `helpGroups('title', true)` into rows: key caps and a plain description. The descriptions are keyed by the binding's `action`. A test fails when a new binding has no description, so the guide cannot fall behind the key list. `src/guide/main.ts` fills the table.
- Look: the colours of the title screen (navy, orange headings, pink accents) and the Inter font the game already ships. The text is readable on phones and has `<kbd>` key caps.
- Switching (owner: "an easy way to switch back and forth"): a "How to play" button at the lower right of the game page opens the guide over the game in a frame, so leaving never loses a mission.
  - The button shows on the title screen, the end screen, while paused, and with the help open, never over active flight.
  - A running mission pauses, and closing goes on where it was. A pause the player made stays.
  - The guide's top bar is fixed while scrolling and says "Back to the game"; Esc does the same. While the guide is open no key reaches the game, so Esc cannot end the mission.
  - Opened directly at `guide.html`, the same button says "Play the game" and links to the game.
  - The UAT journey `guide` covers these.

## Left out
- Screenshots in the guide (possible later).
- A pointer in the in-game help: the classic help has no room.
