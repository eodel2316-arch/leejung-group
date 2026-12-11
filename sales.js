// 전 매장 매출판 — 과장님 아티팩트 「F&B 종합상황판」의 매출 부분만 옮긴 것
// 자료 모양도 상황판과 같다: { updatedAt, daily:{result}, lunch:{result}, history:{days} }
// 디너 예약·선수금·일정·업무·메모는 넣지 않는다(과장님 11번 답).
(function () {
  'use strict';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = n => n == null || isNaN(n) ? '-' : Math.round(n).toLocaleString('ko-KR');
  const WD = ['일', '월', '화', '수', '목', '금', '토'];
  const dLabel = iso => { const d = new Date(iso + 'T00:00:00Z'); return `${d.getUTCMonth() + 1}/${d.getUTCDate()}(${WD[d.getUTCDay()]})`; };
  const todayKST = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const brandOf = b => b === '숙성육관' ? '해봉' : String(b).replace('/우탭', '');
  const BRAND_COL = { '해봉': '#33d6ff', '뚝심한우': '#c0784e', '대송참숯': '#ff5fa8', '유엔가든': '#22e0c0', '노란상소갈비': '#ffd34d' };
  const tileColor = p => p >= 100 ? '#22e0c0' : p >= 90 ? '#ffd34d' : p >= 70 ? '#ff9d3a' : '#ff5a6a';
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
      <div class="sb-kpis">${kpi.map(k => `<div class="sb-kpi"><div class="sb-kh ${k[0]}">${esc(k[1])}</div><div class="sb-kb"><span class="sb-kv">${k[2]}</span><span class="sb-ks">${k[3]}</span></div></div>`).join('')}</div>
      <div class="sb-p"><div class="sb-ph"><h3>매장 현황판</h3><span>${+d.date.slice(5, 7)}월 누계 달성률 순위 (${dLabel(from).replace(/\(.\)/, '')}~${dLabel(d.date).replace(/\(.\)/, '')})</span></div>
        <div class="sb-tiles">${tiles.map((x, i) => { const c = tileColor(x.p), mine = opt && opt.myKey === x.brand + '|' + x.name; return `<div class="sb-tile${mine ? ' mine' : ''}" style="--c:${c}"><span class="tb">${i + 1}위 · ${esc(brandOf(x.brand))}${mine ? ' · 우리 매장' : ''}</span><span class="tn">${esc(x.name)}</span><span class="tp">${Math.round(x.p)}%</span><span class="ta"><b>${fmt(x.ma)}</b> / ${fmt(x.mt)}</span></div>`; }).join('')}</div>
        <div class="sb-scale"><span><i style="background:#ff5a6a"></i>70% 미만</span><span><i style="background:#ff9d3a"></i>70~89</span><span><i style="background:#ffd34d"></i>90~99</span><span><i style="background:#22e0c0"></i>100% 이상</span><span class="r">누계 실적 / 목표</span></div></div>
      <div class="sb-p"><div class="sb-ph"><h3>매장별 매출</h3><div class="sb-tabs" role="group" aria-label="보기"><button type="button" data-sbv="daily" aria-pressed="true">전일 vs 목표</button><button type="button" data-sbv="lunch" aria-pressed="false"${L ? '' : ' disabled'}>오늘 런치</button></div></div>
        <div class="sb-cw" style="height:250px"><canvas id="sbStores"></canvas></div>
        <table class="sb-table" id="sbTable"></table></div>
      <div class="sb-p"><div class="sb-ph"><h3>일매출 추이</h3><span>최근 ${Math.min(14, Object.keys(H).length)}일</span></div><div class="sb-cw" style="height:160px"><canvas id="sbTrend"></canvas></div></div>
      <div class="sb-two">
        <div class="sb-p"><div class="sb-ph"><h3>브랜드별 매출 비중</h3><span>${dLabel(d.date)}</span></div><div class="sb-cw" style="height:190px"><canvas id="sbDonut"></canvas></div></div>
        <div class="sb-p"><div class="sb-ph"><h3>브랜드 달성률</h3><span>전일 실적 ÷ 목표</span></div><div class="sb-cw" style="height:210px"><canvas id="sbRadar"></canvas></div></div>
      </div>
    </section>`;
  }

  async function draw(root, s, opt) {
    if (!s || !s.daily || !s.daily.result) return;
    const view = { v: 'daily' };
    const table = () => {
      const r = view.v === 'lunch' ? s.lunch.result : s.daily.result, t = root.querySelector('#sbTable'); if (!t) return;
      t.innerHTML = view.v === 'lunch'
        ? `<thead><tr><th>매장</th><th>런치</th><th>육류</th><th>식사</th></tr></thead><tbody>${r.stores.map(x => `<tr${opt && opt.myKey && opt.myKey.split('|')[1] === x.name && brandOf(opt.myKey.split('|')[0]) === brandOf(x.brand) ? ' class="mine"' : ''}><td>${esc(brandOf(x.brand))} ${esc(x.name)}</td><td>${fmt(x.sales)}</td><td>${fmt(x.meat)}</td><td>${fmt(x.meal)}</td></tr>`).join('')}</tbody>`
        : `<thead><tr><th>매장</th><th>실적</th><th>목표</th><th>달성</th></tr></thead><tbody>${r.stores.map(x => `<tr${opt && opt.myKey === x.brand + '|' + x.name ? ' class="mine"' : ''}><td>${esc(brandOf(x.brand))} ${esc(x.name)}</td><td>${fmt(x.actual)}</td><td>${fmt(x.target)}</td><td class="${x.target && x.actual >= x.target ? 'up' : 'down'}">${x.target ? Math.round(x.actual / x.target * 100) + '%' : '-'}</td></tr>`).join('')}</tbody>`;
    };
    const stores = () => {
      root.querySelectorAll('[data-sbv]').forEach(b => b.setAttribute('aria-pressed', b.dataset.sbv === view.v));
      const r = view.v === 'lunch' ? s.lunch.result : s.daily.result;
      const labels = r.stores.map(x => (brandOf(x.brand) === '해봉' ? '해봉 ' : brandOf(x.brand).slice(0, 2) + ' ') + x.name.replace('점', ''));
      const ds = view.v === 'daily'
        ? [{ type: 'bar', label: '실적(천원)', data: r.stores.map(x => x.actual), backgroundColor: r.stores.map(x => x.actual >= x.target ? '#22e0c0' : '#33d6ff'), borderRadius: 3, maxBarThickness: 18 }, { type: 'line', label: '목표', data: r.stores.map(x => x.target), borderColor: '#ff9d3a', backgroundColor: '#ff9d3a', pointRadius: 3, borderWidth: 2, borderDash: [4, 3] }]
        : [{ label: '런치 매출(천원)', data: r.stores.map(x => x.sales), backgroundColor: '#ff5fa8', borderRadius: 3, maxBarThickness: 18 }];
      mk('sbStores', { type: 'bar', data: { labels, datasets: ds }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'top', align: 'end' } }, scales: { x: { ticks: { maxRotation: 60, minRotation: 45, font: { size: 10 } }, grid: { display: false } }, y: { beginAtZero: true, ticks: { callback: v => v.toLocaleString() } } } } });
      table();
    };
    root.querySelectorAll('[data-sbv]').forEach(b => b.onclick = () => { if (b.disabled) return; view.v = b.dataset.sbv; stores(); });
    table();
    const C = await loadChart(); if (!C || !root.isConnected) return;
    C.defaults.color = '#a9b9d6'; C.defaults.font.family = "'Apple SD Gothic Neo','Malgun Gothic',sans-serif"; C.defaults.font.size = 11; C.defaults.borderColor = 'rgba(150,180,230,.10)'; C.defaults.plugins.legend.labels.boxWidth = 10; C.defaults.plugins.legend.labels.boxHeight = 10;
    stores();
    const H = (s.history && s.history.days) || {}, k = Object.keys(H).sort().slice(-14);
    if (k.length) mk('sbTrend', { type: 'line', data: { labels: k.map(dLabel), datasets: [{ label: '실적', data: k.map(x => H[x].actual), borderColor: '#33d6ff', backgroundColor: 'rgba(51,214,255,.18)', fill: true, tension: .35, pointRadius: 3, pointBackgroundColor: '#fff' }, { label: '목표', data: k.map(x => H[x].target), borderColor: '#ff9d3a', borderDash: [5, 4], pointRadius: 0, fill: false }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'top', align: 'end' } }, scales: { y: { ticks: { callback: v => v.toLocaleString() } }, x: { grid: { display: false } } } } });
    const d = s.daily.result, m = {}; d.stores.forEach(x => { const b = brandOf(x.brand); m[b] = m[b] || { a: 0, t: 0 }; m[b].a += x.actual; m[b].t += x.target; }); const B = Object.keys(m);
    mk('sbDonut', { type: 'doughnut', data: { labels: B, datasets: [{ data: B.map(b => m[b].a), backgroundColor: B.map(b => BRAND_COL[b] || '#9b7bff'), borderColor: 'rgba(14,22,40,.95)', borderWidth: 2 }] }, options: { responsive: true, maintainAspectRatio: false, cutout: '62%', plugins: { legend: { position: 'right' }, tooltip: { callbacks: { label: c => `${c.label} ${c.raw.toLocaleString()}천원 (${(c.raw / d.totals.actual * 100).toFixed(1)}%)` } } } } });
    mk('sbRadar', { type: 'radar', data: { labels: B, datasets: [{ label: '달성률(%)', data: B.map(b => m[b].t ? Math.round(m[b].a / m[b].t * 100) : 0), borderColor: '#ff5fa8', backgroundColor: 'rgba(255,95,168,.25)', pointBackgroundColor: '#fff', pointRadius: 3 }, { label: '목표 100%', data: B.map(() => 100), borderColor: 'rgba(255,211,77,.8)', borderDash: [4, 3], backgroundColor: 'transparent', pointRadius: 0 }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } }, scales: { r: { min: 0, max: 120, ticks: { stepSize: 30, backdropColor: 'transparent', color: '#7f9bd0' }, grid: { color: 'rgba(150,200,255,.18)' }, angleLines: { color: 'rgba(150,200,255,.18)' }, pointLabels: { color: '#eaf3ff', font: { size: 11, weight: '600' } } } } } });
  }
  window.SalesBoard = { html, draw };
})();
