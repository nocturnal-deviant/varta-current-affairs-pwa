/**
 * Explainable cross-source matching engine using IDF-weighted tokens & bigrams.
 * Compares headlines + summaries strictly across OTHER sources for independent verification.
 */

const STOPWORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'been', 'being', 'between', 'both', 'but', 'by',
  'can', 'could', 'did', 'do', 'does', 'done', 'during', 'each', 'for', 'from', 'get', 'gets',
  'got', 'had', 'has', 'have', 'having', 'he', 'her', 'here', 'hers', 'him', 'his', 'how',
  'if', 'in', 'into', 'is', 'it', 'its', 'just', 'may', 'might', 'more', 'most', 'must', 'my',
  'no', 'nor', 'not', 'now', 'of', 'off', 'on', 'once', 'one', 'only', 'or', 'other', 'our',
  'out', 'over', 'own', 'per', 'same', 'she', 'should', 'since', 'so', 'some', 'such', 'than',
  'that', 'the', 'their', 'them', 'then', 'there', 'these', 'they', 'this', 'those', 'through',
  'to', 'too', 'two', 'under', 'up', 'us', 'very', 'was', 'we', 'were', 'what', 'when', 'where',
  'which', 'while', 'who', 'whom', 'why', 'will', 'with', 'without', 'would', 'you', 'your',
  // Journalistic filler words that create false cross-check hits
  'said', 'says', 'say', 'told', 'tells', 'according', 'report', 'reports', 'reported',
  'amid', 'after', 'before', 'against', 'around', 'back', 'call', 'calls', 'called', 'claim',
  'claims', 'claimed', 'day', 'days', 'week', 'weeks', 'month', 'months', 'year', 'years',
  'today', 'yesterday', 'tomorrow', 'time', 'times', 'last', 'next', 'new', 'news', 'latest',
  'live', 'updates', 'update', 'video', 'watch', 'read', 'story', 'stories', 'full', 'know',
  'things', 'make', 'makes', 'made', 'take', 'takes', 'taken', 'come', 'comes', 'came',
  'move', 'moves', 'moved', 'plan', 'plans', 'planned', 'set', 'sets', 'show', 'shows',
  'still', 'even', 'also', 'well', 'much', 'many', 'like', 'need', 'needs', 'seek', 'seeks',
  'sought', 'first', 'second', 'third', 'four', 'five', 'high', 'top', 'big', 'major',
  'government', 'govt', 'official', 'officials', 'sources', 'source', 'chief', 'leader',
  'leaders', 'member', 'members', 'former', 'people', 'public', 'country', 'countries',
  'world', 'state', 'states', 'national', 'local', 'city', 'cities', 'home', 'house',
  'part', 'work', 'way', 'end', 'near', 'far', 'long', 'good', 'best', 'better', 'using',
  'used', 'use', 'help', 'helps', 'found', 'finds', 'find', 'risk', 'case', 'cases',
  'three', 'deal', 'talks', 'meet', 'meets', 'meeting', 'visit', 'visits', 'review',
  'press', 'release', 'bureau', 'information', 'hindu', 'express', 'reuters', 'bbc',
  'jazeera', 'pari', 'village', 'square', 'earth', 'down', 'archive', 'rural',
  '2025', '2026', '2027',
  'join', 'joins', 'joined', 'joining', 'build', 'builds', 'building', 'built',
  'bill', 'bills', 'foundation', 'international', 'open', 'opens', 'opening',
  'view', 'views', 'land', 'lands', 'landed', 'reject', 'rejects', 'rejected',
  'decision', 'decisions', 'yet', 'faith', 'person', 'another', 'order', 'orders',
  'ordered', 'team', 'teams', 'central', 'group', 'groups', 'man', 'men', 'woman',
  'women', 'boy', 'boys', 'girl', 'girls', 'child', 'children', 'family', 'families',
  'life', 'lives', 'street', 'streets', 'close', 'closer', 'short', 'long', 'stop',
  'stops', 'stopped', 'ahead', 'behind', 'within', 'beyond', 'across', 'toward',
  'towards', 'against', 'among', 'along', 'without', 'inside', 'outside', 'change',
  'changes', 'changed', 'says', 'tells', 'asks', 'asked', 'wants', 'want', 'left',
  'right', 'free', 'full', 'half', 'late', 'early', 'fast', 'slow', 'hard', 'soft',
  'clear', 'real', 'true', 'false', 'good', 'bad', 'least', 'less', 'well', 'much',
  'several', 'various', 'major', 'minor', 'global', 'general', 'special', 'total',
  'direct', 'common', 'public', 'private', 'system', 'systems', 'policy', 'policies',
  'issue', 'issues', 'question', 'questions', 'matter', 'matters', 'action', 'actions',
  'response', 'statement', 'study', 'studies', 'survey', 'data', 'growth', 'demand',
  'demands', 'service', 'services', 'support', 'supports', 'market', 'markets',
  'scheme', 'schemes', 'programme', 'program', 'project', 'projects', 'sector',
  'power', 'money', 'price', 'prices', 'cost', 'costs', 'fund', 'funds', 'deal',
  'deals', 'agreement', 'accord', 'talks', 'leader', 'leaders', 'minister',
  'ministers', 'ministry', 'president', 'prime', 'house', 'board', 'panel',
  'committee', 'authority', 'department', 'office', 'council', 'court', 'judge',
  'judges', 'police', 'officer', 'officers', 'army', 'force', 'forces', 'worker',
  'workers', 'firm', 'firms', 'company', 'companies', 'bank', 'banks', 'body',
  'school', 'schools', 'college', 'health', 'hospital', 'medical', 'water',
  'forest', 'river', 'road', 'roads', 'rail', 'train', 'trains', 'fire', 'attack',
  'attacks', 'attacked', 'killed', 'kills', 'kill', 'died', 'dies', 'death',
  'deaths', 'missing', 'found', 'saved', 'save', 'held', 'hold', 'holds',
  'launched', 'launch', 'launches', 'announced', 'announce', 'announces',
  'passed', 'pass', 'passes', 'signed', 'sign', 'signs', 'released', 'release',
  'releases', 'issued', 'issues', 'warns', 'warn', 'warned', 'faces', 'face',
  'faced', 'hits', 'hit', 'hitting', 'raises', 'raise', 'raised', 'cuts', 'cut',
  'falls', 'fall', 'fell', 'rises', 'rise', 'rose', 'drops', 'drop', 'dropped',
  'boost', 'boosts', 'push', 'pushes', 'pushed', 'curb', 'curbs', 'check',
  'checks', 'ban', 'bans', 'banned', 'probe', 'probes', 'row', 'rows', 'clash',
  'clashes', 'protest', 'protests', 'march', 'strike', 'election', 'elections',
  'vote', 'votes', 'voting', 'poll', 'polls', 'party', 'parties', 'seat', 'seats',
  'win', 'wins', 'won', 'lose', 'loses', 'lost', 'back', 'backs', 'backed',
  'lead', 'leads', 'leading', 'head', 'heads', 'headed', 'focus', 'focuses',
  'india', 'indian', 'indians', 'pradesh',
]);

const SHORT_ENTITY_ALLOW = new Set([
  'un', 'eu', 'uk', 'us', 'sc', 'hc', 'ai', 'pm', 'cm', 'rbi', 'imf', 'who', 'wto', 'g7',
  'g20', 'bjp', 'inc', 'aap', 'ngt', 'eci', 'cbi', 'ed', 'ev', 'iaf', 'loc', 'lac', 'msp',
  'gdp', 'cpi', 'gst', 'upi', 'npc', 'nato', 'opec', 'isro', 'sebi', 'nhrc', 'epa', 'fda',
  'cdc', 'cia', 'fbi', 'idf', 'uae', 'usa', 'icc', 'icj', 'cop',
]);

function normalizeWord(raw) {
  return raw
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/'s\b/g, '')
    .replace(/^[^a-z0-9\u0900-\u097f]+|[^a-z0-9\u0900-\u097f]+$/g, '');
}

function looksProperNoun(raw, indexInSentence) {
  const cleanedRaw = raw.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, '');
  if (!cleanedRaw || cleanedRaw.length < 3) return false;
  if (/^[A-Z]{2,6}$/.test(cleanedRaw)) return true;
  // Mid-sentence capitalized word is a strong proper noun signal
  if (indexInSentence > 0 && /^[A-Z][a-z]+$/.test(cleanedRaw)) return true;
  return false;
}

function stemLight(word) {
  if (/[\u0900-\u097f]/.test(word) || word.length <= 4) return word;
  if (word.endsWith('ies') && word.length > 5) return word.slice(0, -3) + 'y';
  if (word.endsWith('ing') && word.length > 6) return word.slice(0, -3);
  if (word.endsWith('ed') && word.length > 5) return word.slice(0, -2);
  if (word.endsWith('es') && word.length > 5 && /(ss|sh|ch|x|z)es$/.test(word)) return word.slice(0, -2);
  if (word.endsWith('s') && !word.endsWith('ss') && word.length > 4) return word.slice(0, -1);
  return word;
}

function extractArticleFeatures(article) {
  const titleText = article.title || '';
  const summaryText = article.summary || '';
  const rawTokens = `${titleText} ${summaryText}`.split(/[\s—–|/,:;()[\]"{}]+/);
  const titleTokens = titleText.split(/[\s—–|/,:;()[\]"{}]+/);

  const displayByStem = new Map();
  const titleStems = new Set();
  const properStems = new Set();
  const tokenCounts = new Map();
  const orderedTitleContent = [];

  for (let i = 0; i < titleTokens.length; i++) {
    const raw = titleTokens[i];
    const clean = normalizeWord(raw);
    if (!clean) continue;
    const isShortEntity = SHORT_ENTITY_ALLOW.has(clean) || (/^[A-Z]{2,5}$/.test(raw) && raw.length >= 2);
    if ((clean.length < 3 && !isShortEntity) || STOPWORDS.has(clean)) continue;
    const stem = isShortEntity ? clean : stemLight(clean);
    if (STOPWORDS.has(stem)) continue;
    titleStems.add(stem);
    orderedTitleContent.push(stem);
    if (isShortEntity || looksProperNoun(raw, i)) {
      properStems.add(stem);
    }
    if (!displayByStem.has(stem)) {
      displayByStem.set(stem, /^[A-Z]{2,6}$/.test(raw) ? raw : looksProperNoun(raw, i) ? raw.replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, '') : clean);
    }
    tokenCounts.set(stem, (tokenCounts.get(stem) || 0) + 2);
  }

  for (let i = 0; i < rawTokens.length; i++) {
    const raw = rawTokens[i];
    const clean = normalizeWord(raw);
    if (!clean) continue;
    const isShortEntity = SHORT_ENTITY_ALLOW.has(clean);
    if ((clean.length < 3 && !isShortEntity) || STOPWORDS.has(clean)) continue;
    const stem = isShortEntity ? clean : stemLight(clean);
    if (STOPWORDS.has(stem)) continue;
    if (isShortEntity || looksProperNoun(raw, i)) {
      properStems.add(stem);
    }
    if (!displayByStem.has(stem)) {
      displayByStem.set(stem, /^[A-Z]{2,6}$/.test(raw) ? raw : clean);
    }
    tokenCounts.set(stem, (tokenCounts.get(stem) || 0) + 1);
  }

  const bigrams = new Set();
  for (let i = 0; i < orderedTitleContent.length - 1; i++) {
    const a = orderedTitleContent[i];
    const b = orderedTitleContent[i + 1];
    if (a !== b) bigrams.add(`${a} ${b}`);
  }

  return {
    article,
    titleStems,
    properStems,
    stems: new Set(tokenCounts.keys()),
    displayByStem,
    bigrams,
  };
}

/**
 * Build a corpus index once per feed load so badge counts & bottom-sheet lookups are instant.
 */
export function buildCrossCheckIndex(articles = []) {
  const featuresById = new Map();
  const docFreq = new Map();
  const totalDocs = Math.max(articles.length, 1);

  for (const article of articles) {
    const feat = extractArticleFeatures(article);
    featuresById.set(article.id, feat);
    for (const stem of feat.stems) {
      docFreq.set(stem, (docFreq.get(stem) || 0) + 1);
    }
  }

  const idf = (stem) => {
    const df = docFreq.get(stem) || 1;
    return Math.log((totalDocs + 1) / (df + 0.5)) + 1;
  };

  function matchArticle(targetArticle, limit = 8) {
    const target = featuresById.get(targetArticle.id) || extractArticleFeatures(targetArticle);

    // Top transparent topic keywords shown in the bottom sheet
    const rankedKeywords = [...target.titleStems]
      .map((stem) => ({
        stem,
        label: target.displayByStem.get(stem) || stem,
        weight: idf(stem) * (target.properStems.has(stem) ? 1.35 : 1),
      }))
      .sort((a, b) => b.weight - a.weight)
      .slice(0, 6);

    const matches = [];

    for (const candidate of featuresById.values()) {
      if (candidate.article.id === target.article.id) continue;
      // Independent cross-check: strictly compare against OTHER loaded feeds
      if (candidate.article.sourceId === target.article.sourceId) continue;

      const sharedTerms = [];
      let score = 0;
      let sharedTitleCount = 0;
      let sharedProperTitleCount = 0;

      for (const stem of target.stems) {
        if (!candidate.stems.has(stem)) continue;
        const w = idf(stem);
        const inBothTitles = target.titleStems.has(stem) && candidate.titleStems.has(stem);
        const inEitherTitle = target.titleStems.has(stem) || candidate.titleStems.has(stem);
        const isProper = target.properStems.has(stem) || candidate.properStems.has(stem);
        if (inBothTitles) {
          sharedTitleCount++;
          if (isProper) sharedProperTitleCount++;
        }
        const boost = (inBothTitles ? 1.8 : inEitherTitle ? 1.15 : 0.8) * (isProper ? 1.3 : 1);
        score += w * boost;
        sharedTerms.push({
          label: target.displayByStem.get(stem) || candidate.displayByStem.get(stem) || stem,
          weight: w * boost,
          isProper,
          stem,
        });
      }

      if (sharedTerms.length === 0) continue;

      // Exact title bigram match (strong same-story signal)
      let bigramHits = 0;
      for (const bg of target.bigrams) {
        if (candidate.bigrams.has(bg)) {
          bigramHits++;
          score += 6.0;
        }
      }

      // High-precision gate:
      // - Exact title bigram, OR
      // - 2+ shared terms in both titles, OR
      // - 2+ total shared terms with strong combined IDF weight, OR
      // - 1 rare proper-noun/entity appearing in BOTH headlines
      const maxProperWeight = Math.max(0, ...sharedTerms.filter((t) => t.isProper).map((t) => t.weight));
      const passes =
        bigramHits >= 1 ||
        sharedTitleCount >= 2 ||
        (sharedTerms.length >= 2 && score >= 8.2) ||
        (sharedProperTitleCount >= 1 && maxProperWeight >= 7.0);

      if (!passes) continue;

      sharedTerms.sort((a, b) => b.weight - a.weight);

      matches.push({
        article: candidate.article,
        score,
        sharedTerms: sharedTerms.slice(0, 4).map((t) => t.label),
        bigramHits,
        strength: bigramHits >= 1 || sharedTitleCount >= 3 || score >= 16 ? 'strong' : 'related',
        sameCategory: candidate.article.category === target.article.category,
      });
    }

    matches.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const ta = a.article.publishedAt ? Date.parse(a.article.publishedAt) : 0;
      const tb = b.article.publishedAt ? Date.parse(b.article.publishedAt) : 0;
      return tb - ta;
    });

    return {
      keywords: rankedKeywords.map((k) => k.label),
      matches: matches.slice(0, limit),
      totalMatches: matches.length,
    };
  }

  // Precompute quick cross-check match counts for card badges
  const matchCountById = new Map();
  for (const article of articles) {
    matchCountById.set(article.id, matchArticle(article, 12).totalMatches);
  }

  return {
    matchArticle,
    getMatchCount: (id) => matchCountById.get(id) || 0,
  };
}

export function buildExternalSearchUrls(headline = '') {
  const q = encodeURIComponent(headline.trim());
  return {
    googleNews: `https://news.google.com/search?q=${q}&hl=en-IN&gl=IN&ceid=IN:en`,
    reuters: `https://www.reuters.com/site-search/?query=${q}`,
  };
}
