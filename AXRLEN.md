# aureon.axrlen

A chess engine in plain JavaScript, with no dependencies.

| File | What it holds |
|---|---|
| `js/aureon.axrlen.js` | the engine: move generator, search, evaluation, the axrlen reading |
| `js/bots.js` | one interface over every 1v1 bot |
| `js/axrlen-worker.js` | runs bots off the main thread |
| `arena.html`, `js/arena.js` | Bot Arena: watch two bots play a match |
| `tools/match.js` | command-line matches: `node tools/match.js axrlen aurum4 20 500` |
| `tests/axrlen.test.js` | perft counts, tactics, legality, the reading |

## Use it

```js
const { Engine } = require('./js/aureon.axrlen.js');
const out = new Engine().think({ moves: ['e2e4', 'e7e5'], timeMs: 1000, paths: true });
console.log(out.move, out.reading, out.paths);
```

In the app, choose **Computer · aureon.axrlen** for either seat in Classic. It plays standard rules
(including handicaps and Armageddon); other variants fall back to Aurum Master.

## The axrlen reading

| axrlen idea | in chess |
|---|---|
| three branches | white's case, black's case, an unbiased observer |
| childhood, teen, adulthood | opening, middlegame, endgame |
| animal archetype | owl, hawk, wolf, tortoise or ox, chosen from the position |
| numbers | every term is a number; the verdict is the weighted sum |
| cause → effect → three moves | the move, the reply and the line that follows |
| golden brown, white, red | the chosen move and two alternatives |

The mapping is an analogy used to organise and explain the engine. The strength comes from
ordinary search: alpha-beta, a transposition table and quiescence.

## Measured, 26 December 2026

Node, two CPU cores, each game pair from a fixed opening with colours swapped.

- Archetype-weighted versus unweighted, 120 ms a move: the weighted engine scored 12 wins,
  15 draws and 29 losses in the first 55 games. So the weighting is off by default.
- Archetype-weighted versus Aurum Master, 500 ms a move: 19 wins, 1 draw, 0 losses in 20 games.
  Master stops at a fixed depth of 5.
- The default (unweighted) engine versus Aurum Master, 500 ms a move: 20 wins, 0 draws, 0 losses in 20 games.

## Against Stockfish

Stockfish 19 (lite, single-threaded), 500 ms a move in Node, 10 games each, `tools/vs-stockfish.js`:

- full strength: axrlen 0 wins, 0 draws, 10 losses
- set to 2000: axrlen 7 wins, 0 draws, 3 losses

With each side budgeting its own clock (30 s + 0.3 s, 4 games each): 4-0 against
Stockfish set to 2000, 0-4 against full strength. Four games is a small sample.

## Opponent predictions

The arena weighs every reply with a shallow search. Measured with `tools/calibrate.js`:
first pick matched Stockfish's move 31% of the time (set to 2000, 147 positions) and 45%
(full strength, 163 positions); it was in the top three 56% and 68% of the time.

## What it is not

It is not the strongest chess engine in existence. Stockfish is far stronger. No rating has been
measured against outside engines, and browser speed differs from the Node figures.
