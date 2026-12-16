#!/usr/bin/env python3
"""Build the paper-to-paper links for the research map on /publication/.

Reads every content/publication/*/index.md, scores each pair of papers by how
similar their text is (TF-IDF cosine over title, summary, abstract and tags)
plus a small bonus for shared coauthors, keeps each paper's closest few
neighbours, and writes data/research_links.json. Hugo embeds that file in the
page, so the site build itself needs no Python.

Run it by hand after adding or editing papers:

    python scripts/build_research_links.py

Needs only the standard library and PyYAML.
"""
import json
import math
import re
import tomllib
from collections import Counter
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
PUBS = ROOT / "content" / "publication"
OUT = ROOT / "data" / "research_links.json"

TOP_K = 3          # neighbours kept per paper
MIN_SCORE = 0.15   # pairs below this are dropped
COAUTHOR_BONUS = 0.04  # per shared coauthor (Justin excluded), capped below
COAUTHOR_CAP = 0.12

# Tags or words that are on (nearly) every paper and so say nothing.
GENERIC = {"police", "policing", "officer", "officers", "law", "enforcement", "survey",
           "book", "review", "chapter", "study", "studies", "data", "find", "findings",
           "results", "using", "use", "used", "research", "analysis", "paper", "article"}
STOP = set("""a about above after again against all also am an and any are as at be because been
before being below between both but by can could did do does doing down during each few for from
further had has have having he her here hers him his how i if in into is it its itself just me more
most my no nor not of off on once only or other our ours out over own same she should so some such
than that the their theirs them then there these they this those through to too under until up very
was we were what when where which while who whom why will with would you your yours may might must
however among across within without whether two three one new also us u s""".split())


def front_matter(path):
    text = path.read_text(encoding="utf-8")
    delim = text.split("\n", 1)[0].strip()
    body = text.split(delim, 2)[1]
    return tomllib.loads(body) if delim == "+++" else yaml.safe_load(body)


SURFACE = {}  # stem -> Counter of the words it came from, to print readable keywords


def stem(w):
    if w.endswith("ies") and len(w) > 5:
        s = w[:-3] + "y"
    elif w.endswith("s") and not w.endswith(("ss", "us", "is")) and len(w) > 4:
        s = w[:-1]
    else:
        s = w
    SURFACE.setdefault(s, Counter())[w] += 1
    return s


def readable(term):
    return " ".join(SURFACE[w].most_common(1)[0][0] for w in term.split())


def tokens(text):
    words = [w for w in re.findall(r"[a-z][a-z\-]+", text.lower()) if w not in STOP and len(w) > 2]
    words = [stem(w) for w in words]
    words = [w for w in words if w not in GENERIC]
    bigrams = [a + " " + b for a, b in zip(words, words[1:])]
    return words + bigrams


def main():
    papers = []
    for d in sorted(p for p in PUBS.iterdir() if p.is_dir()):
        idx = d / "index.md"
        if not idx.exists():
            continue
        fm = front_matter(idx)
        tags = " ".join(t for t in (fm.get("tags") or []) if t.lower() not in GENERIC)
        text = " ".join([fm.get("title", ""), fm.get("title", ""), fm.get("summary", "") or "",
                         fm.get("abstract", "") or "", tags, tags])
        authors = {a for a in (fm.get("authors") or []) if a != "admin"}
        papers.append({"key": d.name, "tf": Counter(tokens(text)), "authors": authors})

    n = len(papers)
    df = Counter(t for p in papers for t in p["tf"])
    idf = {t: math.log((1 + n) / (1 + c)) + 1 for t, c in df.items()}
    for p in papers:
        vec = {t: (1 + math.log(c)) * idf[t] for t, c in p["tf"].items() if df[t] > 1}
        norm = math.sqrt(sum(v * v for v in vec.values())) or 1
        p["vec"] = {t: v / norm for t, v in vec.items()}

    def score(a, b):
        shared = set(a["vec"]) & set(b["vec"])
        cos = sum(a["vec"][t] * b["vec"][t] for t in shared)
        bonus = min(COAUTHOR_CAP, COAUTHOR_BONUS * len(a["authors"] & b["authors"]))
        top = sorted(shared, key=lambda t: -a["vec"][t] * b["vec"][t])
        # keywords: strongest shared terms, preferring phrases, without repeating a word
        kws, seen = [], set()
        for t in sorted(top[:12], key=lambda t: (-(" " in t), top.index(t))):
            if not set(t.split()) & seen:
                kws.append(t)
                seen |= set(t.split())
            if len(kws) == 3:
                break
        return cos + bonus, [readable(k) for k in kws]

    pairs = {}
    for i, a in enumerate(papers):
        scored = []
        for j, b in enumerate(papers):
            if i != j:
                s, kw = score(a, b)
                scored.append((s, j, kw))
        scored.sort(key=lambda x: -x[0])
        for s, j, kw in scored[:TOP_K]:
            if s >= MIN_SCORE:
                key = tuple(sorted((a["key"], papers[j]["key"])))
                pairs[key] = (round(s, 3), ", ".join(kw))

    links = [[a, b, s, kw] for (a, b), (s, kw) in sorted(pairs.items(), key=lambda x: -x[1][0])]
    OUT.write_text(json.dumps({"links": links}, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    linked = {k for l in links for k in l[:2]}
    print(f"{len(links)} links among {len(linked)} of {n} papers -> {OUT.relative_to(ROOT)}")
    for p in papers:
        if p["key"] not in linked:
            print("  no link:", p["key"])


if __name__ == "__main__":
    main()
