/* =====================================================================
   Surge Cloud — a tiny Cloudflare Worker that keeps your Groq key secret,
   counts the daily usage of EVERYONE using your Surge, and can fall back to
   a second AI provider if Groq is down or out of quota.

   Settings (Worker → Settings → Variables and Secrets):
     GROQ_API_KEY       (Secret, required)  your gsk_... key
     ALLOWED_ORIGINS    (optional) sites allowed to use this, comma separated.
                        Default: *  (anyone).  Add  null  to allow index.html opened from a computer.
     RATE_LIMIT         (optional) messages per minute per person (default 20)
     MAX_TOKENS         (optional) longest reply allowed (default 8192)
     ALLOWED_MODELS     (optional) comma list of model ids, default: all
     DAILY_TOKENS       (optional) your total daily token budget for everyone.
                        Shown as the "daily capacity" bar. 0 or empty = just show usage.
     USER_DAILY_TOKENS  (optional) most tokens one person can use per day (fair share). 0 = no cap.
     FALLBACK_BASE_URL  (optional) another OpenAI-compatible API, e.g. https://api.cerebras.ai/v1
     FALLBACK_API_KEY   (Secret, optional) key for that provider
     FALLBACK_MODEL     (optional) model id to use there

   Storage (recommended, so the daily numbers are shared by every server copy and survive restarts):
     Storage & Databases → KV → Create namespace "surge-usage" → on this worker:
     Settings → Bindings → Add → KV namespace → Variable name  SURGE_KV
     Without it, each copy of the server keeps its own count, which resets often.
     Counts are saved in batches (about once every 90 seconds per server copy), which keeps
     well inside the free KV limit of 1,000 saves a day.
   ===================================================================== */

const GROQ = 'https://api.groq.com';
const ROUTES = {
  'openai/v1/models': 'GET',
  'openai/v1/chat/completions': 'POST',
  'openai/v1/audio/transcriptions': 'POST',
};
const hits = new Map();                 // ip -> {n, reset}
const FLUSH_MS = 90000, READ_MS = 30000;
const st = {day: '', base: null, baseAt: 0, pend: null, lastFlush: 0};   // this server copy's view of today

const today = () => new Date().toISOString().slice(0, 10);
const nextReset = () => { const d = new Date(); d.setUTCHours(24, 0, 0, 0); return d.toISOString(); };
async function hash(s) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return [...new Uint8Array(b).slice(0, 8)].map(x => x.toString(16).padStart(2, '0')).join(''); }

const emptyDay = day => ({day, req: 0, tok: 0, models: {}, users: {}, lim: {}});
function addInto(t, d) {
  t.req += d.req; t.tok += d.tok;
  for (const [k, v] of Object.entries(d.models)) { const m = t.models[k] ||= {req: 0, tok: 0}; m.req += v.req; m.tok += v.tok; }
  for (const [k, v] of Object.entries(d.users)) t.users[k] = (t.users[k] || 0) + v;
  for (const [k, v] of Object.entries(d.lim)) if (!t.lim[k] || v.at > t.lim[k].at) t.lim[k] = v;
  return t;
}
const clean = v => { const d = {...emptyDay(v.day), ...v}; if (typeof d.users !== 'object' || !d.users) d.users = {}; d.models ||= {}; d.lim ||= {}; return d; };
async function sync(env, force) {                       // keep a recent copy of the shared numbers
  const day = today();
  if (st.day !== day || st.kv !== !!env.SURGE_KV) { st.day = day; st.kv = !!env.SURGE_KV; st.base = emptyDay(day); st.baseAt = 0; st.pend = emptyDay(day); }
  if (!env.SURGE_KV) return;
  if (force || !st.baseAt || Date.now() - st.baseAt > READ_MS) {
    try { const v = await env.SURGE_KV.get('d:' + day, 'json'); st.base = v ? clean(v) : emptyDay(day); st.baseAt = Date.now(); } catch {}
  }
}
const view = () => addInto(JSON.parse(JSON.stringify(st.base)), st.pend);   // shared numbers + not-yet-saved ones
async function flush(env, force) {
  const p = st.pend; if (!p || (!p.req && !Object.keys(p.lim).length)) return;
  if (!env.SURGE_KV) { addInto(st.base, p); st.pend = emptyDay(st.day); return; }
  if (!force && Date.now() - st.lastFlush < FLUSH_MS) return;
  st.lastFlush = Date.now(); st.pend = emptyDay(st.day);
  try {
    const cur = clean((await env.SURGE_KV.get('d:' + p.day, 'json')) || emptyDay(p.day));
    addInto(cur, p);
    await env.SURGE_KV.put('d:' + p.day, JSON.stringify(cur), {expirationTtl: 172800});
    st.base = cur; st.baseAt = Date.now();
  } catch { addInto(st.pend, p); }                       // try again next time
}
async function record(env, uid, model, tokens) {
  await sync(env);
  const p = st.pend; p.req++; p.tok += tokens;
  const m = p.models[model] ||= {req: 0, tok: 0}; m.req++; m.tok += tokens;
  p.users[uid] = (p.users[uid] || 0) + tokens;
  await flush(env);
}
async function learnLimit(env, model, msg) {
  const m = /Limit (\d+), Used (\d+)/.exec(msg || ''); const k = /on (tokens|requests) per (day|minute)/i.exec(msg || '');
  if (!m || !k || !/day/i.test(k[2])) return;
  await sync(env);
  st.pend.lim[model] = {kind: /tokens/i.test(k[1]) ? 'TPD' : 'RPD', limit: +m[1], used: +m[2], at: Date.now()};
  await flush(env, true);
}

export default {
  async fetch(req, env, ctx) {
    const origin = req.headers.get('Origin') || '';
    const allowed = (env.ALLOWED_ORIGINS || '*').split(',').map(s => s.trim()).filter(Boolean);
    // when Surge itself is served from here (Cloudflare Pages), its own requests are always allowed
    const sameSite = origin === new URL(req.url).origin || (!origin && req.headers.get('Sec-Fetch-Site') === 'same-origin');
    const originOk = sameSite || allowed.includes('*') || allowed.includes(origin) || (!origin && allowed.includes('null'));
    const cors = {
      'Access-Control-Allow-Origin': allowed.includes('*') ? '*' : origin,
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Expose-Headers': 'Retry-After, X-Surge-Fallback, x-ratelimit-limit-requests, x-ratelimit-remaining-requests, x-ratelimit-limit-tokens, x-ratelimit-remaining-tokens, x-ratelimit-reset-requests, x-ratelimit-reset-tokens',
      'Access-Control-Max-Age': '86400',
      'Vary': 'Origin',
    };
    const json = (status, obj, extra = {}) => new Response(JSON.stringify(obj), {status, headers: {...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...extra}});
    const reply = (status, message, extra) => json(status, {error: {message}}, extra);

    if (req.method === 'GET' && /^\/(health)?\/?$/.test(new URL(req.url).pathname)) return json(200, {ok: true, name: 'Surge Cloud', storage: env.SURGE_KV ? 'kv' : 'memory'});   // always open: lets anyone check the server is up
    if (req.method === 'OPTIONS') return new Response(null, {status: originOk ? 204 : 403, headers: cors});
    if (!originOk) return reply(403, 'This site is not allowed to use this Surge server.');
    if (!env.GROQ_API_KEY) return reply(500, 'The server owner has not added GROQ_API_KEY yet.');

    const url = new URL(req.url);
    const path = url.pathname.replace(/^\/+|\/+$/g, '');
    const ip = req.headers.get('CF-Connecting-IP') || 'anon';
    const uid = await hash(ip);
    const budget = Math.max(0, parseInt(env.DAILY_TOKENS || '0', 10));
    const cap = Math.max(0, parseInt(env.USER_DAILY_TOKENS || '0', 10));

    if (path === '' || path === 'health') return json(200, {ok: true, name: 'Surge Cloud', fallback: !!env.FALLBACK_BASE_URL, storage: env.SURGE_KV ? 'kv' : 'memory'});
    if (path === 'usage') {
      await sync(env); ctx.waitUntil(flush(env));
      const d = view();
      return json(200, {day: d.day, resets: nextReset(), requests: d.req, tokens: d.tok, people: Object.keys(d.users).length, budget, models: d.models, limits: d.lim,
        you: {tokens: d.users[uid] || 0, cap}, storage: env.SURGE_KV ? 'kv' : 'memory'});
    }
    if (ROUTES[path] !== req.method) return reply(404, 'Not found');

    // ---- per-minute rate limit ----
    if (req.method === 'POST') {
      const limit = Math.max(1, parseInt(env.RATE_LIMIT || '20', 10));
      const now = Date.now();
      let h = hits.get(ip);
      if (!h || now > h.reset) { h = {n: 0, reset: now + 60000}; hits.set(ip, h); }
      if (++h.n > limit) {
        const wait = Math.ceil((h.reset - now) / 1000);
        return reply(429, `Slow down. This server allows ${limit} messages a minute. Try again in ${wait}s.`, {'Retry-After': String(wait)});
      }
      if (hits.size > 5000) for (const [k, v] of hits) if (now > v.reset) hits.delete(k);
    }

    // ---- daily fair share / budget ----
    const isChat = path === 'openai/v1/chat/completions';
    if (isChat) {
      await sync(env); const dv = view();
      if (cap && (dv.users[uid] || 0) >= cap) return reply(429, `You have used your share of today's tokens (${cap.toLocaleString()}). It resets at midnight UTC.`);
      if (budget && dv.tok >= budget && !env.FALLBACK_BASE_URL) return reply(429, 'Everyone has used up today\'s tokens on this server. It resets at midnight UTC.');
    }

    const headers = {Authorization: 'Bearer ' + env.GROQ_API_KEY};
    let body, model = '';
    if (isChat) {
      let j; try { j = await req.json(); } catch { return reply(400, 'Bad JSON'); }
      model = String(j.model || '');
      const models = (env.ALLOWED_MODELS || '').split(',').map(s => s.trim()).filter(Boolean);
      if (models.length && !models.includes(j.model)) return reply(403, `The model ${j.model} is turned off on this server.`);
      const maxT = parseInt(env.MAX_TOKENS || '8192', 10);
      j.max_completion_tokens = Math.min(+j.max_completion_tokens || maxT, maxT);
      delete j.max_tokens; delete j.user;
      body = JSON.stringify(j);
      headers['Content-Type'] = 'application/json';
    } else if (req.method === 'POST') {
      body = req.body;
      headers['Content-Type'] = req.headers.get('Content-Type') || '';
    }

    const call = (base, hdrs, b) => fetch(`${base}/${path}`, {method: req.method, headers: hdrs, body: b, ...(b && typeof b !== 'string' ? {duplex: 'half'} : {})});
    let up, usedFallback = false;
    try { up = await call(GROQ, headers, body); }
    catch { up = null; }

    // Groq down, rate limited, or key problem -> fallback provider (chat only)
    if (isChat && env.FALLBACK_BASE_URL && env.FALLBACK_API_KEY && (!up || up.status === 429 || up.status >= 500 || up.status === 401)) {
      if (up && up.status === 429) { try { await learnLimit(env, model, (await up.clone().json()).error?.message); } catch {} }
      try {
        const j = JSON.parse(body); if (env.FALLBACK_MODEL) j.model = env.FALLBACK_MODEL; delete j.reasoning_effort; delete j.reasoning_format;
        const fb = await fetch(env.FALLBACK_BASE_URL.replace(/\/+$/, '') + '/chat/completions', {method: 'POST', headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + env.FALLBACK_API_KEY}, body: JSON.stringify(j)});
        if (fb.ok) { up = fb; usedFallback = true; model = j.model; }
      } catch {}
    }
    if (!up) return reply(502, "Surge Cloud couldn't reach Groq. Try again in a moment.");
    if (up.status === 401 && !usedFallback) return reply(502, 'The key saved on the Surge server was rejected by Groq. The owner needs to update GROQ_API_KEY.');
    if (up.status === 429 && isChat) { try { await learnLimit(env, model, (await up.clone().json()).error?.message); } catch {} }

    const out = new Headers(cors);
    for (const k of ['Content-Type', 'Retry-After', 'Cache-Control', 'x-ratelimit-limit-requests', 'x-ratelimit-remaining-requests', 'x-ratelimit-limit-tokens', 'x-ratelimit-remaining-tokens', 'x-ratelimit-reset-requests', 'x-ratelimit-reset-tokens']) { const v = up.headers.get(k); if (v) out.set(k, v); }
    if (usedFallback) out.set('X-Surge-Fallback', '1');

    if (isChat && up.ok && up.body) {
      // pass the stream through while watching for the token usage that Groq reports at the end
      let tail = '', tokens = 0, seen = false, chars = 0; const dec = new TextDecoder();
      const ts = new TransformStream({
        transform(chunk, c) {
          c.enqueue(chunk);
          const s = dec.decode(chunk, {stream: true}); chars += s.length; tail = (tail + s).slice(-6000);
        },
        flush() {
          for (const line of tail.split('\n')) {
            if (!line.startsWith('data:') || !line.includes('"usage"')) continue;
            try { const j = JSON.parse(line.slice(5)); const u = j.x_groq?.usage || j.usage; if (u?.total_tokens) { tokens = u.total_tokens; seen = true; } } catch {}
          }
          if (!seen) { try { const j = JSON.parse(tail); tokens = j.usage?.total_tokens || 0; seen = !!tokens; } catch {} }
          if (!seen) tokens = Math.round(chars / 4);
          ctx.waitUntil(record(env, uid, model, tokens));
        },
      });
      return new Response(up.body.pipeThrough(ts), {status: up.status, headers: out});
    }
    return new Response(up.body, {status: up.status, headers: out});
  },
};
