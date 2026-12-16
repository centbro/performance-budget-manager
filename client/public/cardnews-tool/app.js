{
const K = window.CardKit;
const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
};

// ---------- 상태 ----------
const center = Object.assign({ name: '', color: '#1a7f6b', handle: '', logoData: '', logoPos: 'tl', logoSize: 100 }, store.get('cn.center.v1', {}));
const prefs = Object.assign({ size: 'portrait', template: 'full', font: 'pre', faceStyle: 'mosaic', faceDefault: 'hide', aiPhotos: true, aiOrder: true }, store.get('cn.prefs.v1', {}));
const ev = { name: '다문화 가족 김장 나눔 한마당', date: '12월 13일(토)', place: '센터 2층 강당', who: '결혼이민자 가족 40명', desc: '배추 200포기를 함께 절이고 버무렸어요. 베트남·몽골·필리핀 가족들이 고향 김치 이야기도 나눴습니다. 완성한 김치는 지역 홀몸 어르신 30가구에 전달했어요. 아이들은 옆 교실에서 김치 그림 그리기에 참여했습니다.' };
const text = { coverTitle: '다문화 가족 김장 나눔\n현장 스케치', coverSub: '12월 13일(토) · 센터 2층 강당', endTitle: '함께해 주셔서 감사합니다', endBody: '완성한 김치는 지역 어르신 30가구에 전달했어요. 다음 프로그램 소식도 계속 전해 드릴게요.', insta: '' };
let photos = [];
let sel = null, addMode = false, sampleMode = true, logoImg = null;
let cards = [], geos = [];
let ai = null, dl = null, aiOk = false, capBusy = false;

// ---------- 예시 사진 (내 사진을 넣으면 사라짐) ----------
function samplePhoto(seed) {
  const W = 1600, H = 1200, c = mk(W, H), x = c.getContext('2d');
  const pals = [['#f6d7a7', '#e98a5a', '#3d6b5c'], ['#cfe3e8', '#7fb7c9', '#2f4858'], ['#f2e2c9', '#c96f53', '#55433b']];
  const p = pals[seed % 3];
  const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, p[0]); g.addColorStop(1, p[1]); x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.fillStyle = 'rgba(255,255,255,0.25)'; for (let i = 0; i < 6; i++) x.fillRect(80 + i * 260, 120, 160, 260);
  x.fillStyle = p[2]; x.fillRect(0, H * 0.72, W, H * 0.28);
  const skins = ['#f1c9a5', '#d9a47c', '#b97f57', '#8a5a3c'];
  const shirts = ['#e8251a', '#2a6fdb', '#f2b705', '#1a7f6b', '#ffffff', '#7a4fbf'];
  const n = 5 + (seed % 3);
  for (let i = 0; i < n; i++) {
    const cx = W * (0.12 + 0.76 * i / (n - 1)), cy = H * (0.42 + ((i * 37 + seed * 13) % 9) / 90);
    x.fillStyle = shirts[(i + seed) % shirts.length];
    x.beginPath(); x.ellipse(cx, cy + 250, 120, 190, 0, 0, Math.PI * 2); x.fill();
    x.fillStyle = skins[(i * 3 + seed) % 4];
    x.beginPath(); x.arc(cx, cy, 78, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#2b2018'; x.beginPath(); x.arc(cx, cy - 22, 80, Math.PI, Math.PI * 2); x.fill();
  }
  x.fillStyle = '#e9e2d4'; x.fillRect(W * 0.08, H * 0.7, W * 0.84, 70);
  x.fillStyle = '#c0392b'; for (let i = 0; i < 7; i++) { x.beginPath(); x.ellipse(W * 0.14 + i * 200, H * 0.69, 70, 36, 0, 0, Math.PI * 2); x.fill(); }
  return c;
}
function loadSamples() {
  const caps = ['배추 200포기를 함께 절이고 버무렸어요.', '베트남·몽골·필리핀 가족들이 고향 김치 이야기를 나눴어요.', '완성한 김치는 지역 홀몸 어르신 30가구에 전달했어요.'];
  photos = [0, 1, 2].map(i => {
    const cv = samplePhoto(i);
    return { id: 'sample' + i, name: '예시 사진 ' + (i + 1), canvas: cv, processed: cv, faces: [], view: { zoom: 1, fx: 0.5, fy: 0.5 }, caption: caps[i], capSrc: 'user', detected: true, sample: true };
  });
  sel = photos[0].id;
}

// ---------- 센터 설정 ----------
function saveCenter() { if (!store.set('cn.center.v1', center)) setNote('#centerNote', '이 브라우저에 저장할 수 없어요. 로고 파일이 너무 크면 작게 줄여 다시 올려 주세요.'); document.dispatchEvent(new Event('cn:center')); }
function savePrefs() { store.set('cn.prefs.v1', prefs); }
function setNote(sel_, t) { const el = $(sel_); if (el) el.textContent = t; }
// 로고 배경을 투명하게: 가장자리에서 이어진 단색 배경을 지우고 남는 여백을 잘라낸다
function clearLogoBg(src) {
  const w = src.width, h = src.height;
  const c = mk(w, h), g = c.getContext('2d');
  g.drawImage(src, 0, 0);
  const img = g.getImageData(0, 0, w, h), d = img.data;
  const at = (x, y) => (y * w + x) * 4;
  // 가장자리 픽셀로 배경색 추정
  const edge = [];
  for (let x = 0; x < w; x++) { edge.push(at(x, 0), at(x, h - 1)); }
  for (let y = 1; y < h - 1; y++) { edge.push(at(0, y), at(w - 1, y)); }
  const clearEdge = edge.filter(i => d[i + 3] < 40).length;
  if (clearEdge < edge.length * 0.5) {
    const op = edge.filter(i => d[i + 3] >= 200);
    const med = k => { const a = op.map(i => d[i + k]).sort((p, q) => p - q); return a[a.length >> 1]; };
    if (op.length) {
      const bg = [med(0), med(1), med(2)];
      const dist = i => Math.max(Math.abs(d[i] - bg[0]), Math.abs(d[i + 1] - bg[1]), Math.abs(d[i + 2] - bg[2]));
      const HARD = 26, SOFT = 70;
      const near = op.filter(i => dist(i) <= HARD).length;
      if (near >= edge.length * 0.6) {
        const seen = new Uint8Array(w * h), q = [];
        edge.forEach(i => { const p = i >> 2; if (!seen[p] && d[i + 3] >= 40 && dist(i) <= SOFT) { seen[p] = 1; q.push(p); } else if (d[i + 3] < 40) seen[p] = 1; });
        while (q.length) {
          const p = q.pop(), i = p * 4, x = p % w, y = (p / w) | 0, dv = dist(i);
          if (dv <= HARD) d[i + 3] = 0;
          else {
            const a = Math.min(1, (dv - HARD) / (SOFT - HARD));
            for (let k = 0; k < 3; k++) d[i + k] = Math.max(0, Math.min(255, Math.round((d[i + k] - bg[k] * (1 - a)) / a)));
            d[i + 3] = Math.round(d[i + 3] * a);
            continue;
          }
          const nb = [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1];
          for (const n of nb) { if (n < 0 || seen[n]) continue; seen[n] = 1; if (d[n * 4 + 3] < 40 || dist(n * 4) <= SOFT) q.push(n); }
        }
        g.putImageData(img, 0, 0);
      }
    }
  }
  // 투명 여백 잘라내기
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[at(x, y) + 3] > 12) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return src;
  const m = 2, cx = Math.max(0, x0 - m), cy = Math.max(0, y0 - m), cw = Math.min(w, x1 + m + 1) - cx, ch = Math.min(h, y1 + m + 1) - cy;
  if (cw === w && ch === h) return c;
  const out = mk(cw, ch); out.getContext('2d').drawImage(c, cx, cy, cw, ch, 0, 0, cw, ch);
  return out;
}

function loadLogo() {
  if (!center.logoData) { logoImg = null; $('#logoPrev').innerHTML = '<span>로고 없음</span>'; $('#logoDel').hidden = true; return Promise.resolve(); }
  return new Promise(res => {
    const im = new Image();
    im.onload = () => {
      if (center.logoClean !== 2) {
        const c = mk(im.width, im.height); c.getContext('2d').drawImage(im, 0, 0);
        center.logoData = clearLogoBg(c).toDataURL('image/png'); center.logoClean = 2; delete center.logoBg; saveCenter();
        im.onload = null; loadLogo().then(res); return;
      }
      logoImg = im; $('#logoPrev').innerHTML = ''; $('#logoPrev').appendChild(im.cloneNode()); $('#logoDel').hidden = false; res(); };
    im.onerror = () => { logoImg = null; res(); };
    im.src = center.logoData;
  });
}
function centerSummary() {
  const bits = [];
  bits.push(center.name ? center.name : '센터 이름 없음');
  bits.push(center.logoData ? '로고 저장됨' : '로고 없음');
  $('#centerSum').textContent = bits.join(' · ');
}
function bindCenter() {
  $('#cName').value = center.name; $('#cHandle').value = center.handle; $('#cColor').value = center.color;
  $('#cLogoPos').value = center.logoPos; $('#cLogoSize').value = center.logoSize;
  $('#cName').addEventListener('input', e => { center.name = e.target.value.trim(); saveCenter(); centerSummary(); schedule(); });
  $('#cHandle').addEventListener('input', e => { center.handle = e.target.value.trim().replace(/^@/, ''); saveCenter(); schedule(); });
  $('#cColor').addEventListener('input', e => { center.color = e.target.value; saveCenter(); paintSwatches(); schedule(); });
  $('#cLogoPos').addEventListener('change', e => { center.logoPos = e.target.value; saveCenter(); schedule(); });
  $('#cLogoSize').addEventListener('input', e => { center.logoSize = +e.target.value; saveCenter(); schedule(); });
  $('#cLogo').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    const im = await fileToImage(f);
    const s = Math.min(1, 600 / Math.max(im.width, im.height));
    const c = mk(Math.max(1, Math.round(im.width * s)), Math.max(1, Math.round(im.height * s)));
    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    center.logoData = clearLogoBg(c).toDataURL('image/png'); center.logoClean = 2;
    saveCenter(); await loadLogo(); centerSummary(); schedule();
    setNote('#centerNote', '로고를 계정에 저장했어요. 다음에 열어도 자동으로 들어가요.');
    e.target.value = '';
  });
  $('#logoDel').addEventListener('click', async () => { center.logoData = ''; saveCenter(); await loadLogo(); centerSummary(); schedule(); });
  const sw = ['#1a7f6b', '#2a6fdb', '#e8251a', '#f2a300', '#7a4fbf', '#ec5d8f', '#14213d'];
  $('#swatches').innerHTML = sw.map(c => `<button type="button" class="sw" data-c="${c}" style="background:${c}" aria-label="색 ${c}"></button>`).join('');
  $('#swatches').addEventListener('click', e => { const b = e.target.closest('.sw'); if (!b) return; center.color = b.dataset.c; $('#cColor').value = center.color; saveCenter(); paintSwatches(); schedule(); });
  paintSwatches();
}
function paintSwatches() { $$('.sw').forEach(b => b.classList.toggle('on', b.dataset.c.toLowerCase() === center.color.toLowerCase())); }

// ---------- 행사 정보 & 문구 ----------
const evFields = ['name', 'date', 'place', 'who', 'desc'];
function bindEvent() {
  evFields.forEach(k => { const el = $('#e_' + k); el.value = ev[k]; el.addEventListener('input', () => { ev[k] = el.value; }); el.addEventListener('change', () => { if (sampleMode) return; fillCaps(); renderTextFields(); schedule(); }); });
  $('#genBtn').addEventListener('click', generateText);
  $('#reportBtn').addEventListener('click', () => $('#reportFile').click());
  $('#reportFile').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) fromReport(f); });
  const ap = $('#aiPhotos'); ap.checked = prefs.aiPhotos !== false; ap.addEventListener('change', () => { prefs.aiPhotos = ap.checked; savePrefs(); genHint(); });
  const ao = $('#aiOrder'); ao.checked = prefs.aiOrder !== false; ao.addEventListener('change', () => { prefs.aiOrder = ao.checked; savePrefs(); });
  genHint();
  $('#ruleBtn').addEventListener('click', () => { applyText(ruleText()); setNote('#genNote', '기본 문구로 채웠어요. 아래 문구 칸에서 바로 고칠 수 있어요.'); });
}
function josa(word, a, b) { const ch = (word || '').trim().slice(-1); if (!ch) return a; const code = ch.charCodeAt(0) - 0xac00; if (code < 0 || code > 11171) return a; return code % 28 ? a : b; }
function sentences(s) { return String(s || '').split(/(?<=[.!?。])\s+|\n+/).map(t => t.trim()).filter(Boolean); }
function ruleText() {
  const name = ev.name.trim() || '우리 센터 행사';
  const sub = [ev.date, ev.place].map(s => s.trim()).filter(Boolean).join(' · ');
  const ss = sentences(ev.desc);
  const generic = ['함께 웃고 이야기 나눈 시간', '모두가 주인공이었던 순간', '서로를 알아 가는 따뜻한 하루', '한 걸음 더 가까워진 이웃', '오늘을 함께 만든 분들'];
  const n = Math.max(0, photos.length - 1);
  const caps = []; for (let i = 0; i < n; i++) caps.push(ss[i] || generic[i % generic.length]);
  const who = ev.who.trim();
  const body = who ? `${who}${josa(who, '과', '와')} 함께한 ${name}. 다음 프로그램 소식도 계속 전해 드릴게요.` : `다음 프로그램 소식도 계속 전해 드릴게요.`;
  const tags = ['#' + name.replace(/\s+/g, ''), '#복지관소식', '#지역복지', '#함께하는복지', center.name ? '#' + center.name.replace(/\s+/g, '') : ''].filter(Boolean);
  const insta = [`[${name}]`, sub, '', ...ss, '', '함께해 주신 모든 분께 감사드립니다.', '', tags.join(' ')].join('\n');
  return { coverTitle: splitTitle(name) + '\n현장 스케치', coverSub: sub, captions: caps, endTitle: '함께해 주셔서 감사합니다', endBody: body, insta };
}
function splitTitle(s) { if (s.length <= 11) return s; const mid = s.lastIndexOf(' ', Math.ceil(s.length / 2) + 2); return mid > 3 ? s.slice(0, mid) + '\n' + s.slice(mid + 1) : s; }
function applyText(t) {
  text.coverTitle = t.coverTitle || text.coverTitle; text.coverSub = t.coverSub != null ? t.coverSub : text.coverSub;
  text.endTitle = t.endTitle || text.endTitle; text.endBody = t.endBody != null ? t.endBody : text.endBody; text.insta = t.insta || text.insta;
  (t.captions || []).forEach((c, i) => { const p = photos[i + 1]; if (p && c && p.capSrc !== 'user') { p.caption = c; p.capSrc = t.src || 'rule'; } });
  fillCaps(); renderTextFields(); schedule();
}
// 사진 카드 설명: 비어 있거나 기본 문구인 칸은 언제나 자동으로 채운다. 직접 고친 칸과 AI가 쓴 칸은 그대로 둔다.
function fillCaps() {
  const caps = ruleText().captions;
  photos.slice(1).forEach((p, i) => { if (!p.capSrc || p.capSrc === 'rule') { p.caption = caps[i]; p.capSrc = 'rule'; } });
}
function genHint() {
  const on = $('#aiPhotos') && $('#aiPhotos').checked;
  setNote('#genNote', on ? '얼굴을 가린 사진과 위에 적은 글을 AI에게 보내 장마다 사진에 맞는 설명을 써요. 이용자 이름은 적지 않는 게 좋아요.' : '사진은 보내지 않고 글만 AI에게 보내요. 이용자 이름은 적지 않는 게 좋아요.');
}
async function photoBlobs(list) {
  if (!(prefs.aiPhotos !== false) || !ai || !ai.limits) return [];
  const lim = await ai.limits().catch(() => null);
  if (!lim || !lim.images) return [];
  const max = Math.max(0, lim.images.maxCount || 0);
  const out = [];
  for (const p of list.slice(0, max)) {
    const src = p.processed, s = Math.min(1, 1024 / Math.max(src.width, src.height));
    const c = mk(Math.round(src.width * s), Math.round(src.height * s));
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    const b = await new Promise(r => c.toBlob ? c.toBlob(r, 'image/jpeg', 0.85) : r(null));
    if (!b) return [];
    out.push(b);
  }
  return out;
}
async function waitFaces() { for (let i = 0; i < 600 && (detecting || photos.some(p => !p.detected)); i++) await new Promise(r => setTimeout(r, 100)); }
function evInfo() {
  return `행사 이름: ${ev.name}
날짜: ${ev.date}
장소: ${ev.place}
대상·인원: ${ev.who}
행사 내용: ${ev.desc}
센터 이름: ${center.name || '(없음)'}`;
}
function capRule(n, k) {
  return `- captions: 사진 카드 ${n}장에 들어갈 설명 ${n}개, 카드 순서대로. 각 45자 이내, 한두 문장, 이야기 흐름이 이어지게.` + (k ? `
- 첨부한 사진 ${k}장은 사진 카드 앞에서부터 순서대로 하나씩 맞는다. 사진에 실제로 보이는 활동·장소·분위기를 살려 쓰고, 보이지 않는 것은 지어내지 않는다. 얼굴이 가려진 사람은 가려진 사실을 말하지 않는다. 사람의 외모·나이·국적·인종을 짐작해 쓰지 않는다.` + (k < n ? ` 사진이 없는 나머지 카드는 행사 내용으로 쓴다.` : '') : '');
}
// AI가 돌려준 사진 번호 순서(1부터)를 검사해 쓸 수 있는 순서로 만든다. 빠진 번호는 원래 순서대로 뒤에 붙인다.
function cleanOrder(order, n) {
  const seen = new Set(), out = [];
  (Array.isArray(order) ? order : []).forEach(v => { const k = Math.round(Number(v)); if (k >= 1 && k <= n && !seen.has(k)) { seen.add(k); out.push(k); } });
  for (let k = 1; k <= n; k++) if (!seen.has(k)) out.push(k);
  return out;
}
function orderEnabled(sent) { return prefs.aiOrder !== false && sent > 1 && !sampleMode; }
// 사진이 새로 들어오면, 앞서 AI 문구를 쓴 적이 있을 때 빈 설명만 AI로 채운다.
async function aiFillCaps() {
  if (!ai || !aiOk || capBusy || sampleMode) return;
  const list = photos.slice(1), idx = list.map((p, i) => (!p.capSrc || p.capSrc === 'rule') ? i : -1).filter(i => i >= 0);
  if (!idx.length) return;
  capBusy = true;
  setNote('#genNote', '새로 넣은 사진의 설명을 쓰는 중이에요…');
  try {
    await waitFaces();
    const targets = idx.map(i => list[i]);
    const imgs = await photoBlobs(targets);
    const ctx = list.map((p, i) => `${i + 2}장: ${idx.includes(i) ? '(새로 쓸 칸)' : p.caption}`).join('\n');
    const prompt = `너는 복지관·지역 센터의 SNS 담당자다. 카드뉴스의 사진 카드 설명 중 비어 있는 칸만 한국어로 채워라.
규칙:
- 적힌 사실과 사진에 보이는 것만 쓴다. 숫자·이름·장소를 지어내지 않는다.
- 이용자 이름, 연락처, 개인 사연처럼 사람을 알아볼 수 있는 정보는 넣지 않는다. 이모지는 쓰지 않는다.
${capRule(idx.length, imgs.length)}
- 앞뒤 카드와 이야기 흐름이 이어지게 쓴다.${imgs.length && prefs.aiOrder !== false ? `
- after: 새 사진마다 이야기 흐름상 몇 장 뒤에 들어가면 좋을지, 지금 카드 번호(1은 표지)로 하나씩 고른다. 행사 내용의 어느 대목을 보여 주는 사진인지 보고 그 대목이 있는 자리 근처로 넣는다. 모르면 맨 뒤 카드 번호를 쓴다.` : ''}
JSON만 답한다: {"captions":[]${imgs.length && prefs.aiOrder !== false ? ',"after":[]' : ''}}

${evInfo()}

지금 카드 설명:
${ctx}`;
    const r = await ai.json(prompt, imgs.length ? { images: imgs } : undefined);
    const caps = r && Array.isArray(r.captions) ? r.captions : [];
    targets.forEach((p, j) => { const c = typeof caps[j] === 'string' ? caps[j].trim() : ''; if (c && photos.includes(p) && (!p.capSrc || p.capSrc === 'rule')) { p.caption = c; p.capSrc = 'ai'; } });
    let moved = false;
    if (imgs.length && prefs.aiOrder !== false && r && Array.isArray(r.after)) {
      // 지금 순서에서 새 사진을 빼고, 고른 카드 뒤에 다시 끼운다 (카드 번호는 새 사진을 빼기 전 기준)
      const before = photos.slice();
      const place = new Map();
      targets.slice(0, imgs.length).forEach((p, j) => { const a = Math.round(Number(r.after[j])); if (a >= 1 && a <= before.length && before[a - 1] !== p) place.set(p, before[a - 1]); });
      if (place.size) {
        let rest = before.filter(p => !place.has(p));
        for (const [p, anchor] of place) { let at = rest.indexOf(anchor); if (at < 0 || targets.includes(anchor)) at = rest.length - 1; rest.splice(at + 1, 0, p); }
        if (rest.length === before.length && rest.some((p, i) => p !== before[i])) { photos = rest; moved = true; }
      }
    }
    fillCaps(); renderThumbs(); renderTextFields(); schedule();
    setNote('#genNote', moved ? '새 사진을 내용에 맞는 자리에 넣고 설명도 AI가 채웠어요. 순서는 사진 목록의 화살표로 바꿀 수 있어요.' : '새 사진 설명도 AI가 채웠어요. 사실과 다른 곳이 없는지 한 번 읽어 주세요.');
  } catch (e) {
    fillCaps(); renderTextFields(); schedule();
    setNote('#genNote', '새 사진 설명은 기본 문구로 채웠어요. 아래 칸에서 고칠 수 있어요.');
  } finally { capBusy = false; }
}
// ---------- 결과보고서 → 행사 정보 ----------
const REPORT_ERR = {
  locked: '암호가 걸린 파일이라 읽을 수 없어요. 암호를 풀고 다시 넣어 주세요.',
  distribution: '배포용으로 잠근 한글 문서라 읽을 수 없어요. 한글에서 PDF나 HWPX로 저장해 넣어 주세요.',
  old_format: '이 형식(DOC, ODT, RTF 등)은 바로 읽을 수 없어요. DOCX, HWPX, PDF로 저장해 넣어 주세요.',
  unknown_format: 'HWP, HWPX, DOCX, PDF, TXT 파일만 읽을 수 있어요.',
  scanned: '글자가 없는 PDF예요. 스캔한 문서는 읽을 수 없어 한글이나 워드 원본을 넣어 주세요.',
  empty: '파일에서 글자를 찾지 못했어요. 다른 형식으로 저장해 넣어 주세요.',
  no_pdfjs: 'PDF 읽기 도구를 불러오지 못했어요. 인터넷 연결을 확인하거나 한글·워드 파일을 넣어 주세요.',
  no_inflate: '이 브라우저에서는 HWP를 풀 수 없어요. 최신 크롬·엣지·사파리에서 열거나 HWPX·PDF로 넣어 주세요.'
};
let reportBusy = false;
async function fromReport(file) {
  if (reportBusy) return;
  const btn = $('#reportBtn'), note = m => setNote('#reportNote', m);
  if (!window.ReportReader) { note('보고서 읽기 도구를 불러오지 못했어요. 새로고침해 주세요.'); return; }
  reportBusy = true; btn.disabled = true; btn.textContent = '보고서 읽는 중…';
  try {
    let got;
    try { got = await ReportReader.read(file); }
    catch (e) { note(REPORT_ERR[e && e.code] || '파일을 읽지 못했어요. 다른 형식(PDF, HWPX, DOCX)으로 저장해 넣어 주세요.'); return; }
    if (!ai) { note('여기서는 AI를 쓸 수 없어 보고서를 정리하지 못했어요. 내용을 행사 정보 칸에 직접 적어 주세요.'); return; }
    const raw = ReportReader.scrub(got.text);
    const body = raw.length > 14000 ? raw.slice(0, 14000) + '\n…(뒷부분 생략)' : raw;
    note(`${got.kind} 보고서를 읽었어요. 공개해도 되는 내용만 골라 정리하는 중이에요…`);
    const prompt = `너는 복지관·지역 센터의 SNS 담당자다. 아래는 행사가 끝난 뒤 쓴 결과보고서다. 인스타그램·페이스북 카드뉴스를 만들 행사 정보를 뽑아라.
규칙:
- 이 글은 누구나 보는 공개 게시물에 쓰인다. 다음은 절대 옮기지 않는다: 참여자·직원·강사 개인 이름, 개인의 나이·국적·출신·사연·건강, 연락처, 주소, 주민번호·외국인등록번호, 예산·집행 금액·단가, 만족도 점수, 문제점·개선 사항·평가 같은 내부 내용, 결재·담당자 정보.
- 단체 수준 정보(예: "결혼이민자 가족 40명", "8개국 이주민")와 행사에서 한 활동은 써도 된다.
- 보고서에 없는 것은 지어내지 않는다. 모르면 빈 문자열로 둔다.
- name: 행사 이름 (보고서에 적힌 그대로, 30자 이내)
- date: 날짜와 요일, 시간이 있으면 짧게 (예: "12월 13일(토)")
- place: 장소 (짧게)
- who: 대상과 인원 (단체 수준으로)
- desc: 행사에서 실제로 한 일을 진행된 순서대로 4~6문장. 사진과 짝지을 수 있게 장면이 떠오르는 활동 위주로, 문장마다 한 장면. 공개해도 되는 성과(나눈 물품 수, 참여 가구 수 등)는 넣어도 된다.
JSON만 답한다: {"name":"","date":"","place":"","who":"","desc":""}

결과보고서 (${got.kind}):
${body}`;
    let r;
    try { r = await ai.json(prompt); }
    catch (e) { note(e && e.code === 'not_granted' ? 'AI 사용을 허용하지 않아 보고서를 정리하지 못했어요.' : e && e.code === 'rate_limited' ? '요청이 많아 지금은 정리하지 못했어요. 잠시 뒤 다시 넣어 주세요.' : '보고서를 정리하지 못했어요. 잠시 뒤 다시 넣어 주세요.'); return; }
    const str = v => typeof v === 'string' ? v.trim() : '';
    const filled = [];
    evFields.forEach(k => { const v = str(r && r[k]); if (v) { ev[k] = v; $('#e_' + k).value = v; filled.push(k); } });
    if (!filled.length) { note('보고서에서 행사 정보를 찾지 못했어요. 칸에 직접 적어 주세요.'); return; }
    note(`${got.kind} 보고서로 행사 정보를 채웠어요. 이름·금액 같은 개인·내부 정보는 빼고 옮겼으니, 칸을 한 번 읽어 보고 고칠 곳은 고쳐 주세요.`);
    if (!sampleMode) fillCaps();
    renderTextFields(); schedule();
    await generateText();
  } finally { reportBusy = false; btn.disabled = false; btn.textContent = '결과보고서 파일로 채우기'; }
}
async function generateText() {
  if (!ai) { applyText(ruleText()); setNote('#genNote', '여기서는 AI 문구를 쓸 수 없어 기본 문구로 채웠어요.'); return; }
  const n = Math.max(0, photos.length - 1);
  const btn = $('#genBtn'); btn.disabled = true; btn.textContent = '문구 만드는 중…';
  setNote('#genNote', '문구를 만드는 중이에요. 얼굴 가리기가 끝난 사진만 보내요.');
  await waitFaces();
  const reorder = !sampleMode && prefs.aiOrder !== false && photos.length > 1;
  const sentList = reorder ? photos.slice() : photos.slice(1);
  const imgs = sampleMode ? [] : await photoBlobs(sentList);
  const doOrder = reorder && orderEnabled(imgs.length);
  const userCaps = photos.slice(1).filter(p => p.capSrc === 'user');
  const prompt = `너는 복지관·지역 센터의 SNS 담당자다. 아래 행사 정보로 인스타그램·페이스북 카드뉴스 문구를 한국어로 써라.
규칙:
- 적힌 사실만 쓴다. 숫자·이름·장소를 지어내지 않는다.
- 이용자 이름, 연락처, 국적별 개인 사연처럼 사람을 알아볼 수 있는 정보는 넣지 않는다.
- 카드에 들어갈 문구에는 이모지를 쓰지 않는다.
- cover_title: 표지 큰 제목. 사람들이 멈춰서 볼 만한 문구로 2줄, 줄마다 12자 이내, 줄바꿈은 \\n. 행사 이름을 그대로 쓰지 말고 궁금하게 만들되 과장하지 않는다.
- cover_sub: 날짜와 장소를 "날짜 · 장소" 꼴로.
${doOrder ? `- 첨부한 사진은 ${imgs.length}장이고 올린 순서대로 사진 1, 사진 2 … 사진 ${imgs.length}이다. 올린 순서는 뜻이 없다.
- order: 사진 번호를 카드 순서대로 모두 한 번씩 적는다. 첫 번째는 표지 사진으로, 행사 전체를 가장 잘 보여 주는 사진(여러 사람이 함께 있거나 현수막·장소가 보이는 사진)을 고른다. 나머지는 행사 내용에 적힌 흐름(시작 → 활동 → 마무리) 순서로 놓는다. 행사 내용의 어느 대목을 보여 주는 사진인지 사진에 실제로 보이는 것으로 판단한다.
- captions: order의 두 번째부터 마지막 사진까지, 그 사진에 맞는 설명을 차례대로 쓴다 (${imgs.length - 1}개${n + 1 > imgs.length ? `, 그 뒤 사진이 없는 카드 ${n + 1 - imgs.length}장은 행사 내용으로 이어서` : ''}). 각 45자 이내, 한두 문장. 행사 내용에서 그 사진이 보여 주는 대목을 골라 쓰고, 사진에 보이지 않는 것은 지어내지 않는다. 얼굴이 가려진 사람은 가려진 사실을 말하지 않는다. 사람의 외모·나이·국적·인종을 짐작해 쓰지 않는다.` : capRule(n, imgs.length)}${userCaps.length && doOrder ? `
- 아래 사진은 사용자가 직접 쓴 설명이 있다. 표지로 고르지 말고 그 설명 내용에 맞는 자리에 놓으며, captions의 그 자리에는 빈 문자열을 넣는다:
${userCaps.map(p => `  사진 ${photos.indexOf(p) + 1}: ${p.caption}`).join('\n')}` : ''}
- end_title: 마지막 장 제목 20자 이내. end_body: 마지막 장 본문 70자 이내, 감사와 다음 소식 안내.
- insta: 게시물 본문 400자 이내, 이모지 3개 이하, 끝에 해시태그 6~8개.
JSON만 답한다: {${doOrder ? '"order":[],' : ''}"cover_title":"","cover_sub":"","captions":[],"end_title":"","end_body":"","insta":""}

${evInfo()}`;
  try {
    const r = await ai.json(prompt, imgs.length ? { images: imgs } : undefined);
    if (!r || typeof r !== 'object') throw new Error('empty');
    const str = v => typeof v === 'string' ? v : '';
    let moved = false;
    if (doOrder) {
      const sent = photos.slice(0, imgs.length), rest = photos.slice(imgs.length);
      const ord = cleanOrder(r.order, sent.length);
      const next = ord.map(k => sent[k - 1]).concat(rest);
      // 설명은 AI가 정한 순서의 사진에 붙여 둔다 (아래에서 표지를 바꿔도 짝이 어긋나지 않게)
      const capsIn = Array.isArray(r.captions) ? r.captions.map(str) : [];
      next.slice(1).forEach((p, i) => { const c = (capsIn[i] || '').trim(); if (c && p.capSrc !== 'user') { p.caption = c; p.capSrc = 'ai'; } });
      r.captions = [];
      // 직접 쓴 설명이 있는 사진이 표지로 가면 그 설명이 사라지니, 설명 없는 첫 사진을 표지로 올린다
      if (next[0].capSrc === 'user') { const j = next.findIndex(p => p.capSrc !== 'user'); if (j > 0) next.unshift(next.splice(j, 1)[0]); }
      moved = next.some((p, i) => p !== photos[i]);
      photos = next;
      if (moved) sel = photos[0].id;
      renderThumbs();
    }
    applyText({ coverTitle: str(r.cover_title).replace(/\\n/g, '\n'), coverSub: str(r.cover_sub), captions: Array.isArray(r.captions) ? r.captions.map(str) : [], src: 'ai', endTitle: str(r.end_title), endBody: str(r.end_body), insta: str(r.insta) });
    aiOk = true;
    setNote('#genNote', (moved ? '사진을 행사 내용에 맞게 다시 놓고 장마다 설명을 붙였어요. 순서가 마음에 안 들면 사진 목록의 화살표로 바꿔 주세요. ' : 'AI가 문구를 만들었어요. ') + '사진을 더 넣으면 그 사진 설명도 자동으로 써요. 사실과 다른 곳이 없는지 한 번 읽어 주세요.');
  } catch (e) {
    applyText(ruleText());
    const why = e && e.code === 'not_granted' ? 'AI 사용을 허용하지 않아' : e && e.code === 'rate_limited' ? '요청이 많아' : 'AI 문구를 받지 못해';
    setNote('#genNote', e && e.userMessage ? e.userMessage + ' 우선 기본 문구로 채웠어요.' : why + ' 기본 문구로 채웠어요.');
  } finally { btn.disabled = false; btn.textContent = 'AI로 문구 만들기'; }
}
function renderTextFields() {
  $('#t_coverTitle').value = text.coverTitle; $('#t_coverSub').value = text.coverSub;
  $('#t_endTitle').value = text.endTitle; $('#t_endBody').value = text.endBody; $('#t_insta').value = text.insta;
  const list = photos.slice(1);
  $('#capList').innerHTML = list.length ? list.map((p, i) => `<label class="cap"><span>${i + 2}장 사진 설명</span><textarea rows="2" data-id="${esc(p.id)}">${esc(p.caption || '')}</textarea></label>`).join('') : '<p class="muted">사진을 2장 이상 넣으면 장마다 설명 칸이 생겨요.</p>';
}
function bindTextFields() {
  ['coverTitle', 'coverSub', 'endTitle', 'endBody', 'insta'].forEach(k => $('#t_' + k).addEventListener('input', e => { text[k] = e.target.value; if (k !== 'insta') schedule(); }));
  $('#capList').addEventListener('input', e => { const ta = e.target.closest('textarea'); if (!ta) return; const p = photos.find(x => x.id === ta.dataset.id); if (p) { p.caption = ta.value; p.capSrc = 'user'; schedule(); } });
  $('#copyInsta').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(text.insta); setNote('#copyNote', '본문을 복사했어요.'); }
    catch (e) { $('#t_insta').select(); setNote('#copyNote', '글을 선택해 두었어요. 복사해서 쓰세요.'); }
  });
}

// ---------- 사진 & 얼굴 ----------
function fileToImage(f) {
  return new Promise((res, rej) => { const u = URL.createObjectURL(f); const im = new Image(); im.onload = () => { URL.revokeObjectURL(u); res(im); }; im.onerror = () => { URL.revokeObjectURL(u); rej(new Error('이미지를 열 수 없어요')); }; im.src = u; });
}
let faceReady = null;
function loadFaceModel() {
  if (faceReady) return faceReady;
  faceReady = (async () => {
    for (let i = 0; i < 100 && !window.faceapi; i++) await new Promise(r => setTimeout(r, 100));
    if (!window.faceapi) throw new Error('얼굴 찾기 도구를 불러오지 못했어요');
    const gl = await faceapi.tf.setBackend('webgl').catch(() => false);
    if (!gl) await faceapi.tf.setBackend('cpu');
    await faceapi.tf.ready();
    setNote('#faceStatus', '얼굴 찾기 도구 받는 중… (약 7MB, 처음 한 번만)');
    const r = await fetch('models/ssd.json'); if (!r.ok) throw new Error('얼굴 찾기 모델을 받지 못했어요');
    const m = await r.json();
    const bin = atob(m.data), buf = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
    faceapi.nets.ssdMobilenetv1.loadFromWeightMap(faceapi.tf.io.decodeWeights(buf.buffer, m.weights));
    return true;
  })();
  return faceReady;
}
async function detectRaw(cv) {
  const r = await faceapi.detectAllFaces(cv, new faceapi.SsdMobilenetv1Options({ minConfidence: 0.45, maxResults: 100 }));
  return r.map(d => ({ x: d.box.x, y: d.box.y, w: d.box.width, h: d.box.height, score: d.score }));
}
async function addFiles(files) {
  files = Array.from(files).filter(f => /^image\//.test(f.type) || /\.(jpe?g|png|webp|heic)$/i.test(f.name));
  if (!files.length) return;
  if (sampleMode) { photos = []; sampleMode = false; $('#sampleTag').hidden = true; }
  const room = 18 - photos.length;
  if (files.length > room) setNote('#photoNote', `인스타그램은 한 번에 20장까지라 사진은 18장까지만 넣었어요.`);
  for (const f of files.slice(0, Math.max(0, room))) {
    try {
      const im = await fileToImage(f);
      const s = Math.min(1, 1800 / Math.max(im.width, im.height));
      const cv = mk(Math.round(im.width * s), Math.round(im.height * s));
      cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
      const p = { id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: f.name, canvas: cv, processed: cv, faces: [], view: { zoom: 1, fx: 0.5, fy: 0.45 }, caption: '', detected: false };
      photos.push(p);
      if (!sel || !photos.find(x => x.id === sel)) sel = p.id;
    } catch (e) { setNote('#photoNote', f.name + ': ' + e.message); }
  }
  fillCaps(); renderThumbs(); renderTextFields(); schedule();
  runDetection();
  aiFillCaps();
}
let detecting = false;
async function runDetection() {
  if (detecting) return; detecting = true;
  try {
    setNote('#faceStatus', '얼굴 찾기 준비 중… (처음 한 번은 조금 걸려요)');
    await loadFaceModel();
    for (const p of photos) {
      if (p.detected) continue;
      setNote('#faceStatus', `얼굴 찾는 중… ${photos.indexOf(p) + 1} / ${photos.length}`);
      const found = await K.findFaces(p.canvas, detectRaw, mk);
      p.faces = found.map(b => ({ x: b.x, y: b.y, w: b.w, h: b.h, score: b.score, hide: prefs.faceDefault === 'hide' }));
      p.view = Object.assign({ zoom: 1 }, K.focusFromFaces(p.faces, p.canvas.width, p.canvas.height));
      p.detected = true;
      reprocess(p); renderThumbs(); if (p.id === sel) drawEditor(); schedule();
    }
    faceStatus();
  } catch (e) {
    setNote('#faceStatus', (e && e.message ? e.message : '얼굴 찾기에 실패했어요') + '. "얼굴 직접 추가"로 가릴 곳을 표시할 수 있어요.');
    photos.forEach(p => { p.detected = true; });
  } finally { detecting = false; if (photos.some(p => !p.detected)) runDetection(); }
}
function faceStatus() {
  const all = photos.reduce((a, p) => a + p.faces.length, 0), hid = photos.reduce((a, p) => a + p.faces.filter(f => f.hide).length, 0);
  setNote('#faceStatus', photos.length && !sampleMode ? `얼굴 ${all}개를 찾았고 그중 ${hid}개를 가렸어요. 놓친 얼굴은 직접 추가해 주세요.` : '');
}
function reprocess(p) { p.processed = p.faces.some(f => f.hide) ? K.applyFaces(p.canvas, p.faces, prefs.faceStyle, mk) : p.canvas; }
function renderThumbs() {
  $('#thumbs').innerHTML = photos.map((p, i) => {
    const hid = p.faces.filter(f => f.hide).length;
    const tag = !p.detected ? '찾는 중' : p.sample ? '예시' : p.faces.length ? `얼굴 ${p.faces.length} · 가림 ${hid}` : '얼굴 없음';
    return `<button type="button" class="th${p.id === sel ? ' on' : ''}" data-id="${esc(p.id)}"><canvas width="160" height="120"></canvas><b>${i === 0 ? '표지' : i + 1 + '장'}</b><span>${esc(tag)}</span></button>`;
  }).join('');
  $$('#thumbs .th').forEach(b => { const p = photos.find(x => x.id === b.dataset.id); K.drawPhoto(b.querySelector('canvas').getContext('2d'), p.processed, 0, 0, 160, 120, { zoom: 1, fx: 0.5, fy: 0.5 }); });
  $('#editorBox').hidden = !photos.length;
  drawEditor();
}
function current() { return photos.find(p => p.id === sel); }
function drawEditor() {
  const p = current(); const cv = $('#editor');
  if (!p) return;
  cv.width = p.processed.width; cv.height = p.processed.height;
  const x = cv.getContext('2d'); x.drawImage(p.processed, 0, 0);
  const lw = Math.max(3, p.canvas.width / 300);
  p.faces.forEach(f => {
    x.lineWidth = lw; x.setLineDash(f.hide ? [] : [lw * 3, lw * 2]);
    x.strokeStyle = f.hide ? '#e8251a' : '#2fd17a';
    x.strokeRect(f.x, f.y, f.w, f.h);
    const t = f.hide ? '가림' : '공개'; x.font = `700 ${Math.max(16, f.w / 4)}px sans-serif`;
    const tw = x.measureText(t).width, th = Math.max(16, f.w / 4) * 1.3;
    x.fillStyle = f.hide ? '#e8251a' : '#2fd17a'; x.fillRect(f.x, f.y - th, tw + 12, th);
    x.fillStyle = '#fff'; x.fillText(t, f.x + 6, f.y - th * 0.25);
  });
  $('#editorName').textContent = p.sample ? '예시 사진' : p.name;
  $('#addFace').classList.toggle('on', addMode);
  $('#addFace').textContent = addMode ? '그리기 끝내기' : '얼굴 직접 추가';
}
function bindPhotos() {
  $('#photoIn').addEventListener('change', e => { addFiles(e.target.files); e.target.value = ''; });
  const dz = $('#drop');
  ['dragenter', 'dragover'].forEach(t => dz.addEventListener(t, e => { e.preventDefault(); dz.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(t => dz.addEventListener(t, e => { e.preventDefault(); dz.classList.remove('over'); }));
  dz.addEventListener('drop', e => addFiles(e.dataTransfer.files));
  $('#thumbs').addEventListener('click', e => { const b = e.target.closest('.th'); if (!b) return; sel = b.dataset.id; addMode = false; renderThumbs(); });
  $('#hideAll').addEventListener('click', () => setAll(true));
  $('#showAll').addEventListener('click', () => setAll(false));
  $('#addFace').addEventListener('click', () => { addMode = !addMode; drawEditor(); });
  $('#moveL').addEventListener('click', () => move(-1));
  $('#moveR').addEventListener('click', () => move(1));
  $('#delPhoto').addEventListener('click', () => {
    const i = photos.findIndex(p => p.id === sel); if (i < 0) return;
    photos.splice(i, 1); sel = photos[Math.min(i, photos.length - 1)] ? photos[Math.min(i, photos.length - 1)].id : null;
    fillCaps(); renderThumbs(); renderTextFields(); faceStatus(); schedule();
  });
  $$('input[name=faceDefault]').forEach(r => { r.checked = r.value === prefs.faceDefault; r.addEventListener('change', () => { prefs.faceDefault = r.value; savePrefs(); }); });
  $$('input[name=faceStyle]').forEach(r => { r.checked = r.value === prefs.faceStyle; r.addEventListener('change', () => { prefs.faceStyle = r.value; savePrefs(); photos.forEach(reprocess); renderThumbs(); schedule(); }); });
  // 편집 캔버스: 누르면 가림/공개, 그리기 모드면 끌어서 상자 추가
  const cv = $('#editor'); let start = null, ghost = null;
  const pt = e => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * cv.width / r.width, y: (e.clientY - r.top) * cv.height / r.height }; };
  cv.addEventListener('pointerdown', e => {
    const p = current(); if (!p) return;
    const q = pt(e);
    if (addMode) { start = q; cv.setPointerCapture(e.pointerId); return; }
    const hit = p.faces.slice().reverse().find(f => q.x >= f.x && q.x <= f.x + f.w && q.y >= f.y && q.y <= f.y + f.h);
    if (!hit) return;
    if (hit.manual && hit.hide) p.faces.splice(p.faces.indexOf(hit), 1); else hit.hide = !hit.hide;
    reprocess(p); drawEditor(); renderThumbs(); faceStatus(); schedule();
  });
  cv.addEventListener('pointermove', e => {
    if (!start) return; const q = pt(e); drawEditor();
    const x = cv.getContext('2d'); x.setLineDash([]); x.lineWidth = Math.max(3, cv.width / 300); x.strokeStyle = '#ffd400';
    ghost = { x: Math.min(start.x, q.x), y: Math.min(start.y, q.y), w: Math.abs(q.x - start.x), h: Math.abs(q.y - start.y) };
    x.strokeRect(ghost.x, ghost.y, ghost.w, ghost.h);
  });
  const end = () => {
    if (!start) return; const p = current();
    if (p && ghost && ghost.w > 8 && ghost.h > 8) { p.faces.push(Object.assign(ghost, { hide: true, manual: true })); reprocess(p); renderThumbs(); faceStatus(); schedule(); }
    start = null; ghost = null; drawEditor();
  };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
}
function setAll(h) { const p = current(); if (!p) return; p.faces.forEach(f => f.hide = h); reprocess(p); drawEditor(); renderThumbs(); faceStatus(); schedule(); }
function move(d) { const i = photos.findIndex(p => p.id === sel), j = i + d; if (i < 0 || j < 0 || j >= photos.length) return; [photos[i], photos[j]] = [photos[j], photos[i]]; fillCaps(); renderThumbs(); renderTextFields(); schedule(); }

// ---------- 디자인 ----------
function bindDesign() {
  const seg = (id, key, items) => {
    const box = $(id);
    box.innerHTML = items.map(([v, l]) => `<button type="button" data-v="${v}" class="${prefs[key] === v ? 'on' : ''}">${l}</button>`).join('');
    box.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; prefs[key] = b.dataset.v; savePrefs(); box.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); schedule(true); });
  };
  seg('#segSize', 'size', [['portrait', '세로 4:5'], ['square', '정사각 1:1']]);
  seg('#segFont', 'font', Object.entries(K.FONTS).map(([k, f]) => [k, f.name]));
  const tb = $('#segTpl');
  if (!K.THEMES[prefs.template]) prefs.template = 'full';
  tb.innerHTML = Object.entries(K.THEMES).map(([k, t]) => `<button type="button" data-v="${k}" class="${prefs.template === k ? 'on' : ''}" aria-label="${t.name} 테마"><canvas width="216" height="270"></canvas>${t.name}</button>`).join('');
  tb.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    prefs.template = b.dataset.v; prefs.font = K.THEMES[b.dataset.v].font; savePrefs();
    tb.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
    $$('#segFont button').forEach(x => x.classList.toggle('on', x.dataset.v === prefs.font));
    schedule(true);
  });
}
// 테마 고르기 칸의 작은 미리보기 (지금 표지 사진과 제목으로)
function renderThemeTiles() {
  const cover = buildCards()[0], o = opts();
  $$('#segTpl canvas').forEach(cv => {
    const k = cv.parentElement.dataset.v;
    cv.height = Math.round(216 * o.H / o.W);
    try { K.render(cv.getContext('2d'), cover, Object.assign({}, o, { W: 216, H: cv.height, template: k, font: K.THEMES[k].font, fontReady: fontReady(K.THEMES[k].font) })); } catch (e) { }
  });
}

// ---------- 카드 만들고 그리기 ----------
function buildCards() {
  const list = [];
  const n = photos.length + 1 + (photos.length ? 0 : 1);
  list.push({ kind: 'cover', photo: photos[0] && photos[0].processed, pid: photos[0] && photos[0].id, title: text.coverTitle, sub: text.coverSub });
  photos.slice(1).forEach((p, i) => list.push({ kind: 'photo', photo: p.processed, pid: p.id, title: p.caption || '', page: i + 2, total: n, event: ev.name || '' }));
  list.push({ kind: 'end', title: text.endTitle, body: text.endBody, photo: photos[0] && photos[0].processed, view: photos[0] && photos[0].view });
  list.forEach(c => { const p = photos.find(x => x.id === c.pid); if (p) c.view = p.view; });
  return list;
}
function fontReady(k) {
  const g = K.FONTS[k] || K.FONTS.pre;
  try { return !document.fonts || !document.fonts.check || document.fonts.check(`${g.head} 40px ${g.family.split(',')[0]}`, '가나다'); } catch (e) { return true; }
}
function opts() {
  const [W, H] = prefs.size === 'square' ? [1080, 1080] : [1080, 1350];
  return { W, H, fontReady: fontReady(prefs.font), template: prefs.template, color: center.color, font: prefs.font, logo: logoImg, logoPos: center.logoPos, logoSize: center.logoSize, center: center.name, handle: center.handle };
}
async function ensureFonts() {
  if (!document.fonts || !document.fonts.load) return;
  const f = K.FONTS[prefs.font] || K.FONTS.pre;
  const all = [text.coverTitle, text.coverSub, text.endTitle, text.endBody, center.name, center.handle, ...photos.map(p => p.caption || ''), '0123456789/ ·@사진을 넣어 주세요'].join(' ');
  const fam = f.family.split(',')[0];
  try {
    await Promise.race([Promise.all([
      document.fonts.load(`${f.head} 60px ${fam}`, all),
      document.fonts.load(`700 40px "Pretendard Variable"`, all),
      document.fonts.load(`500 40px "Pretendard Variable"`, all),
      document.fonts.load(`800 40px "Pretendard Variable"`, all),
      ...[...new Set(Object.values(K.THEMES).map(t => t.font))].map(k => { const g = K.FONTS[k]; return document.fonts.load(`${g.head} 40px ${g.family.split(',')[0]}`, all); })
    ]), new Promise(r => setTimeout(r, 4000))]);
  } catch (e) { }
}
let timer = null, rebuild = false;
function schedule(full) { if (full) rebuild = true; clearTimeout(timer); timer = setTimeout(renderAll, 120); }
async function renderAll() {
  await ensureFonts();
  cards = buildCards();
  const o = opts(), box = $('#cards');
  const existing = $$('#cards .card');
  if (rebuild || existing.length !== cards.length) {
    rebuild = false;
    box.innerHTML = cards.map((c, i) => `<figure class="card" data-i="${i}"><canvas width="${o.W}" height="${o.H}"></canvas><figcaption><b>${i + 1}장${c.kind === 'cover' ? ' 표지' : c.kind === 'end' ? ' 마무리' : ''}</b>${c.photo ? `<label class="zoom">확대 <input type="range" min="1" max="2.5" step="0.05" value="${c.view ? c.view.zoom : 1}" data-i="${i}"></label>` : ''}<button type="button" class="ghost save1" data-i="${i}">이 장 저장</button></figcaption></figure>`).join('');
  }
  geos = [];
  $$('#cards .card').forEach((fig, i) => {
    const cv = fig.querySelector('canvas');
    if (cv.width !== o.W || cv.height !== o.H) { cv.width = o.W; cv.height = o.H; }
    geos[i] = K.render(cv.getContext('2d'), cards[i], o);
    const z = fig.querySelector('.zoom input'); if (z && cards[i].view) z.value = cards[i].view.zoom || 1;
  });
  $('#count').textContent = `카드 ${cards.length}장`;
  renderThemeTiles();
}
function renderOne(i) { const cv = $$('#cards .card canvas')[i]; if (cv) geos[i] = K.render(cv.getContext('2d'), cards[i], opts()); }
function bindPreview() {
  const box = $('#cards'); let drag = null;
  box.addEventListener('pointerdown', e => {
    const cv = e.target.closest('canvas'); if (!cv) return;
    const i = +cv.parentElement.dataset.i; const c = cards[i]; if (!c || !c.photo || !geos[i]) return;
    drag = { i, x: e.clientX, y: e.clientY, cv, v: c.view, fx: c.view.fx, fy: c.view.fy };
    cv.setPointerCapture(e.pointerId); cv.classList.add('grab');
  });
  box.addEventListener('pointermove', e => {
    if (!drag) return; const g = geos[drag.i]; if (!g) return;
    const r = drag.cv.getBoundingClientRect(), k = drag.cv.width / r.width;
    const dx = (e.clientX - drag.x) * k / g.scale, dy = (e.clientY - drag.y) * k / g.scale;
    const hx = g.sw / 2 / g.iw, hy = g.sh / 2 / g.ih;
    drag.v.fx = Math.min(1 - hx, Math.max(hx, (Math.min(1 - hx, Math.max(hx, drag.fx))) - dx / g.iw));
    drag.v.fy = Math.min(1 - hy, Math.max(hy, (Math.min(1 - hy, Math.max(hy, drag.fy))) - dy / g.ih));
    renderOne(drag.i);
  });
  const up = () => { if (drag) drag.cv.classList.remove('grab'); drag = null; };
  box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up);
  box.addEventListener('input', e => { const z = e.target.closest('.zoom input'); if (!z) return; const c = cards[+z.dataset.i]; if (c && c.view) { c.view.zoom = +z.value; renderOne(+z.dataset.i); } });
  box.addEventListener('click', e => { const b = e.target.closest('.save1'); if (b) saveOne(+b.dataset.i); });
  $('#prev').addEventListener('click', () => box.scrollBy({ left: -box.clientWidth * 0.8, behavior: 'smooth' }));
  $('#next').addEventListener('click', () => box.scrollBy({ left: box.clientWidth * 0.8, behavior: 'smooth' }));
  box.addEventListener('keydown', e => { if (e.key === 'ArrowRight') $('#next').click(); if (e.key === 'ArrowLeft') $('#prev').click(); });
}

// ---------- 저장 ----------
const toBlob = cv => new Promise(r => cv.toBlob(r, 'image/png'));
const safeName = () => (ev.name || '카드뉴스').replace(/[\\/:*?"<>|]/g, '').trim().slice(0, 40) || '카드뉴스';
function checkWarn() {
  const left = $$('#checks input').filter(c => !c.checked).length;
  setNote('#saveNote', left ? `확인하지 않은 개인정보 항목이 ${left}개 있어요. 올리기 전에 한 번 더 봐 주세요.` : '');
}
async function saveOne(i) {
  checkWarn();
  const cv = $$('#cards .card canvas')[i]; if (!cv) return;
  const blob = await toBlob(cv);
  const fn = `${safeName()}-${String(i + 1).padStart(2, '0')}.png`;
  if (!dl) return showFallback();
  try { await dl.save({ filename: fn, data: blob }); setNote('#saveNote', `${i + 1}장을 저장했어요.`); }
  catch (e) { handleSaveErr(e); }
}
async function saveAll() {
  checkWarn();
  if (!dl) return showFallback();
  const cvs = $$('#cards .card canvas');
  if (!window.JSZip) { setNote('#saveNote', '묶음 저장 도구를 불러오지 못했어요. 장마다 "이 장 저장"을 눌러 주세요.'); return; }
  const z = new JSZip();
  for (let i = 0; i < cvs.length; i++) z.file(`${safeName()}-${String(i + 1).padStart(2, '0')}.png`, await toBlob(cvs[i]));
  if (text.insta) z.file('게시물-본문.txt', text.insta);
  const blob = await z.generateAsync({ type: 'blob' });
  try { await dl.save({ filename: `${safeName()}-카드뉴스.zip`, data: blob }); setNote('#saveNote', `카드 ${cvs.length}장을 묶어서 저장했어요.`); }
  catch (e) { handleSaveErr(e); }
}
function handleSaveErr(e) {
  const c = e && e.code;
  if (c === 'declined') setNote('#saveNote', '저장을 취소했어요.');
  else if (c === 'rate_limited') setNote('#saveNote', '저장 창이 이미 열려 있어요. 잠시 뒤 다시 눌러 주세요.');
  else if (c === 'host_unavailable') { setNote('#saveNote', '이 앱에서는 파일을 저장할 수 없어요. 아래 이미지를 길게 눌러 저장하거나 컴퓨터 브라우저에서 열어 주세요.'); showFallback(); }
  else showFallback();
}
async function showFallback() {
  const cvs = $$('#cards .card canvas'); const box = $('#fallbackImgs');
  box.innerHTML = '';
  for (const cv of cvs) { const im = new Image(); im.src = URL.createObjectURL(await toBlob(cv)); im.alt = '카드 이미지'; box.appendChild(im); }
  $('#fallback').hidden = false;
  $('#fallback').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ---------- 소식지와 함께 쓰는 것 ----------
window.CardApp = {
  center, prefs, mk, fileToImage, loadFaceModel, detectRaw,
  get ai() { return ai; }, get dl() { return dl; },
  snapshot() { return { sample: sampleMode, ev: Object.assign({}, ev), photos: photos.map(p => ({ canvas: p.canvas, faces: p.faces.map(f => Object.assign({}, f)) })) }; }
};
// ---------- 시작 ----------
loadSamples();
bindCenter(); bindEvent(); bindTextFields(); bindPhotos(); bindDesign(); bindPreview();
$('#saveAll').addEventListener('click', saveAll);
$('#checks').addEventListener('change', checkWarn);
$('#closeFb').addEventListener('click', () => { $('#fallback').hidden = true; });
text.insta = ruleText().insta;
renderTextFields(); renderThumbs(); centerSummary();
loadLogo().then(() => schedule(true));
if (!center.name && !center.logoData) $('#centerBox').open = true;
(async () => {
  for (let i = 0; i < 50 && !(window.claude && window.claude.use); i++) await new Promise(r => setTimeout(r, 100));
  if (!(window.claude && window.claude.use)) { setNote('#genNote', '여기서는 AI 문구를 쓸 수 없어요. "기본 문구로 채우기"를 눌러 주세요.'); return; }
  window.claude.use('sample').then(s => { ai = s; if (!s) { $('#genBtn').hidden = true; setNote('#genNote', '여기서는 AI 문구를 쓸 수 없어요. "기본 문구로 채우기"를 눌러 주세요.'); } }).catch(() => { });
  window.claude.use('downloads').then(d => { dl = d; }).catch(() => { });
})();
document.fonts && document.fonts.ready && document.fonts.ready.then(() => schedule());
}
