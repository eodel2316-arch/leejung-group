// 전 매장 매출판 — 과장님 아티팩트 「F&B 종합상황판」의 매출 부분만 옮긴 것
// 자료 모양도 상황판과 같다: { updatedAt, daily:{result}, lunch:{result}, history:{days} }
// 디너 예약·선수금·일정·업무·메모는 넣지 않는다(과장님 11번 답).
// 2026-12-11 디자인 통일: 어두운 상황판 색 → 앱과 같은 밝은 판·진녹·금색. 숫자·문구·순서는 그대로, 색과 모양만 바꿈.
(function () {
  'use strict';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = n => n == null || isNaN(n) ? '-' : Math.round(n).toLocaleString('ko-KR');
  const WD = ['일', '월', '화', '수', '목', '금', '토'];
  const dLabel = iso => { const d = new Date(iso + 'T00:00:00Z'); return `${d.getUTCMonth() + 1}/${d.getUTCDate()}(${WD[d.getUTCDay()]})`; };
  const todayKST = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const brandOf = b => b === '숙성육관' ? '해봉' : String(b).replace('/우탭', '');
  // 차트 색(style.css 의 변수와 같은 값). 실적 = 진녹, 목표 = 금색 눈금·점선
  const PAL = { series: '#3E6B57', seriesFill: 'rgba(62,107,87,.12)', radarFill: 'rgba(62,107,87,.16)', target: '#A8842F', ink: '#1B1F1D', mute: '#6E6A63', grid: '#E8ECE9', forest: '#0B2B21', gold: '#CDA548' };
  // 브랜드 5색 — 색약 검사(인접 색 구분) 통과한 순서. 도넛 순서(해봉→뚝심→대송→유엔→노란상)와 같음
  const BRAND_COL = { '해봉': '#2B5195', '뚝심한우': '#9C5888', '대송참숯': '#0495BF', '유엔가든': '#6E5FA6', '노란상소갈비': '#CC6E92' }; // 상태 4색(초록·겨자·주황·벽돌)과 겹치지 않는 차분한 5색
  // 달성 단계(상태 한 벌): 100 이상 좋음 · 90~99 근접 · 70~89 주의 · 70 미만 위험 — 색은 style.css .t-* 에
  const tierOf = p => p >= 100 ? 't-ok' : p >= 90 ? 't-near' : p >= 70 ? 't-warn' : 't-bad';
  let chartP = null; const charts = {};
  function loadChart() {
    if (window.Chart) return Promise.resolve(window.Chart);
    if (!chartP) chartP = new Promise(res => { const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js'; s.onload = () => res(window.Chart); s.onerror = () => res(null); document.head.appendChild(s); });
    return chartP;
  }
  function mk(id, cfg) {
    const C = window.Chart, el = document.getElementById(id); if (!C || !el) return;
    if (charts[id] && charts[id].canvas === el) { charts[id].data = cfg.data; charts[id].options = cfg.options; charts[id].update(); return; }
    if (charts[id]) try { charts[id].destroy(); } catch (e) {}
    charts[id] = new C(el, cfg);
  }
  function storeMTD(d, H) {
    const mon = d.date.slice(0, 7), num = v => typeof v === 'number' ? v : 0, acc = {}; let first = null, hasToday = false;
    Object.keys(H).filter(k => k.slice(0, 7) === mon && k <= d.date && H[k].stores).sort().forEach(k => { if (!first) first = k; if (k === d.date) hasToday = true; for (const [key, ta] of Object.entries(H[k].stores)) { acc[key] = acc[key] || [0, 0]; acc[key][0] += num(ta[0]); acc[key][1] += num(ta[1]); } });
    if (!hasToday) d.stores.forEach(x => { const key = x.brand + '|' + x.name; acc[key] = acc[key] || [0, 0]; acc[key][0] += num(x.target); acc[key][1] += num(x.actual); });
    return { acc, from: first || d.date };
  }

  function html(s, opt) {
    if (!s || !s.daily || !s.daily.result) return '<section class="sb"><div class="sb-empty">매출 자료가 아직 없습니다. 매일 15시·23시쯤 올라옵니다.</div></section>';
    const d = s.daily.result, L = s.lunch && s.lunch.result, H = (s.history && s.history.days) || {}, today = todayKST();
    const pct = d.totals.target ? d.totals.actual / d.totals.target * 100 : null;
    const dd = +d.date.slice(8, 10), dim = new Date(Date.UTC(+d.date.slice(0, 4), +d.date.slice(5, 7), 0)).getUTCDate();
    const kpi = [
      ['g1', `${dLabel(d.date)} 매출`, `${fmt(d.kpi.day)}<small>천원</small>`, pct != null ? `목표 ${fmt(d.totals.target)}<br>대비 <span class="${pct >= 100 ? 'up' : 'down'}">${pct.toFixed(1)}%</span>` : ''],
      ['g2', `${+d.date.slice(5, 7)}월 누계`, `${fmt(d.kpi.mtd)}<small>천원</small>`, d.kpi.yoy != null ? `전년비 <span class="${d.kpi.yoy >= 100 ? 'up' : 'down'}">${d.kpi.yoy}%</span>` + (d.kpi.mom != null ? `<br>전월비 <span class="${d.kpi.mom >= 100 ? 'up' : 'down'}">${d.kpi.mom}%</span>` : '') : ''],
      ['g3', '목표 달성률 (누계)', `${d.kpi.achieve}<small>%</small>`, `월 경과<br>${Math.round(dd / dim * 100)}%`],
      ['g4', '오늘 런치', L ? `${fmt(L.totals.sales)}<small>천원</small>` : '-', L ? (L.date === today ? `${esc(L.queriedAt || '15:00')} 조회` : `${dLabel(L.date)} 기준`) : '15시 뒤에 올라옴']
    ];
    const { acc, from } = storeMTD(d, H);
    const tiles = d.stores.map(x => { const ta = acc[x.brand + '|' + x.name] || [0, 0]; return Object.assign({}, x, { mt: ta[0], ma: ta[1], p: ta[0] ? ta[1] / ta[0] * 100 : 0 }); }).sort((a, b) => b.p - a.p);
    const upd = s.updatedAt ? new Date(s.updatedAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
    return `<section class="sb" aria-label="전 매장 매출">
      <div class="sb-head"><b>전 매장 매출</b><span>${upd ? '갱신 ' + esc(upd) : ''} · 천원</span></div>
      <div class="sb-kpis">${kpi.map(k => `<div class="sb-kpi ${k[0]}"><div class="sb-kh">${esc(k[1])}</div><div class="sb-kb"><span class="sb-kv">${k[2]}</span><span class="sb-ks">${k[3]}</span></div></div>`).join('')}</div>
      <div class="sb-p"><div class="sb-ph"><h3>매장 현황판</h3><span>${+d.date.slice(5, 7)}월 누계 달성률 순위 (${dLabel(from).replace(/\(.\)/, '')}~${dLabel(d.date).replace(/\(.\)/, '')})</span></div>
        <div class="sb-tiles">${tiles.map((x, i) => { const mine = opt && opt.myKey === x.brand + '|' + x.name; return `<div class="sb-tile ${tierOf(x.p)}${mine ? ' mine' : ''}"><span class="tb"><b>${i + 1}위</b> · ${esc(brandOf(x.brand))}${mine ? ' · 우리 매장' : ''}</span><span class="tr"><span class="tn">${esc(x.name)}</span><span class="tp">${Math.round(x.p)}%</span></span><span class="tm" aria-hidden="true"><i style="width:${Math.max(2, Math.min(100, x.p)).toFixed(1)}%"></i></span><span class="ta"><b>${fmt(x.ma)}</b> / ${fmt(x.mt)}</span></div>`; }).join('')}</div>
        <div class="sb-scale"><span><i class="t-bad"></i>70% 미만</span><span><i class="t-warn"></i>70~89</span><span><i class="t-near"></i>90~99</span><span><i class="t-ok"></i>100% 이상</span><span class="r">누계 실적 / 목표</span></div></div>
      <div class="sb-p"><div class="sb-ph"><h3>매장별 매출</h3><div class="sb-tabs" role="group" aria-label="보기"><button type="button" data-sbv="daily" aria-pressed="true">${+d.date.slice(5, 7)}월 누계 vs 목표</button><button type="button" data-sbv="lunch" aria-pressed="false"${L ? '' : ' disabled'}>오늘 런치</button></div></div>
        <div class="sb-cw" style="height:250px"><canvas id="sbStores"></canvas></div>
        <table class="sb-table" id="sbTable"></table></div>
      <div class="sb-p"><div class="sb-ph"><h3>일매출 추이</h3><span>${+d.date.slice(5, 7)}월 누계 (${dLabel(from).replace(/\(.\)/, '')}~${dLabel(d.date).replace(/\(.\)/, '')})</span></div><div class="sb-cw" style="height:160px"><canvas id="sbTrend"></canvas></div></div>
      <div class="sb-two">
        <div class="sb-p"><div class="sb-ph"><h3>브랜드별 매출 비중</h3><span>${+d.date.slice(5, 7)}월 누계</span></div><div class="sb-cw" style="height:190px"><canvas id="sbDonut"></canvas></div></div>
        <div class="sb-p"><div class="sb-ph"><h3>브랜드 달성률</h3><span>${+d.date.slice(5, 7)}월 누계 실적 ÷ 목표</span></div><div class="sb-cw" style="height:210px"><canvas id="sbRadar"></canvas></div></div>
      </div>
    </section>`;
  }

  async function draw(root, s, opt) {
    if (!s || !s.daily || !s.daily.result) return;
    const view = { v: 'daily' }, H0 = (s.history && s.history.days) || {}, M = storeMTD(s.daily.result, H0).acc;
    // 매장별·브랜드 그림은 이번 달 1일~기준일 누계(12-14 과장님 「월누계로」). 런치 보기는 오늘 것 그대로
    const mtdStores = s.daily.result.stores.map(x => { const ta = M[x.brand + '|' + x.name] || [0, 0]; return Object.assign({}, x, { target: ta[0], actual: ta[1] }); });
    const table = () => {
      const r = view.v === 'lunch' ? s.lunch.result : { stores: mtdStores }, t = root.querySelector('#sbTable'); if (!t) return;
      t.innerHTML = view.v === 'lunch'
        ? `<thead><tr><th>매장</th><th>런치</th><th>육류</th><th>식사</th></tr></thead><tbody>${r.stores.map(x => `<tr${opt && opt.myKey && opt.myKey.split('|')[1] === x.name && brandOf(opt.myKey.split('|')[0]) === brandOf(x.brand) ? ' class="mine"' : ''}><td>${esc(brandOf(x.brand))} ${esc(x.name)}</td><td>${fmt(x.sales)}</td><td>${fmt(x.meat)}</td><td>${fmt(x.meal)}</td></tr>`).join('')}</tbody>`
        : `<thead><tr><th>매장</th><th>누계 실적</th><th>누계 목표</th><th>달성</th></tr></thead><tbody>${r.stores.map(x => `<tr${opt && opt.myKey === x.brand + '|' + x.name ? ' class="mine"' : ''}><td>${esc(brandOf(x.brand))} ${esc(x.name)}</td><td>${fmt(x.actual)}</td><td>${fmt(x.target)}</td><td class="${x.target ? tierOf(x.actual / x.target * 100) : 't-bad'}">${x.target ? Math.round(x.actual / x.target * 100) + '%' : '-'}</td></tr>`).join('')}</tbody>`;
    };
    const stores = () => {
      root.querySelectorAll('[data-sbv]').forEach(b => b.setAttribute('aria-pressed', b.dataset.sbv === view.v));
      const r = view.v === 'lunch' ? s.lunch.result : { stores: mtdStores };
      const labels = r.stores.map(x => (brandOf(x.brand) === '해봉' ? '해봉 ' : brandOf(x.brand).slice(0, 2) + ' ') + x.name.replace('점', ''));
      // 실적 = 진녹 막대(한 색), 목표 = 막대 위 금색 가로 눈금(매장끼리 선으로 잇지 않음)
      const ds = view.v === 'daily'
        ? [{ type: 'bar', label: '누계 실적(천원)', data: r.stores.map(x => x.actual), backgroundColor: PAL.series, borderRadius: 4, maxBarThickness: 16, pointStyle: 'rect', order: 2 }, { type: 'line', label: '누계 목표', data: r.stores.map(x => x.target), showLine: false, pointStyle: 'line', pointRadius: 9, pointHoverRadius: 10, pointBorderWidth: 2.5, pointHoverBorderWidth: 3, borderColor: PAL.target, backgroundColor: PAL.target, order: 1 }]
        : [{ label: '런치 매출(천원)', data: r.stores.map(x => x.sales), backgroundColor: PAL.series, borderRadius: 4, maxBarThickness: 16, pointStyle: 'rect' }];
      mk('sbStores', { type: 'bar', data: { labels, datasets: ds }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'top', align: 'end', labels: { usePointStyle: true, pointStyleWidth: 14 } } }, scales: { x: { ticks: { maxRotation: 60, minRotation: 45, font: { size: 10.5 } }, grid: { display: false }, border: { color: PAL.grid } }, y: { beginAtZero: true, ticks: { callback: v => v.toLocaleString() }, border: { display: false } } } } });
      table();
    };
    root.querySelectorAll('[data-sbv]').forEach(b => b.onclick = () => { if (b.disabled) return; view.v = b.dataset.sbv; stores(); });
    table();
    const C = await loadChart(); if (!C || !root.isConnected) return;
    C.defaults.color = PAL.mute; C.defaults.font.family = "-apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', 'Pretendard', 'Noto Sans KR', 'Malgun Gothic', sans-serif"; C.defaults.font.size = 11.5; C.defaults.borderColor = PAL.grid; C.defaults.plugins.legend.labels.boxWidth = 10; C.defaults.plugins.legend.labels.boxHeight = 10;
    if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) C.defaults.animation = false; // 움직임 줄이기를 켠 기기는 차트도 멈춘 채로
    Object.assign(C.defaults.plugins.tooltip, { backgroundColor: PAL.forest, titleColor: PAL.gold, bodyColor: '#FFFFFF', padding: 10, cornerRadius: 8, boxPadding: 4 });
    stores();
    const H = H0, mon = s.daily.result.date.slice(0, 7), k = Object.keys(H).filter(x => x.slice(0, 7) === mon && x <= s.daily.result.date).sort();
    const dayOf = x => H[x] || (x === s.daily.result.date ? s.daily.result.totals : {});  // 기준일이 아직 이력에 없으면 그날 합계로
    if (k[k.length - 1] !== s.daily.result.date) k.push(s.daily.result.date);
    let ca = 0, ct = 0; const cumA = [], cumT = []; k.forEach(x => { ca += +dayOf(x).actual || 0; ct += +dayOf(x).target || 0; cumA.push(ca); cumT.push(ct); });
    if (k.length) mk('sbTrend', { type: 'line', data: { labels: k.map(dLabel), datasets: [{ label: '누계 실적', data: cumA, borderColor: PAL.series, backgroundColor: PAL.seriesFill, fill: false, tension: .3, borderWidth: 2, pointRadius: 2.5, pointBackgroundColor: '#FFFFFF', pointBorderColor: PAL.series, pointBorderWidth: 1.5 }, { label: '누계 목표', data: cumT, borderColor: PAL.target, backgroundColor: PAL.target, borderDash: [5, 4], borderWidth: 1.5, pointRadius: 0, fill: false }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'top', align: 'end', labels: { usePointStyle: true, pointStyle: 'line', pointStyleWidth: 18 } } }, scales: { y: { ticks: { callback: v => v.toLocaleString() }, border: { display: false } }, x: { grid: { display: false }, border: { color: PAL.grid }, ticks: { maxRotation: 0, autoSkipPadding: 14 } } } } });
    const m = {}, tot = mtdStores.reduce((t, x) => t + (+x.actual || 0), 0); mtdStores.forEach(x => { const b = brandOf(x.brand); m[b] = m[b] || { a: 0, t: 0 }; m[b].a += x.actual; m[b].t += x.target; }); const B = Object.keys(m);
    mk('sbDonut', { type: 'doughnut', data: { labels: B, datasets: [{ data: B.map(b => m[b].a), backgroundColor: B.map(b => BRAND_COL[b] || '#8A8F8C'), borderColor: '#FFFFFF', borderWidth: 2 }] }, options: { responsive: true, maintainAspectRatio: false, cutout: '62%', plugins: { legend: { position: 'right', labels: { color: PAL.ink } }, tooltip: { callbacks: { label: c => `${c.label} ${c.raw.toLocaleString()}천원 (${tot ? (c.raw / tot * 100).toFixed(1) : '-'}%)` } } } } });
    mk('sbRadar', { type: 'radar', data: { labels: B, datasets: [{ label: '달성률(%)', data: B.map(b => m[b].t ? Math.round(m[b].a / m[b].t * 100) : 0), borderColor: PAL.series, backgroundColor: PAL.radarFill, borderWidth: 2, pointBackgroundColor: '#FFFFFF', pointBorderColor: PAL.series, pointRadius: 3 }, { label: '목표 100%', data: B.map(() => 100), borderColor: PAL.target, backgroundColor: 'transparent', borderDash: [4, 3], borderWidth: 1.5, pointRadius: 0 }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom', labels: { usePointStyle: true, pointStyle: 'line', pointStyleWidth: 18 } } }, scales: { r: { min: 0, max: 120, ticks: { stepSize: 30, backdropColor: 'transparent', color: PAL.mute, font: { size: 10 } }, grid: { color: PAL.grid }, angleLines: { color: PAL.grid }, pointLabels: { color: PAL.ink, font: { size: 12, weight: '600' } } } } } });
  }
  window.SalesBoard = { html, draw };
})();
