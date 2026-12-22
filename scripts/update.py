#!/usr/bin/env python3
"""Refresh HackerTube. Needs only Python.

  python3 scripts/update.py                     read every feed, then make today's edition
  python3 scripts/update.py --add URL [URL...]  add X posts or YouTube videos by link
  python3 scripts/update.py --add URL --who "Cat Wu" --title "..."   add any other link (Instagram, article)
  python3 scripts/update.py --best              also add each channel's most watched videos (needs yt-dlp)
  python3 scripts/update.py --all "3Blue1Brown"   add everything a YouTube channel ever posted (needs yt-dlp)
  python3 scripts/update.py --lead ID           choose today's big pick by its id
  python3 scripts/update.py --redo              make today's edition again
Reads data/sources.json, writes docs/data/feed.json. Items are only ever added, never removed.
"""
import argparse, datetime as dt, html, json, os, re, shutil, subprocess, sys, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
from email.utils import parsedate_to_datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FEED = os.path.join(ROOT, 'docs/data/feed.json')
SRC = json.load(open(os.path.join(ROOT, 'data/sources.json'), encoding='utf-8'))
problems = []


def get(url, quiet=False):
    try:
        req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0', 'Accept-Language': 'en-US,en', 'Cookie': 'SOCS=CAI'})
        with urllib.request.urlopen(req, timeout=20) as r:
            return r.read().decode('utf-8', 'replace')
    except Exception as e:
        if not quiet:
            problems.append(f'{url[:90]}: {e}')
        return ''


def exists(url):
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'}), timeout=10) as r:
            return r.status == 200
    except Exception:
        return False


def first(pattern, text):
    m = re.search(pattern, text, re.S)
    return m.group(1) if m else ''


def plain(s):
    s = html.unescape(re.sub(r'<!\[CDATA\[|\]\]>', '', s))
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', re.sub(r'<(script|style).*?</\1>', '', s, flags=re.S)))).strip()


def clip(s, n=240):
    return s if len(s) <= n else s[:n].rsplit(' ', 1)[0].rstrip(',;:.') + '…'


def day(s):
    s = s.strip()
    try:
        return (parsedate_to_datetime(s) if ',' in s else dt.datetime.fromisoformat(s.replace('Z', '+00:00'))).date().isoformat()
    except Exception:
        return s[:10] if re.match(r'\d{4}-\d\d-\d\d', s) else ''


def youtube(who, channel):
    out = []
    for e in get('https://www.youtube.com/feeds/videos.xml?channel_id=' + channel).split('<entry>')[1:]:
        vid = first(r'<yt:videoId>([\w-]+)', e)
        if vid:
            out.append({'id': vid, 'kind': 'short' if '/shorts/' in e else 'video', 'who': who, 'title': plain(first(r'<title>(.*?)</title>', e)),
                        'date': day(first(r'<published>([^<]+)', e)), 'url': 'https://www.youtube.com/' + ('shorts/' if '/shorts/' in e else 'watch?v=') + vid})
    return out


def video_details(i):
    """Length, date and a picture from inside the video instead of the uploaded thumbnail."""
    vid = i['id']
    if not i.get('date') or (i['kind'] == 'video' and not i.get('sec')):
        page = get('https://www.youtube.com/watch?v=' + vid, quiet=True)
        if i['kind'] == 'video':
            i['sec'] = i.get('sec') or int(first(r'"lengthSeconds":"(\d+)"', page) or 0)
        i['date'] = i.get('date') or first(r'"(?:uploadDate|publishDate)":"(\d{4}-\d\d-\d\d)', page) or i.pop('about', '')
    i.pop('about', None)
    names = ['vi_webp/{}/oar2.webp', 'vi/{}/oar2.jpg', 'vi/{}/hq2.jpg'] if i['kind'] == 'short' else ['vi/{}/maxres2.jpg', 'vi/{}/hq2.jpg', 'vi/{}/hqdefault.jpg']
    for name in names:
        url = 'https://i.ytimg.com/' + name.format(vid)
        if exists(url):
            i['img'] = url
            break
    return i


def blog(who, url):
    out = []
    for e in re.split(r'<(?:item|entry)[ >]', get(url))[1:13]:
        link = plain(first(r'<link>(.*?)</link>', e)) or first(r'<link[^>]*href="([^"]+)"', e)
        title = plain(first(r'<title[^>]*>(.*?)</title>', e))
        body = plain(first(r'<(?:description|summary)[^>]*>(.*?)</(?:description|summary)>', e)) or plain(first(r'<content[^>]*>(.*?)</content', e))
        if link.startswith('http') and title:
            out.append({'id': link, 'kind': 'post', 'who': who, 'title': title, 'text': clip(body), 'date': day(first(r'<(?:pubDate|published|updated)>([^<]+)', e)), 'url': link})
    return out


def engineering():
    """Anthropic's engineering posts. The page has no feed, so read the list inside it."""
    page = get('https://www.anthropic.com/engineering').replace('\\"', '"')
    out = {}
    for block in re.split(r'"_type":"(?:article|engineeringArticle)"', page)[1:]:
        block = block[:3000]
        slug, title, date = first(r'"slug":\{[^}]*"current":"([\w-]+)"', block), first(r'"title":"([^"]+)"', block), first(r'"publishedOn":"(\d{4}-\d\d-\d\d)', block)
        if slug and title and date and '"Engineering"' in block:
            out[slug] = {'id': 'https://www.anthropic.com/engineering/' + slug, 'kind': 'post', 'who': 'Anthropic', 'title': plain(title), 'date': date, 'url': 'https://www.anthropic.com/engineering/' + slug}
    return list(out.values())


def article_text(i):
    page = get(i['url'], quiet=True)
    i['text'] = clip(plain(first(r'<meta (?:name|property)="(?:og:)?description" content="([^"]*)"', page)))
    title = plain(first(r'<meta property="og:title" content="([^"]*)"', page)) or i['title']
    i['title'] = re.sub(r'\s*[\\|\\].*$', '', title).strip()
    return i if page and i['title'] != 'Engineering' else None


def guide():
    text = re.sub(r'```.*?```', '', get(SRC['guide'] + '.md'), flags=re.S)
    out = []
    for part in re.split(r'^#{2,3} ', text, flags=re.M)[1:]:
        title, _, body = part.partition('\n')
        para = next((p for p in body.split('\n\n') if len(p.strip()) > 60 and not re.match(r'[<*\-|#>\d]', p.strip())), '')
        para = re.sub(r'\[([^\]]+)\]\([^)]+\)', r'\1', para).replace('`', '').replace('*', '')
        slug = re.sub(r'[^a-z0-9]+', '-', re.sub(r"['’]", '', title.lower())).strip('-')
        if para:
            out.append({'id': 'guide:' + slug, 'kind': 'guide', 'who': 'Best practices guide', 'title': title.strip(), 'text': clip(plain(para)), 'date': '', 'url': SRC['guide'] + '#' + slug})
    return out


def add_link(url, who='', title=''):
    m = re.search(r'(?:x|twitter)\.com/(\w+)/status/(\d+)', url)
    if m:
        handle, num = m.group(1), int(m.group(2))
        name = who or {k.lower(): v for k, v in SRC['x'].items()}.get(handle.lower())
        if not name:
            problems.append(f'{url}: @{handle} is not in data/sources.json, skipped'); return None
        raw = get('https://publish.x.com/oembed?omit_script=1&url=' + urllib.parse.quote(f'https://x.com/{handle}/status/{num}'))
        if not raw:
            return None
        # X can answer with a different author than the link claims, so trust the answer.
        data = json.loads(raw)
        if data.get('author_url', '').rstrip('/').rsplit('/', 1)[-1].lower() != handle.lower():
            problems.append(f"{url}: written by {data.get('author_url')}, skipped"); return None
        p = html.unescape(re.sub(r'<[^>]+>', '', re.sub(r'<br\s*/?>', '\n', first(r'<p[^>]*>(.*?)</p>', data['html']))))
        p = re.sub(r'\s*(https://t\.co/\w+|pic\.twitter\.com/\w+)(…)?', '', p).strip()
        if not (p or title):
            problems.append(f'{url}: no text (an X article?), add it again with --title'); return None
        when = dt.datetime.fromtimestamp(((num >> 22) + 1288834974657) / 1000, dt.timezone.utc).date().isoformat()
        return {'id': f'x:{num}', 'kind': 'x', 'who': name, 'handle': handle, 'text': title or p, 'date': when, 'url': f'https://x.com/{handle}/status/{num}'}
    m = re.search(r'(?:youtube\.com/(?:watch\?v=|shorts/)|youtu\.be/)([\w-]{11})', url)
    if m:
        raw = get('https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v=' + m.group(1))
        if not raw:
            return None
        data = json.loads(raw)
        return {'id': m.group(1), 'kind': 'short' if '/shorts/' in url else 'video', 'who': who or data['author_name'], 'title': data['title'], 'date': '', 'url': url}
    if who and title:
        return {'id': url, 'kind': 'post', 'who': who, 'title': title, 'text': '', 'date': dt.date.today().isoformat(), 'url': url}
    problems.append(f'{url}: needs --who and --title'); return None


def best(who, channel):
    if not shutil.which('yt-dlp'):
        problems.append('yt-dlp is not installed, skipped --best'); return []
    r = subprocess.run(['yt-dlp', '--flat-playlist', '--playlist-end', '80', '-j', f'https://www.youtube.com/channel/{channel}/videos'], capture_output=True, text=True, timeout=90)
    vids = [json.loads(l) for l in r.stdout.splitlines()]
    vids = sorted((v for v in vids if (v.get('duration') or 0) >= 240), key=lambda v: -(v.get('view_count') or 0))[:5]
    return [{'id': v['id'], 'kind': 'video', 'who': who, 'title': v['title'], 'sec': int(v['duration']), 'date': '', 'best': True, 'url': 'https://www.youtube.com/watch?v=' + v['id']} for v in vids]


def everything(who, channel):
    """Every video, Short and past live stream on a channel."""
    if not shutil.which('yt-dlp'):
        sys.exit('--all needs yt-dlp. Install it with: brew install yt-dlp')
    out = []
    for tab in ('videos', 'shorts', 'streams'):
        r = subprocess.run(['yt-dlp', '--socket-timeout', '15', '--flat-playlist', '--extractor-args', 'youtubetab:approximate_date', '-j', f'https://www.youtube.com/channel/{channel}/{tab}'], capture_output=True, text=True, timeout=120)
        if r.returncode and 'does not have a' not in r.stderr:
            problems.append(f'{who} {tab}: {r.stderr.strip()[-160:]}')
        for v in map(json.loads, r.stdout.splitlines()):
            if v.get('live_status') in ('is_upcoming', 'is_live'):
                continue
            short, at = tab == 'shorts', v.get('timestamp')
            i = {'id': v['id'], 'kind': 'short' if short else 'video', 'who': who, 'title': v['title'], 'date': '', 'archive': True, 'about': dt.date.fromtimestamp(at).isoformat() if at else '',
                 'url': 'https://www.youtube.com/' + ('shorts/' if short else 'watch?v=') + v['id']}
            if v.get('duration') and not short: i['sec'] = int(v['duration'])
            out.append(i)
    return out


def compose(items, today, lead_id=None):
    """One edition: a big pick, shorts, things to read, things to watch. Nothing repeats from an earlier edition until everything has been shown."""
    shown = lambda i: i.get('edition', '')
    age = lambda i: (dt.date.fromisoformat(today) - dt.date.fromisoformat(i['date'])).days if i['date'] else 9999
    order = lambda i: (shown(i), age(i))
    taken, chosen = set(), {}

    def take(pool, n, cap=1, key=None):
        count, out = {}, []
        for i in sorted(pool, key=key or order):
            if len(out) < n and i['id'] not in taken and count.get(i['who'], 0) < cap:
                count[i['who']] = count.get(i['who'], 0) + 1
                out.append(i); taken.add(i['id'])
        return out

    last = {}  # when each person was last in Read, so the same few people do not fill it every day
    for i in items:
        if i['kind'] in ('x', 'post'): last[i['who']] = max(last.get(i['who'], ''), shown(i))
    turn = lambda i: (shown(i), last.get(i['who'], ''), age(i))

    # YouTube hides lengths from cloud servers, so an unknown length (0) still counts as a full video.
    videos = [i for i in items if i['kind'] == 'video' and not 0 < (i.get('sec') or 0) < 240 and i.get('img')]
    lead = next((i for i in videos if i['id'] == lead_id), None)
    if lead:
        taken.add(lead['id'])
    else:
        # Rotate the big pick: prefer whoever led longest ago, among videos from the last ten days.
        led = {}
        for e in EDITIONS:
            who = next((i['who'] for i in items if i['id'] == e['lead']), '')
            led[who] = max(led.get(who, ''), e['date'])
        pool = [i for i in videos if age(i) <= 10 and not shown(i)] or videos
        lead = min(pool, key=lambda i: (shown(i), led.get(i['who'], ''), age(i)))
        taken.add(lead['id'])
    fresh = take([i for i in videos if age(i) <= 45 and i['who'] != lead['who']], 4)
    older = take([i for i in videos if i.get('best') and age(i) > 45 and i['who'] not in {f['who'] for f in fresh}], 6 - len(fresh))
    x, posts, tip = take([i for i in items if i['kind'] == 'x'], 3, key=turn), None, take([i for i in items if i['kind'] == 'guide'], 1, 99)
    posts = take([i for i in items if i['kind'] == 'post' and i.get('text') and i['who'] not in {p['who'] for p in x}], 2, key=turn)
    read = [i for pair in zip(x, posts + [None]) for i in pair if i] + tip
    chosen = {'date': today, 'lead': lead['id'], 'shorts': [i['id'] for i in take([i for i in items if i['kind'] == 'short' and i.get('img')], 8, 2)],
              'read': [i['id'] for i in read], 'watch': [i['id'] for i in fresh + older]}
    for i in items:
        if i['id'] in taken:
            i['edition'] = today
    return chosen


def main():
    global EDITIONS
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--add', nargs='+', default=[], metavar='URL'); ap.add_argument('--who', default=''); ap.add_argument('--title', default='')
    ap.add_argument('--best', action='store_true'); ap.add_argument('--all', metavar='NAME'); ap.add_argument('--lead'); ap.add_argument('--redo', action='store_true')
    a = ap.parse_args()
    if a.all and a.all not in SRC['youtube']:
        sys.exit(f'{a.all} is not under youtube in data/sources.json')
    feed = json.load(open(FEED, encoding='utf-8')) if os.path.exists(FEED) else {'items': [], 'editions': []}
    have, EDITIONS, today = {i['id']: i for i in feed['items']}, feed['editions'], dt.date.today().isoformat()
    with ThreadPoolExecutor(8) as p:
        if a.add:
            found = [i for i in p.map(lambda u: add_link(u, a.who, a.title), a.add) if i]
        elif a.all:
            found = everything(a.all, SRC['youtube'][a.all])
        else:
            jobs = [p.submit(youtube, *s) for s in SRC['youtube'].items()] + [p.submit(blog, *s) for s in SRC['blogs'].items()] + [p.submit(engineering), p.submit(guide)]
            if a.best:
                jobs += [p.submit(best, *s) for s in SRC['youtube'].items()]
            found = [i for j in jobs for i in j.result()]
        new = {}
        for i in found:
            if i['id'] in have:
                if i.get('best'): have[i['id']]['best'] = True
            elif i['id'] in new:
                new[i['id']].update({k: v for k, v in i.items() if v})
            else:
                new[i['id']] = i
        list(p.map(video_details, [i for i in new.values() if i['kind'] in ('video', 'short')]))
        eng = [i for i in new.values() if '/engineering/' in i['id'] and 'text' not in i]
        for i, r in zip(eng, p.map(article_text, eng)):
            if not r: new.pop(i['id'])
    for i in new.values():
        i['added'] = i['date'] if i.pop('archive', None) else today  # old videos are not "New"
    items = list(have.values()) + list(new.values())
    items.sort(key=lambda i: i['date'], reverse=True)
    done = EDITIONS and EDITIONS[0]['date'] == today
    if not items:
        sys.exit('Nothing was found and there is no earlier feed. Check the connection and try again.')
    if a.lead and a.lead not in {i['id'] for i in items}:
        sys.exit(f'No item has the id {a.lead}')
    if not (a.add or a.all) and (not done or a.redo or a.lead):
        if done:
            EDITIONS.pop(0)
            for i in items:
                if i.get('edition') == today: del i['edition']
        EDITIONS.insert(0, compose(items, today, a.lead))
    os.makedirs(os.path.dirname(FEED), exist_ok=True)
    with open(FEED + '.tmp', 'w', encoding='utf-8') as fh:
        json.dump({'updated': dt.datetime.now(dt.timezone.utc).isoformat(timespec='minutes'), 'editions': EDITIONS[:60], 'items': items}, fh, ensure_ascii=False, indent=0)
    os.replace(FEED + '.tmp', FEED)
    kinds = {}
    for i in new.values():
        kinds[i['kind']] = kinds.get(i['kind'], 0) + 1
    print(f"{len(new)} new items {kinds or ''}, {len(items)} in all")
    for i in list(new.values())[:12]:
        print('  +', i['who'], '|', (i.get('title') or i['text'])[:80].replace('\n', ' '))
    for m in problems:
        print('problem:', m)


if __name__ == '__main__':
    main()
