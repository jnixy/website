# website

My personal website, where I blog occasionally and (whenever possible) post non-paywalled versions of my published papers. I also started posting conference presentations and teaching materials here in 2022.
## Adding a media mention

The [In the Media](https://jnix.netlify.app/media/) page is built by Hugo from `data/media.yaml`. To add an article, paste a new entry at the top of that file:

```yaml
- title: "Headline of the article"
  source: "Outlet Name"
  date: "2026-12-06"            # YYYY-MM-DD
  url: "https://..."
  type: [quoted]                # one or more of: quoted, cited, byline
  topics: ["police", "use of force"]   # up to 4 are shown
  # featured: true              # optional: pins the card in a Featured section
```

The page sorts by date, adds filter buttons only for types that are in use, and pages 12 cards at a time (`static/js/media-filter.js`). Card markup is in `layouts/partials/media-card.html`.

## Research map and timeline

The map and timeline at the top of the [Publications](https://jnix.netlify.app/publication/) page group papers by research theme. Each paper names its theme in its front matter (`content/publication/<paper>/index.md`), on the line next to `tags`:

```toml
research_themes = ["force"]      # TOML pages (+++)
```
```yaml
research_themes: ["force"]       # YAML pages (---)
```

Theme ids, names and colors are in `data/research_themes.yaml`: `force`, `legitimacy`, `officers`, `sak`, `operations`, `methods`. A paper without a theme shows up in a grey "Other" group.

The lines between related papers come from `data/research_links.json`, which compares the papers' titles, summaries, abstracts and tags. Rebuild it after adding papers:

```bash
python scripts/build_research_links.py
```

The page code is in `layouts/partials/research-map.html`, `static/js/research-map.js` and `static/css/research-map.css`.
