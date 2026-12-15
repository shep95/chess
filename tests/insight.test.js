// Run: node tests/insight.test.js
const assert = require('assert');
global.ChessJS = require('../js/vendor/chess.js');
const ClassicGame = require('../js/classic.js');
const FourGame = require('../js/four.js');
const Insight = require('../js/insight.js');

// Story of a scholar's mate
const g = new ClassicGame();
[[[4,1],[4,3]],[[4,6],[4,4]],[[5,0],[2,3]],[[1,7],[2,5]],[[3,0],[7,4]],[[6,7],[5,5]],[[7,4],[5,6]]].forEach(([f,t]) => g.move(f,t));
const lines = Insight.story({ kind: 'classic', mode: 'classic', history: g.history, names: ['Ana', 'Ben'], result: g.result() });
console.log(lines.join('\n'));
assert.ok(lines[0].includes('Ana and Ben'));
assert.ok(lines.some(l => l.includes('Qxf7#')));

// Story of a bot four-player game
const f = new FourGame({ mode: 'ffa' });
for (let i = 0; i < 600 && !f.isOver(); i++) { const m = f.botMove(2); f.move(m.from, m.to, m.promo); }
const fl = Insight.story({ kind: 'four', mode: 'ffa', history: f.history, names: ['R','B','Y','G'], result: f.state.result, scores: f.state.score });
console.log('---\n' + fl.join('\n'));
assert.ok(fl.length >= 2);

// Vision: at the start White sees ranks 1-4 only
const c = new ClassicGame();
const vis = Insight.vision({ size: 8, isValid: () => true, pieceAt: (x, y) => c.pieceAt(x, y) }, [0], s => s === 0 ? [0,1] : [0,-1]);
assert.ok(vis.visible(4, 3));   // e4
assert.ok(!vis.visible(4, 4));  // e5
assert.ok(!vis.visible(4, 6));  // e7
// Vision is shared by teammates in four-player
const t = new FourGame({ mode: 'teams' });
const tv = Insight.vision(t, [0, 2], s => [[0,1],[1,0],[0,-1],[-1,0]][s]);
assert.ok(tv.visible(7, 3) && tv.visible(7, 10));
assert.ok(!tv.visible(3, 7));

// Coach threats: 1.e4 e5 2.Ba6?? hangs the bishop to the b7 pawn
const k = new ClassicGame();
[[[4,1],[4,3]],[[4,6],[4,4]],[[5,0],[0,5]]].forEach(([a,b]) => k.move(a,b));
const th = k.threatsAgainst(0);
assert.ok(th.length && th[0].victim === 'b' && th[0].gain >= 2, JSON.stringify(th));
console.log('insight.test.js OK');
