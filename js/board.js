/*
 * Aurum Chess — board renderer (8x8 and 14x14), tap-to-move and drag-and-drop.
 *
 * Logical coords (x, y): x = file from a, y = rank from 1.
 * Display rotation r = number of counter-clockwise quarter turns, so the
 * player whose home side is r sits at the bottom of the screen.
 */
(function (root) {
  'use strict';

  var FILES = 'abcdefghijklmn';

  function Board(el, handlers) {
    this.el = el;
    this.h = handlers || {};
    this.n = 8;
    this.r = 0;
    this.squares = [];
    this.drag = null;
    this.opts = {};
    this._bind();
  }

  var P = Board.prototype;

  P.toDisplay = function (x, y) {
    var c = x, w = this.n - 1 - y, t;
    for (var i = 0; i < this.r; i++) { t = c; c = w; w = this.n - 1 - t; }
    return [c, w];
  };
  P.fromDisplay = function (c, w) {
    var t;
    for (var i = 0; i < this.r; i++) { t = c; c = this.n - 1 - w; w = t; }
    return [c, this.n - 1 - w];
  };

  /*
   * Build the static square grid. Called when size/rotation/validity changes.
   * isValid(x, y) -> bool.
   */
  P.setup = function (n, rotation, isValid, opts) {
    this.n = n;
    this.r = ((rotation % 4) + 4) % 4;
    this.isValid = isValid;
    this.opts = opts || {};
    var el = this.el;
    el.innerHTML = '';
    el.style.setProperty('--n', n);
    el.classList.toggle('four', n === 14);
    var grid = document.createElement('div');
    grid.className = 'squares';
    this.squares = new Array(n * n);
    var labelsCol = {}, labelsRow = {};
    for (var w = 0; w < n; w++) {
      for (var c = 0; c < n; c++) {
        var xy = this.fromDisplay(c, w);
        var d = document.createElement('div');
        var ok = isValid(xy[0], xy[1]);
        d.className = 'sq ' + (ok ? ((xy[0] + xy[1]) % 2 === 0 ? 'dark' : 'light') : 'void');
        d.style.setProperty('--d', c + w); // diagonal ripple order for the entrance
        if (ok) {
          d.dataset.x = xy[0]; d.dataset.y = xy[1];
          this.squares[xy[1] * n + xy[0]] = d;
          if (labelsCol[c] === undefined || w > labelsCol[c].w) labelsCol[c] = { w: w, el: d, xy: xy };
          if (labelsRow[w] === undefined || c < labelsRow[w].c) labelsRow[w] = { c: c, el: d, xy: xy };
        }
        grid.appendChild(d);
      }
    }
    // Coordinates: along each display column show what varies along the
    // bottom edge (files when upright, ranks when turned sideways).
    var sideways = this.r % 2 === 1;
    Object.keys(labelsCol).forEach(function (k) {
      var L = labelsCol[k];
      var s = document.createElement('span');
      s.className = 'coord file';
      s.textContent = sideways ? (L.xy[1] + 1) : FILES[L.xy[0]];
      L.el.appendChild(s);
    });
    Object.keys(labelsRow).forEach(function (k) {
      var L = labelsRow[k];
      var s = document.createElement('span');
      s.className = 'coord rank';
      s.textContent = sideways ? FILES[L.xy[0]] : (L.xy[1] + 1);
      L.el.appendChild(s);
    });
    var layer = document.createElement('div');
    layer.className = 'pieces';
    el.appendChild(grid);
    el.appendChild(layer);
    this.layer = layer;
  };

  /* Play the entrance on the next render: squares ripple in, pieces settle. */
  P.intro = function () {
    var el = this.el, self = this;
    if (document.body.classList.contains('calm')) return;
    el.classList.remove('intro'); void el.offsetWidth; el.classList.add('intro');
    this._intro = true;
    clearTimeout(this._introT);
    this._introT = setTimeout(function () { el.classList.remove('intro'); }, 1500 + self.n * 60);
  };

  P.squareEl = function (x, y) { return this.squares[y * this.n + x]; };

  /*
   * view: {
   *   pieceAt(x,y) -> {t,o,dead}|null, lastMove {from,to}, checks [[x,y]],
   *   selected [x,y], targets [{to,capture}], hint {from,to},
   *   animate {from,to} (piece now on `to` slides from `from`),
   *   pieceUrl(t, o, dead), pieceAngle(o) -> deg, movable(o) -> bool
   * }
   */
  P.render = function (view) {
    this.view = view;
    var n = this.n, self = this;
    this.squares.forEach(function (d) {
      if (!d) return;
      d.classList.remove('last', 'sel', 'check', 'target', 'cap', 'hint', 'threat', 'hill', 'duck-from', 'pick');
      if (view.fog) d.classList.toggle('fog', !view.fog(+d.dataset.x, +d.dataset.y));
      else d.classList.remove('fog');
    });
    function mark(xy, cls) {
      if (!xy) return;
      var d = self.squareEl(xy[0], xy[1]);
      if (d) d.classList.add(cls);
    }
    (view.marks || []).forEach(function (m) { mark(m[0], m[1]); });
    if (view.lastMove && view.showLastMove !== false) { mark(view.lastMove.from, 'last'); mark(view.lastMove.to, 'last'); }
    (view.checks || []).forEach(function (k) { mark(k, 'check'); });
    if (view.selected) mark(view.selected, 'sel');
    if (view.hint) { mark(view.hint.from, 'hint'); mark(view.hint.to, 'hint'); }
    (view.threats || []).forEach(function (t) { mark(t, 'threat'); });
    (view.targets || []).forEach(function (t) {
      mark(t.to, 'target');
      if (t.capture) mark(t.to, 'cap');
    });
    this.el.classList.toggle('no-dots', view.showLegal === false);

    var layer = this.layer;
    // A captured piece dissolves instead of vanishing.
    var ghost = null;
    if (view.animate && view.animMs > 0) {
      var old = layer.querySelector('.piece[data-x="' + view.animate.to[0] + '"][data-y="' + view.animate.to[1] + '"]');
      if (old) { ghost = old; ghost.className += ' captured'; ghost.removeAttribute('data-x'); ghost.removeAttribute('data-y'); }
    }
    layer.innerHTML = '';
    var intro = this._intro; this._intro = false;
    var sel = view.selected;
    var size = 100 / n;
    var anim = view.animate;
    for (var y = 0; y < n; y++) {
      for (var x = 0; x < n; x++) {
        if (!this.isValid(x, y)) continue;
        var p = view.pieceAt(x, y);
        if (!p) continue;
        if (view.hidePiece && view.hidePiece(x, y, p)) continue;
        var e = document.createElement('div');
        e.className = 'piece' + (p.dead ? ' dead' : '') + (view.movable && view.movable(p) ? ' mine' : '') +
          (sel && sel[0] === x && sel[1] === y ? ' lift' : '') + (intro ? ' enter' : '');
        e.style.width = e.style.height = size + '%';
        e.style.backgroundImage = 'url("' + view.pieceUrl(p.t, p.o, p.dead) + '")';
        var ang = view.pieceAngle ? view.pieceAngle(p.o) : 0;
        if (ang) e.style.setProperty('--rot', ang + 'deg');
        var dpos = this.toDisplay(x, y);
        if (intro) e.style.setProperty('--d', dpos[1] * (n === 14 ? .6 : 1) + Math.abs(dpos[0] - n / 2) * .3);
        e.dataset.x = x; e.dataset.y = y;
        if (anim && anim.to[0] === x && anim.to[1] === y && view.animMs > 0) {
          var fpos = this.toDisplay(anim.from[0], anim.from[1]);
          e.style.transform = 'translate(' + fpos[0] * 100 + '%,' + fpos[1] * 100 + '%)';
          e.classList.add('moving');
          layer.appendChild(e);
          (function (el, d) {
            requestAnimationFrame(function () {
              requestAnimationFrame(function () {
                el.style.transition = 'transform ' + view.animMs + 'ms cubic-bezier(.22,1,.36,1)';
                el.style.transform = 'translate(' + d[0] * 100 + '%,' + d[1] * 100 + '%)';
                setTimeout(function () { el.classList.remove('moving'); el.style.transition = ''; }, view.animMs + 30);
              });
            });
          })(e, dpos);
          // rook in castling animates too
          continue;
        }
        if (anim && anim.rook && anim.rook.to[0] === x && anim.rook.to[1] === y && view.animMs > 0) {
          var rf = this.toDisplay(anim.rook.from[0], anim.rook.from[1]);
          e.style.transform = 'translate(' + rf[0] * 100 + '%,' + rf[1] * 100 + '%)';
          layer.appendChild(e);
          (function (el, d) {
            requestAnimationFrame(function () {
              requestAnimationFrame(function () {
                el.style.transition = 'transform ' + view.animMs + 'ms cubic-bezier(.2,.8,.25,1)';
                el.style.transform = 'translate(' + d[0] * 100 + '%,' + d[1] * 100 + '%)';
              });
            });
          })(e, dpos);
          continue;
        }
        e.style.transform = 'translate(' + dpos[0] * 100 + '%,' + dpos[1] * 100 + '%)';
        layer.appendChild(e);
      }
    }
    if (ghost) {
      layer.insertBefore(ghost, layer.firstChild);
      setTimeout(function () { if (ghost.parentNode) ghost.parentNode.removeChild(ghost); }, view.animMs + 420);
    }
  };

  P._squareFromPoint = function (cx, cy) {
    var rect = this.el.getBoundingClientRect();
    var c = Math.floor((cx - rect.left) / rect.width * this.n);
    var w = Math.floor((cy - rect.top) / rect.height * this.n);
    if (c < 0 || w < 0 || c >= this.n || w >= this.n) return null;
    var xy = this.fromDisplay(c, w);
    return this.isValid(xy[0], xy[1]) ? xy : null;
  };

  P._bind = function () {
    var self = this;
    this.el.addEventListener('pointerdown', function (ev) {
      if (ev.button !== undefined && ev.button !== 0) return;
      var sq = self._squareFromPoint(ev.clientX, ev.clientY);
      if (!sq) return;
      ev.preventDefault();
      var canDrag = self.h.onPress ? self.h.onPress(sq) : false;
      if (!canDrag) return;
      var pe = self.layer.querySelector('.piece[data-x="' + sq[0] + '"][data-y="' + sq[1] + '"]');
      if (!pe) return;
      var rect = self.el.getBoundingClientRect();
      self.drag = { from: sq, el: pe, rect: rect, sx: ev.clientX, sy: ev.clientY, moved: false, id: ev.pointerId };
      try { self.el.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
    });
    this.el.addEventListener('pointermove', function (ev) {
      var d = self.drag;
      if (!d || ev.pointerId !== d.id) return;
      var dx = ev.clientX - d.sx, dy = ev.clientY - d.sy;
      if (!d.moved && Math.abs(dx) + Math.abs(dy) < 6) return;
      d.moved = true;
      var sz = d.rect.width / self.n;
      var px = (ev.clientX - d.rect.left - sz / 2) / sz * 100;
      var py = (ev.clientY - d.rect.top - sz / 2) / sz * 100;
      d.el.classList.add('dragging');
      d.el.style.transition = 'none';
      d.el.style.transform = 'translate(' + px + '%,' + py + '%) scale(1.12)';
      var over = self._squareFromPoint(ev.clientX, ev.clientY);
      self.squares.forEach(function (s) { if (s) s.classList.remove('over'); });
      if (over) { var oe = self.squareEl(over[0], over[1]); if (oe) oe.classList.add('over'); }
    });
    function end(ev) {
      var d = self.drag;
      if (!d || ev.pointerId !== d.id) return;
      self.drag = null;
      self.squares.forEach(function (s) { if (s) s.classList.remove('over'); });
      if (!d.moved) return;
      var to = self._squareFromPoint(ev.clientX, ev.clientY);
      var ok = to && (to[0] !== d.from[0] || to[1] !== d.from[1]) && self.h.onDrop ? self.h.onDrop(d.from, to) : false;
      if (!ok) {
        // snap back
        var pos = self.toDisplay(d.from[0], d.from[1]);
        d.el.classList.remove('dragging');
        d.el.style.transition = '';
        d.el.style.transform = 'translate(' + pos[0] * 100 + '%,' + pos[1] * 100 + '%)';
      }
    }
    this.el.addEventListener('pointerup', end);
    this.el.addEventListener('pointercancel', end);
  };

  root.Board = Board;
})(window);
