---
title: "U.S. Police Shooting News Tracker"
summary: "News coverage of police shootings in the United States, updated daily"
type: page
reading_time: false
share: false
profile: false
comments: false
---

This page collects news coverage of police shootings in the United States, including what happens afterward: investigations, lawsuits, criminal charges, and policy changes. It is updated daily. [Subscribe by RSS](/data/police-shooting-news.xml).

Headlines come from Google News. An AI model (Claude) screens them for relevance, sorts them into categories, and groups stories about the same shooting, so expect an occasional mistake. This is a sample of news coverage, not a count of police shootings; for that, see the [OIS Dashboard](/police-shooting-dashboard/).

{{% alert note %}}
Looking for academic research on police shootings? Check out my [research tracker](/police-shooting-research/).
{{% /alert %}}

<link rel="stylesheet" href="/css/news-feed.css">

<div id="news-feed" class="news-feed-container">
  <div class="news-loading">
    <p>Loading latest stories...</p>
  </div>
</div>

<script src="/js/news-feed.js"></script>
<script>
(function() {
  var esc = NewsFeed.escapeHtml;
  var CATEGORIES = [
    { value: 'incident', label: 'Incidents' },
    { value: 'investigation', label: 'Investigations' },
    { value: 'legal', label: 'Legal' },
    { value: 'accountability', label: 'Accountability' },
    { value: 'research', label: 'Data & research' }
  ];
  var BADGES = { incident: 'Incident', investigation: 'Investigation', legal: 'Legal', accountability: 'Accountability', research: 'Data & research' };

  function link(story, text) {
    return '<a href="' + esc(story.url) + '" target="_blank" rel="noopener">' + text + '</a>';
  }

  function renderCard(story, related) {
    var more = '';
    if (related.length) {
      more = '<details class="card-more"><summary>' + related.length + ' related ' + (related.length === 1 ? 'story' : 'stories') + '</summary><ul>' +
        related.map(function(s) {
          return '<li>' + link(s, esc(s.title)) + ' <span>' + esc(s.source) + ', ' + NewsFeed.formatDate(s.date) + '</span></li>';
        }).join('') + '</ul></details>';
    }
    return '<article class="news-card" role="listitem">' +
      '<div class="card-header"><div class="card-source">' + esc(story.source) + '</div></div>' +
      '<div class="card-body"><h3 class="card-title">' + link(story, esc(story.title)) + '</h3>' + more + '</div>' +
      '<div class="card-footer">' +
        '<span class="card-date">' + NewsFeed.formatDate(story.date) + '</span>' +
        '<span class="mention-type-badge mention-type-' + esc(story.category) + '">' + esc(BADGES[story.category] || story.category) + '</span>' +
      '</div>' +
    '</article>';
  }

  new NewsFeed({
    containerId: 'news-feed',
    jsonPath: '/data/police-shooting-news.json',
    noun: 'stories',
    searchFields: ['title', 'source'],
    filterField: 'category',
    filters: CATEGORIES,
    groupField: 'event',
    renderCard: renderCard
  });
})();
</script>
