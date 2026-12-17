/**
 * MPV Dashboard — renders charts from /data/mpv-dashboard.json using
 * Plotly.js (loaded separately via CDN script tag). Theme-aware: reads
 * light/dark state the same way the rest of the site does and re-colors
 * charts if the theme toggles at runtime.
 */
(function () {
  var PALETTE = ['#4caf50', '#1565c0', '#c62828', '#ef6c00', '#7b1fa2', '#00897b', '#5e35b1', '#757575'];
  var DATA_URL = '/data/mpv-dashboard.json';

  function isDarkMode() {
    var root = document.documentElement;
    var body = document.body;
    if (root.classList.contains('dark') || body.classList.contains('dark')) return true;
    if (root.classList.contains('light') || body.classList.contains('light')) return false;
    return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  }

  function themeColors() {
    var dark = isDarkMode();
    return {
      font: dark ? '#e0e0e0' : '#1a1a1a',
      grid: dark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.08)',
      muted: dark ? '#999' : '#666'
    };
  }

  function baseLayout(extra) {
    var colors = themeColors();
    var layout = {
      paper_bgcolor: 'rgba(0,0,0,0)',
      plot_bgcolor: 'rgba(0,0,0,0)',
      font: { color: colors.font, size: 12 },
      margin: { t: 10, r: 20, l: 50, b: 40 },
      xaxis: { gridcolor: colors.grid, zerolinecolor: colors.grid },
      yaxis: { gridcolor: colors.grid, zerolinecolor: colors.grid },
      showlegend: false
    };
    return Object.assign(layout, extra || {});
  }

  var PLOTLY_CONFIG = { responsive: true, displayModeBar: false };

  function renderStats(data) {
    var stats = data.stats;
    var delta = stats.current_year_to_date - stats.prior_year_same_point;
    var deltaPct = stats.prior_year_same_point > 0
      ? Math.round((delta / stats.prior_year_same_point) * 100)
      : 0;
    var deltaClass = delta > 0 ? 'up' : (delta < 0 ? 'down' : '');
    var deltaSign = delta > 0 ? '+' : '';
    var asOfShort = formatDateTime(stats.as_of_date, { omitYear: true });

    var html = '' +
      '<div class="mpv-stat-tile">' +
        '<div class="mpv-stat-value">' + stats.total_incidents.toLocaleString() + '</div>' +
        '<div class="mpv-stat-label">Total Incidents (2013–present)</div>' +
      '</div>' +
      '<div class="mpv-stat-tile">' +
        '<div class="mpv-stat-value">' + stats.current_year_to_date.toLocaleString() + '</div>' +
        '<div class="mpv-stat-label">' + stats.current_year + ' YTD (as of ' + asOfShort + ')</div>' +
        '<div class="mpv-stat-delta ' + deltaClass + '">' + deltaSign + deltaPct + '% vs. ' + stats.prior_year + ' same point</div>' +
      '</div>' +
      '<div class="mpv-stat-tile">' +
        '<div class="mpv-stat-value">' + data.source_last_incident_date + '</div>' +
        '<div class="mpv-stat-label">Most Recent Incident</div>' +
      '</div>';

    document.getElementById('mpv-stats').innerHTML = html;
    document.getElementById('mpv-meta').innerHTML =
      escapeHtml(data.scope) + ' &middot; year-to-date figures use a ' + stats.lag_days +
      '-day reporting-lag adjustment, so both years are compared as of ' + asOfShort + '.<br>' +
      'Data: <a href="https://mappingpoliceviolence.org" target="_blank" rel="noopener">Mapping Police Violence</a> ' +
      '&middot; Dashboard generated ' + formatDateTime(data.generated_at) +
      ' &middot; <a class="mpv-download-link" href="https://airtable.com/appzVzSeINK1S3EVR/shroOenW19l1m3w0H/tblxearKzw8W7ViN8" target="_blank" rel="noopener">Download the full incident-level dataset</a>';
  }

  function escapeHtml(text) {
    if (!text) return '';
    var div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  function formatDateTime(iso, opts) {
    // Bare "YYYY-MM-DD" strings are parsed by `new Date()` as UTC midnight;
    // toLocaleDateString then renders in the browser's local timezone,
    // which rolls the displayed date back a day for any timezone west of
    // UTC. Force local-time parsing for date-only strings so the date
    // shown always matches the date the server meant.
    var parseTarget = (typeof iso === 'string' && iso.indexOf('T') === -1)
      ? iso + 'T00:00:00'
      : iso;
    var d = new Date(parseTarget);
    if (isNaN(d.getTime())) return iso;
    var fmt = { month: 'short', day: 'numeric' };
    if (!(opts && opts.omitYear)) fmt.year = 'numeric';
    return d.toLocaleDateString('en-US', fmt);
  }

  function renderYearlyTrend(data) {
    var years = data.yearly_counts.map(function (d) { return d.year; });
    var counts = data.yearly_counts.map(function (d) { return d.count; });
    Plotly.newPlot('chart-yearly', [{
      x: years,
      y: counts,
      type: 'bar',
      marker: { color: PALETTE[0] }
    }], baseLayout({ yaxis: { title: 'Incidents', gridcolor: themeColors().grid } }), PLOTLY_CONFIG);
  }

  function renderTrajectory(data) {
    var traj = data.cumulative_trajectory;
    var currentYear = data.stats.current_year;
    var traces = traj.series.map(function (s, i) {
      var isCurrent = s.year === currentYear;
      return {
        x: traj.months,
        y: s.cumulative_by_month,
        type: 'scatter',
        mode: 'lines+markers',
        name: String(s.year),
        line: { color: PALETTE[i % PALETTE.length], width: isCurrent ? 4 : 2 },
        opacity: isCurrent ? 1 : 0.55
      };
    });
    Plotly.newPlot('chart-trajectory', traces, baseLayout({
      showlegend: true,
      legend: { orientation: 'h', y: -0.2 },
      yaxis: { title: 'Cumulative Incidents', gridcolor: themeColors().grid }
    }), PLOTLY_CONFIG);
  }

  function renderBreakdown(elementId, breakdown) {
    var labels = breakdown.map(function (d) { return d.label; });
    var counts = breakdown.map(function (d) { return d.count; });
    Plotly.newPlot(elementId, [{
      x: counts,
      y: labels,
      type: 'bar',
      orientation: 'h',
      marker: { color: labels.map(function (_, i) { return PALETTE[i % PALETTE.length]; }) }
    }], baseLayout({
      margin: { t: 10, r: 20, l: 140, b: 40 },
      yaxis: { autorange: 'reversed', automargin: true, gridcolor: themeColors().grid }
    }), PLOTLY_CONFIG);
  }

  function renderHeatmap(data) {
    var hm = data.heatmap;
    var nWeeks = hm.counts[0].length;
    var weekIndices = [];
    for (var i = 0; i < nWeeks; i++) weekIndices.push(i);

    var titleEl = document.getElementById('heatmap-title');
    if (titleEl) titleEl.textContent = 'Daily Incidents — ' + hm.year + ' Calendar';

    Plotly.newPlot('chart-heatmap', [{
      z: hm.counts,
      x: weekIndices,
      y: hm.day_labels,
      type: 'heatmap',
      colorscale: [[0, 'rgba(76,175,80,0.08)'], [1, '#2e7d32']],
      showscale: false,
      hovertemplate: '%{y}, week of %{x}<br>%{z} incidents<extra></extra>'
    }], baseLayout({
      margin: { t: 10, r: 20, l: 50, b: 30 },
      xaxis: {
        tickvals: hm.month_starts.map(function (m) { return m.week_index; }),
        ticktext: hm.month_starts.map(function (m) { return m.month; }),
        gridcolor: themeColors().grid
      },
      yaxis: { autorange: 'reversed', gridcolor: themeColors().grid }
    }), PLOTLY_CONFIG);
  }

  function renderTopN(elementId, breakdown) {
    var top = breakdown.slice(0, 10).reverse();
    var labels = top.map(function (d) { return d.label; });
    var counts = top.map(function (d) { return d.count; });
    Plotly.newPlot(elementId, [{
      x: counts,
      y: labels,
      type: 'bar',
      orientation: 'h',
      marker: { color: PALETTE[0] }
    }], baseLayout({
      margin: { t: 10, r: 20, l: 190, b: 40 },
      yaxis: { automargin: true, gridcolor: themeColors().grid }
    }), PLOTLY_CONFIG);
  }

  function renderDisparity(data) {
    var rates = data.disparity_rates;
    var labels = rates.map(function (d) { return d.race; });
    var values = rates.map(function (d) { return d.rate_per_100k; });
    var colors = rates.map(function () { return PALETTE[2]; });

    Plotly.newPlot('chart-disparity', [{
      x: values,
      y: labels,
      type: 'bar',
      orientation: 'h',
      marker: { color: colors },
      hovertemplate: '%{y}: %{x} per 100,000<extra></extra>'
    }], baseLayout({
      margin: { t: 10, r: 20, l: 140, b: 40 },
      yaxis: { autorange: 'reversed', automargin: true, gridcolor: themeColors().grid },
      xaxis: { title: 'Rate per 100,000 population', gridcolor: themeColors().grid }
    }), PLOTLY_CONFIG);

    var highest = null;
    rates.forEach(function (r) {
      if (r.race !== 'White' && (!highest || r.disparity_vs_white > highest.disparity_vs_white)) highest = r;
    });
    var captionEl = document.getElementById('disparity-caption');
    if (captionEl && highest) {
      captionEl.textContent = highest.race + ' people are killed by police gunfire at ' +
        highest.disparity_vs_white.toFixed(1) + '× the per-capita rate of white people ' +
        '(2020 Census population; national figures, all years combined).';
    }
  }

  // ---- State map + linked yearly panel ----------------------------------
  // One map, two metrics (toggle): each state's 2013-to-last-full-year
  // trend from a quasi-Poisson fit (computed in the generator), or the
  // cumulative rate per 1M. Hovering a state redraws the bar panel beside
  // it; clicking pins that state so the panel stays put (and works on
  // touch screens, where there is no hover).
  var TREND_CAP = 10; // %/yr; colorscale saturates here so one outlier (e.g. ND) doesn't wash out the rest
  var stateView = { data: null, mode: 'trend', pinned: null, hovered: null };

  function signed(v) {
    return (v > 0 ? '+' : (v < 0 ? '\u2212' : '')) + Math.abs(v).toFixed(1);
  }

  function trendLabel(s) {
    if (s.trend_pct_per_year === null) return 'Too few incidents to estimate a trend';
    var text = signed(s.trend_pct_per_year) + '% per year (95% CI ' +
      signed(s.ci_low) + ' to ' + signed(s.ci_high) + ')';
    return s.significant ? text : text + ', not statistically significant';
  }

  function stateByCode(code) {
    var states = stateView.data.state_trends.states;
    for (var i = 0; i < states.length; i++) {
      if (states[i].state === code) return states[i];
    }
    return null;
  }

  // Trend colors live here so the map and the yearly bar panel stay in
  // lockstep: a state's bars take exactly the shade it has on the map.
  var TREND_BLUE = [21, 101, 192];  // #1565c0, decreases
  var TREND_RED = [198, 40, 40];    // #c62828, increases

  function trendMid(dark) { return dark ? [58, 58, 58] : [242, 242, 242]; }
  function trendGray(dark) { return dark ? '#4a4a4a' : '#d6d6d6'; }
  function rgbString(c) { return 'rgb(' + c.join(',') + ')'; }

  function trendColorscale(dark) {
    return [[0, rgbString(TREND_BLUE)], [0.5, rgbString(trendMid(dark))], [1, rgbString(TREND_RED)]];
  }

  function trendCap(states) {
    var maxAbs = states.reduce(function (m, s) {
      return s.significant ? Math.max(m, Math.abs(s.trend_pct_per_year)) : m;
    }, 1);
    return Math.min(TREND_CAP, Math.ceil(maxAbs));
  }

  // Same linear interpolation Plotly applies along trendColorscale().
  function trendFill(entry, cap, dark) {
    if (!entry.significant) return trendGray(dark);
    var t = Math.max(0, Math.min(1, (entry.trend_pct_per_year + cap) / (2 * cap)));
    var from = t < 0.5 ? TREND_BLUE : trendMid(dark);
    var to = t < 0.5 ? trendMid(dark) : TREND_RED;
    var f = t < 0.5 ? t / 0.5 : (t - 0.5) / 0.5;
    return rgbString(from.map(function (v, i) { return Math.round(v + (to[i] - v) * f); }));
  }

  function withAlpha(rgb, alpha) {
    if (rgb.charAt(0) === '#') {
      var n = parseInt(rgb.slice(1), 16);
      rgb = 'rgb(' + [(n >> 16) & 255, (n >> 8) & 255, n & 255].join(',') + ')';
    }
    return rgb.replace('rgb(', 'rgba(').replace(')', ',' + alpha + ')');
  }

  function outlineWidths(states) {
    return states.map(function (s) { return s.state === stateView.pinned ? 2.5 : 0.5; });
  }

  function renderStateMap() {
    var data = stateView.data;
    var states = data.state_trends.states;
    var colors = themeColors();
    var dark = isDarkMode();
    var outline = dark ? '#e0e0e0' : '#1a1a1a';
    var traces;

    function lineFor(subset) {
      return {
        color: subset.map(function (s) { return s.state === stateView.pinned ? outline : colors.grid; }),
        width: outlineWidths(subset)
      };
    }

    if (stateView.mode === 'trend') {
      var sig = states.filter(function (s) { return s.significant; });
      var nonsig = states.filter(function (s) { return !s.significant; });
      var cap = trendCap(states);
      traces = [{
        type: 'choropleth',
        locationmode: 'USA-states',
        locations: nonsig.map(function (s) { return s.state; }),
        z: nonsig.map(function () { return 0; }),
        customdata: nonsig.map(function (s) { return [s.name, trendLabel(s)]; }),
        colorscale: [[0, trendGray(dark)], [1, trendGray(dark)]],
        showscale: false,
        marker: { line: lineFor(nonsig) },
        hovertemplate: '<b>%{customdata[0]}</b><br>%{customdata[1]}<extra></extra>'
      }, {
        type: 'choropleth',
        locationmode: 'USA-states',
        locations: sig.map(function (s) { return s.state; }),
        z: sig.map(function (s) { return s.trend_pct_per_year; }),
        customdata: sig.map(function (s) { return [s.name, trendLabel(s)]; }),
        zmin: -cap,
        zmax: cap,
        zmid: 0,
        colorscale: trendColorscale(dark),
        marker: { line: lineFor(sig) },
        colorbar: {
          orientation: 'h',
          x: 0.5,
          y: -0.02,
          yanchor: 'top',
          len: 0.55,
          thickness: 12,
          title: { text: 'Avg. change per year', side: 'top', font: { color: colors.font, size: 11 } },
          tickfont: { color: colors.font, size: 11 },
          ticksuffix: '%',
          tickprefix: ''
        },
        hovertemplate: '<b>%{customdata[0]}</b><br>%{customdata[1]}<extra></extra>'
      }];
    } else {
      traces = [{
        type: 'choropleth',
        locationmode: 'USA-states',
        locations: states.map(function (s) { return s.state; }),
        z: states.map(function (s) { return s.rate_per_million; }),
        customdata: states.map(function (s) { return [s.name, s.total, s.population]; }),
        colorscale: [[0, 'rgba(198,40,40,0.08)'], [1, PALETTE[2]]],
        marker: { line: lineFor(states) },
        colorbar: {
          orientation: 'h',
          x: 0.5,
          y: -0.02,
          yanchor: 'top',
          len: 0.55,
          thickness: 12,
          title: { text: 'Per 1,000,000 (all years)', side: 'top', font: { color: colors.font, size: 11 } },
          tickfont: { color: colors.font, size: 11 }
        },
        hovertemplate: '<b>%{customdata[0]}</b>: %{z} per 1,000,000<br>' +
          '%{customdata[1]:,} incidents / %{customdata[2]:,} population<extra></extra>'
      }];
    }

    var grayKey = document.getElementById('state-gray-key');
    if (grayKey) grayKey.style.visibility = stateView.mode === 'trend' ? 'visible' : 'hidden';
    var swatch = document.getElementById('state-gray-swatch');
    if (swatch) swatch.style.background = trendGray(dark);

    Plotly.react('chart-states', traces, baseLayout({
      margin: { t: 0, r: 0, l: 0, b: 60 },
      geo: {
        scope: 'usa',
        bgcolor: 'rgba(0,0,0,0)',
        lakecolor: 'rgba(0,0,0,0)',
        landcolor: 'rgba(0,0,0,0)',
        subunitcolor: colors.grid
      }
    }), PLOTLY_CONFIG);

    renderStateCaption();
  }

  function renderStateDetail() {
    var data = stateView.data;
    var meta = data.state_trends;
    var code = stateView.hovered || stateView.pinned;
    var entry = code ? stateByCode(code) : null;
    var colors = themeColors();
    var years = meta.years;
    var counts, name, subtitle;

    if (entry) {
      counts = entry.counts;
      name = entry.name;
      subtitle = stateView.mode === 'trend'
        ? trendLabel(entry)
        : entry.rate_per_million.toFixed(1) + ' per 1,000,000 (' + entry.total.toLocaleString() + ' incidents)';
    } else {
      var byYear = {};
      data.yearly_counts.forEach(function (d) { byYear[d.year] = d.count; });
      counts = years.map(function (y) { return byYear[y] || 0; });
      name = 'United States';
      subtitle = 'All states combined';
    }

    // In trend mode a state's bars match its map shade (red/blue/gray).
    // The national view and rate mode keep the site's green: it isn't on
    // the trend scale, so it can't be misread as a trend classification,
    // and it matches the national "Incidents by Year" chart above.
    var barColor = (entry && stateView.mode === 'trend')
      ? trendFill(entry, trendCap(meta.states), isDarkMode())
      : PALETTE[0];

    var partialLabel = meta.partial_year + ' (through ' + formatDateTime(data.source_last_incident_date, { omitYear: true }) + ')';
    var traces = [{
      type: 'bar',
      x: years,
      y: counts,
      marker: {
        color: years.map(function (y) { return y === meta.partial_year ? withAlpha(barColor, 0.4) : barColor; })
      },
      customdata: years.map(function (y) { return y === meta.partial_year ? partialLabel : String(y); }),
      hovertemplate: '%{customdata}: %{y} incidents<extra></extra>'
    }];

    if (entry && stateView.mode === 'trend' && entry.beta1 !== null) {
      var fitYears = years.filter(function (y) { return y >= meta.fit_years[0] && y <= meta.fit_years[1]; });
      traces.push({
        type: 'scatter',
        mode: 'lines',
        x: fitYears,
        y: fitYears.map(function (y) { return Math.exp(entry.beta0 + entry.beta1 * y); }),
        // Neutral line: a red/blue line would vanish against same-colored bars.
        line: { color: colors.font, width: 2, dash: entry.significant ? 'solid' : 'dot' },
        hovertemplate: 'Fitted trend, %{x}: %{y:.1f}<extra></extra>'
      });
    }

    Plotly.react('chart-state-detail', traces, baseLayout({
      margin: { t: 10, r: 10, l: 50, b: 35 },
      xaxis: { gridcolor: colors.grid, zerolinecolor: colors.grid, dtick: 2, tickfont: { size: 11 } },
      yaxis: { title: 'Incidents', gridcolor: colors.grid, zerolinecolor: colors.grid, rangemode: 'tozero' },
      bargap: 0.2
    }), PLOTLY_CONFIG);

    document.getElementById('state-detail-name').textContent = name;
    document.getElementById('state-detail-sub').textContent = subtitle;

    var hint = document.getElementById('state-detail-hint');
    if (hint) {
      hint.textContent = stateView.pinned
        ? 'Showing ' + stateByCode(stateView.pinned).name + '. Click it again to return to the national view.'
        : 'Hover over a state to see its yearly counts; click or tap to keep it selected.';
    }
  }

  function renderStateCaption() {
    var meta = stateView.data.state_trends;
    var states = meta.states;
    var captionEl = document.getElementById('state-map-caption');
    if (!captionEl) return;

    if (stateView.mode === 'trend') {
      var up = states.filter(function (s) { return s.significant && s.trend_pct_per_year > 0; }).length;
      var down = states.filter(function (s) { return s.significant && s.trend_pct_per_year < 0; }).length;
      var tested = states.filter(function (s) { return s.trend_pct_per_year !== null; }).length;
      var chance = tested * meta.alpha;
      var chanceText = Math.floor(chance) === Math.ceil(chance)
        ? String(chance) : Math.floor(chance) + '\u2013' + Math.ceil(chance);
      captionEl.textContent = 'Shading shows each state\u2019s estimated average annual change in fatal ' +
        'shootings, ' + meta.fit_years[0] + '\u2013' + meta.fit_years[1] + ', from a quasi-Poisson ' +
        'regression of yearly counts on year, with p-values and 95% intervals from a t distribution (' +
        meta.partial_year + ' is incomplete, so it is shown in the bar chart but left out of the fit). ' +
        up + ' states show a statistically significant increase and ' + down + ' a significant decrease. ' +
        'Gray states\u2019 trends can\u2019t be distinguished from zero (p \u2265 ' + meta.alpha + '), or they had ' +
        'fewer than ' + meta.min_incidents + ' incidents to estimate one. Because ' + tested + ' jurisdictions are ' +
        'tested at once, about ' + chanceText + ' would cross p < ' + meta.alpha + ' by chance alone even if none ' +
        'had a real trend, so read borderline states with caution. ' +
        'The color scale stops at \u00b1' + TREND_CAP + '%/yr; hover for exact values. State populations are ' +
        'held at a single year, so a trend in counts is also a trend in the per-capita rate.';
    } else {
      var highest = states.slice().sort(function (a, b) { return b.rate_per_million - a.rate_per_million; })[0];
      captionEl.textContent = highest.name + ' has the highest rate in this period, ' +
        highest.rate_per_million.toFixed(1) + ' per 1,000,000 (2020 Census population; ' +
        'all years combined). Low-population states (and DC) can swing to extreme ' +
        'per-capita rates on a relatively small number of incidents, so treat rankings among ' +
        'them with caution.';
    }
  }

  function initStateSection(data) {
    stateView.data = data;
    var years = data.state_trends.years;
    var titleEl = document.getElementById('state-map-title');
    if (titleEl) titleEl.textContent = 'Fatal Shootings by State, ' + years[0] + '\u2013' + years[years.length - 1];

    renderStateMap();
    renderStateDetail();

    var mapEl = document.getElementById('chart-states');
    mapEl.on('plotly_hover', function (ev) {
      var pt = ev.points && ev.points[0];
      if (!pt || pt.location === stateView.hovered) return;
      stateView.hovered = pt.location;
      renderStateDetail();
    });
    mapEl.on('plotly_unhover', function () {
      stateView.hovered = null;
      renderStateDetail();
    });
    mapEl.on('plotly_click', function (ev) {
      var pt = ev.points && ev.points[0];
      if (!pt) return;
      stateView.pinned = stateView.pinned === pt.location ? null : pt.location;
      stateView.hovered = null;
      renderStateMap();
      renderStateDetail();
    });

    var buttons = document.querySelectorAll('.mpv-toggle-btn');
    Array.prototype.forEach.call(buttons, function (btn) {
      btn.addEventListener('click', function () {
        if (btn.getAttribute('data-mode') === stateView.mode) return;
        stateView.mode = btn.getAttribute('data-mode');
        Array.prototype.forEach.call(buttons, function (b) {
          var active = b === btn;
          b.classList.toggle('active', active);
          b.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
        renderStateMap();
        renderStateDetail();
      });
    });
  }

  function renderArrestRate(data) {
    var trend = data.arrest_rate_trend;
    var years = trend.years;
    var excluded = trend.excluded_years || [];
    // Full year range including any excluded years, so a skipped year
    // shows as a visible break in the line rather than a smoothed-over gap.
    // (No years are currently excluded — every year 2013-2025 has data.)
    var minYear = years[0], maxYear = years[years.length - 1];
    var allYears = [];
    for (var y = minYear; y <= maxYear; y++) allYears.push(y);

    var raceColors = { White: '#757575', Black: PALETTE[1], Other: PALETTE[4] };
    var raceOrder = ['White', 'Black', 'Other'];
    var traces = raceOrder.map(function (race) {
      var byYear = {};
      trend.series[race].forEach(function (p) { byYear[p.year] = p.rate_per_100k_arrests; });
      return {
        x: allYears,
        y: allYears.map(function (y) { return excluded.indexOf(y) >= 0 ? null : byYear[y]; }),
        type: 'scatter',
        mode: 'lines+markers',
        name: race,
        connectgaps: false,
        line: { color: raceColors[race], width: 3 },
        hovertemplate: race + ', %{x}: %{y} per 100,000 arrests<extra></extra>'
      };
    });

    Plotly.newPlot('chart-arrest-rate', traces, baseLayout({
      showlegend: true,
      legend: { orientation: 'h', y: -0.2 },
      margin: { t: 10, r: 20, l: 60, b: 40 },
      xaxis: { title: 'Year', dtick: 1, gridcolor: themeColors().grid },
      yaxis: { title: 'Rate per 100,000 arrests', gridcolor: themeColors().grid }
    }), PLOTLY_CONFIG);

    var captionEl = document.getElementById('arrest-rate-caption');
    if (captionEl) {
      captionEl.textContent = 'FBI arrest data reports race and Hispanic ethnicity separately, not ' +
        'cross-tabulated, so Hispanic isn\'t broken out here (unlike the population-based chart above) ' +
        '— FBI\'s "White" and "Black" arrest figures include Hispanic individuals of those races, while ' +
        'the shooting counts above do not (a known limitation of the available public data, not ' +
        'something we can cleanly correct). "Other" combines FBI\'s American Indian/Alaska Native, ' +
        'Asian, and Native Hawaiian/Pacific Islander arrest categories, matching how the source reports ' +
        'them. 2021 arrest figures should be read with some caution: that year fell during the ' +
        'roughest stretch of FBI\'s transition from the old Summary Reporting System to NIBRS, when ' +
        'participating-agency coverage dropped sharply, making that year\'s national estimate less ' +
        'reliable than surrounding years.';
    }
  }

  function renderAll(data) {
    renderStats(data);
    renderYearlyTrend(data);
    renderTrajectory(data);
    renderBreakdown('chart-encounter', data.encounter_breakdown);
    renderBreakdown('chart-weapon', data.weapon_breakdown);
    renderHeatmap(data);
    renderDisparity(data);
    renderArrestRate(data);
    initStateSection(data);
    renderTopN('chart-agencies', data.top_agencies);
  }

  function relayoutAllForTheme() {
    var ids = ['chart-yearly', 'chart-trajectory', 'chart-encounter',
      'chart-weapon', 'chart-heatmap', 'chart-disparity', 'chart-arrest-rate', 'chart-agencies'];
    var colors = themeColors();
    ids.forEach(function (id) {
      var el = document.getElementById(id);
      if (el && el.data) {
        Plotly.relayout(id, {
          'font.color': colors.font,
          'xaxis.gridcolor': colors.grid,
          'yaxis.gridcolor': colors.grid
        });
      }
    });

    // The state map and its linked panel carry theme colors inside their
    // traces (gray fill, outlines, colorbar, title), so redraw them whole.
    if (stateView.data) {
      renderStateMap();
      renderStateDetail();
    }
  }

  function init() {
    var container = document.getElementById('mpv-dashboard');
    fetch(DATA_URL)
      .then(function (response) {
        if (!response.ok) throw new Error('HTTP ' + response.status);
        return response.json();
      })
      .then(function (data) {
        document.getElementById('mpv-dashboard-content').style.display = '';
        document.getElementById('mpv-loading').style.display = 'none';
        renderAll(data);

        // Re-color charts if the site's theme toggles at runtime.
        var observer = new MutationObserver(relayoutAllForTheme);
        observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
        if (window.matchMedia) {
          window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', relayoutAllForTheme);
        }
      })
      .catch(function (error) {
        console.error('Error loading MPV dashboard data:', error);
        document.getElementById('mpv-loading').style.display = 'none';
        var errEl = document.getElementById('mpv-error');
        errEl.style.display = '';
        errEl.textContent = 'Could not load dashboard data (' + error.message + '). Please try again later.';
      });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
