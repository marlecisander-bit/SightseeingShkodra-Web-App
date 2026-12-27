"""Read-only public sitemap audit. Run with Python 3 and requests + beautifulsoup4.
Pass the last JSON report as argument to classify changes. No credentials or JS.
"""
import concurrent.futures
import json
import re
import sys
from pathlib import Path
from urllib.parse import urljoin
from xml.etree import ElementTree

import requests
from bs4 import BeautifulSoup

ROOT = 'https://www.sightseeingshkodra.com/'
PUBLIC = re.compile(r'(?:(?:it|de|es)(?:/|$))?(?:|book|terms-and-conditions|privacy-policy|faq|route|contact|explore(?:/[a-z0-9-]+)?|tours(?:/[a-z0-9-]+)?)')


def normalize(url):
    # Absolute bare hosts and their root slash are the same HTTP resource.
    return ROOT if url == ROOT[:-1] else url


def read(url):
    return requests.get(url, timeout=18, allow_redirects=False)


def audit(url):
    problems = []
    try:
        response = read(url)
    except requests.RequestException:
        return [f'Unknown {url} transport failure'], {}, []
    if response.status_code != 200:
        return [f'High {url} HTTP {response.status_code}'], {}, []
    doc = BeautifulSoup(response.content, 'html.parser')
    def value(selector, field):
        node = doc.select_one(selector)
        return node.get(field, '') if node else ''
    title = doc.title.get_text(strip=True) if doc.title else ''
    description = value('meta[name=description]', 'content')
    if not title or not description or len(doc.select('h1')) != 1:
        problems.append(f'Medium {url} incomplete title, description or H1')
    if normalize(urljoin(url, value('link[rel=canonical]', 'href') or '/missing')) != url:
        problems.append(f'High {url} canonical mismatch')
    if 'noindex' in (value('meta[name=robots]', 'content') + response.headers.get('X-Robots-Tag', '')).lower():
        problems.append(f'Critical {url} noindex')
    languages = {a['hreflang']:a.get('href') for a in doc.select('link[hreflang]')}
    if set(languages) != {'en','it','de','es','x-default'} or any(normalize(href) not in urls for href in languages.values()):
        problems.append(f'Medium {url} language alternates')
    for script in doc.select('script[type="application/ld+json"]'):
        try:
            json.loads(script.get_text())
        except ValueError:
            problems.append(f'High {url} invalid JSON-LD')
    if '/tours/' in url and not doc.select('script[type="application/ld+json"]'):
        problems.append(f'High {url} missing trip markup')
    if not response.headers.get('Strict-Transport-Security'):
        problems.append(f'Low {url} check HSTS at edge')
    links = [urljoin(url,a['href']).split('#')[0].split('?')[0] for a in doc.select('a[href]')]
    return problems, {'title':title,'description':description,'ms':round(response.elapsed.total_seconds()*1000)}, links


if __name__ == '__main__':
    old = json.loads(Path(sys.argv[1]).read_text()) if len(sys.argv)>1 else {}
    sitemap = read(ROOT+'sitemap.xml')
    sitemap.raise_for_status()
    urls = {n.text for n in ElementTree.fromstring(sitemap.content).findall('{*}url/{*}loc')}
    if not urls or any(not u.startswith(ROOT) or not PUBLIC.fullmatch(u[len(ROOT):]) for u in urls):
        sys.exit('Check sitemap contents against the public allowlist before continuing')
    issues, pages, seen = set(), {}, {}
    robots = read(ROOT+'robots.txt')
    if robots.status_code != 200 or ROOT+'sitemap.xml' not in robots.text:
        issues.add('High inspect robots.txt sitemap declaration')
    with concurrent.futures.ThreadPoolExecutor(3) as pool:
        for url,(problems,metadata,links) in zip(sorted(urls),pool.map(audit,sorted(urls))):
            issues.update(problems)
            pages[url] = metadata
            for field in ['title','description']:
                key = (field,metadata.get(field))
                if key[1] and key in seen:
                    issues.add(f'Medium {url} duplicate {field} with {seen[key]}')
                seen[key] = url
            for link in links:
                if link.startswith(ROOT) and PUBLIC.fullmatch(link[len(ROOT):]) and link not in urls:
                    issues.add(f'Medium {url} linked page outside sitemap {link}')
    previous = set(old.get('issues',[]))
    incomplete = any(i.startswith(('Unknown','High ' + ROOT)) for i in issues)
    print(json.dumps(dict(pages=pages,issues=sorted(issues),new=sorted(issues-previous),
                          persistent=sorted(issues & previous),resolved=[] if incomplete else sorted(previous-issues),
                          removedPages=sorted(set(old.get('pages',{}))-urls),incomplete=incomplete),indent=2,ensure_ascii=False))
