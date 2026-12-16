// 월간 소식지: 메일에 붙여 넣을 수 있는 HTML을 만든다 (표 구조, 인라인 스타일, 스크립트 없음, 폭 600px)
{
const App = window.CardApp, K = window.CardKit;
const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const br = s => esc(String(s || '').trim()).replace(/\r?\n/g, '<br>');
const mk = App.mk;
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
};
const note = (id, t) => { const el = $(id); if (el) el.textContent = t; };
const uid = () => 'e' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const now = new Date();
const FONT = "'Malgun Gothic','맑은 고딕','Apple SD Gothic Neo',AppleSDGothicNeo,'Noto Sans KR',Dotum,sans-serif";

const SAMPLE_EVENTS = [
  { title: '다문화 가족 김장 나눔 한마당', date: '12월 13일(토)', text: '결혼이민자 가족 40명이 배추 200포기를 함께 절이고 버무렸어요. 완성한 김치는 지역 홀몸 어르신 30가구에 전달했습니다.' },
  { title: '외국인 근로자 한국어 교실 수료식', date: '12월 20일(토)', text: '석 달 동안 주말마다 공부한 수강생 18명이 수료증을 받았어요. 수료생들이 직접 쓴 한국어 편지도 함께 읽었습니다.' }
];
const nl = Object.assign({
  issue: `${now.getFullYear()}년 ${now.getMonth() + 1}월호`,
  title: '이달의 센터 소식',
  greeting: '안녕하세요. 한 해의 끝자락, 따뜻한 손길이 모인 한 달이었습니다. 이번 달 센터에서 있었던 일들을 전해 드려요.',
  schedule: '1월 10일(토) | 겨울 한국어 교실 개강\n1월 17일(토) | 설맞이 전통 놀이 체험\n1월 24일(토) | 외국인 근로자 무료 법률 상담',
  style: 'clean', imgMode: 'embed', quality: 'normal',
  address: '', phone: '', email: '', web: '', logoUrl: '',
  optout: '더 이상 받지 않으시려면 이 메일에 "수신 거부"라고 회신해 주세요.',
  events: SAMPLE_EVENTS.map(e => Object.assign({ id: uid(), urls: ['', ''], sample: true }, e))
}, store.get('cn.nl.v1', {}));
nl.events.forEach(e => { e.urls = Array.isArray(e.urls) ? e.urls.concat(['', '']).slice(0, 2) : ['', '']; });
const pics = new Map(); // 행사 id → [{canvas, processed, faces, ver}]
const save = () => { const ok = store.set('cn.nl.v1', nl); if (!ok) note('#nlSaveNote', '이 브라우저에 소식지 글을 저장하지 못했어요.'); };

// ---------- 색 ----------
const rgb = h => K.hexToRgb(h);
const hex = a => '#' + a.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
const mix = (h, h2, t) => { const a = rgb(h), b = rgb(h2); return hex(a.map((v, i) => v + (b[i] - v) * t)); };
function palette() {
  const c = App.center.color || '#1a7f6b';
  // 글자색으로 쓸 때는 흰 바탕에서 읽히도록 어둡게
  const lumOf = h => { const [r, g, b] = rgb(h).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  let ink = c; for (let i = 0; i < 8 && lumOf(ink) > 0.18; i++) ink = mix(ink, '#000000', 0.18);
  return { c, on: K.onColor(c), ink, tint: mix(c, '#ffffff', 0.9), tint2: mix(c, '#ffffff', 0.78), page: nl.style === 'soft' ? mix(c, '#ffffff', 0.92) : '#eef0f3' };
}

// ---------- 사진 → 메일용 이미지 ----------
const encCache = new WeakMap();
// ar: 세로/가로 비율로 가운데를 잘라 맞춤 (두 장을 나란히 놓을 때 높이를 맞추려고)
function encode(p, w, ar) {
  const q = nl.quality === 'small' ? 0.62 : 0.74, key = p.ver + ':' + w + ':' + q + ':' + (ar || 0);
  const hit = encCache.get(p); if (hit && hit.key === key) return hit.data;
  const src = p.processed;
  let sx = 0, sy = 0, sw = src.width, sh = src.height;
  if (ar) { if (sh / sw > ar) { sh = Math.round(sw * ar); sy = Math.round((src.height - sh) * 0.4); } else { sw = Math.round(sh / ar); sx = Math.round((src.width - sw) / 2); } }
  const s = Math.min(1, w / sw);
  const c = mk(Math.round(sw * s), Math.round(sh * s));
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(src, sx, sy, sw, sh, 0, 0, c.width, c.height);
  const data = { url: c.toDataURL('image/jpeg', q), w: c.width, h: c.height };
  encCache.set(p, { key, data });
  return data;
}
let logoCache = null;
function logoData() {
  const d = App.center.logoData; if (!d) return null;
  if (logoCache && logoCache.src === d) return logoCache;
  return null;
}
function prepLogo() {
  const d = App.center.logoData; if (!d) { logoCache = null; return Promise.resolve(); }
  if (logoCache && logoCache.src === d) return Promise.resolve();
  return new Promise(res => {
    const im = new Image();
    im.onload = () => {
      const h = 88, s = h / im.height, c = mk(Math.max(1, Math.round(im.width * s)), h);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      logoCache = { src: d, url: c.toDataURL('image/png'), w: Math.round(c.width / 2), h: h / 2 };
      res();
    };
    im.onerror = () => { logoCache = null; res(); };
    im.src = d;
  });
}
const okUrl = u => /^https:\/\/[^\s"'<>]+$/i.test(String(u || '').trim());

// 사진 한 장의 img 태그 (또는 자리 표시). n = 그 행사 안 사진 번호
function imgTag(ev, i, p, boxW, list, ar) {
  const mode = nl.imgMode;
  if (mode === 'url') {
    const u = (ev.urls[i] || '').trim();
    if (okUrl(u)) {
      const ratio = ar || (p ? p.processed.height / p.processed.width : 0.66);
      return `<img src="${esc(u)}" width="${boxW}" height="${Math.round(boxW * ratio)}" alt="${esc(ev.title)} 사진" style="display:block;width:${boxW}px;max-width:100%;height:auto;border:0;border-radius:8px">`;
    }
  }
  if (mode === 'embed' && p) {
    const d = encode(p, boxW * 2 > 1120 ? 1120 : boxW * 2, ar);
    list.push(d.url.length);
    return `<img src="${d.url}" width="${boxW}" height="${Math.round(boxW * d.h / d.w)}" alt="${esc(ev.title)} 사진" style="display:block;width:${boxW}px;max-width:100%;height:auto;border:0;border-radius:8px">`;
  }
  if (!p && !(mode === 'url' && (ev.urls[i] || '').trim())) return '';
  const pal = palette();
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td height="${Math.round(boxW * (ar || 0.5))}" align="center" valign="middle" bgcolor="${pal.tint}" style="background:${pal.tint};border:1px dashed ${pal.tint2};border-radius:8px;font-family:${FONT};font-size:13px;color:#667085">사진 ${i + 1} 자리</td></tr></table>`;
}

// ---------- 메일 HTML ----------
function buildEmail() {
  const pal = palette(), ce = App.center, sizes = [];
  const st = nl.style;
  const P = 'font-family:' + FONT + ';';
  const lg = nl.imgMode === 'url' ? (okUrl(nl.logoUrl) ? { url: nl.logoUrl.trim(), w: 0, h: 44 } : null) : (nl.imgMode === 'embed' ? logoData() : null);
  if (lg && nl.imgMode === 'embed') sizes.push(lg.url.length);
  const logoTag = lg ? `<img src="${esc(lg.url)}" ${lg.w ? `width="${lg.w}" ` : ''}height="${lg.h}" alt="${esc(ce.name || '센터 로고')}" style="display:block;height:${lg.h}px;width:auto;border:0">` : '';
  const headBg = st === 'clean' ? '#ffffff' : st === 'soft' ? pal.tint2 : pal.c, headOn = st === 'bold' ? pal.on : '#111111';
  const subOn = st === 'bold' ? (pal.on === '#ffffff' ? '#e8ecef' : '#333333') : '#5b6573';
  const chip = st === 'bold' && pal.on === '#ffffff' && lg;

  // 머리
  let h = '';
  if (st === 'clean') h += `<tr><td height="8" bgcolor="${pal.c}" style="background:${pal.c};font-size:0;line-height:0">&nbsp;</td></tr>`;
  h += `<tr><td bgcolor="${headBg}" style="background:${headBg};padding:${st === 'bold' ? '28px 32px 34px' : '24px 32px 26px'}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td valign="middle" style="${P}font-size:14px;font-weight:bold;color:${headOn}">${chip ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="#ffffff" style="background:#ffffff;border-radius:8px;padding:6px 10px">${logoTag}</td></tr></table>` : (logoTag || esc(ce.name || ''))}</td>
<td valign="middle" align="right" style="${P}font-size:13px;color:${subOn};white-space:nowrap">${esc(nl.issue)}</td>
</tr></table>
<div style="${P}font-size:${st === 'bold' ? 34 : 30}px;line-height:1.25;font-weight:bold;color:${st === 'bold' ? headOn : pal.ink};margin:${st === 'bold' ? 26 : 20}px 0 0;letter-spacing:-0.5px">${br(nl.title)}</div>
${logoTag && ce.name ? `<div style="${P}font-size:14px;color:${subOn};margin:8px 0 0">${esc(ce.name)}</div>` : ''}
</td></tr>`;
  if (st === 'clean') h += `<tr><td style="padding:0 32px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td height="1" bgcolor="#e4e7ec" style="background:#e4e7ec;font-size:0;line-height:0">&nbsp;</td></tr></table></td></tr>`;

  // 인사말
  if (nl.greeting.trim()) h += `<tr><td style="padding:26px 32px 6px;${P}font-size:16px;line-height:1.75;color:#333333">${br(nl.greeting)}</td></tr>`;

  // 이달의 소식
  const evs = nl.events.filter(e => (e.title || '').trim() || (e.text || '').trim());
  if (evs.length) h += `<tr><td style="padding:26px 32px 4px;${P}font-size:13px;font-weight:bold;letter-spacing:2px;color:${pal.ink}">이달의 소식</td></tr>`;
  evs.forEach((ev, k) => {
    const ps = (pics.get(ev.id) || []).slice(0, 2);
    const n = Math.max(ps.length, nl.imgMode === 'url' ? ev.urls.filter(u => okUrl(u)).length : 0);
    const inner = st === 'soft' ? 536 - 40 : 536;
    let photoRow = '';
    if (n === 1) {
      const t = imgTag(ev, 0, ps[0], inner, sizes);
      if (t) photoRow = `<tr><td style="padding:0 0 14px">${t}</td></tr>`;
    } else if (n >= 2) {
      const w = Math.floor((inner - 12) / 2);
      const a = imgTag(ev, 0, ps[0], w, sizes, 0.75), b = imgTag(ev, 1, ps[1], w, sizes, 0.75);
      photoRow = `<tr><td style="padding:0 0 14px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td width="${w}" valign="top">${a}</td><td width="12" style="font-size:0">&nbsp;</td><td width="${w}" valign="top">${b}</td></tr></table></td></tr>`;
    }
    const titleRow = `<tr><td style="padding:0 0 6px"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td width="4" bgcolor="${pal.c}" style="background:${pal.c};font-size:0;line-height:0">&nbsp;</td><td style="padding:0 0 0 10px;${P}font-size:20px;line-height:1.35;font-weight:bold;color:#111111">${esc(ev.title)}</td></tr></table></td></tr>`;
    const dateRow = (ev.date || '').trim() ? `<tr><td style="padding:0 0 8px 14px;${P}font-size:13px;color:${pal.ink};font-weight:bold">${esc(ev.date)}</td></tr>` : '';
    const textRow = (ev.text || '').trim() ? `<tr><td style="padding:0 0 0 14px;${P}font-size:15px;line-height:1.7;color:#444444">${br(ev.text)}</td></tr>` : '';
    const body = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${photoRow}${titleRow}${dateRow}${textRow}</table>`;
    if (st === 'soft') h += `<tr><td style="padding:12px 32px 10px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="${pal.tint}" style="background:${pal.tint};border-radius:12px;padding:20px">${body}</td></tr></table></td></tr>`;
    else h += `<tr><td style="padding:16px 32px ${k === evs.length - 1 ? 10 : 18}px">${body}</td></tr>` + (k < evs.length - 1 ? `<tr><td style="padding:0 32px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td height="1" bgcolor="#eceff2" style="background:#eceff2;font-size:0;line-height:0">&nbsp;</td></tr></table></td></tr>` : '');
  });

  // 다음 달 일정
  const rows = String(nl.schedule || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => { const m = l.split(/\s*[|｜]\s*/); return m.length > 1 ? [m[0], m.slice(1).join(' ')] : ['', l]; });
  if (rows.length) {
    const tr = rows.map((r, i) => `<tr><td width="132" valign="top" style="padding:11px 0 11px 16px;${P}font-size:14px;font-weight:bold;color:${pal.ink};${i ? 'border-top:1px solid ' + pal.tint2 + ';' : ''}">${esc(r[0])}</td><td valign="top" style="padding:11px 16px 11px 8px;${P}font-size:15px;color:#222222;${i ? 'border-top:1px solid ' + pal.tint2 + ';' : ''}">${esc(r[1])}</td></tr>`).join('');
    h += `<tr><td style="padding:22px 32px 4px;${P}font-size:13px;font-weight:bold;letter-spacing:2px;color:${pal.ink}">다가오는 일정</td></tr>
<tr><td style="padding:6px 32px 8px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${pal.tint}" style="background:${pal.tint};border-radius:10px">${tr}</table></td></tr>`;
  }

  // 아래쪽 연락처
  const fBg = st === 'clean' ? '#f6f7f9' : st === 'soft' ? pal.tint2 : pal.c, fOn = st === 'bold' ? pal.on : '#475467', fSub = st === 'bold' ? subOn : '#7a8594';
  const info = [];
  if (nl.address.trim()) info.push(esc(nl.address.trim()));
  const line2 = [nl.phone.trim() && '전화 ' + esc(nl.phone.trim()), nl.email.trim() && esc(nl.email.trim())].filter(Boolean).join(' · ');
  if (line2) info.push(line2);
  const line3 = [okUrl(nl.web) ? `<a href="${esc(nl.web.trim())}" style="color:${st === 'bold' ? fOn : pal.ink};text-decoration:underline">${esc(nl.web.trim().replace(/^https:\/\//, '').replace(/\/$/, ''))}</a>` : (nl.web.trim() ? esc(nl.web.trim()) : ''), ce.handle ? '인스타그램 @' + esc(ce.handle) : ''].filter(Boolean).join(' · ');
  if (line3) info.push(line3);
  h += `<tr><td style="padding:22px 0 0;font-size:0;line-height:0">&nbsp;</td></tr>
<tr><td bgcolor="${fBg}" style="background:${fBg};padding:24px 32px 26px;${P}font-size:13px;line-height:1.7;color:${fOn}">
${ce.name ? `<div style="font-size:15px;font-weight:bold;color:${st === 'bold' ? fOn : '#111111'};margin:0 0 6px">${esc(ce.name)}</div>` : ''}${info.join('<br>')}
${nl.optout.trim() ? `<div style="font-size:12px;color:${fSub};margin:12px 0 0">${br(nl.optout)}</div>` : ''}
</td></tr>`;

  h = h.replace(/<table role="presentation" width="100%"[^>]*>/g, t => t.includes(' style="') ? t.replace(' style="', ' style="width:100%;') : t.replace(/>$/, ' style="width:100%">'));
  const inner = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${pal.page}" style="background:${pal.page}"><tr><td align="center" style="padding:24px 10px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="width:100%;max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden">
${h}
</table></td></tr></table>`;
  const doc = `<!DOCTYPE html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc((ce.name ? ce.name + ' ' : '') + nl.issue + ' ' + nl.title)}</title></head>
<body style="margin:0;padding:0;background:${pal.page}">
${inner}
</body></html>`;
  return { doc, inner, bytes: new Blob([doc]).size, imgBytes: sizes.reduce((a, b) => a + b, 0), imgCount: sizes.length };
}

// ---------- 화면 ----------
function renderEvents() {
  const box = $('#nlEvents');
  box.innerHTML = nl.events.map((e, i) => `
<div class="nlev" data-id="${e.id}">
  <div class="nlevhead"><b>소식 ${i + 1}</b>${e.sample ? '<span class="tag">예시</span>' : ''}<span class="sp"></span>
    <button type="button" class="ghost sm" data-act="up" aria-label="소식 ${i + 1} 위로">위로</button>
    <button type="button" class="ghost sm" data-act="down" aria-label="소식 ${i + 1} 아래로">아래로</button>
    <button type="button" class="ghost sm" data-act="del" aria-label="소식 ${i + 1} 빼기">빼기</button></div>
  <label>제목<input type="text" data-k="title" value="${esc(e.title)}"></label>
  <label>날짜<input type="text" data-k="date" value="${esc(e.date)}" placeholder="예: 12월 13일(토)"></label>
  <label>짧은 글 (두세 문장)<textarea data-k="text" rows="3">${esc(e.text)}</textarea></label>
  <div class="nlpics" data-pics></div>
  <div class="btns" style="margin-top:8px"><label class="file">사진 넣기 (2장까지)<input type="file" accept="image/*" multiple data-act="pics"></label></div>
  <div class="nlurls" ${nl.imgMode === 'url' ? '' : 'hidden'}>
    <label>사진 1 웹 주소<input type="text" data-url="0" value="${esc(e.urls[0])}" placeholder="https://로 시작하는 사진 주소"></label>
    <label>사진 2 웹 주소<input type="text" data-url="1" value="${esc(e.urls[1])}" placeholder="https://로 시작하는 사진 주소"></label>
  </div>
</div>`).join('');
  nl.events.forEach(e => drawPics(e.id));
}
function drawPics(id) {
  const wrap = $(`.nlev[data-id="${id}"] [data-pics]`); if (!wrap) return;
  const ps = pics.get(id) || [];
  wrap.innerHTML = '';
  ps.forEach((p, j) => {
    const fig = document.createElement('div'); fig.className = 'nlpic';
    const cv = mk(10, 10); cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', `사진 ${j + 1}, 얼굴을 누르면 가림과 공개가 바뀌어요`);
    const s = 260 / p.canvas.width; cv.width = 260; cv.height = Math.round(p.canvas.height * s);
    const x = cv.getContext('2d'); x.drawImage(p.processed, 0, 0, cv.width, cv.height);
    p.faces.forEach(f => { x.lineWidth = 2; x.strokeStyle = f.hide ? '#e8251a' : '#1fae63'; x.strokeRect(f.x * s, f.y * s, f.w * s, f.h * s); });
    cv.addEventListener('click', ev => {
      const r = cv.getBoundingClientRect(), k = cv.width / r.width / s;
      const px = (ev.clientX - r.left) * k, py = (ev.clientY - r.top) * k;
      const f = p.faces.find(f => px >= f.x && px <= f.x + f.w && py >= f.y && py <= f.y + f.h);
      if (!f) return; f.hide = !f.hide; reprocess(p); drawPics(id); schedule();
    });
    const cap = document.createElement('div'); cap.className = 'nlpiccap';
    const hid = p.faces.filter(f => f.hide).length;
    cap.textContent = p.detected ? (p.faces.length ? `얼굴 ${p.faces.length}개 중 ${hid}개 가림` : '얼굴 없음') : '얼굴 찾는 중…';
    const del = document.createElement('button'); del.type = 'button'; del.className = 'ghost sm'; del.textContent = '빼기';
    del.setAttribute('aria-label', `사진 ${j + 1} 빼기`);
    del.addEventListener('click', () => { ps.splice(j, 1); drawPics(id); schedule(); });
    fig.append(cv, cap, del); wrap.appendChild(fig);
  });
}
function reprocess(p) { p.processed = p.faces.some(f => f.hide) ? K.applyFaces(p.canvas, p.faces, App.prefs.faceStyle, mk) : p.canvas; p.ver++; }
async function addPics(id, files, ready) {
  const list = pics.get(id) || []; pics.set(id, list);
  const ev = nl.events.find(e => e.id === id); if (ev && ev.sample) { delete ev.sample; save(); }
  const items = ready || [];
  if (!ready) for (const f of Array.from(files).filter(f => /^image\//.test(f.type) || /\.(jpe?g|png|webp)$/i.test(f.name))) {
    try {
      const im = await App.fileToImage(f);
      const s = Math.min(1, 1600 / Math.max(im.width, im.height));
      const cv = mk(Math.round(im.width * s), Math.round(im.height * s));
      cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
      items.push({ canvas: cv, faces: null });
    } catch (e) { note('#nlNote', f.name + ': ' + e.message); }
  }
  const room = 2 - list.length;
  if (items.length > room) note('#nlNote', '소식 하나에 사진은 2장까지 넣을 수 있어요. 앞의 사진만 넣었어요.');
  const added = items.slice(0, Math.max(0, room)).map(it => {
    const p = { canvas: it.canvas, processed: it.canvas, faces: it.faces || [], detected: !!it.faces, ver: 1 };
    if (it.faces) reprocess(p);
    list.push(p); return p;
  });
  renderEvents(); schedule();
  for (const p of added.filter(p => !p.detected)) await detect(p, id);
}
async function detect(p, id) {
  try {
    await App.loadFaceModel();
    const found = await K.findFaces(p.canvas, App.detectRaw, mk);
    p.faces = found.map(b => ({ x: b.x, y: b.y, w: b.w, h: b.h, score: b.score, hide: App.prefs.faceDefault !== 'show' }));
  } catch (e) { note('#nlNote', '얼굴을 자동으로 찾지 못했어요. 얼굴이 나온 사진은 카드뉴스 탭에서 직접 가린 뒤 "카드뉴스에서 가져오기"로 넣어 주세요.'); }
  p.detected = true; reprocess(p); drawPics(id); schedule();
}

// ---------- 미리보기 ----------
let timer = 0, last = null;
function schedule() { clearTimeout(timer); timer = setTimeout(renderPreview, 150); }
async function renderPreview() {
  await prepLogo();
  last = buildEmail();
  const pv = $('#nlPreview');
  pv.innerHTML = last.inner;
  const kb = n => n > 1048576 ? (n / 1048576).toFixed(1) + 'MB' : Math.max(1, Math.round(n / 1024)) + 'KB';
  let t = `메일 크기 약 ${kb(last.bytes)}`;
  if (nl.imgMode === 'embed' && last.imgCount) t += ` (사진 ${last.imgCount}장 ${kb(last.imgBytes)} 포함)`;
  note('#nlSize', t);
  $('#nlSize').classList.toggle('warn', last.bytes > 1500000);
  if (last.bytes > 1500000) note('#nlSizeWarn', '메일이 커서 받는 쪽에서 사진이 안 보이거나 잘릴 수 있어요. 사진 화질을 "작게"로 바꾸거나 사진 수를 줄여 주세요.');
  else note('#nlSizeWarn', '');
}

// ---------- 복사·저장 ----------
async function copyRich() {
  if (!last) await renderPreview();
  const html = last.inner, plain = $('#nlPreview').innerText;
  try {
    if (!(window.ClipboardItem && navigator.clipboard && navigator.clipboard.write)) throw new Error('no');
    await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([plain], { type: 'text/plain' }) })]);
    return note('#nlCopyNote', '소식지를 복사했어요. 네이버 메일 쓰기 화면 본문에 붙여 넣으세요.');
  } catch (e) { }
  const pv = $('#nlPreview'), r = document.createRange(), s = getSelection();
  s.removeAllRanges(); r.selectNodeContents(pv); s.addRange(r);
  let ok = false; try { ok = document.execCommand('copy'); } catch (e) { }
  if (ok) { s.removeAllRanges(); note('#nlCopyNote', '소식지를 복사했어요. 네이버 메일 쓰기 화면 본문에 붙여 넣으세요.'); }
  else note('#nlCopyNote', '미리보기 전체를 선택해 두었어요. Ctrl+C(맥은 ⌘+C)를 눌러 복사하세요.');
}
async function copySource() {
  if (!last) await renderPreview();
  try { await navigator.clipboard.writeText(last.doc); note('#nlCopyNote', 'HTML 소스를 복사했어요. 네이버 메일 쓰기 화면 오른쪽 아래에서 HTML을 누르고 붙여 넣으세요.'); }
  catch (e) { const t = $('#nlSrc'); t.hidden = false; t.value = last.doc; t.focus(); t.select(); note('#nlCopyNote', '아래 칸에 HTML 소스를 선택해 두었어요. Ctrl+C(맥은 ⌘+C)로 복사하세요.'); }
}
const fname = () => ((App.center.name ? App.center.name + '-' : '') + nl.issue + '-소식지').replace(/[\\/:*?"<>|\s]+/g, '-').replace(/-+/g, '-').slice(0, 60);
async function saveFile(name, blob, okMsg) {
  const dl = App.dl;
  if (!dl) return note('#nlCopyNote', '여기서는 파일을 저장할 수 없어요. "HTML 소스 복사"를 써 주세요.');
  try { await dl.save({ filename: name, data: blob }); note('#nlCopyNote', okMsg); }
  catch (e) { const c = e && e.code; note('#nlCopyNote', c === 'declined' ? '저장을 취소했어요.' : c === 'rate_limited' ? '저장 창이 이미 열려 있어요. 잠시 뒤 다시 눌러 주세요.' : '파일을 저장하지 못했어요. "HTML 소스 복사"를 써 주세요.'); }
}
async function saveHtml() { if (!last) await renderPreview(); saveFile(fname() + '.html', new Blob([last.doc], { type: 'text/html' }), 'HTML 파일을 저장했어요.'); }
async function savePhotos() {
  const all = []; nl.events.forEach((e, i) => (pics.get(e.id) || []).forEach((p, j) => all.push({ n: `소식${i + 1}-사진${j + 1}.jpg`, p })));
  if (!all.length) return note('#nlCopyNote', '저장할 사진이 없어요.');
  if (!window.JSZip) return note('#nlCopyNote', '묶음 저장 도구를 불러오지 못했어요.');
  const z = new JSZip();
  for (const a of all) { const d = encode(a.p, 1120).url; z.file(a.n, d.split(',')[1], { base64: true }); }
  saveFile(fname() + '-사진.zip', await z.generateAsync({ type: 'blob' }), `얼굴을 가린 사진 ${all.length}장을 묶어서 저장했어요.`);
}

// ---------- AI로 글 다듬기 ----------
let busy = false;
async function aiPolish() {
  const ai = App.ai;
  if (!ai) return note('#nlAiNote', '여기서는 AI를 쓸 수 없어요. 글을 직접 고쳐 주세요.');
  if (busy) return; busy = true; const b = $('#nlAi'); b.disabled = true; b.textContent = '쓰는 중…';
  try {
    const evs = nl.events.map((e, i) => `${i + 1}. 제목: ${e.title}\n   날짜: ${e.date}\n   메모: ${e.text}`).join('\n');
    const prompt = `너는 복지관·지역 센터의 소식지 담당자다. 이메일로 보내는 월간 소식지 글을 한국어로 다듬어라.
규칙:
- 적힌 사실만 쓴다. 숫자·이름·장소를 지어내지 않는다.
- 이용자·직원 개인 이름, 연락처, 개인 사연·건강·국적처럼 사람을 알아볼 수 있는 정보는 넣지 않는다. 이모지는 쓰지 않는다.
- greeting: 센터가 받는 분들께 건네는 인사말 2~3문장. 계절감은 ${nl.issue} 기준으로, 과하지 않게.
- texts: 소식마다 2~3문장, 각 120자 이내. 무엇을 했고 어떤 의미가 있었는지 따뜻하고 담백하게. 소식 순서대로.
JSON만 답한다: {"greeting":"","texts":[]}

센터 이름: ${App.center.name || '(없음)'}
소식지: ${nl.issue} ${nl.title}
지금 인사말: ${nl.greeting}
소식:
${evs}`;
    const r = await ai.json(prompt);
    const str = v => typeof v === 'string' ? v.trim() : '';
    let changed = 0;
    if (str(r && r.greeting)) { nl.greeting = str(r.greeting); changed++; }
    (r && Array.isArray(r.texts) ? r.texts : []).forEach((t, i) => { if (nl.events[i] && str(t)) { nl.events[i].text = str(t); changed++; } });
    if (!changed) { note('#nlAiNote', '글을 다듬지 못했어요. 잠시 뒤 다시 눌러 주세요.'); return; }
    save(); $('#nl_greeting').value = nl.greeting; renderEvents(); schedule();
    note('#nlAiNote', '인사말과 소식 글을 다듬었어요. 사실과 다른 곳이 없는지 한 번 읽어 주세요.');
  } catch (e) {
    note('#nlAiNote', e && e.userMessage ? e.userMessage : e && e.code === 'not_granted' ? 'AI 사용을 허용하지 않아 다듬지 못했어요.' : e && e.code === 'rate_limited' ? '요청이 많아 지금은 다듬지 못했어요. 잠시 뒤 다시 눌러 주세요.' : '글을 다듬지 못했어요. 잠시 뒤 다시 눌러 주세요.');
  } finally { busy = false; b.disabled = false; b.textContent = 'AI로 글 다듬기'; }
}

// ---------- 카드뉴스에서 가져오기 ----------
function fromCards() {
  const s = App.snapshot();
  if (s.sample) return note('#nlNote', '카드뉴스 탭에 내 사진을 먼저 넣어 주세요. 지금은 예시만 있어요.');
  const e = { id: uid(), title: s.ev.name || '', date: s.ev.date || '', text: s.ev.desc || '', urls: ['', ''] };
  nl.events = nl.events.filter(x => !x.sample);
  nl.events.push(e); save();
  addPics(e.id, null, s.photos.slice(0, 2).map(p => ({ canvas: p.canvas, faces: p.faces })));
  note('#nlNote', `카드뉴스의 "${e.title}" 내용과 사진 ${Math.min(2, s.photos.length)}장을 가져왔어요. 얼굴 가림도 카드뉴스에서 정한 그대로예요.`);
}

// ---------- 묶기 ----------
function bind() {
  const fields = ['issue', 'title', 'greeting', 'schedule', 'address', 'phone', 'email', 'web', 'logoUrl', 'optout'];
  fields.forEach(k => { const el = $('#nl_' + k); if (!el) return; el.value = nl[k] || ''; el.addEventListener('input', () => { nl[k] = el.value; save(); schedule(); }); });
  const seg = (id, key, items) => {
    const box = $(id);
    box.innerHTML = items.map(([v, t]) => `<button type="button" data-v="${v}" aria-pressed="${nl[key] === v}" class="${nl[key] === v ? 'on' : ''}">${t}</button>`).join('');
    box.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return; nl[key] = b.dataset.v; save();
      $$(id + ' button').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
      if (key === 'imgMode') { renderEvents(); modeHelp(); }
      schedule();
    });
  };
  seg('#nlStyle', 'style', [['clean', '깔끔한 흰 바탕'], ['soft', '연한 색 상자'], ['bold', '진한 머리']]);
  seg('#nlImg', 'imgMode', [['embed', '메일 안에 넣기'], ['url', '사진 웹 주소 쓰기'], ['none', '자리만 표시']]);
  seg('#nlQ', 'quality', [['normal', '보통'], ['small', '작게']]);
  modeHelp();
  const evBox = $('#nlEvents');
  evBox.addEventListener('input', e => {
    const card = e.target.closest('.nlev'); if (!card) return; const ev = nl.events.find(x => x.id === card.dataset.id); if (!ev) return;
    if (e.target.dataset.k) ev[e.target.dataset.k] = e.target.value;
    if (e.target.dataset.url) ev.urls[+e.target.dataset.url] = e.target.value;
    if (ev.sample) { delete ev.sample; const t = card.querySelector('.tag'); if (t) t.remove(); }
    save(); schedule();
  });
  evBox.addEventListener('change', e => { if (e.target.dataset.act === 'pics') { const card = e.target.closest('.nlev'); addPics(card.dataset.id, e.target.files); e.target.value = ''; } });
  evBox.addEventListener('click', e => {
    const b = e.target.closest('button[data-act]'); if (!b) return;
    const id = b.closest('.nlev').dataset.id, i = nl.events.findIndex(x => x.id === id);
    if (b.dataset.act === 'del') { nl.events.splice(i, 1); pics.delete(id); }
    else { const j = i + (b.dataset.act === 'up' ? -1 : 1); if (j < 0 || j >= nl.events.length) return; [nl.events[i], nl.events[j]] = [nl.events[j], nl.events[i]]; }
    save(); renderEvents(); schedule();
  });
  $('#nlAdd').addEventListener('click', () => { nl.events.push({ id: uid(), title: '', date: '', text: '', urls: ['', ''] }); save(); renderEvents(); schedule(); const last = $$('#nlEvents .nlev').pop(); if (last) last.querySelector('input').focus(); });
  $('#nlFromCards').addEventListener('click', fromCards);
  $('#nlAi').addEventListener('click', aiPolish);
  $('#nlCopy').addEventListener('click', copyRich);
  $('#nlCopySrc').addEventListener('click', copySource);
  $('#nlSaveHtml').addEventListener('click', saveHtml);
  $('#nlSavePics').addEventListener('click', savePhotos);
  document.addEventListener('cn:center', schedule);
  // 탭
  const tabs = $$('#modeTabs button');
  const show = m => {
    tabs.forEach(t => { const on = t.dataset.mode === m; t.classList.toggle('on', on); t.setAttribute('aria-selected', on); });
    $('#cardMode').hidden = m !== 'cards'; $('#nlMode').hidden = m !== 'nl';
    store.set('cn.mode.v1', m);
    if (m === 'nl') schedule();
  };
  tabs.forEach(t => t.addEventListener('click', () => show(t.dataset.mode)));
  show(store.get('cn.mode.v1', 'cards') === 'nl' ? 'nl' : 'cards');
}
function modeHelp() {
  const m = nl.imgMode;
  note('#nlImgHelp', m === 'embed' ? '사진을 작게 줄여 메일 본문에 바로 넣어요. 따로 올릴 곳이 없어도 되지만, 받는 메일 서비스에 따라 사진이 안 보일 수 있어요(지메일은 이런 사진을 보여 주지 않아요). 꼭 나에게 먼저 보내 확인해 주세요.'
    : m === 'url' ? '블로그·홈페이지에 올린 사진의 주소(https로 시작)를 소식마다 적어요. 어느 메일에서나 가장 잘 보여요. 주소를 적지 않은 사진은 자리만 표시돼요.'
    : '사진 자리만 표시해요. "사진만 따로 저장"으로 받은 사진을 네이버 메일 편집기에서 그 자리에 직접 넣으세요.');
  $('#nlLogoUrlBox').hidden = m !== 'url';
  $('#nlQBox').hidden = m !== 'embed';
}
bind(); renderEvents(); schedule();
window.__nl = { nl, pics, buildEmail, addPics, renderPreview, prepLogo };
}
