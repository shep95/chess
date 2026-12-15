/*
 * Aurum Chess — piece artwork.
 * Shapes: "cburnett" chess pieces by Colin M.L. Burnett (GPLv2+ / BSD via
 * Wikimedia Commons), redrawn here as recolourable templates so every player
 * can pick their own colour. Rendered to cached data: URLs.
 */
(function (root) {
  'use strict';

  var SHAPES = {
    k: '<g fill="none" fill-rule="evenodd" stroke="{S}" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5"><path stroke-linejoin="miter" d="M22.5 11.63V6M20 8h5"/><path fill="{F}" stroke-linecap="butt" stroke-linejoin="miter" d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5"/><path fill="{F}" d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10z"/><path stroke="{D}" d="M11.5 30c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0"/></g>',
    q: '<g fill="{F}" fill-rule="evenodd" stroke="{S}" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5"><path d="M8 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0m16.5-4.5a2 2 0 1 1-4 0 2 2 0 1 1 4 0M41 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0M16 8.5a2 2 0 1 1-4 0 2 2 0 1 1 4 0M33 9a2 2 0 1 1-4 0 2 2 0 1 1 4 0"/><path stroke-linecap="butt" d="M9 26c8.5-1.5 21-1.5 27 0l2-12-7 11V11l-5.5 13.5-3-15-3 15-5.5-14V25L7 14z"/><path stroke-linecap="butt" d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z"/><path fill="none" stroke="{D}" d="M11.5 30c3.5-1 18.5-1 22 0M12 33.5c6-1 15-1 21 0"/></g>',
    r: '<g fill="{F}" fill-rule="evenodd" stroke="{S}" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5"><path stroke-linecap="butt" d="M9 39h27v-3H9zm3-3v-4h21v4zm-1-22V9h4v2h5V9h5v2h5V9h4v5"/><path d="m34 14-3 3H14l-3-3"/><path stroke-linecap="butt" stroke-linejoin="miter" d="M31 17v12.5H14V17"/><path d="m31 29.5 1.5 2.5h-20l1.5-2.5"/><path fill="none" stroke="{D}" stroke-linejoin="miter" d="M11 14h23"/></g>',
    b: '<g fill="none" fill-rule="evenodd" stroke="{S}" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5"><g fill="{F}" stroke-linecap="butt"><path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.35.49-2.32.47-3-.5 1.35-1.94 3-2 3-2z"/><path d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z"/><path d="M25 8a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0z"/></g><path stroke="{D}" stroke-linejoin="miter" d="M17.5 26h10M15 30h15m-7.5-14.5v5M20 18h5"/></g>',
    n: '<g fill="none" fill-rule="evenodd" stroke="{S}" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5"><path fill="{F}" d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21"/><path fill="{F}" d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3"/><path fill="{S}" d="M9.5 25.5a.5.5 0 1 1-1 0 .5.5 0 1 1 1 0m5.433-9.75a.5 1.5 30 1 1-.866-.5.5 1.5 30 1 1 .866.5"/></g>',
    p: '<path fill="{F}" stroke="{S}" stroke-linecap="round" stroke-width="1.5" d="M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z"/>'
  };

  function hexToRgb(h) {
    h = h.replace('#', '');
    if (h.length === 3) h = h.split('').map(function (c) { return c + c; }).join('');
    var n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgbToHex(c) {
    return '#' + c.map(function (v) {
      v = Math.max(0, Math.min(255, Math.round(v)));
      return (v < 16 ? '0' : '') + v.toString(16);
    }).join('');
  }
  function mix(a, b, t) {
    var x = hexToRgb(a), y = hexToRgb(b);
    return rgbToHex([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]);
  }
  function luminance(h) {
    var c = hexToRgb(h).map(function (v) {
      v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }

  var cache = {};

  /*
   * style: 'gilded' (gradient body, warm gold rim) | 'flat' (classic flat)
   * color: body colour; dead: grey out (eliminated players in 4-player)
   */
  // Duck Chess: a neutral gilded duck that belongs to nobody.
  var DUCK = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 45 45"><defs><linearGradient id="d" x1="0" y1="0" x2="0.3" y2="1"><stop offset="0" stop-color="#fbe7a6"/><stop offset=".55" stop-color="#e3b14a"/><stop offset="1" stop-color="#a8731f"/></linearGradient></defs>' +
    '<g stroke="#4a3112" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round">' +
    '<path fill="url(#d)" d="M9 27c0-4 3-6.5 7-6.5h3.5c-2.6-1.6-4-4-4-6.8C15.5 9 19.2 6 23.6 6c4.6 0 8 3.4 8 7.6 0 2.2-.8 3.9-2.2 5.3 3.6.6 7.6 1.4 8.6-2.4 1.6 1.2 2.4 4 1.6 7.4-1.2 5.6-6.6 10.6-15.6 10.6H18C12.6 34.5 9 31.4 9 27z"/>' +
    '<path fill="#e0701f" d="M31 12.2c2.2-.6 5 0 6.4 1.4-1.6 1.6-4.2 2.4-6.6 1.6"/>' +
    '<path fill="none" d="M18 26.5c3 2.8 8 3 12 .6"/>' +
    '<path fill="#3a2a14" stroke="#4a3112" stroke-width="1.4" d="M10 38h25"/></g>' +
    '<circle cx="26.4" cy="11.6" r="1.5" fill="#22170b"/></svg>';
  var DUCK_URL = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(DUCK);

  function pieceUrl(type, color, style, dead) {
    if (type === 'd') return DUCK_URL;
    var key = type + color + style + (dead ? 'd' : '');
    if (cache[key]) return cache[key];
    var body = dead ? '#8c8579' : color;
    var dark = luminance(body) < 0.18;
    var stroke, detail, fill, defs = '';
    if (style === 'flat') {
      stroke = dark ? '#e8d4a8' : '#1c140d';
      detail = stroke;
      fill = body;
    } else {
      stroke = dark ? '#d8b366' : mix(body, '#1a120b', 0.78);
      detail = dark ? '#d8b366' : mix(body, '#1a120b', 0.55);
      defs = '<defs><linearGradient id="g" x1="0" y1="0" x2="0.35" y2="1">' +
        '<stop offset="0" stop-color="' + mix(body, '#ffffff', dark ? 0.22 : 0.45) + '"/>' +
        '<stop offset="0.55" stop-color="' + body + '"/>' +
        '<stop offset="1" stop-color="' + mix(body, '#000000', dark ? 0.2 : 0.28) + '"/>' +
        '</linearGradient></defs>';
      fill = 'url(#g)';
    }
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 45 45">' + defs +
      SHAPES[type].replace(/\{F\}/g, fill).replace(/\{S\}/g, stroke).replace(/\{D\}/g, detail) + '</svg>';
    var url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    cache[key] = url;
    return url;
  }

  root.Pieces = { url: pieceUrl, mix: mix, luminance: luminance };
})(window);
