// 그룹 앱 공용 부품: 저장소 부르기 · 급여 잠금(브라우저 WebCrypto) · 엑셀(xlsx) 읽기
(function () {
  'use strict';
  const CFG = window.APP_CONFIG;

  // ---------- 저장소 부르기 ----------
  async function call(url, req, ms) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms || CFG.API_TIMEOUT_MS || 90000);
    let res;
    try { res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(req), signal: ctl.signal }); }
    catch (e) { throw Object.assign(new Error(e.name === 'AbortError' ? '응답이 너무 늦습니다. 잠시 뒤 다시 해 주세요.' : '인터넷 연결을 확인해 주세요.'), { code: 'NET' }); }
    finally { clearTimeout(t); }
    let j; try { j = await res.json(); } catch (e) { throw Object.assign(new Error('저장소가 잠시 응답하지 않습니다. 잠시 뒤 다시 해 주세요.'), { code: 'NET' }); }
    if (!j.ok) throw Object.assign(new Error(j.error || '오류가 났습니다.'), { code: j.code || '' });
    // 그룹 앱 저장소는 {ok, data}, 실사·점검 저장소는 {ok, role, token…}처럼 납작하게 답함(12-14 이것 때문에 연결이 저장 안 됐음) → 둘 다 받음
    if ('data' in j) return j.data;
    const o = Object.assign({}, j); delete o.ok; return o;
  }

  // ---------- 급여 잠금 ----------
  const te = new TextEncoder(), td = new TextDecoder();
  const b64u = {
    enc(buf) { const b = new Uint8Array(buf); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); },
    dec(s) { s = String(s).replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; const t = atob(s), b = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) b[i] = t.charCodeAt(i); return b; }
  };
  const rnd = n => crypto.getRandomValues(new Uint8Array(n));
  const ITER = 150000;
  // 비밀번호 + 저장소 조각(pepper) + 소금 → 열쇠를 잠그는 열쇠
  async function wrapKeyFrom(pw, pepper, salt) {
    const base = await crypto.subtle.importKey('raw', te.encode(String(pw) + '|' + pepper), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: b64u.dec(salt), iterations: ITER }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function aesKey(raw) { return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']); }
  async function seal(key, bytes) { const iv = rnd(12); const c = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes); return { i: b64u.enc(iv), c: b64u.enc(c) }; }
  async function open(key, box) { try { return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64u.dec(box.i) }, key, b64u.dec(box.c))); } catch (e) { throw new Error('잠긴 자료를 풀지 못했습니다(열쇠가 맞지 않음).'); } }
  const hmacKey = raw => crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const Lock = {
    newSalt: () => b64u.enc(rnd(16)),
    newRaw: () => rnd(32),
    wrapKeyFrom,
    async wrap(wk, raw) { return seal(wk, raw); },
    async unwrap(wk, box) { return open(wk, typeof box === 'string' ? JSON.parse(box) : box); },
    async encJSON(raw, obj) { const b = await seal(await aesKey(raw), te.encode(JSON.stringify(obj))); return b.i + '.' + b.c; },
    async decJSON(raw, s) { const [i, c] = String(s).split('.'); return JSON.parse(td.decode(await open(await aesKey(raw), { i, c }))); },
    async encBytes(raw, bytes) { const b = await seal(await aesKey(raw), bytes); return b.i + '.' + b.c; },
    async decBytes(raw, s) { const [i, c] = String(s).split('.'); return open(await aesKey(raw), { i, c }); },
    // 매장 열쇠에서 「운영팀 합계」용 열쇠를 만듦(거꾸로 매장 열쇠는 알 수 없음) · 바뀌었는지 보는 표식
    async feedKey(raw, sid) { return new Uint8Array(await crypto.subtle.sign('HMAC', await hmacKey(raw), te.encode('opsfeed|' + sid))); },
    async mark(raw, s) { return b64u.enc(await crypto.subtle.sign('HMAC', await hmacKey(raw), te.encode(s))); },
    b64u
  };

  // ---------- 엑셀(xlsx) 읽기: 첫 시트의 칸 값(계산된 값)과 메모 ----------
  async function inflateRaw(bytes) {
    if (typeof DecompressionStream === 'undefined') throw new Error('이 브라우저는 엑셀 읽기를 못 합니다. PC 크롬으로 열어 주세요.');
    const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(s).arrayBuffer());
  }
  async function unzip(buf) {
    const b = new Uint8Array(buf), dv = new DataView(buf), files = {};
    let e = b.length - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error('엑셀 파일(.xlsx)이 아닙니다.');
    let p = dv.getUint32(e + 16, true); const n = dv.getUint16(e + 10, true);
    for (let k = 0; k < n; k++) {
      const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
      const name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nl));
      const lnl = dv.getUint16(lo + 26, true), lxl = dv.getUint16(lo + 28, true), start = lo + 30 + lnl + lxl;
      files[name] = { method, data: b.subarray(start, start + csize) };
      p += 46 + nl + xl + cl;
    }
    return { async text(name) { const f = files[name]; if (!f) return null; const raw = f.method === 0 ? f.data : await inflateRaw(f.data); return new TextDecoder().decode(raw); }, names: Object.keys(files) };
  }
  const colNum = s => { let n = 0; for (const ch of s) n = n * 26 + ch.charCodeAt(0) - 64; return n; };
  const colName = n => { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
  const unesc = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, d) => String.fromCharCode(+d)).replace(/&amp;/g, '&');
  async function readXlsx(buf, no) {  // no: 몇 번째 시트(없으면 첫 시트)
    const z = await unzip(buf);
    const wb = await z.text('xl/workbook.xml'); if (!wb) throw new Error('엑셀 파일(.xlsx)이 아닙니다.');
    const sheets = [...wb.matchAll(/<sheet\b[^>]*name="([^"]*)"[^>]*r:id="([^"]*)"/g)].map(m => ({ name: unesc(m[1]), rid: m[2] }));
    const rels = await z.text('xl/_rels/workbook.xml.rels') || '';
    const target = rid => { const m = new RegExp('<Relationship\\b[^>]*Id="' + rid + '"[^>]*Target="([^"]*)"').exec(rels) || new RegExp('<Relationship\\b[^>]*Target="([^"]*)"[^>]*Id="' + rid + '"').exec(rels); return m ? 'xl/' + m[1].replace(/^\/?xl\//, '').replace(/^\//, '') : null; };
    const sst = []; const ss = await z.text('xl/sharedStrings.xml');
    if (ss) for (const m of ss.matchAll(/<si>([\s\S]*?)<\/si>/g)) sst.push(unesc([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(x => x[1]).join('')));
    const first = sheets[no || 0]; if (!first) throw new Error('엑셀에 시트가 없습니다.'); const path = target(first.rid) || 'xl/worksheets/sheet' + ((no || 0) + 1) + '.xml';
    const xml = await z.text(path); if (!xml) throw new Error('엑셀 시트를 읽지 못했습니다.');
    const cells = {}; let maxR = 0, maxC = 0;
    for (const m of xml.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const at = m[1], ref = /r="([A-Z]+)(\d+)"/.exec(at); if (!ref) continue;
      const t = (/\bt="([^"]*)"/.exec(at) || [])[1] || 'n', inner = m[2] || '';
      let v = (/<v>([\s\S]*?)<\/v>/.exec(inner) || [])[1];
      if (t === 'inlineStr') v = [...inner.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(x => x[1]).join('');
      if (v == null) continue;
      let val;
      if (t === 's') val = sst[+v]; else if (t === 'str' || t === 'inlineStr') val = unesc(v); else if (t === 'b') val = v === '1'; else if (t === 'e') val = null; else val = Number(v);
      if (val === null || val === '') continue;
      const r = +ref[2], c = colNum(ref[1]); cells[ref[1] + ref[2]] = val; if (r > maxR) maxR = r; if (c > maxC) maxC = c;
    }
    const merges = [...xml.matchAll(/<mergeCell ref="([A-Z]+\d+):([A-Z]+\d+)"/g)].map(m => [m[1], m[2]]);
    return { sheet: first.name, sheets: sheets.map(s => s.name), cells, maxR, maxC, merges, path, get: (c, r) => cells[colName(c) + r] };
  }

  // ---------- 급여 엑셀 → 매장별 사람·급여 ----------
  // 엑셀 모양(2026-12 판): 4행·38행에 매장 이름, 5행·39행에 No/성명/입사일/근무조/주/월/연봉, B열에 직무, 오른쪽에 법인 묶음(BA·BH 열)
  const STORE_KEYS = [['대송참숯 여의도', 'daesong'], ['대송여의도', 'daesong'], ['대송 여의도', 'daesong'], ['대송참숯 광화문', 'gwanghwamun'], ['광화문', 'gwanghwamun'], ['유엔가든', 'ungarden'], ['숙성육관', 'mapo'], ['마포', 'mapo'], ['우탭', 'wootap'], ['강남직영', 'noransang'], ['노란상', 'noransang'],
    ['센터원', 'centerone'], ['선릉', 'seolleung'], ['삼성', 'samsung'], ['무교', 'mugyo'], ['시청', 'sicheong'], ['목동', 'mokdong'], ['여의도', 'yeouido'],
    ['㈜이정', 'corp-ijeong'], ['(주)이정', 'corp-ijeong'], ['㈜뚝심', 'corp-dduksim'], ['(주)뚝심', 'corp-dduksim'], ['㈜서제원', 'corp-seojewon'], ['(주)서제원', 'corp-seojewon'], ['㈜효창미트', 'corp-hyochang'], ['(주)효창미트', 'corp-hyochang']];
  const storeOf = s => { s = String(s || '').replace(/\s+/g, ' '); for (const [k, id] of STORE_KEYS) if (s.indexOf(k) >= 0) return id; return null; };
  const JOB_ORDER = ['점장', '부점장', '홀매니저', '홀스태프', '홀사원 (P.T)', '육부장', '육부', '주방장', '부주방장', '조리사', '세척'];
  const xlDate = v => {
    if (typeof v === 'number' && v > 20000 && v < 80000) { const d = new Date(Math.round((v - 25569) * 864e5)); return d.toISOString().slice(0, 10); }
    const m = /^(\d{2,4})[.\-/](\d{1,2})[.\-/](\d{1,2})/.exec(String(v || '').trim());
    if (m) { const y = m[1].length === 2 ? 2000 + +m[1] : +m[1]; return y + '-' + String(m[2]).padStart(2, '0') + '-' + String(m[3]).padStart(2, '0'); }
    return '';
  };
  function parsePayroll(x) {
    const out = { title: '', dataDate: '', stores: {}, order: [], notes: [], warn: [] };
    for (let r = 1; r <= 3; r++) for (let c = 1; c <= x.maxC; c++) { const v = x.get(c, r); if (typeof v === 'string' && /Data\s*:/.test(v)) out.dataDate = v.replace(/.*Data\s*:\s*/, '').trim(); if (r === 1 && typeof v === 'string' && !out.title) out.title = v; }
    // 머리줄 찾기: 「성명」이 있는 줄, 그 위 줄에 매장 이름
    const heads = [];
    for (let r = 1; r <= x.maxR; r++) for (let c = 1; c <= x.maxC; c++) if (String(x.get(c, r) || '').trim() === '성명' && String(x.get(c - 1, r) || '').trim() === 'No') heads.push({ r, c });
    if (!heads.length) throw new Error('엑셀에서 「No · 성명」 머리줄을 찾지 못했습니다. 매장별직급별급여현황 양식이 맞는지 확인해 주세요.');
    const bands = [...new Set(heads.map(h => h.r))].sort((a, b) => a - b);
    // 다음 묶음(아래 줄 매장) 머리 바로 위까지. 매장 머리(5행)와 법인 머리(4행)처럼 붙어 있는 줄은 같은 묶음으로 본다
    const bandEnd = r => { const nx = bands.filter(b => b > r + 3)[0]; return nx ? nx - 3 : x.maxR; };
    const bandNo = r => bands.filter(b => b < r - 3).length;
    heads.forEach(h => {
      // 매장 이름: No 칸 바로 위(또는 성명 위)
      const label = String(x.get(h.c - 1, h.r - 1) || x.get(h.c, h.r - 1) || '').trim();
      const sid = storeOf(label); if (!sid) { out.warn.push('알 수 없는 매장 머리: ' + label); return; }
      const cols = []; for (let c = h.c - 1; c <= h.c + 5; c++) cols.push(String(x.get(c, h.r) || '').trim());
      const corp = sid.indexOf('corp-') === 0;
      const st = out.stores[sid] || (out.stores[sid] = { storeId: sid, label, band: bandNo(h.r), cols, rows: [], corp });
      if (out.order.indexOf(sid) < 0) out.order.push(sid);
      let job = '';
      const end = bandEnd(h.r);
      for (let r = h.r + 1; r <= end; r++) {
        const b = String(x.get(2, r) || '').trim();
        if (!corp && (b === '합계' || b === '현재 인원')) break;
        if (b && JOB_ORDER.indexOf(b) >= 0) job = b;
        const name = x.get(h.c, r);
        if (typeof name !== 'string' || !name.trim() || /^(No|성명|비고|구분|인원수|총합|급여|총급여|퇴사얘정|퇴사예정)$/.test(name.trim())) { if (corp && typeof x.get(h.c - 1, r) === 'string') break; continue; }
        const v = k => x.get(h.c - 1 + k, r);
        const row = { no: v(0), name: name.trim(), join: xlDate(v(2)), joinRaw: v(2) == null ? '' : String(v(2)), shift: corp ? '' : String(v(3) || '').trim(), w: v(4), m: v(5), y: v(6) };
        if (corp) { row.job = String(v(3) || '').trim(); } else row.job = job;
        if (!row.join && row.joinRaw) out.warn.push(label + ' ' + row.name + ' 입사일 「' + row.joinRaw + '」을 날짜로 못 읽음');
        st.rows.push(row);
      }
    });
    // 비고(휴직·산재)와 퇴사예정
    for (let r = 1; r <= x.maxR; r++) for (let c = 1; c <= x.maxC; c++) {
      const v = String(x.get(c, r) || '').trim();
      if (v === '비고') for (let k = r + 1; k <= r + 12; k++) { const s = x.get(c, k), n = x.get(c + 2, k), why = x.get(c + 3, k); if (!s && !n) break; if (n) out.notes.push({ kind: '비고', storeLabel: String(s || ''), storeId: storeOf(s), name: String(n).trim(), note: String(why || '') }); }
      if (/^퇴사[얘예]정$/.test(v)) for (let k = r + 1; k <= r + 12; k++) { const s = x.get(c - 1, k), n = x.get(c, k), why = x.get(c + 1, k) || x.get(c + 2, k); if (!n) { if (!s) break; continue; } out.notes.push({ kind: '퇴사예정', storeLabel: String(s || ''), storeId: storeOf(s), name: String(n).trim(), note: String(why || '') }); }
    }
    out.order.sort((a, b) => out.stores[a].band - out.stores[b].band);
    return out;
  }
  // 사람 목록(급여 숫자 없음) → 주 저장소로
  function peopleRows(pr) {
    const rows = [];
    pr.order.forEach(sid => pr.stores[sid].rows.forEach(r => {
      const note = pr.notes.find(n => n.kind === '비고' && n.name === r.name && (!n.storeId || n.storeId === sid));
      rows.push({ storeId: sid, name: r.name, job: JOB_ORDER.indexOf(r.job) >= 0 ? r.job : (r.job || ''), shift: ['종일', '반일', '오전', '오후'].indexOf(r.shift) >= 0 ? r.shift : '', join: r.join, no: typeof r.no === 'number' ? r.no : '', absent: note ? note.note : '' });
    }));
    return rows;
  }

  window.G = { call, Lock, unzip, colNum, readXlsx, parsePayroll, peopleRows, JOB_ORDER, xlDate, colName, storeOf };
})();
