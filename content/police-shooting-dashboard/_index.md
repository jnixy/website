---
title: "Fatal Officer-Involved Shooting Dashboard"
summary: "Interactive dashboard of national police-involved shooting trends, built on the Mapping Police Violence dataset"
type: page
reading_time: false
share: true
profile: false
comments: false
---

An interactive look at national trends in fatal police shootings, built with the [Mapping Police Violence](https://mappingpoliceviolence.org) dataset (updated weekly). MPV moved from mappingpoliceviolence.us to mappingpoliceviolence.org (Campaign Zero) in 2026; this dashboard switched over in October 2026.

{{% alert note %}}
Looking for recent news or academic research on police shootings instead? See the [news tracker](/police-shooting-news/) and [research tracker](/police-shooting-research/).
{{% /alert %}}

---

<link rel="stylesheet" href="/css/mpv-dashboard.css">

<div id="mpv-dashboard" class="mpv-dashboard-container">
  <div id="mpv-loading" class="mpv-loading">
    <p>Loading dashboard data...</p>
  </div>
  <div id="mpv-error" class="mpv-error" style="display:none;"></div>
  <div id="mpv-dashboard-content" style="display:none;">
    <div id="mpv-meta" class="mpv-meta"></div>
    <div id="mpv-stats" class="mpv-stats-row"></div>
    <div class="mpv-chart-grid">
      <div class="mpv-chart-card">
        <h3 class="mpv-chart-title">Incidents by Year</h3>
        <div id="chart-yearly" class="mpv-chart"></div>
      </div>
      <div class="mpv-chart-card">
        <h3 class="mpv-chart-title">Cumulative Incidents by Year (Year-over-Year Trajectory)</h3>
        <div id="chart-trajectory" class="mpv-chart"></div>
      </div>
    </div>
    <div class="mpv-chart-grid">
      <div class="mpv-chart-card">
        <h3 class="mpv-chart-title" id="heatmap-title">Daily Incidents Calendar</h3>
        <div id="chart-heatmap" class="mpv-chart"></div>
        <p class="mpv-chart-note">Most recent ~2 weeks may be undercounted due to MPV's reporting lag.</p>
      </div>
    </div>
    <div class="mpv-chart-grid">
      <div class="mpv-chart-card">
        <h3 class="mpv-chart-title" id="state-map-title">Fatal Shootings by State</h3>
        <div class="mpv-toggle" role="group" aria-label="State map metric">
          <button type="button" class="mpv-toggle-btn active" data-mode="trend" aria-pressed="true">Trend since 2013</button>
          <button type="button" class="mpv-toggle-btn" data-mode="rate" aria-pressed="false">Rate per 1M (all years)</button>
        </div>
        <div class="mpv-state-layout">
          <div>
            <div id="chart-states" class="mpv-chart mpv-state-map"></div>
            <p class="mpv-chart-hint" id="state-gray-key"><span class="mpv-swatch" id="state-gray-swatch"></span>Gray: no statistically significant trend</p>
          </div>
          <div class="mpv-state-detail">
            <div class="mpv-state-detail-name" id="state-detail-name"></div>
            <div class="mpv-state-detail-sub" id="state-detail-sub"></div>
            <div id="chart-state-detail" class="mpv-chart"></div>
            <p class="mpv-chart-hint" id="state-detail-hint">Hover over a state to see its yearly counts; click or tap to keep it selected.</p>
          </div>
        </div>
        <p class="mpv-chart-note" id="state-map-caption"></p>
      </div>
    </div>
    <div class="mpv-chart-grid mpv-two-col">
      <div class="mpv-chart-card">
        <h3 class="mpv-chart-title">Circumstances of Encounter</h3>
        <div id="chart-encounter" class="mpv-chart"></div>
      </div>
      <div class="mpv-chart-card">
        <h3 class="mpv-chart-title">Alleged Weapon</h3>
        <div id="chart-weapon" class="mpv-chart"></div>
      </div>
    </div>
    <div class="mpv-chart-grid">
      <div class="mpv-chart-card">
        <h3 class="mpv-chart-title">Fatal Shootings per 100,000 Population, by Race</h3>
        <div id="chart-disparity" class="mpv-chart"></div>
        <p class="mpv-chart-note" id="disparity-caption"></p>
      </div>
    </div>
    <div class="mpv-chart-grid">
      <div class="mpv-chart-card">
        <h3 class="mpv-chart-title">Fatal Shootings per 100,000 Arrests, by Race (2013–2025)</h3>
        <div id="chart-arrest-rate" class="mpv-chart"></div>
        <p class="mpv-chart-note" id="arrest-rate-caption"></p>
      </div>
    </div>
    <div class="mpv-chart-grid">
      <div class="mpv-chart-card">
        <h3 class="mpv-chart-title">Top 10 Agencies</h3>
        <div id="chart-agencies" class="mpv-chart"></div>
      </div>
    </div>
  </div>
</div>
<script src="https://cdn.plot.ly/plotly-2.35.2.min.js"></script>
<script src="/js/mpv-dashboard.js"></script>
