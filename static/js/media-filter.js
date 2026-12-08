/* Filtering and paging for the In the Media page.
   Cards are rendered by Hugo (layouts/shortcodes/media-list.html); without JS all cards stay visible. */
(function () {
  var PER_PAGE = 12;
  var root = document.getElementById('media-feed');
  if (!root) return;
  var grid = root.querySelector('.news-grid[role="list"]');
  var cards = Array.prototype.slice.call(grid.querySelectorAll('.news-card'));
  var pager = root.querySelector('.pagination');
  var count = root.querySelector('.media-count');
  var filter = 'all', page = 1;

  function matches(card) {
    return filter === 'all' || card.dataset.types.split(' ').indexOf(filter) !== -1;
  }

  function button(label, target, opts) {
    var b = document.createElement('button');
    b.className = 'pagination-btn' + (opts.active ? ' active' : '');
    b.textContent = label;
    b.disabled = !!opts.disabled;
    b.addEventListener('click', function () {
      page = target; render();
      root.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    return b;
  }

  function render() {
    var shown = cards.filter(matches);
    var pages = Math.max(1, Math.ceil(shown.length / PER_PAGE));
    page = Math.min(page, pages);
    cards.forEach(function (c) { c.hidden = true; });
    shown.slice((page - 1) * PER_PAGE, page * PER_PAGE).forEach(function (c) { c.hidden = false; });
    count.textContent = shown.length;

    pager.innerHTML = '';
    pager.hidden = pages < 2;
    if (pages < 2) return;
    pager.appendChild(button('← Previous', page - 1, { disabled: page === 1 }));
    for (var i = 1; i <= pages; i++) pager.appendChild(button(String(i), i, { active: i === page }));
    pager.appendChild(button('Next →', page + 1, { disabled: page === pages }));
  }

  root.querySelectorAll('.filter-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      root.querySelectorAll('.filter-btn').forEach(function (b) { b.classList.toggle('active', b === btn); });
      filter = btn.dataset.filter; page = 1; render();
    });
  });

  render();
})();
