// 복지실무톡 연결: 제작기(app.js·newsletter.js)가 쓰는 AI·저장 기능을 이 사이트의 서버와 브라우저 다운로드로 이어 준다.
// 센터 로고는 계정마다 서버에 저장한다. 사진은 서버에 올리지 않고, AI 문구를 만들 때만 얼굴을 가린 사진을 보낸다.
(function () {
  'use strict';
  var MAX_IMAGES = 6;

  function call(path, input) {
    return fetch('/api/trpc/' + path, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ json: input })
    }).then(function (r) {
      return r.json().catch(function () { return null; }).then(function (body) {
        if (r.ok && body && body.result && body.result.data) return body.result.data.json;
        var err = body && body.error ? (body.error.json || body.error) : null;
        var e = new Error((err && err.message) || ('요청 실패 (' + r.status + ')'));
        if (r.status === 401) e.userMessage = '로그인이 풀렸어요. 복지실무톡에 다시 로그인해 주세요.';
        else if (err && err.message) e.userMessage = String(err.message).replace(/^\[이용제한\]\s*/, '');
        throw e;
      });
    });
  }

  function blobToDataUrl(b) {
    return new Promise(function (res, rej) {
      var fr = new FileReader();
      fr.onload = function () { res(fr.result); };
      fr.onerror = function () { rej(new Error('사진을 읽지 못했어요')); };
      fr.readAsDataURL(b);
    });
  }

  // AI 답에서 JSON 한 개를 꺼낸다(코드 블록 표시가 붙어 와도 읽는다).
  function parseJson(text) {
    var t = String(text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
    try { return JSON.parse(t); } catch (e) { }
    var a = t.indexOf('{'), b = t.lastIndexOf('}');
    if (a >= 0 && b > a) { try { return JSON.parse(t.slice(a, b + 1)); } catch (e) { } }
    throw new Error('AI 답을 읽지 못했어요');
  }

  var sample = {
    limits: function () { return Promise.resolve({ images: { maxCount: MAX_IMAGES } }); },
    json: function (prompt, opts) {
      var imgs = (opts && opts.images ? Array.prototype.slice.call(opts.images, 0, MAX_IMAGES) : []);
      return Promise.all(imgs.map(function (b) { return typeof b === 'string' ? b : blobToDataUrl(b); }))
        .then(function (urls) { return call('cardNews.write', { prompt: String(prompt), images: urls }); })
        .then(function (r) { return parseJson(r && r.text); });
    }
  };

  var downloads = {
    save: function (o) {
      var data = o && o.data;
      var blob = data instanceof Blob ? data : new Blob([data == null ? '' : data]);
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = (o && o.filename) || '카드뉴스';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
      return Promise.resolve(true);
    }
  };

  window.claude = {
    use: function (name) {
      if (name === 'sample') return Promise.resolve(sample);
      if (name === 'downloads') return Promise.resolve(downloads);
      return Promise.resolve(null);
    }
  };

  // 센터 정보(이름·색·로고)가 바뀌면 잠시 뒤 계정에 저장한다.
  var timer = null;
  function readCenter() { try { return JSON.parse(localStorage.getItem('cn.center.v1') || 'null'); } catch (e) { return null; } }
  function pushCenter() {
    var c = readCenter();
    if (!c) return;
    call('cardNews.saveCenter', {
      name: String(c.name || ''), color: String(c.color || ''), handle: String(c.handle || ''),
      logoData: String(c.logoData || ''), logoPos: String(c.logoPos || 'tl'), logoSize: Number(c.logoSize) || 100
    }).catch(function (e) {
      var n = document.getElementById('centerNote');
      if (n) { n.hidden = false; n.textContent = '센터 정보를 계정에 저장하지 못했어요. ' + (e.userMessage || '잠시 뒤 다시 바꿔 주세요.'); }
    });
  }
  document.addEventListener('cn:center', function () { clearTimeout(timer); timer = setTimeout(pushCenter, 800); });
})();
