// 카드뉴스 그리기 엔진: 브라우저와 Node(테스트) 양쪽에서 같은 코드로 씀
(function (root) {
  const FONTS = {
    pre: { family: '"Pretendard Variable", Pretendard, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif', head: 800, body: 500, name: '프리텐다드' },
    dohyeon: { family: '"Do Hyeon", "Pretendard Variable", Pretendard, sans-serif', head: 400, body: 400, name: '도현' },
    jua: { family: 'Jua, "Pretendard Variable", Pretendard, sans-serif', head: 400, body: 400, name: '주아' },
    bhs: { family: '"Black Han Sans", "Pretendard Variable", Pretendard, sans-serif', head: 400, body: 400, name: '검은고딕' },
    pen: { family: '"Nanum Pen Script", "Pretendard Variable", Pretendard, sans-serif', head: 400, body: 400, name: '손글씨', k: 1.3 },
    myeongjo: { family: '"Nanum Myeongjo", "Apple SD Gothic Neo", serif', head: 800, body: 400, name: '명조' }
  };
  // 테마: 모양과 색 쓰임새 묶음. font는 테마를 고를 때 같이 바뀌는 추천 글꼴
  const THEMES = {
    full: { name: '사진 가득', font: 'pre' },
    frame: { name: '흰 액자', font: 'pre' },
    block: { name: '컬러 블록', font: 'bhs' },
    polaroid: { name: '폴라로이드', font: 'pen' },
    magazine: { name: '매거진', font: 'myeongjo' },
    bubble: { name: '말풍선', font: 'jua' },
    dark: { name: '다크', font: 'bhs' },
    news: { name: '현장 소식', font: 'dohyeon' },
    pop: { name: '팝 스티커', font: 'bhs' },
    grid: { name: '모눈 노트', font: 'dohyeon' },
    pastel: { name: '파스텔', font: 'myeongjo' },
    frameover: { name: '사진 액자', font: 'myeongjo' },
    header: { name: '블랙 헤더', font: 'pre' }
  };
  const bodyFamily = '"Pretendard Variable", Pretendard, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';

  const pad2 = n => String(n || 0).padStart(2, '0');
  function hexToRgb(h) {
    h = (h || '#1a7f6b').replace('#', '');
    if (h.length === 3) h = h.split('').map(c => c + c).join('');
    const n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function lum(h) {
    const [r, g, b] = hexToRgb(h).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  function onColor(h) { return lum(h) > 0.42 ? '#111111' : '#ffffff'; }
  function rgba(h, a) { const [r, g, b] = hexToRgb(h); return `rgba(${r},${g},${b},${a})`; }
  function mix(h, h2, t) { const a = hexToRgb(h), b = hexToRgb(h2); return '#' + a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, '0')).join(''); }

  // 한 줄 폭에 맞게 줄바꿈 (띄어쓰기 우선, 긴 단어는 글자 단위)
  function wrap(ctx, text, maxW) {
    const out = [];
    String(text || '').split('\n').forEach(par => {
      const words = par.split(/\s+/).filter(Boolean);
      if (!words.length) { out.push(''); return; }
      let line = '';
      for (const w of words) {
        const t = line ? line + ' ' + w : w;
        if (ctx.measureText(t).width <= maxW) { line = t; continue; }
        if (line) out.push(line);
        if (ctx.measureText(w).width <= maxW) { line = w; continue; }
        line = '';
        for (const ch of w) {
          if (ctx.measureText(line + ch).width > maxW && line) { out.push(line); line = ch; } else line += ch;
        }
      }
      if (line) out.push(line);
    });
    while (out.length && out[out.length - 1] === '') out.pop();
    return out;
  }

  // 글자 크기를 줄여 가며 maxLines 안에 맞춤
  function fit(ctx, text, maxW, size, minSize, maxLines, fontFn) {
    let s = size, lines;
    for (; s >= minSize; s -= 2) {
      ctx.font = fontFn(s);
      lines = wrap(ctx, text, maxW);
      if (lines.length <= maxLines) return { size: s, lines };
    }
    ctx.font = fontFn(minSize);
    lines = wrap(ctx, text, maxW);
    if (lines.length > maxLines) {
      lines = lines.slice(0, maxLines);
      let last = lines[maxLines - 1];
      while (last.length > 1 && ctx.measureText(last + '…').width > maxW) last = last.slice(0, -1);
      lines[maxLines - 1] = last + '…';
    }
    return { size: minSize, lines };
  }

  function roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // 사진을 상자에 꽉 차게(cover) 그림. view = {zoom, fx, fy} (fx, fy: 0~1 초점)
  function drawPhoto(ctx, img, x, y, w, h, view, radius) {
    const iw = img.width, ih = img.height;
    view = view || {};
    const zoom = Math.max(1, view.zoom || 1);
    const s = Math.max(w / iw, h / ih) * zoom;
    const sw = w / s, sh = h / s;
    let cx = (view.fx == null ? 0.5 : view.fx) * iw, cy = (view.fy == null ? 0.5 : view.fy) * ih;
    let sx = Math.min(Math.max(cx - sw / 2, 0), iw - sw);
    let sy = Math.min(Math.max(cy - sh / 2, 0), ih - sh);
    ctx.save();
    if (radius) { roundRect(ctx, x, y, w, h, radius); ctx.clip(); }
    ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
    ctx.restore();
    return { scale: s, iw, ih, sw, sh };
  }

  // 로고가 어두운 색 위주인지 (사진 위에서 테두리 빛 색을 고르려고)
  function logoIsDark(logo) {
    if (logo.__dark !== undefined) return logo.__dark;
    let dark = false;
    try {
      const w = Math.min(64, logo.width), h = Math.max(1, Math.round(logo.height * w / logo.width));
      const c = (typeof document !== 'undefined' && document.createElement) ? document.createElement('canvas') : null;
      const cv = c;
      if (cv) {
        cv.width = w; cv.height = h; const g = cv.getContext('2d'); g.drawImage(logo, 0, 0, w, h);
        const d = g.getImageData(0, 0, w, h).data; let sum = 0, n = 0;
        for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 128) { sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; n++; }
        dark = n > 0 && sum / n < 110;
      } else if (logo.getContext) {
        const d = logo.getContext('2d').getImageData(0, 0, logo.width, logo.height).data; let sum = 0, n = 0;
        for (let i = 0; i < d.length; i += 16) if (d[i + 3] > 128) { sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; n++; }
        dark = n > 0 && sum / n < 110;
      }
    } catch (e) { dark = false; }
    try { logo.__dark = dark; } catch (e) {}
    return dark;
  }

  function drawLogo(ctx, logo, o, W, H, u, pos) {
    if (!logo) return;
    const scale = (o.logoSize || 100) / 100 * (o.inner ? 0.72 : 1);
    const maxW = 230 * u * scale, maxH = 96 * u * scale;
    const k = Math.min(maxW / logo.width, maxH / logo.height);
    const lw = logo.width * k, lh = logo.height * k;
    const pad = 0, m = (o.logoInset || 44) * u;
    const bw = lw + pad * 2, bh = lh + pad * 2;
    pos = pos || o.logoPos || 'tl';
    const x = pos.includes('r') ? W - m - bw : m;
    const y = pos.includes('b') ? H - m - bh : m;
    ctx.save();
    if (o.logoBg) {
      const dark = logoIsDark(logo);
      ctx.shadowColor = dark ? 'rgba(255,255,255,0.85)' : 'rgba(0,0,0,0.35)';
      ctx.shadowBlur = (dark ? 10 : 12) * u; ctx.shadowOffsetY = dark ? 0 : 2 * u;
    }
    ctx.drawImage(logo, x + pad, y + pad, lw, lh);
    if (o.logoBg && logoIsDark(logo)) ctx.drawImage(logo, x + pad, y + pad, lw, lh);
    ctx.restore();
  }

  function pill(ctx, text, x, y, u, bg, fg, alignRight) {
    ctx.font = `700 ${26 * u}px ${bodyFamily}`;
    const tw = ctx.measureText(text).width;
    const w = tw + 40 * u, h = 50 * u;
    const px = alignRight ? x - w : x;
    ctx.fillStyle = bg;
    roundRect(ctx, px, y, w, h, h / 2);
    ctx.fill();
    if (/^rgba\(0,0,0/.test(bg)) { ctx.lineWidth = 1.5 * u; ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.stroke(); }
    ctx.fillStyle = fg;
    ctx.textBaseline = 'middle';
    ctx.fillText(text, px + 20 * u, y + h / 2 + 1 * u);
    ctx.textBaseline = 'alphabetic';
  }

  function grad(ctx, y0, y1, W, alpha) {
    const g = ctx.createLinearGradient(0, y0, 0, y1);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, `rgba(0,0,0,${alpha})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, y0, W, y1 - y0);
  }

  // 제목 줄 그리기. 마지막 줄 뒤에 대표색 형광펜 상자
  function titleLines(ctx, lines, size, x, yTop, color, mark, markText, lh) {
    lh = lh || 1.12;
    ctx.textBaseline = 'alphabetic';
    lines.forEach((ln, i) => {
      const by = yTop + size * lh * i + size;
      if (mark && i === lines.length - 1) {
        const w = ctx.measureText(ln).width;
        ctx.fillStyle = mark;
        roundRect(ctx, x - size * 0.14, by - size * 0.92, w + size * 0.28, size * 1.12, size * 0.12);
        ctx.fill();
        ctx.fillStyle = markText;
      } else ctx.fillStyle = color;
      ctx.fillText(ln, x, by);
    });
    return yTop + size * lh * lines.length;
  }

  function bodyLines(ctx, lines, size, x, yTop, color, lh) {
    lh = lh || 1.45;
    ctx.fillStyle = color;
    lines.forEach((ln, i) => ctx.fillText(ln, x, yTop + size * lh * i + size));
    return yTop + size * lh * lines.length;
  }

  function placeholder(ctx, x, y, w, h, u, color) {
    ctx.fillStyle = rgba(color, 0.18);
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = rgba(color, 0.7);
    ctx.font = `600 ${34 * u}px ${bodyFamily}`;
    ctx.textAlign = 'center';
    ctx.fillText('사진을 넣어 주세요', x + w / 2, y + h / 2);
    ctx.textAlign = 'left';
  }

  // ---------- 추가 테마 ----------
  function shadowed(ctx, u, fn) {
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.22)'; ctx.shadowBlur = 30 * u; ctx.shadowOffsetY = 12 * u;
    fn(); ctx.restore();
  }
  function centerLines(ctx, lines, size, cx, y, lh) {
    lines.forEach((ln, i) => ctx.fillText(ln, cx, y + size * lh * i + size));
    return y + size * lh * lines.length;
  }
  function footer(ctx, o, e, color, y) {
    const foot = [o.center, o.handle ? '@' + String(o.handle).replace(/^@/, '') : ''].filter(Boolean).join('  ·  ');
    if (!foot) return;
    ctx.font = e.bold(34 * e.u); ctx.fillStyle = color; ctx.textAlign = 'center';
    ctx.fillText(foot, e.W / 2, y); ctx.textAlign = 'left';
  }
  // 마지막 장 공통: 배경과 꾸밈은 테마가 그리고, 로고·제목·본문·바닥글은 여기서
  function endCommon(ctx, card, o, e, st) {
    const { W, H, u, TW } = e;
    ctx.textAlign = 'center';
    const T = fit(ctx, card.title || '함께해 주셔서 감사합니다', st.tw || TW - 40 * u, 88 * u, 50 * u, 3, e.head);
    const B = card.body ? fit(ctx, card.body, (st.tw || TW) - 60 * u, 42 * u, 30 * u, 5, e.body) : { size: 0, lines: [] };
    let lw = 0, lh = 0;
    if (o.logo) { const k = Math.min(380 * u / o.logo.width, 150 * u / o.logo.height); lw = o.logo.width * k; lh = o.logo.height * k; }
    const block = (o.logo ? lh + 80 * u : 0) + T.size * 1.22 * T.lines.length + (B.lines.length ? 36 * u + B.size * 1.5 * B.lines.length : 0);
    let y = Math.max(st.top || 100 * u, (H - 110 * u - block) / 2 + (st.shift || 0));
    if (o.logo) {
      ctx.save();
      if (st.glow && logoIsDark(o.logo)) { ctx.shadowColor = 'rgba(255,255,255,0.9)'; ctx.shadowBlur = 14 * u; ctx.drawImage(o.logo, (W - lw) / 2, y, lw, lh); }
      ctx.drawImage(o.logo, (W - lw) / 2, y, lw, lh);
      ctx.restore();
      y += lh + 80 * u;
    }
    ctx.font = e.head(T.size); ctx.fillStyle = st.fg;
    y = centerLines(ctx, T.lines, T.size, W / 2, y, 1.22) + 36 * u;
    if (B.lines.length) { ctx.font = e.body(B.size); ctx.fillStyle = st.bodyColor; centerLines(ctx, B.lines, B.size, W / 2, y, 1.5); }
    footer(ctx, o, e, st.footColor || st.fg, H - (st.footY || 84) * u);
    ctx.textAlign = 'left';
  }
  function tape(ctx, x, y, w, h, ang, color) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
    ctx.fillStyle = color; ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.restore();
  }
  function paperBg(ctx, W, H, u, c) {
    ctx.fillStyle = '#f4efe5'; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(120,100,70,0.09)'; ctx.lineWidth = 2 * u;
    for (let y = 60 * u; y < H; y += 60 * u) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    ctx.fillStyle = rgba(c, 0.5);
    [[0.9, 0.06, 10], [0.94, 0.11, 6], [0.07, 0.93, 8], [0.12, 0.96, 5]].forEach(([fx, fy, r]) => { ctx.beginPath(); ctx.arc(W * fx, H * fy, r * u, 0, 7); ctx.fill(); });
  }
  function wavy(ctx, x, y, w, u, color) {
    ctx.strokeStyle = color; ctx.lineWidth = 7 * u; ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i <= 40; i++) { const px = x + w * i / 40, py = y + Math.sin(i / 40 * Math.PI * 6) * 7 * u; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }
    ctx.stroke(); ctx.lineCap = 'butt';
  }
  function dots(ctx, W, H, u, color) {
    ctx.fillStyle = color;
    for (let y = 30 * u, r = 0; y < H; y += 54 * u, r++) for (let x = (r % 2 ? 57 : 30) * u; x < W; x += 54 * u) { ctx.beginPath(); ctx.arc(x, y, 4.5 * u, 0, 7); ctx.fill(); }
  }
  // 말풍선 상자. tail: 'up' | 'down', tx: 꼬리 x 위치
  function bubbleBox(ctx, x, y, w, h, u, tail, tx, fill, stroke) {
    const r = 40 * u, t = 34 * u;
    roundRect(ctx, x, y, w, h, r);
    ctx.fillStyle = fill; ctx.fill();
    if (stroke) { ctx.lineWidth = 6 * u; ctx.strokeStyle = stroke; ctx.stroke(); }
    ctx.beginPath();
    if (tail === 'up') { ctx.moveTo(tx - t * 0.7, y + 3 * u); ctx.lineTo(tx, y - t); ctx.lineTo(tx + t * 0.7, y + 3 * u); }
    else { ctx.moveTo(tx - t * 0.7, y + h - 3 * u); ctx.lineTo(tx, y + h + t); ctx.lineTo(tx + t * 0.7, y + h - 3 * u); }
    ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
    if (stroke) {
      ctx.beginPath();
      if (tail === 'up') { ctx.moveTo(tx - t * 0.7, y); ctx.lineTo(tx, y - t); ctx.lineTo(tx + t * 0.7, y); }
      else { ctx.moveTo(tx - t * 0.7, y + h); ctx.lineTo(tx, y + h + t); ctx.lineTo(tx + t * 0.7, y + h); }
      ctx.stroke();
    }
  }
  function photoOr(ctx, card, x, y, w, h, r, u, c) {
    if (card.photo) { const g = drawPhoto(ctx, card.photo, x, y, w, h, card.view, r); g.box = [x, y, w, h]; return g; }
    placeholder(ctx, x, y, w, h, u, c); return null;
  }

  const EXTRA = {
    polaroid: {
      card(ctx, card, o, e) {
        const { W, H, u, c, M, TW } = e, sq = H / W < 1.1, cover = card.kind === 'cover';
        paperBg(ctx, W, H, u, c);
        drawLogo(ctx, o.logo, Object.assign({}, o, { logoBg: false }), W, H, u, 'tl');
        const pw = W * (cover ? (sq ? 0.6 : 0.74) : (sq ? 0.7 : 0.84)), ins = 30 * u;
        const ph = cover ? H * (sq ? 0.42 : 0.47) : H * (sq ? 0.46 : 0.52);
        const strip = cover ? 96 * u : H - 160 * u - ph - ins - 90 * u;
        const ptop = cover ? 160 * u : 150 * u, pht = ins + ph + strip;
        const ang = (cover ? -2.2 : ((card.page || 0) % 2 ? 1.6 : -1.6)) * Math.PI / 180;
        ctx.save();
        ctx.translate(W / 2, ptop + pht / 2); ctx.rotate(ang); ctx.translate(-pw / 2, -pht / 2);
        shadowed(ctx, u, () => { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, pw, pht); });
        const geo = photoOr(ctx, card, ins, ins, pw - ins * 2, ph, 0, u, c);
        tape(ctx, pw / 2, -4 * u, 220 * u, 56 * u, 0.04, rgba(c, 0.45));
        ctx.fillStyle = '#2b2b2b';
        if (cover) {
          if (card.sub) { const S = fit(ctx, card.sub, pw - ins * 2, 36 * u, 24 * u, 1, e.bold); ctx.font = e.bold(S.size); ctx.fillStyle = '#555'; ctx.fillText(S.lines[0], ins, ins + ph + strip / 2 + S.size * 0.35); }
        } else {
          const B = fit(ctx, card.title, pw - ins * 2 - 12 * u, 60 * u, 38 * u, 4, e.head);
          ctx.font = e.head(B.size);
          const need = B.size * 1.3 * B.lines.length;
          bodyLines(ctx, B.lines, B.size, ins + 6 * u, ins + ph + Math.max(14 * u, (strip - need) / 2 - 6 * u), '#2b2b2b', 1.3);
        }
        ctx.restore();
        if (cover) {
          const T = fit(ctx, card.title, TW, 108 * u, 56 * u, 3, e.head);
          ctx.font = e.head(T.size); ctx.textAlign = 'center';
          const need = T.size * 1.2 * T.lines.length, top = ptop + pht + 30 * u;
          let y = top + Math.max(0, (H - 60 * u - top - need) / 2);
          ctx.fillStyle = '#222';
          y = centerLines(ctx, T.lines, T.size, W / 2, y, 1.2);
          ctx.textAlign = 'left';
          const lw = Math.min(TW, ctx.measureText(T.lines[T.lines.length - 1]).width);
          wavy(ctx, (W - lw) / 2, Math.min(H - 40 * u, y + 4 * u), lw, u, c);
        } else if (e.pageTag) {
          ctx.font = e.head(40 * u); ctx.fillStyle = rgba(c, 0.95); ctx.textAlign = 'right';
          ctx.fillText(e.pageTag, W - M, H - 60 * u); ctx.textAlign = 'left';
        }
        return geo;
      },
      end(ctx, card, o, e) {
        paperBg(ctx, e.W, e.H, e.u, e.c);
        tape(ctx, e.W * 0.2, e.H * 0.08, 200 * e.u, 54 * e.u, -0.3, rgba(e.c, 0.4));
        tape(ctx, e.W * 0.82, e.H * 0.9, 200 * e.u, 54 * e.u, -0.3, rgba(e.c, 0.4));
        endCommon(ctx, card, o, e, { fg: '#222', bodyColor: '#555', footColor: '#444', logoBox: false });
      }
    },
    magazine: {
      card(ctx, card, o, e) {
        const { W, H, u, c, M, TW } = e, cover = card.kind === 'cover', ink = '#161616';
        ctx.fillStyle = '#f6f3ec'; ctx.fillRect(0, 0, W, H);
        const mh = 118 * u;
        mast(ctx, o, e, ink, mh);
        if (cover) {
          const ph = H * (H / W < 1.1 ? 0.46 : 0.52), py = mh + 34 * u;
          const geo = photoOr(ctx, card, M, py, TW, ph, 0, u, c);
          let y = py + ph + 46 * u;
          ctx.fillStyle = c; ctx.fillRect(M, y - 26 * u, 22 * u, 22 * u);
          ctx.font = e.bold(34 * u); ctx.fillStyle = c;
          ctx.fillText(card.sub ? fit(ctx, card.sub, TW - 40 * u, 34 * u, 24 * u, 1, e.bold).lines[0] : '현장 스케치', M + 38 * u, y - 5 * u);
          y += 18 * u;
          const T = fit(ctx, card.title, TW, 104 * u, 54 * u, 3, e.head);
          ctx.font = e.head(T.size);
          const need = T.size * 1.2 * T.lines.length, room = H - 70 * u - y;
          if (need < room) y += (room - need) / 3;
          bodyLines(ctx, T.lines, T.size, M, y, ink, 1.2);
          ctx.fillStyle = ink; ctx.fillRect(M, H - 46 * u, TW, 3 * u);
          return geo;
        }
        const ph = H * (H / W < 1.1 ? 0.52 : 0.58), py = mh + 34 * u;
        const geo = photoOr(ctx, card, 0, py, W, ph, 0, u, c);
        let y = py + ph + 40 * u;
        const num = String(card.page || '').padStart(2, '0');
        ctx.font = `800 ${110 * u}px "Nanum Myeongjo", serif`; ctx.fillStyle = c;
        ctx.fillText(num, M, y + 96 * u);
        const nx = M + ctx.measureText(num).width + 34 * u;
        ctx.fillStyle = ink; ctx.fillRect(nx - 18 * u, y + 6 * u, 3 * u, H - y - 80 * u);
        const B = fit(ctx, card.title, W - M - nx, 50 * u, 34 * u, 5, e.body);
        ctx.font = e.body(B.size);
        bodyLines(ctx, B.lines, B.size, nx + 4 * u, y, '#262626', 1.5);
        return geo;
      },
      end(ctx, card, o, e) {
        ctx.fillStyle = '#f6f3ec'; ctx.fillRect(0, 0, e.W, e.H);
        mast(ctx, Object.assign({}, o, { logo: null }), e, '#161616', 118 * e.u);
        ctx.fillStyle = e.c; ctx.fillRect(e.W / 2 - 40 * e.u, e.H - 150 * e.u, 80 * e.u, 6 * e.u);
        endCommon(ctx, card, o, e, { fg: '#161616', bodyColor: '#444', logoBox: false, top: 170 * e.u, shift: 30 * e.u });
      }
    },
    bubble: {
      card(ctx, card, o, e) {
        const { W, H, u, c, M, TW } = e, cover = card.kind === 'cover', sq = H / W < 1.1;
        ctx.fillStyle = mix(c, '#ffffff', 0.84); ctx.fillRect(0, 0, W, H);
        dots(ctx, W, H, u, rgba(c, 0.16));
        const bw = 14 * u, pw = W - M * 2, ph = H * (cover ? (sq ? 0.5 : 0.55) : (sq ? 0.54 : 0.58)), py = 64 * u;
        shadowed(ctx, u, () => { ctx.fillStyle = '#ffffff'; roundRect(ctx, M - bw, py - bw, pw + bw * 2, ph + bw * 2, 56 * u); ctx.fill(); });
        const geo = photoOr(ctx, card, M, py, pw, ph, 44 * u, u, c);
        drawLogo(ctx, o.logo, Object.assign({}, o, { logoBg: true, logoInset: 44 + 40 }), W, H, u, 'tl');
        const by = py + ph + bw + 64 * u, bh = H - by - 56 * u;
        bubbleBox(ctx, M - bw, by, pw + bw * 2, bh, u, 'up', W * 0.26, '#ffffff', c);
        const ix = M + 26 * u, iw = pw - 52 * u;
        if (cover) {
          let y = by + 34 * u;
          if (card.sub) { const S = fit(ctx, card.sub, iw, 30 * u, 22 * u, 1, e.bold); pill(ctx, S.lines[0], ix - 6 * u, y, u, c, e.cOn); y += 72 * u; }
          const T = fit(ctx, card.title, iw, 96 * u, 48 * u, 3, e.head);
          ctx.font = e.head(T.size);
          const need = T.size * 1.16 * T.lines.length, room = by + bh - 30 * u - y;
          if (need < room) y += (room - need) / 2 - 6 * u;
          titleLines(ctx, T.lines, T.size, ix, y, '#1d1d1d', rgba(c, 0.3), '#1d1d1d', 1.16);
        } else {
          const B = fit(ctx, card.title, iw, 56 * u, 36 * u, 4, e.head);
          ctx.font = e.head(B.size);
          const need = B.size * 1.35 * B.lines.length;
          bodyLines(ctx, B.lines, B.size, ix, by + Math.max(24 * u, (bh - need) / 2 - 8 * u), '#1d1d1d', 1.35);
          if (e.pageTag) pill(ctx, e.pageTag, W - M - 12 * u, py + ph - 70 * u, u, c, e.cOn, true);
        }
        return geo;
      },
      end(ctx, card, o, e) {
        const { W, H, u, c, M } = e;
        ctx.fillStyle = mix(c, '#ffffff', 0.84); ctx.fillRect(0, 0, W, H);
        dots(ctx, W, H, u, rgba(c, 0.16));
        bubbleBox(ctx, M - 14 * u, 70 * u, W - M * 2 + 28 * u, H - 250 * u, u, 'down', W * 0.7, '#ffffff', c);
        endCommon(ctx, card, o, e, { fg: '#1d1d1d', bodyColor: '#555', footColor: mix(c, '#000000', 0.45), logoBox: false, tw: e.TW - 40 * u, shift: -50 * u, footY: 70 });
      }
    },
    dark: {
      card(ctx, card, o, e) {
        const { W, H, u, c, M, TW } = e, cover = card.kind === 'cover', bg = '#111316';
        const glow = mix(c, '#ffffff', 0.35);
        ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
        const g = ctx.createRadialGradient(W * 0.85, H * 0.05, 0, W * 0.85, H * 0.05, W * 0.9);
        g.addColorStop(0, rgba(c, 0.35)); g.addColorStop(1, rgba(c, 0));
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
        const ph = H * (cover ? 0.56 : 0.62), py = 56 * u;
        const geo = photoOr(ctx, card, M - 16 * u, py, TW + 32 * u, ph, 30 * u, u, c);
        ctx.lineWidth = 3 * u; ctx.strokeStyle = rgba(glow, 0.8);
        roundRect(ctx, M - 16 * u, py, TW + 32 * u, ph, 30 * u); ctx.stroke();
        drawLogo(ctx, o.logo, Object.assign({}, o, { logoBg: true, logoInset: 44 + 26 }), W, H, u, 'tl');
        let y = py + ph + 56 * u;
        if (cover) {
          if (card.sub) { const S = fit(ctx, card.sub, TW, 36 * u, 24 * u, 1, e.bold); ctx.font = e.bold(S.size); ctx.fillStyle = glow; ctx.fillText(S.lines[0], M, y + 26 * u); y += 58 * u; }
          const T = fit(ctx, card.title, TW, 108 * u, 54 * u, 3, e.head);
          ctx.font = e.head(T.size);
          T.lines.forEach((ln, i) => { ctx.fillStyle = i === T.lines.length - 1 ? glow : '#ffffff'; ctx.fillText(ln, M, y + T.size * 1.16 * i + T.size); });
        } else {
          ctx.fillStyle = glow; ctx.fillRect(M, y - 10 * u, 56 * u, 6 * u);
          if (e.pageTag) { ctx.font = e.bold(26 * u); ctx.textAlign = 'right'; ctx.fillText(e.pageTag, W - M, y + 2 * u); ctx.textAlign = 'left'; }
          const B = fit(ctx, card.title, TW, 56 * u, 36 * u, 4, e.bold);
          ctx.font = e.bold(B.size);
          bodyLines(ctx, B.lines, B.size, M, y + 26 * u, '#f2f2f2', 1.42);
        }
        return geo;
      },
      end(ctx, card, o, e) {
        const { W, H, u, c } = e;
        ctx.fillStyle = '#111316'; ctx.fillRect(0, 0, W, H);
        if (card.photo) { ctx.save(); ctx.globalAlpha = 0.22; drawPhoto(ctx, card.photo, 0, 0, W, H, card.view); ctx.restore(); ctx.fillStyle = 'rgba(17,19,22,0.35)'; ctx.fillRect(0, 0, W, H); }
        const g = ctx.createRadialGradient(W / 2, H * 0.45, 0, W / 2, H * 0.45, W * 0.75);
        g.addColorStop(0, rgba(c, 0.32)); g.addColorStop(1, rgba(c, 0));
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
        endCommon(ctx, card, o, e, { fg: '#ffffff', bodyColor: 'rgba(255,255,255,0.78)', footColor: mix(c, '#ffffff', 0.35), logoBox: true, glow: true });
      }
    },
    news: {
      card(ctx, card, o, e) {
        const { W, H, u, c, M, TW } = e, cover = card.kind === 'cover';
        ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
        const bh = newsBar(ctx, o, e);
        const ph = H * (cover ? 0.55 : 0.6);
        const geo = photoOr(ctx, card, 0, bh, W, ph, 0, u, c);
        let y = bh + ph;
        ctx.fillStyle = c; ctx.fillRect(0, y, W, 12 * u);
        y += 52 * u;
        if (cover) {
          if (card.sub) { const S = fit(ctx, card.sub, TW - 30 * u, 36 * u, 24 * u, 1, e.bold); ctx.font = e.bold(S.size); ctx.fillStyle = '#555'; ctx.fillText(S.lines[0], M + 30 * u, y + 30 * u); y += 64 * u; }
          const T = fit(ctx, card.title, TW - 30 * u, 104 * u, 52 * u, 3, e.head);
          ctx.font = e.head(T.size);
          const need = T.size * 1.16 * T.lines.length;
          ctx.fillStyle = c; ctx.fillRect(M, y + T.size * 0.12, 10 * u, need - T.size * 0.12);
          bodyLines(ctx, T.lines, T.size, M + 30 * u, y, '#111111', 1.16);
        } else {
          const B = fit(ctx, card.title, TW, 56 * u, 36 * u, 4, e.bold);
          ctx.font = e.bold(B.size);
          bodyLines(ctx, B.lines, B.size, M, y - 6 * u, '#1b1b1b', 1.42);
          if (e.pageTag) pill(ctx, e.pageTag, W - 40 * u, bh + 30 * u, u, 'rgba(0,0,0,0.6)', '#fff', true);
        }
        return geo;
      },
      end(ctx, card, o, e) {
        ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, e.W, e.H);
        newsBar(ctx, Object.assign({}, o, { logo: null }), e);
        ctx.fillStyle = e.c; ctx.fillRect(0, e.H - 24 * e.u, e.W, 24 * e.u);
        endCommon(ctx, card, o, e, { fg: '#111', bodyColor: '#444', logoBox: false, top: 170 * e.u, footY: 70 });
      }
    },
    // ---------- 참고 디자인을 바탕으로 만든 새 테마 ----------
    pop: {
      card(ctx, card, o, e) {
        const { W, H, u, c, M, TW } = e, cover = card.kind === 'cover', sq = H / W < 1.1;
        const pal = popPal(c);
        popBg(ctx, W, H, u, pal);
        drawLogo(ctx, o.logo, Object.assign({}, o, { logoBg: true }), W, H, u, 'tl');
        const top = o.logo ? 150 * u : 90 * u;
        if (cover) {
          let y = top;
          if (card.sub) {
            const S = fit(ctx, card.sub, TW - 80 * u, 32 * u, 24 * u, 1, e.bold);
            ctx.font = e.bold(S.size);
            const sw = ctx.measureText(S.lines[0]).width + 56 * u, sh = S.size + 34 * u;
            ctx.fillStyle = '#ffffff'; roundRect(ctx, (W - sw) / 2, y, sw, sh, sh / 2); ctx.fill();
            ctx.lineWidth = 5 * u; ctx.strokeStyle = '#141414'; ctx.stroke();
            ctx.fillStyle = '#141414'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText(S.lines[0], W / 2, y + sh / 2 + 1 * u);
            ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
            y += sh + 26 * u;
          }
          const T = fit(ctx, card.title, TW - 20 * u, sq ? 100 * u : 116 * u, 56 * u, 3, e.head);
          ctx.font = e.head(T.size); ctx.textAlign = 'center';
          T.lines.forEach((ln, i) => outlined(ctx, ln, W / 2, y + T.size * 1.14 * i + T.size, T.size, u, i === T.lines.length - 1 ? pal.hot : pal.ink2, pal.line));
          ctx.textAlign = 'left';
          y += T.size * 1.14 * T.lines.length + 40 * u;
          const ph = Math.max(H * 0.34, H - 70 * u - y - 44 * u);
          const wy = H - 70 * u - ph - 44 * u;
          const geo = popWindow(ctx, card, M - 10 * u, wy, TW + 20 * u, ph, u, c, pal);
          sticker(ctx, W - M + 6 * u, wy - 6 * u, 46 * u, pal.hot, '#141414', 'star', u);
          sticker(ctx, M + 4 * u, H - 72 * u, 30 * u, '#ffffff', '#141414', 'circle', u);
          return geo;
        }
        const ph = H * (sq ? 0.5 : 0.54);
        const geo = popWindow(ctx, card, M - 10 * u, top, TW + 20 * u, ph, u, c, pal);
        const by = top + ph + 44 * u + 34 * u, bh = H - by - 56 * u;
        ctx.save(); ctx.fillStyle = '#141414'; roundRect(ctx, M - 10 * u + 10 * u, by + 10 * u, TW + 20 * u, bh, 28 * u); ctx.fill(); ctx.restore();
        ctx.fillStyle = '#ffffff'; roundRect(ctx, M - 10 * u, by, TW + 20 * u, bh, 28 * u); ctx.fill();
        ctx.lineWidth = 5 * u; ctx.strokeStyle = '#141414'; ctx.stroke();
        const B = fit(ctx, card.title, TW - 60 * u, 54 * u, 34 * u, 4, e.bold);
        ctx.font = e.bold(B.size);
        const need = B.size * 1.4 * B.lines.length;
        bodyLines(ctx, B.lines, B.size, M + 20 * u, by + Math.max(22 * u, (bh - need) / 2 - 8 * u), '#141414', 1.4);
        if (e.pageTag) {
          ctx.save(); ctx.translate(W - M - 30 * u, by - 6 * u); ctx.rotate(-0.08);
          pill(ctx, e.pageTag, 0, -30 * u, u, pal.hot, onColor(pal.hot), true);
          ctx.restore();
        }
        return geo;
      },
      end(ctx, card, o, e) {
        const { W, H, u, c, M } = e, pal = popPal(c);
        popBg(ctx, W, H, u, pal);
        const x = M - 20 * u, y = 90 * u, w = W - x * 2, h = H - 230 * u;
        ctx.fillStyle = '#141414'; roundRect(ctx, x + 12 * u, y + 12 * u, w, h, 40 * u); ctx.fill();
        ctx.fillStyle = '#ffffff'; roundRect(ctx, x, y, w, h, 40 * u); ctx.fill();
        ctx.lineWidth = 6 * u; ctx.strokeStyle = '#141414'; ctx.stroke();
        sticker(ctx, x + w - 10 * u, y + 10 * u, 54 * u, pal.hot, '#141414', 'star', u);
        sticker(ctx, x + 20 * u, y + h - 16 * u, 34 * u, pal.hot, '#141414', 'circle', u);
        endCommon(ctx, card, o, e, { fg: '#141414', bodyColor: '#444', footColor: pal.onBg, tw: e.TW - 60 * u, shift: -50 * u, footY: 64 });
      }
    },
    grid: {
      card(ctx, card, o, e) {
        const { W, H, u, c, M, TW } = e, cover = card.kind === 'cover', sq = H / W < 1.1;
        const deep = mix(c, '#000000', 0.25);
        gridBg(ctx, W, H, u, c);
        drawLogo(ctx, o.logo, Object.assign({}, o, { logoBg: false }), W, H, u, 'tl');
        const wx = M - 30 * u, wy = o.logo ? 150 * u : 80 * u, ww = TW + 60 * u, wh = H - wy - 60 * u;
        const bar = winFrame(ctx, wx, wy, ww, wh, u, c, cover ? '' : [e.pageTag, e.event].filter(Boolean).join('   '));
        const ix = wx + 40 * u, iw = ww - 80 * u;
        if (cover) {
          let y = wy + bar + 40 * u;
          if (card.sub) {
            const S = fit(ctx, card.sub, iw - 40 * u, 32 * u, 24 * u, 1, e.bold);
            ctx.font = e.bold(S.size);
            const sw = ctx.measureText(S.lines[0]).width + 44 * u, sh = S.size + 26 * u;
            ctx.fillStyle = mix(c, '#ffffff', 0.88); roundRect(ctx, (W - sw) / 2, y, sw, sh, 10 * u); ctx.fill();
            ctx.lineWidth = 3 * u; ctx.strokeStyle = c; ctx.stroke();
            ctx.fillStyle = deep; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText(S.lines[0], W / 2, y + sh / 2 + 1 * u);
            ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
            y += sh + 22 * u;
          }
          const T = fit(ctx, card.title, iw, sq ? 92 * u : 108 * u, 54 * u, 3, e.head);
          ctx.font = e.head(T.size); ctx.textAlign = 'center'; ctx.fillStyle = deep;
          y = centerLines(ctx, T.lines, T.size, W / 2, y, 1.16) + 34 * u;
          ctx.textAlign = 'left';
          const ph = wy + wh - 40 * u - y;
          return photoOr(ctx, card, ix, y, iw, Math.max(ph, 120 * u), 14 * u, u, c);
        }
        const ph = wh * (sq ? 0.58 : 0.6);
        const geo = photoOr(ctx, card, ix, wy + bar + 34 * u, iw, ph, 14 * u, u, c);
        const ty = wy + bar + 34 * u + ph + 30 * u, room = wy + wh - 30 * u - ty;
        const B = fit(ctx, card.title, iw, 54 * u, 34 * u, 4, e.bold);
        ctx.font = e.bold(B.size);
        const need = B.size * 1.42 * B.lines.length;
        bodyLines(ctx, B.lines, B.size, ix, ty + Math.max(0, (room - need) / 2 - 6 * u), '#1c1c1c', 1.42);
        return geo;
      },
      end(ctx, card, o, e) {
        const { W, H, u, c, M, TW } = e;
        gridBg(ctx, W, H, u, c);
        winFrame(ctx, M - 30 * u, 80 * u, TW + 60 * u, H - 230 * u, u, c, '');
        endCommon(ctx, card, o, e, { fg: mix(c, '#000000', 0.25), bodyColor: '#444', footColor: mix(c, '#000000', 0.3), tw: TW - 60 * u, top: 200 * u, footY: 70 });
      }
    },
    pastel: {
      card(ctx, card, o, e) {
        const { W, H, u, c, M, TW } = e, cover = card.kind === 'cover', sq = H / W < 1.1;
        const ink = mix(c, '#2a2140', 0.78);
        pastelBg(ctx, W, H, u, c);
        drawLogo(ctx, o.logo, Object.assign({}, o, { logoBg: false, logoInset: 64 }), W, H, u, 'tl');
        if (cover) {
          let y = o.logo ? 190 * u : 130 * u;
          if (card.sub) {
            const S = fit(ctx, card.sub, TW, 30 * u, 22 * u, 1, e.bold);
            ctx.font = e.bold(S.size); ctx.fillStyle = rgba(ink, 0.8); ctx.textAlign = 'center';
            ctx.fillText(S.lines[0], W / 2, y + S.size); y += S.size + 30 * u;
          }
          sparkle(ctx, W / 2, y + 6 * u, 16 * u, '#ffffff'); y += 34 * u;
          const T = fit(ctx, card.title, TW - 40 * u, sq ? 88 * u : 100 * u, 52 * u, 3, e.head);
          ctx.font = e.head(T.size); ctx.fillStyle = ink; ctx.textAlign = 'center';
          y = centerLines(ctx, T.lines, T.size, W / 2, y, 1.24) + 44 * u;
          ctx.textAlign = 'left';
          const ph = Math.max(H * 0.3, H - 100 * u - y), pw = TW - 40 * u, px = (W - pw) / 2;
          return softPhoto(ctx, card, px, y, pw, ph, u, c);
        }
        const pw = TW, ph = H * (sq ? 0.5 : 0.54), py = o.logo ? 150 * u : 100 * u;
        const geo = softPhoto(ctx, card, M, py, pw, ph, u, c);
        const by = py + ph + 40 * u, bh = H - by - 80 * u;
        ctx.fillStyle = 'rgba(255,255,255,0.6)'; roundRect(ctx, M, by, pw, bh, 30 * u); ctx.fill();
        ctx.lineWidth = 2 * u; ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.stroke();
        const B = fit(ctx, card.title, pw - 80 * u, 50 * u, 32 * u, 4, e.bold);
        ctx.font = e.bold(B.size); ctx.textAlign = 'center';
        const need = B.size * 1.45 * B.lines.length;
        ctx.fillStyle = ink;
        centerLines(ctx, B.lines, B.size, W / 2, by + Math.max(20 * u, (bh - need) / 2 - 6 * u), 1.45);
        ctx.textAlign = 'left';
        if (e.pageTag) { ctx.font = e.bold(24 * u); ctx.fillStyle = rgba(ink, 0.7); ctx.textAlign = 'center'; ctx.fillText(e.pageTag, W / 2, H - 46 * u); ctx.textAlign = 'left'; }
        return geo;
      },
      end(ctx, card, o, e) {
        const { W, H, u, c } = e, ink = mix(c, '#2a2140', 0.78);
        pastelBg(ctx, W, H, u, c);
        ctx.lineWidth = 2.5 * u; ctx.strokeStyle = 'rgba(255,255,255,0.9)';
        ctx.beginPath(); ctx.arc(W / 2, H / 2 - 30 * u, W * 0.4, 0, Math.PI * 2); ctx.stroke();
        endCommon(ctx, card, o, e, { fg: ink, bodyColor: rgba(ink, 0.8), footColor: rgba(ink, 0.85), tw: e.TW - 120 * u, shift: -30 * u, footY: 76 });
      }
    },
    frameover: {
      card(ctx, card, o, e) {
        const { W, H, u, c, M, TW } = e, cover = card.kind === 'cover';
        let geo = null;
        if (card.photo) { geo = drawPhoto(ctx, card.photo, 0, 0, W, H, card.view); geo.box = [0, 0, W, H]; }
        else { ctx.fillStyle = '#2b2b2b'; ctx.fillRect(0, 0, W, H); placeholder(ctx, 0, 0, W, H, u, c); }
        ctx.fillStyle = 'rgba(16,16,18,0.42)'; ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = rgba(c, 0.12); ctx.fillRect(0, 0, W, H);
        thinFrame(ctx, W, H, u);
        drawLogo(ctx, o.logo, Object.assign({}, o, { logoBg: true, logoInset: 78 }), W, H, u, 'tl');
        ctx.textAlign = 'center'; ctx.fillStyle = '#ffffff';
        if (cover) {
          grad(ctx, H * 0.35, H, W, 0.45);
          const T = fit(ctx, card.title, TW - 40 * u, 104 * u, 54 * u, 3, e.head);
          const S = card.sub ? fit(ctx, card.sub, TW - 60 * u, 32 * u, 22 * u, 1, e.bold) : null;
          const block = (S ? S.size + 70 * u : 0) + T.size * 1.22 * T.lines.length;
          let y = H * 0.56 - block / 2;
          if (S) {
            ctx.font = e.bold(S.size); ctx.fillStyle = 'rgba(255,255,255,0.92)';
            ctx.fillText(S.lines[0], W / 2, y + S.size); y += S.size + 26 * u;
            ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.fillRect(W / 2 - 1.5 * u, y, 3 * u, 30 * u); y += 44 * u;
          }
          ctx.font = e.head(T.size); ctx.fillStyle = '#ffffff';
          ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 18 * u;
          centerLines(ctx, T.lines, T.size, W / 2, y, 1.22);
          ctx.restore();
          if (o.center) { ctx.font = e.bold(24 * u); ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fillText(fit(ctx, o.center, TW, 24 * u, 18 * u, 1, e.bold).lines[0], W / 2, H - 82 * u); }
        } else {
          grad(ctx, H * 0.42, H, W, 0.7);
          const B = fit(ctx, card.title, TW - 40 * u, 54 * u, 34 * u, 4, e.bold);
          ctx.font = e.bold(B.size);
          const need = B.size * 1.45 * B.lines.length;
          const y = H - 110 * u - need;
          ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fillRect(W / 2 - 40 * u, y - 40 * u, 80 * u, 2.5 * u);
          ctx.fillStyle = '#ffffff';
          centerLines(ctx, B.lines, B.size, W / 2, y, 1.45);
          if (e.pageTag) { ctx.font = e.bold(24 * u); ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.textAlign = 'right'; ctx.fillText(e.pageTag, W - 78 * u, 98 * u); }
        }
        ctx.textAlign = 'left';
        return geo;
      },
      end(ctx, card, o, e) {
        const { W, H, u, c } = e;
        ctx.fillStyle = mix(c, '#1a1a1a', 0.7); ctx.fillRect(0, 0, W, H);
        if (card.photo) { drawPhoto(ctx, card.photo, 0, 0, W, H, card.view); ctx.fillStyle = 'rgba(16,16,18,0.66)'; ctx.fillRect(0, 0, W, H); }
        thinFrame(ctx, W, H, u);
        endCommon(ctx, card, o, e, { fg: '#ffffff', bodyColor: 'rgba(255,255,255,0.85)', footColor: 'rgba(255,255,255,0.9)', tw: e.TW - 60 * u, footY: 92, glow: true });
      }
    },
    header: {
      card(ctx, card, o, e) {
        const { W, H, u, c, M, TW } = e, cover = card.kind === 'cover', sq = H / W < 1.1;
        ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = '#121212'; ctx.fillRect(0, 0, W, 22 * u);
        drawLogo(ctx, o.logo, Object.assign({}, o, { logoBg: false, logoInset: 54, logoSize: (o.logoSize || 100) * 0.8 }), W, H, u, 'tr');
        let y = 70 * u;
        if (cover) {
          y = o.logo ? 150 * u : 100 * u;
          const T = fit(ctx, card.title, TW, sq ? 84 * u : 96 * u, 50 * u, 2, e.head);
          ctx.font = e.head(T.size); ctx.fillStyle = '#121212'; ctx.textAlign = 'center';
          y = centerLines(ctx, T.lines, T.size, W / 2, y, 1.16) + 26 * u;
          if (card.sub) { const S = fit(ctx, card.sub, TW, 30 * u, 22 * u, 1, e.bold); ctx.font = e.bold(S.size); ctx.fillStyle = '#6b6b6b'; ctx.fillText(S.lines[0], W / 2, y + S.size); y += S.size + 20 * u; }
          ctx.fillStyle = c; ctx.fillRect(W / 2 - 30 * u, y + 6 * u, 60 * u, 6 * u);
          ctx.textAlign = 'left';
          y += 44 * u;
          const ph = H - 110 * u - y;
          const geo = photoOr(ctx, card, M, y, TW, Math.max(ph, 200 * u), 0, u, c);
          tagLine(ctx, o, e, H - 52 * u);
          return geo;
        }
        y = o.logo ? 130 * u : 80 * u;
        const ph = H * (sq ? 0.56 : 0.58);
        const geo = photoOr(ctx, card, M, y, TW, ph, 0, u, c);
        if (e.pageTag) { ctx.font = e.bold(24 * u); const tw = ctx.measureText(e.pageTag).width + 28 * u; ctx.fillStyle = '#121212'; ctx.fillRect(M, y, tw, 46 * u); ctx.fillStyle = '#ffffff'; ctx.textBaseline = 'middle'; ctx.fillText(e.pageTag, M + 14 * u, y + 24 * u); ctx.textBaseline = 'alphabetic'; }
        const ty = y + ph + 44 * u, room = H - 110 * u - ty;
        const B = fit(ctx, card.title, TW, 52 * u, 32 * u, 4, e.bold);
        ctx.font = e.bold(B.size);
        const need = B.size * 1.45 * B.lines.length;
        bodyLines(ctx, B.lines, B.size, M, ty + Math.max(0, (room - need) / 2), '#1c1c1c', 1.45);
        tagLine(ctx, o, e, H - 52 * u);
        return geo;
      },
      end(ctx, card, o, e) {
        const { W, H, u, c } = e;
        ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = '#121212'; ctx.fillRect(0, 0, W, 22 * u); ctx.fillRect(0, H - 22 * u, W, 22 * u);
        ctx.fillStyle = c; ctx.fillRect(W / 2 - 30 * u, 120 * u, 60 * u, 6 * u);
        endCommon(ctx, card, o, e, { fg: '#121212', bodyColor: '#555', footColor: '#333', top: 170 * u, footY: 76 });
      }
    }
  };
  // 매거진 머리띠: 로고(있으면) 또는 센터 이름, 오른쪽에 계정
  function mast(ctx, o, e, ink, mh) {
    const { W, u, M } = e;
    if (o.logo) {
      const k = Math.min(300 * u / o.logo.width, 64 * u / o.logo.height);
      ctx.drawImage(o.logo, M, (mh - o.logo.height * k) / 2 + 6 * u, o.logo.width * k, o.logo.height * k);
    } else {
      ctx.font = `800 ${40 * u}px "Nanum Myeongjo", serif`; ctx.fillStyle = ink;
      ctx.fillText(fit(ctx, o.center || '센터 소식', W * 0.55, 40 * u, 26 * u, 1, s => `800 ${s}px "Nanum Myeongjo", serif`).lines[0], M, mh / 2 + 20 * u);
    }
    ctx.font = e.bold(24 * u); ctx.fillStyle = '#555'; ctx.textAlign = 'right';
    ctx.fillText(o.handle ? '@' + String(o.handle).replace(/^@/, '') : '현장 스케치', W - M, mh / 2 + 14 * u);
    ctx.textAlign = 'left';
    ctx.fillStyle = ink; ctx.fillRect(M, mh, W - M * 2, 5 * u); ctx.fillRect(M, mh + 11 * u, W - M * 2, 1.5 * u);
  }
  // 현장 소식 윗줄: 검은 띠 + 색 꼬리표 + 로고나 센터 이름
  function newsBar(ctx, o, e) {
    const { W, u, M, c } = e, bh = 112 * u;
    ctx.fillStyle = '#111111'; ctx.fillRect(0, 0, W, bh);
    ctx.font = e.bold(30 * u);
    const label = '현장 소식', lw = ctx.measureText(label).width + 40 * u;
    ctx.fillStyle = c; roundRect(ctx, M - 20 * u, bh / 2 - 28 * u, lw, 56 * u, 10 * u); ctx.fill();
    ctx.fillStyle = e.cOn; ctx.textBaseline = 'middle'; ctx.fillText(label, M, bh / 2 + 1 * u);
    if (o.logo) {
      const k = Math.min(260 * u / o.logo.width, 64 * u / o.logo.height), w = o.logo.width * k, h = o.logo.height * k, p = 10 * u;
      ctx.drawImage(o.logo, W - M - w - p + 20 * u, (bh - h) / 2, w, h);
    } else if (o.center) {
      ctx.fillStyle = '#ffffff'; ctx.textAlign = 'right';
      ctx.fillText(fit(ctx, o.center, W * 0.5, 30 * u, 22 * u, 1, e.bold).lines[0], W - M, bh / 2 + 1 * u);
      ctx.textAlign = 'left';
    }
    ctx.textBaseline = 'alphabetic';
    return bh;
  }

  // ---------- 새 테마 도우미 ----------
  function popPal(c) {
    const light = lum(c) > 0.42;
    return { bg: c, line: '#141414', ink2: '#ffffff', hot: light ? '#ff5d73' : '#ffd23f', onBg: onColor(c) };
  }
  function popBg(ctx, W, H, u, pal) {
    ctx.fillStyle = pal.bg; ctx.fillRect(0, 0, W, H);
    const dotC = pal.onBg === '#ffffff' ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.1)';
    ctx.fillStyle = dotC;
    for (let y = 30 * u; y < 300 * u; y += 30 * u) for (let x = W - 300 * u + (y % (60 * u) ? 15 * u : 0); x < W; x += 30 * u) {
      const k = Math.max(0, 1 - Math.hypot(W - x, y) / (320 * u));
      if (k > 0) { ctx.beginPath(); ctx.arc(x, y, 6 * u * k + 1 * u, 0, 7); ctx.fill(); }
    }
    ctx.strokeStyle = dotC; ctx.lineWidth = 6 * u; ctx.lineCap = 'round';
    [[0.08, 0.55], [0.93, 0.5]].forEach(([fx, fy]) => {
      const x = W * fx, y = H * fy, r = 16 * u;
      ctx.beginPath(); ctx.moveTo(x - r, y); ctx.lineTo(x + r, y); ctx.moveTo(x, y - r); ctx.lineTo(x, y + r); ctx.stroke();
    });
    ctx.lineCap = 'butt';
  }
  function outlined(ctx, text, x, y, size, u, fill, line) {
    ctx.save();
    ctx.lineJoin = 'round'; ctx.lineWidth = size * 0.16; ctx.strokeStyle = line;
    const dx = size * 0.05, dy = size * 0.06;
    ctx.strokeText(text, x + dx, y + dy); ctx.fillStyle = line; ctx.fillText(text, x + dx, y + dy);
    ctx.strokeText(text, x, y); ctx.fillStyle = fill; ctx.fillText(text, x, y);
    ctx.restore();
  }
  // 둥근 창 모양 사진 틀 (윗줄 + 동그라미 3개). h는 사진 높이, 전체 높이는 h + 윗줄
  function popWindow(ctx, card, x, y, w, h, u, c, pal) {
    const bar = 44 * u, ins = 12 * u, r = 26 * u, tot = h + bar;
    ctx.fillStyle = '#141414'; roundRect(ctx, x + 12 * u, y + 12 * u, w, tot, r); ctx.fill();
    ctx.fillStyle = '#ffffff'; roundRect(ctx, x, y, w, tot, r); ctx.fill();
    ctx.save(); roundRect(ctx, x, y, w, bar + r, r); ctx.clip();
    ctx.fillStyle = pal.hot; ctx.fillRect(x, y, w, bar);
    ctx.restore();
    ctx.fillStyle = '#ffffff'; ctx.fillRect(x, y + bar, w, 2 * u);
    [0, 1, 2].forEach(i => { ctx.beginPath(); ctx.arc(x + 34 * u + i * 30 * u, y + bar / 2, 9 * u, 0, 7); ctx.fillStyle = '#ffffff'; ctx.fill(); ctx.lineWidth = 3 * u; ctx.strokeStyle = '#141414'; ctx.stroke(); });
    const geo = photoOr(ctx, card, x + ins, y + bar + 2 * u, w - ins * 2, h - ins - 2 * u, 16 * u, u, c);
    roundRect(ctx, x, y, w, tot, r); ctx.lineWidth = 5 * u; ctx.strokeStyle = '#141414'; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x, y + bar); ctx.lineTo(x + w, y + bar); ctx.stroke();
    return geo;
  }
  function sticker(ctx, x, y, r, fill, line, shape, u) {
    ctx.save(); ctx.beginPath();
    if (shape === 'star') {
      for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.48 : r; ctx[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
      ctx.closePath();
    } else ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = fill; ctx.fill(); ctx.lineJoin = 'round'; ctx.lineWidth = 4.5 * u; ctx.strokeStyle = line; ctx.stroke();
    ctx.restore();
  }
  function gridBg(ctx, W, H, u, c) {
    ctx.fillStyle = mix(c, '#ffffff', 0.92); ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = rgba(c, 0.16); ctx.lineWidth = 1.5 * u;
    for (let x = 0; x <= W; x += 40 * u) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y <= H; y += 40 * u) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  }
  // 프로그램 창 모양 틀. 윗줄 높이를 돌려줌
  function winFrame(ctx, x, y, w, h, u, c, label) {
    const bar = 58 * u;
    ctx.fillStyle = rgba(c, 0.28); ctx.fillRect(x + 14 * u, y + 14 * u, w, h);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = c; ctx.fillRect(x, y, w, bar);
    ctx.lineWidth = 5 * u; ctx.strokeStyle = c; ctx.strokeRect(x, y, w, h);
    const on = onColor(c), s = 22 * u;
    ctx.strokeStyle = on; ctx.lineWidth = 3 * u;
    for (let i = 0; i < 3; i++) {
      const bx = x + w - 28 * u - (3 - i) * (s + 12 * u) + 12 * u, by = y + (bar - s) / 2;
      ctx.strokeRect(bx, by, s, s);
      ctx.beginPath();
      if (i === 0) { ctx.moveTo(bx + 6 * u, by + s / 2); ctx.lineTo(bx + s - 6 * u, by + s / 2); }
      else if (i === 1) ctx.rect(bx + 6 * u, by + 6 * u, s - 12 * u, s - 12 * u);
      else { ctx.moveTo(bx + 6 * u, by + 6 * u); ctx.lineTo(bx + s - 6 * u, by + s - 6 * u); ctx.moveTo(bx + s - 6 * u, by + 6 * u); ctx.lineTo(bx + 6 * u, by + s - 6 * u); }
      ctx.stroke();
    }
    if (label) { const L = fit(ctx, label, w - 200 * u, 26 * u, 20 * u, 1, z => `700 ${z}px ${bodyFamily}`); ctx.font = `700 ${L.size}px ${bodyFamily}`; ctx.fillStyle = on; ctx.textBaseline = 'middle'; ctx.fillText(L.lines[0], x + 26 * u, y + bar / 2 + 1 * u); ctx.textBaseline = 'alphabetic'; }
    return bar;
  }
  function pastelBg(ctx, W, H, u, c) {
    const base = mix(c, '#ffffff', 0.6);
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, mix(base, '#ffc2dc', 0.45));
    g.addColorStop(0.5, mix(base, '#d9d2ff', 0.35));
    g.addColorStop(1, mix(base, '#b9d7ff', 0.5));
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    const r = ctx.createRadialGradient(W * 0.2, H * 0.12, 0, W * 0.2, H * 0.12, W * 0.7);
    r.addColorStop(0, 'rgba(255,255,255,0.55)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = r; ctx.fillRect(0, 0, W, H);
    ctx.lineWidth = 2 * u; ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.strokeRect(36 * u, 36 * u, W - 72 * u, H - 72 * u);
    [[0.88, 0.09, 18], [0.93, 0.15, 9], [0.1, 0.86, 16], [0.16, 0.91, 8], [0.9, 0.62, 10]].forEach(([fx, fy, s]) => sparkle(ctx, W * fx, H * fy, s * u, '#ffffff'));
  }
  function sparkle(ctx, x, y, r, color) {
    ctx.save(); ctx.fillStyle = color; ctx.beginPath();
    ctx.moveTo(x, y - r);
    ctx.quadraticCurveTo(x, y, x + r, y); ctx.quadraticCurveTo(x, y, x, y + r);
    ctx.quadraticCurveTo(x, y, x - r, y); ctx.quadraticCurveTo(x, y, x, y - r);
    ctx.fill(); ctx.restore();
  }
  function softPhoto(ctx, card, x, y, w, h, u, c) {
    const b = 10 * u;
    ctx.save(); ctx.shadowColor = rgba(mix(c, '#2a2140', 0.6), 0.25); ctx.shadowBlur = 40 * u; ctx.shadowOffsetY = 14 * u;
    ctx.fillStyle = '#ffffff'; roundRect(ctx, x - b, y - b, w + b * 2, h + b * 2, 36 * u); ctx.fill();
    ctx.restore();
    return photoOr(ctx, card, x, y, w, h, 28 * u, u, c);
  }
  function thinFrame(ctx, W, H, u) {
    ctx.lineWidth = 2.5 * u; ctx.strokeStyle = 'rgba(255,255,255,0.82)';
    ctx.strokeRect(40 * u, 40 * u, W - 80 * u, H - 80 * u);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    [[40, 40], [W / u - 40, 40], [40, H / u - 40], [W / u - 40, H / u - 40]].forEach(([fx, fy]) => ctx.fillRect(fx * u - 6 * u, fy * u - 6 * u, 12 * u, 12 * u));
  }
  // 블랙 헤더 바닥줄: #센터이름 · @계정
  function tagLine(ctx, o, e, y) {
    const parts = [];
    if (o.center) parts.push('#' + String(o.center).replace(/\s+/g, ''));
    if (o.handle) parts.push('@' + String(o.handle).replace(/^@/, ''));
    if (!parts.length) return;
    ctx.font = e.bold(24 * e.u); ctx.fillStyle = '#8a8a8a'; ctx.textAlign = 'right';
    ctx.fillText(fit(ctx, parts.join('  '), e.TW, 24 * e.u, 18 * e.u, 1, e.bold).lines[0], e.W - e.M, y);
    ctx.textAlign = 'left';
  }

  // ---------- 표지와 안쪽 장 나누기 ----------
  // 안쪽 장 윗줄: 행사 이름(왼쪽) + 쪽 번호(오른쪽)
  function band(ctx, e, x, y, w, color, numColor) {
    const u = e.u;
    ctx.textBaseline = 'alphabetic';
    if (e.pageTag) {
      ctx.font = e.bold(26 * u); ctx.fillStyle = numColor || color; ctx.textAlign = 'right';
      ctx.fillText(e.pageTag, x + w, y + 26 * u); ctx.textAlign = 'left';
    }
    if (e.event) {
      const room = w - (e.pageTag ? 150 * u : 0);
      const S = fit(ctx, e.event, room, 26 * u, 20 * u, 1, e.bold);
      ctx.font = e.bold(S.size); ctx.fillStyle = color;
      ctx.fillText(S.lines[0], x, y + 26 * u);
    }
  }
  function photoClip(ctx, card, path, x, y, w, h, u, c) {
    ctx.save(); path(); ctx.clip();
    let geo = null;
    if (card.photo) { geo = drawPhoto(ctx, card.photo, x, y, w, h, card.view); geo.box = [x, y, w, h]; }
    else placeholder(ctx, x, y, w, h, u, c);
    ctx.restore();
    return geo;
  }
  function subLine(ctx, e, text, x, y, maxW, color, size) {
    if (!text) return y;
    const S = fit(ctx, text, maxW, size || 34 * e.u, 22 * e.u, 1, e.bold);
    ctx.font = e.bold(S.size); ctx.fillStyle = color; ctx.fillText(S.lines[0], x, y + S.size);
    return y + S.size;
  }

  const COVERS = {
    frame(ctx, card, o, e) {
      const { W, H, u, c, cOn, M, TW } = e, sq = H / W < 1.1;
      ctx.fillStyle = c; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = rgba(cOn, 0.08);
      ctx.beginPath(); ctx.arc(W * 0.92, H * 0.06, W * 0.36, 0, 7); ctx.fill();
      drawLogo(ctx, o.logo, Object.assign({}, o, { logoBg: true }), W, H, u, 'tl');
      let y = o.logo ? 160 * u : 100 * u;
      if (card.sub) { y = subLine(ctx, e, card.sub, M, y, TW, rgba(cOn, 0.85)) + 24 * u; }
      const T = fit(ctx, card.title, TW, sq ? 104 * u : 124 * u, 58 * u, 3, e.head);
      ctx.font = e.head(T.size);
      y = titleLines(ctx, T.lines, T.size, M, y, cOn, null, null, 1.12) + 44 * u;
      const pad = 18 * u, fy = y, fh = H - 70 * u - fy;
      shadowed(ctx, u, () => { ctx.fillStyle = '#ffffff'; ctx.fillRect(M - pad, fy, TW + pad * 2, fh); });
      return photoOr(ctx, card, M, fy + pad, TW, fh - pad * 2, 0, u, c);
    },
    polaroid(ctx, card, o, e) {
      const { W, H, u, c, TW } = e, sq = H / W < 1.1;
      paperBg(ctx, W, H, u, c);
      drawLogo(ctx, o.logo, Object.assign({}, o, { logoBg: false }), W, H, u, 'tl');
      let y = o.logo ? 150 * u : 90 * u;
      const T = fit(ctx, card.title, TW, sq ? 116 * u : 136 * u, 60 * u, 2, e.head);
      ctx.font = e.head(T.size); ctx.textAlign = 'center'; ctx.fillStyle = '#222';
      y = centerLines(ctx, T.lines, T.size, W / 2, y, 1.08);
      const lw = Math.min(TW, ctx.measureText(T.lines[T.lines.length - 1]).width);
      wavy(ctx, (W - lw) / 2, y + 8 * u, lw, u, c);
      ctx.textAlign = 'left';
      y += 40 * u;
      if (card.sub) { ctx.textAlign = 'center'; subLine(ctx, e, card.sub, W / 2, y, TW, '#555', 32 * u); ctx.textAlign = 'left'; y += 60 * u; }
      const pw = W * (sq ? 0.52 : 0.64), ins = 26 * u, bottom = 80 * u;
      const pht = H - bottom - y - 20 * u, ph = pht - ins - 70 * u;
      const cx = W / 2, cy = y + pht / 2 + 10 * u;
      [[7, 40, -10], [-6, -36, 6]].forEach(([deg, dx, dy]) => {
        ctx.save(); ctx.translate(cx + dx * u, cy + dy * u); ctx.rotate(deg * Math.PI / 180);
        shadowed(ctx, u, () => { ctx.fillStyle = '#fbfaf6'; ctx.fillRect(-pw / 2, -pht / 2, pw, pht); });
        ctx.fillStyle = rgba(c, 0.16); ctx.fillRect(-pw / 2 + ins, -pht / 2 + ins, pw - ins * 2, ph);
        ctx.restore();
      });
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(-2 * Math.PI / 180); ctx.translate(-pw / 2, -pht / 2);
      shadowed(ctx, u, () => { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, pw, pht); });
      const geo = photoOr(ctx, card, ins, ins, pw - ins * 2, ph, 0, u, c);
      tape(ctx, pw / 2, -4 * u, 200 * u, 52 * u, 0.05, rgba(c, 0.45));
      ctx.restore();
      return geo;
    },
    magazine(ctx, card, o, e) {
      const { W, H, u, c, cOn, M, TW } = e;
      let geo = null;
      if (card.photo) { geo = drawPhoto(ctx, card.photo, 0, 0, W, H, card.view); geo.box = [0, 0, W, H]; }
      else { ctx.fillStyle = '#2a2a2a'; ctx.fillRect(0, 0, W, H); placeholder(ctx, 0, 0, W, H, u, c); }
      const g = ctx.createLinearGradient(0, 0, 0, 260 * u); g.addColorStop(0, 'rgba(0,0,0,0.55)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, 260 * u);
      grad(ctx, H * 0.4, H, W, 0.85);
      const mh = 130 * u;
      if (o.logo) {
        const k = Math.min(340 * u / o.logo.width, 80 * u / o.logo.height);
        ctx.save(); if (logoIsDark(o.logo)) { ctx.shadowColor = 'rgba(255,255,255,0.9)'; ctx.shadowBlur = 12 * u; ctx.drawImage(o.logo, M, (mh - o.logo.height * k) / 2 + 10 * u, o.logo.width * k, o.logo.height * k); }
        ctx.drawImage(o.logo, M, (mh - o.logo.height * k) / 2 + 10 * u, o.logo.width * k, o.logo.height * k); ctx.restore();
      } else {
        ctx.font = `800 ${50 * u}px "Nanum Myeongjo", serif`; ctx.fillStyle = '#ffffff';
        ctx.fillText(fit(ctx, o.center || '센터 소식', W * 0.6, 50 * u, 30 * u, 1, s => `800 ${s}px "Nanum Myeongjo", serif`).lines[0], M, mh / 2 + 26 * u);
      }
      ctx.font = e.bold(24 * u); ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.textAlign = 'right';
      ctx.fillText(o.handle ? '@' + String(o.handle).replace(/^@/, '') : '현장 스케치', W - M, mh / 2 + 18 * u); ctx.textAlign = 'left';
      ctx.fillStyle = '#ffffff'; ctx.fillRect(M, mh + 8 * u, TW, 4 * u); ctx.fillRect(M, mh + 20 * u, TW, 1.5 * u);
      const T = fit(ctx, card.title, TW, 118 * u, 58 * u, 3, e.head);
      const need = T.size * 1.16 * T.lines.length;
      let y = H - 100 * u - need;
      if (card.sub) {
        const S = fit(ctx, card.sub, TW - 40 * u, 30 * u, 22 * u, 1, e.bold);
        ctx.font = e.bold(S.size); const sw = ctx.measureText(S.lines[0]).width + 36 * u;
        ctx.fillStyle = c; ctx.fillRect(M, y - 84 * u, sw, S.size + 26 * u);
        ctx.fillStyle = cOn; ctx.fillText(S.lines[0], M + 18 * u, y - 84 * u + S.size + 8 * u);
      }
      ctx.font = e.head(T.size);
      bodyLines(ctx, T.lines, T.size, M, y, '#ffffff', 1.16);
      ctx.fillStyle = '#ffffff'; ctx.fillRect(M, H - 56 * u, TW, 2 * u);
      return geo;
    },
    bubble(ctx, card, o, e) {
      const { W, H, u, c, cOn, M, TW } = e, sq = H / W < 1.1;
      ctx.fillStyle = mix(c, '#ffffff', 0.84); ctx.fillRect(0, 0, W, H);
      dots(ctx, W, H, u, rgba(c, 0.16));
      const bx = M - 20 * u, bw = TW + 40 * u, by = 60 * u;
      const ix = bx + 50 * u, iw = bw - 100 * u;
      const T = fit(ctx, card.title, iw, sq ? 100 * u : 118 * u, 56 * u, 3, e.head);
      const bh = 60 * u + (card.sub ? 80 * u : 0) + T.size * 1.14 * T.lines.length + 50 * u;
      bubbleBox(ctx, bx, by, bw, bh, u, 'down', W * 0.72, c, null);
      let y = by + 56 * u;
      if (card.sub) { const S = fit(ctx, card.sub, iw, 30 * u, 22 * u, 1, e.bold); pill(ctx, S.lines[0], ix - 4 * u, y - 10 * u, u, '#ffffff', mix(c, '#000000', 0.3)); y += 76 * u; }
      ctx.font = e.head(T.size);
      titleLines(ctx, T.lines, T.size, ix, y, cOn, null, null, 1.14);
      const py = by + bh + 70 * u, ph = H - py - 60 * u, bwid = 14 * u;
      shadowed(ctx, u, () => { ctx.fillStyle = '#ffffff'; roundRect(ctx, M - bwid, py - bwid, TW + bwid * 2, ph + bwid * 2, 56 * u); ctx.fill(); });
      const geo = photoOr(ctx, card, M, py, TW, ph, 44 * u, u, c);
      drawLogo(ctx, o.logo, Object.assign({}, o, { logoBg: true, logoInset: 44 + 50 }), W, H, u, 'bl');
      return geo;
    },
    dark(ctx, card, o, e) {
      const { W, H, u, c, M, TW } = e;
      const glow = mix(c, '#ffffff', 0.35);
      let geo = null;
      if (card.photo) { geo = drawPhoto(ctx, card.photo, 0, 0, W, H, card.view); geo.box = [0, 0, W, H]; }
      else { ctx.fillStyle = '#111316'; ctx.fillRect(0, 0, W, H); placeholder(ctx, 0, 0, W, H, u, c); }
      ctx.fillStyle = 'rgba(10,12,16,0.35)'; ctx.fillRect(0, 0, W, H);
      grad(ctx, H * 0.3, H, W, 0.92);
      const g = ctx.createRadialGradient(W * 0.1, H, 0, W * 0.1, H, W);
      g.addColorStop(0, rgba(c, 0.45)); g.addColorStop(1, rgba(c, 0));
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      ctx.save(); ctx.shadowColor = glow; ctx.shadowBlur = 18 * u; ctx.lineWidth = 3 * u; ctx.strokeStyle = glow;
      roundRect(ctx, 44 * u, 44 * u, W - 88 * u, H - 88 * u, 28 * u); ctx.stroke(); ctx.restore();
      drawLogo(ctx, o.logo, Object.assign({}, o, { logoBg: true, logoInset: 80 }), W, H, u, 'tl');
      const T = fit(ctx, card.title, TW, 124 * u, 58 * u, 3, e.head);
      const need = T.size * 1.14 * T.lines.length;
      let y = H - 110 * u - need;
      if (card.sub) subLine(ctx, e, card.sub, M, y - 70 * u, TW, glow, 34 * u);
      ctx.font = e.head(T.size);
      ctx.save(); ctx.shadowColor = rgba(glow, 0.6); ctx.shadowBlur = 24 * u;
      T.lines.forEach((ln, i) => { ctx.fillStyle = i === T.lines.length - 1 ? glow : '#ffffff'; ctx.fillText(ln, M, y + T.size * 1.14 * i + T.size); });
      ctx.restore();
      return geo;
    },
    news(ctx, card, o, e) {
      const { W, H, u, c, cOn, M, TW } = e;
      let geo = null;
      if (card.photo) { geo = drawPhoto(ctx, card.photo, 0, 0, W, H, card.view); geo.box = [0, 0, W, H]; }
      else { ctx.fillStyle = '#333'; ctx.fillRect(0, 0, W, H); placeholder(ctx, 0, 0, W, H, u, c); }
      drawLogo(ctx, o.logo, Object.assign({}, o, { logoBg: true }), W, H, u, 'tr');
      ctx.font = e.bold(30 * u);
      const live = '현장 소식', lw = ctx.measureText(live).width + 44 * u;
      ctx.fillStyle = c; ctx.fillRect(M - 20 * u, 56 * u, lw, 60 * u);
      ctx.fillStyle = cOn; ctx.textBaseline = 'middle'; ctx.fillText(live, M + 2 * u, 86 * u); ctx.textBaseline = 'alphabetic';
      const T = fit(ctx, card.title, TW, 104 * u, 54 * u, 3, e.head);
      const th = T.size * 1.16 * T.lines.length + 70 * u, sh = card.sub ? 84 * u : 0;
      const ty = H - 60 * u - sh - th;
      ctx.fillStyle = c; ctx.fillRect(0, ty, W, th);
      ctx.font = e.head(T.size);
      bodyLines(ctx, T.lines, T.size, M, ty + 30 * u, cOn, 1.16);
      if (card.sub) {
        ctx.fillStyle = '#111111'; ctx.fillRect(0, ty + th, W, sh);
        ctx.textBaseline = 'middle';
        const S = fit(ctx, card.sub, TW, 32 * u, 22 * u, 1, e.bold); ctx.font = e.bold(S.size); ctx.fillStyle = '#ffffff';
        ctx.fillText(S.lines[0], M, ty + th + sh / 2 + 1 * u); ctx.textBaseline = 'alphabetic';
      }
      ctx.fillStyle = '#111111'; ctx.fillRect(0, H - 60 * u, W, 60 * u);
      if (o.center) { ctx.font = e.bold(24 * u); ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.textBaseline = 'middle'; ctx.fillText(fit(ctx, o.center, TW, 24 * u, 18 * u, 1, e.bold).lines[0], M, H - 30 * u); ctx.textBaseline = 'alphabetic'; }
      return geo;
    },
    grid(ctx, card, o, e) {
      const { W, H, u, c, M, TW } = e, sq = H / W < 1.1, deep = mix(c, '#000000', 0.25);
      gridBg(ctx, W, H, u, c);
      drawLogo(ctx, o.logo, Object.assign({}, o, { logoBg: false }), W, H, u, 'tl');
      let y = o.logo ? 160 * u : 100 * u;
      if (card.sub) {
        const S = fit(ctx, card.sub, TW - 40 * u, 32 * u, 22 * u, 1, e.bold);
        ctx.font = e.bold(S.size); const sw = ctx.measureText(S.lines[0]).width + 36 * u;
        ctx.fillStyle = deep; roundRect(ctx, M, y, sw, S.size + 24 * u, 8 * u); ctx.fill();
        ctx.fillStyle = '#ffffff'; ctx.fillText(S.lines[0], M + 18 * u, y + S.size + 7 * u);
        y += S.size + 50 * u;
      }
      const T = fit(ctx, card.title, TW, sq ? 108 * u : 128 * u, 58 * u, 3, e.head);
      ctx.font = e.head(T.size);
      T.lines.forEach((ln, i) => {
        const by = y + T.size * 1.16 * i + T.size, w = ctx.measureText(ln).width;
        ctx.fillStyle = rgba(c, 0.28); ctx.fillRect(M - 8 * u, by - T.size * 0.38, w + 16 * u, T.size * 0.44);
        ctx.fillStyle = deep; ctx.fillText(ln, M, by);
      });
      y += T.size * 1.16 * T.lines.length + 50 * u;
      const pw = TW - 20 * u, ph = H - 80 * u - y, b = 14 * u, ang = 1.5 * Math.PI / 180;
      ctx.save(); ctx.translate(W / 2, y + ph / 2); ctx.rotate(ang); ctx.translate(-pw / 2, -ph / 2);
      shadowed(ctx, u, () => { ctx.fillStyle = '#ffffff'; ctx.fillRect(-b, -b, pw + b * 2, ph + b * 2); });
      const geo = photoOr(ctx, card, 0, 0, pw, ph, 0, u, c);
      tape(ctx, 30 * u, -6 * u, 150 * u, 44 * u, -0.6, rgba(c, 0.5));
      tape(ctx, pw - 30 * u, -6 * u, 150 * u, 44 * u, 0.6, rgba(c, 0.5));
      ctx.restore();
      return geo;
    },
    pastel(ctx, card, o, e) {
      const { W, H, u, c, M, TW } = e, sq = H / W < 1.1, ink = mix(c, '#2a2140', 0.78);
      pastelBg(ctx, W, H, u, c);
      drawLogo(ctx, o.logo, Object.assign({}, o, { logoBg: false, logoInset: 64 }), W, H, u, 'tl');
      let y = o.logo ? 180 * u : 120 * u;
      ctx.textAlign = 'center';
      if (card.sub) { y = subLine(ctx, e, card.sub, W / 2, y, TW, rgba(ink, 0.8), 30 * u) + 26 * u; }
      const T = fit(ctx, card.title, TW - 40 * u, sq ? 96 * u : 112 * u, 52 * u, 3, e.head);
      ctx.font = e.head(T.size); ctx.fillStyle = ink;
      y = centerLines(ctx, T.lines, T.size, W / 2, y, 1.22) + 20 * u;
      ctx.textAlign = 'left';
      sparkle(ctx, W / 2, y + 14 * u, 18 * u, '#ffffff'); y += 54 * u;
      const aw = TW - 120 * u, ax = (W - aw) / 2, ah = H - 70 * u - y, r = aw / 2;
      const arch = () => { ctx.beginPath(); ctx.moveTo(ax, y + ah); ctx.lineTo(ax, y + r); ctx.arc(ax + r, y + r, r, Math.PI, 0); ctx.lineTo(ax + aw, y + ah); ctx.closePath(); };
      ctx.save(); ctx.shadowColor = rgba(ink, 0.25); ctx.shadowBlur = 40 * u; ctx.shadowOffsetY = 14 * u; arch(); ctx.fillStyle = '#ffffff'; ctx.fill(); ctx.restore();
      const geo = photoClip(ctx, card, arch, ax, y, aw, ah, u, c);
      arch(); ctx.lineWidth = 10 * u; ctx.strokeStyle = '#ffffff'; ctx.stroke();
      return geo;
    },
    header(ctx, card, o, e) {
      const { W, H, u, c, M, TW } = e, sq = H / W < 1.1;
      ctx.fillStyle = '#121212'; ctx.fillRect(0, 0, W, H);
      drawLogo(ctx, o.logo, Object.assign({}, o, { logoBg: true }), W, H, u, 'tl');
      let y = o.logo ? 170 * u : 110 * u;
      const T = fit(ctx, card.title, TW, sq ? 100 * u : 118 * u, 54 * u, 3, e.head);
      ctx.font = e.head(T.size); ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center';
      y = centerLines(ctx, T.lines, T.size, W / 2, y, 1.14) + 30 * u;
      ctx.fillStyle = c; ctx.fillRect(W / 2 - 40 * u, y, 80 * u, 7 * u); y += 30 * u;
      if (card.sub) y = subLine(ctx, e, card.sub, W / 2, y, TW, 'rgba(255,255,255,0.75)', 30 * u) + 10 * u;
      ctx.textAlign = 'left';
      const py = y + 40 * u;
      const geo = photoOr(ctx, card, 0, py, W, H - py, 0, u, c);
      return geo;
    }
  };

  const INNERS = {
    full(ctx, card, o, e) {
      const { W, H, u, c, M, TW } = e, sq = H / W < 1.1;
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
      const ph = H * (sq ? 0.6 : 0.64);
      const geo = photoOr(ctx, card, 0, 0, W, ph, 0, u, c);
      drawLogo(ctx, o.logo, Object.assign({}, o, { logoBg: true }), W, ph, u, 'tl');
      ctx.fillStyle = c; ctx.fillRect(0, ph, W, 12 * u);
      let y = ph + 50 * u;
      band(ctx, e, M, y, TW, c, '#888');
      y += 62 * u;
      const B = fit(ctx, card.title, TW, 52 * u, 34 * u, 4, e.bold);
      ctx.font = e.bold(B.size);
      const room = H - 50 * u - y, need = B.size * 1.42 * B.lines.length;
      bodyLines(ctx, B.lines, B.size, M, y + Math.max(0, (room - need) / 2 - 10 * u), '#1a1a1a', 1.42);
      return geo;
    },
    block(ctx, card, o, e) {
      const { W, H, u, c, M, TW } = e, sq = H / W < 1.1;
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = c; ctx.fillRect(0, 0, 26 * u, H);
      const ph = H * (sq ? 0.58 : 0.62);
      const geo = photoOr(ctx, card, 26 * u, 0, W - 26 * u, ph, 0, u, c);
      drawLogo(ctx, o.logo, Object.assign({}, o, { logoBg: true, logoInset: 70 }), W, ph, u, 'tl');
      let y = ph + 46 * u;
      if (e.event) { ctx.fillStyle = c; ctx.fillRect(M, y + 4 * u, 22 * u, 22 * u); const S = fit(ctx, e.event, TW - 200 * u, 26 * u, 20 * u, 1, e.bold); ctx.font = e.bold(S.size); ctx.fillStyle = '#333'; ctx.fillText(S.lines[0], M + 36 * u, y + 24 * u); }
      if (card.page) {
        ctx.font = e.head(120 * u); ctx.fillStyle = rgba(c, 0.9); ctx.textAlign = 'right';
        ctx.fillText(pad2(card.page), W - M + 20 * u, H - 44 * u); ctx.textAlign = 'left';
      }
      y += 64 * u;
      const B = fit(ctx, card.title, TW - 150 * u, 50 * u, 32 * u, 4, e.bold);
      ctx.font = e.bold(B.size);
      bodyLines(ctx, B.lines, B.size, M, y, '#1a1a1a', 1.42);
      return geo;
    },
    pop(ctx, card, o, e) {
      const { W, H, u, c, M, TW } = e, sq = H / W < 1.1, pal = popPal(c);
      const light = mix(c, '#ffffff', 0.82);
      ctx.fillStyle = light; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = c; ctx.fillRect(0, 0, W, 108 * u);
      ctx.fillStyle = '#141414'; ctx.fillRect(0, 108 * u, W, 5 * u);
      drawLogo(ctx, o.logo, Object.assign({}, o, { logoBg: true, logoInset: 26, logoSize: (o.logoSize || 100) * 0.75 }), W, H, u, 'tl');
      if (e.event) {
        const S = fit(ctx, e.event, W * 0.5, 28 * u, 20 * u, 1, e.bold);
        ctx.font = e.bold(S.size); ctx.fillStyle = pal.onBg; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
        ctx.fillText(S.lines[0], W - M, 56 * u); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      }
      const top = 160 * u, ph = H * (sq ? 0.46 : 0.5);
      const geo = popWindow(ctx, card, M - 10 * u, top, TW + 20 * u, ph, u, c, pal);
      const by = top + ph + 44 * u + 40 * u, bh = H - by - 56 * u;
      ctx.fillStyle = '#141414'; roundRect(ctx, M, by + 10 * u, TW + 10 * u, bh, 28 * u); ctx.fill();
      ctx.fillStyle = '#ffffff'; roundRect(ctx, M - 10 * u, by, TW + 20 * u, bh, 28 * u); ctx.fill();
      ctx.lineWidth = 5 * u; ctx.strokeStyle = '#141414'; ctx.stroke();
      const B = fit(ctx, card.title, TW - 60 * u, 52 * u, 32 * u, 4, e.bold);
      ctx.font = e.bold(B.size);
      const need = B.size * 1.4 * B.lines.length;
      bodyLines(ctx, B.lines, B.size, M + 20 * u, by + Math.max(22 * u, (bh - need) / 2 - 8 * u), '#141414', 1.4);
      if (card.page) {
        const sx = W - M - 20 * u, sy = by - 4 * u;
        sticker(ctx, sx, sy, 52 * u, pal.hot, '#141414', 'star', u);
        ctx.font = e.head(34 * u); ctx.fillStyle = onColor(pal.hot); ctx.textAlign = 'center';
        ctx.fillText(pad2(card.page), sx, sy + 12 * u); ctx.textAlign = 'left';
      }
      return geo;
    },
    frameover(ctx, card, o, e) {
      const { W, H, u, c, M, TW } = e, sq = H / W < 1.1;
      const deep = mix(c, '#121214', 0.78);
      ctx.fillStyle = deep; ctx.fillRect(0, 0, W, H);
      const ph = H * (sq ? 0.58 : 0.62);
      const geo = photoOr(ctx, card, 0, 0, W, ph, 0, u, c);
      ctx.lineWidth = 2 * u; ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      ctx.strokeRect(36 * u, 36 * u, W - 72 * u, ph - 36 * u);
      drawLogo(ctx, o.logo, Object.assign({}, o, { logoBg: true, logoInset: 64 }), W, ph, u, 'tl');
      let y = ph + 54 * u;
      band(ctx, e, M, y, TW, 'rgba(255,255,255,0.65)', rgba(mix(c, '#ffffff', 0.5), 1));
      y += 50 * u;
      ctx.fillStyle = 'rgba(255,255,255,0.4)'; ctx.fillRect(M, y, 80 * u, 2 * u);
      y += 34 * u;
      const B = fit(ctx, card.title, TW, 50 * u, 32 * u, 4, e.bold);
      ctx.font = e.bold(B.size);
      bodyLines(ctx, B.lines, B.size, M, y, '#ffffff', 1.5);
      return geo;
    }
  };

  // card: {kind:'cover'|'photo'|'end', photo, view, title, sub, body, page, total}
  // o: {W,H,template,color,font,logo,logoPos,logoBg,logoSize,center,handle}
  function render(ctx, card, o) {
    const W = o.W, H = o.H, u = W / 1080;
    const F = FONTS[o.font] || FONTS.pre;
    const fk = o.fontReady === false ? 1 : (F.k || 1);
    const head = s => `${F.head} ${Math.round(s * fk)}px ${F.family}`;
    const body = s => `${500} ${s}px ${bodyFamily}`;
    const bold = s => `${700} ${s}px ${bodyFamily}`;
    const c = o.color || '#1a7f6b', cOn = onColor(c);
    const M = 80 * u, TW = W - M * 2;
    const t = o.template || 'full';
    let geo = null;
    ctx.save();
    ctx.textAlign = 'left';
    ctx.clearRect(0, 0, W, H);

    const env = { W, H, u, F, head, body, bold, c, cOn, M, TW, pageTag: card.total ? pad2(card.page) + ' / ' + pad2(card.total) : '', event: String(card.event || '').trim() };
    if (card.kind === 'cover' && COVERS[t]) { geo = COVERS[t](ctx, card, o, env); ctx.restore(); return geo; }
    if (card.kind === 'photo' && INNERS[t]) { geo = INNERS[t](ctx, card, Object.assign({}, o, { inner: true }), env); ctx.restore(); return geo; }
    if (EXTRA[t]) {
      if (card.kind === 'photo') o = Object.assign({}, o, { inner: true });
      geo = card.kind === 'end' ? (EXTRA[t].end(ctx, card, o, env), null) : EXTRA[t].card(ctx, card, o, env);
      ctx.restore();
      return geo;
    }

    if (card.kind === 'end') {
      const bg = t === 'frame' ? '#ffffff' : c;
      const withPhoto = t === 'full' && card.photo;
      const fg = t === 'frame' ? '#141414' : withPhoto ? '#ffffff' : cOn;
      ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
      if (withPhoto) {
        drawPhoto(ctx, card.photo, 0, 0, W, H, card.view);
        ctx.fillStyle = 'rgba(12,12,14,0.62)'; ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = rgba(c, 0.38); ctx.fillRect(0, 0, W, H);
      }
      if (t === 'frame') { ctx.fillStyle = c; ctx.fillRect(0, 0, W, 18 * u); ctx.fillRect(0, H - 18 * u, W, 18 * u); }
      ctx.textAlign = 'center';
      const T = fit(ctx, card.title || '함께해 주셔서 감사합니다', TW, 92 * u, 52 * u, 3, head);
      const B = card.body ? fit(ctx, card.body, TW - 40 * u, 44 * u, 30 * u, 5, body) : { size: 0, lines: [] };
      let lk = 0, lw = 0, lh2 = 0;
      if (o.logo) { lk = Math.min(420 * u / o.logo.width, 170 * u / o.logo.height); lw = o.logo.width * lk; lh2 = o.logo.height * lk; }
      const block = (o.logo ? lh2 + 90 * u : 0) + T.size * 1.2 * T.lines.length + (B.lines.length ? 74 * u + B.size * 1.5 * B.lines.length : 0);
      let y = Math.max(90 * u, (H - 120 * u - block) / 2);
      if (o.logo) {
        const pad = 28 * u;
        ctx.drawImage(o.logo, (W - lw) / 2, y, lw, lh2);
        y += lh2 + 90 * u;
      }
      ctx.font = head(T.size);
      ctx.fillStyle = fg;
      T.lines.forEach((ln, i) => ctx.fillText(ln, W / 2, y + T.size * 1.2 * i + T.size));
      y += T.size * 1.2 * T.lines.length + 40 * u;
      if (B.lines.length) {
        ctx.fillStyle = t === 'frame' ? c : rgba(fg, 0.7); ctx.fillRect(W / 2 - 36 * u, y - 6 * u, 72 * u, 6 * u); y += 34 * u;
        ctx.font = body(B.size);
        ctx.fillStyle = t === 'frame' ? '#444' : withPhoto ? 'rgba(255,255,255,0.9)' : rgba(cOn === '#ffffff' ? '#ffffff' : '#111111', 0.88);
        B.lines.forEach((ln, i) => ctx.fillText(ln, W / 2, y + B.size * 1.5 * i + B.size));
      }
      ctx.font = bold(34 * u);
      ctx.fillStyle = fg;
      const foot = [o.center, o.handle ? '@' + String(o.handle).replace(/^@/, '') : ''].filter(Boolean).join('  ·  ');
      if (foot) ctx.fillText(foot, W / 2, H - 92 * u);
      ctx.textAlign = 'left';
      ctx.restore();
      return null;
    }

    const isCover = card.kind === 'cover';
    if (!isCover) o = Object.assign({}, o, { inner: true });
    const pageTag = card.total ? pad2(card.page) + ' / ' + pad2(card.total) : '';

    if (t === 'frame') {
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
      const ph = H * (isCover ? 0.6 : 0.66), pm = 56 * u;
      if (card.photo) geo = drawPhoto(ctx, card.photo, pm, pm, W - pm * 2, ph, card.view, 30 * u);
      else placeholder(ctx, pm, pm, W - pm * 2, ph, u, c);
      if (geo) geo.box = [pm, pm, W - pm * 2, ph];
      drawLogo(ctx, o.logo, Object.assign({}, o, { logoBg: true, logoInset: 80 }), W, pm * 2 + ph, u, (o.logoPos || 'tl').replace('b', 't'));
      let y = pm + ph + 46 * u;
      if (isCover) {
        if (card.sub) { const S = fit(ctx, card.sub, TW, 38 * u, 26 * u, 1, bold); ctx.font = bold(S.size); ctx.fillStyle = c; ctx.fillText(S.lines[0], M, y + 34 * u); y += 70 * u; }
        const T = fit(ctx, card.title, TW, 110 * u, 56 * u, 3, head);
        ctx.font = head(T.size);
        titleLines(ctx, T.lines, T.size, M, y, '#121212', rgba(c, 0.28), '#121212');
      } else {
        const B = fit(ctx, card.title, TW, 56 * u, 38 * u, 4, bold);
        const need = 56 * u + B.size * 1.42 * B.lines.length, room = H - 50 * u - y;
        if (need < room) y += (room - need) / 2;
        ctx.font = bold(30 * u); ctx.fillStyle = c;
        if (pageTag) ctx.fillText(pageTag, M, y + 28 * u);
        y += 56 * u;
        ctx.font = bold(B.size);
        bodyLines(ctx, B.lines, B.size, M, y, '#1b1b1b', 1.42);
      }
    } else if (t === 'block') {
      ctx.fillStyle = c; ctx.fillRect(0, 0, W, H);
      if (isCover) {
        const bh = H * 0.42;
        if (card.photo) { geo = drawPhoto(ctx, card.photo, 0, bh, W, H - bh, card.view); geo.box = [0, bh, W, H - bh]; }
        else placeholder(ctx, 0, bh, W, H - bh, u, '#ffffff');
        let y = 150 * u;
        if (card.sub) { const S = fit(ctx, card.sub, TW, 38 * u, 26 * u, 1, bold); ctx.font = bold(S.size); ctx.fillStyle = rgba(cOn, 0.85); ctx.fillText(S.lines[0], M, y); y += 40 * u; }
        const T = fit(ctx, card.title, TW, 116 * u, 58 * u, 3, head);
        ctx.font = head(T.size);
        const maxY = bh - 40 * u, needed = T.size * 1.18 * T.lines.length;
        if (y + needed > maxY) y = Math.max(110 * u, maxY - needed);
        titleLines(ctx, T.lines, T.size, M, y, cOn, null);
        drawLogo(ctx, o.logo, o, W, H, u, (o.logoPos || 'tl').includes('b') ? o.logoPos : 'br');
      } else {
        const ph = H * 0.7;
        if (card.photo) { geo = drawPhoto(ctx, card.photo, 0, 0, W, ph, card.view); geo.box = [0, 0, W, ph]; }
        else placeholder(ctx, 0, 0, W, ph, u, '#ffffff');
        drawLogo(ctx, o.logo, Object.assign({}, o, { logoBg: true }), W, ph, u, (o.logoPos || 'tl').replace('b', 't'));
        let y = ph + 44 * u;
        const B = fit(ctx, card.title, TW, 56 * u, 36 * u, 4, bold);
        ctx.font = bold(B.size);
        const room = H - y - 40 * u, need = B.size * 1.42 * B.lines.length;
        if (need < room) y += (room - need) / 2 - 10 * u;
        bodyLines(ctx, B.lines, B.size, M, y, cOn, 1.42);
        if (pageTag) pill(ctx, pageTag, W - 44 * u, ph - 84 * u, u, 'rgba(0,0,0,0.55)', '#fff', true);
      }
    } else { // full: 사진 가득
      if (card.photo) { geo = drawPhoto(ctx, card.photo, 0, 0, W, H, card.view); geo.box = [0, 0, W, H]; }
      else { ctx.fillStyle = '#222'; ctx.fillRect(0, 0, W, H); placeholder(ctx, 0, 0, W, H, u, c); }
      if (isCover) {
        grad(ctx, H * 0.36, H, W, 0.88);
        const T = fit(ctx, card.title, TW, 132 * u, 64 * u, 3, head);
        let subH = card.sub ? 76 * u : 0;
        const blockH = T.size * 1.18 * T.lines.length;
        let y = H - 96 * u - subH - blockH;
        ctx.font = head(T.size);
        y = titleLines(ctx, T.lines, T.size, M, y, '#ffffff', c, cOn);
        if (card.sub) { const S = fit(ctx, card.sub, TW, 40 * u, 26 * u, 1, bold); ctx.font = bold(S.size); ctx.fillStyle = 'rgba(255,255,255,0.92)'; ctx.fillText(S.lines[0], M, y + 60 * u); }
        drawLogo(ctx, o.logo, o, W, H, u, (o.logoPos || 'tl').includes('b') ? 'tl' : o.logoPos);
      } else {
        grad(ctx, H * 0.5, H, W, 0.82);
        const B = fit(ctx, card.title, TW, 60 * u, 40 * u, 4, bold);
        ctx.font = bold(B.size);
        const y = H - 90 * u - B.size * 1.42 * B.lines.length;
        ctx.fillStyle = c; ctx.fillRect(M, y - 34 * u, 64 * u, 8 * u);
        bodyLines(ctx, B.lines, B.size, M, y, '#ffffff', 1.42);
        if (pageTag) pill(ctx, pageTag, W - 44 * u, 44 * u, u, 'rgba(0,0,0,0.5)', '#fff', true);
        drawLogo(ctx, o.logo, o, W, H, u, (o.logoPos || 'tl').includes('b') ? 'tl' : o.logoPos);
      }
    }
    ctx.restore();
    return geo;
  }

  // 얼굴 가리기: 원본 사진 위에 얼굴 영역만 모자이크/흐림 처리한 새 캔버스를 만듦
  // faces: [{x,y,w,h,hide}], style: 'mosaic' | 'blur'
  function applyFaces(src, faces, style, makeCanvas) {
    const W = src.width, H = src.height;
    const out = makeCanvas(W, H), ctx = out.getContext('2d');
    ctx.drawImage(src, 0, 0);
    for (const f of faces || []) {
      if (!f.hide) continue;
      const cx = f.x + f.w / 2, cy = f.y + f.h / 2;
      const rw = f.w * 1.4, rh = f.h * 1.55;
      const x0 = Math.max(0, Math.floor(cx - rw / 2)), y0 = Math.max(0, Math.floor(cy - rh / 2 - f.h * 0.06));
      const x1 = Math.min(W, Math.ceil(cx + rw / 2)), y1 = Math.min(H, Math.ceil(cy + rh / 2 - f.h * 0.06));
      const bw = x1 - x0, bh = y1 - y0;
      if (bw < 2 || bh < 2) continue;
      const cell = style === 'blur' ? Math.max(4, f.w / 5) : Math.max(5, f.w / 7);
      const sw = Math.max(2, Math.round(bw / cell)), sh = Math.max(2, Math.round(bh / cell));
      const small = makeCanvas(sw, sh), sctx = small.getContext('2d');
      sctx.imageSmoothingEnabled = true;
      sctx.drawImage(src, x0, y0, bw, bh, 0, 0, sw, sh);
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(x0 + bw / 2, y0 + bh / 2, bw / 2, bh / 2, 0, 0, Math.PI * 2);
      ctx.clip();
      ctx.imageSmoothingEnabled = style === 'blur';
      if (style === 'blur') {
        // 두 번 줄였다 키워서 더 부드럽게
        const mid = makeCanvas(Math.max(2, sw * 2), Math.max(2, sh * 2)), mctx = mid.getContext('2d');
        mctx.imageSmoothingEnabled = true;
        mctx.drawImage(small, 0, 0, mid.width, mid.height);
        ctx.drawImage(mid, x0, y0, bw, bh);
      } else ctx.drawImage(small, x0, y0, bw, bh);
      ctx.restore();
    }
    return out;
  }

  // 겹치는 얼굴 상자 합치기
  function mergeBoxes(boxes) {
    boxes.sort((a, b) => b.score - a.score);
    const kept = [];
    const area = b => b.w * b.h;
    for (const b of boxes) {
      const dup = kept.some(k => {
        const ix = Math.max(0, Math.min(b.x + b.w, k.x + k.w) - Math.max(b.x, k.x));
        const iy = Math.max(0, Math.min(b.y + b.h, k.y + k.h) - Math.max(b.y, k.y));
        const inter = ix * iy;
        return inter / (area(b) + area(k) - inter) > 0.3 || inter / Math.min(area(b), area(k)) > 0.6;
      });
      if (!dup) kept.push(b);
    }
    return kept;
  }

  // 전체 사진 + 겹친 2x2 조각으로 찾아서 단체 사진의 작은 얼굴도 잡음
  // detect(canvas) -> Promise<[{x,y,w,h,score}]>
  async function findFaces(src, detect, makeCanvas) {
    const W = src.width, H = src.height;
    let all = (await detect(src)).map(b => Object.assign({}, b));
    if (Math.max(W, H) >= 900) {
      const tw = Math.ceil(W * 0.6), th = Math.ceil(H * 0.6);
      for (const [ox, oy] of [[0, 0], [W - tw, 0], [0, H - th], [W - tw, H - th]]) {
        const tile = makeCanvas(tw, th);
        tile.getContext('2d').drawImage(src, ox, oy, tw, th, 0, 0, tw, th);
        const found = await detect(tile);
        for (const b of found) {
          // 조각 가장자리에서 잘린 얼굴은 버림
          const edge = 4;
          if ((b.x < edge && ox > 0) || (b.y < edge && oy > 0) || (b.x + b.w > tw - edge && ox + tw < W) || (b.y + b.h > th - edge && oy + th < H)) continue;
          all.push({ x: b.x + ox, y: b.y + oy, w: b.w, h: b.h, score: b.score });
        }
      }
    }
    return mergeBoxes(all);
  }

  // 얼굴 위치로 사진 초점 잡기
  function focusFromFaces(faces, W, H) {
    if (!faces || !faces.length) return { fx: 0.5, fy: 0.45 };
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const f of faces) { x0 = Math.min(x0, f.x); y0 = Math.min(y0, f.y); x1 = Math.max(x1, f.x + f.w); y1 = Math.max(y1, f.y + f.h); }
    return { fx: (x0 + x1) / 2 / W, fy: Math.min(0.85, ((y0 + y1) / 2 + (y1 - y0) * 0.3) / H) };
  }

  const api = { FONTS, THEMES, render, wrap, fit, drawPhoto, applyFaces, findFaces, mergeBoxes, focusFromFaces, onColor, hexToRgb };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CardKit = api;
})(typeof window !== 'undefined' ? window : globalThis);
