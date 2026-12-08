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
