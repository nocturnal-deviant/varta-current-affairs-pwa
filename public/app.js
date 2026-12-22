import { buildCrossCheckIndex, buildExternalSearchUrls } from './matcher.js';

const AUTO_REFRESH_MS = 15 * 60 * 1000; // 15 minutes
const BOOKMARKS_KEY = 'varta:bookmarks:v1';
const THEME_KEY = 'varta:theme';
const SNAPSHOT_KEY = 'varta:lastSnapshot:v1';

// App state
const state = {
  items: [],
  sources: [],
  updatedAt: null,
  activeTab: getInitialTab(),
  query: '',
  loading: true,
  refreshing: false,
  error: null,
  isOffline: !navigator.onLine,
  bookmarks: loadBookmarks(),
  matcher: buildCrossCheckIndex([]),
  nextRefreshAt: Date.now() + AUTO_REFRESH_MS,
  activeSheetId: null,
  deferredInstallPrompt: null,
};

// DOM references
const dom = {
  newsStream: document.getElementById('news-stream'),
  lastUpdatedText: document.getElementById('last-updated-text'),
  syncDot: document.getElementById('sync-dot'),
  btnRefresh: document.getElementById('btn-refresh'),
  btnTheme: document.getElementById('btn-theme'),
  btnSources: document.getElementById('btn-sources'),
  searchInput: document.getElementById('search-input'),
  btnSearchClear: document.getElementById('btn-search-clear'),
  bookmarkCount: document.getElementById('bookmark-count'),
  feedCountLabel: document.getElementById('feed-count-label'),
  nextRefreshLabel: document.getElementById('next-refresh-label'),
  statusBanner: document.getElementById('status-banner'),
  statusBannerText: document.getElementById('status-banner-text'),
  backdrop: document.getElementById('sheet-backdrop'),
  ccSheet: document.getElementById('crosscheck-sheet'),
  ccSheetBody: document.getElementById('cc-sheet-body'),
  sourcesSheet: document.getElementById('sources-sheet'),
  sourcesSheetBody: document.getElementById('sources-sheet-body'),
  toast: document.getElementById('toast'),
  ptrIndicator: document.getElementById('ptr-indicator'),
  ptrLabel: document.getElementById('ptr-label'),
  ptrSpinner: document.querySelector('.ptr-spinner'),
  tabs: [...document.querySelectorAll('.tab-btn')],
  metaThemeColor: document.getElementById('meta-theme-color'),
};

function getInitialTab() {
  const param = new URLSearchParams(window.location.search).get('tab');
  const valid = ['all', 'national', 'rural', 'international', 'bookmarks'];
  return valid.includes(param) ? param : 'all';
}

/* ==========================================================================
   Local Storage (Bookmarks, Theme, Offline Snapshot)
   ========================================================================== */

function loadBookmarks() {
  try {
    const raw = localStorage.getItem(BOOKMARKS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveBookmarks() {
  try {
    localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(state.bookmarks));
  } catch {
    showToast('Storage full — could not save bookmark');
  }
  updateBookmarkBadge();
}

function isBookmarked(id) {
  return state.bookmarks.some((b) => b.id === id);
}

function toggleBookmark(article) {
  const idx = state.bookmarks.findIndex((b) => b.id === article.id);
  if (idx >= 0) {
    state.bookmarks.splice(idx, 1);
    saveBookmarks();
    showToast('Removed from Bookmarks');
  } else {
    state.bookmarks.unshift({ ...article, savedAt: new Date().toISOString() });
    saveBookmarks();
    showToast('Saved locally to Bookmarks');
  }
  navigator.vibrate?.(10);
  renderFeed();
}

function updateBookmarkBadge() {
  const n = state.bookmarks.length;
  dom.bookmarkCount.textContent = String(n);
  dom.bookmarkCount.hidden = n === 0;
}

function loadSnapshot() {
  try {
    const raw = localStorage.getItem(SNAPSHOT_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    return data && Array.isArray(data.items) && data.items.length ? data : null;
  } catch {
    return null;
  }
}

function saveSnapshot(data) {
  try {
    localStorage.setItem(SNAPSHOT_KEY, JSON.stringify({
      updatedAt: data.updatedAt,
      sources: data.sources,
      items: data.items.slice(0, 220),
    }));
  } catch {
    // Ignore storage quota issues quietly
  }
}

/* ==========================================================================
   Theme Toggle
   ========================================================================== */

function applyTheme(theme) {
  const resolved = theme === 'light' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', resolved);
  if (dom.metaThemeColor) {
    dom.metaThemeColor.setAttribute('content', resolved === 'light' ? '#f7f5f0' : '#0f1115');
  }
  try {
    localStorage.setItem(THEME_KEY, resolved);
  } catch {}
}

dom.btnTheme.addEventListener('click', () => {
  const current = document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
  const next = current === 'dark' ? 'light' : 'dark';
  applyTheme(next);
  navigator.vibrate?.(8);
});

/* ==========================================================================
   Formatting & Safe HTML Helpers
   ========================================================================== */

function esc(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeHref(url = '') {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : '#';
  } catch {
    return '#';
  }
}

function formatRelativeTime(iso) {
  if (!iso) return 'Recent';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return 'Recent';
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 45) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' }).format(new Date(ms));
}

function formatExactTime(iso) {
  if (!iso) return 'Timestamp unavailable';
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return 'Timestamp unavailable';
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZoneName: 'short',
  }).format(d);
}

function formatClock(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(d);
}

/* ==========================================================================
   Toast
   ========================================================================== */

let toastTimer = null;
function showToast(message) {
  dom.toast.textContent = message;
  dom.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    dom.toast.hidden = true;
  }, 2400);
}

/* ==========================================================================
   Feed Fetching & 15-Minute Auto-Refresh
   ========================================================================== */

function updateSyncChrome() {
  const okCount = state.sources.filter((s) => s.status === 'ok').length;
  const totalCount = state.sources.length;
  const hasErrors = totalCount > 0 && okCount < totalCount;

  dom.syncDot.classList.toggle('is-loading', state.refreshing || state.loading);
  dom.syncDot.classList.toggle('is-error', !state.loading && !state.refreshing && state.items.length === 0 && Boolean(state.error));
  dom.syncDot.classList.toggle('is-partial', !state.loading && !state.refreshing && hasErrors && state.items.length > 0);
  dom.btnRefresh.classList.toggle('is-spinning', state.refreshing);

  if (state.refreshing) {
    dom.lastUpdatedText.textContent = 'Updating feeds…';
  } else if (state.updatedAt) {
    dom.lastUpdatedText.textContent = `Updated ${formatClock(state.updatedAt)} · ${formatRelativeTime(state.updatedAt)}`;
  } else if (state.loading) {
    dom.lastUpdatedText.textContent = 'Loading live feeds…';
  } else {
    dom.lastUpdatedText.textContent = 'Offline · Tap to retry';
  }

  const remainingMs = Math.max(0, state.nextRefreshAt - Date.now());
  const mins = Math.floor(remainingMs / 60000);
  const secs = Math.floor((remainingMs % 60000) / 1000);
  dom.nextRefreshLabel.textContent = `Next refresh ${mins}:${String(secs).padStart(2, '0')}`;

  if (state.isOffline) {
    dom.statusBanner.hidden = false;
    dom.statusBannerText.textContent = 'You are offline. Showing your last saved snapshot and local bookmarks.';
  } else if (state.error && state.items.length === 0) {
    dom.statusBanner.hidden = false;
    dom.statusBannerText.textContent = state.error;
  } else if (hasErrors && !state.loading && okCount > 0) {
    const failed = state.sources.filter((s) => s.status !== 'ok').map((s) => s.name).join(', ');
    dom.statusBanner.hidden = false;
    dom.statusBannerText.textContent = `Showing ${okCount}/${totalCount} live sources. Temporarily unreachable: ${failed}.`;
  } else {
    dom.statusBanner.hidden = true;
  }
}

async function fetchFeeds({ force = false, silent = false } = {}) {
  if (state.refreshing) return;
  state.refreshing = true;
  state.error = null;
  updateSyncChrome();

  try {
    const url = `/api/feeds${force ? '?force=1' : ''}`;
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!Array.isArray(data.items) || data.items.length === 0) {
      throw new Error('Feeds returned no articles right now.');
    }

    state.items = data.items;
    state.sources = data.sources || [];
    state.updatedAt = data.updatedAt || new Date().toISOString();
    state.matcher = buildCrossCheckIndex([...state.items, ...state.bookmarks]);
    state.nextRefreshAt = Date.now() + AUTO_REFRESH_MS;
    state.isOffline = false;
    saveSnapshot(data);

    if (!silent) {
      showToast(`Updated · ${state.items.length} stories`);
    }
  } catch (err) {
    state.error = `Could not reach live feeds (${err.message}).`;
    state.nextRefreshAt = Date.now() + 2 * 60 * 1000;
    if (!silent && state.items.length > 0) {
      showToast('Refresh failed — keeping current stories');
    }
  } finally {
    state.loading = false;
    state.refreshing = false;
    updateSyncChrome();
    renderFeed();
    if (state.activeSheetId === 'sources-sheet') renderSourcesSheet();
  }
}

/* ==========================================================================
   Rendering: Skeleton, Feed Cards, Empty States
   ========================================================================== */

function getFilteredArticles() {
  let list;
  if (state.activeTab === 'bookmarks') {
    list = state.bookmarks;
  } else if (state.activeTab === 'all') {
    list = state.items;
  } else {
    list = state.items.filter((item) => item.category === state.activeTab);
  }

  const q = state.query.trim().toLowerCase();
  if (!q) return list;

  const terms = q.split(/\s+/).filter(Boolean);
  return list.filter((item) => {
    const haystack = `${item.title} ${item.summary || ''} ${item.sourceName} ${item.categoryLabel}`.toLowerCase();
    return terms.every((t) => haystack.includes(t));
  });
}

function renderSkeletons() {
  const html = Array.from({ length: 5 }, () => `
    <div class="skeleton-card" aria-hidden="true">
      <div class="skel skel-meta"></div>
      <div class="skel skel-title-1"></div>
      <div class="skel skel-title-2"></div>
      <div class="skel skel-sum"></div>
      <div class="skel skel-bar"></div>
    </div>
  `).join('');
  dom.newsStream.innerHTML = html;
}

function renderCardHtml(article, index) {
  const saved = isBookmarked(article.id);
  const matchCount = state.matcher.getMatchCount(article.id);
  const summaryText = article.summary
    ? `<p class="card-summary">${esc(article.summary)}</p>`
    : `<p class="card-summary is-minimal">Headline briefing from ${esc(article.sourceName)} — tap to read the full report.</p>`;

  const delay = Math.min(index * 18, 180);

  return `
    <article class="news-card" style="animation-delay:${delay}ms" data-article-id="${esc(article.id)}">
      <div class="card-meta">
        <span class="source-badge">
          <span class="source-dot" style="background:${esc(article.sourceAccent || 'var(--accent)')}" aria-hidden="true"></span>
          ${esc(article.sourceName)}
        </span>
        <span class="category-tag cat-${esc(article.category)}">${esc(article.categoryLabel)}</span>
        <time class="pub-time" datetime="${esc(article.publishedAt || '')}" title="${esc(formatExactTime(article.publishedAt))}">
          ${esc(formatRelativeTime(article.publishedAt))}
        </time>
      </div>

      <h2 class="card-title-wrap">
        <a
          class="card-headline-link"
          href="${esc(safeHref(article.url))}"
          target="_blank"
          rel="noopener noreferrer"
        >${esc(article.title)}</a>
      </h2>

      ${summaryText}

      <div class="card-actions">
        <button
          type="button"
          class="crosscheck-btn"
          data-crosscheck-id="${esc(article.id)}"
          aria-label="Cross-check headline across sources"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M16 3h5v5" />
            <path d="M4 20L21 3" />
            <path d="M21 16v5h-5" />
            <path d="M15 15l6 6" />
            <path d="M4 4l5 5" />
          </svg>
          <span>Cross-Check</span>
          ${matchCount > 0 ? `<span class="cc-count-badge" title="${matchCount} related stories">${matchCount}</span>` : ''}
        </button>

        <div class="card-right-actions">
          <button
            type="button"
            class="card-action-icon ${saved ? 'is-saved' : ''}"
            data-bookmark-id="${esc(article.id)}"
            aria-label="${saved ? 'Remove bookmark' : 'Save bookmark locally'}"
            aria-pressed="${saved}"
            title="${saved ? 'Saved locally' : 'Save for later'}"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
            </svg>
          </button>
          <a
            class="card-action-icon"
            href="${esc(safeHref(article.url))}"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Open original article in new tab"
            title="Open original article"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
              <polyline points="15 3 21 3 21 9" />
              <line x1="10" y1="14" x2="21" y2="3" />
            </svg>
          </a>
        </div>
      </div>
    </article>
  `;
}

function renderFeed() {
  if (state.loading && state.items.length === 0) {
    renderSkeletons();
    dom.feedCountLabel.textContent = 'Connecting to 9 sources…';
    return;
  }

  const list = getFilteredArticles();
  const isSearch = Boolean(state.query.trim());
  const tabName = state.activeTab === 'all'
    ? 'all stories'
    : state.activeTab === 'bookmarks'
      ? 'saved bookmarks'
      : `${state.activeTab} stories`;

  dom.feedCountLabel.textContent = isSearch
    ? `${list.length} result${list.length === 1 ? '' : 's'} for “${state.query.trim()}”`
    : `${list.length} ${tabName}`;

  if (list.length === 0) {
    if (state.activeTab === 'bookmarks' && !isSearch) {
      dom.newsStream.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
              <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
            </svg>
          </div>
          <h3>No bookmarks saved yet</h3>
          <p>Tap the bookmark icon on any headline to save it privately on this device for offline reading.</p>
          <button type="button" class="btn-secondary" data-jump-tab="all">Browse live news</button>
        </div>
      `;
      return;
    }

    if (isSearch) {
      dom.newsStream.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round">
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
          </div>
          <h3>No matching stories</h3>
          <p>Try a broader keyword or switch to the All tab to search across every loaded feed.</p>
          <button type="button" class="btn-secondary" id="btn-empty-clear-search">Clear search</button>
        </div>
      `;
      return;
    }

    dom.newsStream.innerHTML = `
      <div class="empty-state">
        <h3>Feeds are temporarily quiet</h3>
        <p>No stories loaded for this category yet. Pull down or tap below to retry fetching live RSS feeds.</p>
        <button type="button" class="btn-secondary" id="btn-empty-retry">Retry now</button>
      </div>
    `;
    return;
  }

  dom.newsStream.innerHTML = list.map((article, idx) => renderCardHtml(article, idx)).join('');
}

function findArticleById(id) {
  return state.items.find((a) => a.id === id) || state.bookmarks.find((a) => a.id === id) || null;
}

/* ==========================================================================
   Bottom Sheet Mechanics (Cross-Check & Sources Status)
   ========================================================================== */

function openSheet(sheetEl) {
  if (state.activeSheetId && state.activeSheetId !== sheetEl.id) {
    const prev = document.getElementById(state.activeSheetId);
    if (prev) {
      prev.classList.remove('is-open');
      prev.hidden = true;
    }
  }
  state.activeSheetId = sheetEl.id;
  document.body.classList.add('sheet-open');
  dom.backdrop.hidden = false;
  sheetEl.hidden = false;
  sheetEl.style.transform = '';
  requestAnimationFrame(() => {
    dom.backdrop.classList.add('is-open');
    sheetEl.classList.add('is-open');
  });
}

function closeActiveSheet() {
  if (!state.activeSheetId) return;
  const sheet = document.getElementById(state.activeSheetId);
  dom.backdrop.classList.remove('is-open');
  if (sheet) {
    sheet.classList.remove('is-open');
    sheet.style.transform = '';
  }
  const closingId = state.activeSheetId;
  state.activeSheetId = null;
  document.body.classList.remove('sheet-open');
  setTimeout(() => {
    if (state.activeSheetId !== closingId) {
      dom.backdrop.hidden = true;
      if (sheet) sheet.hidden = true;
    }
  }, 290);
}

function openCrossCheckSheet(article) {
  const { keywords, matches } = state.matcher.matchArticle(article, 10);
  const externalUrls = buildExternalSearchUrls(article.title);

  const keywordHtml = keywords.length
    ? `<div class="keyword-chips">${keywords.map((k) => `<span class="keyword-chip">${esc(k)}</span>`).join('')}</div>`
    : '';

  const matchesHtml = matches.length
    ? `
      <div class="cc-matches-list">
        ${matches.map(({ article: m, sharedTerms, strength }) => `
          <a
            class="cc-match-item"
            href="${esc(safeHref(m.url))}"
            target="_blank"
            rel="noopener noreferrer"
          >
            <div class="cc-match-meta">
              <span class="source-badge">
                <span class="source-dot" style="background:${esc(m.sourceAccent || 'var(--accent)')}" aria-hidden="true"></span>
                ${esc(m.sourceName)}
              </span>
              <span class="category-tag cat-${esc(m.category)}">${esc(m.categoryLabel)}</span>
              <span class="strength-tag ${strength}">${strength === 'strong' ? 'Strong match' : 'Related'}</span>
              <time class="pub-time" datetime="${esc(m.publishedAt || '')}">${esc(formatRelativeTime(m.publishedAt))}</time>
            </div>
            <div class="cc-match-title">${esc(m.title)}</div>
            <div class="cc-match-shared">Shared: <strong>${sharedTerms.map(esc).join(', ')}</strong></div>
          </a>
        `).join('')}
      </div>
    `
    : `
      <div class="cc-empty-matches">
        No other currently loaded feed shares multiple key terms with this headline yet. Use the one-tap Google News or Reuters search buttons above to verify independently.
      </div>
    `;

  dom.ccSheetBody.innerHTML = `
    <div class="cc-target-card">
      <div class="cc-target-meta">
        <span class="source-badge">
          <span class="source-dot" style="background:${esc(article.sourceAccent || 'var(--accent)')}" aria-hidden="true"></span>
          ${esc(article.sourceName)}
        </span>
        <span class="category-tag cat-${esc(article.category)}">${esc(article.categoryLabel)}</span>
        <span class="pub-time">${esc(formatRelativeTime(article.publishedAt))}</span>
      </div>
      <a class="cc-target-headline" href="${esc(safeHref(article.url))}" target="_blank" rel="noopener noreferrer">
        ${esc(article.title)} ↗
      </a>
    </div>

    <div>
      <div class="sheet-section-label" style="margin-bottom:8px;">
        <span>One-tap headline verification</span>
      </div>
      <div class="verify-links-grid">
        <a class="verify-link-btn" href="${esc(externalUrls.googleNews)}" target="_blank" rel="noopener noreferrer">
          <span>Google News</span>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
            <polyline points="15 3 21 3 21 9" />
            <line x1="10" y1="14" x2="21" y2="3" />
          </svg>
        </a>
        <a class="verify-link-btn" href="${esc(externalUrls.reuters)}" target="_blank" rel="noopener noreferrer">
          <span>Reuters Search</span>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
            <polyline points="15 3 21 3 21 9" />
            <line x1="10" y1="14" x2="21" y2="3" />
          </svg>
        </a>
      </div>
    </div>

    ${keywordHtml ? `
      <div>
        <div class="sheet-section-label" style="margin-bottom:7px;">
          <span>Matched topic keywords</span>
        </div>
        ${keywordHtml}
      </div>
    ` : ''}

    <div>
      <div class="sheet-section-label" style="margin-bottom:4px;">
        <span>Other loaded feeds</span>
        <span>${matches.length} found</span>
      </div>
      ${matchesHtml}
    </div>
  `;

  dom.ccSheetBody.scrollTop = 0;
  openSheet(dom.ccSheet);
  navigator.vibrate?.(10);
}

function renderSourcesSheet() {
  const groups = [
    { key: 'national', label: 'National (India)' },
    { key: 'rural', label: 'Rural & Grassroots (India)' },
    { key: 'international', label: 'International' },
  ];

  const installHtml = state.deferredInstallPrompt
    ? `
      <button type="button" class="install-inline-btn" id="btn-pwa-install">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="7 10 12 15 17 10" />
          <line x1="12" y1="15" x2="12" y2="3" />
        </svg>
        Install Varta on Android
      </button>
    `
    : '';

  const groupedHtml = groups.map((group) => {
    const list = state.sources.filter((s) => s.category === group.key);
    if (list.length === 0) return '';
    return `
      <div>
        <div class="sheet-section-label" style="margin-bottom:4px;">
          <span>${esc(group.label)}</span>
        </div>
        <div class="source-group-list">
          ${list.map((s) => `
            <div class="source-status-row">
              <div class="source-status-left">
                <a class="source-status-name" href="${esc(safeHref(s.homepage))}" target="_blank" rel="noopener noreferrer">
                  <span class="source-dot" style="background:${esc(s.accent || 'var(--accent)')}"></span>
                  <span>${esc(s.name)}</span>
                </a>
                <span class="source-status-note">${esc(s.status === 'error' ? (s.error || 'Unavailable') : (s.feedLabel || 'Live RSS'))}</span>
              </div>
              <span class="source-status-right ${esc(s.status)}">
                ${s.status === 'ok' ? `${s.itemCount} items` : s.status === 'stale' ? 'Cached' : 'Offline'}
              </span>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }).join('');

  dom.sourcesSheetBody.innerHTML = `
    <div class="sync-summary-row">
      <span>Last updated: <strong>${esc(state.updatedAt ? formatExactTime(state.updatedAt) : 'Not synced yet')}</strong></span>
      <span>${state.items.length} stories</span>
    </div>
    ${installHtml}
    ${groupedHtml}
    <p style="font-size:0.74rem;color:var(--text-tertiary);line-height:1.45;">
      Varta fetches feeds through its lightweight server proxy to eliminate CORS blocks, caches results for 15 minutes, and stores zero analytics or tracking cookies.
    </p>
  `;
}

// Swipe-down to dismiss active bottom sheet
document.querySelectorAll('.sheet-handle-zone').forEach((handle) => {
  let startY = 0;
  let currentY = 0;
  let dragging = false;
  const sheet = document.getElementById(handle.dataset.dismissSheet);

  handle.addEventListener('touchstart', (e) => {
    if (!sheet || !sheet.classList.contains('is-open')) return;
    startY = e.touches[0].clientY;
    currentY = startY;
    dragging = true;
    sheet.classList.add('is-dragging');
  }, { passive: true });

  handle.addEventListener('touchmove', (e) => {
    if (!dragging) return;
    currentY = e.touches[0].clientY;
    const dy = Math.max(0, currentY - startY);
    sheet.style.transform = `translate(-50%, ${dy}px)`;
  }, { passive: true });

  handle.addEventListener('touchend', () => {
    if (!dragging) return;
    dragging = false;
    sheet.classList.remove('is-dragging');
    const dy = currentY - startY;
    if (dy > 90) {
      closeActiveSheet();
    } else {
      sheet.style.transform = '';
    }
  });
});

/* ==========================================================================
   Pull-to-Refresh Touch Gesture (Pixel 7 Ergonomics)
   ========================================================================== */

let ptrStartY = null;
let ptrPull = 0;
let ptrArmed = false;

window.addEventListener('touchstart', (e) => {
  if (state.activeSheetId || state.refreshing) return;
  if (window.scrollY <= 2) {
    ptrStartY = e.touches[0].clientY;
    ptrPull = 0;
    ptrArmed = false;
  } else {
    ptrStartY = null;
  }
}, { passive: true });

window.addEventListener('touchmove', (e) => {
  if (ptrStartY === null || state.activeSheetId || state.refreshing) return;
  if (window.scrollY > 4) {
    ptrStartY = null;
    dom.ptrIndicator.style.height = '0px';
    return;
  }
  const dy = e.touches[0].clientY - ptrStartY;
  if (dy > 12) {
    ptrPull = Math.min(84, (dy - 12) * 0.55);
    dom.ptrIndicator.style.height = `${ptrPull}px`;
    dom.ptrSpinner.style.transform = `rotate(${ptrPull * 4.2}deg)`;
    const shouldArm = ptrPull >= 56;
    if (shouldArm !== ptrArmed) {
      ptrArmed = shouldArm;
      dom.ptrLabel.textContent = ptrArmed ? 'Release to refresh' : 'Pull to refresh';
      if (ptrArmed) navigator.vibrate?.(10);
    }
  }
}, { passive: true });

window.addEventListener('touchend', async () => {
  if (ptrStartY === null) return;
  ptrStartY = null;
  if (ptrArmed && !state.refreshing) {
    dom.ptrIndicator.classList.add('is-refreshing');
    dom.ptrLabel.textContent = 'Refreshing…';
    dom.ptrIndicator.style.height = '44px';
    await fetchFeeds({ force: true });
    dom.ptrIndicator.classList.remove('is-refreshing');
  }
  dom.ptrIndicator.style.height = '0px';
  dom.ptrSpinner.style.transform = '';
  dom.ptrLabel.textContent = 'Pull to refresh';
  ptrArmed = false;
});

/* ==========================================================================
   Event Wiring
   ========================================================================== */

function setActiveTab(tab) {
  state.activeTab = tab;
  dom.tabs.forEach((btn) => {
    const active = btn.dataset.tab === tab;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
    if (active) {
      btn.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    }
  });
  const url = new URL(window.location.href);
  if (tab === 'all') url.searchParams.delete('tab');
  else url.searchParams.set('tab', tab);
  window.history.replaceState({}, '', url);
  window.scrollTo({ top: 0, behavior: 'auto' });
  renderFeed();
}

dom.tabs.forEach((btn) => {
  btn.addEventListener('click', () => setActiveTab(btn.dataset.tab));
});

dom.btnRefresh.addEventListener('click', () => {
  navigator.vibrate?.(10);
  fetchFeeds({ force: true });
});

dom.btnSources.addEventListener('click', () => {
  renderSourcesSheet();
  openSheet(dom.sourcesSheet);
});

dom.backdrop.addEventListener('click', closeActiveSheet);
document.querySelectorAll('[data-close-sheet]').forEach((btn) => {
  btn.addEventListener('click', closeActiveSheet);
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && state.activeSheetId) {
    closeActiveSheet();
  }
});

// Delegated clicks inside news stream & sources sheet
dom.newsStream.addEventListener('click', (e) => {
  const ccBtn = e.target.closest('[data-crosscheck-id]');
  if (ccBtn) {
    const article = findArticleById(ccBtn.dataset.crosscheckId);
    if (article) openCrossCheckSheet(article);
    return;
  }
  const bmBtn = e.target.closest('[data-bookmark-id]');
  if (bmBtn) {
    const article = findArticleById(bmBtn.dataset.bookmarkId);
    if (article) toggleBookmark(article);
    return;
  }
  const jumpBtn = e.target.closest('[data-jump-tab]');
  if (jumpBtn) {
    setActiveTab(jumpBtn.dataset.jumpTab);
    return;
  }
  if (e.target.closest('#btn-empty-clear-search')) {
    dom.searchInput.value = '';
    state.query = '';
    dom.btnSearchClear.hidden = true;
    renderFeed();
    return;
  }
  if (e.target.closest('#btn-empty-retry')) {
    fetchFeeds({ force: true });
  }
});

dom.sourcesSheetBody.addEventListener('click', async (e) => {
  if (e.target.closest('#btn-pwa-install') && state.deferredInstallPrompt) {
    state.deferredInstallPrompt.prompt();
    const choice = await state.deferredInstallPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      showToast('Installing Varta…');
    }
    state.deferredInstallPrompt = null;
    renderSourcesSheet();
  }
});

// Live search filtering
dom.searchInput.addEventListener('input', () => {
  state.query = dom.searchInput.value;
  dom.btnSearchClear.hidden = !state.query.length;
  renderFeed();
});

dom.btnSearchClear.addEventListener('click', () => {
  dom.searchInput.value = '';
  state.query = '';
  dom.btnSearchClear.hidden = true;
  dom.searchInput.focus();
  renderFeed();
});

// Online / Offline & visibility auto-refresh
window.addEventListener('online', () => {
  state.isOffline = false;
  updateSyncChrome();
  fetchFeeds({ force: true, silent: true });
});

window.addEventListener('offline', () => {
  state.isOffline = true;
  updateSyncChrome();
});

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && Date.now() >= state.nextRefreshAt) {
    fetchFeeds({ force: false, silent: true });
  }
});

// Quiet capture of Android install prompt (no annoying pop-up!)
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  state.deferredInstallPrompt = e;
});

/* ==========================================================================
   Initialize App & Service Worker
   ========================================================================== */

updateBookmarkBadge();
setActiveTab(state.activeTab);

// Show instant cached snapshot while fetching fresh RSS feeds in the background
const cached = loadSnapshot();
if (cached) {
  state.items = cached.items;
  state.sources = cached.sources || [];
  state.updatedAt = cached.updatedAt;
  state.matcher = buildCrossCheckIndex([...state.items, ...state.bookmarks]);
  state.loading = false;
  renderFeed();
  updateSyncChrome();
}

// Fetch live RSS feeds immediately on page load
fetchFeeds({ force: false, silent: Boolean(cached) });

// 15-minute background refresh loop + 1s lightweight timer label tick
setInterval(() => {
  if (!document.hidden) {
    fetchFeeds({ force: true, silent: true });
  }
}, AUTO_REFRESH_MS);

setInterval(() => {
  updateSyncChrome();
}, 15_000);

// Smooth countdown seconds inside feed meta strip
setInterval(() => {
  if (state.activeSheetId === null && !document.hidden) {
    const remainingMs = Math.max(0, state.nextRefreshAt - Date.now());
    const mins = Math.floor(remainingMs / 60000);
    const secs = Math.floor((remainingMs % 60000) / 1000);
    dom.nextRefreshLabel.textContent = `Next refresh ${mins}:${String(secs).padStart(2, '0')}`;
  }
}, 1000);

// Register Service Worker for offline shell & Android installability
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch((err) => {
      console.warn('Service worker registration skipped:', err);
    });
  });
}
