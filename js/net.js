/* Surge network layer
   - Routes: Surge Cloud server(s) -> Groq direct -> optional backup providers
   - Falls over automatically when a route is blocked, down, or rejects the key
   - Falls over to another model when one hits its rate limit / is too big
   - Tracks the shared daily limits (server numbers, Groq headers, Groq 429 messages) */
(() => {
'use strict';
const CFG = window.SURGE_CONFIG || {};
const GROQ = 'https://api.groq.com/openai/v1';
const trim = u => String(u || '').trim().replace(/\/+$/, '');
const PROXIES = [CFG.proxyUrl, ...(Array.isArray(CFG.proxyUrls) ? CFG.proxyUrls : [])].map(trim).filter(Boolean);
const SELF = /^https?:$/.test(location.protocol) ? location.origin : '';

/* Same-site server: when Surge is hosted on Cloudflare Pages (see SETUP.txt) the AI lives at
   this site's own address, e.g. https://surge.pages.dev/openai/v1. If a computer can open
   Surge at all, it can reach that, so school filters that block *.workers.dev don't matter.
   Checked once on load; on other hosts (GitHub Pages, a file on disk) it just isn't found. */
const detected = (async () => {
  if (!SELF || PROXIES.includes(SELF)) return;
  try {
    const r = await fetch(SELF + '/health', {cache: 'no-store'});
    const j = r.ok && /json/.test(r.headers.get('content-type') || '') ? await r.json() : null;
    if (j && j.name === 'Surge Cloud') { PROXIES.unshift(SELF); bad.clear(); }
  } catch {}
})();
const BUILTIN = String(CFG.apiKey || '').trim();
const ALTS = (Array.isArray(CFG.fallbacks) ? CFG.fallbacks : []).filter(f => f && f.base && f.key);

let user = {own: false, key: ''};
const bad = new Map();      // route id -> retry-after timestamp
const cool = new Map();     // model -> timestamp until which it is rate limited
const limits = {server: null, rpd: null, tpm: null, daily: {}, at: 0};
const subs = new Set();
const emit = () => { limits.at = Date.now(); subs.forEach(f => { try { f(limits); } catch {} }); };

function routes() {
  const r = [];
  const sharedAvailable = PROXIES.length || BUILTIN;
  if (user.key && (user.own || !sharedAvailable)) r.push({id: 'own', kind: 'groq', label: 'Your Groq key', base: GROQ, auth: {Authorization: 'Bearer ' + user.key}});
  else {
    let n = 0;
    PROXIES.forEach(u => r.push({id: 'proxy:' + u, kind: 'proxy', label: u === SELF ? 'Surge Cloud (this site)' : n++ ? 'Backup server ' + (n - 1) : (PROXIES[0] === SELF ? 'Surge Cloud (workers.dev)' : 'Surge Cloud'), base: u + '/openai/v1', auth: {}, root: u}));
    if (BUILTIN) r.push({id: 'builtin', kind: 'groq', label: 'Groq (direct)', base: GROQ, auth: {Authorization: 'Bearer ' + BUILTIN}});
  }
  ALTS.forEach((f, i) => r.push({id: 'alt' + i, kind: 'alt', label: f.name || 'Backup provider', base: trim(f.base), auth: {Authorization: 'Bearer ' + f.key}, model: f.model}));
  return r;
}
function order() {
  const now = Date.now(), all = routes();
  return [...all.filter(r => !(bad.get(r.id) > now)), ...all.filter(r => bad.get(r.id) > now)];
}
const markBad = (r, ms = 90000) => bad.set(r.id, Date.now() + ms);

/* ---------- parsing helpers ---------- */
function parseDur(s) {
  if (!s) return 0; let t = 0, m;
  if ((m = /(\d+(?:\.\d+)?)h/.exec(s))) t += +m[1] * 3600;
  if ((m = /(\d+(?:\.\d+)?)m(?!s)/.exec(s))) t += +m[1] * 60;
  if ((m = /(\d+(?:\.\d+)?)s/.exec(s))) t += +m[1];
  if ((m = /(\d+(?:\.\d+)?)ms/.exec(s))) t += +m[1] / 1000;
  return t;
}
function parseLimitMsg(msg) {
  msg = String(msg || '');
  const m = /on (requests|tokens) per (day|minute|hour|second) \((\w+)\)/i.exec(msg) || [];
  const n = /Limit (\d+)(?:, Used (\d+))?(?:, Requested (\d+))?/i.exec(msg) || [];
  const w = /try again in ([\dhms.]+)/i.exec(msg);
  return {kind: (m[3] || '').toUpperCase(), limit: +n[1] || 0, used: +n[2] || 0, req: +n[3] || 0, wait: w ? parseDur(w[1]) : 0};
}
async function apiError(res) {
  let j = {}, txt = '';
  try { txt = await res.text(); j = JSON.parse(txt); } catch {}
  const e = new Error(j.error?.message || (txt && txt.length < 300 ? txt : '') || res.statusText || ('HTTP ' + res.status));
  e.status = res.status; e.retry = parseFloat(res.headers.get('retry-after')) || 0; e.code = j.error?.code || '';
  return e;
}
function readHeaders(h, route, model) {
  const num = n => { const v = h.get(n); return v == null || v === '' ? null : +v; };
  const lr = num('x-ratelimit-limit-requests'), rr = num('x-ratelimit-remaining-requests');
  if (lr != null && rr != null) limits.rpd = {limit: lr, remaining: rr, reset: parseDur(h.get('x-ratelimit-reset-requests')), model, at: Date.now()};
  const lt = num('x-ratelimit-limit-tokens'), rt = num('x-ratelimit-remaining-tokens');
  if (lt != null && rt != null) limits.tpm = {limit: lt, remaining: rt, reset: parseDur(h.get('x-ratelimit-reset-tokens')), model, at: Date.now()};
  if (lr != null || lt != null) emit();
}
async function tryFetch(url, init, signal, ms) {
  const ac = new AbortController();
  const onAbort = () => ac.abort();
  if (signal) { if (signal.aborted) throw Object.assign(new Error('aborted'), {name: 'AbortError'}); signal.addEventListener('abort', onAbort); }
  let timedOut = false;
  const t = setTimeout(() => { timedOut = true; ac.abort(); }, ms);
  try { const r = await fetch(url, {...init, signal: ac.signal}); clearTimeout(t); return r; }
  catch (e) {
    clearTimeout(t);
    if (signal?.aborted) throw Object.assign(new Error('aborted'), {name: 'AbortError'});
    const err = new TypeError(timedOut ? 'The connection timed out' : (e.message || 'Network error'));
    err.net = true; err.timeout = timedOut; throw err;
  } finally { signal?.removeEventListener('abort', onAbort); }
}

/* ---------- chat with automatic fallbacks ----------
   o.model       requested model
   o.ladder(m)   -> other models to try if m is rate limited
   o.makeBody(model, hint, route) -> request body (hint.limit = token limit we must fit under, hint.noReason)
   o.onSwitch(info) -> told when we fall back to another model or route */
async function chat(o) {
  await detected;
  const rs = order(); let last = null, firstRoute = rs[0];
  if (!rs.length) { const e = new Error('Not connected'); e.status = 0; e.none = true; throw e; }
  for (const route of rs) {
    let models = route.kind === 'alt' ? [route.model || o.model] : [o.model, ...(o.ladder ? o.ladder(o.model) : [])];
    models = models.filter((m, i) => m && models.indexOf(m) === i);
    const fresh = models.filter(m => !(cool.get(m) > Date.now()));
    if (fresh.length && route.kind !== 'alt') models = fresh;
    for (let mi = 0; mi < models.length; mi++) {
      const model = models[mi], hint = {};
      for (let attempt = 0; attempt < 3; attempt++) {
        const body = o.makeBody(model, hint, route);
        let res;
        try { res = await tryFetch(route.base + '/chat/completions', {method: 'POST', headers: {...route.auth, 'Content-Type': 'application/json'}, body: JSON.stringify(body)}, o.signal, 30000); }
        catch (e) { if (e.name === 'AbortError') throw e; if (route.kind === 'proxy') e.why = await probe(route.root); last = e; markBad(route); mi = models.length; break; }
        readHeaders(res.headers, route, model);
        if (res.ok) {
          if (model !== o.model || route !== firstRoute) o.onSwitch?.({from: o.model, to: model, route, routeChanged: route !== firstRoute, why: last?.message || ''});
          return {res, route, model};
        }
        const err = await apiError(res); last = err; err.route = route; err.model = model;
        const p = parseLimitMsg(err.message);
        if (res.status === 400 && !hint.noReason && /reasoning|unsupported|not supported|property/i.test(err.message)) { hint.noReason = true; continue; }
        if (res.status === 413 || (res.status === 400 && /too large|reduce/i.test(err.message))) {
          if (p.limit && attempt === 0) { hint.limit = p.limit; continue; }
          break;                                   // next model
        }
        if (res.status === 429) {
          const wait = Math.min(Math.max(p.wait || err.retry || 30, 5), 3600);
          cool.set(model, Date.now() + wait * 1000);
          err.wait = wait; err.limitKind = p.kind;
          if (p.kind === 'TPD' || p.kind === 'RPD') { limits.daily[model] = {kind: p.kind, limit: p.limit, used: p.used, at: Date.now(), wait}; emit(); }
          break;                                   // next model
        }
        if (res.status === 404 || /decommission|does not exist|not found/i.test(err.message)) break;
        if (res.status === 401) { markBad(route, 600000); mi = models.length; break; }
        if (res.status === 403 || res.status >= 500) { markBad(route, 60000); mi = models.length; break; }
        throw err;                                  // 400 etc: the request itself is wrong
      }
    }
  }
  if (last) last.exhausted = true;
  throw last || new Error('No route available');
}

/* ---------- generic request (models list, audio) with route failover ---------- */
async function request(path, init = {}, opt = {}) {
  await detected;
  const rs = order().filter(r => r.kind !== 'alt'); let last = null;
  if (!rs.length) { const e = new Error('Not connected'); e.none = true; throw e; }
  for (const route of rs) {
    try {
      const res = await tryFetch(route.base + path, {...init, headers: {...(init.headers || {}), ...route.auth}}, opt.signal, opt.timeout || 20000);
      readHeaders(res.headers, route);
      if (res.ok) return {res, route};
      const err = await apiError(res); last = err;
      if (res.status === 401) { markBad(route, 600000); continue; }
      if (res.status === 403 || res.status >= 500) { markBad(route, 60000); continue; }
      throw err;
    } catch (e) { if (e.name === 'AbortError') throw e; if (e.net) { last = e; markBad(route); continue; } throw e; }
  }
  throw last;
}

/* ---------- shared usage from Surge Cloud ---------- */
let lastPoll = 0;
async function pollServer(force) {
  await detected;
  const r = order().find(x => x.kind === 'proxy');
  if (!r) return null;
  if (!force && Date.now() - lastPoll < 240000) return limits.server;
  lastPoll = Date.now();
  try {
    const res = await tryFetch(r.root + '/usage', {cache: 'no-store'}, null, 8000);
    if (!res.ok) return null;
    limits.server = await res.json(); limits.server.at = Date.now(); emit();
    return limits.server;
  } catch { return null; }
}

/* ---------- why did a route fail? ----------
   A normal (CORS) request that fails tells us nothing. A no-cors request can still
   tell whether the server answered at all:
     answered  -> the server is reachable but sent an error page without CORS headers
                  (almost always Cloudflare's free daily limit of 100,000 requests, or a Worker crash)
     no answer -> this network / filter / extension blocks the address */
async function probe(root) {
  if (!root) return 'unknown';
  try { await tryFetch(root + '/health?p=' + Date.now(), {mode: 'no-cors', cache: 'no-store'}, null, 8000); return 'server'; }
  catch { return 'blocked'; }
}
const WHY = {
  server: 'The server answered with an error. Its free daily request limit is probably used up (resets at midnight UTC).',
  blocked: 'Could not connect. This network or a filter on this computer blocks it.',
};

/* ---------- connection test ---------- */
async function test() {
  await detected;
  const out = [];
  for (const route of routes()) {
    const t0 = performance.now();
    try {
      const res = await tryFetch(route.base + '/models', {headers: route.auth}, null, 9000);
      const ms = Math.round(performance.now() - t0);
      if (res.ok) out.push({route, ok: true, ms});
      else { const e = await apiError(res); out.push({route, ok: false, ms, status: e.status, msg: e.message}); }
    } catch (e) {
      const why = route.kind === 'proxy' ? await probe(route.root) : 'unknown';
      out.push({route, ok: false, why, msg: WHY[why] || (e.timeout ? 'Timed out. This network may block it.' : 'Could not connect. This network may block it.')});
    }
  }
  return out;
}

window.SurgeNet = {
  chat, request, pollServer, test, probe, parseLimitMsg, limits,
  setUser(own, key) { user = {own: !!own, key: String(key || '').trim()}; bad.clear(); },
  routes, order, detected, hasProxy: () => PROXIES.length > 0,
  get ready() { return routes().length > 0; },
  get shared() { return !!(PROXIES.length || BUILTIN); },
  get mode() { const r = order()[0]; return r ? r.kind : 'none'; },
  cooling: m => (cool.get(m) || 0) > Date.now(),
  coolUntil: m => cool.get(m) || 0,
  onLimits(f) { subs.add(f); return () => subs.delete(f); },
  noteLocal() { emit(); },
  GROQ,
};
})();
