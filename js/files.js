/* Surge files — read any file, let the AI create/edit files, write docx/xlsx/zip */
(() => {
'use strict';
const TEXT_EXT = new Set(('txt md markdown mdx csv tsv json jsonl ndjson xml html htm xhtml css scss sass less js mjs cjs jsx ts tsx py pyw ipynb rb php java c h cpp cc cxx hpp cs go rs swift kt kts lua pl pm r sql sh bash zsh fish bat cmd ps1 yml yaml toml ini cfg conf env log tex bib srt vtt svg gradle makefile mk dockerfile gitignore editorconfig vue svelte astro dart scala ex exs erl hs clj cljs lisp el asm s vb vba bas pas f90 m mm gd glsl hlsl wgsl proto graphql gql tf hcl nix cmake properties plist rss atom ics vcf diff patch lock'
  ).split(' '));
const IMG_EXT = new Set('png jpg jpeg gif webp bmp avif heic'.split(' '));
const AUDIO_EXT = new Set('mp3 wav m4a ogg oga opus flac webm mp4 mpeg mpga aac'.split(' '));
const MAX_CHARS = 1500000;
const extOf = n => { const m = /\.([A-Za-z0-9]+)$/.exec(n || ''); return m ? m[1].toLowerCase() : ''; };
const est = s => Math.ceil((s || '').length / 3.5);
const scriptCache = {};
function loadScript(src) {
  return scriptCache[src] ||= new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => { delete scriptCache[src]; rej(new Error('Could not load ' + src)); };
    document.head.appendChild(s);
  });
}
const loadZip = () => window.JSZip ? Promise.resolve() : loadScript('vendor/jszip.min.js');

const MIME = {html: 'text/html', htm: 'text/html', css: 'text/css', js: 'text/javascript', json: 'application/json', csv: 'text/csv', md: 'text/markdown',
  svg: 'image/svg+xml', xml: 'application/xml', pdf: 'application/pdf', zip: 'application/zip',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'};
const mimeOf = n => MIME[extOf(n)] || 'text/plain';

/* ---------------- reading ---------------- */
async function sniffText(file) {
  const buf = new Uint8Array(await file.slice(0, 8192).arrayBuffer());
  if (!buf.length) return true;
  let nul = 0; for (const b of buf) if (b === 0) nul++;
  if (nul) return false;
  let end = buf.length; while (end > 0 && (buf[end - 1] & 0xC0) === 0x80) end--; if (end > 0 && buf[end - 1] >= 0xC0) end--;
  try { new TextDecoder('utf-8', {fatal: true}).decode(buf.subarray(0, end)); return true; } catch { return false; }
}
async function readText(file) {
  const slice = file.size > 8e6 ? file.slice(0, 8e6) : file;
  let t = await slice.text();
  let note = file.size > 8e6 ? 'Only the first 8 MB were read.' : '';
  if (t.length > MAX_CHARS) { t = t.slice(0, MAX_CHARS); note = 'Only the first ' + MAX_CHARS.toLocaleString() + ' characters were read.'; }
  return {text: t.replace(/\r\n?/g, '\n'), note};
}
const textOf = el => el ? el.textContent : '';
function xml(s) { return new DOMParser().parseFromString(s, 'application/xml'); }
const strip = s => s.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&');

async function readPdf(file, on) {
  await loadScript('vendor/pdfjs/pdf.min.js');
  pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdfjs/pdf.worker.min.js';
  const pdf = await pdfjsLib.getDocument({data: new Uint8Array(await file.arrayBuffer()), disableFontFace: true, useSystemFonts: true}).promise;
  const n = pdf.numPages, lim = Math.min(n, 400); let out = [];
  for (let p = 1; p <= lim; p++) {
    on?.(`Reading page ${p} of ${n}`);
    const page = await pdf.getPage(p), c = await page.getTextContent();
    let line = '', lines = [];
    for (const it of c.items) { line += it.str; if (it.hasEOL) { lines.push(line); line = ''; } else if (it.str && !/\s$/.test(it.str)) line += ' '; }
    if (line) lines.push(line);
    out.push(`--- Page ${p} ---\n` + lines.join('\n').replace(/[ \t]+\n/g, '\n').trim());
    page.cleanup();
  }
  const text = out.join('\n\n');
  let note = n > lim ? `Only the first ${lim} of ${n} pages were read.` : '';
  if (text.replace(/--- Page \d+ ---|\s/g, '').length < 20) note = 'No selectable text found. This may be a scanned PDF.';
  pdf.destroy?.();
  return {text, note, pages: n};
}
async function readDocx(zip) {
  const f = zip.file('word/document.xml'); if (!f) throw new Error('Not a Word document');
  const d = xml(await f.async('string'));
  const body = d.getElementsByTagName('w:body')[0]; const out = [];
  const para = p => {
    let s = '';
    const walk = n => { for (const c of n.children) { const t = c.tagName; if (t === 'w:t') s += c.textContent; else if (t === 'w:tab') s += '\t'; else if (t === 'w:br' || t === 'w:cr') s += '\n'; else if (t !== 'w:pPr' && t !== 'w:rPr') walk(c); } };
    walk(p);
    const style = p.getElementsByTagName('w:pStyle')[0]?.getAttribute('w:val') || '';
    let m = /^Heading(\d)/i.exec(style); const isTitle = /^Title$/i.test(style);
    if (!s.trim()) return '';
    if (m) return '#'.repeat(Math.min(6, +m[1])) + ' ' + s;
    if (isTitle) return '# ' + s;
    if (/^ListNumber/i.test(style)) return '1. ' + s;
    if (/^List(Bullet|Paragraph)/i.test(style) || p.getElementsByTagName('w:numPr')[0]) return '- ' + s;
    return s;
  };
  const walkBody = el => {
    for (const c of el.children) {
      if (c.tagName === 'w:p') { const t = para(c); out.push(t); }
      else if (c.tagName === 'w:tbl') {
        const rows = [...c.children].filter(r => r.tagName === 'w:tr').map(r => [...r.children].filter(x => x.tagName === 'w:tc').map(tc => [...tc.getElementsByTagName('w:p')].map(para).filter(Boolean).join(' ').replace(/\|/g, '/')));
        rows.forEach((r, i) => { out.push('| ' + r.join(' | ') + ' |'); if (i === 0) out.push('|' + r.map(() => ' --- |').join('')); });
        out.push('');
      } else if (c.tagName === 'w:sdt') { const cont = c.getElementsByTagName('w:sdtContent')[0]; if (cont) walkBody(cont); }
    }
  };
  walkBody(body);
  return {text: out.join('\n').replace(/\n{3,}/g, '\n\n').trim()};
}
const colNum = ref => { let n = 0; for (const ch of /^[A-Z]+/i.exec(ref)[0].toUpperCase()) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
const csvCell = v => /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
async function readXlsx(zip) {
  const ss = [];
  const sst = zip.file('xl/sharedStrings.xml');
  if (sst) for (const si of xml(await sst.async('string')).getElementsByTagName('si')) { let t = ''; for (const x of si.getElementsByTagName('t')) if (x.parentNode.tagName !== 'rPh') t += x.textContent; ss.push(t); }
  const wb = xml(await zip.file('xl/workbook.xml').async('string'));
  const rels = {}; const rf = zip.file('xl/_rels/workbook.xml.rels');
  if (rf) for (const r of xml(await rf.async('string')).getElementsByTagName('Relationship')) rels[r.getAttribute('Id')] = r.getAttribute('Target');
  const out = []; let truncated = false;
  for (const sh of wb.getElementsByTagName('sheet')) {
    const name = sh.getAttribute('name'), rid = sh.getAttribute('r:id');
    let path = rels[rid] || ''; path = path.startsWith('/') ? path.slice(1) : 'xl/' + path.replace(/^\.\//, '');
    const f = zip.file(path); if (!f) continue;
    const rows = []; const d = xml(await f.async('string'));
    let rc = 0;
    for (const row of d.getElementsByTagName('row')) {
      if (++rc > 5000) { truncated = true; break; }
      const arr = [];
      for (const c of row.getElementsByTagName('c')) {
        const t = c.getAttribute('t'); const v = c.getElementsByTagName('v')[0]?.textContent ?? '';
        let val = v;
        if (t === 's') val = ss[+v] ?? ''; else if (t === 'inlineStr') val = [...c.getElementsByTagName('t')].map(x => x.textContent).join(''); else if (t === 'b') val = v === '1' ? 'TRUE' : 'FALSE';
        const fm = c.getElementsByTagName('f')[0]; if (fm && fm.textContent && !v) val = '=' + fm.textContent;
        arr[colNum(c.getAttribute('r') || 'A1')] = val;
      }
      rows.push([...arr].map(x => x ?? ''));
    }
    out.push(`## Sheet: ${name}\n` + rows.map(r => r.map(csvCell).join(',')).join('\n'));
  }
  return {text: out.join('\n\n'), note: truncated ? 'Large sheets were cut at 5,000 rows.' : ''};
}
async function readPptx(zip) {
  const slides = Object.keys(zip.files).filter(n => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a, b) => parseInt(a.match(/\d+/)[0]) - parseInt(b.match(/\d+/)[0]));
  const out = [];
  for (const [i, n] of slides.entries()) {
    const d = xml(await zip.file(n).async('string'));
    const ps = [...d.getElementsByTagName('a:p')].map(p => [...p.getElementsByTagName('a:t')].map(t => t.textContent).join('')).filter(Boolean);
    const num = n.match(/\d+/)[0];
    const nf = zip.file(`ppt/notesSlides/notesSlide${num}.xml`);
    let notes = '';
    if (nf) notes = [...xml(await nf.async('string')).getElementsByTagName('a:p')].map(p => [...p.getElementsByTagName('a:t')].map(t => t.textContent).join('')).filter(Boolean).join(' ');
    out.push(`## Slide ${i + 1}\n${ps.join('\n')}${notes ? '\n\n(Speaker notes: ' + notes + ')' : ''}`);
  }
  return {text: out.join('\n\n')};
}
async function readOpenDoc(zip) {
  const f = zip.file('content.xml'); if (!f) throw new Error('Not an OpenDocument file');
  let s = await f.async('string');
  s = s.replace(/<\/text:(p|h)>/g, '\n').replace(/<\/table:table-row>/g, '\n').replace(/<\/table:table-cell>/g, ',').replace(/<text:tab\/>/g, '\t').replace(/<text:line-break\/>/g, '\n');
  return {text: strip(s).replace(/,\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()};
}
async function readEpub(zip) {
  const names = Object.keys(zip.files).filter(n => /\.(xhtml|html|htm)$/i.test(n)).sort(); const out = [];
  for (const n of names) out.push(strip((await zip.file(n).async('string')).replace(/<(script|style)[\s\S]*?<\/\1>/gi, '').replace(/<\/(p|div|h\d|li|br)>/gi, '\n')).replace(/\n{3,}/g, '\n\n').trim());
  return {text: out.filter(Boolean).join('\n\n')};
}
async function readArchive(zip) {
  const entries = Object.values(zip.files).filter(f => !f.dir);
  let text = `Archive with ${entries.length} file${entries.length === 1 ? '' : 's'}:\n` + entries.slice(0, 300).map(f => '- ' + f.name + (f._data?.uncompressedSize != null ? ` (${f._data.uncompressedSize} bytes)` : '')).join('\n') + (entries.length > 300 ? '\n…' : '');
  let used = 0; const CAP = 400000; const files = [];
  for (const f of entries) {
    if (used > CAP) break;
    if (!(TEXT_EXT.has(extOf(f.name)) || /(^|\/)(readme|license|makefile|dockerfile)[^/]*$/i.test(f.name))) continue;
    if ((f._data?.uncompressedSize || 0) > 200000) continue;
    const t = (await f.async('string')).replace(/\r\n?/g, '\n'); used += t.length;
    files.push({name: f.name, text: t});
  }
  text += '\n\n' + files.map(x => `=== ${x.name} ===\n${x.text}`).join('\n\n');
  return {text, note: 'Text files inside the archive were read.', inner: files};
}
function printableStrings(buf) {
  const seen = new Set(), out = []; let cur = '', size = 0;
  const take = () => { if (cur.length >= 6 && !seen.has(cur)) { seen.add(cur); out.push(cur); size += cur.length + 1; } cur = ''; };
  for (const b of buf) { if (b >= 32 && b < 127) cur += String.fromCharCode(b); else take(); if (size > 3000) break; }
  take();
  return out.join('\n').slice(0, 3000);
}

async function readAny(file, on) {
  const name = file.name || 'file', ext = extOf(name), mime = file.type || '';
  const r = {name, ext, size: file.size, mime, kind: 'binary', text: '', note: '', blob: null};
  if (mime.startsWith('image/') || IMG_EXT.has(ext)) { r.kind = 'image'; return r; }
  if (mime.startsWith('audio/') || mime.startsWith('video/') || AUDIO_EXT.has(ext)) { r.kind = 'audio'; r.blob = file; return r; }
  try {
    if (ext === 'pdf' || mime === 'application/pdf') { on?.('Reading PDF'); Object.assign(r, await readPdf(file, on), {kind: 'doc', blob: file}); return r; }
    if (['docx', 'docm', 'xlsx', 'xlsm', 'pptx', 'odt', 'ods', 'odp', 'epub', 'zip', 'jar', 'apk'].includes(ext)) {
      on?.('Opening ' + ext.toUpperCase()); await loadZip();
      const zip = await JSZip.loadAsync(await file.arrayBuffer());
      const fn = {docx: readDocx, docm: readDocx, xlsx: readXlsx, xlsm: readXlsx, pptx: readPptx, odt: readOpenDoc, ods: readOpenDoc, odp: readOpenDoc, epub: readEpub}[ext] || readArchive;
      Object.assign(r, await fn(zip), {kind: fn === readArchive ? 'archive' : 'doc', blob: file});
      if (!r.text.trim()) r.note = r.note || 'No text found in this file.';
      if (r.text.length > MAX_CHARS) r.text = r.text.slice(0, MAX_CHARS);
      return r;
    }
    if (ext === 'rtf') { const t = await file.text(); r.text = t.replace(/\\par[d]?/g, '\n').replace(/\\'[0-9a-f]{2}/gi, '').replace(/\\[a-z]+-?\d* ?/gi, '').replace(/[{}]/g, '').trim(); r.kind = 'doc'; r.blob = file; return r; }
  } catch (e) {
    r.kind = 'binary'; r.blob = file; r.note = 'Could not read this file (' + (e.message || 'unknown error') + ').'; return r;
  }
  if (TEXT_EXT.has(ext) || mime.startsWith('text/') || /json|xml|javascript|yaml/.test(mime) || await sniffText(file)) {
    on?.('Reading'); Object.assign(r, await readText(file), {kind: 'text'}); return r;
  }
  const head = new Uint8Array(await file.slice(0, 200000).arrayBuffer());
  r.kind = 'binary'; r.blob = file;
  r.text = `[Binary file: ${name}, ${mime || ext || 'unknown type'}, ${file.size} bytes. The model cannot read binary data. Readable strings found inside:]\n` + printableStrings(head);
  r.note = 'Binary file. The model only sees its name, size and any readable text.';
  return r;
}

/* ---------------- writing ---------------- */
const X = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
function runs(text, base = '') {
  const parts = String(text).replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)').split(/(\*\*[^*]+\*\*|__[^_]+__|\*[^*\s][^*]*\*|`[^`]+`)/);
  return parts.filter(Boolean).map(p => {
    let rpr = base, t = p;
    if (/^\*\*.+\*\*$|^__.+__$/.test(p)) { rpr += '<w:b/>'; t = p.slice(2, -2); }
    else if (/^\*.+\*$/.test(p)) { rpr += '<w:i/>'; t = p.slice(1, -1); }
    else if (/^`.+`$/.test(p)) { rpr += '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/>'; t = p.slice(1, -1); }
    return `<w:r>${rpr ? `<w:rPr>${rpr}</w:rPr>` : ''}<w:t xml:space="preserve">${X(t)}</w:t></w:r>`;
  }).join('');
}
async function makeDocx(md) {
  await loadZip();
  const lines = String(md).replace(/\r\n?/g, '\n').split('\n'); const body = [];
  let i = 0;
  const P = (inner, ppr = '') => `<w:p>${ppr ? `<w:pPr>${ppr}</w:pPr>` : ''}${inner}</w:p>`;
  while (i < lines.length) {
    const l = lines[i];
    if (/^\s*(```|~~~)/.test(l)) {
      const code = []; i++;
      while (i < lines.length && !/^\s*(```|~~~)/.test(lines[i])) code.push(lines[i++]);
      i++;
      code.forEach(c => body.push(P(`<w:r><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/><w:sz w:val="19"/></w:rPr><w:t xml:space="preserve">${X(c)}</w:t></w:r>`, '<w:shd w:val="clear" w:color="auto" w:fill="F2F2F2"/><w:spacing w:after="0"/>')));
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(l) && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] || '')) {
      const rows = []; const split = s => s.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
      rows.push(split(l)); i += 2;
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) rows.push(split(lines[i++]));
      const bd = '<w:tblBorders>' + ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(s => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="999999"/>`).join('') + '</w:tblBorders>';
      body.push(`<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/>${bd}</w:tblPr>` + rows.map((r, ri) => `<w:tr>${r.map(c => `<w:tc><w:tcPr><w:tcW w:w="0" w:type="auto"/></w:tcPr>${P(runs(c, ri === 0 ? '<w:b/>' : ''))}</w:tc>`).join('')}</w:tr>`).join('') + '</w:tbl>', P(''));
      continue;
    }
    let m;
    if ((m = /^(#{1,6})\s+(.*)$/.exec(l))) body.push(P(runs(m[2]), `<w:pStyle w:val="Heading${Math.min(3, m[1].length)}"/>`));
    else if ((m = /^(\s*)[-*+]\s+(.*)$/.exec(l))) body.push(P(runs('• ' + m[2]), `<w:ind w:left="${720 + Math.floor(m[1].length / 2) * 360}" w:hanging="360"/><w:spacing w:after="40"/>`));
    else if ((m = /^(\s*)(\d+)[.)]\s+(.*)$/.exec(l))) body.push(P(runs(m[2] + '. ' + m[3]), `<w:ind w:left="${720 + Math.floor(m[1].length / 2) * 360}" w:hanging="360"/><w:spacing w:after="40"/>`));
    else if ((m = /^>\s?(.*)$/.exec(l))) body.push(P(runs(m[1], '<w:i/>'), '<w:ind w:left="540"/>'));
    else if (/^\s*([-*_])\1{2,}\s*$/.test(l)) body.push(P('', '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="999999"/></w:pBdr>'));
    else body.push(P(l.trim() ? runs(l) : ''));
    i++;
  }
  const ns = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const zip = new JSZip();
  zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>');
  zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  zip.file('word/_rels/document.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
  const hs = [[1, 32], [2, 28], [3, 24]].map(([n, sz]) => `<w:style w:type="paragraph" w:styleId="Heading${n}"><w:name w:val="heading ${n}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="${n === 1 ? 360 : 240}" w:after="120"/><w:outlineLvl w:val="${n - 1}"/></w:pPr><w:rPr><w:b/><w:sz w:val="${sz}"/></w:rPr></w:style>`).join('');
  zip.file('word/styles.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ${ns}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/><w:sz w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${hs}</w:styles>`);
  zip.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${ns}><w:body>${body.join('')}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`);
  return zip.generateAsync({type: 'blob', mimeType: MIME.docx, compression: 'DEFLATE'});
}
function parseCsv(t) {
  const rows = []; let row = [], cur = '', q = false;
  t = String(t).replace(/\r\n?/g, '\n');
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"' && cur === '') q = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
    else cur += c;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  return rows;
}
const colName = n => { let s = ''; n++; while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); } return s; };
async function makeXlsx(text) {
  await loadZip();
  const secs = []; const re = /^##\s*Sheet:\s*(.+)$/gim; let m, last = null;
  const src = String(text);
  const marks = []; while ((m = re.exec(src))) marks.push({name: m[1].trim(), start: m.index, end: m.index + m[0].length});
  if (!marks.length) secs.push({name: 'Sheet1', csv: src});
  else marks.forEach((k, i) => secs.push({name: k.name, csv: src.slice(k.end + 1, marks[i + 1] ? marks[i + 1].start : undefined)}));
  const used = new Set();
  const sheets = secs.map((s, i) => {
    let nm = s.name.replace(/[\[\]:*?/\\]/g, ' ').slice(0, 31) || 'Sheet' + (i + 1); let k = 2; while (used.has(nm.toLowerCase())) nm = nm.slice(0, 28) + ' ' + k++; used.add(nm.toLowerCase());
    const rows = parseCsv(s.csv.replace(/^\n+|\n+$/g, ''));
    const xmlRows = rows.map((r, ri) => `<row r="${ri + 1}">` + r.map((v, ci) => {
      const ref = colName(ci) + (ri + 1);
      if (v === '') return '';
      if (/^-?(0|[1-9]\d*)(\.\d+)?$/.test(v)) return `<c r="${ref}"><v>${v}</v></c>`;
      if (/^=.+/.test(v)) return `<c r="${ref}"><f>${X(v.slice(1))}</f></c>`;
      return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${X(v)}</t></is></c>`;
    }).join('') + '</row>').join('');
    return {name: nm, xml: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${xmlRows}</sheetData></worksheet>`};
  });
  const zip = new JSZip();
  zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' + sheets.map((s, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('') + '</Types>');
  zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
  zip.file('xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + sheets.map((s, i) => `<sheet name="${X(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') + '</sheets></workbook>');
  zip.file('xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + sheets.map((s, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('') + '</Relationships>');
  sheets.forEach((s, i) => zip.file(`xl/worksheets/sheet${i + 1}.xml`, s.xml));
  return zip.generateAsync({type: 'blob', mimeType: MIME.xlsx, compression: 'DEFLATE'});
}
async function makeZip(items) {
  await loadZip(); const zip = new JSZip(); const seen = new Set();
  for (const it of items) { let n = it.name, k = 2; while (seen.has(n)) n = it.name.replace(/(\.[^.]*)?$/, ` (${k++})$1`); seen.add(n); zip.file(n, it.blob || it.text); }
  return zip.generateAsync({type: 'blob', compression: 'DEFLATE'});
}
/* Blob to download for a stored file entry */
async function toBlob(f, blobGetter) {
  if (f.blobId && blobGetter) { const b = await blobGetter(f.blobId); if (b) return b; }
  const ext = extOf(f.name);
  if (ext === 'docx') return makeDocx(f.text);
  if (ext === 'xlsx') return makeXlsx(f.text);
  return new Blob([f.text], {type: mimeOf(f.name) + ';charset=utf-8'});
}

/* ---------------- AI file blocks ---------------- */
const ATTR = /(?:^|\s)(file|edit)=(?:"([^"]+)"|'([^']+)'|(\S+))/;
const FENCE = /^( {0,3})(`{3,}|~{3,})(.*)$/;
function segments(content) {
  const lines = String(content || '').split('\n'); const out = []; let buf = [], fence = null, fb = null;
  const flush = () => { if (buf.length) { out.push({t: 'text', s: buf.join('\n')}); buf = []; } };
  for (const line of lines) {
    if (fb) {
      const m = FENCE.exec(line);
      if (m && m[2][0] === fb.ch && m[2].length >= fb.len && !m[3].trim()) { out.push({t: 'file', kind: fb.kind, name: fb.name, lang: fb.lang, body: fb.lines.join('\n'), open: false}); fb = null; }
      else fb.lines.push(line);
      continue;
    }
    if (fence) { buf.push(line); const m = FENCE.exec(line); if (m && m[2][0] === fence.ch && m[2].length >= fence.len && !m[3].trim()) fence = null; continue; }
    const m = FENCE.exec(line);
    if (m) {
      const a = ATTR.exec(m[3]);
      if (a) { flush(); fb = {kind: a[1], name: (a[2] || a[3] || a[4]).replace(/^\.?\//, ''), ch: m[2][0], len: m[2].length, lang: (m[3].trim().split(/\s+/)[0] || '').replace(/^(file|edit)=.*/, ''), lines: []}; continue; }
      fence = {ch: m[2][0], len: m[2].length};
    }
    buf.push(line);
  }
  if (fb) { flush(); out.push({t: 'file', kind: fb.kind, name: fb.name, lang: fb.lang, body: fb.lines.join('\n'), open: true}); }
  else flush();
  return out;
}
function parseEdits(body) {
  const edits = []; const re = /^<{5,9} SEARCH[ \t]*\n([\s\S]*?)\n?={5,9}[ \t]*\n([\s\S]*?)\n?>{5,9} REPLACE[ \t]*$/gm; let m;
  while ((m = re.exec(body))) edits.push({search: m[1], replace: m[2]});
  return edits;
}
function applyOne(text, search, replace) {
  let i = text.indexOf(search);
  if (i >= 0) return {text: text.slice(0, i) + replace + text.slice(i + search.length), multi: text.indexOf(search, i + 1) >= 0};
  // forgiving match: ignore trailing whitespace and indentation differences line by line
  const tl = text.split('\n'), sl = search.split('\n'), n = k => k.replace(/\s+$/, '');
  const norm = k => k.trim();
  for (const f of [n, norm]) {
    for (let a = 0; a + sl.length <= tl.length; a++) {
      let ok = true; for (let b = 0; b < sl.length; b++) if (f(tl[a + b]) !== f(sl[b])) { ok = false; break; }
      if (ok) { const rl = replace.split('\n'); return {text: [...tl.slice(0, a), ...rl, ...tl.slice(a + sl.length)].join('\n')}; }
    }
  }
  return null;
}
function applyEdits(text, edits) {
  let cur = text, applied = 0, failed = [];
  for (const e of edits) {
    if (!e.search.trim()) { failed.push('empty search'); continue; }
    const r = applyOne(cur, e.search, e.replace);
    if (r) { cur = r.text; applied++; } else failed.push(e.search.split('\n')[0].slice(0, 60));
  }
  return {text: cur, applied, failed};
}
function lineDiff(a, b) {
  const A = a.split('\n'), B = b.split('\n');
  if (A.length * B.length > 2.5e6) return null;
  let s = 0; while (s < A.length && s < B.length && A[s] === B[s]) s++;
  let e = 0; while (e < A.length - s && e < B.length - s && A[A.length - 1 - e] === B[B.length - 1 - e]) e++;
  const a2 = A.slice(s, A.length - e), b2 = B.slice(s, B.length - e);
  const n = a2.length, m = b2.length, W = m + 1, L = new Uint32Array((n + 1) * W);
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i * W + j] = a2[i] === b2[j] ? L[(i + 1) * W + j + 1] + 1 : Math.max(L[(i + 1) * W + j], L[i * W + j + 1]);
  const out = A.slice(0, s).map(x => ({t: ' ', s: x}));
  let i = 0, j = 0;
  while (i < n && j < m) { if (a2[i] === b2[j]) { out.push({t: ' ', s: a2[i]}); i++; j++; } else if (L[(i + 1) * W + j] >= L[i * W + j + 1]) out.push({t: '-', s: a2[i++]}); else out.push({t: '+', s: b2[j++]}); }
  while (i < n) out.push({t: '-', s: a2[i++]}); while (j < m) out.push({t: '+', s: b2[j++]});
  A.slice(A.length - e).forEach(x => out.push({t: ' ', s: x}));
  return out;
}
function diffCounts(a, b) {
  const d = lineDiff(a || '', b || '');
  if (d) return {added: d.filter(x => x.t === '+').length, removed: d.filter(x => x.t === '-').length};
  const A = (a || '').split('\n'), B = b.split('\n'); return {added: Math.max(0, B.length - A.length), removed: Math.max(0, A.length - B.length)};
}
/* Apply the file/edit blocks of a finished assistant message to chat.files. Returns the list of operations. */
function applyBlocks(chat, content, at) {
  chat.files ||= {}; const ops = [];
  for (const s of segments(content)) {
    if (s.t !== 'file') continue;
    const prev = chat.files[s.name];
    const op = {name: s.name, kind: s.kind === 'edit' ? 'edit' : (prev ? 'replace' : 'create'), ok: false};
    if (s.open) { op.incomplete = true; op.error = 'The reply was cut off, so this file was not saved.'; ops.push(op); continue; }
    let text;
    if (s.kind === 'edit') {
      if (!prev) { op.error = 'There is no file named ' + s.name + ' in this chat to edit.'; ops.push(op); continue; }
      const edits = parseEdits(s.body);
      if (!edits.length) { op.error = 'No SEARCH/REPLACE sections found.'; ops.push(op); continue; }
      const r = applyEdits(prev.text, edits);
      op.applied = r.applied; op.failed = r.failed; text = r.text;
      if (!r.applied) { op.error = "None of the edits matched the file's current text."; ops.push(op); continue; }
    } else text = s.body.replace(/\n$/, '');
    const dc = diffCounts(prev?.text || '', text);
    Object.assign(op, {ok: true, added: dc.added, removed: dc.removed, text, prev: prev && prev.text.length < 150000 ? prev.text : undefined});
    const v = (prev?.v || 0) + 1; op.v = v;
    chat.files[s.name] = {name: s.name, kind: 'text', mime: mimeOf(s.name), size: text.length, text, v, at: at || Date.now(), by: 'ai',
      blobId: null, origKind: prev?.origKind || (prev?.kind !== 'text' ? prev?.kind : undefined)};
    ops.push(op);
  }
  return ops;
}
/* Text to send to the model for older assistant messages (file bodies are shown in <attached_files>) */
function stubFileBlocks(content, ops) {
  let n = 0;
  return segments(content).map(s => {
    if (s.t === 'text') return s.s;
    const op = ops?.[n++];
    return op?.ok ? `[${s.kind === 'edit' ? 'edited' : 'saved'} file ${s.name}, now version ${op.v}]` : `[attempted to write ${s.name}, not saved]`;
  }).join('\n').replace(/\n{3,}/g, '\n\n');
}

/* ---------------- fitting big files into the model's context ---------------- */
const STOP = new Set('the and for are but not you all can had her was one our out has have this that with from they will what when where which would there their about into your than then them these those some how does did its was were been being just like make want need please could should file code'.split(' '));
const words = s => (String(s).toLowerCase().match(/[a-z0-9_À-￿]{3,}/g) || []).filter(w => !STOP.has(w));
function chunkText(t, size = 1400) {
  const lines = t.split('\n'), chunks = []; let cur = [], len = 0, start = 0;
  lines.forEach((l, i) => {
    cur.push(l); len += l.length + 1;
    if (len >= size) { chunks.push({text: cur.join('\n'), line: start + 1}); start = i + 1; cur = []; len = 0; }
  });
  if (cur.length) chunks.push({text: cur.join('\n'), line: start + 1});
  return chunks;
}
function pickChunks(text, query, budget) {
  const chunks = chunkText(text);
  const q = words(query); const N = chunks.length;
  const tfs = chunks.map(c => { const m = new Map(); words(c.text).forEach(w => m.set(w, (m.get(w) || 0) + 1)); return m; });
  const avg = chunks.reduce((a, c) => a + c.text.length, 0) / N || 1;
  const df = new Map(); q.forEach(w => df.set(w, tfs.filter(m => m.has(w)).length));
  const score = chunks.map((c, i) => q.reduce((s, w) => { const f = tfs[i].get(w) || 0; if (!f) return s; const idf = Math.log(1 + (N - df.get(w) + .5) / (df.get(w) + .5)); return s + idf * (f * 2.2) / (f + 1.2 * (.25 + .75 * c.text.length / avg)); }, 0));
  const idx = chunks.map((_, i) => i);
  const any = score.some(s => s > 0);
  const chosen = new Set([0]); let used = est(chunks[0].text);
  const rank = any ? idx.slice().sort((a, b) => score[b] - score[a]) : idx.filter(i => i > 0).sort((a, b) => ((a * 7919) % N) - ((b * 7919) % N));
  if (!any) { // no keywords: spread evenly through the file
    const step = Math.max(1, Math.floor(N / Math.max(2, Math.floor(budget / est(chunks[0].text)))));
    for (let i = step; i < N && used < budget; i += step) { const c = est(chunks[i].text); if (used + c > budget) break; chosen.add(i); used += c; }
  } else for (const i of rank) { if (score[i] <= 0) break; const c = est(chunks[i].text); if (used + c > budget) continue; chosen.add(i); used += c; }
  const order = [...chosen].sort((a, b) => a - b); let out = '', prev = -1;
  for (const i of order) { if (i !== prev + 1) out += `\n[… lines ${chunks[prev] ? chunks[prev].line + chunkLines(chunks[prev]) : 1}–${chunks[i].line - 1} not shown …]\n`; out += chunks[i].text + '\n'; prev = i; }
  if (prev < N - 1) out += `\n[… lines ${chunks[prev].line + chunkLines(chunks[prev])}–end not shown …]\n`;
  return {text: out.trim(), shown: order.length, total: N};
}
const chunkLines = c => c.text.split('\n').length;
function buildContext(files, query, budget) {
  const list = Object.values(files || {}); if (!list.length) return {text: '', partial: [], tokens: 0};
  const q = String(query || '').toLowerCase();
  list.sort((a, b) => (q.includes(b.name.toLowerCase()) - q.includes(a.name.toLowerCase())) || (b.at - a.at));
  let remaining = budget, out = [], partial = [];
  list.forEach((f, i) => {
    const left = list.length - i;
    const t = f.text || '';
    if (!t) { out.push(`<file name="${f.name}" version="${f.v || 1}" note="${f.note || 'no readable text'}"></file>`); return; }
    const allot = left > 1 ? Math.max(1200, Math.floor(remaining / left * 1.6)) : remaining;
    let body = t, attr = '';
    if (est(t) > Math.min(allot, remaining)) {
      const b = Math.max(0, Math.min(allot, remaining));
      if (b < 300) { out.push(`<file name="${f.name}" version="${f.v || 1}" omitted="true" note="${est(t)} tokens, no room left; ask about it directly to include it"></file>`); partial.push(f.name); return; }
      const r = pickChunks(t, query, b); body = r.text; attr = ` partial="true" shown="${r.shown} of ${r.total} sections"`; partial.push(f.name);
    }
    remaining -= est(body);
    out.push(`<file name="${f.name}" version="${f.v || 1}"${attr}>\n${body}\n</file>`);
  });
  return {text: '<attached_files>\n' + out.join('\n') + '\n</attached_files>', partial, tokens: budget - remaining};
}

/* ---------------- download ---------------- */
function saveBlob(name, blob) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function fmtSize(n) { return n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB' : (n / 1048576).toFixed(1) + ' MB'; }

window.SurgeFiles = {readAny, makeDocx, makeXlsx, makeZip, toBlob, segments, applyBlocks, applyEdits, parseEdits, stubFileBlocks, buildContext, lineDiff,
  est, extOf, mimeOf, saveBlob, fmtSize, loadScript, TEXT_EXT, parseCsv};
})();
