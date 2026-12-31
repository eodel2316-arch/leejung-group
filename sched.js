// 근무 스케줄(12-29 과장님): 「이정 표준 근무스케줄표」 엑셀을 이 화면 안에서 읽어 올린다. 12-31부터 스케줄 시트만 떼어 보관도 한다(schedx.js).
(function () {
  'use strict';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // 양식의 「※ 참고」 표시들. s = 칸에 쓰는 짧은 글, t = 뜻, off = 그날 빠지는 몫(1 = 하루, 0.5 = 반일), c = 색
  const CODES = {
    '●': { s: '휴', t: '휴무', off: 1, c: 'off' }, '◐': { s: '½휴', t: '반일 휴무', off: .5, c: 'half' },
    '무급': { s: '무급', t: '무급 휴무', off: 1, c: 'unpaid' }, '◎': { s: '½무', t: '반일 무급 휴무', off: .5, c: 'unpaid' },
    '연차': { s: '연차', t: '연차', off: 1, c: 'leave' }, '반차': { s: '반차', t: '반차', off: .5, c: 'leave' },
    '휴특': { s: '휴근', t: '휴일 근무', off: 0, c: 'extra' }, '½휴특': { s: '½휴근', t: '반일 휴일 근무', off: .5, c: 'extra' },
    '경조': { s: '경조', t: '경조 휴가', off: 1, c: 'fam' }, '입사': { s: '입사', t: '입사일', off: 0, c: 'join' },
    '퇴사': { s: '퇴사', t: '퇴사일', off: 1, c: 'quit' }, '기타': { s: '기타', t: '기타 휴무', off: 1, c: 'fam' }
  };
  const ALIAS = { '휴무': '●', '휴': '●', '반휴': '◐', '1/2휴특': '½휴특', '무급휴무': '무급' };
  const DAY = 864e5, WD = '일월화수목금토', pad = n => String(n).padStart(2, '0');
  const iso = t => new Date(t).toISOString().slice(0, 10), ms = d => Date.parse(d + 'T00:00:00Z'), addDays = (d, n) => iso(ms(d) + n * DAY);
  const addYm = (ym, n) => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7); };
  const ymText = ym => { const [y, m] = ym.split('-'); return `${y}년 ${+m}월`; }, md = d => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`, wdOf = d => new Date(ms(d)).getUTCDay();
  const mdLong = d => `${+d.slice(5, 7)}월 ${+d.slice(8, 10)}일`;
  const flat = v => String(v == null ? '' : v).replace(/\s+/g, ''), one = v => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  // 주민번호·계좌·전화처럼 보이는 숫자는 올리지 않는다
  const secret = s => /\d{6}/.test(s) || /\d{9}/.test(s.replace(/[-\s]/g, ''));

  // ---------- 파트타이머 근무시간(12-31 과장님 「파트타임 표시가 안된다」) ----------
  // 27년 1월 양식부터 「※ 참고」 아래에 있는 표: 구분·No.·성명·항목, 한 사람이 출근·퇴근·근무시간 세 줄. 시각 한 칸 = '11:00-17:30'(한쪽만 있으면 '11:00-')
  // 칸 값 → 'HH:MM'. 엑셀 시각(하루의 몫)·「11:30」·「11시30분」·「오후 5시」·11·1130 을 읽음. 못 읽으면 null
  function clock(v) {
    if (v == null || flat(v) === '') return '';
    const hm = m => m >= 0 && m <= 1440 ? `${pad(Math.floor(m / 60))}:${pad(m % 60)}` : null, t = flat(v);
    if (/^\d+(\.\d+)?(e-?\d+)?$/i.test(t)) { const n = Number(t); return n <= 1 ? hm(Math.round(n * 1440)) : n <= 24 ? hm(Math.round(n * 60)) : Number.isInteger(n) && n >= 100 && n <= 2400 && n % 100 < 60 ? hm(Math.floor(n / 100) * 60 + n % 100) : n > 40000 ? hm(Math.round(n % 1 * 1440)) : null; }
    const m = /^(오전|오후)?(\d{1,2})(?::|시)(\d{1,2})?(?::\d{2}|분)?$/.exec(t); if (!m || +(m[3] || 0) > 59) return null;
    return hm(((+m[2] % 12) + (m[1] === '오후' ? 12 : 0) + (m[1] ? 0 : +m[2] >= 12 ? (+m[2] === 24 ? 24 : 12) : 0)) * 60 + +(m[3] || 0));
  }
  // 휴게시간(12-31 과장님 「파트타임 휴게시간도 적용」): 근로기준법 54조대로 4시간 이상 30분, 8시간 이상 1시간을 뺌. 기준을 바꾸면 schedx.js 의 엑셀 식(NET)도 같이 바꿀 것
  const REST = '4시간 이상 30분, 8시간 이상 1시간', rest = h => h >= 8 ? 1 : h >= 4 ? .5 : 0;
  // 그날 일한 시간(휴게시간 뺌). 자정을 넘기면 다음 날로 셈(양식의 셈과 같음). 한쪽만 적힌 날은 0
  const mins = t => +t.slice(0, 2) * 60 + +t.slice(3);
  const hours = v => { const [a, b] = String(v || '').split('-'); if (!a || !b) return 0; const h = Math.round(((mins(b) - mins(a)) % 1440 + 1440) % 1440 / 60 * 100) / 100; return Math.round((h - rest(h)) * 100) / 100; };
  const hsum = l => Math.round(l.reduce((t, v) => t + hours(v), 0) * 100) / 100;
  function parsePart(x, r0, days, dc, warn, at) {
    let hr = 0, nc = 0; const out = [], bad = [], half = []; let noName = 0;
    for (let r = r0; r <= Math.min(x.maxR, r0 + 200) && !hr; r++) for (let c = 2; c < dc; c++) if (flat(x.get(c, r)) === '항목' && flat(x.get(c - 1, r)) === '성명') { hr = r; nc = c - 1; }
    if (!hr) return out;
    let sec = '';
    for (let r = hr + 1; r <= Math.min(x.maxR, hr + 200); r++) {
      if (flat(x.get(nc + 1, r)) !== '출근' || flat(x.get(nc + 1, r + 1)) !== '퇴근') continue;
      const g = flat(x.get(nc - 2, r)); if (g && g.length <= 6 && isNaN(g)) sec = g;
      let n = one(x.get(nc, r)).slice(0, 20); if (secret(n)) n = '';
      const d = days.map((v, i) => { const a = clock(x.get(dc + i, r)), b = clock(x.get(dc + i, r + 1)); if (a === null || b === null) bad.push(`${n || '이름 없음'} ${v}일`); else if (!a !== !b) half.push(`${n || '이름 없음'} ${v}일`); return a || b ? `${a || ''}-${b || ''}` : ''; });
      if (flat(x.get(nc + 1, r + 2)) === '근무시간') at.calc.push(r + 2);
      if (!n && !d.some(Boolean)) continue;
      if (!n) noName++;
      out.push({ s: g || sec || '', n, d });
    }
    const few = l => l.slice(0, 4).join(', ') + (l.length > 4 ? ` 외 ${l.length - 4}곳` : '');
    if (noName) warn.push(`파트타이머 표에 이름이 없는 사람이 ${noName}명 있습니다.`);
    if (bad.length) warn.push(`파트타이머 시각을 읽지 못한 칸이 있습니다: ${few(bad)}. 11:00처럼 적어 주세요.`);
    if (half.length) warn.push(`파트타이머의 출근·퇴근 중 한쪽만 적혀 있어 시간을 세지 못했습니다: ${few(half)}.`);
    return out;
  }

  // 엑셀 한 시트 → { ym, from, n, rows:[{s:구역, j:직급, n:성명, q:당월휴무, d:[표시…], m:비고}], store, warn }. 표준 양식이 아니면 오류
  function parse(x, pickYm) {
    for (const k in x.cells) if (typeof x.cells[k] === 'string' && /주민(등록)?번호|계좌번호/.test(flat(x.cells[k]))) throw Object.assign(new Error('주민번호·계좌번호가 있는 파일은 올릴 수 없습니다. 「이정 표준 근무스케줄표」만 올려 주세요.'), { hard: true });
    // 머리줄: 「직급 · 성명」이 나란히 있고 그 오른쪽으로 날짜가 이어지는 줄(매장이 앞에 칸을 더 넣어도 찾음)
    // dc = 첫 날짜 칸. 1일이 월요일이 아닌 달에 첫 주의 지난달 날짜 칸을 비워 둔 파일이 있어(12-30 대송 여의도) 빈칸은 여섯 칸까지 건너뜀
    let hr = 0, nc = 0, dc = 0;
    const isDay = v => Number(v) >= 1 && Number(v) <= 31;
    for (let r = 1; r <= Math.min(12, x.maxR) && !hr; r++) for (let c = 2; c <= 10; c++)
      if (flat(x.get(c, r)) === '성명' && flat(x.get(c - 1, r)) === '직급') { let k = c + 1; while (k < c + 7 && !flat(x.get(k, r))) k++; if (isDay(x.get(k, r))) { hr = r; nc = c; dc = k; break; } }
    if (!hr) throw new Error('「이정 표준 근무스케줄표」 양식이 아닙니다. 본사에서 보낸 양식에 적어서 올려 주세요.');
    const days = []; for (let c = dc; c <= x.maxC && isDay(x.get(c, hr)); c++) days.push(Number(x.get(c, hr)));
    if (days.length < 7 || days.length > 45) throw new Error('날짜 줄을 읽지 못했습니다. 양식의 날짜 칸을 지우지 않았는지 확인해 주세요.');
    const warn = [];
    let ym = '', store = '';
    const ymOf = s => { const m = /(\d{4}|\d{2})\s*년\s*(\d{1,2})\s*월/.exec(String(s || '')); return m && +m[2] >= 1 && +m[2] <= 12 ? `${m[1].length === 2 ? '20' + m[1] : m[1]}-${pad(m[2])}` : ''; };
    for (let r = 1; r < hr; r++) for (let c = 1; c <= 8; c++) { const v = x.get(c, r); if (typeof v !== 'string') continue; if (!ym) ym = ymOf(v); if (flat(v) === '매장') store = one(x.get(c + 1, r)); }
    if (!ym) ym = ymOf(x.sheet); const found = ym; if (pickYm) ym = pickYm; if (!ym) throw new Error('몇 월 스케줄인지 읽지 못했습니다. 맨 위 제목에 「26년 12월 근무스케줄」처럼 적어 주세요.');
    // 첫 칸이 21일보다 크면 지난달 끝에서 시작하는 표. 그 뒤로 하루씩 이어지고 요일도 달력과 맞아야 함
    const wds = days.map((v, i) => { const w = flat(x.get(dc + i, hr + 1)); return w && WD.includes(w[0]) ? w[0] : ''; });
    const fit = m => { const from = `${days[0] > 20 ? addYm(m, -1) : m}-${pad(days[0])}`; return { from, bad: days.findIndex((v, i) => +addDays(from, i).slice(8) !== v), wrong: wds.filter((w, i) => w && w !== WD[wdOf(addDays(from, i))]).length }; };
    let f = fit(ym);
    if (!pickYm && (f.bad >= 0 || f.wrong) && wds.filter(Boolean).length >= 7) {  // 제목의 달만 안 고친 파일: 날짜·요일이 딱 맞는 가까운 달을 찾음
      const near = [1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 11, 12, -11, -12].map(n => addYm(ym, n)).find(m => { const t = fit(m); return t.bad < 0 && !t.wrong; });
      if (near) { warn.push(`제목은 ${ymText(ym)}인데 날짜와 요일은 ${ymText(near)} 달력입니다. ${+near.slice(5)}월로 읽었습니다.`); ym = near; f = fit(ym); }
    }
    if (f.bad >= 0) throw new Error(`날짜가 이어지지 않습니다(${f.bad + 1}번째 날짜 칸 「${days[f.bad]}」). 제목의 달과 날짜 칸을 확인해 주세요.`);
    if (f.wrong) warn.push(`요일이 ${ymText(ym)} 달력과 맞지 않습니다. 맞는 달인지 확인해 주세요.`);
    const from = f.from;
    const end = dc + days.length - 1, head = c => flat(x.get(c, hr - 1)) + flat(x.get(c, hr));
    let qc = 0, mc = 0; for (let c = end + 1; c <= Math.min(x.maxC, end + 20); c++) { const h = head(c); if (!qc && /^당월휴무/.test(h)) qc = c; if (!mc && /^비고/.test(h)) mc = c; }
    const rows = [], grid = [], ptAt = { calc: [] }; let sec = '', hidden = 0, odd = {}, lost = 0;  // grid = 직원 줄 자리(엑셀 몇 번째 줄인지, 빈 줄은 i = -1): 엑셀로 돌려줄 때 씀
    for (let r = hr + 2; r <= Math.min(x.maxR, hr + 120); r++) {
      let stop = false; for (let c = 1; c <= nc; c++) if (/^※|^참고$/.test(flat(x.get(c, r)))) stop = true; if (stop) break;
      if (nc > 3) { const s = flat(x.get(nc - 3, r)); if (s && s.length <= 6 && isNaN(s)) sec = s; }
      const d = days.map((v, i) => { let t = flat(x.get(dc + i, r)); t = ALIAS[t] || t; if (t && !CODES[t]) { t = t.slice(0, 6); if (secret(t)) t = ''; if (t) odd[t] = (odd[t] || 0) + 1; } return t; });
      let n = one(x.get(nc, r)).slice(0, 20), j = one(x.get(nc - 1, r)).slice(0, 16), m = mc ? one(x.get(mc, r)).slice(0, 60) : '';
      if (!n && !d.some(v => CODES[v])) { if (nc > 2 && !d.some(Boolean) && !j && Number(x.get(nc - 2, r)) > 0) grid.push({ r, s: sec || '직원', i: -1 }); continue; }  // 표 아래 「특이사항」 같은 메모 줄은 직원이 아님
      for (let c = nc + 1; c < dc; c++) if (flat(x.get(c, r))) lost++;
      if (secret(n)) { n = ''; hidden++; } if (secret(j)) { j = ''; hidden++; } if (secret(m)) { m = ''; hidden++; }
      grid.push({ r, s: sec || '직원', i: rows.length }); const q = qc ? x.get(qc, r) : ''; rows.push({ s: sec || '직원', j, n, q: typeof q === 'number' && q >= 0 && q <= 31 ? q : '', d, m });
    }
    if (!rows.length) throw new Error('직원 이름이 한 명도 없습니다. 스케줄을 채운 파일인지 확인해 주세요.');
    const noName = rows.filter(r => !r.n).length; if (noName) warn.push(`이름이 없는 줄이 ${noName}개 있습니다.`);
    if (Object.keys(odd).length) warn.push(`양식에 없는 표시가 있습니다: ${Object.keys(odd).slice(0, 6).join(', ')}. 근무로 셉니다.`);
    if (lost) warn.push(`날짜가 비어 있는 앞 칸의 표시 ${lost}개는 읽지 않았습니다. 넣으려면 그 칸 위에 날짜를 적어 주세요.`);
    if (hidden) warn.push(`개인 번호처럼 보이는 글 ${hidden}곳은 빼고 올립니다.`);
    if (!rows.some(r => r.d.some(Boolean))) warn.push('휴무 표시가 하나도 없습니다.');
    const pt = parsePart(x, hr + 2, days, dc, warn, ptAt);
    return { ym, found, from, n: days.length, rows, pt, store, warn, sheet: x.sheet, at: { nc, dc, qc, mc, grid, calc: ptAt.calc } };
  }
  // 파일 하나: 표준 양식인 시트만 모아 돌려줌(지난달 시트가 같이 든 파일이 있음)
  async function readFile(buf) {
    const first = await G.readXlsx(buf), out = []; let err = null;
    for (let i = 0; i < first.sheets.length; i++) {
      if (i >= 15 && !/스케줄/.test(first.sheets[i])) continue;  // 「Daily Report(통합)」는 37장 중 35번째가 스케줄(12-31)
      const x = i ? await G.readXlsx(buf, i) : first;
      try { out.push({ x, no: i, p: parse(x) }); } catch (e) { if (e.hard) throw e; if (!err) err = e; }
    }
    if (!out.length) throw err || new Error('읽을 시트가 없습니다.');
    return out;
  }
  // 파일에 적힌 매장이 고른 매장과 다른지(매장 이름·파일 이름 둘 다 봄). 다르면 적힌 이름을 돌려줌
  const PLACES = ['마포', '강남', '광화문', '목동', '무교', '선릉', '센터원', '시청', '삼성', '여의도', '역삼'];
  function otherStore(text, storeName) { const t = flat(text); const hit = PLACES.filter(p => t.includes(p) && !(p === '강남' && t.includes('강남직영'))); return hit.length && !hit.some(p => storeName.includes(p)) ? one(text) : ''; }

  // ---------- 계산 ----------
  // 그날 일하는 몫. 입사 전·퇴사 뒤는 세지 않음(null)
  function work(row, i) {
    if (row.w) return row.w[i];  // 이어 붙인 달력 표는 원래 표에서 미리 센 값
    const a = row.d.indexOf('입사'), z = row.d.lastIndexOf('퇴사');
    if ((a >= 0 && i < a && !row.d.slice(0, a).some(Boolean)) || (z >= 0 && i > z)) return null;
    const c = CODES[row.d[i]]; return c ? 1 - c.off : 1;
  }
  const num = v => String(Math.round(v * 10) / 10);
  function totals(row) {
    const n = k => row.d.filter(v => v === k).length;
    return { off: n('●') + n('◐') / 2 + n('½휴특') / 2, leave: n('연차') + n('반차') / 2, unpaid: n('무급') + n('◎') / 2, extra: n('휴특') + n('½휴특') / 2, etc: n('경조') + n('기타') };
  }
  const sections = s => { const o = []; s.rows.forEach(r => { let g = o.find(x => x.s === r.s); if (!g) o.push(g = { s: r.s, rows: [] }); g.rows.push(r); }); return o; };
  // 월요일에 시작하는 한 주씩: [{i:[칸 번호…], from, to}]
  function weeks(s) { const o = []; for (let i = 0; i < s.n; i++) { const d = addDays(s.from, i); if (!o.length || wdOf(d) === 1) o.push({ i: [], from: d }); const w = o[o.length - 1]; w.i.push(i); w.to = d; } return o; }

  // 달력 한 달(1일~말일, 12-30 과장님): 표준 양식은 12/7~1/3처럼 주 단위로 끊겨 있어 앞뒤 달 표를 이어 붙임.
  // files = 그 달 날짜가 든 표들. 같은 날이 두 표에 있으면 그 달 표가 먼저. miss = 아무 표에도 없는 날
  const monthEnd = ym => addDays(addYm(ym, 1) + '-01', -1);
  const overlaps = (f, ym) => f.from <= monthEnd(ym) && addDays(f.from, f.n - 1) >= ym + '-01';
  function calendar(ym, files) {
    const from = ym + '-01', n = +monthEnd(ym).slice(8), all = [...Array(n)].map((_, i) => i);
    const L = files.filter(f => overlaps(f, ym)).sort((a, b) => (b.ym === ym) - (a.ym === ym) || (a.from < b.from ? 1 : -1));
    const at = (f, i) => (ms(from) - ms(f.from)) / DAY + i, src = all.map(i => L.find(f => at(f, i) >= 0 && at(f, i) < f.n));
    const rows = [], used = L.filter(f => src.includes(f));
    used.forEach(f => {
      const taken = new Set(), same = (l, r) => l.filter(o => r.n && flat(o.n) === flat(r.n));
      f.rows.forEach(r => {
        const w = all.map(i => src[i] === f ? work(r, at(f, i)) : null), d = all.map(i => src[i] === f ? r.d[at(f, i)] : '');
        if (!w.some(v => v !== null) && !d.some(Boolean)) return;  // 그 달 전에 퇴사했거나 그 달 뒤에 입사
        // 같은 사람: 이름과 구역이 같은 줄. 구역이 바뀐 사람은 이름이 양쪽에 하나뿐일 때만 이음
        const c = same(rows, r).filter(o => !taken.has(o)); let o = c.find(x => x.s === r.s); if (!o && same(rows, r).length === 1 && same(f.rows, r).length === 1) o = c[0];
        if (!o) rows.push(o = { s: r.s, j: r.j, n: r.n, m: r.m, q: src.every(x => x === f) ? r.q : '', d: all.map(() => ''), w: all.map(() => null), src: all.map(() => null), refs: [] });  // 당월휴무는 표 기간 기준이라 표 하나가 한 달을 다 덮을 때만
        taken.add(o); o.refs.push({ f, r }); all.forEach(i => { if (src[i] === f) { o.d[i] = d[i]; o.w[i] = w[i]; o.src[i] = { f, r, i: at(f, i) }; } });
      });
    });
    const pt = []; used.forEach(f => (f.pt || []).forEach(r => {
      const d = all.map(i => src[i] === f ? r.d[at(f, i)] || '' : ''); if (!d.some(Boolean) && f.ym !== ym) return;  // 그 달 표에 이름만 적힌 사람은 보여 줌
      let o = r.n && pt.find(x => x.f !== f && flat(x.n) === flat(r.n) && x.s === r.s); if (!o) pt.push(o = { s: r.s, n: r.n, d: all.map(() => '') });
      o.f = f; d.forEach((v, i) => { if (v) o.d[i] = v; });
    }));
    return { ym, from, n, rows, pt: pt.map(({ s, n, d }) => ({ s, n, d })), used, miss: src.map(f => !f) };
  }

  // ---------- 표 ----------
  // ed(고치는 중) = { on: 지금 고른 칸인지, mod: 바뀐 칸인지, who: 고른 줄인지 }
  const srcOf = (s, r, i) => r.src ? r.src[i] : { f: s, r, i }, refsOf = (s, r) => r.refs || [{ f: s, r }];
  function table(s, idx, today, month, ed, lv) {  // lv(직원 줄) = 잔여연차 일수, 모르면 null
    const left = r => { const v = lv ? lv(r) : null; return v == null ? '' : `<small class="lv${v < 0 ? ' neg' : ''}">잔여 ${num(v)}</small>`; };
    const dates = idx.map(i => addDays(s.from, i)), cls = d => (wdOf(d) === 0 ? ' sun' : wdOf(d) === 6 ? ' sat' : '') + (d === today ? ' now' : '') + (month && wdOf(d) === 1 ? ' mon' : '');
    const cell = (r, i, k) => { const v = r.d[i], c = CODES[v], w = work(r, i); const o = ed && srcOf(s, r, i); return `<td class="sc${cls(dates[k])}${w === null ? ' none' : ''}${o && ed.mod(o) ? ' mod' : ''}${o && ed.on(o) ? ' pick' : ''}"${ed ? ` data-act="schCell" data-r="${s.rows.indexOf(r)}" data-i="${i}"` : ''}>${v ? `<i class="k k-${c ? c.c : 'odd'}" title="${esc(c ? c.t : v)}">${esc(c ? c.s : v)}</i>` : ''}</td>`; };
    const cnt = (rows, i) => s.miss && s.miss[i] ? '–' : num(rows.reduce((t, r) => t + (work(r, i) || 0), 0)), ext = month ? 3 : 0;
    const g = sections(s), pt = s.pt || [], foot = pt.length ? 'tbody' : 'tfoot';
    // 파트타이머: 칸에 출근·퇴근 시각, 이름 아래 보이는 기간의 시간 합계. 위의 근무 인원에는 넣지 않음(같은 사람이 위 표에도 있을 수 있음)
    const pcell = (r, i, k) => { const [a, b] = (r.d[i] || '').split('-'), v = r.d[i]; return `<td class="pc${cls(dates[k])}${v && !(a && b) ? ' half' : ''}">${v ? `<span>${esc(a) || '?'}</span><span>${esc(b) || '?'}</span>` : ''}</td>`; };
    const part = !pt.length ? '' : `<tbody class="pt"><tr class="sec"><th class="nm">파트 ${pt.length}명<small>출근·퇴근</small></th>${idx.map((i, k) => `<td class="${cls(dates[k]).trim()}">${s.miss && s.miss[i] ? '–' : pt.filter(r => r.d[i]).length}</td>`).join('')}${ext ? '<td colspan="3"></td>' : ''}</tr>
        ${pt.map(r => { const l = idx.map(i => r.d[i]).filter(Boolean), h = hsum(l); return `<tr><th class="nm"><b>${esc(r.n || '이름 없음')}</b>${r.s ? `<small>${esc(r.s)}</small>` : ''}<small class="hr">${h}시간</small></th>${idx.map((i, k) => pcell(r, i, k)).join('')}${ext ? `<td class="ph" colspan="3">${l.length}일 · ${h}시간</td>` : ''}</tr>`; }).join('')}</tbody>`;
    return `<div class="sch-wrap${month ? ' month' : ''}"><table class="sch"><thead><tr><th class="nm">이름</th>${dates.map(d => `<th class="${cls(d).trim()}">${d.slice(8) === '01' ? md(d) : +d.slice(8)}<small>${WD[wdOf(d)]}</small></th>`).join('')}${month ? '<th class="tt">휴무</th><th class="tt">연차</th><th class="mm">비고</th>' : ''}</tr></thead>
      ${g.map(x => `<tbody><tr class="sec"><th class="nm">${esc(x.s)} ${x.rows.length}명<small>근무 인원</small></th>${idx.map((i, k) => `<td class="${cls(dates[k]).trim()}">${cnt(x.rows, i)}</td>`).join('')}${ext ? '<td colspan="3"></td>' : ''}</tr>
        ${x.rows.map(r => { const t = totals(r); return `<tr><th class="nm${ed && ed.who(s, r) ? ' pick' : ''}"${ed ? ` data-act="schWho" data-r="${s.rows.indexOf(r)}"` : ''}><b>${esc(r.n || '이름 없음')}</b><small>${esc(r.j)}</small>${left(r)}</th>${idx.map((i, k) => cell(r, i, k)).join('')}${month ? `<td class="tt">${num(t.off)}${r.q === '' ? '' : `<small>/${num(r.q)}</small>`}</td><td class="tt">${t.leave ? num(t.leave) : ''}</td><td class="mm">${esc([t.unpaid ? '무급 ' + num(t.unpaid) : '', t.extra ? '휴일근무 ' + num(t.extra) : '', t.etc ? '경조·기타 ' + t.etc : '', r.m].filter(Boolean).join(' · '))}</td>` : ''}</tr>`; }).join('')}</tbody>`).join('')}
      ${g.length > 1 ? `<${foot} class="all"><tr class="sec all"><th class="nm">전체 ${s.rows.length}명<small>근무 인원</small></th>${idx.map((i, k) => `<td class="${cls(dates[k]).trim()}">${cnt(s.rows, i)}</td>`).join('')}${ext ? '<td colspan="3"></td>' : ''}</tr></${foot}>` : ''}${part}
    </table></div>`;
  }
  // 쓰인 표시만 풀이. 빈칸 = 근무
  function legend(s) {
    const used = Object.keys(CODES).filter(k => s.rows.some(r => r.d.includes(k)));
    return `<p class="sch-lg"><span><i class="k k-blank"></i>빈칸은 근무</span>${used.map(k => `<span><i class="k k-${CODES[k].c}">${CODES[k].s}</i>${CODES[k].t}</span>`).join('')}</p>${(s.pt || []).length ? `<p class="hint">파트타이머 시간은 휴게시간(${REST})을 뺀 시간입니다.</p>` : ''}`;
  }
  // ---------- 고치기 판(12-30 과장님 「앱에서도 스케줄 수정」): 빈칸(근무) + 양식의 표시들 ----------
  const MARKS = ['', '●', '◐', '연차', '반차', '휴특', '½휴특', '무급', '◎', '경조', '기타', '입사', '퇴사'];
  const markName = v => v ? (CODES[v] ? CODES[v].t : v) : '근무';
  function marks(cur) { return `<div class="mk">${MARKS.map(v => `<button type="button" data-act="schMark" data-v="${v}" aria-pressed="${v === cur}" aria-label="${markName(v)}"><i class="k k-${v ? CODES[v].c : 'blank'}">${v ? CODES[v].s : '근무'}</i></button>`).join('')}</div>`; }

  // ---------- 월 마감 서명표(12-30 과장님 「월마감시 직원사인받을수있게 출력」): 달력 한 달(1일~말일), A4 가로 ----------
  // 쪽마다 머리줄을 새로 넣음(아이폰은 표 머리줄을 다음 쪽에 되풀이하지 않음). 한 쪽 17줄, 구역(홀·주방)은 되도록 안 나눔
  const SIGN_ROWS = 17;
  function signPages(s, store, note) {
    const pages = [[]], size = p => p.reduce((t, x) => t + x.rows.length, 0); let no = 0;
    sections(s).forEach(g => {
      const rows = g.rows.map(r => ({ r, no: ++no })); let p = pages[pages.length - 1];
      if (size(p) && size(p) + rows.length > SIGN_ROWS && rows.length <= SIGN_ROWS) pages.push(p = []);
      while (rows.length) { let room = SIGN_ROWS - size(p); if (!room) { pages.push(p = []); room = SIGN_ROWS; } p.push({ s: g.s, rows: rows.splice(0, room) }); }
    });
    const days = [...Array(s.n)].map((_, i) => addDays(s.from, i)), wk = d => wdOf(d) === 0 ? ' sun' : wdOf(d) === 6 ? ' sat' : '';
    const used = Object.keys(CODES).filter(k => s.rows.some(r => r.d.includes(k))), gone = s.rows.some(r => days.some((_, i) => work(r, i) === null));
    const cell = (r, i) => { const v = r.d[i], c = CODES[v]; return `<td class="${wk(days[i]).trim()}${v ? ' v' : ''}">${v ? `<span${(c ? c.s : v).length > 2 ? ' class="sm"' : ''}>${esc(c ? c.s : v)}</span>` : work(r, i) === null ? '–' : ''}</td>`; };
    const row = ({ r, no }, i, g) => { const t = totals(r), w = days.reduce((a, _, k) => a + (work(r, k) || 0), 0), etc = [t.unpaid ? '무급 ' + num(t.unpaid) : '', t.extra ? '휴일근무 ' + num(t.extra) : '', t.etc ? '경조·기타 ' + t.etc : ''].filter(Boolean).join('<br>');
      return `<tr>${i ? '' : `<th class="g" rowspan="${g.rows.length}">${esc(g.s)}</th>`}<td>${no}</td><td class="j">${esc(r.j)}</td><td class="n">${esc(r.n)}</td>${days.map((_, k) => cell(r, k)).join('')}<td class="t">${num(w)}</td><td class="t">${t.off ? num(t.off) : ''}</td><td class="t">${t.leave ? num(t.leave) : ''}</td><td class="e">${etc}</td><td class="sg"></td></tr>`; };
    return pages.map((p, i) => `<section class="sg-page"><header><h1>${ymText(s.ym)} 근무 확인 서명표</h1><b>${esc(store)}</b><span>${mdLong(s.from)} ~ ${mdLong(monthEnd(s.ym))} · ${s.rows.length}명${pages.length > 1 ? ` · ${i + 1}/${pages.length}쪽` : ''}</span></header>
      <table><colgroup><col style="width:7mm"><col style="width:6mm"><col style="width:15mm"><col style="width:16mm">${days.map(() => '<col>').join('')}<col style="width:8mm"><col style="width:8mm"><col style="width:8mm"><col style="width:16mm"><col style="width:28mm"></colgroup>
      <thead><tr><th>구분</th><th>No</th><th>직급</th><th>성명</th>${days.map(d => `<th class="${wk(d).trim()}">${+d.slice(8)}<small>${WD[wdOf(d)]}</small></th>`).join('')}<th>근무</th><th>휴무</th><th>연차</th><th>그 외</th><th>서명</th></tr></thead>
      <tbody>${p.map(g => g.rows.map((x, k) => row(x, k, g)).join('')).join('')}</tbody></table>
      <footer><p class="lg">빈칸 = 근무${used.map(k => ` · ${CODES[k].s} = ${CODES[k].t}`).join('')}${gone ? ' · – = 입사 전·퇴사 뒤 또는 표가 없는 날' : ''}</p><div><p><b>위 근무 내용이 실제와 같음을 확인하고 서명합니다.</b><small>${esc(note || '')}</small></p><p class="mgr">확인일 <i></i>년 <i></i>월 <i></i>일<span>점장 <i class="l"></i>(서명)</span></p></div></footer></section>`).join('');
  }
  // ---------- 잔여연차(12-30 과장님 「스케줄 옆에 잔여연차 표기」): 입사일 기준(12-14 과장님) ----------
  // 남은 일수 = 기준일에 남은 일수 + 그 뒤 새로 생긴 연차 - 그 뒤 스케줄에 적힌 연차·반차. 해가 바뀌어도 남은 것·더 쓴 것을 그대로 이어 셈(한비자 대장의 이월과 같음)
  const nameKey = s => flat(s).replace(/[(（][^)）]*[)）]?/g, '').replace(/[*＊]+$/, '');
  const addMonths = (d, k) => { const m = addYm(d.slice(0, 7), k), e = monthEnd(m), x = m + d.slice(7); return x > e ? e : x; };
  // a 다음 날부터 b까지 생기는 연차: 첫해는 달마다 1일(11번), 1년이 되면 15일, 그 뒤 2년마다 1일씩 더해 25일까지
  function grants(join, a, b) {
    let t = 0; if (!/^\d{4}-\d\d-\d\d$/.test(join || '')) return 0;
    for (let k = 1; k <= 11; k++) { const d = addMonths(join, k); if (d > a && d <= b) t++; }
    for (let y = 1; y <= 60; y++) { const d = addMonths(join, 12 * y); if (d > b) break; if (d > a) t += Math.min(25, 15 + Math.floor((y - 1) / 2)); }
    return t;
  }
  // 기준을 넣지 않아도 처음부터 셀 수 있는 사람: 스케줄을 앱에 올리기 시작한 달부터 들어온 종일 직원
  const LV_FROM = '2026-12-01';
  const leaveStart = (p, b) => b ? b : p.join >= LV_FROM && p.shift === '종일' && !/P\.?T/i.test(p.job) ? { d: addDays(p.join, -1), v: 0 } : null;
  // tables = [{ ym, from, n, u:[[이름, 몇 번째 날, 일수]] }]. 같은 날이 두 표에 있으면 그 달 표가 먼저(calendar 와 같음)
  function leaveBook(people, base, tables) {
    const owner = d => tables.filter(f => f.from <= d && d <= addDays(f.from, f.n - 1)).sort((a, b) => (b.ym === d.slice(0, 7)) - (a.ym === d.slice(0, 7)) || (a.from < b.from ? 1 : -1))[0];
    const uses = {}; tables.forEach(f => f.u.forEach(([n, i, v]) => { const d = addDays(f.from, i); if (owner(d) === f) (uses[nameKey(n)] = uses[nameKey(n)] || []).push([d, v]); }));
    const who = n => { const k = nameKey(n), l = k ? people.filter(p => nameKey(p.name) === k) : [], on = l.filter(p => p.state !== '퇴사'), c = on.length ? on : l; return c.length === 1 ? c[0] : null; };
    // { v: 일수 | null, d: 기준일 }. 이름이 인원현황에 없거나 둘이면 null
    const of = (n, end) => { const p = who(n), b = p && leaveStart(p, base[p.id]); if (!b) return { v: null }; if (end < b.d) return { v: null, d: b.d };
      const z = p.leave && p.leave < end ? p.leave : end; return { v: b.v + grants(p.join, b.d, z) - (uses[nameKey(n)] || []).reduce((t, [d, v]) => t + (d > b.d && d <= end ? v : 0), 0), d: b.d }; };
    // from 부터 to 까지 표가 없는 날 묶음
    const gaps = (from, to) => { const g = []; for (let d = from; d <= to; d = addDays(d, 1)) if (!owner(d)) { const l = g[g.length - 1]; if (l && addDays(l[1], 1) === d) l[1] = d; else g.push([d, d]); } return g; };
    return { of, gaps };
  }
  const leaveUses = rows => rows.flatMap(r => r.d.map((v, i) => v === '연차' ? [r.n, i, 1] : v === '반차' ? [r.n, i, .5] : null).filter(Boolean));
  // 한비자 「연차관리대장」 엑셀 → [{ n, join, rows:[{ y:근속년수, start, gen:발생, carry:이월, used, days:['11/13'] }] }]
  function parseLedger(x) {
    let hr = 0; const col = {}; for (let r = 1; r <= Math.min(12, x.maxR) && !hr; r++) { const h = {}; for (let c = 1; c <= x.maxC; c++) { const t = flat(x.get(c, r)); if (t && !h[t]) h[t] = c; } if (h['성명'] && h['발생연차'] && h['사용일수']) { hr = r; Object.assign(col, h); } }
    if (!hr || !['입사일', '연차발생일', '근속년수', '이월추가', '사용기간'].every(k => col[k])) throw new Error('연차관리대장 양식이 아닙니다. 「성명 · 입사일 · 발생연차 · 이월추가 · 사용일수」 칸이 있는 엑셀을 넣어 주세요.');
    const n = v => Number(String(v == null ? '' : v).trim()) || 0, out = []; let p = null;
    for (let r = hr + 1; r <= x.maxR; r++) {
      const g = k => x.get(col[k], r), nm = one(g('성명')); if (nm) out.push(p = { n: nm, join: G.xlDate(g('입사일')), rows: [] });
      if (!p || (g('발생연차') == null && g('연차발생일') == null)) continue;
      const y = n(g('근속년수')), days = []; for (let c = col['사용기간'] + 1; c < (col['분할사용'] || col['사용일수']); c++) { const t = flat(x.get(c, r)); if (/^\d{1,2}\/\d{1,2}$/.test(t)) days.push(t); }
      p.rows.push({ y, start: y ? G.xlDate(g('연차발생일')) : p.join, gen: n(g('발생연차')), carry: n(g('이월추가')), used: n(g('사용일수')), days });
    }
    if (!out.length) throw new Error('연차관리대장에 직원이 없습니다.');
    return out;
  }
  // 대장 한 사람 → 기준일에 남은 일수. 첫해 발생은 대장에 늦게 적힌 사람이 많아 입사일로 다시 셈. 기준일 뒤에 입사했으면 null
  function ledgerLeft(p, at) {
    const L = p.rows.filter(r => r.start && r.start <= at), r = L[L.length - 1]; if (!r || !p.join) return null;
    const next = addMonths(p.join, 12), first = !r.y, upto = first ? addDays(next, -1) : r.start;
    const late = r.days.filter(t => { const [m, d] = t.split('/').map(Number), y = +r.start.slice(0, 4), k = y + '-' + pad(m) + '-' + pad(d), day = k < r.start ? (y + 1) + k.slice(4) : k; return day > at; }).length;
    return (first ? grants(p.join, p.join, at < upto ? at : upto) : r.gen) + r.carry - (r.used - late) + grants(p.join, upto, at);
  }
  // 대장 ↔ 앱 직원: 이름이 같고 입사일이 한 달 안으로 같은 사람만. 나머지는 사람이 보고 넣도록 돌려줌
  function matchLedger(led, people, at) {
    const live = people.filter(p => p.state !== '퇴사'), got = {}, check = [], near = (a, b) => a && b && Math.abs(ms(a) - ms(b)) <= 31 * DAY;
    led.forEach(l => {
      const same = live.filter(p => nameKey(p.name) === nameKey(l.n)); if (!same.length) return;  // 본사 직원·퇴사자
      const c = same.filter(p => near(p.join, l.join)), v = ledgerLeft(l, at);
      if (c.length === 1 && !(c[0].id in got)) { if (v !== null) got[c[0].id] = v; } else same.forEach(p => check.push({ pid: p.id, join: l.join, v, why: c.length ? '같은 이름이 둘' : '입사일이 다름' }));
    });
    return { got, check: check.filter(c => !(c.pid in got)) };
  }
  window.Sched = { REST, secret, flat, clock, hours, nameKey, grants, leaveStart, leaveBook, leaveUses, parseLedger, ledgerLeft, matchLedger, num, srcOf, refsOf, marks, markName, signPages, CODES, parse, readFile, otherStore, work, totals, sections, weeks, overlaps, calendar, monthEnd, table, legend, addYm, addDays, ymText, md, mdLong };
})();
