#!/usr/bin/env python3
"""
Police Shooting News Feed Generator

  1. discover - Google News RSS (GDELT was dropped 2026-12-28: over the previous
                45 runs, 82% of its queries failed, mostly 429s)
  2. screen   - Claude reads each new headline: is it about U.S. police shooting
                a person, and if so what kind of story is it?
  3. group    - Claude assigns stories about the same shooting a shared `event`
                id, so the page can show one card per event
  4. resolve  - swap Google News redirect links for the publisher's URL
  5. emit     - static/data/police-shooting-news.json (page) and .xml (RSS)

A headline is judged once: every one seen is remembered in SEEN_FILE. Stories
already in the JSON without an `event` field are screened like new ones, which
is how pre-2026-12-28 history was cleaned up.

Fails loudly (exit 1, nothing written) if every news query comes back empty or
Claude can't be reached, so a broken run turns the Actions job red.

Usage:
  python scripts/generate_police_shooting_news.py            # last 3 days
  python scripts/generate_police_shooting_news.py --days 30  # wider catch-up
"""

import argparse
import json
import os
import re
import sys
import time
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from xml.dom import minidom

from feed_llm import get_client, label_batch
from generate_dog_shooting_tracker import _blocked, _domain, _non_us, fetch_google_news, resolve_url

RSS_OUTPUT_FILE = 'static/data/police-shooting-news.xml'
JSON_OUTPUT_FILE = 'static/data/police-shooting-news.json'
SEEN_FILE = 'datasets/police-news-seen.json'  # not data/, which Hugo parses

DAYS_BACK = 3
MAX_RSS_ITEMS = 50
MAX_JSON_ITEMS = 1500
MAX_PER_EVENT = 10  # a heavily covered shooting keeps its first story and the newest ones
SCREEN_BATCH = 40
GROUP_BATCH = 50
GROUP_WINDOW_DAYS = 90   # how far back an existing event can pick up new stories
MAX_KNOWN_EVENTS = 600
WORKERS = 6

# Quoted phrases must appear verbatim. Google returns at most 100 per query.
SEARCH_QUERIES = [
    '"police shooting"',
    '"officer-involved shooting"',
    '"deputy-involved shooting"',
    '"shot by police"',
    '"shot by officer"',
    '"shot by deputy"',
    '"killed by police"',
    '"police shoot" man',
    '"officer shoots"',
    '"officers shoot"',
    '"deputy shoots"',
    '"deputies shoot"',
    '"trooper shoots"',
    '"officer who shot"',
    '"fatally shot" police officer suspect',
    '"police shooting" lawsuit OR settlement',
    '"police shooting" charged OR indicted OR trial',
    '"police shooting" bodycam OR "body camera"',
    '"deadly force" police',
    '"shot by ICE"',
    '"ICE agent" shoots OR shot',
    '"federal agents" shooting man',
    '"Border Patrol" agent shoots OR shot',
]

# Post captions, not articles (on top of the dog tracker's blocklist).
SOCIAL_SITES = ('instagram.com', 'threads.net', 'threads.com', 'bsky.app')

# Foreign outlets on top of the dog tracker's list. The BBC is here because its
# UK stories often name no country in the headline, so screening can't tell.
FOREIGN_SITES = ('newswav.com', 'bbc.com')
FOREIGN_TLDS = ('.id', '.my')

CATEGORIES = ['incident', 'investigation', 'accountability', 'legal', 'research']

SCREEN_SYSTEM = """You screen news headlines for a public tracker of police shootings in the United States, run by a criminologist. You see only the outlet and headline.

keep = true when the story is about a U.S. law enforcement officer (local, state, federal, including ICE and Border Patrol) shooting or shooting at a person, or about the aftermath of such a shooting: investigation, video release, protest, discipline, charges, lawsuit, settlement, policy, or data and research on police shootings. A shootout in which officers were hurt or killed counts if the headline also indicates the suspect was shot or killed in it.

keep = false for:
- an officer being shot or killed with no sign that police shot anyone
- shootings by civilians that police are merely investigating or responding to
- officers shooting themselves or one another, accidental discharges
- animals being shot
- events outside the U.S. Watch place and agency names (Edmonton, Queensland, Jamaica, ASIRT, RCMP, "constable") and foreign outlets
- a "shot" that is not gunfire (Tasers, photos, sports), entertainment, and training exercises
"Police shooting", "officer-involved shooting", "deputy-involved shooting", "shot dead by NYPD" and "killed by police" normally mean police shot a person; keep these unless the headline shows otherwise (such as a car crash). What the person allegedly did first does not matter.

category (always pick one; it is ignored when keep is false):
- incident: the shooting itself, first reports, identification of those involved
- investigation: findings, video or report releases, outside-agency reviews, autopsies
- legal: criminal charges against anyone involved, prosecutors' charging decisions, trials, lawsuits, settlements
- accountability: firing, discipline, policy or training changes, protests, vigils, community and political response
- research: the story itself is a study, statistics, or data journalism about many shootings. A report on one shooting that mentions a yearly count is an incident"""

SCREEN_PROPS = {
    'keep': {'type': 'boolean'},
    'category': {'type': 'string', 'enum': CATEGORIES},
}

GROUP_SYSTEM = """You group news stories about U.S. police shootings by the shooting they concern. You see date, outlet and headline, plus a list of events already on file.

For each story return `event`:
- the exact id of an event on file, if the story is clearly about that same shooting (follow-ups such as lawsuits, charges and video releases belong to the original shooting);
- otherwise a new id such as "austin-tx-ice-delivery-driver" (lowercase words joined by hyphens: city, state if known, then a distinguishing detail). Use the same new id for every story in this list about that shooting;
- "" if the story covers no single shooting (trends, studies, general policy).

Outlet names can hint at location. Two shootings in the same city are different events unless names, dates or details match. When unsure, give the story its own new id: a missed match is better than merging two different shootings."""

GROUP_PROPS = {'event': {'type': 'string'}}

MERGE_SYSTEM = """A tracker of U.S. police shootings files news stories under event ids. Sometimes one shooting ends up under two ids, for example one naming the city and another the county, or one naming the person shot and another the agency.

For each numbered event, compare its headlines with the events on file. Return `same_as`: the id of a different event on file that is clearly the same shooting (same place and date, or the same person or officer), otherwise "". A shared theme or season is not enough: shootings in different cities or on different dates are different events, however alike the people or circumstances. Different shootings in one city, or by one agency, are not the same event. When unsure, return ""."""

MERGE_PROPS = {'same_as': {'type': 'string'}}


def utcnow():
    return datetime.now(timezone.utc)


def clean_title(title, source=''):
    """Undo GDELT's spaced-out punctuation in older rows and drop the
    ' - Outlet' suffix Google News appends."""
    t = ' '.join((title or '').split())
    if source and t.lower().endswith(' - ' + source.lower()):
        t = t[:-len(source) - 3]
    t = re.sub(r'(\d) \. (\d)', r'\1.\2', t)
    t = re.sub(r'\bU \. S \.', 'U.S.', t)
    t = re.sub(r' ([,;:?!.])(?=\s|$)', r'\1', t)
    t = re.sub(r'(?<=[a-z0-9]) - (?=[a-z])', '-', t)
    t = re.sub(r'\b(Off|I|Charlotte|Denver) - (?=\w)', r'\1-', t)
    return t.strip()


def title_key(title):
    return re.sub(r'[^a-z0-9]+', ' ', (title or '').lower()).strip()


def load_json(path, default):
    if not os.path.exists(path):
        return default
    with open(path, 'r', encoding='utf-8') as f:
        return json.load(f)


def unwanted(url):
    host = _domain(url)
    return (_blocked(url) or _non_us(url) or host.endswith(FOREIGN_TLDS)
            or any(host == d or host.endswith('.' + d) for d in SOCIAL_SITES + FOREIGN_SITES))


def discover(days):
    """Run every query; return unique candidate stories, keyed by title."""
    found = {}
    raw = 0
    for query in SEARCH_QUERIES:
        articles = fetch_google_news(query, days)
        raw += len(articles)
        print(f'  {len(articles):4d}  {query}')
        for a in articles:
            title = clean_title(a['title'], a['source'])
            key = title_key(title)
            if len(title) < 20 or key in found:
                continue
            found[key] = {**a, 'title': title}
        time.sleep(1)
    if raw == 0:
        print('ERROR: every Google News query returned nothing; treating as an outage.')
        sys.exit(1)
    return found


def chunks(items, size):
    return [items[i:i + size] for i in range(0, len(items), size)]


def screen(client, stories):
    """Split stories into (kept, rejected, unjudged). Sets `category` on kept."""
    batches = chunks(stories, SCREEN_BATCH)

    def run(batch):
        return label_batch(client, SCREEN_SYSTEM,
                           [f"{s['source']}: {s['title']}" for s in batch], SCREEN_PROPS)

    with ThreadPoolExecutor(WORKERS) as pool:
        results = list(pool.map(run, batches))
    if batches and all(r is None for r in results):
        print('ERROR: Claude could not screen any headlines. Aborting without writing.')
        sys.exit(1)

    kept, rejected, unjudged = [], [], []
    for batch, result in zip(batches, results):
        for i, story in enumerate(batch):
            record = (result or {}).get(i)
            if record is None:
                unjudged.append(story)
            elif record['keep']:
                story['category'] = record['category']
                kept.append(story)
            else:
                rejected.append(story)
    return kept, rejected, unjudged


def slug(text):
    return re.sub(r'[^a-z0-9]+', '-', (text or '').lower()).strip('-')[:80]


def assign_events(client, new_stories, existing):
    """Set `event` on each story, oldest first so follow-ups see the original.
    Stories in a failed batch get no `event`, so the next run retries them."""
    cutoff = (utcnow() - timedelta(days=GROUP_WINDOW_DAYS)).strftime('%Y-%m-%d')
    known = {}  # event id -> sample "date headline"
    for s in sorted(existing, key=lambda s: s['date']):
        if s.get('event') and s['date'] >= cutoff:
            known.pop(s['event'], None)  # re-insert so the most recent sort last
            known[s['event']] = f"{s['date'][:10]} {s['title']}"

    for batch in chunks(sorted(new_stories, key=lambda s: s['date']), GROUP_BATCH):
        recent = list(known.items())[-MAX_KNOWN_EVENTS:]
        system = GROUP_SYSTEM + '\n\nEvents on file:\n' + (
            '\n'.join(f'{k} | {v}' for k, v in recent) or '(none)')
        lines = [f"{s['date'][:10]} | {s['source']} | {s['title']}" for s in batch]
        result = label_batch(client, system, lines, GROUP_PROPS)
        for i, story in enumerate(batch):
            record = (result or {}).get(i)
            if record is None:
                continue
            story['event'] = slug(record['event'])
            if story['event']:
                known.pop(story['event'], None)
                known[story['event']] = f"{story['date'][:10]} {story['title']}"


def merge_events(client, new_stories, all_stories):
    """Second look at events created this run: fold any that duplicate another."""
    cutoff = (utcnow() - timedelta(days=GROUP_WINDOW_DAYS)).strftime('%Y-%m-%d')
    events = {}
    for s in sorted(all_stories, key=lambda s: s['date']):
        if s.get('event') and s['date'] >= cutoff:
            events.setdefault(s['event'], []).append(s)
    touched = {s['event'] for s in new_stories if s.get('event')}

    def describe(event):
        stories = events[event]
        picks = stories if len(stories) <= 3 else [stories[0], stories[len(stories) // 2], stories[-1]]
        return f"{event} | {stories[0]['date'][:10]} | " + ' / '.join(s['title'] for s in picks)

    system = MERGE_SYSTEM + '\n\nEvents on file:\n' + '\n'.join(
        describe(e) for e in list(events)[-MAX_KNOWN_EVENTS:])
    order = list(events)  # oldest first; the older id survives a merge
    canonical = {}

    def find(e):
        while e in canonical:
            e = canonical[e]
        return e

    for batch in chunks([e for e in order if e in touched], GROUP_BATCH):
        result = label_batch(client, system, [describe(e) for e in batch], MERGE_PROPS) or {}
        for i, event in enumerate(batch):
            other = result.get(i, {}).get('same_as', '')
            if other not in events:
                continue
            keep, drop = sorted((find(event), find(other)), key=order.index)
            if keep != drop:
                canonical[drop] = keep
                print(f'  merged {drop} -> {keep}')
    for s in all_stories:
        if s.get('event'):
            s['event'] = find(s['event'])


def trim_events(stories):
    """Cap stories per event: keep the first report and the newest others."""
    groups, out = {}, []
    for s in sorted(stories, key=lambda s: s['date'], reverse=True):
        if s.get('event'):
            groups.setdefault(s['event'], []).append(s)
        else:
            out.append(s)
    for group in groups.values():
        out += group if len(group) <= MAX_PER_EVENT else group[:MAX_PER_EVENT - 1] + group[-1:]
    return out


def resolve_links(stories):
    """Replace Google redirect links with publisher URLs. A link that can't be
    decoded is left alone: it still takes the reader to the article."""
    with ThreadPoolExecutor(4) as pool:
        ok = sum(pool.map(resolve_url, stories))
    print(f'Resolved {ok}/{len(stories)} links to the publisher')


def public_story(s):
    """Only the fields the page and RSS need."""
    out = {k: s[k] for k in ('title', 'url', 'date', 'source', 'category')}
    if 'event' in s:
        out['event'] = s['event']
    return out


def create_rss_feed(stories):
    """One item per event and category -- the earliest story, so an item never
    changes identity as more outlets pick the event up."""
    first = {}
    for s in sorted(stories, key=lambda s: s['date']):
        key = (s['event'], s['category']) if s.get('event') else s['url']
        first.setdefault(key, s)
    items = sorted(first.values(), key=lambda s: s['date'], reverse=True)[:MAX_RSS_ITEMS]

    rss = ET.Element('rss', version='2.0')
    channel = ET.SubElement(rss, 'channel')
    for tag, text in [
        ('title', 'U.S. Police Shooting News Tracker'),
        ('link', 'https://jnix.netlify.app/police-shooting-news/'),
        ('description', 'News coverage of police shootings in the United States'),
        ('language', 'en-us'),
        ('lastBuildDate', utcnow().strftime('%a, %d %b %Y %H:%M:%S +0000')),
    ]:
        ET.SubElement(channel, tag).text = text
    for s in items:
        item = ET.SubElement(channel, 'item')
        ET.SubElement(item, 'title').text = s['title']
        ET.SubElement(item, 'link').text = s['url']
        ET.SubElement(item, 'guid', isPermaLink='false').text = s['url']
        ET.SubElement(item, 'description').text = f"{s['source']} ({s['category']})"
        date = datetime.strptime(s['date'], '%Y-%m-%dT%H:%M:%SZ')
        ET.SubElement(item, 'pubDate').text = date.strftime('%a, %d %b %Y %H:%M:%S +0000')
        ET.SubElement(item, 'category').text = s['category']
    return minidom.parseString(ET.tostring(rss, encoding='unicode')).toprettyxml(indent='  ')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--days', type=int, default=DAYS_BACK)
    args = parser.parse_args()

    client = get_client()
    if client is None:
        sys.exit(1)

    # The block lists also apply to stories already on the page. (An unresolved
    # Google link has no publisher domain to check.)
    previous = [s for s in load_json(JSON_OUTPUT_FILE, {}).get('stories', [])
                if 'news.google.com' in s['url'] or not unwanted(s['url'])]
    for s in previous:
        s['title'] = clean_title(s['title'])
    done = [s for s in previous if 'event' in s]
    # Legacy or retry stories: judge them again alongside the new ones.
    pending = [s for s in previous if 'event' not in s]

    seen = load_json(SEEN_FILE, {})  # title key -> date judged

    print(f'Searching Google News, last {args.days} days')
    found = discover(args.days)
    known = {title_key(s['title']) for s in previous} | set(seen)
    fresh = [s for k, s in found.items()
             if k not in known and (s['needs_decode'] or not unwanted(s['url']))]
    print(f'{len(found)} unique headlines, {len(fresh)} new, {len(pending)} older ones to re-check')

    kept, rejected, unjudged = screen(client, fresh + pending)
    print(f'Kept {len(kept)}, rejected {len(rejected)}, not judged {len(unjudged)}')
    for s in rejected[:25]:
        print(f"  - {s['title'][:110]}")

    assign_events(client, kept, done)
    merge_events(client, kept, done + kept)

    # Unjudged stories already on the page stay; brand-new ones wait for a retry.
    stories = trim_events(done + kept) + [s for s in unjudged if 'needs_decode' not in s]
    resolve_links([s for s in stories if s.get('needs_decode')])
    # Publisher domains are only known now, so foreign and blocked ones drop here.
    # (An unresolved link is a news.google.com one, which is fine to publish.)
    stories = [s for s in stories if s.get('needs_decode') or not unwanted(s['url'])]
    merged, urls = [], set()
    for s in sorted(stories, key=lambda s: s['date'], reverse=True):
        if s['url'] not in urls:
            urls.add(s['url'])
            merged.append(public_story(s))
    merged = merged[:MAX_JSON_ITEMS]
    if not merged:
        print('ERROR: no stories left to publish. Aborting without writing.')
        sys.exit(1)

    now = utcnow()
    with open(JSON_OUTPUT_FILE, 'w', encoding='utf-8') as f:
        json.dump({'generated_at': now.strftime('%Y-%m-%dT%H:%M:%SZ'), 'stories': merged},
                  f, indent=1, ensure_ascii=False)
    with open(RSS_OUTPUT_FILE, 'w', encoding='utf-8') as f:
        f.write(create_rss_feed(merged))

    # Entries only need to outlive the search window.
    today = now.strftime('%Y-%m-%d')
    seen.update({title_key(s['title']): today for s in rejected + kept})
    oldest = (now - timedelta(days=45)).strftime('%Y-%m-%d')
    with open(SEEN_FILE, 'w', encoding='utf-8') as f:
        json.dump({k: v for k, v in sorted(seen.items()) if v >= oldest},
                  f, indent=0, ensure_ascii=False)

    events = {s['event'] for s in merged if s.get('event')}
    print(f'Published {len(merged)} stories covering {len(events)} events')


if __name__ == '__main__':
    main()
