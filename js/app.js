/* =====================================================================
   Surge — a fast, light chat app for the Groq API
   Part 1: foundation, storage, markdown, message rendering
   ===================================================================== */
(() => {
'use strict';

const DB = window.SurgeDB, Net = window.SurgeNet, F = window.SurgeFiles;
const CFG = window.SURGE_CONFIG || {};
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const ago = t => { const m = (Date.now() - t) / 6e4; return m < 1 ? 'now' : m < 60 ? Math.floor(m) + 'm' : m < 1440 ? Math.floor(m / 60) + 'h' : m < 10080 ? Math.floor(m / 1440) + 'd' : new Date(t).toLocaleDateString(undefined, {month: 'short', day: 'numeric'}); };
const clock = t => t ? new Date(t).toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'}) : '';
const fmtK = n => n >= 1e6 ? +(n / 1e6).toFixed(1) + 'M' : n >= 1e4 ? Math.round(n / 1e3) + 'k' : n >= 1e3 ? +(n / 1e3).toFixed(1) + 'k' : String(Math.round(n));
const mk = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const ICON = {
  diff: '<svg viewBox="0 0 24 24"><path d="M12 3v18M5 8h4M7 6v4M15 16h4"/></svg>',
  eye: '<svg viewBox="0 0 24 24"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  mark: '<svg class="mark" viewBox="0 0 100 100" aria-hidden="true"><use href="#sm"/></svg>',
  bolt: '<svg viewBox="0 0 24 24"><path d="M14 1.5 4 14h7l-1.6 8.5L20 9.5h-7z"/></svg>',
  copy: '<svg viewBox="0 0 24 24"><rect x="9" y="9" width="12" height="12" rx="2.5"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5"/></svg>',
  redo: '<svg viewBox="0 0 24 24"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>',
  edit: '<svg viewBox="0 0 24 24"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M3 6h18M8 6V4h8v2m-9 0 1 14h8l1-14"/></svg>',
  pin: '<svg viewBox="0 0 24 24"><path d="M12 17v5M9 3h6l-1 6 4 4H6l4-4z"/></svg>',
  speak: '<svg viewBox="0 0 24 24"><path d="M11 5 6 9H2v6h4l5 4zM15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/></svg>',
  hush: '<svg viewBox="0 0 24 24"><path d="M11 5 6 9H2v6h4l5 4zM22 9l-6 6M16 9l6 6"/></svg>',
  branch: '<svg viewBox="0 0 24 24"><circle cx="6" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="8" r="2"/><path d="M6 7v10M18 10c0 4-6 3-12 7"/></svg>',
  chev: '<svg viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg>',
  alert: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16h.01"/></svg>',
  dl: '<svg viewBox="0 0 24 24"><path d="M12 3v12m0 0-4-4m4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M7 4v16l13-8z"/></svg>',
  arrow: '<svg viewBox="0 0 24 24"><path d="M5 12h14m0 0-6-6m6 6-6 6"/></svg>',
  star: '<svg viewBox="0 0 24 24"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/></svg>',
  globe: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>',
  chat: '<svg viewBox="0 0 24 24"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/></svg>',
  moon: '<svg viewBox="0 0 24 24"><path d="M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10z"/></svg>',
  sun: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  key: '<svg viewBox="0 0 24 24"><circle cx="8" cy="15" r="4"/><path d="m10.8 12.2 9.2-9.2M17 6l3 3M14 9l2 2"/></svg>',
};

const PERSONAS = [
  {id: 'default', em: '⚡', name: 'Default', desc: 'Balanced, helpful answers', prompt: ''},
  {id: 'tutor', em: '🎓', name: 'Tutor', desc: 'Step by step, checks your understanding',
    prompt: 'You are a patient, encouraging tutor. Explain ideas step by step with small worked examples. Show math with LaTeX. When helpful, end with one short question that checks understanding. Do not just hand over final answers to homework; guide the student to them.'},
  {id: 'coder', em: '💻', name: 'Coder', desc: 'Senior engineer, code first',
    prompt: 'You are a senior software engineer. Prefer complete, runnable code in fenced blocks with the language tag. Be direct, explain only what matters, and point out bugs or edge cases.'},
  {id: 'writer', em: '✍️', name: 'Writer', desc: 'Clear, vivid, polished prose',
    prompt: 'You are a skilled writer and editor. Write with clarity, rhythm and specific detail. Avoid clichés and filler.'},
  {id: 'brief', em: '🎯', name: 'Brief', desc: 'Shortest useful answer',
    prompt: 'Answer in as few words as possible while staying correct and useful. No preamble.'},
];
const STARTERS = [
  {t: 'Explain something', p: 'How do LPUs make language models run so fast? Keep it simple.'},
  {t: 'Work on a file', p: 'I will attach a file. Read it and tell me what it does and what you would improve.'},
  {t: 'Write code', p: 'Write a Python script that renames every photo in a folder by the date it was taken.'},
  {t: 'Study together', p: 'Explain the triangle inequality theorem with an example, then quiz me with one question.'},
];
const PREFERRED = ['openai/gpt-oss-120b', 'llama-3.3-70b-versatile', 'moonshotai/kimi-k2-instruct-0905', 'moonshotai/kimi-k2-instruct', 'qwen/qwen3-32b', 'meta-llama/llama-4-maverick-17b-128e-instruct', 'openai/gpt-oss-20b', 'llama-3.1-8b-instant'];
const FALLBACK_MODELS = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'meta-llama/llama-4-scout-17b-16e-instruct', 'meta-llama/llama-4-maverick-17b-128e-instruct', 'moonshotai/kimi-k2-instruct-0905', 'qwen/qwen3-32b', 'groq/compound', 'groq/compound-mini'];
const HIDDEN = /whisper|tts|playai|orpheus|guard|distil|embed|allam/i;

/* ---------------- state ---------------- */
const DEFAULTS = {key: '', useOwnKey: false, system: '', temp: 0.7, max: 4096, effort: 'medium', autoTitle: false, enterSends: true, autoFallback: true,
  fileBudget: 4000, model: '', theme: '', accent: 'mono', size: '15.5', perf: 'auto', anim: null, favs: [], persona: 'default', sideHidden: false};
let S = {...DEFAULTS};
let chats = [], currentId = null, memories = [], drafts = {};
let usageToday = {day: '', tok: 0, req: 0};
let models = [], rawModels = [];
let pending = [];
let webOn = false;
let live = null;
let epoch = 0;
const dirty = new Set();
const todayKey = () => new Date().toISOString().slice(0, 10);
const cur = () => chats.find(c => c.id === currentId);
const LIMITS = {files: 10, images: 5, fileMB: 25, imageMB: 20, totalMB: 60, chars: 20000, textChars: 2e6, history: 6000, chatFiles: 40};
const isLite = () => document.documentElement.dataset.perf === 'lite';
const osReduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const motionIs = a => a == null ? true : !!a;   // never chosen = on (Settings > Appearance > Animations turns it off)
const motionOn = () => document.documentElement.dataset.motion === 'on';

/* ---------------- storage ---------------- */
let saveTimer = 0, lastSaveFail = 0;
function touch(c) { c.updated = Date.now(); c._idx = null; dirty.add(c.id); save(); }
function mark(c) { c._idx = null; dirty.add(c.id); save(); }
function save(now) {
  clearTimeout(saveTimer);
  if (now) return flush();
  saveTimer = setTimeout(flush, 450);
}
async function flush() {
  clearTimeout(saveTimer);
  DB.put('kv', 'settings', S); DB.put('kv', 'current', currentId); DB.put('kv', 'usage', usageToday);
  const ids = [...dirty]; dirty.clear();
  const entries = ids.map(id => chats.find(c => c.id === id)).filter(Boolean).map(c => [c.id, c]);
  if (entries.length) {
    const ok = await DB.putMany('chats', entries);
    if (!ok && Date.now() - lastSaveFail > 20000) { lastSaveFail = Date.now(); toast("Your browser is out of storage space, so new chats may not be saved. Back up and delete old chats.", {icon: 'alert', ms: 8000}); }
  }
}
function saveLook() { try { localStorage.setItem('surge3.look', JSON.stringify({v: 2, theme: S.theme, accent: S.accent, size: S.size, perf: S.perf, anim: S.anim})); } catch {} }

const urlCache = new Map();
async function putBlob(blob) { const id = 'b_' + uid(); await DB.put('blobs', id, blob); return id; }
async function getBlob(id) { return id ? DB.get('blobs', id) : null; }
async function blobURL(id) {
  if (urlCache.has(id)) return urlCache.get(id);
  const b = await getBlob(id); if (!b) return '';
  const u = URL.createObjectURL(b); urlCache.set(id, u); return u;
}
const blobToDataURL = b => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(b); });
const dataURLToBlob = u => { const [h, d] = u.split(','); const mime = /:(.*?);/.exec(h)?.[1] || 'image/jpeg'; const bin = atob(d); const a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return new Blob([a], {type: mime}); };
function chatBlobIds(c) {
  const ids = [];
  (c.messages || []).forEach(m => (m.images || []).forEach(i => i && ids.push(i)));
  Object.values(c.files || {}).forEach(f => f.blobId && ids.push(f.blobId));
  return ids;
}
function normalize(c) {
  c.messages ||= []; c.files ||= {}; c.persona ||= 'default'; c.updated ||= Date.now(); c.title ||= 'New chat';
  c.messages.forEach(m => { m.id ||= uid(); if (m.role === 'assistant') delete m.error; });
  return c;
}
async function fixLegacyImages(c) {   // old versions kept images inside the chat as data: URLs
  for (const m of c.messages) {
    if (!m.images) continue;
    const out = [];
    for (const im of m.images) { if (typeof im === 'string' && im.startsWith('data:')) { try { out.push(await putBlob(dataURLToBlob(im))); } catch {} } else if (im) out.push(im); }
    m.images = out.length ? out : undefined;
  }
}
async function migrateOld() {
  if (await DB.get('kv', 'migrated')) return;
  let old = null;
  try { old = JSON.parse(localStorage.getItem('surge2.chats') || localStorage.getItem('surge.chats') || 'null'); } catch {}
  if (Array.isArray(old) && old.length) {
    for (const c of old) { if (!c?.id || !Array.isArray(c.messages) || chats.find(x => x.id === c.id)) continue; normalize(c); await fixLegacyImages(c); chats.push(c); dirty.add(c.id); }
    try { const st = JSON.parse(localStorage.getItem('surge2.usage') || 'null'); void st; } catch {}
  }
  DB.put('kv', 'migrated', 1);
}

/* ---------------- toasts ---------------- */
function toast(text, o = {}) {
  const t = mk('div', 'toast', (o.icon ? ICON[o.icon] : '') + `<span>${esc(text)}</span>` + (o.action ? `<button>${esc(o.action)}</button>` : ''));
  const kill = () => { t.classList.add('out'); setTimeout(() => t.remove(), 220); };
  if (o.action) { t.style.pointerEvents = 'auto'; t.querySelector('button').onclick = () => { o.onAction?.(); kill(); }; }
  const box = $('#toasts'); while (box.children.length > 3) box.firstChild.remove();
  box.appendChild(t); setTimeout(kill, o.ms || (o.action ? 6000 : 2400));
}

/* ---------------- appearance ---------------- */
function perfIsLite(p) { const weak = (navigator.hardwareConcurrency || 4) <= 2 || (navigator.deviceMemory || 8) <= 4; return p === 'lite' || (p !== 'full' && weak); }
function applyLook(o = S) {
  const r = document.documentElement;
  if (o.theme) r.dataset.theme = o.theme;
  r.dataset.accent = o.accent; r.style.setProperty('--fs', o.size + 'px');
  r.dataset.perf = perfIsLite(o.perf) ? 'lite' : 'full';
  r.dataset.motion = motionIs(o.anim) ? 'on' : 'off';
  setThemeIcon(r.dataset.theme);
}
// One SVG that morphs: in dark mode it's a sun (click for light), in light mode a moon (click for dark).
// The rays fold away, the core swells and a "bite" slides in to make the crescent. Driven by CSS on [data-theme].
function setThemeIcon() {
  const b = $('#themeBtn'); if (b.querySelector('.ti')) return;
  b.innerHTML = '<svg class="ti" viewBox="0 0 24 24" aria-hidden="true"><mask id="tiBite"><rect x="-4" y="-4" width="32" height="32" fill="#fff"/><circle class="ti-bite" cx="17" cy="7" r="6.5" fill="#000"/></mask>'
    + '<circle class="ti-core" cx="12" cy="12" r="8" mask="url(#tiBite)" fill="currentColor" stroke="none"/>'
    + '<g class="ti-rays"><path d="M12 1.5v2.2M12 20.3v2.2M4.6 4.6l1.5 1.5M17.9 17.9l1.5 1.5M1.5 12h2.2M20.3 12h2.2M4.6 19.4l1.5-1.5M17.9 6.1l1.5-1.5"/></g></svg>';
}

/* ---------------- model helpers ---------------- */
const isVision = id => /llama-4|vision|scout|maverick|llava/i.test(id || '');
const isReason = id => /gpt-oss|qwen3|qwq|deepseek-r1|-r1|think|reason/i.test(id || '');
const isWeb = id => /compound/i.test(id || '');
const isFast = id => /instant|8b|20b|scout|mini/i.test(id || '');
const UPPER = new Set(['gpt', 'oss', 'k2', 'ai', 'llm', 'r1', 'qwq']);
function pretty(id) {
  return String(id || '').split('/').pop().split('-').map(w => {
    const l = w.toLowerCase();
    if (UPPER.has(l)) return l.toUpperCase();
    if (/^\d+(\.\d+)?[bkm]$/i.test(w) || /^\d+e$/i.test(w)) return w.toUpperCase();
    return w.charAt(0).toUpperCase() + w.slice(1);
  }).join(' ').replace(/\bInstruct\b/, '').replace(/\s+/g, ' ').trim();
}
function maker(m) {
  const o = (m.owned_by || m.id.split('/')[0] || '').toLowerCase();
  if (/meta|llama/.test(o) || /llama/.test(m.id)) return 'Meta';
  if (/openai/.test(o)) return 'OpenAI';
  if (/alibaba|qwen/.test(o) || /qwen/.test(m.id)) return 'Alibaba Qwen';
  if (/moonshot|kimi/.test(o)) return 'Moonshot AI';
  if (/groq/.test(o)) return 'Groq';
  if (/google|gemma/.test(o) || /gemma/.test(m.id)) return 'Google';
  if (/deepseek/.test(o)) return 'DeepSeek';
  if (/mistral/.test(o)) return 'Mistral';
  return m.owned_by || 'Other';
}
function tagsFor(id, compact) {
  const t = [];
  if (isWeb(id)) t.push('<span class="tag w">Web</span>');
  if (isVision(id)) t.push('<span class="tag v">Vision</span>');
  if (isReason(id)) t.push('<span class="tag r">Reasoning</span>');
  if (!compact && isFast(id)) t.push('<span class="tag f">Fast</span>');
  return t.join('');
}
const modelExists = id => models.some(m => m.id === id);
const pickDefault = () => PREFERRED.find(modelExists) || models.find(m => !isWeb(m.id))?.id || models[0]?.id || 'llama-3.3-70b-versatile';
const webModel = () => ['groq/compound', 'compound-beta', 'groq/compound-mini', 'compound-beta-mini'].find(modelExists) || 'groq/compound';
const visionModel = () => models.find(m => /maverick/i.test(m.id))?.id || models.find(m => isVision(m.id))?.id;
const whisperModel = () => (rawModels.find(m => /whisper-large-v3-turbo/.test(m.id)) || rawModels.find(m => /whisper/.test(m.id)))?.id || 'whisper-large-v3-turbo';
const activeModel = () => cur()?.model || S.model;
function ladder(model, needVision) {
  const pool = models.map(m => m.id).filter(id => id !== model && !isWeb(id) && (!needVision || isVision(id)));
  const rank = id => { const i = PREFERRED.indexOf(id); return i < 0 ? 99 : i; };
  return pool.sort((a, b) => rank(a) - rank(b)).slice(0, 4);
}

/* ---------------- lazy libraries ---------------- */
let katexP = null, hljsP = null;
const ensureKatex = () => katexP ||= (() => {
  const l = mk('link'); l.rel = 'stylesheet'; l.href = 'vendor/katex/katex.min.css'; document.head.appendChild(l);
  return F.loadScript('vendor/katex/katex.min.js').then(() => { epoch++; });
})().catch(() => { katexP = null; });
const ensureHljs = () => hljsP ||= F.loadScript('vendor/highlight.min.js').catch(() => { hljsP = null; });

/* ---------------- markdown + math ---------------- */
if (window.DOMPurify) DOMPurify.addHook('afterSanitizeAttributes', n => { if (n.tagName === 'A') { n.setAttribute('target', '_blank'); n.setAttribute('rel', 'noopener noreferrer'); } });
const MATH_HINT = /\$\$|\\\(|\\\[|(^|[^\\$\w])\$(?=\S)[^$\n]+?\$/;
function renderMath(tex, display) {
  try { return katex.renderToString(tex, {displayMode: display, throwOnError: false, output: 'html', strict: 'ignore'}); }
  catch { return `<span class="math-err">${esc(tex)}</span>`; }
}
function md(src) {
  if (!window.marked) return esc(src).replace(/\n/g, '<br>');
  const codes = [], maths = [];
  let s = src;
  const wantMath = MATH_HINT.test(src);
  if (wantMath && !window.katex) ensureKatex().then(() => { if (!live) { rerenderVisible(); } });
  if (wantMath && window.katex) {
    s = s.replace(/(^|\n)(```|~~~)[\s\S]*?(\n\2[^\n]*(?=\n|$)|$)/g, m => `${m.startsWith('\n') ? '\n' : ''}%%C${codes.push(m.replace(/^\n/, '')) - 1}%%`).replace(/`[^`\n]+`/g, m => `%%C${codes.push(m) - 1}%%`);
    const put = (tex, d) => `%%M${maths.push(renderMath(tex.trim(), d)) - 1}%%`;
    s = s.replace(/\$\$([\s\S]+?)\$\$/g, (_, t) => put(t, true)).replace(/\\\[([\s\S]+?)\\\]/g, (_, t) => put(t, true)).replace(/\\\(([\s\S]+?)\\\)/g, (_, t) => put(t, false))
         .replace(/(^|[^\\$\w])\$(?=\S)([^$\n]+?)(?<=\S)\$(?![\w$])/g, (m, pre, t) => /^\d+([.,]\d+)?$/.test(t) ? m : pre + put(t, false));
    s = s.replace(/%%C(\d+)%%/g, (_, i) => codes[i]);
  }
  let html = marked.parse(s, {gfm: true, breaks: false});
  if (window.DOMPurify) html = DOMPurify.sanitize(html, {ADD_ATTR: ['target']});
  return maths.length ? html.replace(/%%M(\d+)%%/g, (_, i) => maths[i] ?? '') : html;
}
const LANG_EXT = {javascript: 'js', js: 'js', typescript: 'ts', ts: 'ts', python: 'py', py: 'py', html: 'html', css: 'css', json: 'json', bash: 'sh', sh: 'sh', shell: 'sh', java: 'java', c: 'c', cpp: 'cpp', 'c++': 'cpp', csharp: 'cs', cs: 'cs', go: 'go', rust: 'rs', ruby: 'rb', php: 'php', sql: 'sql', yaml: 'yml', yml: 'yml', markdown: 'md', md: 'md', xml: 'xml', svg: 'svg', lua: 'lua', kotlin: 'kt', swift: 'swift', jsx: 'jsx', tsx: 'tsx', powershell: 'ps1', bat: 'bat'};
function enhance(root, final) {
  $$('table', root).forEach(t => { if (!t.parentElement.classList.contains('tbl')) { const w = mk('div', 'tbl'); t.replaceWith(w); w.appendChild(t); } });
  const fresh = [];
  $$('pre > code', root).forEach(code => {
    const pre = code.parentElement;
    const lang = ((code.className.match(/language-([\w+#-]+)/) || [])[1] || '').toLowerCase();
    if (!pre.parentElement.classList.contains('codeblock')) {
      const wrap = mk('div', 'codeblock');
      const canPreview = /^(html|svg|xml|xhtml)$/.test(lang);
      wrap.innerHTML = `<div class="code-head"><span class="lang">${esc(lang || 'code')}</span>${canPreview ? `<button data-c="run">${ICON.play}Preview</button>` : ''}<button data-c="dl">${ICON.dl}Save</button><button data-c="copy">${ICON.copy}Copy</button></div>`;
      pre.replaceWith(wrap); wrap.appendChild(pre);
      wrap.querySelector('.code-head').onclick = e => {
        const b = e.target.closest('button'); if (!b) return;
        const txt = code.textContent;
        if (b.dataset.c === 'copy') { copy(txt); b.innerHTML = ICON.check + 'Copied'; setTimeout(() => b.innerHTML = ICON.copy + 'Copy', 1600); }
        if (b.dataset.c === 'dl') download('snippet.' + (LANG_EXT[lang] || 'txt'), txt);
        if (b.dataset.c === 'run') openPreview(lang === 'svg' ? `<body style="margin:0;display:grid;place-items:center;min-height:100vh">${txt}</body>` : txt);
      };
    }
    if (final && !code.dataset.hl) fresh.push([code, lang]);
  });
  if (fresh.length) ensureHljs().then(() => {
    if (!window.hljs) return;
    const idle = window.requestIdleCallback ? f => requestIdleCallback(f, {timeout: 600}) : f => setTimeout(f, 40);
    const step = () => {                                  // a few blocks at a time so the page stays responsive
      for (let n = 0; n < 3 && fresh.length; n++) {
        const [code, lang] = fresh.shift();
        if (code.dataset.hl || !code.isConnected) continue;
        code.dataset.hl = 1; if (code.textContent.length > 60000) continue;
        try { lang && hljs.getLanguage(lang) ? hljs.highlightElement(code) : (code.innerHTML = hljs.highlightAuto(code.textContent).value); } catch {}
      }
      if (fresh.length) idle(step);
    };
    idle(step);
  });
}
function copy(t) {
  (navigator.clipboard?.writeText(t) || Promise.reject()).catch(() => { const a = mk('textarea'); a.value = t; document.body.appendChild(a); a.select(); try { document.execCommand('copy'); } catch {} a.remove(); });
}
function download(name, text, type = 'text/plain') { F.saveBlob(name, new Blob([text], {type})); }
function openPreview(html) { $('#previewFrame').srcdoc = html; openOverlay('previewOverlay'); }
function splitThink(text) {
  const i = text.indexOf('<think>');
  if (i === -1) return {think: '', body: text, open: false};
  const j = text.indexOf('</think>', i);
  if (j === -1) return {think: text.slice(i + 7), body: text.slice(0, i), open: true};
  return {think: text.slice(i + 7, j), body: (text.slice(0, i) + text.slice(j + 8)).trim(), open: false};
}

/* ---------------- file icons ---------------- */
const TYPE_NAME = {py: 'Python', js: 'JavaScript', mjs: 'JavaScript', ts: 'TypeScript', jsx: 'React', tsx: 'React', html: 'Web page', htm: 'Web page', css: 'Stylesheet', json: 'JSON', md: 'Markdown', txt: 'Text', csv: 'Spreadsheet data', xlsx: 'Excel workbook', docx: 'Word document', pdf: 'PDF', zip: 'ZIP archive', java: 'Java', c: 'C', cpp: 'C++', cs: 'C#', go: 'Go', rs: 'Rust', rb: 'Ruby', php: 'PHP', sql: 'SQL', sh: 'Shell script', bat: 'Batch script', ps1: 'PowerShell', lua: 'Lua', kt: 'Kotlin', swift: 'Swift', xml: 'XML', svg: 'SVG image', yml: 'YAML', yaml: 'YAML', toml: 'TOML', ini: 'Settings file', pptx: 'PowerPoint', mp3: 'Audio', wav: 'Audio'};
const typeName = name => TYPE_NAME[F.extOf(name)] || (F.extOf(name) ? F.extOf(name).toUpperCase() + ' file' : 'File');
function fileBadge(name, kind) {
  const e = F.extOf(name);
  const g = (cls, label) => ({cls: cls ? 't-' + cls : '', label: (label || e || 'FILE').slice(0, 4).toUpperCase()});
  if (/^(html|htm|svg)$/.test(e)) return g('web', e);
  if (/^(pdf)$/.test(e)) return g('pdf', 'pdf');
  if (/^(xlsx|xls|xlsm|ods|csv|tsv)$/.test(e)) return g('sheet', e);
  if (/^(pptx|ppt|odp)$/.test(e)) return g('slide', e);
  if (/^(docx|doc|odt|rtf|epub)$/.test(e)) return g('doc', e);
  if (/^(zip|jar|apk|7z|rar|gz|tar)$/.test(e)) return g('zip', e);
  if (kind === 'audio' || /^(mp3|wav|m4a|ogg|flac|webm|mp4|aac)$/.test(e)) return g('audio', e);
  if (/^(json|xml|yml|yaml|toml|ini|env|log)$/.test(e)) return g('data', e);
  if (/^(txt|md|markdown|mdx)$/.test(e)) return g('doc', e);
  if (F.TEXT_EXT.has(e)) return g('code', e);
  return g('', e || 'FILE');
}
const badgeEl = (name, kind) => { const b = fileBadge(name, kind); return `<span class="fi ${b.cls}">${esc(b.label)}</span>`; };

/* ---------------- streaming-friendly message rendering ---------------- */
function safeSplit(s) {
  let pos = 0, cut = 0, fence = null, math = false;
  const lines = s.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i], len = l.length + 1;
    const m = /^ {0,3}(`{3,}|~{3,})/.exec(l);
    if (fence) { if (m && m[1][0] === fence[0] && m[1].length >= fence.length && !l.slice(m[0].length).trim()) fence = null; }
    else if (m) fence = m[1];
    else {
      if ((l.match(/\$\$/g) || []).length % 2) math = !math;
      if (!l.trim() && !math && i > 0 && i < lines.length - 1 && !/^\s/.test(lines[i + 1])) cut = pos + len;
    }
    pos += len;
  }
  return Math.min(cut, s.length);
}
function addCaret(node) {
  $$('.caret', node).forEach(c => c.remove());
  const t = node.lastElementChild; const area = (t && t.lastElementChild) ? t : node;
  let el = area.lastElementChild;
  while (el && /^(UL|OL|BLOCKQUOTE)$/.test(el.tagName) && el.lastElementChild) el = el.lastElementChild;
  const caret = mk('span', 'caret');
  (el && /^(P|LI|H[1-6]|BLOCKQUOTE)$/.test(el.tagName) ? el : area).appendChild(caret);
}
function textSeg(node, s, liveSeg) {
  const c = node.firstChild, t = node.lastChild;
  if (!s.trim()) { node.hidden = true; return; }
  node.hidden = false;
  if (!liveSeg) {
    if (node._f === s && node._e === epoch) { $$('.caret', node).forEach(x => x.remove()); return; }
    if (node._p && node._e === epoch && s.length > 6000 && s.startsWith(node._p)) {   // long reply: keep what is already rendered, only parse the tail
      t.innerHTML = md(s.slice(node._p.length)); enhance(node, true); node._f = s; node._p = null; return;
    }
    c.innerHTML = ''; t.innerHTML = md(s); enhance(node, true); node._f = s; node._e = epoch; node._p = null; return;
  }
  node._f = null;
  const cut = safeSplit(s), prefix = s.slice(0, cut), tail = s.slice(cut);
  if (node._e !== epoch || node._p == null || !prefix.startsWith(node._p)) {
    c.innerHTML = prefix ? md(prefix) : ''; if (prefix) enhance(c, false); node._p = prefix; node._e = epoch;
  } else if (prefix.length > node._p.length) {
    const tmp = mk('div', '', md(prefix.slice(node._p.length))); enhance(tmp, false);
    while (tmp.firstChild) c.appendChild(tmp.firstChild);
    node._p = prefix;
  }
  t.innerHTML = tail.trim() ? md(tail) : ''; enhance(t, false);
  addCaret(node);
}
function lineCount(s) { return s ? s.split('\n').length : 0; }
function fileSeg(node, s, op, m) {
  if (!node.firstChild) node.innerHTML = '<div class="fcard"><span class="fi"></span><div class="fc-main"><b></b><span></span></div><div class="fc-btns"></div></div>';
  const card = node.firstChild, fi = card.querySelector('.fi'), nameEl = card.querySelector('b'), st = card.querySelector('.fc-main span'), btns = card.querySelector('.fc-btns');
  const b = fileBadge(s.name); fi.className = 'fi ' + b.cls; fi.textContent = b.label; nameEl.textContent = s.name;
  let key, status = '', cls = '';
  if (s.open && !op) { key = 'w'; status = (s.kind === 'edit' ? 'Editing' : 'Writing') + '… ' + lineCount(s.body) + ' lines'; }
  else if (!op) { key = 'p'; status = s.kind === 'edit' ? 'Edit ready' : 'Ready · ' + lineCount(s.body) + ' lines'; }
  else if (!op.ok) { key = 'e' + op.error; status = op.error; cls = 'bad'; }
  else {
    key = 'ok' + op.v + op.added + op.removed + (op.failed || []).length;
    const d = (op.added || op.removed) ? ` · +${op.added} −${op.removed}` : '';
    status = (op.kind === 'create' ? 'New file · ' + lineCount(op.text) + ' lines' : op.kind === 'edit' ? `Edited · ${op.applied} change${op.applied === 1 ? '' : 's'}${d}` : `Updated to version ${op.v}${d}`)
      + (op.failed?.length ? ` · ${op.failed.length} change${op.failed.length === 1 ? '' : 's'} didn't match` : '');
    if (op.failed?.length) cls = 'warn';
  }
  st.textContent = typeName(s.name) + ' · ' + status; st.className = cls;
  card.classList.toggle('writing', key === 'w'); card.classList.toggle('done', !!op?.ok);
  card.onclick = op?.ok ? e => { if (!e.target.closest('button')) viewFile(op.name, op.text, {prev: op.prev}); } : null;
  if (key === 'w') cvLive(s, m);
  else if (op?.ok && CV.live && CV.mid === m?.id && CV.name === op.name) cvShow(op.name, op.text, {prev: op.prev});
  if (card._k === key) return; card._k = key;
  btns.innerHTML = '';
  if (key === 'w') { const bt = mk('button', '', 'Watch'); bt.onclick = () => { CV.closedFor = null; cvLive(s, m, true); }; btns.appendChild(bt); }
  if (op?.ok) {
    const add = (label, fn, c) => { const bt = mk('button', c || '', label); bt.onclick = fn; btns.appendChild(bt); };
    if (op.prev != null) add(ICON.diff + '<span>Changes</span>', () => viewFile(op.name, op.text, {prev: op.prev, startDiff: true}));
    add(ICON.eye + '<span>Open</span>', () => viewFile(op.name, op.text, {prev: op.prev, startDiff: false}));
    add(ICON.dl + '<span>Download</span>', () => downloadOp(op), 'go');
  }
}
async function downloadOp(op) {
  try { F.saveBlob(op.name.split('/').pop(), await F.toBlob({name: op.name, text: op.text})); }
  catch (e) { toast('Could not make that file: ' + e.message, {icon: 'alert'}); }
}
function renderContent(root, content, ops, streaming, m) {
  const segs = F.segments(content);
  const nodes = root._n ||= [];
  let fi = 0;
  segs.forEach((s, i) => {
    const want = s.t === 'text' ? 'text' : 'file';
    let node = nodes[i];
    if (!node || node._k !== want) {
      const n = mk('div', want === 'text' ? 'part md' : 'part'); n._k = want;
      if (want === 'text') n.innerHTML = '<div class="c"></div><div class="t"></div>';
      if (node) node.replaceWith(n); else root.appendChild(n);
      nodes[i] = node = n;
    }
    if (s.t === 'text') textSeg(node, s.s, streaming && i === segs.length - 1);
    else fileSeg(node, s, ops?.[fi++], m);
  });
  while (nodes.length > segs.length) nodes.pop().remove();
  return segs;
}

/* ---------------- thread ---------------- */
const scroller = $('#scroll');
let stick = true;
scroller.addEventListener('scroll', () => {
  const gap = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
  stick = gap < 90; $('#toBottom').classList.toggle('show', gap > 400);
}, {passive: true});
function toBottom(force) { if (force || stick) scroller.scrollTop = scroller.scrollHeight; }
$('#toBottom').onclick = () => { scroller.scrollTo({top: scroller.scrollHeight, behavior: motionOn() ? 'smooth' : 'auto'}); stick = true; };

const SHOW_STEP = 40;
let threadId = null;
function renderThread() {
  const t = $('#thread'), c = cur();
  if (!c || !c.messages.length) { threadId = null; renderHero(); return; }
  t.innerHTML = '';
  const n = c.messages.length, from = Math.max(0, n - (c._show || SHOW_STEP));
  const frag = document.createDocumentFragment();
  if (from > 0) { const b = mk('button', 'more', `Show ${Math.min(from, SHOW_STEP)} earlier messages`); b.onclick = () => { c._show = (c._show || SHOW_STEP) + SHOW_STEP; const h = scroller.scrollHeight; renderThread(); scroller.scrollTop = scroller.scrollHeight - h; stick = false; }; frag.appendChild(b); }
  for (let i = from; i < n; i++) { const m = c.messages[i]; frag.appendChild(m.role === 'user' ? userEl(m) : botEl(m)); }
  t.appendChild(frag); hydrate(t);
  if (threadId !== c.id) { threadId = c.id; if (motionOn()) { t.classList.remove('swap'); void t.offsetWidth; t.classList.add('swap'); } }
  stick = true; toBottom(true);
}
function rerenderVisible() { epoch++; const c = cur(); if (c?.messages.length && !live) renderThread(); }
function hydrate(root) {
  $$('img[data-bid]', root).forEach(async img => { const u = await blobURL(img.dataset.bid); if (u) img.src = u; img.removeAttribute('data-bid'); });
}
function renderHero() {
  const hour = new Date().getHours();
  const hi = hour < 5 ? 'Up late?' : hour < 12 ? 'Good morning.' : hour < 18 ? 'Good afternoon.' : 'Good evening.';
  const rdy = Net.ready;
  const status = !rdy ? 'Not connected yet' : Net.mode === 'proxy' ? 'Connected through Surge Cloud' : Net.mode === 'alt' ? 'Connected through a backup provider' : 'Connected and ready';
  $('#thread').innerHTML = `<div class="hero">
    <div class="hero-mark">${ICON.mark}</div>
    <h1>${hi} What are we making?</h1>
    <p class="lede">Ask anything, or drop in a file to have it read, explained or rewritten.</p>
    <div class="status-pill${rdy ? '' : ' none'}"><i></i>${status}</div>
    ${rdy ? '' : `<div class="connect"><div><b>Add a Groq key to start</b><span>Free at console.groq.com. It stays in this browser only.</span></div><button class="btn primary" id="heroConnect">Add a key</button></div>`}
    <div class="starters"${rdy ? '' : ' style="opacity:.5;pointer-events:none"'}>${STARTERS.map(s => `<button class="starter" data-p="${esc(s.p)}"><b>${s.t}</b><span>${esc(s.p)}</span></button>`).join('')}</div>
    <div class="hero-feats"><span>Reads any file</span><span>Edits and downloads files</span><span>Images and voice</span><span>Web search</span><span>Saved on this computer</span></div>
  </div>`;
  $('#heroConnect')?.addEventListener('click', () => openSettings('conn'));
  $$('.starter').forEach(b => b.onclick = () => { $('#input').value = b.dataset.p; inputChanged(); if (!/attach a file/.test(b.dataset.p)) send(); else $('#fileIn').click(); });
}
function userEl(m) {
  const d = mk('div', 'msg user'); d.dataset.mid = m.id;
  const imgs = (m.images || []).filter(Boolean);
  d.innerHTML = `${m.web ? `<div class="web-flag">${ICON.globe}Web search</div>` : ''}
    ${imgs.length ? `<div class="uimgs">${imgs.map(id => `<img data-bid="${id}" alt="attached image" width="120" height="120">`).join('')}</div>` : ''}
    ${(m.attach || []).length ? `<div class="uatt">${m.attach.map((a, i) => `<button class="fchip" data-i="${i}" title="${esc(a.name)}">${badgeEl(a.name, a.kind)}<div class="fc-main"><b>${esc(a.name)}</b><span>${F.fmtSize(a.size || 0)}${a.v > 1 ? ' · v' + a.v : ''}</span></div></button>`).join('')}</div>` : ''}
    ${m.content ? `<div class="bubble">${esc(m.content)}</div>` : ''}
    <div class="mfoot"><span class="mtime">${clock(m.at)}</span><button class="act" data-a="copy" title="Copy" aria-label="Copy">${ICON.copy}</button><button class="act" data-a="edit" title="Edit and resend" aria-label="Edit">${ICON.edit}</button></div>`;
  d.querySelector('.mfoot').onclick = e => {
    const a = e.target.closest('button')?.dataset.a;
    if (a === 'copy') { copy(m.content); flashOk(e.target.closest('button')); }
    if (a === 'edit') editInline(d, m);
  };
  $$('.fchip', d).forEach(b => b.onclick = () => { const f = cur()?.files?.[m.attach[+b.dataset.i].name]; if (f) openStoredFile(f); else toast('That file was removed from this chat'); });
  $$('.uimgs img', d).forEach(img => img.onclick = () => img.src && lightbox(img.src));
  return d;
}
function botEl(m) {
  const d = mk('div', 'msg bot'); d.dataset.mid = m.id;
  d.innerHTML = `<div class="avatar">${ICON.mark}</div>
    <div class="bot-body">
      <div class="bot-head"><b>Surge</b><span class="tag">${esc(pretty(m.model || ''))}</span><span class="mtime">${clock(m.at)}</span><span class="stats"></span></div>
      <div class="notice-slot"></div><div class="think-slot"></div><div class="content"></div><div class="end-slot"></div>
      <div class="mfoot">
        <button class="act" data-a="copy" title="Copy reply" aria-label="Copy">${ICON.copy}</button>
        <button class="act" data-a="regen" title="Try again" aria-label="Regenerate">${ICON.redo}</button>
        <button class="act" data-a="speak" title="Read aloud" aria-label="Read aloud">${ICON.speak}</button>
        <button class="act" data-a="branch" title="Branch into a new chat" aria-label="Branch">${ICON.branch}</button>
      </div>
    </div>`;
  d.querySelector('.mfoot').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    const a = b.dataset.a;
    if (a === 'copy') { copy(F.segments(splitThink(m.content).body).map(s => s.t === 'text' ? s.s : '').join('\n').trim() || splitThink(m.content).body); flashOk(b); }
    if (a === 'regen') regenerate(m);
    if (a === 'speak') speak(m, b);
    if (a === 'branch') branch(m);
  };
  paintBot(d, m, false);
  return d;
}
function flashOk(b) { const was = b.innerHTML; b.innerHTML = ICON.check; b.classList.add('ok'); setTimeout(() => { b.innerHTML = was; b.classList.remove('ok'); }, 1400); }

function paintBot(d, m, streaming) {
  d.classList.toggle('streaming', !!streaming);
  const content = $('.content', d), slot = $('.think-slot', d), foot = $('.mfoot', d), note = $('.notice-slot', d), end = $('.end-slot', d);
  foot.style.visibility = streaming ? 'hidden' : '';
  $('.bot-head .tag', d).textContent = pretty(m.model || '');
  note.innerHTML = m.via ? `<div class="notice">${ICON.alert}<span>${esc(m.via)}</span></div>` : '';
  if (m.error) {
    content.innerHTML = ''; content._n = [];
    end.innerHTML = `<div class="errbox">${ICON.alert}<div><b>${esc(m.error.title)}</b><span>${esc(m.error.text)}</span><br>
      <button data-e="retry">Try again</button>${m.error.model ? ' <button data-e="model">Choose another model</button>' : ''}${m.error.settings ? ' <button data-e="set">Open settings</button>' : ''}</div></div>`;
    end.querySelector('[data-e=retry]').onclick = () => regenerate(m);
    end.querySelector('[data-e=set]')?.addEventListener('click', () => openSettings('conn'));
    end.querySelector('[data-e=model]')?.addEventListener('click', openModels);
    slot.innerHTML = ''; $('.stats', d).innerHTML = '';
    return;
  }
  const {think, body, open} = splitThink(m.content || '');
  const reasoning = ((m.reasoning || '') + (think ? '\n' + think : '')).trim();
  if (reasoning) {
    let det = slot.querySelector('details');
    if (!det) {
      det = mk('details', 'think', '<summary></summary><div class="tbody"></div>');
      det.querySelector('summary').addEventListener('click', () => { m.userToggled = true; });
      det.open = !!streaming; slot.appendChild(det);
    }
    const thinking = streaming && (!body.trim() || open);
    det.querySelector('summary').innerHTML = thinking ? `<span class="spin"></span>Thinking` : `${ICON.chev}Thought for ${m.thinkSecs ? m.thinkSecs + 's' : 'a moment'}`;
    const tb = det.querySelector('.tbody');
    if (det.open || !det._t) { const atEnd = tb.scrollHeight - tb.scrollTop - tb.clientHeight < 30; tb.textContent = reasoning; det._t = 1; if (atEnd) tb.scrollTop = tb.scrollHeight; }
    if (!m.userToggled && streaming && !thinking && det.open) det.open = false;
  } else slot.innerHTML = '';

  if (!body.trim() && streaming && !reasoning) { content.innerHTML = '<div class="typing"><i></i><i></i><i></i></div>'; content._n = []; }
  else { if (content.firstChild?.classList?.contains('typing')) { content.innerHTML = ''; content._n = []; } renderContent(content, body, m.fileOps, streaming, m); }
  let tail = '';
  if (!streaming && m.stopped) tail += '<div class="stopped">Stopped</div>';
  if (!streaming && m.truncated) tail += '<div class="stopped">This reply hit the length limit. Say “continue”, or raise “Longest reply” in Settings.</div>';
  const okOps = (m.fileOps || []).filter(o => o.ok);
  const uniq = new Set(okOps.map(o => o.name));
  if (!streaming && uniq.size >= 2) tail += `<div class="zipall"><button data-z="1">Download ${uniq.size} files as .zip</button></div>`;
  end.innerHTML = tail;
  end.querySelector('[data-z]')?.addEventListener('click', async () => {
    const latest = {}; okOps.forEach(o => latest[o.name] = o);
    try { F.saveBlob('surge-files.zip', await F.makeZip(await Promise.all(Object.values(latest).map(async o => ({name: o.name, blob: await F.toBlob({name: o.name, text: o.text})}))))); } catch (e) { toast('Could not make the zip', {icon: 'alert'}); }
  });
  const st = m.stats, sEl = $('.stats', d);
  sEl.innerHTML = st ? `<span><span class="meter"><i style="width:${Math.min(100, st.tps / 10)}%"></i></span><b>${st.tps.toLocaleString()}</b> tok/s</span><span>${st.secs}s</span>` : '';
  sEl.title = st ? `${st.tokens.toLocaleString()} tokens · first token after ${st.ttft}s` : '';
}

function editInline(d, m) {
  if (live) return toast('Wait for the reply to finish');
  const c = cur(), i = c.messages.indexOf(m);
  const box = mk('div', 'edit-area', '<textarea></textarea><div><button class="btn sm" data-x="cancel">Cancel</button><button class="btn sm primary" data-x="go">Send</button></div>');
  const ta = box.querySelector('textarea'); ta.value = m.content;
  const bubble = $('.bubble', d), foot = $('.mfoot', d);
  bubble ? bubble.replaceWith(box) : d.appendChild(box);
  foot.style.display = 'none';
  ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
  const go = () => {
    const v = ta.value.trim(); if (!v && !(m.images || []).length && !(m.attach || []).length) return;
    rewindFiles(c, i + 1);
    m.content = v; c.messages = c.messages.slice(0, i + 1); touch(c);
    renderThread(); respond(c);
  };
  box.onclick = e => { const x = e.target.closest('button')?.dataset.x; if (x === 'cancel') renderThread(); if (x === 'go') go(); };
  ta.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); go(); } if (e.key === 'Escape') { e.stopPropagation(); renderThread(); } };
}
/* undo the file changes made by messages from index `from` onward */
function rewindFiles(c, from, files = c.files) {
  for (let k = c.messages.length - 1; k >= from; k--) {
    const m = c.messages[k];
    (m.fileOps || []).slice().reverse().forEach(op => {
      if (!op.ok) return;
      if (op.prev != null) { const f = files[op.name]; if (f) { f.text = op.prev; f.v = Math.max(1, (f.v || 1) - 1); f.size = op.prev.length; } }
      else if (op.kind === 'create') delete files[op.name];
    });
    if (m.role === 'user' && k >= from) (m.attach || []).forEach(a => { const f = files[a.name]; if (f && f.v === a.v && (a.v || 1) === 1) { delete files[a.name]; if (f.blobId) DB.del('blobs', f.blobId); } });
  }
}
function regenerate(m) {
  if (live) return;
  const c = chats.find(x => x.messages.includes(m)); if (!c) return;
  const i = c.messages.indexOf(m);
  rewindFiles(c, i);
  c.messages = c.messages.slice(0, i); touch(c);
  if (c.id !== currentId) currentId = c.id;
  renderThread(); respond(c);
}
function branch(m) {
  const c = cur(); const i = c.messages.indexOf(m);
  const files = JSON.parse(JSON.stringify(c.files || {}));
  rewindFiles(c, i + 1, files);
  const n = normalize({id: uid(), title: c.title + ' (branch)', model: c.model, persona: c.persona, updated: Date.now(), files,
    messages: JSON.parse(JSON.stringify(c.messages.slice(0, i + 1))).map(x => ({...x, id: uid()}))});
  chats.push(n); dirty.add(n.id); openChat(n.id); toast('Branched into a new chat', {icon: 'branch'});
}
let speaking = null;
function speak(m, btn) {
  if (!('speechSynthesis' in window)) return toast('Read aloud is not supported in this browser');
  const was = speaking === m.id;
  speechSynthesis.cancel(); $$('.act[data-a=speak]').forEach(b => b.innerHTML = ICON.speak); speaking = null;
  if (was) return;
  const text = splitThink(m.content).body.replace(/(`{3,}|~{3,})[\s\S]*?(\1|$)/g, ' (code) ').replace(/\$\$[\s\S]*?\$\$/g, ' (equation) ').replace(/[#*_`>|~]/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
  const u = new SpeechSynthesisUtterance(text);
  u.onend = u.onerror = () => { if (speaking === m.id) { speaking = null; btn.innerHTML = ICON.speak; } };
  speaking = m.id; btn.innerHTML = ICON.hush; speechSynthesis.speak(u);
}
function lightbox(src) { const l = mk('div', 'lightbox', `<img src="${src}" alt="">`); l.onclick = () => leave(l, () => l.remove(), 170); document.body.appendChild(l); }

/* =====================================================================
   Part 2: chats, sending, attachments, files, settings, limits, boot
   ===================================================================== */

/* ---------------- sidebar ---------------- */
const idxOf = c => c._idx ||= (c.title + ' ' + c.messages.map(m => m.content || '').join(' ')).toLowerCase().slice(0, 300000);
function renderList() {
  const q = $('#search').value.trim().toLowerCase();
  const list = $('#chatList');
  const items = chats.filter(c => !q || idxOf(c).includes(q)).sort((a, b) => b.updated - a.updated);
  if (!items.length) { list.innerHTML = `<div class="empty-list">${ICON.chat}<br>${q ? 'No chats match “' + esc(q) + '”' : 'Your chats will show up here.'}</div>`; return; }
  const now = new Date(), sod = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const groups = [['Pinned', []], ['Today', []], ['Yesterday', []], ['Previous 7 days', []], ['Previous 30 days', []], ['Older', []]];
  items.forEach(c => { groups[c.pinned ? 0 : c.updated >= sod ? 1 : c.updated >= sod - 864e5 ? 2 : c.updated >= sod - 7 * 864e5 ? 3 : c.updated >= sod - 30 * 864e5 ? 4 : 5][1].push(c); });
  list.innerHTML = groups.filter(g => g[1].length).map(([name, arr]) => `<div class="group">${name === 'Pinned' ? ICON.pin : ''}${name}</div>` +
    arr.map(c => `<div class="ci${c.id === currentId ? ' active' : ''}" data-id="${c.id}" title="${esc(c.title)}" tabindex="0">
      <span class="t">${esc(c.title)}</span>${live?.chatId === c.id ? '<span class="live"></span>' : `<span class="when">${ago(c.updated)}</span>`}
      <span class="acts"><button data-a="pin" class="${c.pinned ? 'pinned' : ''}" title="${c.pinned ? 'Unpin' : 'Pin'}" aria-label="Pin">${ICON.pin}</button><button data-a="ren" title="Rename" aria-label="Rename">${ICON.edit}</button><button data-a="del" title="Delete" aria-label="Delete">${ICON.trash}</button></span>
    </div>`).join('')).join('');
}
$('#chatList').addEventListener('click', e => {
  const row = e.target.closest('.ci'); if (!row || e.target.tagName === 'INPUT') return;
  const c = chats.find(x => x.id === row.dataset.id); if (!c) return;
  const a = e.target.closest('button')?.dataset.a;
  if (a === 'pin') { c.pinned = !c.pinned; mark(c); renderList(); return; }
  if (a === 'del') { deleteChat(c); return; }
  if (a === 'ren') { renameInline(row, c); return; }
  openChat(c.id);
});
$('#chatList').addEventListener('keydown', e => { if (e.key === 'Enter') { const row = e.target.closest('.ci'); if (row && e.target === row) openChat(row.dataset.id); } });
$('#chatList').addEventListener('dblclick', e => { const row = e.target.closest('.ci'); if (row) renameInline(row, chats.find(x => x.id === row.dataset.id)); });
function renameInline(row, c) {
  const t = row.querySelector('.t');
  const inp = mk('input'); inp.value = c.title; t.replaceWith(inp); inp.focus(); inp.select();
  let done = false;
  const finish = ok => { if (done) return; done = true; if (ok && inp.value.trim()) { c.title = inp.value.trim().slice(0, 80); mark(c); } renderList(); renderTitle(); };
  inp.onkeydown = e => { if (e.key === 'Enter') finish(true); if (e.key === 'Escape') { e.stopPropagation(); finish(false); } };
  inp.onblur = () => finish(true);
}
function deleteChat(c) {
  if (live?.chatId === c.id) live.controller.abort();
  const idx = chats.indexOf(c); chats.splice(idx, 1); dirty.delete(c.id);
  const wasCur = currentId === c.id; if (wasCur) currentId = null;
  DB.del('chats', c.id); save(); renderAll();
  let undone = false;
  setTimeout(() => { if (!undone) chatBlobIds(c).forEach(id => DB.del('blobs', id)); }, 8000);
  toast('Chat deleted', {action: 'Undo', onAction: () => { undone = true; chats.splice(idx, 0, c); dirty.add(c.id); if (wasCur) currentId = c.id; save(); renderAll(); }});
}
function openChat(id) {
  stashDraft(); currentId = id; save(); renderAll(); closeSide();
  $('#input').value = drafts[id] || ''; inputChanged(); $('#input').focus();
}
function newChat() {
  const c = normalize({id: uid(), title: 'New chat', model: S.model, persona: S.persona, messages: [], updated: Date.now()});
  chats.push(c); currentId = c.id; return c;
}

/* ---------------- header + status ---------------- */
function renderModelBtn() {
  const id = activeModel();
  $('#modelName').textContent = id ? pretty(id) : 'Choose a model';
  $('#modelBtn').title = (id || '') + '  (Ctrl M to switch)';
  $('#modelTags').innerHTML = tagsFor(id, true);
}
function renderTitle() { const c = cur(); $('#chatTitle').textContent = c?.messages.length ? c.title : ''; }
function renderSpeed(st) {
  const s = $('#speedo'); s.classList.remove('live');
  if (!st) { $('#speedVal').textContent = 'Ready'; $('#speedUnit').textContent = ''; return; }
  $('#speedVal').textContent = st.tps.toLocaleString(); $('#speedUnit').textContent = 'tok/s';
}
function renderBanner() {
  const b = $('#banner'); let html = '';
  const m = activeModel();
  if (!navigator.onLine) html = 'You are offline. Your chats are saved here, but replies need the internet.';
  else if (m && Net.cooling(m) && !live) {
    const mins = Math.max(1, Math.ceil((Net.coolUntil(m) - Date.now()) / 60000));
    html = `${esc(pretty(m))} is at its limit for about ${mins} min. ${S.autoFallback ? 'Surge will use another model meanwhile.' : 'Pick another model.'}<button id="bnModel">Choose model</button>`;
  }
  b.hidden = !html; b.innerHTML = html; $('#bnModel')?.addEventListener('click', openModels);
}
window.addEventListener('online', renderBanner); window.addEventListener('offline', renderBanner);

/* ---------------- shared daily limits (the gauge) ---------------- */
const untilReset = () => { const d = new Date(); d.setUTCHours(24, 0, 0, 0); const mins = Math.max(1, Math.round((d - Date.now()) / 60000)); return mins >= 60 ? Math.floor(mins / 60) + 'h ' + (mins % 60) + 'm' : mins + 'm'; };
function todayOnly(x) { return x && new Date(x.at).toISOString().slice(0, 10) === todayKey(); }
function gaugeModel() {
  const L = Net.limits, srv = L.server, model = activeModel();
  const you = usageToday.tok;
  const info = {mode: 'local', title: 'Today on this computer', val: fmtK(you) + ' tokens', sub: Net.hasProxy() ? 'Connecting to the shared counter…' : 'Shows only this computer. Surge Cloud shows everyone.', pct: null, rows: [], model};
  const daily = (srv?.limits?.[model] && todayOnly(srv.limits[model]) ? srv.limits[model] : null) || (todayOnly(L.daily[model]) ? L.daily[model] : null);
  const budget = srv?.budget || CFG.dailyTokens || 0;
  if (srv) {
    info.mode = 'server'; info.title = 'Today, everyone';
    const used = srv.tokens;
    if (srv.budget > 0) { info.pct = used / srv.budget; info.val = fmtK(Math.max(0, srv.budget - used)) + ' left'; info.sub = `${fmtK(used)} of ${fmtK(srv.budget)} tokens used by ${srv.people} ${srv.people === 1 ? 'person' : 'people'}`; }
    else if (daily?.kind === 'TPD' && daily.limit) { const u = Math.max(daily.used, srv.models?.[model]?.tok || 0); info.pct = u / daily.limit; info.val = fmtK(Math.max(0, daily.limit - u)) + ' left'; info.sub = `${pretty(model)} today, shared by everyone`; }
    else { info.val = fmtK(used) + ' used'; info.sub = `${srv.people} ${srv.people === 1 ? 'person' : 'people'} · ${srv.requests} messages today`; }
    if (srv.you?.cap > 0) { info.rows.push(['Your share', fmtK(srv.you.tokens) + ' of ' + fmtK(srv.you.cap)]); if (info.pct == null || srv.you.tokens / srv.you.cap > info.pct) { info.pct2 = srv.you.tokens / srv.you.cap; } }
    info.rows.unshift(['Everyone, tokens', fmtK(srv.tokens)], ['Everyone, messages', String(srv.requests)], ['People today', String(srv.people)]);
    Object.entries(srv.models || {}).sort((a, b) => b[1].tok - a[1].tok).slice(0, 6).forEach(([m, v]) => info.rows.push([pretty(m), fmtK(v.tok) + ' tokens · ' + v.req + ' msgs']));
  } else if (L.rpd && todayOnly(L.rpd)) {
    info.mode = 'groq'; info.title = 'Today, everyone'; info.pct = 1 - L.rpd.remaining / L.rpd.limit; info.val = L.rpd.remaining.toLocaleString() + ' left';
    info.sub = `of ${L.rpd.limit.toLocaleString()} requests today, shared by everyone`;
    info.rows.push(['Requests left today', L.rpd.remaining.toLocaleString() + ' of ' + L.rpd.limit.toLocaleString()]);
    if (L.tpm) info.rows.push(['Tokens left this minute', L.tpm.remaining.toLocaleString()]);
  } else if (daily?.kind === 'TPD' && daily.limit) {
    info.mode = 'groq'; info.title = 'Today, everyone'; const left = Math.max(0, daily.limit - daily.used); info.pct = daily.used / daily.limit; info.val = fmtK(left) + ' left';
    info.sub = `${pretty(model)} had ${fmtK(daily.used)} of ${fmtK(daily.limit)} used at ${clock(daily.at)}`;
    info.rows.push([pretty(model) + ', daily tokens', fmtK(daily.used) + ' of ' + fmtK(daily.limit) + ' at ' + clock(daily.at)]);
  } else if (budget > 0) {
    info.pct = you / budget; info.val = fmtK(Math.max(0, budget - you)) + ' left'; info.sub = 'Counts this computer only, out of ' + fmtK(budget);
  } else info.pct = null;
  info.rows.push(['Used on this computer', fmtK(usageToday.tok) + ' tokens · ' + usageToday.req + ' messages']);
  Object.entries(L.daily).filter(([, v]) => todayOnly(v)).forEach(([m, v]) => info.rows.push([pretty(m) + ' daily limit', v.kind + ' ' + fmtK(v.used) + ' of ' + fmtK(v.limit)]));
  return info;
}
function renderGauge() {
  const g = gaugeModel(), el = $('#gauge');
  $('#gaugeTitle').textContent = g.title; $('#gaugeVal').textContent = g.val; $('#gaugeSub').textContent = g.sub;
  const p = Math.max(g.pct ?? 0, g.pct2 ?? 0);
  $('#gaugeBar').style.width = (g.pct == null && g.pct2 == null ? 0 : Math.max(2, Math.min(100, p * 100))) + '%';
  el.classList.toggle('low', p >= 0.8 && p < 1); el.classList.toggle('out', p >= 1);
  el.title = 'Daily usage. Click for details.';
}
function openGauge() {
  const render = () => {
    const g = gaugeModel(); const L = Net.limits;
    $('#gaugeBody').innerHTML = `<div class="gbig">${esc(g.val)} <small>${esc(g.title.toLowerCase())}</small></div><p class="note">${esc(g.sub)}</p>
      <table class="gtable">${g.rows.map(r => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td></tr>`).join('')}<tr><td>Counters reset in</td><td>${untilReset()} (midnight UTC)</td></tr></table>
      ${g.mode === 'server' && Net.limits.server?.storage === 'memory' ? '<p class="note warnnote">Your Surge Cloud server has no shared storage yet, so these numbers only cover one copy of the server and can drop back to 0. Add the SURGE_KV binding (SETUP.txt, Part 4) to fix it.</p>' : ''}
      <p class="note">${g.mode === 'server' ? 'These numbers come from your Surge Cloud server, so they include everyone who uses it.' : g.mode === 'groq' ? 'Groq reports these limits for the shared key, so they include everyone using it.' : 'Without Surge Cloud, Surge can only count this computer. Set up Surge Cloud (SETUP.txt) to see usage for everyone.'}</p>`;
  };
  render(); openOverlay('gaugeOverlay');
  $('#gaugeRefresh').onclick = async () => { await Net.pollServer(true); renderGauge(); render(); };
  Net.pollServer().then(() => { renderGauge(); render(); });
}
$('#gauge').onclick = openGauge;
Net.onLimits(() => { renderGauge(); renderBanner(); });
setInterval(() => { if (!document.hidden && !live && Net.hasProxy()) Net.pollServer(); }, 300000);   // every 5 min: each poll counts toward Cloudflare's 100k/day free limit

/* ---------------- prompts ---------------- */
const FILE_RULES = `FILES. The user can attach files; their text appears in <attached_files>. A file marked partial is only shown in part.
To create a new file or fully rewrite one, output the whole file in a fenced block whose first line is the language followed by file=NAME, for example:
\`\`\`python file=app.py
...entire file...
\`\`\`
To change part of an existing file, use a block marked edit=NAME holding one or more SEARCH/REPLACE sections. SEARCH must copy the existing text exactly and be unique in the file:
\`\`\`text edit=app.py
<<<<<<< SEARCH
old lines
=======
new lines
>>>>>>> REPLACE
\`\`\`
Use edit blocks for small changes to long files, and file blocks for short files or big rewrites. If a file only has partial content shown, use edit blocks only. If the file itself contains triple backticks, wrap it in four backticks. Only use file= or edit= when the user wants a file made or changed, not for ordinary code examples. Word files (.docx): write Markdown (# headings, lists, **bold**, tables). Excel files (.xlsx): write CSV, and start each extra sheet with a line "## Sheet: Name". PDF and PowerPoint can't be written directly, so write Markdown or HTML for those. After a file block, say in a sentence what you changed.`;
function basePrompt(c) {
  const p = PERSONAS.find(x => x.id === c.persona) || PERSONAS[0];
  const parts = [`You are Surge, a fast and friendly AI assistant. Today is ${new Date().toDateString()}. Format answers in Markdown. Write math in LaTeX using $...$ inline and $$...$$ for display equations. Use fenced code blocks with a language tag for code.`];
  if (p.prompt) parts.push(p.prompt);
  if (memories.length) parts.push('Things the user asked you to remember about them:\n' + memories.map(m => '- ' + m.text).join('\n'));
  parts.push(FILE_RULES);
  if (S.system.trim()) parts.push('User instructions:\n' + S.system.trim());
  return parts.join('\n\n');
}
const outTokens = hint => hint?.limit ? Math.max(256, Math.min(+S.max, Math.floor(hint.limit * 0.3))) : +S.max;
function apiMessages(c, model, hint, imgData) {
  const vision = isVision(model), sys = basePrompt(c), maxOut = outTokens(hint);
  let hist = c.messages.filter(m => !m.error && (m.content || (m.images || []).length || (m.attach || []).length));
  const asText = m => m.role === 'assistant' ? F.stubFileBlocks(splitThink(m.content).body, m.fileOps) : (m.content || '');
  {                                     // keep requests small: free Groq limits are per minute
    const room = hint?.limit ? Math.max(600, (hint.limit - maxOut - F.est(sys) - 300) * 0.6) : LIMITS.history;
    let tok = hist.reduce((a, m) => a + F.est(asText(m)), 0);
    while (hist.length > 1 && tok > room) { tok -= F.est(asText(hist[0])); hist = hist.slice(1); }
  }
  const lastUser = [...hist].reverse().find(m => m.role === 'user');
  let fb = S.fileBudget;
  if (hint?.limit) fb = Math.min(fb, Math.max(0, Math.floor((hint.limit - maxOut - F.est(sys) - hist.reduce((a, m) => a + F.est(asText(m)), 0) - 300) * 0.9)));
  const ctx = fb >= 300 ? F.buildContext(c.files, lastUser?.content || '', fb) : {text: ''};
  let imgBudget = 5; const out = [];
  for (let k = hist.length - 1; k >= 0; k--) {
    const m = hist[k];
    if (m.role === 'assistant') { out.unshift({role: 'assistant', content: asText(m) || '…'}); continue; }
    let text = m.content || '';
    if ((m.attach || []).length) text += (text ? '\n' : '') + '[Attached: ' + m.attach.map(a => a.name).join(', ') + ']';
    if (m === lastUser && ctx.text) text += '\n\n' + ctx.text;
    const ids = (m.images || []).filter(Boolean);
    if (ids.length && vision && imgBudget > 0) {
      const use = ids.slice(0, imgBudget).filter(id => imgData?.get(id)); imgBudget -= use.length;
      out.unshift({role: 'user', content: [{type: 'text', text: text || 'What is in this image?'}, ...use.map(id => ({type: 'image_url', image_url: {url: imgData.get(id)}}))]});
    } else out.unshift({role: 'user', content: text + (ids.length ? `\n[${ids.length} image(s) attached, not visible to this model]` : '')});
  }
  out.unshift({role: 'system', content: sys});
  return out;
}
function makeBody(c, model, hint, route, imgData) {
  const body = {model, messages: apiMessages(c, model, hint, imgData), stream: true, temperature: +S.temp, max_completion_tokens: outTokens(hint)};
  if (route?.kind !== 'alt' && !hint?.noReason) {
    if (/gpt-oss/i.test(model)) body.reasoning_effort = S.effort;
    if (/qwen3|qwq|deepseek-r1/i.test(model)) body.reasoning_format = 'parsed';
  }
  if (route?.kind === 'alt') body.stream_options = {include_usage: true};
  return body;
}
async function prepareImages(c, model) {
  const map = new Map(); if (!isVision(model)) return map;
  const ids = [];
  for (let k = c.messages.length - 1; k >= 0 && ids.length < 5; k--) (c.messages[k].images || []).forEach(id => { if (id && ids.length < 5) ids.push(id); });
  for (const id of ids) { try { const b = await getBlob(id); if (b) map.set(id, await blobToDataURL(b)); } catch {} }
  return map;
}

/* ---------------- errors ---------------- */
function waitText(s) { s = Math.round(s); return s < 90 ? s + 's' : s < 5400 ? Math.round(s / 60) + ' minutes' : Math.round(s / 3600) + ' hours'; }
function friendly(e) {
  const msg = e.message || String(e);
  if (e.none) return {title: 'Not connected', text: 'Add a Groq key in Settings to start chatting.', settings: true};
  if ((e.net || e.name === 'TypeError') && navigator.onLine && e.why === 'server') return {title: 'Surge Cloud is busy', text: 'The Surge server answered with an error. It has probably used up its free daily request limit, which resets at midnight UTC. Try again later.'};
  if ((e.net || e.name === 'TypeError') && navigator.onLine && e.why === 'blocked') return {title: "Couldn't reach the AI", text: 'This network or a filter on this computer (common on school Chromebooks, even at home) blocks the Surge server. Try another network, or use your own Groq key in Settings → Connection.', settings: true};
  if (e.net || e.name === 'TypeError') return {title: "Couldn't reach the AI", text: (navigator.onLine ? 'Surge could not connect. If you are on a school or work network, it may block the AI service. Settings → Connection tests every route.' : 'You are offline. Reconnect and try again.'), settings: navigator.onLine};
  if (e.status === 429) {
    const kind = e.limitKind === 'TPD' || e.limitKind === 'RPD' ? 'The daily limit is used up' : 'Rate limit reached';
    return {title: kind, text: (e.wait ? `Try again in about ${waitText(e.wait)}. ` : 'Wait a moment and try again. ') + (e.exhausted && S.autoFallback ? 'Surge already tried other models. ' : '') + 'Daily limits are shared by everyone using Surge and reset at midnight UTC.', model: true};
  }
  if (e.status === 401) return {title: 'API key rejected', text: 'Groq refused this key. Check it in Settings, or make a new one at console.groq.com.', settings: true};
  if (e.status === 413 || /context|too long|maximum.*tokens|reduce the length/i.test(msg)) return {title: 'Too long for this model', text: 'Start a new chat, remove some files or images, lower the file budget in Settings, or pick a model with more room.', model: true};
  if (e.status === 404 || /model.*(not found|does not exist|decommissioned)/i.test(msg)) return {title: 'Model unavailable', text: msg + ' Pick another model.', model: true};
  if (e.status === 403 || e.status === 502 || e.status === 500) return {title: 'Server problem', text: msg, settings: true};
  return {title: 'Something went wrong', text: msg};
}

/* ---------------- sending ---------------- */
function detectMemory(t) {
  const m = /^\s*(?:\/remember\s+|(?:please\s+)?(?:remember|keep in mind|don'?t forget)(?:\s+that)?[:,]?\s+)(.{3,300})$/is.exec(t);
  return m && !m[1].includes('\n') ? m[1].trim().replace(/[.!]+$/, '') : '';
}
function addMemory(text) {
  if (memories.some(m => m.text.toLowerCase() === text.toLowerCase())) return;
  const m = {id: uid(), text, at: Date.now()}; memories.push(m); DB.put('kv', 'memory', memories);
  toast('Remembered', {icon: 'check', action: 'Undo', onAction: () => { memories = memories.filter(x => x !== m); DB.put('kv', 'memory', memories); }});
}
async function send() {
  if (live) { live.controller.abort(); return; }
  const input = $('#input'), text = input.value.trim();
  if (pending.some(p => p.status === 'reading')) return toast('Still reading your files');
  const ready = pending.filter(p => p.status === 'ready');
  if (!text && !ready.length) return;
  if (!Net.ready) { openSettings('conn'); toast('Connect a Groq key first', {icon: 'alert'}); return; }
  const c = cur() || newChat();
  const images = [], attach = [];
  for (const p of ready) {
    if (p.kind === 'image') images.push(await putBlob(p.blob));
    else {
      const prev = c.files[p.name]; if (prev?.blobId) DB.del('blobs', prev.blobId);
      const blobId = p.blob && p.kind !== 'text' ? await putBlob(p.blob) : null;
      const v = (prev?.v || 0) + 1;
      c.files[p.name] = {name: p.name, kind: p.kind, mime: p.mime, size: p.size, text: p.text || '', v, at: Date.now(), by: 'user', blobId, note: p.note};
      attach.push({name: p.name, kind: p.kind, size: p.size, v});
    }
  }
  if (Object.keys(c.files).length > LIMITS.chatFiles) toast('This chat has a lot of files. Start a new chat if replies get slow.', {icon: 'alert'});
  const mem = detectMemory(text); if (mem) addMemory(mem);
  c.messages.push({id: uid(), at: Date.now(), role: 'user', content: text, images: images.length ? images : undefined, attach: attach.length ? attach : undefined, web: webOn || undefined});
  clearPending(); input.value = ''; delete drafts[c.id]; DB.put('kv', 'drafts', drafts); inputChanged();
  const first = c.messages.length === 1;
  if (first) c.title = (text || attach[0]?.name || 'Image').replace(/\s+/g, ' ').slice(0, 52);
  c.model ||= S.model; touch(c);
  renderList(); renderTitle(); renderThread(); renderFilesUI();
  $$('#thread .msg.user').pop()?.classList.add('fresh');
  await respond(c);
  if (first && S.autoTitle && text) autoTitle(c, text);
}
function setBusy(on) {
  $('#composer').classList.toggle('busy', on);
  $('#sendBtn').title = on ? 'Stop (Esc)' : 'Send (Enter)'; $('#sendBtn').setAttribute('aria-label', on ? 'Stop' : 'Send');
  $('#speedo').classList.toggle('live', on); if (on) { $('#speedVal').textContent = 'Working'; $('#speedUnit').textContent = ''; }
  inputChanged();
}

async function respond(c) {
  const lastUser = [...c.messages].reverse().find(m => m.role === 'user');
  const wantsWeb = !!lastUser?.web, needVision = (lastUser?.images || []).length > 0;
  let model = wantsWeb ? webModel() : (c.model || S.model);
  if (needVision && !wantsWeb && !isVision(model)) { const v = visionModel(); if (v) { model = v; c.model = v; renderModelBtn(); toast('Switched to ' + pretty(v) + ' to see your image'); } }
  const msg = {id: uid(), at: Date.now(), role: 'assistant', content: '', model};
  c.messages.push(msg);
  const controller = new AbortController();
  live = {chatId: c.id, msg, controller};
  setBusy(true); renderList();
  if (c.id === currentId) { const be = botEl(msg); be.classList.add('fresh'); $('#thread').appendChild(be); stick = true; toBottom(true); }
  const node = () => document.querySelector(`[data-mid="${msg.id}"]`);
  let timer = 0, lastPaint = 0, lastSave = Date.now();
  const paint = () => { timer = 0; lastPaint = performance.now(); const n = node(); if (n) { paintBot(n, msg, true); toBottom(); } if (Date.now() - lastSave > 6000) { lastSave = Date.now(); mark(c); } };
  const schedule = () => {
    if (timer) return;
    const gap = Math.min(450, (isLite() ? 130 : 70) + msg.content.length / 40);
    timer = setTimeout(paint, Math.max(0, gap - (performance.now() - lastPaint)));
  };
  paint();
  const imgData = await prepareImages(c, model);
  const t0 = performance.now(); let tFirst = 0, tBody = 0, usage = null, finish = '';
  try {
    const {res, route, model: used} = await Net.chat({
      model, signal: controller.signal,
      ladder: m => S.autoFallback ? ladder(m, needVision) : [],
      makeBody: (m, hint, r) => makeBody(c, m, hint, r, imgData),
      onSwitch: info => { msg.model = info.to; msg.via = info.routeChanged ? `The main connection didn't respond, so this answer came through ${info.route.label}.` : `${pretty(info.from)} is at its limit, so ${pretty(info.to)} answered.`; const n = node(); if (n) paintBot(n, msg, true); },
    });
    if (used !== msg.model) msg.model = used;
    if (res.headers.get('X-Surge-Fallback')) msg.via = 'Groq was unavailable, so a backup provider answered.';
    if (route.kind === 'alt' && !msg.via) msg.via = `Answered by ${route.label}.`;
    const reader = res.body.getReader(), dec = new TextDecoder(); let buf = '';
    for (;;) {
      const {done, value} = await reader.read(); if (done) break;
      buf += dec.decode(value, {stream: true});
      const lines = buf.split('\n'); buf = lines.pop();
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim(); if (!data || data === '[DONE]') continue;
        let j; try { j = JSON.parse(data); } catch { continue; }
        if (j.error) { const e = new Error(j.error.message || 'Stream error'); e.status = j.error.code === 'rate_limit_exceeded' ? 429 : 0; throw e; }
        const ch = j.choices?.[0], dlt = ch?.delta || {};
        if (ch?.finish_reason) finish = ch.finish_reason;
        if (dlt.reasoning) { tFirst ||= performance.now(); msg.reasoning = (msg.reasoning || '') + dlt.reasoning; }
        if (dlt.content) {
          tFirst ||= performance.now(); msg.content += dlt.content;
          if (!tBody) { const s = splitThink(msg.content); if (!s.open && s.body.trim()) tBody = performance.now(); }
        }
        if (j.x_groq?.usage) usage = j.x_groq.usage; else if (j.usage) usage = j.usage;
        if (dlt.content || dlt.reasoning) schedule();
      }
    }
  } catch (e) {
    if (e.name === 'AbortError') msg.stopped = true;
    else if (msg.content.trim()) msg.content += `\n\n> ⚠️ ${e.message}`;
    else msg.error = friendly(e);
  }
  clearTimeout(timer);
  const tEnd = performance.now();
  if (finish === 'length') msg.truncated = true;
  if ((msg.reasoning || splitThink(msg.content).think) && tFirst) msg.thinkSecs = Math.max(0.1, ((tBody || tEnd) - tFirst) / 1000).toFixed(1);
  if (!msg.error && tFirst) {
    const tokens = usage?.completion_tokens ?? Math.max(1, Math.round((msg.content.length + (msg.reasoning || '').length) / 4));
    const gen = usage?.completion_time || Math.max(0.05, (tEnd - tFirst) / 1000);
    msg.stats = {tokens, tps: Math.round(tokens / gen), ttft: ((tFirst - t0) / 1000).toFixed(2), secs: ((tEnd - t0) / 1000).toFixed(1)};
    usageToday.tok += usage?.total_tokens ?? tokens; usageToday.req++;
    renderSpeed(msg.stats);
  } else renderSpeed(null);
  if (!msg.error && msg.content) { msg.fileOps = F.applyBlocks(c, splitThink(msg.content).body, Date.now()); if (!msg.fileOps.length) delete msg.fileOps; }
  if (!msg.error && !msg.content && !msg.reasoning && msg.stopped) c.messages.splice(c.messages.indexOf(msg), 1);
  live = null; setBusy(false); touch(c); save(true); renderList();
  const n = node(); if (n) paintBot(n, msg, false); else if (c.id === currentId && !c.messages.includes(msg)) renderThread();
  toBottom(); renderFilesUI(); renderGauge(); renderBanner(); Net.noteLocal();
  if (Net.hasProxy()) setTimeout(() => Net.pollServer(true), 1800);
}
async function autoTitle(c, text) {
  try {
    const m = ['llama-3.1-8b-instant', 'openai/gpt-oss-20b', 'llama-3.3-70b-versatile'].find(modelExists) || c.model;
    const {res} = await Net.chat({model: m, ladder: () => [], makeBody: (mm, h, r) => {
      const b = {model: mm, stream: false, temperature: 0.3, max_completion_tokens: /gpt-oss/.test(mm) ? 300 : 24, messages: [{role: 'system', content: 'Write a short title (2 to 5 words) for a chat that starts with the message below. Reply with only the title. No quotes, no punctuation at the end.'}, {role: 'user', content: text.slice(0, 800)}]};
      if (/gpt-oss/.test(mm) && r?.kind !== 'alt') b.reasoning_effort = 'low'; return b; }});
    let t = (await res.json()).choices?.[0]?.message?.content || '';
    t = splitThink(t).body.replace(/^["'“”*#\s]+|["'“”.*\s]+$/g, '').split('\n')[0].trim();
    if (t && t.length <= 60) { c.title = t; touch(c); renderList(); renderTitle(); }
  } catch {}
}

/* ---------------- composer + attachments ---------------- */
const input = $('#input');
function inputChanged() {
  input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 240) + 'px';
  const n = input.value.length;
  const cEl = $('#count'); cEl.textContent = n > 15000 ? n.toLocaleString() + ' / ' + LIMITS.chars.toLocaleString() : n > 600 ? '~' + fmtK(Math.ceil(n / 4)) + ' tokens' : ''; cEl.classList.toggle('near', n > 15000);
  const reading = pending.some(p => p.status === 'reading');
  $('#sendBtn').disabled = !live && (reading || (!input.value.trim() && !pending.some(p => p.status === 'ready')));
}
let draftTimer = 0;
function stashDraft() { const k = currentId || 'new'; const v = input.value; if (v) drafts[k] = v; else delete drafts[k]; DB.put('kv', 'drafts', drafts); }
input.addEventListener('input', () => { inputChanged(); clearTimeout(draftTimer); draftTimer = setTimeout(stashDraft, 700); });
input.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.isComposing && (S.enterSends ? !e.shiftKey : (e.ctrlKey || e.metaKey))) { e.preventDefault(); send(); }
  if (e.key === 'ArrowUp' && !input.value && !live) {
    const c = cur(); const m = c && [...c.messages].reverse().find(x => x.role === 'user');
    const el = m && document.querySelector(`[data-mid="${m.id}"]`);
    if (el) { e.preventDefault(); editInline(el, m); }
  }
});
input.addEventListener('paste', e => {
  const files = [...(e.clipboardData?.files || [])];
  if (files.length) { e.preventDefault(); addFiles(files); return; }
  const t = e.clipboardData?.getData('text') || '';
  if (t.length > 8000) { e.preventDefault(); addText(t); }
});
$('#sendBtn').onclick = send;
$('#attachBtn').onclick = () => $('#fileIn').click();
$('#fileIn').onchange = e => { addFiles(e.target.files); e.target.value = ''; };
$('#webBtn').onclick = () => { webOn = !webOn; $('#webBtn').classList.toggle('on', webOn); toast(webOn ? 'Web search on. Uses Groq Compound.' : 'Web search off', {icon: 'globe'}); input.focus(); };

async function compressImage(file) {
  const max = 1400; let src, w, h;
  try { src = await createImageBitmap(file); w = src.width; h = src.height; }
  catch { src = await new Promise((res, rej) => { const img = new Image(); img.onload = () => res(img); img.onerror = rej; img.src = URL.createObjectURL(file); }); w = src.naturalWidth; h = src.naturalHeight; }
  const k = Math.min(1, max / Math.max(w, h)), cv = mk('canvas'); cv.width = Math.round(w * k); cv.height = Math.round(h * k);
  const ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height); ctx.drawImage(src, 0, 0, cv.width, cv.height);
  src.close?.();
  return new Promise((res, rej) => cv.toBlob(b => b ? res(b) : rej(new Error('encode')), 'image/jpeg', 0.85));
}
async function transcribe(blob, name) {
  const fd = new FormData(); fd.append('file', blob, name); fd.append('model', whisperModel()); fd.append('response_format', 'json');
  const {res} = await Net.request('/audio/transcriptions', {method: 'POST', body: fd}, {timeout: 120000});
  return ((await res.json()).text || '').trim();
}
let queue = Promise.resolve();
function addFiles(list) {
  const files = [...list]; let skipped = [];
  for (const f of files) {
    const isImg = /^image\//.test(f.type);
    if (pending.length >= LIMITS.files) { skipped.push(`up to ${LIMITS.files} files per message`); break; }
    if (isImg && pending.filter(p => p.kind === 'image' || /^image\//.test(p.mime || '')).length >= LIMITS.images) { skipped.push(`up to ${LIMITS.images} images per message`); continue; }
    if (f.size > (isImg ? LIMITS.imageMB : LIMITS.fileMB) * 1e6) { skipped.push(`${f.name} is over ${isImg ? LIMITS.imageMB : LIMITS.fileMB} MB`); continue; }
    const total = pending.reduce((a, p) => a + (p.raw || 0), 0) + f.size;
    if (total > LIMITS.totalMB * 1e6) { skipped.push(`${LIMITS.totalMB} MB total per message`); break; }
    const p = {id: uid(), name: f.name || 'file', size: f.size, raw: f.size, mime: f.type, status: 'reading', kind: '', msg: 'Reading'};
    pending.push(p);
    queue = queue.then(() => processFile(p, f)).catch(() => {});
  }
  if (skipped.length) toast('Skipped: ' + [...new Set(skipped)].join(', '), {icon: 'alert', ms: 4200});
  renderPreviews(); inputChanged();
}
function addText(t) {
  let n = 1; while (pending.some(p => p.name === `pasted-text-${n}.txt`) || cur()?.files?.[`pasted-text-${n}.txt`]) n++;
  pending.push({id: uid(), name: `pasted-text-${n}.txt`, size: t.length, mime: 'text/plain', status: 'ready', kind: 'text', text: t.replace(/\r\n?/g, '\n')});
  renderPreviews(); inputChanged(); toast('Long text added as a file');
}
async function processFile(p, f) {
  try {
    const r = await F.readAny(f, msg => { p.msg = msg; renderPreviews(); });
    p.kind = r.kind; p.note = r.note;
    if (r.kind === 'image') { p.blob = await compressImage(f); p.url = URL.createObjectURL(p.blob); }
    else if (r.kind === 'audio') {
      if (f.size > 25e6) throw new Error('Audio is over 25 MB');
      p.msg = 'Transcribing'; renderPreviews();
      const tx = await transcribe(f, p.name);
      if (!tx) throw new Error('No speech found');
      p.text = tx; p.blob = f; p.note = 'Transcribed with Whisper.';
    } else {
      p.text = r.text; p.blob = r.blob; p.size = f.size;
      if (p.text && p.text.length > LIMITS.textChars) { p.text = p.text.slice(0, LIMITS.textChars); p.note = ((p.note || '') + ' Only the first 2 million characters are used.').trim(); }
    }
    p.status = 'ready';
  } catch (e) { p.status = 'error'; p.err = e.message || 'Could not read this file'; if (p.kind === 'image') p.err = "That image couldn't be read"; }
  renderPreviews(); inputChanged();
}
function clearPending() { pending.forEach(p => p.url && URL.revokeObjectURL(p.url)); pending = []; renderPreviews(); }
function renderPreviews() {
  $('#previews').innerHTML = pending.map(p => {
    const x = `<button class="x" data-i="${p.id}" aria-label="Remove ${esc(p.name)}">${ICON.x}</button>`;
    if (p.kind === 'image' && p.url) return `<div class="pv"><img src="${p.url}" alt="${esc(p.name)}">${x}</div>`;
    const sub = p.status === 'reading' ? `<span><i class="prog"></i> ${esc(p.msg || 'Reading')}</span>` : p.status === 'error' ? `<span class="bad">${esc(p.err)}</span>` : `<span>${F.fmtSize(p.size)}${p.note ? ' · ' + esc(p.note) : ''}</span>`;
    return `<div class="fchip${p.status === 'error' ? ' err' : ''}" title="${esc(p.name)}">${badgeEl(p.name, p.kind)}<div class="fc-main"><b>${esc(p.name)}</b>${sub}</div>${x}</div>`;
  }).join('');
}
$('#previews').onclick = e => { const b = e.target.closest('.x'); if (!b) return; const i = pending.findIndex(p => p.id === b.dataset.i); if (i >= 0) { pending[i].url && URL.revokeObjectURL(pending[i].url); pending.splice(i, 1); renderPreviews(); inputChanged(); } };
const comp = $('#composer'); let dragDepth = 0;
const hasFiles = e => [...(e.dataTransfer?.types || [])].includes('Files');
document.addEventListener('dragenter', e => { if (hasFiles(e)) { e.preventDefault(); dragDepth++; comp.classList.add('drag'); } });
document.addEventListener('dragover', e => { if (hasFiles(e)) e.preventDefault(); });
document.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; comp.classList.remove('drag'); } });
document.addEventListener('drop', e => { if (!hasFiles(e)) return; e.preventDefault(); dragDepth = 0; comp.classList.remove('drag'); if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files); });

/* personas */
function renderPersona() {
  const c = cur(); const id = c?.persona || S.persona;
  const p = PERSONAS.find(x => x.id === id) || PERSONAS[0];
  $('#personaName').textContent = p.name; $('#personaBtn').classList.toggle('on', p.id !== 'default');
  $('#personaPop').innerHTML = PERSONAS.map(x => `<button data-id="${x.id}" class="${x.id === p.id ? 'sel' : ''}"><span class="em">${x.em}</span><span><b>${x.name}</b><small>${x.desc}</small></span></button>`).join('');
}
$('#personaBtn').onclick = e => { e.stopPropagation(); popClose($('#filesPop')); popToggle($('#personaPop')); };
$('#personaPop').onclick = e => { const b = e.target.closest('button'); if (!b) return; S.persona = b.dataset.id; const c = cur(); if (c) { c.persona = b.dataset.id; mark(c); } save(); renderPersona(); popClose($('#personaPop')); input.focus(); };

/* voice input */
let rec = null;
$('#micBtn').onclick = async () => {
  const btn = $('#micBtn');
  if (rec?.state === 'recording') { rec.stop(); return; }
  if (!navigator.mediaDevices?.getUserMedia) return toast('Microphone not available here');
  let stream; try { stream = await navigator.mediaDevices.getUserMedia({audio: true}); } catch { return toast('Microphone permission was blocked', {icon: 'alert'}); }
  const chunks = []; rec = new MediaRecorder(stream);
  rec.ondataavailable = e => e.data.size && chunks.push(e.data);
  rec.onstop = async () => {
    stream.getTracks().forEach(t => t.stop()); btn.classList.remove('rec');
    const blob = new Blob(chunks, {type: rec.mimeType || 'audio/webm'});
    if (blob.size < 2000) return toast('Too short. Hold on a bit longer.');
    toast('Transcribing…');
    try { const t = await transcribe(blob, 'speech.' + ((rec.mimeType || '').includes('mp4') ? 'mp4' : 'webm')); input.value = (input.value ? input.value.trimEnd() + ' ' : '') + t; inputChanged(); input.focus(); }
    catch (e) { toast('Transcription failed: ' + e.message, {icon: 'alert'}); }
  };
  rec.start(); btn.classList.add('rec'); toast('Listening. Click the mic again to stop.');
};

/* ---------------- files in this chat ---------------- */
const chatFiles = () => Object.values(cur()?.files || {}).sort((a, b) => b.at - a.at);
function renderFilesUI() {
  const fs = chatFiles(), b = $('#filesBadge');
  b.textContent = fs.length; b.classList.toggle('on', fs.length > 0);
  const pop = $('#filesPop');
  if (!fs.length) { pop.innerHTML = '<div class="pop-empty">No files in this chat yet.<br>Attach one, or ask Surge to write one.</div>'; return; }
  pop.innerHTML = fs.map(f => `<div class="pf" data-n="${esc(f.name)}">${badgeEl(f.name, f.kind)}<div class="fc-main"><b>${esc(f.name)}</b><span>${F.fmtSize(f.size || (f.text || '').length)} · version ${f.v || 1}${f.by === 'ai' ? ' · by Surge' : ''}</span></div>
    <div class="fc-btns"><button data-a="dl" class="go" title="Download">Save</button><button data-a="view">View</button><button data-a="rm" title="Remove from chat" aria-label="Remove">${ICON.x.replace('<svg', '<svg style="width:12px;height:12px"')}</button></div></div>`).join('') +
    (fs.length > 1 ? '<div class="pf-foot"><button class="btn sm" data-a="zip" style="width:100%">Download all as .zip</button></div>' : '');
}
$('#filesBtn').onclick = e => { e.stopPropagation(); popClose($('#personaPop')); renderFilesUI(); popToggle($('#filesPop')); };
$('#filesPop').onclick = async e => {
  const b = e.target.closest('button'); if (!b) return; const a = b.dataset.a; const c = cur(); if (!c) return;
  const row = b.closest('.pf'); const f = row && c.files[row.dataset.n];
  if (a === 'dl' && f) downloadStored(f);
  if (a === 'view' && f) { popClose($('#filesPop')); openStoredFile(f); }
  if (a === 'rm' && f) { const was = {...f}; delete c.files[f.name]; mark(c); renderFilesUI(); toast('Removed ' + f.name, {action: 'Undo', onAction: () => { c.files[was.name] = was; mark(c); renderFilesUI(); }}); }
  if (a === 'zip') { try { F.saveBlob((c.title.replace(/[^\w -]/g, '').trim() || 'files') + '.zip', await F.makeZip(await Promise.all(chatFiles().map(async f => ({name: f.name, blob: await F.toBlob(f, getBlob)}))))); } catch { toast('Could not make the zip', {icon: 'alert'}); } }
};
async function downloadStored(f) { try { F.saveBlob(f.name.split('/').pop(), await F.toBlob(f, getBlob)); } catch (e) { toast('Could not download: ' + e.message, {icon: 'alert'}); } }
function openStoredFile(f) { viewFile(f.name, f.text || '', {file: f}); }

/* viewer + diff */
function renderDiff(prev, text) {
  const d = F.lineDiff(prev, text);
  if (!d) return '<div class="view-note">Too large to compare line by line.</div>';
  const keep = new Set(); d.forEach((x, i) => { if (x.t !== ' ') for (let k = Math.max(0, i - 3); k <= Math.min(d.length - 1, i + 3); k++) keep.add(k); });
  if (!d.some(x => x.t !== ' ')) return '<div class="view-note">No changes.</div>';
  let html = '', gap = false;
  d.forEach((x, i) => {
    if (!keep.has(i)) { gap = true; return; }
    if (gap) { html += '<div class="gap">…</div>'; gap = false; }
    html += `<div class="${x.t === '+' ? 'add' : x.t === '-' ? 'del' : ''}">${x.t === ' ' ? ' ' : x.t} ${esc(x.s) || ' '}</div>`;
  });
  return `<div class="diff">${html}</div>`;
}
/* ---------------- file panel (live view of files being written) ---------------- */
const CV = {name: null, live: false, mid: null, closedFor: null, lines: -1};
const EXT_LANG = {js: 'javascript', mjs: 'javascript', ts: 'typescript', py: 'python', html: 'xml', htm: 'xml', svg: 'xml', xml: 'xml', css: 'css', json: 'json', sh: 'bash', md: 'markdown', java: 'java', c: 'c', h: 'c', cpp: 'cpp', cs: 'csharp', go: 'go', rs: 'rust', rb: 'ruby', php: 'php', sql: 'sql', yml: 'yaml', yaml: 'yaml', lua: 'lua', kt: 'kotlin', swift: 'swift', jsx: 'javascript', tsx: 'typescript', ps1: 'powershell', bat: 'dos', ini: 'ini', toml: 'ini'};
function cvOpen() {
  const a = $('#app'), p = $('#canvas');
  if (p._cancelLeave) { p._cancelLeave(); p.classList.remove('cv-out'); p.style.cssText = ''; }
  if (!a.classList.contains('cv-open')) a.classList.add('cv-open');
}
function cvClose() {
  const a = $('#app'), p = $('#canvas');
  if (a.classList.contains('cv-open') && motionOn() && p.offsetWidth) {
    // pin the panel where it is so it can slide away while the chat behind it re-flows once, right now (no per-frame layout)
    const r = p.getBoundingClientRect();
    p.style.cssText = `position:fixed;top:${r.top}px;left:${r.left}px;width:${r.width}px;height:${r.height}px;z-index:58;pointer-events:none`;
    p.classList.add('cv-out'); a.classList.remove('cv-open');
    leave(p, () => { p.classList.remove('cv-out'); p.style.cssText = ''; }, 220);
  } else a.classList.remove('cv-open');
  if (CV.live) CV.closedFor = CV.mid; CV.name = null; CV.live = false;
}
function cvHead(name, status, writing) {
  const b = fileBadge(name); $('#cvBadge').className = 'fi ' + b.cls; $('#cvBadge').textContent = b.label;
  $('#cvName').textContent = name; $('#cvStatus').innerHTML = (writing ? '<i class="dot"></i>' : '') + esc(status);
}
function cvTabs(active) {
  const c = cur(), names = Object.keys(c?.files || {}); if (active && !names.includes(active)) names.push(active);
  const box = $('#cvTabs'); box.hidden = names.length < 2;
  box.innerHTML = names.map(n => `<button data-n="${esc(n)}" class="${n === active ? 'on' : ''}" title="${esc(n)}">${esc(n.split('/').pop())}</button>`).join('');
  box.onclick = e => { const b = e.target.closest('button'); const f = b && cur()?.files?.[b.dataset.n]; if (f && !CV.live) openStoredFile(f); };
}
function codeView(text) {
  const n = lineCount(text) || 1;
  const w = mk('div', 'cv-code'); w.innerHTML = '<pre class="gut"></pre><pre class="src"><code></code></pre>';
  w.firstChild.textContent = Array.from({length: n}, (_, i) => i + 1).join('\n'); w.lastChild.firstChild.textContent = text;
  return w;
}
function cvLive(s, m, force) {
  if (!m || CV.closedFor === m.id) return;
  const open = $('#app').classList.contains('cv-open');
  if (!open && !force && isMobile()) return;          // phones: tap Watch instead of covering the chat
  const body = $('#cvBody'), first = !CV.live || CV.name !== s.name || CV.mid !== m.id;
  CV.live = true; CV.name = s.name; CV.mid = m.id; cvOpen();
  const n = lineCount(s.body);
  cvHead(s.name, (s.kind === 'edit' ? 'Editing' : 'Writing') + ' · ' + n + ' lines', true);
  if (first) { body.innerHTML = ''; body.appendChild(codeView(s.body)); CV.lines = n; cvTabs(s.name); $('#cvTools').innerHTML = ''; return; }
  const atEnd = body.scrollHeight - body.scrollTop - body.clientHeight < 80;
  const code = $('.src code', body), gut = $('.gut', body);
  if (code) code.textContent = s.body;
  if (gut && n !== CV.lines) { gut.textContent = Array.from({length: n || 1}, (_, i) => i + 1).join('\n'); CV.lines = n; }
  if (atEnd) body.scrollTop = body.scrollHeight;
}
function cvShow(name, text, o = {}) {
  CV.live = false; CV.name = name; cvOpen();
  const f = o.file, ext = F.extOf(name), body = $('#cvBody'), tools = $('#cvTools'); tools.innerHTML = '';
  cvHead(name, (f ? F.fmtSize(f.size || text.length) + ' · version ' + (f.v || 1) + ' · ' : '') + lineCount(text).toLocaleString() + ' lines');
  cvTabs(name);
  let showing = o.startDiff ? 'diff' : 'text';
  const draw = () => {
    body.innerHTML = ''; body.scrollTop = 0;
    if (showing === 'diff') body.innerHTML = renderDiff(o.prev || '', text);
    else if (showing === 'md') { const d = mk('div', 'md view-md', md(text)); body.appendChild(d); enhance(d, true); }
    else {
      if (f?.note) body.appendChild(mk('div', 'view-note', esc(f.note)));
      const shown = text.length > 300000 ? text.slice(0, 300000) + '\n\n… (' + (text.length - 300000).toLocaleString() + ' more characters not shown)' : (text || '(No readable text in this file)');
      const cv = codeView(shown); body.appendChild(cv);
      const lang = EXT_LANG[ext], code = $('.src code', cv);
      if (lang && shown.length < 150000) ensureHljs().then(() => { try { if (window.hljs?.getLanguage(lang) && code.isConnected) code.innerHTML = hljs.highlight(code.textContent, {language: lang}).value; } catch {} });
    }
    $$('button[data-t]', tools).forEach(b => b.classList.toggle('on', b.dataset.t === showing));
  };
  const add = (label, fn, t, icon) => { const b = mk('button', '', (icon ? ICON[icon] : '') + label); if (t) b.dataset.t = t; b.onclick = fn; tools.appendChild(b); };
  if (o.prev != null) { add('Code', () => { showing = 'text'; draw(); }, 'text'); add('Changes', () => { showing = 'diff'; draw(); }, 'diff'); }
  if (ext === 'md' || ext === 'markdown') { add('Code', () => { showing = 'text'; draw(); }, 'text'); add('Rendered', () => { showing = 'md'; draw(); }, 'md'); }
  if (/^(html|htm|svg)$/.test(ext)) add('Preview', () => openPreview(ext === 'svg' ? `<body style="margin:0;display:grid;place-items:center;min-height:100vh">${text}</body>` : text), '', 'play');
  add('Copy', () => { copy(text); toast('Copied', {icon: 'check'}); }, '', 'copy');
  add('Download', async () => { try { F.saveBlob(name.split('/').pop(), f ? await F.toBlob(f, getBlob) : await F.toBlob({name, text})); } catch (e) { toast('Could not download: ' + e.message, {icon: 'alert'}); } }, '', 'dl');
  draw();
}
$('#cvClose').onclick = cvClose;
function viewFile(name, text, o = {}) {
  return cvShow(name, text, o);
}
function viewFileOverlay(name, text, o = {}) {
  const f = o.file, ext = F.extOf(name);
  $('#viewTitle').textContent = name;
  const body = $('#viewBody'), tools = $('#viewTools'); tools.innerHTML = '';
  let showing = o.startDiff ? 'diff' : 'text';
  const draw = () => {
    body.innerHTML = '';
    if (showing === 'diff') body.innerHTML = renderDiff(o.prev || '', text);
    else if (showing === 'md') { const d = mk('div', 'md view-md', md(text)); body.appendChild(d); enhance(d, true); }
    else {
      if (f?.note) body.appendChild(mk('div', 'view-note', esc(f.note)));
      const pre = mk('pre'); pre.textContent = text.length > 300000 ? text.slice(0, 300000) + '\n\n… (' + (text.length - 300000).toLocaleString() + ' more characters not shown)' : (text || '(No readable text in this file)'); body.appendChild(pre);
    }
    $$('button[data-t]', tools).forEach(b => b.classList.toggle('on', b.dataset.t === showing));
  };
  const add = (label, fn, t) => { const b = mk('button', '', label); if (t) b.dataset.t = t; b.onclick = fn; tools.appendChild(b); };
  if (o.prev != null) { add('Text', () => { showing = 'text'; draw(); }, 'text'); add('Changes', () => { showing = 'diff'; draw(); }, 'diff'); }
  if (ext === 'md' || ext === 'markdown') add('Rendered', () => { showing = 'md'; draw(); }, 'md');
  if (/^(html|htm|svg)$/.test(ext)) add('Preview', () => openPreview(ext === 'svg' ? `<body style="margin:0;display:grid;place-items:center;min-height:100vh">${text}</body>` : text));
  add('Copy', () => { copy(text); toast('Copied'); });
  add('Download', async () => { try { F.saveBlob(name.split('/').pop(), f ? await F.toBlob(f, getBlob) : await F.toBlob({name, text})); } catch (e) { toast('Could not download: ' + e.message, {icon: 'alert'}); } });
  draw(); openOverlay('viewOverlay');
}

/* ---------------- model palette ---------------- */
let palFilter = 'all', palIdx = 0, palItems = [];
function openModels() {
  $('#modelSearch').value = ''; palFilter = 'all';
  $$('#modelFilters button').forEach(b => b.classList.toggle('on', b.dataset.f === 'all'));
  renderPalette(true); const pl = $('#modelList'); pl.classList.remove('enter'); void pl.offsetWidth; pl.classList.add('enter'); setTimeout(() => pl.classList.remove('enter'), 700); openOverlay('modelOverlay'); setTimeout(() => $('#modelSearch').focus(), 30);
}
function renderPalette(resetIdx) {
  const q = $('#modelSearch').value.trim().toLowerCase(), curM = activeModel();
  palItems = models.filter(m => {
    if (q && !(m.id.toLowerCase().includes(q) || pretty(m.id).toLowerCase().includes(q) || maker(m).toLowerCase().includes(q))) return false;
    if (palFilter === 'fav') return S.favs.includes(m.id);
    if (palFilter === 'vision') return isVision(m.id);
    if (palFilter === 'reason') return isReason(m.id);
    if (palFilter === 'web') return isWeb(m.id);
    return true;
  });
  palItems.sort((a, b) => S.favs.includes(b.id) - S.favs.includes(a.id));
  if (resetIdx) palIdx = Math.max(0, palItems.findIndex(m => m.id === curM));
  palIdx = Math.max(0, Math.min(palIdx, palItems.length - 1));
  if (!palItems.length) { $('#modelList').innerHTML = `<div class="pal-empty">${palFilter === 'fav' ? 'Star a model to add it here.' : 'No models match.'}</div>`; return; }
  let html = '', last = '';
  palItems.forEach((m, i) => {
    const g = S.favs.includes(m.id) ? 'Favorites' : maker(m);
    if (g !== last) { html += `<div class="pal-group">${esc(g)}</div>`; last = g; }
    const ctx = m.context_window ? fmtK(m.context_window) + ' context' : '';
    html += `<div class="mi${m.id === curM ? ' sel' : ''}${i === palIdx ? ' kb' : ''}" data-i="${i}">
      <span class="mic">${esc(maker(m).slice(0, 2))}</span>
      <span class="mt"><b>${esc(pretty(m.id))}</b><small>${esc(m.id)}${ctx ? ' · ' + ctx : ''}</small></span>
      ${Net.cooling(m.id) ? '<span class="busy">At limit</span>' : ''}<span class="tags">${tagsFor(m.id)}</span>
      <button class="star${S.favs.includes(m.id) ? ' on' : ''}" data-star="${esc(m.id)}" title="Favorite" aria-label="Favorite">${ICON.star}</button></div>`;
  });
  $('#modelList').innerHTML = html; $('.mi.kb')?.scrollIntoView({block: 'nearest'});
}
function chooseModel(id) {
  S.model = id; const c = cur(); if (c) { c.model = id; mark(c); }
  save(); renderModelBtn(); renderGauge(); renderBanner(); closeOverlay('modelOverlay'); toast('Now using ' + pretty(id), {icon: 'bolt'}); input.focus();
}
$('#modelBtn').onclick = openModels;
$('#modelSearch').oninput = () => { palIdx = 0; renderPalette(); };
$('#modelSearch').onkeydown = e => {
  if (e.key === 'ArrowDown') { e.preventDefault(); palIdx = Math.min(palItems.length - 1, palIdx + 1); renderPalette(); }
  if (e.key === 'ArrowUp') { e.preventDefault(); palIdx = Math.max(0, palIdx - 1); renderPalette(); }
  if (e.key === 'Enter' && palItems[palIdx]) chooseModel(palItems[palIdx].id);
};
$('#modelFilters').onclick = e => { const b = e.target.closest('button'); if (!b) return; palFilter = b.dataset.f; $$('#modelFilters button').forEach(x => x.classList.toggle('on', x === b)); palIdx = 0; renderPalette(); };
$('#modelList').onclick = e => {
  const s = e.target.closest('[data-star]');
  if (s) { const id = s.dataset.star; S.favs = S.favs.includes(id) ? S.favs.filter(x => x !== id) : [...S.favs, id]; save(); renderPalette(); return; }
  const row = e.target.closest('.mi'); if (row) chooseModel(palItems[+row.dataset.i].id);
};
async function loadModels() {
  try {
    if (!Net.ready) throw Object.assign(new Error('none'), {none: true});
    const {res} = await Net.request('/models', {}, {timeout: 12000});
    rawModels = (await res.json()).data || [];
    DB.put('kv', 'models', rawModels);
  } catch (e) {
    if (!rawModels.length) rawModels = [];
    if (!e.none && !models.length) toast(e.status === 401 ? 'That Groq key was rejected' : "Couldn't load the model list. Using defaults.", {icon: 'alert', action: e.status === 401 ? 'Settings' : undefined, onAction: () => openSettings('conn'), ms: 5000});
  }
  setModels();
}
function setModels() {
  models = rawModels.length ? rawModels.filter(m => m.active !== false && !HIDDEN.test(m.id)) : FALLBACK_MODELS.map(id => ({id}));
  models.sort((a, b) => maker(a).localeCompare(maker(b)) || a.id.localeCompare(b.id));
  if (!S.model || !modelExists(S.model)) S.model = pickDefault();
  chats.forEach(c => { if (!c.model || !modelExists(c.model)) c.model = S.model; });
  save(); renderModelBtn(); if (!cur()?.messages.length) renderThread();
}

/* ---------------- overlays ---------------- */
/* Plays the ".leaving" exit animation on el, then runs done(). Instant when animations are off.
   Only transform + opacity are animated, so it stays smooth on weak computers. */
function leave(el, done, ms = 200) {
  if (el.classList.contains('leaving')) return;
  if (!motionOn() || !el.isConnected) { done(); return; }
  el.classList.add('leaving');
  let over = false;
  const end = () => { if (over) return; over = true; clearTimeout(tm); el.removeEventListener('animationend', onEnd); el._cancelLeave = null; el.classList.remove('leaving'); done(); };
  const onEnd = e => { if (e.target === el) end(); };
  const tm = setTimeout(end, ms + 100);
  el.addEventListener('animationend', onEnd);
  el._cancelLeave = () => { over = true; clearTimeout(tm); el.removeEventListener('animationend', onEnd); el._cancelLeave = null; el.classList.remove('leaving'); };
}
const unleave = el => el._cancelLeave?.();
function popOpen(p) { unleave(p); p.classList.add('open'); }
function popClose(p) { if (p.classList.contains('open')) leave(p, () => p.classList.remove('open'), 160); }
const popIsOpen = p => p.classList.contains('open') && !p.classList.contains('leaving');
function popToggle(p) { popIsOpen(p) ? popClose(p) : popOpen(p); }
function closePops() { popClose($('#personaPop')); popClose($('#filesPop')); }

function openOverlay(id) { const o = $('#' + id); unleave(o); o.classList.add('open'); if (isMobile()) closeSide(); }
function closeOverlay(id) {
  const o = $('#' + id); if (!o.classList.contains('open') || o.classList.contains('leaving')) return;
  leave(o, () => { o.classList.remove('open'); if (id === 'previewOverlay') $('#previewFrame').srcdoc = ''; });
  if (id === 'settingsOverlay') revertLook();
}
// leaving Settings without saving: put back whatever the saved look is
function revertLook() { const th = S.theme; applyLook({...S, theme: ''}); if (th && th !== document.documentElement.dataset.theme) switchTheme(th); }
$$('.overlay').forEach(o => o.addEventListener('mousedown', e => { if (e.target === o) closeOverlay(o.id); }));
document.addEventListener('click', e => {
  if (e.target.closest('[data-close-overlay]')) closeOverlay(e.target.closest('.overlay').id);
  if (e.target.closest('[data-close-side]')) closeSide();
  if (!e.target.closest('.pop-wrap')) closePops();
});

/* ---------------- settings ---------------- */
let draft = null;
const segSet = (id, v) => { $$('#' + id + ' button').forEach(b => b.classList.toggle('on', b.dataset.v === String(v))); syncInds(); };
// sliding underline for Settings tabs and sliding highlight for the Light/Dark/Small/Medium selectors
function syncInds() {
  $$('#settingsOverlay .seg, #setTabs').forEach(box => {
    let th = box.querySelector(':scope>.thumb');
    if (!box.offsetWidth) { if (th) th._hid = true; return; }
    const on = box.querySelector(':scope>button.on'); if (!on) return;
    if (!th) { th = document.createElement('i'); th.className = 'thumb'; th._hid = true; box.prepend(th); }
    const tabs = box.id === 'setTabs', instant = th._hid; th._hid = false;
    if (instant) th.style.transition = 'none';
    th.style.width = on.offsetWidth + 'px'; if (!tabs) th.style.height = on.offsetHeight + 'px';
    th.style.transform = `translate(${on.offsetLeft}px,${tabs ? 0 : on.offsetTop}px)`;
    if (instant) { void th.offsetWidth; th.style.transition = ''; }
  });
}
addEventListener('resize', syncInds);
function openSettings(tabName = 'general') {
  draft = JSON.parse(JSON.stringify(S));
  renderConn();
  $('#sKey').value = draft.key; $('#sKey').type = 'password'; $('#showKey').textContent = 'Show';
  $('#sSys').value = draft.system; $('#sTemp').value = draft.temp; $('#tVal').textContent = draft.temp; fillRange($('#sTemp'));
  $('#sMax').value = draft.max; $('#sFile').value = draft.fileBudget;
  $('#sTitle').checked = draft.autoTitle; $('#sEnter').checked = draft.enterSends; $('#sFallback').checked = draft.autoFallback;
  segSet('sEffort', draft.effort); segSet('sTheme', document.documentElement.dataset.theme); segSet('sSize', draft.size); segSet('sPerf', draft.perf); $('#sAnim').checked = motionIs(draft.anim);
  $$('#sAccent button').forEach(b => b.classList.toggle('on', b.dataset.v === draft.accent));
  renderMemory(); renderStore();
  $('#testList').innerHTML = '<p class="note first">Checks every way Surge can reach an AI and how fast each one answers.</p>';
  const note = $('#animNote'); if (note) note.hidden = !osReduce();
  tab(tabName, true); openOverlay('settingsOverlay'); requestAnimationFrame(syncInds);
}
function renderConn() {
  const shared = Net.shared, own = !shared || draft.useOwnKey;
  $$('#sConn button').forEach(b => b.classList.toggle('on', (b.dataset.v === 'own') === own));
  $('#sConn [data-v=shared]').disabled = !shared;
  $('#sharedName').textContent = Net.hasProxy() ? 'Surge Cloud' : 'Built-in';
  $('#sharedDesc').textContent = Net.hasProxy() ? 'A shared server holds the key. Nothing to set up.' : 'Already set up. Nothing to paste.';
  $('#keyField').style.display = own ? '' : 'none';
  $('#connNote').textContent = !shared ? 'This copy has no built-in connection, so a key is needed.' : own ? 'Uses the key you paste below instead of the built-in one.' : 'Surge is connected and ready. No key needed.';
}
$('#sConn').onclick = e => { const b = e.target.closest('button'); if (!b || b.disabled) return; draft.useOwnKey = b.dataset.v === 'own'; renderConn(); };
// Settings tabs: the new pane slides in from the side you're heading to, the old one slides out the other way,
// and the window glides to its new height instead of jumping.
function tab(name, animate) {
  setTimeout(syncInds, 0);
  const btns = $$('#setTabs button'), panes = $$('.tab-pane'), sheet = $('#settingsOverlay .sheet'), body = sheet.querySelector('.sheet-body');
  const oldPane = panes.find(p => p.classList.contains('on')), newPane = panes.find(p => p.dataset.pane === name);
  const go = animate && motionOn() && oldPane && oldPane !== newPane && sheet.offsetHeight;
  const idx = n => btns.findIndex(b => b.dataset.tab === n), dir = go && idx(name) < idx(oldPane.dataset.pane) ? -1 : 1;
  const h0 = go ? sheet.offsetHeight : 0;
  panes.forEach(p => { clearTimeout(p._outT); p.classList.remove('out', 'swap'); p.style.cssText = ''; });
  if (go) {   // keep the old pane on screen, pinned where it was, just long enough to slide away
    Object.assign(oldPane.style, {top: oldPane.offsetTop + 'px', left: oldPane.offsetLeft + 'px', width: oldPane.offsetWidth + 'px'});
    oldPane.style.setProperty('--dir', dir); oldPane.classList.add('out');
    oldPane._outT = setTimeout(() => { oldPane.classList.remove('out'); oldPane.style.cssText = ''; }, 180);
  }
  btns.forEach(b => b.classList.toggle('on', b.dataset.tab === name));
  panes.forEach(p => p.classList.toggle('on', p === newPane));
  if (animate && motionOn()) { newPane.style.setProperty('--dir', dir); void newPane.offsetWidth; newPane.classList.add('swap'); }
  if (go) {
    body.scrollTop = 0;
    sheet._hAnim?.cancel();
    const h1 = sheet.offsetHeight;
    if (Math.abs(h1 - h0) > 2) { sheet._hAnim = sheet.animate({height: [h0 + 'px', h1 + 'px']}, {duration: isLite() ? 220 : 320, easing: 'cubic-bezier(.2,.8,.2,1)'}); sheet._hAnim.onfinish = sheet._hAnim.oncancel = () => { sheet._hAnim = null; }; }
  }
}
$('#setTabs').onclick = e => { const b = e.target.closest('button'); if (b) tab(b.dataset.tab, true); };
$('#openSettings').onclick = () => openSettings();
$('#sTemp').oninput = e => { $('#tVal').textContent = (+e.target.value).toFixed(2).replace(/0$/, ''); fillRange(e.target); };
// custom slider: the filled part of the track follows the value
function fillRange(el) { const p = (el.value - el.min) / (el.max - el.min) * 100; el.style.setProperty('--p', p + '%'); }
// custom number boxes: − value + buttons (hold to repeat) instead of the browser's tiny arrows
$$('.field input[type=number]').forEach(inp => {
  const wrap = mk('div', 'num'), minus = mk('button', 'num-b', '<svg viewBox="0 0 24 24"><path d="M6 12h12"/></svg>'), plus = mk('button', 'num-b', '<svg viewBox="0 0 24 24"><path d="M12 6v12M6 12h12"/></svg>');
  minus.type = plus.type = 'button'; minus.setAttribute('aria-label', 'Less'); plus.setAttribute('aria-label', 'More'); minus.tabIndex = plus.tabIndex = -1;
  inp.replaceWith(wrap); wrap.append(minus, inp, plus);
  const step = d => { const before = inp.value; d > 0 ? inp.stepUp() : inp.stepDown(); if (inp.value !== before) { inp.dispatchEvent(new Event('input', {bubbles: true})); if (motionOn()) { inp.classList.remove('bump'); void inp.offsetWidth; inp.classList.add('bump'); } } };
  [[minus, -1], [plus, 1]].forEach(([btn, d]) => {
    let t1 = 0, t2 = 0; const stop = () => { clearTimeout(t1); clearInterval(t2); };
    btn.addEventListener('pointerdown', e => { if (e.button) return; e.preventDefault(); step(d); t1 = setTimeout(() => { t2 = setInterval(() => step(d), 70); }, 380); });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => btn.addEventListener(ev, stop));
    btn.addEventListener('click', e => { if (e.detail === 0) step(d); });   // keyboard
  });
});
$('#showKey').onclick = () => { const k = $('#sKey'); k.type = k.type === 'password' ? 'text' : 'password'; $('#showKey').textContent = k.type === 'password' ? 'Show' : 'Hide'; };
$('#sEffort').onclick = e => { const b = e.target.closest('button'); if (b) { draft.effort = b.dataset.v; segSet('sEffort', draft.effort); } };
$('#sTheme').onclick = e => { const b = e.target.closest('button'); if (b) { draft.theme = b.dataset.v; segSet('sTheme', draft.theme); switchTheme(draft.theme, b); } };
$('#sSize').onclick = e => { const b = e.target.closest('button'); if (b) { draft.size = b.dataset.v; segSet('sSize', draft.size); applyLook(draft); } };
$('#sAnim').onchange = e => { draft.anim = e.target.checked; applyLook(draft); };
$('#sPerf').onclick = e => { const b = e.target.closest('button'); if (b) { draft.perf = b.dataset.v; segSet('sPerf', draft.perf); applyLook(draft); } };
$('#sAccent').onclick = e => { const b = e.target.closest('button'); if (b) { draft.accent = b.dataset.v; $$('#sAccent button').forEach(x => x.classList.toggle('on', x === b)); applyLook(draft); } };
$('#saveSettings').onclick = () => {
  const keyChanged = $('#sKey').value.trim() !== S.key || draft.useOwnKey !== S.useOwnKey;
  Object.assign(draft, {key: $('#sKey').value.trim(), system: $('#sSys').value, temp: +$('#sTemp').value, max: Math.min(8192, Math.max(256, +$('#sMax').value || 4096)),
    fileBudget: Math.min(16000, Math.max(1000, +$('#sFile').value || 4000)), autoTitle: $('#sTitle').checked, enterSends: $('#sEnter').checked, autoFallback: $('#sFallback').checked});
  S = draft; Net.setUser(S.useOwnKey, S.key); save(true); applyLook(S); saveLook();
  closeOverlay('settingsOverlay');
  toast('Settings saved', {icon: 'check'});
  renderGauge(); renderBanner(); if (!cur()?.messages.length) renderThread();
  if (keyChanged) { loadModels(); Net.pollServer(); }
};
$('#runTest').onclick = async () => {
  const list = $('#testList'); list.innerHTML = '<p class="note first">Checking…</p>';
  Net.setUser($('#sKey').value && draft.useOwnKey ? true : false, $('#sKey').value);
  const res = await Net.test(); Net.setUser(S.useOwnKey, S.key);
  list.innerHTML = res.length ? res.map(r => `<div class="test-row ${r.ok ? 'ok' : 'no'}"><i></i><span>${esc(r.route.label)}</span><small>${r.ok ? r.ms + ' ms' : esc(r.status === 401 ? 'Key rejected' : r.msg || 'Failed')}</small></div>`).join('') : '<p class="note first">No connection set up. Add a key first.</p>';
};
function renderMemory() {
  $('#memList').innerHTML = memories.length ? memories.map(m => `<div class="mem"><span>${esc(m.text)}</span><button data-id="${m.id}" title="Forget this" aria-label="Forget">${ICON.x.replace('<svg', '<svg style="width:14px;height:14px"')}</button></div>`).join('') : '<p class="note">Nothing yet.</p>';
}
$('#memList').onclick = e => { const b = e.target.closest('button'); if (!b) return; memories = memories.filter(m => m.id !== b.dataset.id); DB.put('kv', 'memory', memories); const row = b.closest('.mem'); leave(row, renderMemory, 220); };
$('#memAdd').onclick = () => { const v = $('#memNew').value.trim(); if (!v) return; memories.push({id: uid(), text: v.slice(0, 300), at: Date.now()}); DB.put('kv', 'memory', memories); $('#memNew').value = ''; renderMemory(); $('#memList .mem:last-child')?.classList.add('fresh'); };
$('#memNew').onkeydown = e => { if (e.key === 'Enter') $('#memAdd').click(); };
async function renderStore() {
  const est = await DB.estimate(); const el = $('#storeInfo');
  if (!est?.quota) { el.innerHTML = DB.ok ? '' : '<span>Saving to a small fallback store. Your browser may be in private mode.</span>'; return; }
  const p = est.usage / est.quota, persisted = await navigator.storage?.persisted?.();
  el.innerHTML = `<span>Using ${F.fmtSize(est.usage)} of about ${F.fmtSize(est.quota)} on this computer${persisted ? '. Protected from automatic cleanup.' : '.'}</span><div class="bar"><i style="width:${Math.max(1, p * 100)}%"></i></div>`;
}

/* backup / restore */
async function exportAll() {
  toast('Preparing backup…');
  const blobs = {};
  for (const c of chats) for (const id of chatBlobIds(c)) { if (blobs[id]) continue; const b = await getBlob(id); if (b) blobs[id] = {type: b.type, data: await blobToDataURL(b)}; }
  const out = {app: 'surge', version: 3, exported: new Date().toISOString(), chats: chats.map(c => { const o = {...c}; for (const k in o) if (k[0] === '_') delete o[k]; return o; }), blobs, memories};
  download(`surge-backup-${todayKey()}.json`, JSON.stringify(out), 'application/json');
}
$('#exportAll').onclick = exportAll;
$('#importAll').onclick = () => $('#importIn').click();
$('#importIn').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const j = JSON.parse(await f.text()); const list = Array.isArray(j) ? j : j.chats;
    if (!Array.isArray(list)) throw 0;
    for (const [id, v] of Object.entries(j.blobs || {})) await DB.put('blobs', id, dataURLToBlob(v.data));
    let n = 0;
    for (const c of list) { if (c?.id && Array.isArray(c.messages) && !chats.find(x => x.id === c.id)) { normalize(c); await fixLegacyImages(c); chats.push(c); dirty.add(c.id); n++; } }
    (j.memories || []).forEach(m => { if (m?.text && !memories.some(x => x.text === m.text)) memories.push({id: uid(), text: m.text, at: m.at || Date.now()}); }); DB.put('kv', 'memory', memories);
    save(true); renderList(); toast(`Restored ${n} chat${n === 1 ? '' : 's'}`, {icon: 'check'});
  } catch { toast("That file isn't a Surge backup", {icon: 'alert'}); }
};
$('#clearAll').onclick = async () => {
  if (!confirm('Delete every chat, file and image? This cannot be undone.')) return;
  live?.controller.abort(); chats = []; currentId = null; dirty.clear(); drafts = {};
  await DB.clear('chats'); await DB.clear('blobs'); urlCache.clear(); save(true); renderAll(); closeOverlay('settingsOverlay'); toast('All chats deleted');
};

/* ---------------- misc buttons ---------------- */
$('#exportBtn').onclick = () => {
  const c = cur(); if (!c?.messages.length) return toast('Nothing to export yet');
  const out = `# ${c.title}\n\n` + c.messages.filter(m => !m.error).map(m => m.role === 'user'
    ? `### You\n\n${m.content}${(m.images || []).length ? `\n\n_(${m.images.length} image attached)_` : ''}${(m.attach || []).length ? `\n\n_Attached: ${m.attach.map(a => a.name).join(', ')}_` : ''}`
    : `### Surge · ${pretty(m.model || '')}\n\n${splitThink(m.content).body}`).join('\n\n---\n\n');
  download((c.title.replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-') || 'chat') + '.md', out, 'text/markdown');
};
function switchTheme(theme, from) {
  const r = document.documentElement; if (r.dataset.theme === theme) return;
  const apply = () => { r.dataset.theme = theme; setThemeIcon(theme); };
  if (!motionOn()) return apply();
  if (document.startViewTransition) {
    // The new theme washes out from the button in a soft-edged circle while the old one dims behind it.
    // Strong computers get the feathered edge (a mask); slow ones get a crisp circle (cheaper), both on the GPU snapshot.
    const soft = !isLite() && CSS.registerProperty !== undefined && CSS.supports('mask-image', 'radial-gradient(#000,#0000)');
    const bb = from?.getBoundingClientRect(), x = bb ? bb.left + bb.width / 2 : innerWidth / 2, y = bb ? bb.top + bb.height / 2 : innerHeight / 2;
    const feather = 90, rad = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) + (soft ? feather : 0);
    const dur = isLite() ? 480 : 760, ease = 'cubic-bezier(.65,0,.25,1)';
    r.style.setProperty('--vt-x', x + 'px'); r.style.setProperty('--vt-y', y + 'px');
    r.classList.add('vt-theme', soft ? 'vt-soft' : 'vt-hard');
    const t = document.startViewTransition(apply);
    t.ready.then(() => {
      if (soft) r.animate({'--vt-r': ['0px', rad + 'px']}, {duration: dur, easing: ease, pseudoElement: '::view-transition-new(root)', fill: 'both'});
      else r.animate({clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${rad}px at ${x}px ${y}px)`]}, {duration: dur, easing: ease, pseudoElement: '::view-transition-new(root)', fill: 'both'});
      r.animate({opacity: [1, .6]}, {duration: dur, easing: ease, pseudoElement: '::view-transition-old(root)', fill: 'both'});
    }).catch(() => {});
    t.finished.catch(() => {}).finally(() => r.classList.remove('vt-theme', 'vt-soft', 'vt-hard'));
  } else { r.classList.add('theme-fade'); apply(); setTimeout(() => r.classList.remove('theme-fade'), 450); }
}
$('#themeBtn').onclick = e => { S.theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; switchTheme(S.theme, e.currentTarget); saveLook(); save(); };
$('#keysBtn').onclick = () => openOverlay('keysOverlay');
$('#newChat').onclick = () => { stashDraft(); currentId = null; save(); renderAll(); closeSide(); input.value = drafts.new || ''; inputChanged(); input.focus(); };
let searchTimer = 0; $('#search').oninput = () => { clearTimeout(searchTimer); searchTimer = setTimeout(renderList, 120); };
const isMobile = () => matchMedia('(max-width:860px)').matches;
function closeSide() { $('#app').classList.remove('side-open'); }
$('#toggleSide').onclick = () => {
  const a = $('#app'), side = $('#side');
  if (isMobile()) { a.classList.toggle('side-open'); return; }
  const hide = !a.classList.contains('side-hidden');
  if (side._cancelLeave) { side._cancelLeave(); side.classList.remove('side-out'); side.style.cssText = ''; }
  if (hide && motionOn()) {
    const r = side.getBoundingClientRect();
    side.style.cssText = `position:fixed;top:${r.top}px;left:${r.left}px;width:${r.width}px;height:${r.height}px;z-index:40;display:flex;pointer-events:none`;
    side.classList.add('side-out'); a.classList.add('side-hidden');
    leave(side, () => { side.classList.remove('side-out'); side.style.cssText = ''; }, 200);
  } else {
    a.classList.toggle('side-hidden', hide);
    if (!hide && motionOn()) { side.classList.add('side-in'); setTimeout(() => side.classList.remove('side-in'), 420); }
  }
  S.sideHidden = hide; save();
};

/* ---------------- keyboard ---------------- */
document.addEventListener('keydown', e => {
  const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
  const typing = /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName);
  if (e.key === 'Escape') {
    const open = $$('.overlay.open:not(.leaving)');
    if (open.length) { closeOverlay(open[open.length - 1].id); return; }
    const lb = $('.lightbox:not(.leaving)'); if (lb) { lb.click(); return; }
    if (popIsOpen($('#personaPop')) || popIsOpen($('#filesPop'))) { closePops(); return; }
    if ($('#app').classList.contains('cv-open') && !live) { cvClose(); return; }
    if (live) { live.controller.abort(); return; }
    if ($('#app').classList.contains('cv-open')) { cvClose(); return; }
    if ($('#app').classList.contains('side-open')) closeSide();
    return;
  }
  if (mod && k === 'k') { e.preventDefault(); if ($('#app').classList.contains('side-hidden')) $('#toggleSide').click(); if (isMobile()) $('#app').classList.add('side-open'); $('#search').focus(); $('#search').select(); }
  else if (mod && e.shiftKey && k === 'o') { e.preventDefault(); $('#newChat').click(); }
  else if (mod && k === 'm') { e.preventDefault(); openModels(); }
  else if (mod && k === 'b') { e.preventDefault(); $('#toggleSide').click(); }
  else if (mod && k === 'u') { e.preventDefault(); $('#fileIn').click(); }
  else if (mod && k === '/') { e.preventDefault(); openOverlay('keysOverlay'); }
  else if (e.key === '/' && !typing && !$$('.overlay.open').length) { e.preventDefault(); input.focus(); }
});

/* ---------------- boot ---------------- */
function renderAll() { if (CV.name && !CV.live) { const f = cur()?.files?.[CV.name]; if (!f) cvClose(); } renderList(); renderTitle(); renderModelBtn(); renderPersona(); renderThread(); inputChanged(); renderFilesUI(); renderGauge(); renderBanner(); }
async function boot() {
  await DB.open();
  const kv = k => DB.get('kv', k);
  const [st, cu, us, mem, dr, cm] = await Promise.all([kv('settings'), kv('current'), kv('usage'), kv('memory'), kv('drafts'), kv('models')]);
  S = {...DEFAULTS, ...(st || {})};
  if (!S.theme) S.theme = document.documentElement.dataset.theme;
  if (!st) { try { const o = JSON.parse(localStorage.getItem('surge2.settings') || 'null'); if (o) S = {...S, ...Object.fromEntries(['key', 'useOwnKey', 'system', 'temp', 'effort', 'favs', 'accent', 'size', 'enterSends', 'autoTitle'].filter(k => o[k] !== undefined).map(k => [k, o[k]]))}; } catch {} }
  const BUILTIN = String(CFG.apiKey || '').trim(); if (BUILTIN && S.key === BUILTIN) S.key = '';
  if (S.fileBudget === 8000 || S.fileBudget > 16000) S.fileBudget = 4000;
  S.max = Math.min(8192, Math.max(256, +S.max || 4096));
  if (S.lookV !== 2) { S.accent = 'mono'; S.lookV = 2; saveLook(); }
  if (!['mono', 'bolt', 'ember', 'grass', 'plasma', 'rose'].includes(S.accent)) S.accent = 'mono';
  memories = Array.isArray(mem) ? mem : []; drafts = dr && typeof dr === 'object' ? dr : {};
  usageToday = us && us.day === todayKey() ? us : {day: todayKey(), tok: 0, req: 0};
  chats = (await DB.all('chats')).map(r => normalize(r[1]));
  await migrateOld();
  currentId = chats.find(c => c.id === cu) ? cu : null;
  Net.setUser(S.useOwnKey, S.key);
  if (Array.isArray(cm) && cm.length) rawModels = cm;
  applyLook(); saveLook();
  if (S.sideHidden && !isMobile()) $('#app').classList.add('side-hidden');
  setModels(); renderAll();
  input.value = drafts[currentId || 'new'] || ''; inputChanged();
  if (!isMobile()) input.focus();
  DB.persist(); loadModels(); Net.pollServer().then(renderGauge);
  setInterval(() => { if (!live && !document.querySelector('.ci input') && !document.hidden) renderList(); }, 60000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { stashDraft(); flush(); } else { renderBanner(); if (Net.hasProxy()) Net.pollServer(); } });
  window.addEventListener('pagehide', () => { stashDraft(); if (live) mark(cur()); flush(); });
  window.__surge = {get chats() { return chats; }, get S() { return S; }, Net, F};
}
boot();
/* tap ripple on buttons and cards */
const RIPPLE = '.btn,.new-chat,.starter,.data-card,.conn-cards button,.foot-btn,.model-btn,.tool,.send,.seg button,.tabs button,.fc-btns button,.cv-tools button,.pal-filters button,.pop>button,.ci,.mi,.gauge';
document.addEventListener('pointerdown', e => {
  if (e.button !== 0 || !motionOn()) return;
  const el = e.target.closest?.(RIPPLE); if (!el || el.disabled || e.target.closest('input,textarea')) return;
  if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
  const r = el.getBoundingClientRect(), d = Math.hypot(Math.max(e.clientX - r.left, r.right - e.clientX), Math.max(e.clientY - r.top, r.bottom - e.clientY)) * 2;
  const box = document.createElement('span'); box.className = 'ripple-box'; const dot = document.createElement('i');
  dot.style.cssText = `left:${e.clientX - r.left}px;top:${e.clientY - r.top}px;width:${d}px;height:${d}px`;
  box.appendChild(dot); el.appendChild(box); setTimeout(() => box.remove(), 600);
}, {passive: true});
/* cursor spotlight on cards (strong computers only; slow ones keep a static glow) */
let spotRaf = 0;
document.addEventListener('pointermove', e => {
  if (spotRaf || !motionOn() || isLite()) return;
  const c = e.target.closest?.('.starter,.data-card,.conn-cards button'); if (!c) return;
  spotRaf = requestAnimationFrame(() => { spotRaf = 0; const r = c.getBoundingClientRect(); c.style.setProperty('--mx', (e.clientX - r.left) + 'px'); c.style.setProperty('--my', (e.clientY - r.top) + 'px'); });
}, {passive: true});
})();
