import { getLang, setLang, t } from './i18n.js';
import { lineBadge } from './lines.js';

const API = window.KVV_API_BASE ?? '';
const REFRESH_MS = 30_000;
const TICK_MS = 10_000;
const FAV_KEY = 'kvv.favorites.v1';
const RECENT_KEY = 'kvv.recent.v1';

const view = document.getElementById('view');

// ---------- utilities ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));

const store = {
  get(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ }
  },
};

const clock = (ms) => new Date(ms).toLocaleTimeString('de-DE', {
  hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin',
});

/** "Karlsruhe, Kronenplatz (U)" → "Kronenplatz (U)" */
const shortStopName = (name) => (name ?? '').replace(/^Karlsruhe,\s*/, '');

async function api(path) {
  const r = await fetch(`${API}${path}`);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

function minutesUntil(ms, now = Date.now()) {
  return Math.floor((ms - now) / 60000);
}

function countdownText(dep, now = Date.now()) {
  if (dep.cancelled) return t('cancelled');
  const m = minutesUntil(dep.time, now);
  if (m <= 0) return t('now');
  if (m >= 60) return t('inHours', { h: Math.floor(m / 60), m: m % 60 });
  return t('inMin', { n: m });
}

function badgeHtml(line, product, extraClass = '') {
  const { shape, style } = lineBadge(line, product);
  return `<span class="badge ${shape} ${extraClass}" style="${style}">${esc(line)}</span>`;
}

function delayHtml(dep) {
  if (dep.cancelled) return `<span class="delay late">${esc(t('cancelled'))}</span>`;
  if (!dep.realtime) return `<span class="delay sched" title="${esc(t('scheduledOnly'))}">~</span>`;
  if (dep.delayMin > 0) return `<span class="delay late">+${dep.delayMin}</span>`;
  return '<span class="delay ontime">+0</span>';
}

// ---------- favorites & recents ----------
const favKey = (f) => `${f.stopId}|${[...f.lines].sort().join(',')}|${f.dir ?? ''}`;
const getFavorites = () => store.get(FAV_KEY, []);

function toggleFavorite(fav) {
  const list = getFavorites();
  const key = favKey(fav);
  const idx = list.findIndex((f) => favKey(f) === key);
  if (idx >= 0) list.splice(idx, 1); else list.push(fav);
  store.set(FAV_KEY, list);
  return idx < 0;
}

function rememberStop(stop) {
  const list = store.get(RECENT_KEY, []).filter((s) => s.id !== stop.id);
  list.unshift({ id: stop.id, name: stop.name });
  store.set(RECENT_KEY, list.slice(0, 5));
}

// ---------- routing ----------
function parseRoute() {
  const [path, query = ''] = location.hash.replace(/^#/, '').split('?');
  const params = new URLSearchParams(query);
  const m = path.match(/^\/stop\/(\d+)/);
  if (m) {
    return {
      name: 'stop',
      stopId: m[1],
      stopName: params.get('name') ?? '',
      lines: (params.get('lines') ?? '').split(',').filter(Boolean),
      dir: params.get('dir') || null,
    };
  }
  return { name: 'home' };
}

function stopHref(stopId, name, lines = [], dir = null) {
  const p = new URLSearchParams();
  if (name) p.set('name', name);
  if (lines.length) p.set('lines', lines.join(','));
  if (dir) p.set('dir', dir);
  return `#/stop/${stopId}?${p}`;
}

// ---------- timers ----------
let timers = [];
function clearTimers() { timers.forEach(clearInterval); timers = []; }
function every(ms, fn) { timers.push(setInterval(() => { if (!document.hidden) fn(); }, ms)); }

// ---------- home ----------
function renderHome() {
  const favorites = getFavorites();
  const recent = store.get(RECENT_KEY, []);
  view.innerHTML = `
    <form class="search" role="search" onsubmit="return false">
      <label for="q" class="visually-hidden">${esc(t('searchLabel'))}</label>
      <input id="q" type="search" autocomplete="off" enterkeyhint="search"
             placeholder="${esc(t('search'))}">
      <ul id="results" class="results" role="listbox" hidden></ul>
    </form>
    <section class="saved" aria-labelledby="saved-h">
      <h2 id="saved-h">${esc(t('saved'))}</h2>
      ${favorites.length
        ? `<ul class="favs">${favorites.map((f) => `
            <li class="fav" data-key="${esc(favKey(f))}">
              <a href="${stopHref(f.stopId, f.name, f.lines, f.dir)}">
                <span class="fav-name">${esc(shortStopName(f.name))}</span>
                <span class="fav-filter">${f.lines.map((l) => badgeHtml(l, /^S/.test(l) ? 'sbahn' : 'tram', 'small')).join('')}${f.dir ? `<span class="fav-dir">${esc(f.dir)}</span>` : ''}</span>
                <span class="fav-next" aria-live="polite"><span class="muted">…</span></span>
              </a>
            </li>`).join('')}</ul>`
        : `<p class="empty">${esc(t('emptySaved'))}</p>`}
    </section>
    ${recent.length ? `
      <section class="recent" aria-labelledby="recent-h">
        <h2 id="recent-h">${esc(t('recent'))}</h2>
        <ul class="plain">${recent.map((s) => `
          <li><a href="${stopHref(s.id, s.name)}">${esc(shortStopName(s.name))}</a></li>`).join('')}
        </ul>
      </section>` : ''}
  `;
  setupSearch();
  if (favorites.length) {
    loadFavorites(favorites);
    every(REFRESH_MS, () => loadFavorites(getFavorites()));
  }
}

function setupSearch() {
  const input = document.getElementById('q');
  const results = document.getElementById('results');
  let debounce;
  let seq = 0;

  input.addEventListener('input', () => {
    clearTimeout(debounce);
    const q = input.value.trim();
    if (q.length < 2) { results.hidden = true; return; }
    debounce = setTimeout(async () => {
      const mine = ++seq;
      results.hidden = false;
      results.innerHTML = `<li class="muted">${esc(t('searching'))}</li>`;
      try {
        const { stops } = await api(`/api/stops?q=${encodeURIComponent(q)}`);
        if (mine !== seq) return;
        results.innerHTML = stops.length
          ? stops.map((s) => `
              <li role="option"><a href="${stopHref(s.id, s.name)}">
                <span>${esc(s.shortName || s.name)}</span>
                <span class="muted">${esc(s.place)}</span>
              </a></li>`).join('')
          : `<li class="muted">${esc(t('noResults', { q }))}</li>`;
      } catch {
        if (mine === seq) results.innerHTML = `<li class="error">${esc(t('errorEmpty'))}</li>`;
      }
    }, 250);
  });
}

const favCache = new Map(); // stopId -> departures

async function loadFavorites(favorites) {
  const stopIds = [...new Set(favorites.map((f) => f.stopId))];
  await Promise.all(stopIds.map(async (id) => {
    try {
      const data = await api(`/api/departures?stop=${id}&limit=40`);
      favCache.set(id, data.departures);
    } catch { /* keep previous */ }
  }));
  paintFavorites(favorites);
}

function paintFavorites(favorites) {
  const now = Date.now();
  for (const f of favorites) {
    const el = view.querySelector(`.fav[data-key="${CSS.escape(favKey(f))}"] .fav-next`);
    if (!el) continue;
    const deps = favCache.get(f.stopId);
    if (!deps) { el.innerHTML = `<span class="muted">–</span>`; continue; }
    const next = applyFilter(deps, f.lines, f.dir)
      .filter((d) => d.time >= now - 30_000).slice(0, 3);
    el.innerHTML = next.length
      ? next.map((d, i) => `
          <span class="fav-dep ${i === 0 ? 'first' : ''} ${d.cancelled ? 'is-cancelled' : ''}">
            ${f.lines.length === 1 ? '' : badgeHtml(d.line, d.product, 'small')}
            ${i === 0 ? `<b>${esc(countdownText(d, now))}</b>` : esc(clock(d.time))}
          </span>`).join('')
      : `<span class="muted">${esc(t('noDepartures'))}</span>`;
  }
}

// ---------- stop ----------
function applyFilter(deps, lines, dir) {
  return deps.filter((d) => (!lines.length || lines.includes(d.line)) && (!dir || d.direction === dir));
}

const stopState = { departures: null, fetchedAt: 0, error: false, stopName: '' };

function renderStop(route) {
  stopState.departures = null;
  stopState.error = false;
  stopState.stopName = route.stopName;
  view.innerHTML = `
    <nav class="crumbs"><a href="#/" class="back">${esc(t('back'))}</a></nav>
    <div class="stop-head">
      <h1 id="stop-name">${esc(shortStopName(route.stopName) || '…')}</h1>
      <button type="button" id="star" class="star" aria-pressed="false"></button>
    </div>
    <section id="hero" class="hero" aria-live="polite"><p class="muted">${esc(t('loading'))}</p></section>
    <div id="line-filter" class="chips" role="group"></div>
    <div id="dir-filter" class="chips dirs" role="group"></div>
    <ol id="deps" class="deps"></ol>
    <footer class="status">
      <span id="updated"></span>
      <button type="button" id="refresh" class="link">${esc(t('refresh'))}</button>
    </footer>
  `;
  document.getElementById('refresh').addEventListener('click', () => loadStop(route));
  document.getElementById('star').addEventListener('click', () => {
    const name = stopState.stopName || route.stopName;
    toggleFavorite({ stopId: route.stopId, name, lines: route.lines, dir: route.dir });
    paintStar(route);
  });
  paintStar(route);
  loadStop(route);
  every(REFRESH_MS, () => loadStop(route));
  every(TICK_MS, () => paintStop(route));
}

function paintStar(route) {
  const btn = document.getElementById('star');
  const key = favKey({ stopId: route.stopId, lines: route.lines, dir: route.dir });
  const on = getFavorites().some((f) => favKey(f) === key);
  btn.setAttribute('aria-pressed', String(on));
  btn.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4L2.8 9.5l6.4-.8z"/></svg><span>${esc(on ? t('unsave') : t('save'))}</span>`;
}

async function loadStop(route) {
  try {
    const data = await api(`/api/departures?stop=${route.stopId}&limit=60`);
    stopState.departures = data.departures;
    stopState.fetchedAt = data.fetchedAt ?? Date.now();
    stopState.error = false;
    if (data.stop?.name) {
      stopState.stopName = data.stop.name;
      document.getElementById('stop-name').textContent = shortStopName(data.stop.name);
      document.title = `${shortStopName(data.stop.name)} – KVV Abfahrt`;
      rememberStop({ id: route.stopId, name: data.stop.name });
    }
  } catch {
    stopState.error = true;
  }
  paintStop(route);
}

function updateRoute(route, changes) {
  const next = { ...route, ...changes };
  history.replaceState(null, '', stopHref(next.stopId, stopState.stopName || next.stopName, next.lines, next.dir));
  Object.assign(route, next);
  paintStar(route);
  paintStop(route);
}

function paintStop(route) {
  const hero = document.getElementById('hero');
  if (!hero) return;
  const deps = stopState.departures;
  const now = Date.now();

  const updated = document.getElementById('updated');
  if (stopState.fetchedAt) {
    const s = Math.round((now - stopState.fetchedAt) / 1000);
    updated.textContent = s < 5 ? t('updatedNow') : t('updated', { s });
  }

  if (!deps) {
    hero.innerHTML = stopState.error
      ? `<p class="error">${esc(t('errorEmpty'))}</p><button type="button" class="btn" id="retry">${esc(t('retry'))}</button>`
      : `<p class="muted">${esc(t('loading'))}</p>`;
    document.getElementById('retry')?.addEventListener('click', () => loadStop(route));
    return;
  }

  // Line chips: every line seen at this stop, in natural order.
  const lineMap = new Map();
  for (const d of deps) if (!lineMap.has(d.line)) lineMap.set(d.line, d.product);
  for (const l of route.lines) if (!lineMap.has(l)) lineMap.set(l, /^S/.test(l) ? 'sbahn' : 'tram');
  const lines = [...lineMap.keys()].sort((a, b) => a.localeCompare(b, 'de', { numeric: true }));

  const lineFilter = document.getElementById('line-filter');
  lineFilter.setAttribute('aria-label', t('allLines'));
  lineFilter.innerHTML = `
    <button type="button" class="chip" data-line="" aria-pressed="${!route.lines.length}">${esc(t('allLines'))}</button>
    ${lines.map((l) => `
      <button type="button" class="chip chip-line" data-line="${esc(l)}" aria-pressed="${route.lines.includes(l)}">
        ${badgeHtml(l, lineMap.get(l))}
      </button>`).join('')}`;
  lineFilter.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
    const l = b.dataset.line;
    let sel = [...route.lines];
    if (!l) sel = [];
    else if (sel.includes(l)) sel = sel.filter((x) => x !== l);
    else sel.push(l);
    updateRoute(route, { lines: sel, dir: null });
  }));

  // Direction chips for the selected lines.
  const forLines = applyFilter(deps, route.lines, null);
  const dirs = [...new Set(forLines.map((d) => d.direction).filter(Boolean))];
  const dirFilter = document.getElementById('dir-filter');
  dirFilter.hidden = dirs.length < 2 && !route.dir;
  dirFilter.setAttribute('aria-label', t('allDirections'));
  dirFilter.innerHTML = `
    <button type="button" class="chip" data-dir="" aria-pressed="${!route.dir}">${esc(t('allDirections'))}</button>
    ${dirs.map((d) => `<button type="button" class="chip" data-dir="${esc(d)}" aria-pressed="${route.dir === d}">${esc(d)}</button>`).join('')}`;
  dirFilter.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
    updateRoute(route, { dir: b.dataset.dir || null });
  }));

  const list = applyFilter(deps, route.lines, route.dir).filter((d) => d.time >= now - 30_000);
  const banner = stopState.error ? `<p class="error small">${esc(t('errorStale'))}</p>` : '';

  const next = list.find((d) => !d.cancelled) ?? list[0];
  if (!next) {
    hero.innerHTML = `${banner}<p class="empty">${esc(t('noDepartures'))}</p>`;
    document.getElementById('deps').innerHTML = '';
    return;
  }

  const mins = minutesUntil(next.time, now);
  hero.innerHTML = `
    ${banner}
    <div class="hero-line">
      ${badgeHtml(next.line, next.product, 'large')}
      <span class="hero-dir">${esc(next.direction)}</span>
    </div>
    <div class="hero-count ${mins <= 0 ? 'is-now' : ''}">
      ${mins <= 0
        ? `<span class="num">${esc(t('now'))}</span>`
        : mins >= 60
        ? `<span class="num">${esc(clock(next.time))}</span>`
        : `<span class="num">${mins}</span><span class="unit">${esc(t('min'))}</span>`}
    </div>
    <div class="hero-meta">
      <span class="time">${esc(clock(next.time))}</span>
      ${delayHtml(next)}
      ${next.platform ? `<span>${esc(t('platform', { p: next.platform }))}</span>` : ''}
    </div>`;

  document.getElementById('deps').innerHTML = list.filter((d) => d !== next).slice(0, 25).map((d) => `
    <li class="dep ${d.cancelled ? 'is-cancelled' : ''}">
      ${badgeHtml(d.line, d.product)}
      <span class="dep-main">
        <span class="dep-dir">${esc(d.direction)}</span>
        ${d.platform ? `<span class="dep-plat">${esc(t('platform', { p: d.platform }))}</span>` : ''}
      </span>
      <span class="dep-when">
        <span class="dep-count">${esc(countdownText(d, now))}</span>
        <span class="dep-time">${esc(clock(d.time))} ${d.cancelled ? '' : delayHtml(d)}</span>
      </span>
    </li>`).join('');
}

// ---------- shell ----------
function paintLangButtons() {
  document.querySelectorAll('[data-lang]').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.lang === getLang()));
  });
}

function render() {
  clearTimers();
  const route = parseRoute();
  if (route.name === 'stop') renderStop(route); else renderHome();
}

document.querySelectorAll('[data-lang]').forEach((b) => b.addEventListener('click', () => {
  setLang(b.dataset.lang);
  paintLangButtons();
  render();
}));

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) render();
});

window.addEventListener('hashchange', () => { render(); view.focus({ preventScroll: true }); window.scrollTo(0, 0); });

setLang(getLang());
paintLangButtons();
render();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}
