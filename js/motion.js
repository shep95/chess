/*
 * Aurum Chess — motion layer.
 * Screen transitions (View Transitions API with a CSS fallback), kinetic
 * type, staggered reveals, pointer spotlights, card tilt and press ripples.
 * Everything is applied through CSSOM / class names, so it runs under a
 * strict Content-Security-Policy, and it all switches off with body.calm
 * (Settings › Animations off, or the OS "reduce motion" preference).
 */
(function (root) {
  'use strict';

  var reduce = root.matchMedia ? root.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  function calm() { return reduce.matches || document.body.classList.contains('calm'); }

  /* ---------- staggered reveals ---------- */
  function stagger(container, selector, step) {
    if (!container) return;
    var items = selector ? container.querySelectorAll(selector) : container.children;
    Array.prototype.forEach.call(items, function (el, i) {
      el.style.setProperty('--i', i);
      if (step) el.style.setProperty('--step', step + 'ms');
      el.classList.remove('rv'); void el.offsetWidth; el.classList.add('rv');
    });
  }

  /* ---------- kinetic type: split a heading into letters ---------- */
  function split(el) {
    if (!el || el.dataset.split === 'done') return;
    var i = 0;
    function walk(node) {
      Array.prototype.slice.call(node.childNodes).forEach(function (n) {
        if (n.nodeType === 3) {
          var frag = document.createDocumentFragment();
          n.textContent.split('').forEach(function (ch) {
            var s = document.createElement('span');
            s.className = 'ch';
            s.textContent = ch === ' ' ? ' ' : ch;
            s.style.setProperty('--i', i++);
            frag.appendChild(s);
          });
          node.replaceChild(frag, n);
        } else if (n.nodeType === 1) walk(n);
      });
    }
    el.setAttribute('aria-label', el.textContent);
    walk(el);
    el.dataset.split = 'done';
  }

  /* ---------- screen change ---------- */
  function go(update, direction) {
    var html = document.documentElement;
    html.dataset.nav = direction || 'forward';
    if (!calm() && document.startViewTransition) {
      try { return document.startViewTransition(update); } catch (e) { /* fall through */ }
    }
    update();
  }

  /* ---------- pointer spotlight + tilt ---------- */
  var SPOT = '.mode-card, .panel, .side, .sheet, .resume, .seat, .archive-item, .home-links button';
  function onMove(ev) {
    if (calm() || ev.pointerType === 'touch') return;
    var t = ev.target.closest && ev.target.closest(SPOT);
    if (!t) return;
    var r = t.getBoundingClientRect();
    var x = ev.clientX - r.left, y = ev.clientY - r.top;
    t.style.setProperty('--mx', x + 'px');
    t.style.setProperty('--my', y + 'px');
    if (t.classList.contains('mode-card')) {
      var rx = ((y / r.height) - .5) * -7, ry = ((x / r.width) - .5) * 9;
      t.style.setProperty('--rx', rx.toFixed(2) + 'deg');
      t.style.setProperty('--ry', ry.toFixed(2) + 'deg');
    }
  }
  function onLeave(ev) {
    var t = ev.target;
    if (t && t.classList && t.classList.contains('mode-card')) {
      t.style.setProperty('--rx', '0deg');
      t.style.setProperty('--ry', '0deg');
    }
  }

  /* ---------- press ripple ---------- */
  var PRESS = '.primary, .ghost, .chip, .icon-btn, .home-links button, .mode-card, .resume, .theme-opt, .coach-chip, .promo-choices button';
  function onDown(ev) {
    if (calm()) return;
    var b = ev.target.closest && ev.target.closest(PRESS);
    if (!b || b.disabled) return;
    var r = b.getBoundingClientRect();
    var d = Math.max(r.width, r.height) * 2.2;
    var s = document.createElement('span');
    s.className = 'ripple';
    s.style.width = s.style.height = d + 'px';
    s.style.left = (ev.clientX - r.left - d / 2) + 'px';
    s.style.top = (ev.clientY - r.top - d / 2) + 'px';
    b.appendChild(s);
    setTimeout(function () { if (s.parentNode) s.parentNode.removeChild(s); }, 750);
  }

  /* ---------- home: emblems built from the real piece art ---------- */
  function emblems(Pieces, colors) {
    if (!Pieces) return;
    var c2 = colors.classic, c4 = colors.four;
    var sets = {
      classic: [['k', c2[0]], ['q', c2[1]]],
      ffa: [['k', c4[0]], ['k', c4[1]], ['k', c4[2]], ['k', c4[3]]],
      teams: [['k', c4[0]], ['k', c4[1]], ['q', c4[2]], ['q', c4[3]]]
    };
    Array.prototype.forEach.call(document.querySelectorAll('.emblem[data-emblem]'), function (el) {
      var set = sets[el.dataset.emblem];
      if (!set) return;
      el.innerHTML = '';
      set.forEach(function (p, i) {
        var img = document.createElement('img');
        img.alt = '';
        img.src = Pieces.url(p[0], p[1], 'gilded');
        img.style.setProperty('--k', i);
        el.appendChild(img);
      });
    });
  }

  /* ---------- home: slowly turning 3D board behind the title ---------- */
  function stage() {
    var b = document.querySelector('.stage-board');
    if (!b || b.childElementCount) return;
    for (var i = 0; i < 64; i++) {
      var s = document.createElement('i');
      if ((i + Math.floor(i / 8)) % 2) s.className = 'd';
      s.style.setProperty('--d', (i % 8) + Math.floor(i / 8));
      b.appendChild(s);
    }
  }

  /* ---------- modal content reveals ---------- */
  function watch(el, selector) {
    if (!el || !root.MutationObserver) return;
    var pending = false;
    new MutationObserver(function () {
      if (pending) return;
      pending = true;
      requestAnimationFrame(function () { pending = false; stagger(el, selector, 40); });
    }).observe(el, { childList: true });
  }

  function init(opts) {
    opts = opts || {};
    document.querySelectorAll('[data-split]').forEach(split);
    stage();
    emblems(root.Pieces, opts.colors || { classic: ['#f3e6c8', '#2a1d14'], four: ['#c8463d', '#3d74c8', '#e0b23a', '#3f9a60'] });
    document.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('pointerout', onLeave, { passive: true });
    document.addEventListener('pointerdown', onDown, { passive: true });
    watch(document.getElementById('modalBody'), ':scope > *');
    var setTitle = document.getElementById('setupTitle');
    if (setTitle) setTitle.classList.add('kin');
    enter(document.querySelector('.screen.active'));
    requestAnimationFrame(function () { document.body.classList.add('ready'); });
  }

  /* re-run the entrance choreography of a screen */
  function enter(screen) {
    if (!screen) return;
    screen.classList.remove('entered'); void screen.offsetWidth; screen.classList.add('entered');
    if (screen.id === 'setup') stagger(screen.querySelector('.setup-body'), ':scope > *', 70);
    if (screen.id === 'home') stagger(screen.querySelector('.modes'), ':scope > *', 90);
  }

  root.Motion = { init: init, go: go, stagger: stagger, enter: enter, emblems: emblems, calm: calm };
})(window);
