---
title: "Police Shooting Research Tracker"
summary: "Academic publications on police shootings, use of force, and accountability"
type: page
reading_time: false
share: false
profile: false
comments: false
---

This page tracks academic publications on police shootings, use of force, and police accountability. It is updated weekly. [Subscribe by RSS](/data/police-shooting-research.xml).

Articles come from OpenAlex and PubMed, limited to a set list of criminology, public policy, sociology, and public health journals. An AI model (Claude) screens them for relevance and assigns the topic labels, so expect an occasional mistake.

{{% alert note %}}
Looking for news coverage? Check out my [news tracker](/police-shooting-news/).
{{% /alert %}}

<link rel="stylesheet" href="/css/news-feed.css">

<div id="research-feed" class="news-feed-container">
  <div class="news-loading">
    <p>Loading latest research...</p>
  </div>
</div>

<script src="/js/news-feed.js"></script>
<script>
(function() {
  var esc = NewsFeed.escapeHtml;
  // Same labels as TOPICS in scripts/generate_police_shooting_research.py
  var TOPICS = ['Deadly force', 'Use of force', 'Race & disparities', 'Health effects', 'Body-worn cameras',
    'Accountability & misconduct', 'Public opinion', 'Training & de-escalation', 'Pursuits', 'Officer safety'];

  function renderCard(paper) {
    return '<article class="news-card' + (paper.priority ? ' featured' : '') + '" role="listitem">' +
      '<div class="card-header"><div class="card-source">' + esc(paper.journal) + '</div>' +
        (paper.priority ? '<span class="featured-badge">★ Key Journal</span>' : '') + '</div>' +
      '<div class="card-body">' +
        '<h3 class="card-title"><a href="' + esc(paper.url) + '" target="_blank" rel="noopener">' + esc(paper.title) + '</a></h3>' +
        '<p class="card-authors">' + esc(paper.authors) + '</p>' +
        (paper.abstract ? '<details class="card-more"><summary>Abstract</summary><p>' + esc(paper.abstract) + '</p></details>' : '') +
        '<div class="card-topics">' + (paper.topics || []).map(function(t) {
          return '<span class="topic-tag">' + esc(t) + '</span>';
        }).join('') + '</div>' +
      '</div>' +
      '<div class="card-footer"><span class="card-date">' + NewsFeed.formatDate(paper.date, true) + '</span></div>' +
    '</article>';
  }

  new NewsFeed({
    containerId: 'research-feed',
    jsonPath: '/data/police-shooting-research.json',
    noun: 'papers',
    searchFields: ['title', 'all_authors', 'authors', 'journal', 'abstract', 'topics'],
    filterField: 'topics',
    filters: TOPICS.map(function(t) { return { value: t, label: t }; }),
    selectField: 'journal',
    selectLabel: 'All journals',
    renderCard: renderCard
  });
})();
</script>
