// 근무 스케줄(12-29 과장님): 「이정 표준 근무스케줄표」 엑셀을 이 화면 안에서 읽고, 읽은 내용만 올린다(원본 파일은 올리지 않음).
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
    const rows = []; let sec = '', hidden = 0, odd = {}, lost = 0;
    for (let r = hr + 2; r <= Math.min(x.maxR, hr + 120); r++) {
      let stop = false; for (let c = 1; c <= nc; c++) if (/^※|^참고$/.test(flat(x.get(c, r)))) stop = true; if (stop) break;
      if (nc > 3) { const s = flat(x.get(nc - 3, r)); if (s && s.length <= 6 && isNaN(s)) sec = s; }
      const d = days.map((v, i) => { let t = flat(x.get(dc + i, r)); t = ALIAS[t] || t; if (t && !CODES[t]) { t = t.slice(0, 6); if (secret(t)) t = ''; if (t) odd[t] = (odd[t] || 0) + 1; } return t; });
      let n = one(x.get(nc, r)).slice(0, 20), j = one(x.get(nc - 1, r)).slice(0, 16), m = mc ? one(x.get(mc, r)).slice(0, 60) : '';
      if (!n && !d.some(v => CODES[v])) continue;  // 표 아래 「특이사항」 같은 메모 줄은 직원이 아님
      for (let c = nc + 1; c < dc; c++) if (flat(x.get(c, r))) lost++;
      if (secret(n)) { n = ''; hidden++; } if (secret(j)) { j = ''; hidden++; } if (secret(m)) { m = ''; hidden++; }
      const q = qc ? x.get(qc, r) : ''; rows.push({ s: sec || '직원', j, n, q: typeof q === 'number' && q >= 0 && q <= 31 ? q : '', d, m });
    }
    if (!rows.length) throw new Error('직원 이름이 한 명도 없습니다. 스케줄을 채운 파일인지 확인해 주세요.');
    const noName = rows.filter(r => !r.n).length; if (noName) warn.push(`이름이 없는 줄이 ${noName}개 있습니다.`);
    if (Object.keys(odd).length) warn.push(`양식에 없는 표시가 있습니다: ${Object.keys(odd).slice(0, 6).join(', ')}. 근무로 셉니다.`);
    if (lost) warn.push(`날짜가 비어 있는 앞 칸의 표시 ${lost}개는 읽지 않았습니다. 넣으려면 그 칸 위에 날짜를 적어 주세요.`);
    if (hidden) warn.push(`개인 번호처럼 보이는 글 ${hidden}곳은 빼고 올립니다.`);
    if (!rows.some(r => r.d.some(Boolean))) warn.push('휴무 표시가 하나도 없습니다.');
    return { ym, found, from, n: days.length, rows, store, warn, sheet: x.sheet };
  }
  // 파일 하나: 표준 양식인 시트만 모아 돌려줌(지난달 시트가 같이 든 파일이 있음)
  async function readFile(buf) {
    const first = await G.readXlsx(buf), out = []; let err = null;
    for (let i = 0; i < Math.min(first.sheets.length, 15); i++) {
      const x = i ? await G.readXlsx(buf, i) : first;
      try { out.push({ x, p: parse(x) }); } catch (e) { if (e.hard) throw e; if (!err) err = e; }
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
    return { ym, from, n, rows, used, miss: src.map(f => !f) };
  }

  // ---------- 표 ----------
  // ed(고치는 중) = { on: 지금 고른 칸인지, mod: 바뀐 칸인지, who: 고른 줄인지 }
  const srcOf = (s, r, i) => r.src ? r.src[i] : { f: s, r, i }, refsOf = (s, r) => r.refs || [{ f: s, r }];
  function table(s, idx, today, month, ed) {
    const dates = idx.map(i => addDays(s.from, i)), cls = d => (wdOf(d) === 0 ? ' sun' : wdOf(d) === 6 ? ' sat' : '') + (d === today ? ' now' : '') + (month && wdOf(d) === 1 ? ' mon' : '');
    const cell = (r, i, k) => { const v = r.d[i], c = CODES[v], w = work(r, i); const o = ed && srcOf(s, r, i); return `<td class="sc${cls(dates[k])}${w === null ? ' none' : ''}${o && ed.mod(o) ? ' mod' : ''}${o && ed.on(o) ? ' pick' : ''}"${ed ? ` data-act="schCell" data-r="${s.rows.indexOf(r)}" data-i="${i}"` : ''}>${v ? `<i class="k k-${c ? c.c : 'odd'}" title="${esc(c ? c.t : v)}">${esc(c ? c.s : v)}</i>` : ''}</td>`; };
    const cnt = (rows, i) => s.miss && s.miss[i] ? '–' : num(rows.reduce((t, r) => t + (work(r, i) || 0), 0)), ext = month ? 3 : 0;
    const g = sections(s);
    return `<div class="sch-wrap${month ? ' month' : ''}"><table class="sch"><thead><tr><th class="nm">이름</th>${dates.map(d => `<th class="${cls(d).trim()}">${d.slice(8) === '01' ? md(d) : +d.slice(8)}<small>${WD[wdOf(d)]}</small></th>`).join('')}${month ? '<th class="tt">휴무</th><th class="tt">연차</th><th class="mm">비고</th>' : ''}</tr></thead>
      ${g.map(x => `<tbody><tr class="sec"><th class="nm">${esc(x.s)} ${x.rows.length}명<small>근무 인원</small></th>${idx.map((i, k) => `<td class="${cls(dates[k]).trim()}">${cnt(x.rows, i)}</td>`).join('')}${ext ? '<td colspan="3"></td>' : ''}</tr>
        ${x.rows.map(r => { const t = totals(r); return `<tr><th class="nm${ed && ed.who(s, r) ? ' pick' : ''}"${ed ? ` data-act="schWho" data-r="${s.rows.indexOf(r)}"` : ''}><b>${esc(r.n || '이름 없음')}</b><small>${esc(r.j)}</small></th>${idx.map((i, k) => cell(r, i, k)).join('')}${month ? `<td class="tt">${num(t.off)}${r.q === '' ? '' : `<small>/${num(r.q)}</small>`}</td><td class="tt">${t.leave ? num(t.leave) : ''}</td><td class="mm">${esc([t.unpaid ? '무급 ' + num(t.unpaid) : '', t.extra ? '휴일근무 ' + num(t.extra) : '', t.etc ? '경조·기타 ' + t.etc : '', r.m].filter(Boolean).join(' · '))}</td>` : ''}</tr>`; }).join('')}</tbody>`).join('')}
      ${g.length > 1 ? `<tfoot><tr class="sec all"><th class="nm">전체 ${s.rows.length}명<small>근무 인원</small></th>${idx.map((i, k) => `<td class="${cls(dates[k]).trim()}">${cnt(s.rows, i)}</td>`).join('')}${ext ? '<td colspan="3"></td>' : ''}</tr></tfoot>` : ''}
    </table></div>`;
  }
  // 쓰인 표시만 풀이. 빈칸 = 근무
  function legend(s) {
    const used = Object.keys(CODES).filter(k => s.rows.some(r => r.d.includes(k)));
    return `<p class="sch-lg"><span><i class="k k-blank"></i>빈칸은 근무</span>${used.map(k => `<span><i class="k k-${CODES[k].c}">${CODES[k].s}</i>${CODES[k].t}</span>`).join('')}</p>`;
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
  window.Sched = { srcOf, refsOf, marks, markName, signPages, CODES, parse, readFile, otherStore, work, totals, sections, weeks, overlaps, calendar, monthEnd, table, legend, addYm, addDays, ymText, md, mdLong };
})();
