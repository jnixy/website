/* Card feed for the OIS News and OIS Research pages: search, filters, paging,
   and (for news) one card per event. Each page passes its own config:

   containerId, jsonPath, noun ('stories'), searchFields, renderCard(item, related),
   filterField + filters [{value, label}]  buttons; the field may hold a string or a list
   selectField + selectLabel               optional dropdown built from the data
   groupField                              optional; items sharing a value become one card */

class NewsFeed {
  constructor(config) {
    this.config = Object.assign({ cardsPerPage: 12, noun: 'items', searchFields: ['title'], filters: [] }, config);
    this.root = document.getElementById(config.containerId);
    this.state = { query: '', filter: 'all', select: '', page: 1 };
    if (this.root) this.init();
  }

  async init() {
    try {
      const response = await fetch(this.config.jsonPath);
      if (!response.ok) throw new Error(response.statusText);
      const data = await response.json();
      this.items = (data.stories || []).sort((a, b) => new Date(b.date) - new Date(a.date));
      this.buildControls(data.generated_at);
      this.render();
    } catch (error) {
      console.error('Error loading feed:', error);
      this.root.innerHTML = '<div class="no-stories">This feed could not be loaded. Please try refreshing the page.</div>';
    }
  }

  values(item, field) {
    return [].concat(item[field] || []);
  }

  /* Controls are built once, so typing in the search box never loses focus. */
  buildControls(generatedAt) {
    const { config, state } = this;
    const esc = NewsFeed.escapeHtml;
    const used = new Set(this.items.flatMap(i => this.values(i, config.filterField)));
    const filters = config.filters.filter(f => used.has(f.value));

    let html = '<div class="news-controls"><div class="news-search-row">' +
      `<input type="search" class="news-search" placeholder="Search ${esc(config.noun)}" aria-label="Search ${esc(config.noun)}">`;
    if (config.selectField) {
      const options = Array.from(new Set(this.items.flatMap(i => this.values(i, config.selectField))))
        .sort((a, b) => a.localeCompare(b));
      html += `<select class="news-select" aria-label="${esc(config.selectLabel)}"><option value="">${esc(config.selectLabel)}</option>` +
        options.map(o => `<option value="${esc(o)}">${esc(o)}</option>`).join('') + '</select>';
    }
    html += '</div>';
    if (filters.length > 1) {
      html += '<div class="news-filters">' +
        [{ value: 'all', label: 'All' }].concat(filters).map(f =>
          `<button type="button" class="filter-btn" data-filter="${esc(f.value)}">${esc(f.label)}</button>`).join('') +
        '</div>';
    }
    html += '<div class="news-stats"><span class="news-count" aria-live="polite"></span>' +
      (generatedAt ? `<span>Updated ${NewsFeed.formatDate(generatedAt)}</span>` : '') +
      '</div></div><div class="news-grid" role="list"></div><nav class="pagination" aria-label="Pages"></nav>';
    this.root.innerHTML = html;

    const update = change => { Object.assign(state, change, { page: 1 }); this.render(); };
    this.root.querySelector('.news-search').addEventListener('input', e => update({ query: e.target.value }));
    const select = this.root.querySelector('.news-select');
    if (select) select.addEventListener('change', () => update({ select: select.value }));
    this.root.querySelectorAll('.filter-btn').forEach(btn =>
      btn.addEventListener('click', () => update({ filter: btn.dataset.filter })));
    this.root.querySelector('.pagination').addEventListener('click', e => {
      const btn = e.target.closest('button[data-page]');
      if (!btn) return;
      state.page = Number(btn.dataset.page);
      this.render();
      this.root.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  matching() {
    const { config, state } = this;
    const words = state.query.toLowerCase().split(/\s+/).filter(Boolean);
    return this.items.filter(item => {
      if (state.filter !== 'all' && !this.values(item, config.filterField).includes(state.filter)) return false;
      if (state.select && !this.values(item, config.selectField).includes(state.select)) return false;
      if (!words.length) return true;
      const text = config.searchFields.map(f => this.values(item, f).join(' ')).join(' ').toLowerCase();
      return words.every(w => text.includes(w));
    });
  }

  /* [[lead, ...related], ...]; the newest item leads and sets the card's position. */
  group(items) {
    const groups = new Map();
    items.forEach((item, i) => {
      const key = (this.config.groupField && item[this.config.groupField]) || `#${i}`;
      if (groups.has(key)) groups.get(key).push(item);
      else groups.set(key, [item]);
    });
    return Array.from(groups.values());
  }

  render() {
    const { config, state } = this;
    const items = this.matching();
    const cards = this.group(items);
    const pages = Math.max(1, Math.ceil(cards.length / config.cardsPerPage));
    const start = (state.page - 1) * config.cardsPerPage;

    this.root.querySelectorAll('.filter-btn').forEach(btn => {
      const active = btn.dataset.filter === state.filter;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active);
    });
    this.root.querySelector('.news-count').textContent = `${items.length} ${config.noun}` +
      (cards.length < items.length ? ` in ${cards.length} groups` : '');
    this.root.querySelector('.news-grid').innerHTML =
      cards.slice(start, start + config.cardsPerPage).map(c => config.renderCard(c[0], c.slice(1))).join('') ||
      `<div class="no-stories">No ${NewsFeed.escapeHtml(config.noun)} match. Try a different search or filter.</div>`;
    this.root.querySelector('.pagination').innerHTML = pages > 1 ? this.pagination(pages) : '';
  }

  pagination(pages) {
    const page = this.state.page;
    const btn = (label, target, extra) =>
      `<button type="button" class="pagination-btn${target === page && !extra ? ' active' : ''}" data-page="${target}" ${extra || ''}` +
      `${target === page && !extra ? 'aria-current="page"' : ''}>${label}</button>`;
    let html = btn('← Previous', page - 1, page === 1 ? 'disabled' : 'data-step');
    let last = 0;
    for (let i = 1; i <= pages; i++) {
      if (i !== 1 && i !== pages && Math.abs(i - page) > 2) continue;
      if (i - last > 1) html += '<span class="pagination-gap">…</span>';
      html += btn(i, i);
      last = i;
    }
    return html + btn('Next →', page + 1, page === pages ? 'disabled' : 'data-step');
  }

  static escapeHtml(text) {
    return String(text == null ? '' : text).replace(/[&<>"']/g, c =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  /* dateOnly: the value is a calendar date stored as midnight UTC, so read it in
     UTC -- otherwise U.S. visitors see the day before. */
  static formatDate(value, dateOnly) {
    const date = new Date(value);
    if (isNaN(date)) return 'Date unknown';
    const options = { month: 'short', day: 'numeric', year: 'numeric' };
    if (dateOnly) options.timeZone = 'UTC';
    return date.toLocaleDateString('en-US', options);
  }
}
