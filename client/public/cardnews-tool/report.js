// 결과보고서 파일에서 글자만 꺼내는 도구 (HWP, HWPX, DOCX, PDF, TXT)
// 파일은 브라우저 안에서만 읽고, 어디에도 올리지 않는다.
(function (root) {
  'use strict';
  const fail = (code, msg) => { const e = new Error(msg || code); e.code = code; return e; };

  // ---------- 공통 ----------
  function clean(t) {
    return String(t || '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
      .replace(/[ \t 　]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }
  async function inflateRaw(u8) {
    if (typeof DecompressionStream === 'undefined') throw fail('no_inflate');
    const ds = new DecompressionStream('deflate-raw');
    const out = new Response(new Response(u8).body.pipeThrough(ds));
    return new Uint8Array(await out.arrayBuffer());
  }
  const xmlDoc = s => new DOMParser().parseFromString(s, 'application/xml');
  const local = n => (n.localName || n.nodeName || '').replace(/^.*:/, '');

  // ---------- 텍스트 파일 ----------
  function decodeText(buf) {
    const u8 = new Uint8Array(buf);
    if (u8[0] === 0xff && u8[1] === 0xfe) return new TextDecoder('utf-16le').decode(u8);
    if (u8[0] === 0xfe && u8[1] === 0xff) return new TextDecoder('utf-16be').decode(u8);
    const t = new TextDecoder('utf-8').decode(u8);
    if ((t.match(/�/g) || []).length > 3) { try { return new TextDecoder('euc-kr').decode(u8); } catch (e) { } }
    return t;
  }

  // ---------- 압축 문서 (DOCX, HWPX) ----------
  async function zipOf(buf) {
    if (!root.JSZip) throw fail('no_zip');
    return root.JSZip.loadAsync(buf);
  }
  async function docx(buf) {
    const z = await zipOf(buf);
    const f = z.file('word/document.xml'); if (!f) throw fail('bad_file');
    const doc = xmlDoc(await f.async('string')), out = [];
    const walk = (n, line) => {
      for (const c of Array.from(n.childNodes)) {
        if (c.nodeType !== 1) continue;
        const k = local(c);
        if (k === 'p') { const l = []; walk(c, l); out.push(l.join('')); }
        else if (k === 't') line && line.push(c.textContent);
        else if (k === 'tab') line && line.push(' ');
        else if (k === 'br' || k === 'cr') line && line.push('\n');
        else walk(c, line);
      }
    };
    walk(doc.documentElement, null);
    return out.join('\n');
  }
  async function hwpx(buf) {
    const z = await zipOf(buf);
    const names = Object.keys(z.files).filter(n => /^Contents\/section\d+\.xml$/i.test(n))
      .sort((a, b) => (+a.match(/(\d+)\.xml$/i)[1]) - (+b.match(/(\d+)\.xml$/i)[1]));
    if (!names.length) throw fail('bad_file');
    const out = [];
    for (const n of names) {
      const doc = xmlDoc(await z.file(n).async('string'));
      const walk = (node, line) => {
        for (const c of Array.from(node.childNodes)) {
          if (c.nodeType !== 1) continue;
          const k = local(c);
          if (k === 'p') { const l = []; walk(c, l); const s = l.join(''); if (s.trim()) out.push(s); }
          else if (k === 't') line && line.push(c.textContent);
          else if (k === 'tab') line && line.push(' ');
          else if (k === 'lineBreak') line && line.push('\n');
          else walk(c, line);
        }
      };
      walk(doc.documentElement, null);
    }
    return out.join('\n');
  }

  // ---------- 한글 HWP (복합 문서 안의 BodyText) ----------
  function cfb(buf) {
    const dv = new DataView(buf), u8 = new Uint8Array(buf);
    const sig = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
    if (!sig.every((b, i) => u8[i] === b)) throw fail('bad_file');
    const ss = 1 << dv.getUint16(0x1e, true), mss = 1 << dv.getUint16(0x20, true);
    const nFat = dv.getUint32(0x2c, true), dirStart = dv.getUint32(0x30, true), cutoff = dv.getUint32(0x38, true);
    const miniFatStart = dv.getUint32(0x3c, true), difatStart = dv.getUint32(0x44, true);
    const sec = i => 512 + i * ss;
    const fatSecs = [];
    for (let i = 0; i < 109 && fatSecs.length < nFat; i++) { const v = dv.getUint32(0x4c + i * 4, true); if (v < 0xfffffffa) fatSecs.push(v); }
    let d = difatStart, guard = 0;
    while (d < 0xfffffffa && fatSecs.length < nFat && guard++ < 10000) {
      for (let i = 0; i < ss / 4 - 1 && fatSecs.length < nFat; i++) { const v = dv.getUint32(sec(d) + i * 4, true); if (v < 0xfffffffa) fatSecs.push(v); }
      d = dv.getUint32(sec(d) + ss - 4, true);
    }
    const fat = [];
    for (const s of fatSecs) for (let i = 0; i < ss / 4; i++) fat.push(dv.getUint32(sec(s) + i * 4, true));
    const chain = (start, table) => { const out = []; let c = start, g = 0; while (c < 0xfffffffa && g++ < 1e6) { out.push(c); c = table[c]; } return out; };
    const readBig = start => { const parts = chain(start, fat).map(s => u8.subarray(sec(s), sec(s) + ss)); const r = new Uint8Array(parts.length * ss); parts.forEach((p, i) => r.set(p, i * ss)); return r; };
    const dir = readBig(dirStart), ddv = new DataView(dir.buffer);
    const entries = [];
    for (let o = 0; o + 128 <= dir.length; o += 128) {
      const nl = ddv.getUint16(o + 0x40, true);
      let name = ''; for (let i = 0; i < Math.max(0, nl / 2 - 1); i++) name += String.fromCharCode(ddv.getUint16(o + i * 2, true));
      entries.push({ name, type: dir[o + 0x42], left: ddv.getUint32(o + 0x44, true), right: ddv.getUint32(o + 0x48, true), child: ddv.getUint32(o + 0x4c, true), start: ddv.getUint32(o + 0x74, true), size: ddv.getUint32(o + 0x78, true) });
    }
    const rootE = entries[0]; if (!rootE) throw fail('bad_file');
    const miniStream = rootE.start < 0xfffffffa ? readBig(rootE.start) : new Uint8Array(0);
    let miniFat = [];
    if (miniFatStart < 0xfffffffa) { const mf = readBig(miniFatStart), mdv = new DataView(mf.buffer); for (let i = 0; i < mf.length / 4; i++) miniFat.push(mdv.getUint32(i * 4, true)); }
    const paths = {};
    const visit = (idx, prefix, depth) => {
      if (idx >= entries.length || idx === 0xffffffff || depth > 64) return;
      const e = entries[idx]; if (!e) return;
      visit(e.left, prefix, depth + 1); visit(e.right, prefix, depth + 1);
      const p = prefix + e.name;
      if (e.type === 2) paths[p] = e;
      if (e.type === 1) visit(e.child, p + '/', depth + 1);
    };
    visit(rootE.child, '', 0);
    const read = path => {
      const e = paths[path]; if (!e) return null;
      if (e.size < cutoff) {
        const r = new Uint8Array(e.size); let o = 0;
        for (const s of chain(e.start, miniFat)) { const n = Math.min(mss, e.size - o); if (n <= 0) break; r.set(miniStream.subarray(s * mss, s * mss + n), o); o += n; }
        return r;
      }
      return readBig(e.start).subarray(0, e.size);
    };
    return { paths: Object.keys(paths), read };
  }
  const SINGLE = new Set([0, 10, 13, 24, 25, 26, 27, 28, 29, 30, 31]);
  function paraText(u8, off, size) {
    const dv = new DataView(u8.buffer, u8.byteOffset + off, size); let s = '';
    for (let i = 0; i + 1 < size; i += 2) {
      const c = dv.getUint16(i, true);
      if (c < 32) {
        if (!SINGLE.has(c)) { i += 14; continue; }
        if (c === 10) s += '\n'; else if (c === 30 || c === 31) s += ' '; else if (c === 24) s += '-';
        continue;
      }
      s += String.fromCharCode(c);
    }
    return s;
  }
  async function hwp(buf) {
    const doc = cfb(buf);
    const head = doc.read('FileHeader');
    if (!head || head.length < 40) throw fail('bad_file');
    const props = new DataView(head.buffer, head.byteOffset).getUint32(36, true);
    if (props & 2) throw fail('locked');
    if (props & 4) throw fail('distribution');
    const compressed = !!(props & 1);
    const sections = doc.paths.filter(p => /^BodyText\/Section\d+$/.test(p)).sort((a, b) => (+a.match(/\d+$/)[0]) - (+b.match(/\d+$/)[0]));
    if (!sections.length) throw fail('bad_file');
    const out = [];
    for (const p of sections) {
      let data = doc.read(p);
      if (compressed) data = await inflateRaw(data);
      const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
      let o = 0;
      while (o + 4 <= data.length) {
        const h = dv.getUint32(o, true); o += 4;
        const tag = h & 0x3ff; let size = (h >>> 20) & 0xfff;
        if (size === 0xfff) { if (o + 4 > data.length) break; size = dv.getUint32(o, true); o += 4; }
        if (o + size > data.length) break;
        if (tag === 67) { const t = paraText(data, o, size); if (t.trim()) out.push(t); }
        o += size;
      }
    }
    return out.join('\n');
  }

  // ---------- PDF (필요할 때만 pdf.js를 불러온다) ----------
  const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
  const loadScript = src => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(fail('no_pdfjs')); document.head.appendChild(s); });
  async function pdfLib() {
    if (!root.pdfjsLib) await loadScript(PDFJS + 'pdf.min.js');
    // 워커를 페이지 안에서 돌린다 (별도 워커를 못 띄우는 곳에서도 읽히게)
    if (!root.pdfjsWorker) await loadScript(PDFJS + 'pdf.worker.min.js');
    root.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js';
    return root.pdfjsLib;
  }
  async function pdf(buf) {
    const lib = await pdfLib();
    let doc;
    try { doc = await lib.getDocument({ data: new Uint8Array(buf), isEvalSupported: false }).promise; }
    catch (e) { throw fail(e && e.name === 'PasswordException' ? 'locked' : 'bad_file'); }
    const out = [];
    for (let i = 1; i <= Math.min(doc.numPages, 40); i++) {
      const tc = await (await doc.getPage(i)).getTextContent();
      out.push(tc.items.map(it => (it.str || '') + (it.hasEOL ? '\n' : ' ')).join(''));
    }
    return out.join('\n');
  }

  async function read(file) {
    const name = (file && file.name || '').toLowerCase();
    const ext = (name.match(/\.([a-z0-9]+)$/) || [])[1] || '';
    const buf = await file.arrayBuffer();
    let text, kind;
    if (ext === 'hwp') { kind = '한글(HWP)'; text = await hwp(buf); }
    else if (ext === 'hwpx') { kind = '한글(HWPX)'; text = await hwpx(buf); }
    else if (ext === 'docx') { kind = '워드(DOCX)'; text = await docx(buf); }
    else if (ext === 'pdf') { kind = 'PDF'; text = await pdf(buf); }
    else if (ext === 'txt' || ext === 'md' || ext === 'csv' || /^text\//.test(file.type || '')) { kind = '텍스트'; text = decodeText(buf); }
    else if (ext === 'doc' || ext === 'hwt' || ext === 'odt' || ext === 'rtf') throw fail('old_format');
    else throw fail('unknown_format');
    text = clean(text);
    if (text.replace(/\s/g, '').length < 20) throw fail(ext === 'pdf' ? 'scanned' : 'empty');
    return { text, kind };
  }

  // 공개 게시물로 나가면 안 되는 정보를 보내기 전에 지운다
  function scrub(t) {
    return String(t || '')
      .replace(/\b\d{6}\s*-\s*[1-8]\d{6}\b/g, '[지움]')
      .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[지움]')
      .replace(/(\+?82[-\s]?|0)1[016789][-\s.]?\d{3,4}[-\s.]?\d{4}/g, '[지움]')
      .replace(/\b0\d{1,2}[-\s.)]\d{3,4}[-\s.]\d{4}\b/g, '[지움]')
      .replace(/\d{1,3}(,\d{3})+(\.\d+)?\s*(천|만|억)?\s*원|\d{4,}\s*원|\d+(\.\d+)?\s*(천|만|억)\s*원/g, '[금액]');
  }

  const API = { read, scrub, _hwp: hwp, _hwpx: hwpx, _docx: docx, _clean: clean };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  root.ReportReader = API;
})(typeof window !== 'undefined' ? window : globalThis);
