/**
 * Shared RSS / Atom fetcher, parser, normalizer, and 15-minute cache.
 * Zero external dependencies — works on Node 20+, Vercel Serverless, and standalone server.mjs.
 */

export const CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes
const FETCH_TIMEOUT_MS = 9500;
const MAX_ITEMS_PER_SOURCE = 24;

export const SOURCES = [
  // National (India)
  {
    id: 'the-hindu',
    name: 'The Hindu',
    shortName: 'TH',
    category: 'national',
    categoryLabel: 'National',
    accent: '#59a6d8',
    homepage: 'https://www.thehindu.com/news/national/',
    urls: [
      { url: 'https://www.thehindu.com/news/national/feeder/default.rss', kind: 'direct', label: 'Official RSS' },
    ],
  },
  {
    id: 'indian-express',
    name: 'The Indian Express',
    shortName: 'IE',
    category: 'national',
    categoryLabel: 'National',
    accent: '#e07a5f',
    homepage: 'https://indianexpress.com/section/india/',
    urls: [
      { url: 'https://indianexpress.com/section/india/feed/', kind: 'direct', label: 'Official RSS' },
      {
        url: 'https://news.google.com/rss/search?q=when:24h+site:indianexpress.com/article/india&ceid=IN:en&hl=en-IN&gl=IN',
        kind: 'gnews',
        label: 'Google News RSS proxy (direct feed returned 403)',
      },
    ],
  },
  {
    id: 'pib',
    name: 'PIB India',
    shortName: 'PIB',
    category: 'national',
    categoryLabel: 'National',
    accent: '#6aa9d4',
    homepage: 'https://www.pib.gov.in/allRel.aspx',
    urls: [
      {
        url: 'https://news.google.com/rss/search?q=when:2d+site:pib.gov.in&ceid=IN:en&hl=en-IN&gl=IN',
        kind: 'gnews',
        label: 'Google News RSS (English releases with timestamps)',
      },
      { url: 'https://pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=3', kind: 'direct', label: 'Official PIB RSS' },
    ],
  },

  // Rural & Grassroots (India)
  {
    id: 'down-to-earth',
    name: 'Down To Earth',
    shortName: 'DTE',
    category: 'rural',
    categoryLabel: 'Rural',
    accent: '#5fb882',
    homepage: 'https://www.downtoearth.org.in/',
    urls: [
      {
        url: 'https://prod-qt-images.s3.amazonaws.com/production/downtoearth/feed.xml',
        kind: 'direct',
        label: 'Official Down To Earth Atom feed',
      },
      { url: 'https://www.downtoearth.org.in/stories.rss', kind: 'direct', label: 'Down To Earth RSS' },
      {
        url: 'https://news.google.com/rss/search?q=when:7d+site:downtoearth.org.in&ceid=IN:en&hl=en-IN&gl=IN',
        kind: 'gnews',
        label: 'Google News RSS fallback',
      },
    ],
  },
  {
    id: 'pari',
    name: 'PARI',
    shortName: 'PARI',
    category: 'rural',
    categoryLabel: 'Rural',
    accent: '#6bc492',
    homepage: 'https://ruralindiaonline.org/articles',
    urls: [
      { url: 'https://ruralindiaonline.org/en/rss/', kind: 'direct', label: 'Official PARI RSS' },
      {
        url: 'https://news.google.com/rss/search?q=when:30d+site:ruralindiaonline.org&ceid=IN:en&hl=en-IN&gl=IN',
        kind: 'gnews',
        label: 'Google News RSS proxy (PARI /en/rss/ returns 404)',
      },
    ],
  },
  {
    id: 'village-square',
    name: 'Village Square',
    shortName: 'VS',
    category: 'rural',
    categoryLabel: 'Rural',
    accent: '#78be76',
    homepage: 'https://www.villagesquare.in/',
    urls: [
      { url: 'https://www.villagesquare.in/feed/', kind: 'direct', label: 'Official RSS' },
    ],
  },

  // International
  {
    id: 'bbc-world',
    name: 'BBC World',
    shortName: 'BBC',
    category: 'international',
    categoryLabel: 'International',
    accent: '#e0ad58',
    homepage: 'https://www.bbc.com/news/world',
    urls: [
      { url: 'https://feeds.bbci.co.uk/news/world/rss.xml', kind: 'direct', label: 'Official BBC World RSS' },
    ],
  },
  {
    id: 'reuters-world',
    name: 'Reuters',
    shortName: 'RTR',
    category: 'international',
    categoryLabel: 'International',
    accent: '#e8954f',
    homepage: 'https://www.reuters.com/world/',
    urls: [
      {
        url: 'https://news.google.com/rss/search?q=when:24h+site:reuters.com/world&ceid=US:en&hl=en-US&gl=US',
        kind: 'gnews',
        label: 'Google News RSS proxy (Reuters retired public RSS in 2020)',
      },
    ],
  },
  {
    id: 'al-jazeera',
    name: 'Al Jazeera',
    shortName: 'AJ',
    category: 'international',
    categoryLabel: 'International',
    accent: '#d9a44a',
    homepage: 'https://www.aljazeera.com/',
    urls: [
      { url: 'https://www.aljazeera.com/xml/rss/all.xml', kind: 'direct', label: 'Official Al Jazeera RSS' },
    ],
  },
];

// Named HTML/XML entities commonly seen in Indian & global RSS feeds
const NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  hellip: '…',
  copy: '©',
  reg: '®',
  trade: '™',
  rupee: '₹',
  middot: '·',
  bull: '•',
  times: '×',
  eacute: 'é',
  egrave: 'è',
  agrave: 'à',
  aacute: 'á',
  oacute: 'ó',
  uacute: 'ú',
  iacute: 'í',
  ntilde: 'ñ',
  ccedil: 'ç',
  uuml: 'ü',
  ouml: 'ö',
  auml: 'ä',
};

export function decodeEntities(input = '') {
  if (!input) return '';
  let str = String(input);
  // Decode up to 2 passes to catch double-escaped RSS HTML (&amp;rsquo; etc.)
  for (let pass = 0; pass < 2; pass++) {
    const next = str
      .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
        const cp = parseInt(hex, 16);
        return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
      })
      .replace(/&#(\d+);/g, (_, dec) => {
        const cp = parseInt(dec, 10);
        return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
      })
      .replace(/&([a-zA-Z]+);/g, (match, name) => {
        const key = name.toLowerCase();
        return Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, key) ? NAMED_ENTITIES[key] : match;
      });
    if (next === str) break;
    str = next;
  }
  return str;
}

function unwrapCdata(val = '') {
  return String(val)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .trim();
}

function stripTags(html = '') {
  return decodeEntities(unwrapCdata(html))
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getTagContent(block, tagNames) {
  for (const tag of tagNames) {
    const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i');
    const m = block.match(re);
    if (m && m[1] !== undefined) {
      return m[1];
    }
  }
  return '';
}

function getAtomLink(block) {
  // Prefer rel="alternate" or link without rel
  const links = [...block.matchAll(/<link\b([^>]*?)\/?>/gi)].map((m) => m[1]);
  let fallback = '';
  for (const attrs of links) {
    const hrefMatch = attrs.match(/\bhref=["']([^"']+)["']/i);
    if (!hrefMatch) continue;
    const href = decodeEntities(hrefMatch[1].trim());
    const relMatch = attrs.match(/\brel=["']([^"']+)["']/i);
    const rel = relMatch ? relMatch[1].toLowerCase() : 'alternate';
    if (rel === 'alternate') return href;
    if (!fallback) fallback = href;
  }
  if (fallback) return fallback;
  const raw = getTagContent(block, ['link', 'guid', 'id']);
  const cleaned = decodeEntities(unwrapCdata(raw)).trim();
  return /^https?:\/\//i.test(cleaned) ? cleaned : '';
}

function cleanPublisherSuffix(title, sourceName, kind) {
  let clean = title.replace(/\s+/g, ' ').trim();
  if (kind === 'gnews') {
    // Strip trailing " - Publisher Name" appended by Google News RSS
    clean = clean.replace(/\s+[-–|]\s+(The Indian Express|Indian Express|Press Information Bureau|PIB|People's Archive of Rural India|PARI|Down To Earth|Village Square|Reuters|BBC(?: News)?|Al Jazeera)$/i, '');
  }
  if (sourceName && clean.endsWith(` - ${sourceName}`)) {
    clean = clean.slice(0, -(` - ${sourceName}`).length);
  }
  return clean.trim();
}

function cleanSummary(rawSummary, title, sourceName, kind) {
  if (!rawSummary) return '';
  let text = stripTags(rawSummary);
  if (!text) return '';

  // Remove Google News stub echoes ("Headline  Publisher")
  if (kind === 'gnews') {
    const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const nt = norm(title);
    const ns = norm(text);
    if (!ns || ns === nt || ns.startsWith(nt) || (nt.length > 18 && ns.includes(nt.slice(0, 32)))) {
      // Remove publisher suffix and check if anything meaningful remains
      const stripped = text
        .replace(title, '')
        .replace(new RegExp(`[-–|\\s]*(${sourceName}|The Indian Express|Press Information Bureau|People's Archive of Rural India|Down To Earth|Reuters)\\s*$`, 'i'), '')
        .trim();
      if (stripped.length < 28) return '';
      text = stripped;
    }
  }

  // Filter junk snippets like "The post X appeared first on Y."
  text = text.replace(/\s*The post .+? appeared first on .+?\.?\s*$/i, '').trim();
  text = text.replace(/\s*\[(?:…|\.{3}|&#8230;)\]\s*$/, '…').trim();
  text = text.replace(/^Read more\.?\s*/i, '').trim();

  if (text.length < 18) return '';
  if (text.length > 260) {
    text = text.slice(0, 256).replace(/\s+\S*$/, '') + '…';
  }
  return text;
}

function parseDateIso(dateStr) {
  if (!dateStr) return null;
  const cleaned = decodeEntities(unwrapCdata(dateStr)).trim();
  const ms = Date.parse(cleaned);
  if (!Number.isFinite(ms)) return null;
  // Guard against absurd future/ancient timestamps
  const now = Date.now();
  if (ms > now + 12 * 60 * 60 * 1000) return new Date(now).toISOString();
  if (ms < Date.UTC(2020, 0, 1)) return null;
  return new Date(ms).toISOString();
}

function safeUrl(raw) {
  try {
    const u = new URL(raw);
    if (u.protocol === 'https:' || u.protocol === 'http:') return u.toString();
    return '';
  } catch {
    return '';
  }
}

function stableId(sourceId, url, title) {
  const basis = `${sourceId}:${url || title}`;
  let h = 2166136261;
  for (let i = 0; i < basis.length; i++) {
    h ^= basis.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `${sourceId}-${(h >>> 0).toString(36)}`;
}

export function parseFeedXml(xmlText, source, feedMeta) {
  const text = String(xmlText || '').replace(/^\uFEFF/, '').trim();
  const isAtom = /<feed[\s>]/i.test(text) && /<entry[\s>]/i.test(text) && !/<item[\s>]/i.test(text);
  const blocks = isAtom
    ? [...text.matchAll(/<entry(?:\s[^>]*)?>([\s\S]*?)<\/entry>/gi)].map((m) => m[1])
    : [...text.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)].map((m) => m[1]);

  const items = [];
  const seen = new Set();

  for (const block of blocks) {
    if (items.length >= MAX_ITEMS_PER_SOURCE) break;

    const rawTitle = getTagContent(block, ['title']);
    const title = cleanPublisherSuffix(stripTags(rawTitle), source.name, feedMeta.kind);
    if (!title || title.length < 6) continue;

    const link = safeUrl(isAtom ? getAtomLink(block) : decodeEntities(unwrapCdata(getTagContent(block, ['link', 'guid']))));
    if (!link) continue;

    const dedupeKey = title.toLowerCase().replace(/[^a-z0-9\u0900-\u097f]+/g, ' ').trim();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    const rawSummary = getTagContent(block, isAtom
      ? ['summary', 'content', 'media:description']
      : ['description', 'content:encoded', 'summary', 'media:description']);
    let summary = cleanSummary(rawSummary, title, source.name, feedMeta.kind);

    if (!summary && isAtom) {
      const catMatch = block.match(/<category\b[^>]*\bterm=["']([^"']+)["']/i);
      const authorMatch = block.match(/<author\b[^>]*>[\s\S]*?<name>([\s\S]*?)<\/name>/i);
      const cat = catMatch ? decodeEntities(catMatch[1]).trim() : '';
      const author = authorMatch ? stripTags(authorMatch[1]) : '';
      const parts = [];
      if (cat) parts.push(cat);
      if (author) parts.push(`By ${author}`);
      if (parts.length) {
        summary = `${parts.join(' · ')} — ${source.name}. Tap headline to read the full story.`;
      }
    }

    const rawDate = getTagContent(block, isAtom
      ? ['published', 'updated']
      : ['pubDate', 'dc:date', 'published', 'updated']);
    const publishedAt = parseDateIso(rawDate);

    items.push({
      id: stableId(source.id, link, title),
      title,
      summary,
      url: link,
      publishedAt,
      sourceId: source.id,
      sourceName: source.name,
      sourceShort: source.shortName,
      sourceAccent: source.accent,
      category: source.category,
      categoryLabel: source.categoryLabel,
      feedKind: feedMeta.kind,
    });
  }

  return items;
}

async function fetchUrlText(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; VartaNewsReader/1.0; +https://example.invalid)',
        'Accept': 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5',
      },
      redirect: 'follow',
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const text = await res.text();
    if (!/(<rss|<feed|<channel|<item|<entry)/i.test(text.slice(0, 2000))) {
      throw new Error('Response is not valid RSS/Atom XML');
    }
    return text;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchSource(source) {
  const start = Date.now();
  const errors = [];

  for (const candidate of source.urls) {
    try {
      const xml = await fetchUrlText(candidate.url);
      const items = parseFeedXml(xml, source, candidate);
      if (items.length === 0) {
        errors.push(`${candidate.url}: 0 items parsed`);
        continue;
      }
      return {
        source: {
          id: source.id,
          name: source.name,
          shortName: source.shortName,
          category: source.category,
          categoryLabel: source.categoryLabel,
          accent: source.accent,
          homepage: source.homepage,
          status: 'ok',
          itemCount: items.length,
          latencyMs: Date.now() - start,
          feedKind: candidate.kind,
          feedLabel: candidate.label,
          usedFallback: candidate !== source.urls[0],
          fetchedAt: new Date().toISOString(),
        },
        items,
      };
    } catch (err) {
      errors.push(`${candidate.label}: ${err.name === 'AbortError' ? 'timeout' : err.message}`);
    }
  }

  return {
    source: {
      id: source.id,
      name: source.name,
      shortName: source.shortName,
      category: source.category,
      categoryLabel: source.categoryLabel,
      accent: source.accent,
      homepage: source.homepage,
      status: 'error',
      error: errors.join('; '),
      itemCount: 0,
      latencyMs: Date.now() - start,
      fetchedAt: new Date().toISOString(),
    },
    items: [],
  };
}

// Module-level cache shared across requests
let cachedPayload = null;
let cachedAtMs = 0;
let inFlightPromise = null;
const lastGoodBySource = new Map();

export async function getAllFeeds({ force = false, category = 'all' } = {}) {
  const now = Date.now();
  const isFresh = cachedPayload && (now - cachedAtMs < CACHE_TTL_MS);

  if (!isFresh || force) {
    if (!inFlightPromise) {
      inFlightPromise = (async () => {
        const results = await Promise.allSettled(SOURCES.map((s) => fetchSource(s)));
        const sourcesMeta = [];
        const allItems = [];
        const seenGlobal = new Set();

        for (let i = 0; i < SOURCES.length; i++) {
          const def = SOURCES[i];
          const res = results[i];
          if (res.status === 'fulfilled' && res.value.items.length > 0) {
            lastGoodBySource.set(def.id, res.value);
            sourcesMeta.push(res.value.source);
            for (const item of res.value.items) {
              const key = `${item.sourceId}:${item.title.toLowerCase().slice(0, 72)}`;
              if (!seenGlobal.has(key)) {
                seenGlobal.add(key);
                allItems.push(item);
              }
            }
          } else {
            const stale = lastGoodBySource.get(def.id);
            if (stale) {
              sourcesMeta.push({
                ...stale.source,
                status: 'stale',
                error: res.status === 'fulfilled' ? res.value.source.error : String(res.reason),
              });
              for (const item of stale.items) {
                allItems.push(item);
              }
            } else {
              sourcesMeta.push(
                res.status === 'fulfilled'
                  ? res.value.source
                  : {
                      id: def.id,
                      name: def.name,
                      shortName: def.shortName,
                      category: def.category,
                      categoryLabel: def.categoryLabel,
                      accent: def.accent,
                      homepage: def.homepage,
                      status: 'error',
                      error: String(res.reason),
                      itemCount: 0,
                      fetchedAt: new Date().toISOString(),
                    }
              );
            }
          }
        }

        // Sort newest first; undated items fall after dated items from the same batch
        allItems.sort((a, b) => {
          const ta = a.publishedAt ? Date.parse(a.publishedAt) : 0;
          const tb = b.publishedAt ? Date.parse(b.publishedAt) : 0;
          if (ta !== tb) return tb - ta;
          return a.sourceName.localeCompare(b.sourceName);
        });

        cachedPayload = {
          updatedAt: new Date().toISOString(),
          cacheTtlMs: CACHE_TTL_MS,
          sources: sourcesMeta,
          items: allItems,
        };
        cachedAtMs = Date.now();
        return cachedPayload;
      })().finally(() => {
        inFlightPromise = null;
      });
    }
    await inFlightPromise;
  }

  const normalizedCat = String(category || 'all').toLowerCase();
  const filteredItems =
    normalizedCat && normalizedCat !== 'all'
      ? cachedPayload.items.filter((item) => item.category === normalizedCat)
      : cachedPayload.items;

  return {
    updatedAt: cachedPayload.updatedAt,
    cacheTtlMs: cachedPayload.cacheTtlMs,
    cached: isFresh && !force,
    totalItems: filteredItems.length,
    sources: cachedPayload.sources,
    items: filteredItems,
  };
}
