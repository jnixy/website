/* Research map + timeline at the top of /publication/.
   Data (#research-data) are built by layouts/partials/research-map.html from
   each paper's research_themes, data/research_themes.yaml and
   data/research_links.json (scripts/build_research_links.py).
   Map: one bubble per theme, area by paper count, a dot per paper; soft bands
   join themes whose papers are linked; a dot's own links show on hover.
   Timeline: a lane per theme, years along the bottom. Clicking a theme filters
   the publication list through its "Research theme" dropdown. Needs d3 v7. */
(function () {
  'use strict';

  var W = 1000;
  var DOT = 6.5;          // dot radius (viewBox units, ~1:1 with CSS px on desktop)
  var GAP = 2;            // surface gap between dots
  var HOLLOW = { '9': 1, '10': 1 };   // commentary, book reviews

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function shortVenue(v) {
    // "Justice Quarterly, 34(5), 739-58" -> "Justice Quarterly"
    return String(v || '').replace(/,\s*(\d|Vol|vol|Advance|online|forthcoming).*$/i, '').trim();
  }
  function authorLine(a) {
    if (!a || !a.length) return '';
    if (a.length <= 4) return a.join(', ');
    return a.slice(0, 3).join(', ') + ', et al.';
  }

  function init() {
    var root = document.getElementById('research-map');
    var raw = document.getElementById('research-data');
    if (!root || !raw || !window.d3) return;
    var DATA = JSON.parse(raw.textContent);
    var THEMES = DATA.themes.slice();
    var papers = DATA.papers;
    var themeIds = THEMES.map(function (t) { return t.id; });
    var known = new Set(themeIds);
    if (papers.some(function (p) { return !known.has(p.th); })) {
      THEMES.push({ id: 'other', name: 'Other', color: '#8a8f98', color_dark: '#8a8f98' });
      papers.forEach(function (p) { if (!known.has(p.th)) p.th = 'other'; });
    }
    var themeById = new Map(THEMES.map(function (t, i) { t.i = i; t.papers = []; return [t.id, t]; }));
    var byKey = new Map();
    papers.forEach(function (p) { byKey.set(p.k, p); themeById.get(p.th).papers.push(p); p.nb = []; });
    THEMES = THEMES.filter(function (t) { return t.papers.length; });

    var links = (DATA.links || []).filter(function (l) { return byKey.has(l[0]) && byKey.has(l[1]); })
      .map(function (l) { return { a: byKey.get(l[0]), b: byKey.get(l[1]), s: l[2], kw: l[3] }; });
    links.forEach(function (l) { l.a.nb.push({ p: l.b, l: l }); l.b.nb.push({ p: l.a, l: l }); });
    papers.forEach(function (p) { p.nb.sort(function (x, y) { return y.l.s - x.l.s; }); });

    // Theme colors, light and dark, as CSS classes that follow the site's dark mode.
    var css = THEMES.map(function (t) {
      var sel = '.rm-t-' + t.id;
      return '.research-map ' + sel + '{--c:' + t.color + '}' +
        'html.dark .research-map ' + sel + ',body.dark .research-map ' + sel + '{--c:' + (t.color_dark || t.color) + '}';
    }).join('\n');
    var styleEl = document.createElement('style');
    styleEl.textContent = css;
    document.head.appendChild(styleEl);

    var svg = d3.select(root).select('.rm-svg');
    var stage = root.querySelector('.rm-stage');
    var tip = root.querySelector('.rm-tip');
    var card = root.querySelector('.rm-card');
    var clearBtn = root.querySelector('.rm-clear');
    var select = document.querySelector('select[data-filter-group="theme"]');

    var state = { view: 'map', theme: null, hover: null, open: null };
    try {
      var q = new URLSearchParams(location.search);
      if (q.get('view') === 'timeline') state.view = 'timeline';
    } catch (e) {}

    /* ---------- map layout ---------- */
    var cell = Math.PI * Math.pow(DOT + GAP / 2, 2) / 0.5;    // area per dot at ~50% packing, room to settle
    THEMES.forEach(function (t) {
      t.r = Math.sqrt(t.papers.length * cell / Math.PI) + DOT + 10;
    });
    // bubbles: two rows, label room above each. The order puts the most-linked
    // themes next to each other (every ordering is tried; six themes = 720).
    var LABEL = 34;
    var themeLinks = new Map();
    links.forEach(function (l) {
      if (l.a.th === l.b.th) return;
      var k = [l.a.th, l.b.th].sort().join('|');
      themeLinks.set(k, (themeLinks.get(k) || 0) + 1);
    });
    function tl(a, b) { return themeLinks.get([a.id, b.id].sort().join('|')) || 0; }
    var nT = THEMES.length, perRowB = Math.ceil(nT / 2);
    function slotXY(s) {   // row 2 is offset by half a cell, so diagonal neighbours touch
      var row = s < perRowB ? 0 : 1, col = row ? s - perRowB : s;
      return { row: row, col: col + (row ? 0.5 : 0) };
    }
    function neighbours(s1, s2) {
      var a = slotXY(s1), b = slotXY(s2);
      return Math.abs(a.row - b.row) + Math.abs(a.col - b.col) <= 1.01 ? 1 : 0;
    }
    function perms(arr) {
      if (arr.length <= 1) return [arr];
      var out = [];
      arr.forEach(function (x, i) {
        perms(arr.slice(0, i).concat(arr.slice(i + 1))).forEach(function (p) { out.push([x].concat(p)); });
      });
      return out;
    }
    var best = THEMES, bestScore = -1;
    if (nT <= 7) perms(THEMES.slice()).forEach(function (order) {
      if (order[0] !== THEMES[0]) return;      // keep the largest theme top-left-ish; also kills mirror images
      var sc = 0;
      for (var a = 0; a < nT; a++) for (var b = a + 1; b < nT; b++) if (neighbours(a, b)) sc += tl(order[a], order[b]);
      if (sc > bestScore) { bestScore = sc; best = order; }
    });
    var cellW = W / (perRowB + 0.5);
    var rowR = [0, 1].map(function (row) {
      return d3.max(best.filter(function (t, s) { return slotXY(s).row === row; }), function (t) { return t.r; }) || 0;
    });
    var pad = 16;
    var rowCY = [pad + LABEL + rowR[0], pad + LABEL + 2 * rowR[0] + 34 + LABEL + rowR[1]];
    var MAP_H = Math.round(rowCY[1] + rowR[1] + pad);
    var bub = best.map(function (t, s) {
      var g = slotXY(s);
      // a little vertical jitter so the rows don't read as a table
      var jy = ((s * 37) % 5 - 2) * 4;
      t.cx = cellW * (g.col + 0.5); t.cy = rowCY[g.row] + (g.row ? -jy : jy) * (rowR[g.row] - t.r > 8 ? 1 : 0.4);
      return { t: t, x: t.cx, y: t.cy };
    });
    var bIndex = new Map(bub.map(function (b) { return [b.t.id, b]; }));
    var bubLinks = [];
    themeLinks.forEach(function (n, k) {
      var ab = k.split('|');
      if (bIndex.has(ab[0]) && bIndex.has(ab[1])) bubLinks.push({ source: bIndex.get(ab[0]), target: bIndex.get(ab[1]), n: n });
    });

    // dots: start on a sunflower spiral inside the bubble (oldest in the middle), then relax
    THEMES.forEach(function (t) {
      t.papers.forEach(function (p, j) {
        var r = (DOT + GAP) * 1.6 * Math.sqrt(j + 0.5), a = j * 2.39996;
        p.x = t.cx + r * Math.cos(a); p.y = t.cy + r * Math.sin(a);
      });
    });
    var dsim = d3.forceSimulation(papers)
      .force('x', d3.forceX(function (p) { return themeById.get(p.th).cx; }).strength(0.06))
      .force('y', d3.forceY(function (p) { return themeById.get(p.th).cy; }).strength(0.06))
      .force('link', d3.forceLink(links.map(function (l) { return { source: l.a, target: l.b, same: l.a.th === l.b.th }; }))
        .strength(function (l) { return l.same ? 0.04 : 0.015; }).distance(DOT * 3))
      .force('collide', d3.forceCollide(DOT + GAP).iterations(2))
      .stop();
    for (var k = 0; k < 300; k++) {
      dsim.tick();
      papers.forEach(function (p) {     // keep each dot inside its bubble
        var t = themeById.get(p.th), dx = p.x - t.cx, dy = p.y - t.cy, d = Math.sqrt(dx * dx + dy * dy),
            max = t.r - DOT - 5;
        if (d > max) { p.x = t.cx + dx / d * max; p.y = t.cy + dy / d * max; }
      });
    }
    papers.forEach(function (p) { p.map = { x: p.x, y: p.y }; });

    /* ---------- timeline layout ---------- */
    var years = papers.map(function (p) { return +p.yr; });
    var yMin = d3.min(years), yMax = d3.max(years);
    var TL_LEFT = 250, TL_RIGHT = 16, TL_TOP = 12;
    var colW = (W - TL_LEFT - TL_RIGHT) / (yMax - yMin + 1);
    var step = DOT * 2 + GAP;
    var perRow = Math.max(1, Math.floor((colW - 6) / step));
    var laneY = TL_TOP;
    THEMES.forEach(function (t) {
      var byYear = d3.group(t.papers, function (p) { return +p.yr; });
      var rows = 1;
      byYear.forEach(function (ps) { rows = Math.max(rows, Math.ceil(ps.length / perRow)); });
      t.laneTop = laneY;
      t.laneH = rows * step + 22;
      byYear.forEach(function (ps, yr) {
        ps.sort(function (a, b) { return a.d < b.d ? -1 : 1; });
        var n = ps.length;
        ps.forEach(function (p, j) {
          var row = Math.floor(j / perRow), col = j % perRow;
          var inRow = Math.min(perRow, n - row * perRow);
          var cx = TL_LEFT + (yr - yMin + 0.5) * colW;
          p.tl = {
            x: cx + (col - (inRow - 1) / 2) * step,
            y: t.laneTop + t.laneH / 2 + (row - (Math.ceil(n / perRow) - 1) / 2) * step
          };
        });
      });
      laneY += t.laneH;
    });
    var TL_H = laneY + 34;

    /* ---------- draw ---------- */
    svg.attr('viewBox', '0 0 ' + W + ' ' + (state.view === 'map' ? MAP_H : TL_H))
      .attr('preserveAspectRatio', 'xMidYMin meet');

    // map layers
    var gMap = svg.append('g').attr('class', 'rm-map');
    var gBands = gMap.append('g').attr('class', 'rm-bands');
    var gBub = gMap.append('g').attr('class', 'rm-bubbles');
    // timeline layers
    var gTl = svg.append('g').attr('class', 'rm-tl');
    // shared
    var gLinks = svg.append('g').attr('class', 'rm-links');
    var gDots = svg.append('g').attr('class', 'rm-dots');

    var maxBand = d3.max(bubLinks, function (l) { return l.n; }) || 1;
    gBands.selectAll('path').data(bubLinks).join('path')
      .attr('class', 'rm-band')
      .attr('d', function (l) {
        // neighbours: a gentle curve; themes further apart arc out around the
        // bubbles between them, away from the middle of the map
        var a = l.source, b = l.target, mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        var dx = b.x - a.x, dy = b.y - a.y, len = Math.sqrt(dx * dx + dy * dy) || 1;
        var near = len < cellW * 1.25, bend = near ? 0.1 : 0.32;
        var nx = -dy / len, ny = dx / len, cx0 = W / 2, cy0 = MAP_H / 2;
        if ((mx - cx0) * nx + (my - cy0) * ny < 0) { nx = -nx; ny = -ny; }
        var qx = mx + nx * len * bend, qy = my + ny * len * bend;
        return 'M' + a.x + ',' + a.y + 'Q' + qx + ',' + qy + ' ' + b.x + ',' + b.y;
      })
      .attr('stroke-width', function (l) { return 3 + 18 * l.n / maxBand; })
      .attr('data-a', function (l) { return l.source.t.id; })
      .attr('data-b', function (l) { return l.target.t.id; })
      .append('title').text(function (l) {
        return l.n + ' link' + (l.n > 1 ? 's' : '') + ' between ' + l.source.t.name + ' and ' + l.target.t.name;
      });

    var bubG = gBub.selectAll('g').data(bub).join('g')
      .attr('class', function (b) { return 'rm-bubble rm-t-' + b.t.id; })
      .attr('data-theme', function (b) { return b.t.id; })
      .attr('tabindex', 0).attr('role', 'button')
      .attr('aria-label', function (b) { return b.t.name + ': ' + b.t.papers.length + ' papers. Filter the list to this theme.'; });
    bubG.append('circle').attr('cx', function (b) { return b.x; }).attr('cy', function (b) { return b.y; })
      .attr('r', function (b) { return b.t.r; });
    var lab = bubG.append('text').attr('class', 'rm-blabel')
      .attr('x', function (b) { return b.x; }).attr('y', function (b) { return b.y - b.t.r - 10; })
      .attr('text-anchor', 'middle');
    lab.append('tspan').attr('class', 'rm-bname').text(function (b) { return b.t.name; });
    lab.append('tspan').attr('class', 'rm-bcount').attr('dx', 6).text(function (b) { return b.t.papers.length; });
    bubG.on('click', function (ev, b) { ev.stopPropagation(); toggleTheme(b.t.id, true); })
      .on('keydown', function (ev, b) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); toggleTheme(b.t.id, true); } })
      .on('mouseenter', function (ev, b) { if (!state.theme) highlightTheme(b.t.id); })
      .on('mouseleave', function () { if (!state.theme) highlightTheme(null); });

    // timeline scaffolding
    var lane = gTl.selectAll('g.rm-lane').data(THEMES).join('g')
      .attr('class', function (t) { return 'rm-lane rm-t-' + t.id; })
      .attr('data-theme', function (t) { return t.id; });
    lane.append('rect').attr('class', 'rm-lane-bg')
      .attr('x', 0).attr('width', W).attr('y', function (t) { return t.laneTop; }).attr('height', function (t) { return t.laneH; });
    var lname = lane.append('g').attr('class', 'rm-lane-name').attr('tabindex', 0).attr('role', 'button')
      .attr('aria-label', function (t) { return t.name + ': ' + t.papers.length + ' papers. Filter the list to this theme.'; })
      .on('click', function (ev, t) { ev.stopPropagation(); toggleTheme(t.id, true); })
      .on('keydown', function (ev, t) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); toggleTheme(t.id, true); } });
    lname.append('circle').attr('cx', 10).attr('cy', function (t) { return t.laneTop + t.laneH / 2; }).attr('r', 5);
    lname.append('text').attr('x', 22).attr('y', function (t) { return t.laneTop + t.laneH / 2; }).attr('dy', '0.35em')
      .text(function (t) { return t.name; })
      .append('tspan').attr('class', 'rm-bcount').attr('dx', 6).text(function (t) { return t.papers.length; });
    var axis = gTl.append('g').attr('class', 'rm-axis');
    d3.range(yMin, yMax + 1).forEach(function (yr) {
      var x = TL_LEFT + (yr - yMin + 0.5) * colW;
      axis.append('line').attr('x1', x - colW / 2).attr('x2', x - colW / 2).attr('y1', TL_TOP).attr('y2', laneY);
      axis.append('text').attr('x', x).attr('y', laneY + 20).attr('text-anchor', 'middle')
        .text((yr - yMin) % 2 === 0 || colW > 46 ? yr : '');
    });

    // dots
    var dots = gDots.selectAll('g').data(papers).join('g')
      .attr('class', function (p) { return 'rm-dot rm-t-' + p.th + (HOLLOW[p.pt] ? ' rm-hollow' : ''); })
      .attr('data-theme', function (p) { return p.th; })
      .attr('tabindex', 0).attr('role', 'button')
      .attr('aria-label', function (p) { return p.t + ' (' + p.yr + ')'; });
    dots.append('circle').attr('class', 'rm-hit').attr('r', DOT + 4);
    dots.append('circle').attr('class', 'rm-mark').attr('r', function (p) { return HOLLOW[p.pt] ? DOT - 1 : DOT; });

    function place(animate) {
      var key = state.view === 'map' ? 'map' : 'tl';
      if (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) animate = false;
      var sel = animate ? dots.transition().duration(650).ease(d3.easeCubicInOut) : dots;
      sel.attr('transform', function (p) { return 'translate(' + p[key].x + ',' + p[key].y + ')'; });
      var vb = '0 0 ' + W + ' ' + (state.view === 'map' ? MAP_H : TL_H);
      if (animate) svg.transition().duration(650).attr('viewBox', vb); else svg.attr('viewBox', vb);
      gMap.classed('rm-off', state.view !== 'map');
      gTl.classed('rm-off', state.view !== 'timeline');
      root.setAttribute('data-view', state.view);
      root.querySelectorAll('.rm-toggle button').forEach(function (b) {
        b.setAttribute('aria-selected', b.getAttribute('data-view') === state.view ? 'true' : 'false');
      });
      svg.attr('aria-label', state.view === 'map' ? 'Research map: publications grouped by theme' : 'Research timeline: publications by theme and year');
    }

    /* ---------- links on hover ---------- */
    function pos(p) { return state.view === 'map' ? p.map : p.tl; }
    function showLinks(p) {
      var data = p ? p.nb : [];
      gLinks.selectAll('path').data(data, function (n) { return n.p.k; }).join('path')
        .attr('class', 'rm-link')
        .attr('d', function (n) {
          var a = pos(p), b = pos(n.p), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
          var dx = b.x - a.x, dy = b.y - a.y, bend = 0.18;
          return 'M' + a.x + ',' + a.y + 'Q' + (mx - dy * bend) + ',' + (my + dx * bend) + ' ' + b.x + ',' + b.y;
        })
        .attr('stroke-width', function (n) { return 1 + n.l.s * 2.5; });
      var near = new Set(data.map(function (n) { return n.p.k; }));
      dots.classed('rm-near', function (d) { return near.has(d.k); })
        .classed('rm-active', function (d) { return p && d.k === p.k; });
      svg.classed('rm-focus', !!p);
    }

    /* ---------- tooltip and details card ---------- */
    function stageXY(p) {
      var pt = pos(p), box = svg.node().getBoundingClientRect(), vb = svg.node().viewBox.baseVal;
      var s = box.width / vb.width, sb = stage.getBoundingClientRect();
      return { x: box.left - sb.left + pt.x * s, y: box.top - sb.top + pt.y * s, s: s };
    }
    function showTip(p) {
      if (!p || state.open === p) { tip.hidden = true; return; }
      tip.textContent = p.t;
      tip.hidden = false;
      var c = stageXY(p), w = tip.offsetWidth, sw = stage.clientWidth;
      tip.style.left = Math.max(4, Math.min(sw - w - 4, c.x - w / 2)) + 'px';
      tip.style.top = (c.y - tip.offsetHeight - DOT * c.s - 8) + 'px';
    }
    function openCard(p) {
      state.open = p;
      if (!p) { card.hidden = true; dots.classed('rm-open', false); return; }
      tip.hidden = true;
      var t = themeById.get(p.th);
      var rel = p.nb.slice(0, 3).map(function (n) {
        return '<li><button type="button" data-k="' + esc(n.p.k) + '">' + esc(n.p.t) + '</button>' +
          (n.l.kw ? '<span class="rm-kw">' + esc(n.l.kw) + '</span>' : '') + '</li>';
      }).join('');
      card.innerHTML =
        '<button type="button" class="rm-close" aria-label="Close">×</button>' +
        '<div class="rm-card-theme rm-t-' + esc(t.id) + '"><i></i>' + esc(t.name) + '</div>' +
        '<h4><a href="' + esc(p.u) + '">' + esc(p.t) + '</a></h4>' +
        '<div class="rm-meta">' + esc(authorLine(p.a)) + '</div>' +
        '<div class="rm-meta"><em>' + esc(shortVenue(p.v)) + '</em>' + (p.v ? ' · ' : '') + esc(p.yr) + '</div>' +
        (p.s ? '<p>' + esc(p.s) + '</p>' : '') +
        '<div class="rm-card-links"><a href="' + esc(p.u) + '">Details</a>' +
        (p.p ? '<a href="' + esc(p.p) + '" target="_blank" rel="noopener">' + esc(p.pn || 'PDF') + '</a>' : '') + '</div>' +
        (rel ? '<div class="rm-rel-h">Related</div><ul class="rm-rel">' + rel + '</ul>' : '');
      card.hidden = false;
      card.style.maxHeight = Math.max(220, stage.clientHeight - 8) + 'px';
      card.scrollTop = 0;
      dots.classed('rm-open', function (d) { return d === p; });
      // beside the dot if a side has room, else below or above it; never over it
      var c = stageXY(p), cw = card.offsetWidth, ch = card.offsetHeight, sw = stage.clientWidth, sh = stage.clientHeight;
      var r = DOT * c.s + 10, left, top;
      if (c.x + r + cw <= sw) left = c.x + r;
      else if (c.x - r - cw >= 0) left = c.x - r - cw;
      if (left != null) top = Math.max(0, Math.min(sh - ch, c.y - ch / 2));
      else {
        left = Math.max(0, Math.min(sw - cw, c.x - cw / 2));
        top = c.y + r + ch <= sh ? c.y + r : Math.max(0, c.y - r - ch);
      }
      card.style.left = left + 'px';
      card.style.top = Math.max(0, top) + 'px';
      card.querySelector('.rm-close').addEventListener('click', function () { openCard(null); showLinks(null); });
      card.querySelectorAll('.rm-rel button').forEach(function (b) {
        b.addEventListener('click', function () {
          var q = byKey.get(b.getAttribute('data-k'));
          showLinks(q); openCard(q);
        });
      });
    }

    dots.on('mouseenter', function (ev, p) { state.hover = p; if (!state.open) showLinks(p); showTip(p); })
      .on('mouseleave', function () {
        state.hover = null; tip.hidden = true;
        showLinks(state.open);
      })
      .on('focus', function (ev, p) { if (!state.open) showLinks(p); showTip(p); })
      .on('blur', function () { tip.hidden = true; if (!state.open) showLinks(null); })
      .on('click', function (ev, p) {
        ev.stopPropagation();
        if (state.open === p) { openCard(null); showLinks(p); return; }
        showLinks(p); openCard(p);
      })
      .on('keydown', function (ev, p) {
        if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); showLinks(p); openCard(p); }
      });
    svg.on('click', function () { if (state.open) { openCard(null); showLinks(null); } });
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && state.open) { var p = state.open; openCard(null); showLinks(null); var n = dots.filter(function (d) { return d === p; }).node(); if (n) n.focus(); }
    });
    card.addEventListener('click', function (ev) { ev.stopPropagation(); });

    /* ---------- themes: highlight + filter the list ---------- */
    function highlightTheme(id) {
      svg.classed('rm-themed', !!id);
      svg.selectAll('[data-theme]').classed('rm-sel', function () { return id && this.getAttribute('data-theme') === id; });
      gBands.selectAll('path').classed('rm-sel', function (l) { return id && (l.source.t.id === id || l.target.t.id === id); });
      root.querySelectorAll('.rm-grid button').forEach(function (b) {
        b.classList.toggle('rm-sel', !!id && b.getAttribute('data-theme') === id);
      });
    }
    function setTheme(id, fromSelect) {
      state.theme = id;
      highlightTheme(id);
      clearBtn.hidden = !id;
      if (!fromSelect && select && window.jQuery) {
        jQuery(select).val(id ? '.theme-' + id : '').trigger('change');
      }
    }
    function toggleTheme(id, scroll) {
      var next = state.theme === id ? null : id;
      setTheme(next);
      openCard(null); showLinks(null);
      if (next && scroll) {
        var list = document.getElementById('container-publications');
        if (list) setTimeout(function () { list.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 250);
      }
    }
    clearBtn.addEventListener('click', function () { setTheme(null); });
    if (select) {
      select.addEventListener('change', function () {
        var v = select.value.replace('.theme-', '');
        if ((v || null) !== state.theme) setTheme(v || null, true);
      });
      if (window.jQuery) jQuery(select).on('change', function () {
        var v = select.value.replace('.theme-', '');
        if ((v || null) !== state.theme) setTheme(v || null, true);
      });
    }

    /* ---------- view toggle ---------- */
    root.querySelectorAll('.rm-toggle button').forEach(function (b) {
      b.addEventListener('click', function () {
        var v = b.getAttribute('data-view');
        if (v === state.view) return;
        state.view = v;
        openCard(null); showLinks(null); tip.hidden = true;
        place(true);
        try {
          var u = new URL(location.href);
          if (v === 'map') u.searchParams.delete('view'); else u.searchParams.set('view', v);
          history.replaceState(null, '', u);
        } catch (e) {}
      });
    });

    /* ---------- phones: a grid of theme bubbles ---------- */
    var maxN = d3.max(THEMES, function (t) { return t.papers.length; });
    var grid = root.querySelector('.rm-grid');
    grid.innerHTML = THEMES.map(function (t) {
      var d = Math.round(28 + 44 * Math.sqrt(t.papers.length / maxN));
      return '<button type="button" class="rm-t-' + esc(t.id) + '" data-theme="' + esc(t.id) + '">' +
        '<span class="rm-gb" style="width:' + d + 'px;height:' + d + 'px"></span>' +
        '<span class="rm-gname">' + esc(t.name) + '</span><span class="rm-gcount">' + t.papers.length + ' papers</span></button>';
    }).join('');
    grid.querySelectorAll('button').forEach(function (b) {
      b.addEventListener('click', function () { toggleTheme(b.getAttribute('data-theme'), true); });
    });

    place(false);
    window.addEventListener('resize', function () { tip.hidden = true; if (state.open) openCard(state.open); });
    root.classList.add('rm-ready');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
