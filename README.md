# Aurum Chess

A golden-brown chess app for **one shared device**: Classic 1v1, four-player free-for-all, and 2v2 teams.
Players pass the phone, tablet or laptop around. No accounts, servers or internet are needed, and everything stays on the device.

| Mode | Players | Board |
|---|---|---|
| **Classic** | 1 v 1 (humans or vs computer) | 8×8 |
| **Bot Arena** | bot v bot, including [aureon.axrlen](AXRLEN.md) | 8×8 |
| **Four Kingdoms** | 4-player free-for-all, scored by points or last king standing | 14×14 cross |
| **Alliance** | 2 v 2 teams, partners sit opposite (Red + Yellow vs Blue + Green) | 14×14 cross |

## Run it

It is plain HTML/CSS/JS with no build step and no dependencies to install.

- **Quickest:** open `index.html` in a browser.
- **Installable / fully offline (recommended):** serve the folder once, then "Install app" / "Add to Home Screen":
  ```bash
  python3 -m http.server 8080
  ```
  Then open <http://localhost:8080>. A service worker caches every file, so it keeps working with no connection.
- **Tests:** `npm test` (Node 18+). Covers the four-player rules engine, the classic adapter and variants, Duck Chess, Bughouse, Tournament Night, the computer players and input hygiene.

## Features

**Ways to play**
- **Classic** 1 v 1, **Four Kingdoms** (4-player free-for-all) and **Alliance** (2 v 2).
- **Variants** for 1 v 1: Chess960, Three-Check, King of the Hill, Dice Chess, Armageddon (Black has draw odds, White has more time) and Duck Chess.
- **Hand & Brain**: the Brain names a piece type, the Hand must move one. Roles can swap every move.
- **Relay**: up to four per side take turns move by move.
- **Tournament Night**: 3–8 players, round robin, knockout (Armageddon deciders) or winner-stays-on, with standings kept on the device.
- **Bughouse**: two boards side by side for four players; captured pieces go to your partner, who drops them in.

**Pass-and-play (same hardware)**
- The board turns so whoever is to move sits at the bottom (90° steps in four-player mode).
- **Table mode** makes every army and name tag face its owner, for a tablet lying flat in the middle of the table.
- An optional **hand-off screen** hides the board between turns and pauses the clocks while the device changes hands.
- Any seat can be a **computer player**, to fill empty chairs or to practise alone.

**Play**
- Tap-to-move or drag-and-drop, with legal-move dots, last-move and check highlights.
- Chess clocks: presets from 1+0 to 30+0, or custom minutes plus increment. Low-time warning; flag-fall ends the game (or knocks the player out in free-for-all).
- Undo (with a computer opponent it steps back to your turn), hint, draw offer, resign.
- Handicap games (pawn, knight, rook or queen odds) for players of different strength.
- Promotion picker, captured pieces and material difference (Classic). Live scoreboard (Four Kingdoms).
- Step through any game move by move, during play or after it ends.

**Special features**
- **Coach mode** (turn on per player): right after a move that leaves a piece hanging or allows mate in one, the coach explains the danger, makes it glow red on the board, and offers a free take-back (3 per game). Good for kids and new players.
- **Fog of war** (any mode): you only see your own pieces and the squares they can reach. Other players' moves show as •••. The hand-off screen hides the board between turns, and partners share vision in Alliance.
- **Partner whispers** (Alliance): seal a secret note for your partner. It opens only on their turn, after the hand-off.
- **Rivalries**: head-to-head records between named players ("Ana leads Ben 12–9"), shown at setup, at game start, after each game and on the Players screen.
- **Story of the game**: every finished game gets a short written recap (first blood, fallen queens, checks, promotions, comebacks, eliminations, the final blow), kept in History.

**Customisation (stored locally)**
- 7 board themes: Walnut, Honey Gold, Mahogany, Ebony & Gold, Espresso, Sandstone, High contrast.
- Piece styles: *Gilded* (gradient with a gold rim) or *Flat classic*. Every seat can pick **any piece colour**.
- Toggles for coordinates, legal-move hints, last-move highlight, animations, sound and volume, auto-rotate, table mode and the hand-off screen.
- **Player profiles** with win/draw/loss, win %, best streak and free-for-all points per mode.
- **Game history** of the last 30 finished games with replay. Export as PGN (Classic) or a move record (four-player). Import PGN.
- **Backup / restore** of all settings, stats and history as a JSON file, to move them to another device.
- Your game auto-saves after every move. Close the app and pick up where you left off.

## Security

Strict CSP and security headers on Vercel, validated imports, sanitized storage, a pinned vendor hash, and CI with tests, gitleaks and CodeQL. See [SECURITY.md](SECURITY.md).

## Rules for the four-player modes

These follow the widely played four-player variant:

- A 14×14 board with the 3×3 corners removed. Turn order is clockwise: Red → Blue → Yellow → Green.
- Pawns move away from their own side and promote on the **8th rank** (the centre) by default. An 11th-rank option is in setup. Castling works on both sides; there is no en passant.
- **Free-for-all scoring:** P 1 · N 3 · B 5 · R 5 · Q 9 (a promoted queen is worth 1). Checkmate +20. A stalemated player gets +20 and leaves.
- When a player is checkmated, stalemated, resigns or runs out of time, their pieces turn **grey**. Grey pieces stay on the board as obstacles and can be captured for 0 points. Live kings are never captured.
- The game ends when one player remains. The winner has the most points, or is the last survivor if "Last king standing" was chosen.
- **Teams:** you can't capture your partner's pieces. Checkmating either opponent wins for your team; stalemate is a draw.

## Project layout

```
index.html            app shell (home, setup, game, overlays)
css/style.css         golden-brown design system, board themes, responsive layout
js/vendor/chess.js    chess.js 1.4.0 (BSD-2-Clause): classic move generation & rules
js/classic.js         1v1 adapter around chess.js + variants (960, Three-Check, KotH, Dice, Armageddon) + alpha-beta computer opponent
js/duck.js            Duck Chess rules engine + bot
js/tourney.js         Tournament Night pairings, results and standings
js/bughouse.js        Bughouse two-board engine (pockets, drops) + its screen
js/four.js            four-player / teams rules engine + bot (written for this project)
js/insight.js         story-of-the-game recaps and fog-of-war vision
js/board.js           board renderer: 8×8 and 14×14, rotation, tap & drag
js/pieces.js          recolourable piece artwork (cburnett set), gilded/flat styles
js/sound.js           synthesized sounds (Web Audio, no audio files)
js/store.js           local storage: settings, profiles/stats, autosave, history
js/app.js             screens, hot-seat flow, clocks, bots, review, modals
sw.js, manifest.webmanifest, icons/   offline install (PWA)
tests/                Node tests
```

## Research notes: what else could be added

I surveyed popular chess apps (lichess, chess.com, and pass-and-play and four-player apps) for features that suit an offline, single-device game. Most of the high-value ones are built: board rotation and table mode, hand-off screen, clocks with increment, handicaps, bots to fill seats, local profiles and stats, PGN export/import, replay, themes and colours, and installable offline use.

Good next steps:

1. ~~Coach, fog of war, partner whispers, rivalries, story of the game~~ (done)
1. ~~Chess960, Three-Check, King of the Hill, Dice, Armageddon, Duck Chess, Hand & Brain, Relay, Bughouse~~ (done)
2. **Puzzles / daily tactic:** a bundled offline puzzle pack (for example a curated subset of the CC0 lichess puzzle database).
3. **Stronger offline engine:** Stockfish compiled to WebAssembly (GPL) as an optional "Grandmaster" level and for post-game analysis with an evaluation bar.
4. **More four-player variants:** "King of the Hill" centre squares, 4-player Teams with shared clocks, a claim-win rule when one player leads by 21+ points, and en passant.
5. **Accessibility:** move announcements for screen readers, colour-blind piece outlines and patterns, and keyboard square navigation.
6. **Board editor:** set up any position to practise endgames or teach.
7. ~~Local tournament mode~~ (done: round robin, knockout, winner-stays-on). Swiss pairing could follow.
8. **Desktop / mobile wrappers:** Capacitor (Android/iOS) or Tauri (desktop) store builds from this same code, still fully offline.

## Licences

- Project code: GPL-2.0-or-later (to match the bundled piece artwork).
- [chess.js](https://github.com/jhlywa/chess.js) © Jeff Hlywa, BSD-2-Clause: `js/vendor/chess.js.LICENSE`.
- Chess piece shapes by Colin M.L. Burnett ("cburnett"), GPLv2+ (also released under BSD/GFDL on Wikimedia Commons), recoloured.

See `THIRD_PARTY_NOTICES.md`.
