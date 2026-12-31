// 이정 그룹 앱 화면
(function () {
  'use strict';
  const CFG = window.APP_CONFIG, G = window.G, Lock = G.Lock, $app = document.getElementById('app');
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const LS = { get(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }, del(k) { try { localStorage.removeItem(k); } catch (e) {} } };
  const won = v => typeof v === 'number' ? Math.round(v).toLocaleString('ko-KR') : (v == null ? '' : String(v));
  const todayKST = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const JOBS = G.JOB_ORDER, SHIFTS = ['종일', '반일', '오전', '오후'];
  const HALL = ['점장', '부점장', '홀매니저', '홀스태프', '홀사원 (P.T)'];
  let toastT;
  function toast(m, long) { const t = document.getElementById('toast'); t.textContent = m; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, long ? 6000 : 2600); }

  // ---------- 상태 ----------
  const S = { ses: null, stores: CFG.STORES.map(s => ({ id: s[0], name: s[1], login: true })), home: null, people: null, reqs: null, pstore: '', showLeft: false, busy: false };
  const SAL = { open: false }; // 급여: 화면 기억에만(저장하지 않음)
  // 저장소 목록을 쓰되 매장 이름은 화면 설정(CFG.STORES)에 적힌 것으로 보여 줌
  const named = l => l.map(s => { const c = CFG.STORES.find(x => x[0] === s.id); return c ? Object.assign({}, s, { name: c[1] }) : s; });
  const storeName = id => { if (id === 'HQ') return '본사'; const s = S.stores.find(x => x.id === id); return s ? s.name : id; };
  const isHq = () => S.ses && S.ses.role === 'hq';
  const isHr = () => S.ses && S.ses.role === 'hr';  // 인사팀(12-29): 인사행정 + 급여 보기(전 매장). 급여 고치기·매출·실사·점검·스케줄 지우기는 안 됨 — 저장소에서도 막음
  const isAdm = () => isHq() || isHr();  // 인사행정에서 본사처럼 하는 계정
  const notStore = id => id === 'HQ' || id === 'ops' || id === 'hr';
  const isOps = () => S.ses && S.ses.role === 'ops';  // 운영팀(12-14): 매출판 + 급여 「매장별 합계」만

  // ---------- 세션 ----------
  function loadSes() { const s = LS.get('group.session') || (function () { try { return JSON.parse(sessionStorage.getItem('group.session') || 'null'); } catch (e) { return null; } })(); return s && s.exp > Date.now() ? s : null; }
  function saveSes(s, remember) { LS.del('group.session'); try { sessionStorage.removeItem('group.session'); } catch (e) {} if (s) { if (remember === false) sessionStorage.setItem('group.session', JSON.stringify(s)); else LS.set('group.session', s); } S.ses = s; }
  function logout() {
    closeSal(); saveSes(null); setTodo(0);
    // 같은 기기에서 다른 매장이 쓸 수 있으니 실사·점검 로그인도 함께 지움
    ['silsa.session', 'inspect.session', 'inspect.list', 'inspect.listOwner'].forEach(k => { LS.del(k); try { sessionStorage.removeItem(k); } catch (e) {} });
    S.home = S.people = S.reqs = null; location.hash = '#/'; render();
  }

  // ---------- 저장소 ----------
  async function api(action, body) {
    try { return await G.call(CFG.API_URL, Object.assign({ action, token: S.ses && S.ses.token }, body || {})); }
    catch (e) { if (e.code === 'AUTH') { toast(e.message, true); saveSes(null); setTimeout(render, 50); } throw e; }
  }
  const dev = () => (navigator.userAgent.match(/iPhone|Android|Windows|Mac OS X|iPad/) || ['기기'])[0];
  async function salApi(action, body) {
    try { return await G.call(CFG.SAL_URL, Object.assign({ action, token: S.ses && S.ses.token, sal: SAL.sal, dev: dev() }, body || {})); }
    catch (e) { if (e.code === 'SAL') { closeSal(); toast(e.message, true); setTimeout(render, 50); } if (e.code === 'AUTH') { saveSes(null); setTimeout(render, 50); } throw e; }
  }

  // 실사·점검 앱에도 같은 비밀번호로 로그인해 둔다(세 앱 화면이 같은 주소 아래라 저장 공간을 같이 씀)
  async function bridgeLogin(storeId, pw, remember) {
    if (!CFG.BRIDGE_LOGIN || storeId === 'ops' || storeId === 'hr') return;
    const st = S.stores.find(x => x.id === storeId) || {}, put = (k, v) => { if (remember === false) sessionStorage.setItem(k, JSON.stringify(v)); else LS.set(k, v); };
    const sid = storeId === 'HQ' ? 'HQ' : st.silsa || storeId, iid = storeId === 'HQ' ? 'HQ' : st.inspect || storeId;
    const jobs = [], why = {};
    const bad = k => e => { why[k] = (e && e.message) || '연결 실패'; };
    if (CFG.SILSA_API) jobs.push(G.call(CFG.SILSA_API, { action: 'login', storeId: sid, pw, remember }, 30000).then(o => { if (!o || !o.token) throw new Error('실사 로그인 답을 읽지 못했습니다.'); put('silsa.session', { role: o.role, storeId: o.storeId, name: o.name, stores: o.stores, token: o.token, exp: Date.now() + (o.days || 1) * 864e5 }); }).catch(bad('silsa')));
    if (CFG.INSPECT_API) jobs.push(G.call(CFG.INSPECT_API, { action: 'login', storeId: iid, pw, remember }, 30000).then(o => { if (!o || !o.token) throw new Error('점검 로그인 답을 읽지 못했습니다.'); put('inspect.session', { role: o.role, storeId: o.storeId, token: o.token, exp: Date.now() + (o.days || 1) * 864e5 - 60e3 }); }).catch(bad('inspect')));
    await Promise.all(jobs);
    S.bridgeWhy = why;  // 안 된 이유(화면에 짧게 보여 줌, 비밀번호는 담지 않음)
  }

  // ---------- 화면 틀 ----------
  const bar = (title, sub, back) => `<header class="bar">${back ? `<a class="bar-back" href="${back}" aria-label="뒤로"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 18l-6-6 6-6"/></svg></a>` : '<img class="bar-mark" src="icons/mark-l.png" alt="">'}<div class="bar-t"><b>${esc(title)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</div>${bellHtml()}${S.ses ? '<button class="bar-out" data-act="logout">로그아웃</button>' : ''}</header>`;
  // ---------- 본사 알림(12-29 과장님): 본사가 확인해 줘야 하는 것(입사·퇴사·휴직·복직 등록)이 있으면 오른쪽 위에 건수, 누르면 확인하는 곳으로 ----------
  const TODO = { n: 0, at: 0, seq: 0 };
  const bellIn = () => TODO.n && isHq() ? `<button class="bar-bell" data-act="bell" aria-label="본사 확인 기다리는 등록 ${TODO.n}건 보기"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7 2.5 7h-17S6 15 6 9M10 20a2.2 2.2 0 0 0 4 0"/></svg><i>${TODO.n > 99 ? '99+' : TODO.n}</i></button>` : '';
  function bellHtml() { return `<span class="bell-w">${bellIn()}</span>`; }
  function setTodo(n) { n = +n || 0; TODO.at = Date.now(); TODO.seq++; if (n === TODO.n) return; TODO.n = n; document.querySelectorAll('.bell-w').forEach(e => { e.innerHTML = bellIn(); }); }
  async function todoTick(force) {
    if (!isHq() || (!force && (document.visibilityState !== 'visible' || Date.now() - TODO.at < 20e3))) return;
    TODO.at = Date.now(); const me = S.ses, q = ++TODO.seq;
    try { const o = await G.call(CFG.API_URL, { action: 'todo', token: me.token }); if (S.ses === me && q === TODO.seq) setTodo(o.pending); } catch (e) {}  // 알림은 못 읽어도 화면은 그대로
  }
  setInterval(todoTick, 60e3); document.addEventListener('visibilitychange', () => todoTick()); window.addEventListener('hashchange', () => todoTick());
  function goPend() { S.goPend = true; S.pstore = ''; S.showLeft = false; S.people = S.reqs = null; if (route().p === 'people') renderPeople(); else location.hash = '#/people'; }
  function route() { const h = location.hash.replace(/^#\/?/, ''); const [p, a] = h.split('/'); return { p: p || 'home', a: a ? decodeURIComponent(a) : '' }; }
  window.addEventListener('hashchange', render);

  // ---------- 맨 위로(TOP) 단추(12-21 과장님) ----------
  // 화면을 조금 내리면 오른쪽 아래에 나타남. 실사·점검은 안쪽 화면(iframe)이 따로 움직이므로 열려 있는 쪽을 올린다.
  // 안쪽에 확인 창·사진 크게 보기·인쇄 화면이 떠 있으면 숨기고, 실사 아래 고정 줄(.foot)이 있으면 그 위로 올려 둔다.
  const $top = document.createElement('button'); $top.type = 'button'; $top.className = 'to-top'; $top.hidden = true; $top.setAttribute('aria-label', '맨 위로');
  $top.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 14l6-6 6 6"/></svg><span>TOP</span>';
  document.body.appendChild($top);
  function topWin() { const r = route(), e = r.p === 'go' && EMB[r.a]; if (!e || e.wrap.hidden) return window; const d = embDoc(e); return d && d.defaultView; }
  function topSync() {
    const w = topWin(), d = w && w.document, inner = w && w !== window; let show = !!(S.ses && w && d.body && w.scrollY > 300), up = 0;
    const act = show && d.activeElement; if (act && (act.tagName === 'TEXTAREA' || (act.tagName === 'INPUT' && !/^(checkbox|radio|button|file)$/.test(act.type)))) show = false;  // 글자·수량을 넣는 동안은 칸을 가리지 않게 숨김
    if (show && inner) {
      if (d.querySelector('.veil, .sheet-pop, .zoom, body.printing')) show = false;
      const f = d.querySelector('.foot'); if (f && w.getComputedStyle(f).position === 'fixed') up = f.getBoundingClientRect().height;
    }
    $top.style.setProperty('--up', Math.round(up) + 'px'); $top.hidden = !show;
  }
  $top.onclick = () => { const w = topWin(); if (w) w.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); };
  function topWatch(w) { w.addEventListener('scroll', topSync, { passive: true }); ['focusin', 'focusout'].forEach(n => w.document.addEventListener(n, () => setTimeout(topSync, 60))); }
  topWatch(window);

  // ---------- 실사·점검을 그룹 앱 안에서 열기 ----------
  // 다른 주소로 넘어가면 아이폰 홈 화면 앱이 브라우저 창(주소줄·사파리 단추)으로 열고 저장 공간도 달라 로그인을 또 묻는다.
  // 그래서 같은 주소 아래 두 앱을 그룹 앱 화면 안(iframe)에 띄운다: 로그인 정보(localStorage·sessionStorage)를 같이 쓰고,
  // 앱 범위(scope) 안이라 홈 화면 아이콘을 다시 추가하지 않아도 된다. 두 앱의 머리줄은 숨기고 제목·저장 상태만 그룹 앱 머리줄로 옮긴다.
  // 뒤로 가도 화면을 닫지 않고 숨겨 둔다(입력하던 수량·점검이 날아가지 않게, 다시 열 때 바로 뜨게). 그룹 앱 로그아웃 때 닫는다.
  const EMB = {}, EMB_DEF = { silsa: { t: '월말 실사', url: () => CFG.SILSA_PAGE }, inspect: { t: '매장 점검', url: () => CFG.INSPECT_PAGE } };
  // 안쪽 머리줄은 숨기고(제목·저장 상태는 그룹 머리줄로), 안쪽 로그아웃 단추도 숨김(로그아웃은 그룹 앱에서 — 안에서 하면 비밀번호를 또 묻게 됨)
  // --bar-h(실사 앱이 고정 줄을 놓는 머리줄 높이)는 0으로: 머리줄을 숨겼는데 58px 를 그대로 비워 PC·노트북에서 품목 찾기·전체 품목·인쇄 줄이 요약 칸 밑에 가려졌다(12-29 시청점)
  const EMB_CSS = ':root{--bar-h:0px!important}header.bar{position:absolute!important;left:-9999px!important;top:-9999px!important;visibility:hidden!important}[data-act="logout"]{display:none!important}.account{display:none!important}body::after{content:"";display:block;height:40px}@media print{body::after{display:none}}';  // .account = 점검 첫 화면 「지금 로그인·자동 로그인·로그아웃」 칸, body::after = 맨 아래에서 TOP 단추가 마지막 줄을 가리지 않게 둔 여백
  function embDoc(e) { try { return e.frame.contentDocument; } catch (x) { return null; } }
  function embSync(k) {
    const e = EMB[k], d = e && embDoc(e); if (!d) return;
    const hb = d.querySelector('header.bar'), q = s => { const x = hb && hb.querySelector(s); return x ? x.textContent.trim() : ''; };
    e.t.textContent = q('.bar-t b') || EMB_DEF[k].t; e.s.textContent = q('.bar-t small'); e.r.textContent = q('.bar-save');
  }
  // 안쪽 앱이 자기 로그인 화면(main.login)을 띄우려 하면(연결 로그인이 없거나 끝났거나 비밀번호 표식이 바뀐 경우)
  // 그 화면 대신 그룹 앱 로그인을 한 번 다시 묻는다 → 다시 로그인하면 실사·점검도 함께 다시 연결되고 보던 화면으로 돌아간다.
  // 다시 로그인했는데도 또 그러면(그 앱 비밀번호가 다른 경우 등) 되풀이하지 않고 안쪽 로그인 화면을 그대로 보여 준다.
  const RELOG = {}, REB = {};
  // 실사·점검 로그인이 살아 있고, 그룹 앱에 로그인한 매장(본사면 본사)과 같은 매장 것인지
  function embSesOk(k) {
    const key = k + '.session', v = LS.get(key) || (function () { try { return JSON.parse(sessionStorage.getItem(key) || 'null'); } catch (e) { return null; } })();
    if (!(v && v.token && v.exp > Date.now())) return false;
    if (!S.ses) return true;
    if (isHq()) return v.role === 'hq';
    const st = S.stores.find(x => x.id === S.ses.storeId) || {}, want = (k === 'silsa' ? st.silsa : st.inspect) || S.ses.storeId;
    return v.role !== 'hq' && String(v.storeId) === String(want);
  }
  // 비밀번호를 묻지 않고 다시 연결: 로그인된 그룹 앱이 저장소에서 지금 매장 비밀번호를 받아 두 앱에 다시 로그인(12-14)
  // 한 번 해 봐도 안 되면(그 앱 비밀번호만 다른 경우 등) 예전처럼 그룹 로그인을 한 번 묻는다.
  async function rebridge(k) {
    if (REB[k] && Date.now() - REB[k] < 60e3) return embSesOk(k);  // 1분 안에 되풀이하지 않음
    REB[k] = Date.now();
    try { const o = await api('bridgePw'); await bridgeLogin(isHq() ? 'HQ' : S.ses.storeId, o.pw, LS.get('group.remember') !== false); }
    catch (e) { S.bridgeWhy = Object.assign({}, S.bridgeWhy, { [k]: e.message }); return false; }
    return embSesOk(k);
  }
  // 연결이 안 되면 그룹 앱을 로그아웃시키지 않는다(12-14 과장님 「비밀번호 또 치게 하지 말고 한 앱으로」) → 이유와 「다시 연결」 단추만
  function embNeedLogin(k) {
    const e = EMB[k]; if (e) { e.wrap.hidden = true; }
    $app.hidden = false;
    const why = S.bridgeWhy && S.bridgeWhy[k];
    $app.innerHTML = bar(EMB_DEF[k].t, '연결 안 됨', '#/') + `<main class="page"><section class="card"><h2 class="h2 top">${esc(EMB_DEF[k].t)}에 연결하지 못했습니다</h2>
      <p>비밀번호를 다시 넣을 필요는 없습니다. 인터넷 연결을 확인하고 「다시 연결」을 눌러 주세요.</p>${why ? `<p class="hint">이유: ${esc(why)}</p>` : ''}
      <p><button class="btn" type="button" id="embRetry">다시 연결</button></p></section></main>`;
    document.getElementById('embRetry').onclick = () => { REB[k] = 0; if (EMB[k]) { if (EMB[k].mo) EMB[k].mo.disconnect(); EMB[k].wrap.remove(); delete EMB[k]; } renderEmbed(k); };
    return true;
  }
  function embCheck(k) {
    const e = EMB[k], d = e && embDoc(e); if (!(d && d.querySelector('main.login') && !e.wrap.hidden) || e.fixing) return;
    // 안쪽 앱이 자기 로그인 화면을 띄우면: 먼저 비밀번호 없이 다시 연결해 보고, 되면 그 앱을 새로 띄움
    e.fixing = true; d.documentElement.style.visibility = 'hidden';
    rebridge(k).then(ok => {
      if (!EMB[k] || EMB[k] !== e) return;
      if (ok && !e.reloaded) { e.fixing = false; e.reloaded = true; try { e.frame.contentWindow.location.reload(); } catch (x) { e.frame.src = EMB_DEF[k].url(); } }
      else { e.fixing = false; embNeedLogin(k); }
    });
  }
  function embHook(k) {
    const e = EMB[k], d = embDoc(e); if (!d || !d.documentElement) return;
    if (!d.getElementById('grpEmbed')) { const st = d.createElement('style'); st.id = 'grpEmbed'; st.textContent = EMB_CSS; (d.head || d.documentElement).appendChild(st); }
    if (e.mo) e.mo.disconnect();
    let tick = 0; e.mo = new MutationObserver(() => { if (!tick) tick = requestAnimationFrame(() => { tick = 0; embSync(k); embCheck(k); topSync(); }); });
    e.mo.observe(d.documentElement, { childList: true, subtree: true, characterData: true });
    topWatch(d.defaultView);
    embSync(k); embCheck(k); topSync();
  }
  function embBack(k) {
    const e = EMB[k], d = e && embDoc(e), b = d && d.querySelector('header.bar .bar-back');
    if (b && d.defaultView.getComputedStyle(b).display !== 'none') { b.click(); return; }  // 실사·점검 안쪽 화면이면 그 앱 안에서 한 단계 뒤로
    location.hash = '#/';
  }
  function embHideAll() { Object.keys(EMB).forEach(k => { EMB[k].wrap.hidden = true; }); $app.hidden = false; }
  function embClear() { Object.keys(EMB).forEach(k => { const e = EMB[k]; if (e.mo) e.mo.disconnect(); e.wrap.remove(); delete EMB[k]; }); $app.hidden = false; }
  function renderEmbed(k) {
    if (!EMB[k] && !embSesOk(k)) {
      if (!REB[k] || Date.now() - REB[k] >= 60e3) {
        embHideAll();
        $app.innerHTML = bar(EMB_DEF[k].t, '연결 중', '#/') + '<main class="page"><div class="loading">' + esc(EMB_DEF[k].t) + ' 연결 중…</div></main>';
        rebridge(k).then(() => { if (route().p === 'go' && route().a === k && S.ses) renderEmbed(k); });
        return;
      }
      if (embNeedLogin(k)) return;
    }
    if (!EMB[k]) {
      const w = document.createElement('div'); w.className = 'emb'; w.hidden = true;
      w.innerHTML = `<header class="bar"><button class="bar-back" type="button" aria-label="뒤로"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 18l-6-6 6-6"/></svg></button><div class="bar-t"><b></b><small></small></div><span class="bar-save"></span>${bellHtml()}</header><iframe class="emb-f" title="${esc(EMB_DEF[k].t)}"></iframe>`;
      document.body.appendChild(w);
      const e = EMB[k] = { wrap: w, frame: w.querySelector('iframe'), t: w.querySelector('.bar-t b'), s: w.querySelector('.bar-t small'), r: w.querySelector('.bar-save') };
      e.t.textContent = EMB_DEF[k].t;
      w.querySelector('.bar-back').onclick = () => embBack(k);
      e.frame.addEventListener('load', () => embHook(k));
      e.frame.src = EMB_DEF[k].url();
    }
    Object.keys(EMB).forEach(x => { EMB[x].wrap.hidden = x !== k; });
    $app.hidden = true; window.scrollTo(0, 0); topSync();
  }

  function render() {
    requestAnimationFrame(topSync);
    if (!S.ses) { SC.ed = null; LV = null; closeSign(); embClear(); return renderLogin(); }
    const r = route();
    if (r.p === 'go' && EMB_DEF[r.a] && !isOps() && !isHr()) return renderEmbed(r.a);
    embHideAll();
    if (isOps() && r.p !== 'pay') return renderHome();
    if (isHr() && r.p === 'go') return renderHome();
    closeSign(); if (SC.ed && !schDirty()) SC.ed = null;
    if (r.p !== 'sched') { if (SC.ed) toast('저장하지 않은 스케줄 고침이 남아 있습니다. 근무 스케줄로 돌아가 저장해 주세요.', true); SC.up = null; SC.list = null; SC.cur = {}; SC.lv = null; SC.ym = ''; SC.week = -1; }  // 나갔다 다시 열면 새로 읽음
    if (r.p === 'leave' && isAdm()) return renderLeave();
    if (LV && lvEdits().length) toast('저장하지 않은 잔여연차 기준이 남아 있습니다. 「잔여연차 기준」으로 돌아가 저장해 주세요.', true);
    if (r.p === 'people') return renderPeople();
    if (r.p === 'sched') return renderSched(r.a);
    if (r.p === 'p') return renderPerson(r.a);
    if (r.p === 'join') return renderJoin();
    if (r.p === 'pay') return renderPay();
    if (r.p === 'acct' && isHq()) return renderAcct();
    return renderHome();
  }

  // ---------- 로그인 ----------
  function renderLogin() {
    const last = LS.get('group.lastStore') || '', keep = LS.get('group.remember') !== false;
    $app.innerHTML = `<div class="login">
      <img class="login-logo" src="icons/logo-h.png" alt="이정 그룹">
      <h1>이정 그룹 앱</h1><p class="login-sub">월말 실사 · 점검 · 인원 · 급여 · 매출</p>
      <form id="lgForm" class="sheet">
        <label class="fl">매장<select id="lgStore" required><option value="">매장을 고르세요</option>${S.stores.filter(s => s.login !== false && s.id !== 'HQ').map(s => `<option value="${esc(s.id)}"${s.id === last ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}<option value="HQ"${last === 'HQ' ? ' selected' : ''}>본사(운영지원팀)</option></select></label>
        <label class="fl">비밀번호<input id="lgPw" type="password" inputmode="numeric" autocomplete="current-password" required></label>
        <label class="chk"><input id="lgKeep" type="checkbox"${keep ? ' checked' : ''}> 이 기기에서 로그인 유지(180일)</label>
        ${S.relogMsg ? `<p class="relog" role="status">${esc(S.relogMsg)}</p>` : ''}<p id="lgErr" class="err" role="alert"></p>
        <button id="lgBtn" class="btn pri" type="submit">들어가기</button>
      </form>
      <p class="hint">같은 비밀번호로 월말 실사·점검 앱에도 함께 들어갑니다.</p></div>`;
    if (!S.listAsked) { S.listAsked = true; G.call(CFG.API_URL, { action: 'storeList' }, 20000).then(o => { if (o && o.stores) { S.stores = named(o.stores); LS.set('group.stores', o.stores); if (!S.ses && document.getElementById('lgStore') && !document.getElementById('lgPw').value) renderLogin(); } }).catch(() => {}); }
    document.getElementById('lgForm').onsubmit = async e => {
      e.preventDefault();
      const sid = document.getElementById('lgStore').value, pw = document.getElementById('lgPw').value, keep = document.getElementById('lgKeep').checked, er = document.getElementById('lgErr'), b = document.getElementById('lgBtn');
      if (!sid) { er.textContent = '매장을 고르세요.'; return; }
      b.disabled = true; b.textContent = '확인 중…'; er.textContent = '';
      try {
        const o = await G.call(CFG.API_URL, { action: 'login', storeId: sid, pw, remember: keep });
        if (o.stores) { S.stores = named(o.stores); LS.set('group.stores', o.stores); }
        LS.set('group.lastStore', sid); LS.set('group.remember', keep);
        setTodo(0); saveSes({ role: o.role, storeId: o.storeId, name: o.name, token: o.token, exp: Date.now() + o.days * 864e5 - 60e3 }, keep);
        b.textContent = '실사·점검 앱 연결 중…';
        await bridgeLogin(sid, pw, keep);
        const after = S.after || '#/'; S.after = null; S.relogMsg = null;
        location.hash = after; render();
      } catch (err) { er.textContent = err.message; b.disabled = false; b.textContent = '들어가기'; }
    };
  }

  // ---------- 메인 ----------
  const ddayTxt = left => left == null ? '미등록' : left > 0 ? 'D-' + left : left === 0 ? 'D-day' : 'D+' + (-left);
  async function renderHome() {
    const hq = isAdm(), me = hq ? null : S.stores.find(x => x.id === S.ses.storeId);
    const draw = () => {
      const h = S.home, certs = h ? h.certs : [];
      const soon = certs.filter(c => c.left != null), none = certs.filter(c => c.left == null);
      $app.innerHTML = bar(CFG.STORES.some(x => x[0] === S.ses.storeId) ? storeName(S.ses.storeId) : S.ses.name || storeName(S.ses.storeId), isHr() ? '인사행정 · 급여' : hq ? '본사 · 전 매장' : '이정 그룹') + `<main class="page">
        ${soon.length ? `<section class="alert" aria-label="보건증 만료 임박·재등록"><h2>보건증 ${soon.some(c => c.due && c.dueLeft <= 0) ? '재등록 · ' : ''}만료 임박</h2>${soon.map(c => { const re = c.due && c.dueLeft <= 0; return `<a class="al-row${c.left < 0 || re ? ' over' : ''}" href="#/p/${encodeURIComponent(c.pid)}"><b class="dd">${re ? '재등록' : ddayTxt(c.left)}</b><span>${hq ? esc(storeName(c.storeId)) + ' · ' : ''}${esc(c.name)}</span><small>${re ? `발급예정 ${esc(c.due)} 지남 · 보건증 사진 다시 올리기` : '만료 ' + esc(c.exp)}</small></a>`; }).join('')}<p class="al-foot">새 검진일을 넣으면 사라집니다.</p></section>` : ''}
        ${none.length ? `<a class="note" href="#/people">보건증 검진일이 없는 직원 ${none.length}명 — 인사행정에서 넣어 주세요</a>` : ''}
        ${h && h.pending ? `<a class="note gold" href="#/people">${hq ? '확인 기다리는 입사·퇴사·휴직' : '본사 확인 기다리는 등록'} ${h.pending}건</a>` : ''}
        ${isHr() ? '<nav class="tiles"><a class="tile" href="#/people"><b>인사행정</b><small>직원 · 근무 스케줄 · 보건증</small></a><a class="tile lock" href="#/pay"><b>급여</b><small>전 매장 · 급여 비밀번호</small></a></nav>' : isOps() ? '<nav class="tiles"><a class="tile lock" href="#/pay"><b>급여 합계</b><small>매장별 인건비 · 인원 · 계획 · 전월</small></a></nav>' : `<nav class="tiles">
          <a class="tile" href="#/go/silsa"><b>월말 실사</b><small>수량 입력 · 실사표 인쇄</small></a>
          <a class="tile" href="#/go/inspect"><b>매장 점검</b><small>무드 · 육부 · 주방</small></a>
          <a class="tile" href="#/people"><b>인사행정</b><small>직원 · 보건증 · 근무 스케줄</small></a>
          <a class="tile lock" href="#/pay"><b>급여</b><small>급여 비밀번호 필요</small></a>
        </nav>`}
        ${isHq() ? '<a class="acct-link" href="#/acct">인사팀 · 운영팀 로그인 비밀번호 정하기</a>' : ''}
        ${isHr() ? '' : `<div id="sales">${h ? SalesBoard.html(h.sales, { myKey: me && me.salesKey }) : '<div class="loading">불러오는 중…</div>'}</div>`}
      </main>`;
      if (h && !isHr()) SalesBoard.draw(document.getElementById('sales'), h.sales, { myKey: me && me.salesKey });
    };
    draw();
    try { S.home = await api('home'); if (isHq()) setTodo(S.home.pending); if (route().p === 'home' && S.ses) draw(); } catch (e) { if (S.ses) { const el = document.getElementById('sales'); if (el) el.innerHTML = `<p class="err">${esc(e.message)}</p>`; else toast(e.message, true); } }
  }

  // ---------- 계정 비밀번호(12-29 과장님): 본사가 인사팀·운영팀 로그인 비밀번호를 정함 → 정하면 바로 로그인 목록에 나옴 ----------
  const ACCT_T = { hr: '인사행정과 전 매장 급여 보기', ops: '매출과 매장별 급여 합계' };
  async function renderAcct(pick, msg) {
    const here = () => S.ses && route().p === 'acct';
    $app.innerHTML = bar('계정 비밀번호', '로그인할 때 쓰는 비밀번호', '#/') + '<main class="page"><div class="loading">불러오는 중…</div></main>';
    let o; try { o = await api('acctList'); } catch (e) { if (here()) $app.querySelector('.page').innerHTML = `<p class="err">${esc(e.message)}</p>`; return; }
    if (!here()) return;
    const cur = o.list.find(x => x.id === pick);
    $app.querySelector('.page').innerHTML = `${msg ? `<p class="note gold" role="status">${esc(msg)}</p>` : ''}
      <div class="sheet list">${o.list.map(x => `<div class="row acct"><div class="r-main"><b>${esc(x.name)}</b><small>${esc(ACCT_T[x.id] || '')}</small><small class="${x.set ? '' : 'err'}">${x.set ? '로그인 비밀번호 있음' + (x.at ? ' · ' + esc(x.at.slice(0, 16)) + ' ' + esc(x.by) : '') : '로그인 비밀번호 없음 — 로그인 목록에 안 나옴'}</small></div><button class="btn sm${x.set ? '' : ' pri'}" data-act="acctPick" data-id="${esc(x.id)}">${x.set ? '바꾸기' : '정하기'}</button></div>`).join('')}</div>
      ${cur ? `<form class="sheet form" id="acF"><h2 class="h2 top">${esc(cur.name)} 로그인 비밀번호</h2>
        <label class="fl">새 비밀번호 <small>숫자 6~12자리</small><input id="ac1" type="password" inputmode="numeric" autocomplete="new-password" maxlength="12" required></label>
        <label class="fl">한 번 더<input id="ac2" type="password" inputmode="numeric" autocomplete="new-password" maxlength="12" required></label>
        <label class="fl">정하는 사람<input id="acBy" value="${esc(byName())}" maxlength="20" required></label>
        <label class="fl">본사 로그인 비밀번호 <small>확인용</small><input id="acHq" type="password" inputmode="numeric" autocomplete="off" required></label>
        ${cur.set ? '<p class="hint">바꾸면 이 계정으로 로그인해 둔 기기는 모두 다시 로그인해야 합니다.</p>' : ''}
        <button class="btn pri" type="submit">저장</button></form>` : ''}
      <p class="hint">급여를 열 때 쓰는 비밀번호는 따로입니다. <a class="lk" href="#/pay">급여</a>의 「급여 비밀번호 관리」에서 정합니다.</p>`;
    const f = document.getElementById('acF'); if (!f) return;
    f.scrollIntoView({ block: 'nearest' });
    f.onsubmit = async e => {
      e.preventDefault(); const v = id => document.getElementById(id).value, by = needBy(document.getElementById('acBy')); if (!by) return;
      if (!/^[1-9]\d{5,11}$/.test(v('ac1'))) return toast('숫자 6~12자리로 정해 주세요(0으로 시작하지 않게).');
      if (v('ac1') !== v('ac2')) return toast('두 번 넣은 비밀번호가 다릅니다.');
      const btn = f.querySelector('[type=submit]'); btn.disabled = true; btn.textContent = '저장 중…';
      try {
        const r = await api('setLoginPw', { target: cur.id, pw: v('ac1'), hqPw: v('acHq'), by });
        if (r.stores) { S.stores = named(r.stores); LS.set('group.stores', r.stores); }
        document.getElementById('toast').hidden = true;  // 앞서 틀렸을 때 뜬 안내가 저장 안내와 같이 보이지 않게
        if (here()) renderAcct('', `${cur.name} 로그인 비밀번호를 저장했습니다. 이제 로그인 화면의 매장 목록에서 「${cur.name}」을 고를 수 있습니다.`);
      } catch (err) { toast(err.message, true); btn.disabled = false; btn.textContent = '저장'; }
    };
  }

  // ---------- 인사행정(12-29 과장님: 「인원현황」 이름을 바꿈) — 직원 ----------
  const dLeft = d => Math.round((new Date(d + 'T00:00:00Z') - new Date(todayKST() + 'T00:00:00Z')) / 864e5);
  const certInfo = c => { if (!c) return { left: null, exp: '' }; const d = new Date(c + 'T00:00:00Z'); d.setUTCFullYear(d.getUTCFullYear() + 1); return { exp: d.toISOString().slice(0, 10), left: Math.round((d - new Date(todayKST() + 'T00:00:00Z')) / 864e5) }; };
  // 이미 끝났거나 곧 끝나는 보건증 안내(12-19): 재발급본은 인쇄일만 새 날짜라 매장이 갱신된 줄 알기 쉬움 → 검진일로 계산한 유효기간을 알려 줌
  const certWarn = d => { const c = certInfo(d); if (c.left == null || c.left > 30 || c.left < -3650) return null; // 연도를 치는 중(0002년 등)이면 조용히
    return c.left < 0 ? { over: true, t: `유효기간이 ${c.exp}로 끝난 보건증입니다. 재발급이 아니라 보건소에서 새로 검진받아야 합니다.` } : { over: false, t: `유효기간이 ${c.exp}까지입니다(${c.left ? c.left + '일 남음' : '오늘 끝남'}). 재발급이 아니라 보건소에서 새로 검진받아야 합니다.` }; };
  const certWarnLive = (inId, outId) => { const i = document.getElementById(inId), o = document.getElementById(outId), f = () => { const w = certWarn(i.value); o.hidden = !w; o.textContent = w ? w.t : ''; o.className = 'note ' + (w && w.over ? 'red' : 'gold'); }; i.addEventListener('input', f); i.addEventListener('change', f); f(); };
  const stBadge = p => p.state === '재직' ? '' : `<span class="badge ${p.state === '휴직' ? 'b-abs' : p.state === '퇴사' ? 'b-out' : 'b-wait'}">${esc(p.state)}</span>`;
  const KIND = { join: '입사', leave: '퇴사', absence: '휴직', back: '복직' };
  async function loadPeople(force) {
    if (S.people && !force) return;
    const o = await api('people', { storeId: isAdm() ? (S.pstore || '') : '' });
    S.people = o.people; S.reqs = o.reqs;
  }
  function reqText(r) { const b = r.body || {}; return r.kind === 'join' ? `${b.name} · ${b.job} · ${b.shift} · 입사 ${b.join}` : r.kind === 'leave' ? `퇴사일 ${b.date}${b.reason ? ' · ' + b.reason : ''}` : r.kind === 'absence' ? `휴직 ${b.from} ~ ${b.to}${b.reason ? ' · ' + b.reason : ''}` : `복직 ${b.date || ''}`; }
  async function renderPeople() {
    const hq = isAdm();
    const draw = () => {
      const list = (S.people || []).filter(p => S.showLeft ? p.state === '퇴사' : p.state !== '퇴사');
      const pend = (S.reqs || []).filter(r => r.state === '대기');
      const pname = pid => { const p = (S.people || []).find(x => x.id === pid); return p ? p.name : ''; };
      const groups = {}; list.forEach(p => { const k = hq && !S.pstore ? p.storeId : (JOBS.indexOf(p.job) >= 0 ? p.job : '기타'); (groups[k] = groups[k] || []).push(p); });
      const keys = hq && !S.pstore ? S.stores.map(s => s.id).filter(k => groups[k]) : JOBS.concat(['기타']).filter(k => groups[k]);
      const cnt = (S.people || []).filter(p => p.state === '재직').length, abs = (S.people || []).filter(p => p.state === '휴직').length;
      $app.innerHTML = bar('인사행정', hq ? (S.pstore ? storeName(S.pstore) : '전 매장') : storeName(S.ses.storeId), '#/') + `<main class="page">${hrSeg('people')}
        ${hq ? `<label class="fl inline">매장<select id="pStore"><option value="">전 매장</option>${S.stores.filter(s => !notStore(s.id)).map(s => `<option value="${esc(s.id)}"${S.pstore === s.id ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>` : ''}
        <div class="sum"><span>재직 <b>${cnt}</b>명</span>${abs ? `<span>휴직 <b>${abs}</b>명</span>` : ''}<span class="sp"></span>${hq ? '<button class="btn sm" data-act="printPeople">엑셀 양식으로 인쇄</button>' : ''}<a class="btn sm pri" href="#/join">입사 등록</a></div>
        ${pend.length ? `<section class="sheet pend${S.goPend ? ' hit' : ''}"><h2>${hq ? '확인 기다리는 등록' : '본사 확인 기다리는 등록'} <small>${pend.length}건</small></h2>${pend.map(r => `<div class="pr"><div><b>${esc(KIND[r.kind] || r.kind)}</b> ${hq ? esc(storeName(r.storeId)) + ' · ' : ''}${esc(r.kind === 'join' ? '' : pname(r.pid) + ' · ')}${esc(reqText(r))}<small>${esc(r.by)} · ${esc(r.at)}</small></div>${hq ? `<div class="pr-b"><button class="btn sm pri" data-act="ok" data-id="${esc(r.id)}">확인</button><button class="btn sm" data-act="no" data-id="${esc(r.id)}">반려</button></div>` : '<span class="badge b-wait">대기</span>'}</div>`).join('')}</section>` : ''}
        <div class="seg" role="group"><button data-act="tab" data-v="0" aria-pressed="${!S.showLeft}">재직·휴직</button><button data-act="tab" data-v="1" aria-pressed="${S.showLeft}">퇴사자</button></div>
        ${S.people ? (keys.length ? keys.map(k => `<h3 class="grp">${esc(hq && !S.pstore ? storeName(k) : k)} <small>${groups[k].length}</small></h3><div class="sheet list">${groups[k].map(p => { const c = certInfo(p.cert); return `<a class="row" href="#/p/${encodeURIComponent(p.id)}"><div class="r-main"><b>${esc(p.name)}</b>${stBadge(p)}${p.miss ? '<span class="badge b-out">엑셀에 없음</span>' : ''}<small>${esc(hq && !S.pstore ? p.job + ' · ' : '')}${esc(p.shift)} · 입사 ${esc(p.join || '-')}${p.state === '퇴사' && p.leave ? ' · 퇴사 ' + esc(p.leave) : ''}</small></div>${p.due ? `<span class="cert ${dLeft(p.due) <= 0 ? 'over' : 'soon'}">${dLeft(p.due) <= 0 ? '보건증 재등록' : '접수증 · 발급 ' + esc(p.due.slice(5))}</span>` : `<span class="cert ${c.left == null ? 'none' : c.left < 0 ? 'over' : c.left <= 30 ? 'soon' : ''}">${c.left == null ? '보건증 없음' : c.left <= 30 ? '보건증 ' + ddayTxt(c.left) : '보건증 ~' + esc(c.exp.slice(2))}</span>`}</a>`; }).join('')}</div>`).join('') : '<p class="empty">사람이 없습니다.</p>') : '<div class="loading">불러오는 중…</div>'}
      </main>`;
      const ps = document.getElementById('pStore'); if (ps) ps.onchange = async () => { S.pstore = ps.value; S.people = null; draw(); try { await loadPeople(true); draw(); } catch (e) { toast(e.message); } };
    };
    draw();
    try {
      await loadPeople(true); if (isHq() && !S.pstore) setTodo((S.reqs || []).filter(r => r.state === '대기').length);
      if (route().p !== 'people') return; draw();
      if (S.goPend) { const el = document.querySelector('.pend'); S.goPend = false; if (el) el.scrollIntoView({ block: 'start' }); else toast('확인 기다리는 등록이 없습니다.'); }
    } catch (e) { S.goPend = false; toast(e.message); }
  }
  // ---------- 근무 스케줄(12-29 과장님): 매장·달마다 표준 근무스케줄표 엑셀을 올리고 주간·한 달로 봄 ----------
  const SC = { ym: '', list: null, cur: {}, view: '', week: -1, up: null, ed: null, lv: null };
  const hrSeg = on => `<div class="seg hr-seg" role="group"><a href="#/people" aria-pressed="${on === 'people'}">직원</a><a href="#/sched" aria-pressed="${on === 'sched'}">근무 스케줄</a></div>`;
  const schStores = () => S.stores.filter(s => s.salesKey || (s.salesKey === undefined && CFG.STORES.some(c => c[0] === s.id)));
  const schMeta = (sid, ym) => (SC.list || []).find(m => m.storeId === sid && m.ym === ym);
  const schMonth = () => (SC.view || (innerWidth >= 1000 ? 'month' : 'week')) === 'month';
  // 한 달 보기는 달력 1일~말일(12-30 과장님): 그 달 날짜가 든 표를 모두 씀(12월 = 11월 표의 12/1~6 + 12월 표). 주간은 올린 표 그대로
  const schFiles = (sid, ym) => (SC.list || []).filter(m => m.storeId === sid && (schMonth() ? Sched.overlaps(m, ym) : m.ym === ym));
  const schRaw = m => { const c = SC.cur[m.storeId + '|' + m.ym]; return c && c.at === m.at ? c : null; };
  // 고치는 중이면 표의 사본을 돌려줌(저장하기 전에는 원래 표를 건드리지 않음). _b = 고치기 전 줄
  const schGot = m => {
    const E = SC.ed; if (!E || E.sid !== m.storeId) return schRaw(m);
    if (!E.files[m.ym]) { const c = schRaw(m); if (!c) return null; E.files[m.ym] = Object.assign({}, c, { rows0: c.rows, rows: c.rows.map(r => Object.assign({}, r, { d: r.d.slice(), _b: r })) }); }
    return E.files[m.ym];
  };
  // 저장소에서 읽음. 그 사이 다른 사람이 저장했거나 지웠으면 목록도 맞춤
  async function schLoad(sid, m) {
    const c = (await api('schedGet', { storeId: sid, ym: m.ym })).sched; SC.cur[sid + '|' + m.ym] = c; if (!SC.list || (c && c.at === m.at)) return;
    SC.list = SC.list.filter(x => !(x.storeId === sid && x.ym === m.ym)); if (c) { const o = Object.assign({}, c); delete o.rows; delete o.pt; SC.list.push(o); }
  }
  // 처음 여는 달: 오늘이 들어 있는 스케줄이 있으면 그 달(12월 표가 1월 3일까지 가는 식), 없으면 이번 달
  function schFirstYm(sid) { const t = todayKST(), m = (SC.list || []).filter(x => (!sid || x.storeId === sid) && x.from <= t && t <= Sched.addDays(x.from, x.n - 1)).map(x => x.ym).sort(); return m[0] || t.slice(0, 7); }
  const schNav = () => `<div class="ym-nav"><button class="btn sm" data-act="schYm" data-v="-1" aria-label="지난달">‹</button><b>${esc(Sched.ymText(SC.ym))}</b><button class="btn sm" data-act="schYm" data-v="1" aria-label="다음 달">›</button></div>`;
  async function renderSched(arg) {
    const hq = isAdm(), sid = hq ? arg : S.ses.storeId, here = () => S.ses && route().p === 'sched' && (!hq || route().a === (arg || ''));
    if (SC.up && SC.up.sid !== sid) SC.up = null;
    const fail = e => { if (here()) { const el = document.getElementById('schBody'); if (el) el.innerHTML = `<p class="err">${esc(e.message)}</p>`; } };
    if (!SC.list) {
      $app.innerHTML = bar('인사행정', hq ? (sid ? storeName(sid) : '전 매장') : storeName(sid), hq && sid ? '#/sched' : '#/') + `<main class="page">${sid && hq ? '' : hrSeg('sched')}<div id="schBody"><div class="loading">스케줄 불러오는 중…</div></div></main>`;
    }
    try { if (!SC.list) SC.list = (await api('schedList')).list; } catch (e) { return fail(e); }
    if (!here()) return;
    if (SC.ed && SC.ed.sid === sid && !SC.ym) { SC.ym = SC.ed.ym; toast('저장하지 않은 고침을 이어서 보여 드립니다.'); }
    if (!SC.ym) SC.ym = sid && schMonth() ? todayKST().slice(0, 7) : schFirstYm(sid);
    if (hq && !sid) return drawSchedAll();
    if (!SC.lv || SC.lv.sid !== sid) loadLeave(sid);
    drawSched(sid);
    const ym = SC.ym, need = schFiles(sid, ym).filter(m => !schGot(m)); if (!need.length) return;
    try {
      await Promise.all(need.map(m => schLoad(sid, m)));
      if (here() && ym === SC.ym) drawSched(sid);
    } catch (e) { if (ym === SC.ym) fail(e); }
  }
  // 잔여연차(12-30 과장님): 그 매장 직원의 기준일·남은 일수와 표마다의 연차 칸을 한 번 받아 둠. 못 받아도 스케줄은 그대로 보임
  async function loadLeave(sid) {
    const L = SC.lv = { sid, got: null }; try { L.got = await api('leaveGet', { storeId: sid }); } catch (e) { L.err = /알 수 없는 요청/.test(e.message) ? '' : e.message; }
    if (SC.lv !== L || !S.ses || route().p !== 'sched' || (isAdm() ? route().a : S.ses.storeId) !== sid || !SC.list || SC.up) return;
    if (!document.querySelector('.ed-bar input:focus, .ed-bar select:focus')) drawSched(sid);
  }
  // 이미 받아 둔 표·고치는 중인 표는 그 내용으로 셈(칸을 연차로 바꾸면 바로 줄어듦)
  function schLeave(sid, s) {
    const g = SC.lv && SC.lv.sid === sid && SC.lv.got; if (!g) return null;
    const T = (SC.list || []).filter(m => m.storeId === sid).map(m => { const f = (SC.ed && SC.ed.sid === sid && SC.ed.files[m.ym]) || schRaw(m); return f ? { ym: m.ym, from: m.from, n: m.n, u: Sched.leaveUses(f.rows) } : g.tables.find(t => t.ym === m.ym) || { ym: m.ym, from: m.from, n: m.n, u: [] }; });
    const end = Sched.addDays(s.from, s.n - 1), B = Sched.leaveBook(g.people, g.base, T), all = s.rows.filter(r => r.n).map(r => B.of(r.n, end)), ds = all.map(x => x.d).filter(Boolean).sort();
    const on = all.filter(x => x.v !== null).length, no = all.filter(x => !x.d).length, gap = on ? B.gaps(Sched.addDays(ds[0], 1), end) : [], day = d => Sched.mdLong(d);
    return { of: r => r.n ? B.of(r.n, end).v : null, hint: `${on ? `「잔여」는 ${day(end)}까지 스케줄에 적힌 연차·반차를 뺀 남은 연차입니다.` : ds.length ? `잔여연차는 ${day(ds[0])} 뒤부터 나옵니다.` : ''}${gap.length ? ` ${gap.map(([a, b]) => a === b ? day(a) : `${day(a)} ~ ${day(b)}`).join(', ')}은 앱에 스케줄이 없어 그동안 쓴 연차가 빠지지 않았습니다.` : ''}${no ? ` 잔여연차 기준이 없는 직원 ${no}명은 표시하지 않습니다.${isAdm() ? ' <a class="lk" href="#/leave">기준 넣기</a>' : ''}` : ''}` };
  }
  function drawSchedAll() {
    const L = schStores(), on = L.filter(s => schMeta(s.id, SC.ym)).length;
    $app.innerHTML = bar('인사행정', '전 매장', '#/') + `<main class="page">${hrSeg('sched')}${schNav()}
      <div class="sum"><span>올린 매장 <b>${on}</b> / ${L.length}곳</span><span class="sp"></span><a class="btn sm" href="#/leave">잔여연차 기준</a></div>
      <div class="sheet list" id="schBody">${L.map(s => { const m = schMeta(s.id, SC.ym); return `<a class="row" href="#/sched/${esc(s.id)}"><div class="r-main"><b>${esc(s.name)}</b><small>${m ? `${m.count}명 · ${esc(String(m.at).slice(5, 16))} ${esc(m.by)}` : '아직 없음'}</small></div><span class="badge ${m ? 'b-ok' : 'b-none'}">${m ? '올림' : '안 올림'}</span></a>`; }).join('')}</div></main>`;
  }
  function schView(s, act, lv) {
    const today = todayKST(), W = Sched.weeks(s), month = schMonth();
    if (SC.week < 0 || SC.week >= W.length) { const i = W.findIndex(w => w.from <= today && today <= w.to); SC.week = i < 0 ? 0 : i; }
    return `<div class="seg" role="group"><button data-act="schView" data-v="week" aria-pressed="${!month}">주간</button><button data-act="schView" data-v="month" aria-pressed="${month}">${SC.up ? '파일 전체' : '한 달'}</button></div>
      ${month ? '' : `<div class="wk" role="group">${W.map((w, i) => `<button data-act="schWeek" data-v="${i}" aria-pressed="${i === SC.week}">${i + 1}주<small>${Sched.md(w.from)}~${Sched.md(w.to)}</small></button>`).join('')}</div>`}
      ${Sched.table(s, month ? s.rows[0].d.map((_, i) => i) : W[SC.week].i, today, month, act, lv)}${Sched.legend(s)}`;
  }
  function drawSched(sid) {
    const hq = isAdm(), month = schMonth(), m = schMeta(sid, SC.ym), F = schFiles(sid, SC.ym), got = F.map(schGot), U = SC.up, E = !U && SC.ed && SC.ed.sid === sid ? SC.ed : null, y = window.scrollY, at = `${sid}|${SC.ym}|${!!U}`, sx = SC.drawn === at ? (document.querySelector('.sch-wrap.month') || {}).scrollLeft || 0 : 0; SC.drawn = at;  // 달을 넘기면 1일(이번 달은 오늘)부터
    const s = !F.length || got.includes(null) ? null : month ? Sched.calendar(SC.ym, got) : got[0], ready = s && (s.rows || []).length, lv = ready && !U ? schLeave(sid, s) : null;
    const to = x => Sched.addDays(x.from, x.n - 1), used = s && month ? F.filter((_, i) => s.used.includes(got[i])).sort((a, b) => a.from < b.from ? -1 : 1) : F;
    const pick = (t, pri) => `<label class="btn${pri ? ' pri' : ' sm'} file-btn">${t}<input type="file" id="schFile" accept=".xlsx" hidden></label>`;
    $app.innerHTML = bar(U ? '올리기 전 확인' : E ? '스케줄 고치기' : '인사행정', storeName(sid), hq ? '#/sched' : '#/') + `<main class="page${month ? ' wide sch-pg' : ''}${E ? ' sch-eding' : ''}">${hq || U || E ? '' : hrSeg('sched')}<div id="schBody">${U ? schUpHtml(U) : (E ? `<h2 class="sch-edt">${esc(Sched.ymText(SC.ym))}</h2>` : schNav()) + (F.length ? `
      <div class="sum"><span><b>${month ? `${Sched.mdLong(SC.ym + '-01')} ~ ${Sched.mdLong(Sched.monthEnd(SC.ym))}` : `${Sched.mdLong(m.from)} ~ ${Sched.mdLong(to(m))}`}</b>${ready ? `<small class="mute"> · ${s.rows.length}명${(s.pt || []).length ? ` · 파트타이머 ${s.pt.length}명` : ''}</small>` : ''}</span><span class="sp"></span>${E ? (m ? '<button class="btn sm" data-act="schAdd">직원 추가</button>' : '') : `<span class="sch-acts">${ready ? '<button class="btn sm" data-act="schEdit">고치기</button><button class="btn sm" data-act="schSign">서명표 출력</button>' : ''}${ready && m ? `<button class="btn sm" data-act="schXls">${month ? `${+m.ym.slice(5)}월 ` : ''}엑셀 받기</button>` : ''}${pick(m ? '다시 올리기' : `${+SC.ym.slice(5)}월 올리기`)}</span>`}</div>
      ${s && month ? schMiss(s, m) : ''}
      ${ready ? schView(s, E && schEdView(E), lv && lv.of) + (E && (s.pt || []).length ? '<p class="hint">파트타이머 시간은 앱에서 고치지 않습니다. 엑셀에서 고쳐 다시 올려 주세요.</p>' : '') + (lv && lv.hint ? `<p class="hint lv-h">${lv.hint}</p>` : SC.lv && SC.lv.err ? '<p class="hint lv-h">잔여연차를 불러오지 못했습니다. 화면을 새로 열어 주세요.</p>' : '') : s ? '<p class="note">이 달에 근무하는 직원이 없습니다.</p>' : '<div class="loading">스케줄 불러오는 중…</div>'}
      <p class="hint">${used.map(f => `${month ? `${+f.ym.slice(5)}월 표(${Sched.md(f.from)}~${Sched.md(to(f))}) · ` : ''}${esc(f.at)} ${esc(f.by)} 저장`).join('<br>')}${isHq() && m && !E ? `${month ? '<br>' : ' · '}<button class="lnk" data-act="schDel" data-id="${esc(sid)}">${+SC.ym.slice(5)}월 표 지우기</button>` : ''}</p>` : `
      <section class="sheet sch-none"><b>${esc(Sched.ymText(SC.ym))} 스케줄이 없습니다</b><p>본사에서 보낸 「이정 표준 근무스케줄표」 엑셀에 적은 뒤 그 파일을 올려 주세요.</p>${pick('스케줄 엑셀 올리기', true)}</section>`)}</div></main>${E ? schEdBar(E) : ''}`;
    if (E) { E.shown = s; schEdHook(sid, E); }
    const f = document.getElementById('schFile'); if (f) f.onchange = () => { const x = f.files[0]; f.value = ''; if (x) schPick(sid, x); };
    const n = document.getElementById('scYm'); if (n) n.onchange = () => { try { U.p = Sched.parse(U.all[U.no].x, n.value); SC.week = -1; } catch (e) { toast(e.message, true); } drawSched(sid); };
    const g = document.getElementById('scSheet'); if (g) g.onchange = () => { U.no = +g.value; U.p = U.all[U.no].p; SC.week = -1; drawSched(sid); };
    const b = document.getElementById('scGo'); if (b) b.onclick = () => schSend(sid, b);
    const w = document.querySelector('.sch-wrap.month'); if (w) { const t = w.querySelector('th.now'); w.scrollLeft = sx || (t ? Math.max(0, t.offsetLeft - 160) : 0); }
    window.scrollTo(0, y);
  }
  // 달력에서 표가 없는 날: 어느 달 표를 올리면 채워지는지
  function schMiss(s, own) {
    const g = []; s.miss.forEach((v, i) => { if (!v) return; const l = g[g.length - 1]; if (l && l[1] === i - 1) l[1] = i; else g.push([i, i]); });
    return g.map(([a, b]) => { const x = Sched.addDays(s.from, a), y = Sched.addDays(s.from, b), ym = !own ? s.ym : Sched.addYm(s.ym, x < own.from ? -1 : 1);
      return `<p class="note">${Sched.mdLong(x)}${a === b ? '은' : ` ~ ${Sched.mdLong(y)}은`} ${+ym.slice(5)}월 표를 올리면 채워집니다.</p>`; }).join('');
  }
  async function schPick(sid, file) {
    try {
      if (!/\.xlsx$/i.test(file.name)) throw new Error('엑셀 파일(.xlsx)만 올릴 수 있습니다. 사진이나 옛 엑셀(.xls)은 읽지 못합니다.');
      if (file.size > 8e6) throw new Error('파일이 너무 큽니다. 근무스케줄표만 든 파일로 올려 주세요.');
      const buf = await file.arrayBuffer(), all = await Sched.readFile(buf);
      // 보고 있던 달의 시트가 있으면 그것, 없으면 가장 늦은 달
      let no = all.findIndex(a => a.p.ym === SC.ym); if (no < 0) no = all.reduce((b, a, i) => a.p.ym > all[b].p.ym ? i : b, 0);
      SC.up = { sid, name: file.name, buf, all, no, p: all[no].p }; SC.week = -1; drawSched(sid); window.scrollTo(0, 0);
    } catch (e) { toast(e.message, true); }
  }
  function schUpHtml(U) {
    const p = U.p, old = schMeta(U.sid, p.ym), nm = storeName(U.sid), other = Sched.otherStore(p.store, nm) || Sched.otherStore(U.name.replace(/\.xlsx$/i, ''), nm);
    const yms = [...new Set([p.ym, p.found, ...[-2, -1, 0, 1, 2].map(n => Sched.addYm(todayKST().slice(0, 7), n))].filter(Boolean))].sort(), warn = p.warn.slice();
    if (other) warn.unshift(`파일에는 다른 매장(「${other}」)으로 적혀 있습니다. ${nm} 스케줄이 맞는지 확인해 주세요.`);
    return `<section class="sheet form sch-up"><div class="kv"><div><span>파일</span>${esc(U.name)}</div><div><span>기간</span>${Sched.mdLong(p.from)} ~ ${Sched.mdLong(Sched.addDays(p.from, p.n - 1))}</div><div><span>인원</span>${Sched.sections(p).map(g => `${esc(g.s)} ${g.rows.length}명`).join(' · ')}${p.pt.length ? ` · 파트타이머 ${p.pt.length}명` : ''}</div></div>
      ${U.all.length > 1 ? `<label class="fl">시트<select id="scSheet">${U.all.map((a, i) => `<option value="${i}"${i === U.no ? ' selected' : ''}>${esc(a.x.sheet)}</option>`).join('')}</select></label>` : ''}
      <label class="fl">몇 월 스케줄<select id="scYm">${yms.map(v => `<option value="${v}"${v === p.ym ? ' selected' : ''}>${esc(Sched.ymText(v))}</option>`).join('')}</select></label>
      ${warn.map(w => `<p class="note">${esc(w)}</p>`).join('')}${old ? `<p class="note gold">${esc(Sched.ymText(p.ym))} 스케줄이 이미 있습니다. 올리면 새 파일 내용으로 바뀌고, 앱에서 고친 내용도 없어집니다.</p>` : ''}
      <label class="fl">올리는 사람<input id="scBy" value="${esc(U.by == null ? byName() : U.by)}" maxlength="20" autocomplete="off"></label>
      <div class="sch-btns"><button class="btn" data-act="schCancel">취소</button><button class="btn pri" id="scGo">${esc(nm)} ${+p.ym.slice(5)}월로 올리기</button></div></section>
      ${schView(p)}`;
  }
  async function schSend(sid, b) {
    const U = SC.up, by = needBy(document.getElementById('scBy')); if (!by) return;
    const t = b.textContent; b.disabled = true; b.textContent = '올리는 중…'; U.busy = true;
    try {
      // 엑셀은 스케줄 시트만 떼어 함께 보관(12-31). 떼어 내지 못해도 스케줄은 올림(받을 때 앱 내용으로 새로 만듦)
      const p = U.p; let file = null; try { const u = await SchedX.slim(U.buf, U.all[U.no].no); if (u.length < 2e6) file = { name: U.name, b64: SchedX.b64.enc(u) }; } catch (e) { console.warn(e); }
      const o = await api('schedPut', { storeId: sid, by, file, sched: { ym: p.ym, from: p.from, n: p.n, rows: p.rows, pt: p.pt } });
      SC.list = (SC.list || []).filter(m => !(m.storeId === sid && m.ym === p.ym)).concat([o.saved]); delete SC.cur[sid + '|' + p.ym]; SC.up = null; SC.ym = p.ym; SC.week = -1;
      toast(`${Sched.ymText(p.ym)} 스케줄을 ${o.replaced ? '바꿨습니다' : '올렸습니다'}.`); if (route().p === 'sched') renderSched(isAdm() ? sid : '');
    } catch (e) { U.busy = false; toast(e.message, true); b.disabled = false; b.textContent = t; }
  }

  // ---------- 잔여연차 기준(12-30 과장님): 본사·인사팀이 「기준일에 남은 일수」를 넣음. 연차대장 엑셀을 부르면 저절로 채워지고, 저장해야 들어감 ----------
  let LV = null;  // { people, base, d:기준일, store, man:{인원ID:적은 글}, led, fill:{인원ID:일수}, check, file, busy }
  const lvEdits = () => { const o = Object.assign({}, LV.fill, LV.man); return Object.keys(o).filter(id => { const b = LV.base[id], v = String(o[id]).trim(); return v === '' ? !!b : !b || b.v !== Number(v) || b.d !== LV.d; }).map(id => ({ pid: id, d: LV.d, v: String(o[id]).trim() === '' ? '' : Number(o[id]) })); };
  const lvFill = () => { LV.fill = {}; LV.check = []; if (LV.led) { const m = Sched.matchLedger(LV.led, LV.people, LV.d); LV.fill = m.got; LV.check = m.check; } };
  async function renderLeave() {
    const here = () => S.ses && route().p === 'leave';
    $app.innerHTML = bar('잔여연차 기준', '전 매장', '#/sched') + '<main class="page"><div class="loading">불러오는 중…</div></main>';
    try {
      const [p, b] = await Promise.all([api('people', { storeId: '' }), api('leaveList')]); if (!here()) return;
      const ids = new Set(schStores().map(s => s.id)), L = LV || { d: Sched.addDays(todayKST().slice(0, 7) + '-01', -1), store: '', man: {}, fill: {}, check: [], led: null };
      L.people = p.people.filter(x => x.state !== '퇴사' && ids.has(x.storeId)); L.base = b.base; LV = L; lvFill(); drawLeave();
    } catch (e) { if (here()) $app.querySelector('.page').innerHTML = `<p class="err">${esc(e.message)}</p>`; }
  }
  function drawLeave() {
    const y = window.scrollY, L = LV, st = schStores(), has = p => !!Sched.leaveStart(p, L.base[p.id]), none = L.people.filter(p => !has(p)).length, name = id => { const p = L.people.find(x => x.id === id); return p ? `${storeName(p.storeId)} ${p.name}` : ''; };
    const row = p => { const b = L.base[p.id], v = p.id in L.man ? L.man[p.id] : p.id in L.fill ? L.fill[p.id] : b ? b.v : '';
      return `<label class="row lv-r"><span class="r-main"><b>${esc(p.name)}</b><small>${esc(p.job)} · 입사 ${esc(p.join || '-')}</small><small>${b ? `지금 기준 ${esc(b.d.slice(5).replace('-', '/'))} 남은 ${Sched.num(b.v)}일 · ${esc(b.by)}` : has(p) ? '입사일부터 앱이 셈' : '기준 없음'}</small></span><input type="text" inputmode="text" data-lv="${esc(p.id)}" value="${esc(v)}" maxlength="5" aria-label="${esc(p.name)} 남은 연차" autocomplete="off"><i>일</i></label>`; };
    $app.innerHTML = bar('잔여연차 기준', '전 매장', '#/sched') + `<main class="page lv-pg">
      <section class="sheet form"><p class="lv-t">기준일까지 쓴 연차를 뺀 <b>남은 일수</b>를 넣습니다. 그 뒤로는 앱이 스케줄의 연차·반차를 빼고, 입사일에 맞춰 새로 생기는 연차를 더합니다.</p>
        <label class="fl">기준일 <small>이 날까지 쓴 연차가 빠진 숫자</small><input type="date" id="lvD" value="${esc(L.d)}" max="${todayKST()}"></label>
        <label class="btn file-btn">연차대장 엑셀 불러오기<input type="file" id="lvFile" accept=".xlsx" hidden></label>
        ${L.led ? `<p class="note gold">「${esc(L.file)}」에서 ${Object.keys(L.fill).length}명을 채웠습니다. 아직 저장 전입니다.</p>${L.check.length ? `<details class="lv-c"><summary>직접 확인할 사람 ${L.check.length}명</summary><p>${L.check.map(c => `${esc(name(c.pid))} — ${c.why}(대장 ${esc(c.join || '-')})${c.v === null ? '' : `, 대장으로는 ${Sched.num(c.v)}일`}`).join('<br>')}</p></details>` : ''}` : ''}</section>
      <label class="fl inline">매장<select id="lvS"><option value="">전 매장</option>${st.map(s => `<option value="${esc(s.id)}"${L.store === s.id ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>
      <div class="sum"><span>직원 <b>${L.people.length}</b>명${none ? ` · 기준 없음 <b>${none}</b>명` : ''}</span></div>
      ${st.filter(s => !L.store || s.id === L.store).map(s => { const l = L.people.filter(p => p.storeId === s.id); return l.length ? `<h3 class="grp">${esc(s.name)} <small>${l.length}</small></h3><div class="sheet list">${l.map(row).join('')}</div>` : ''; }).join('')}</main>
      <div class="ed-bar lv-bar"><div class="ed-b"><button class="btn" data-act="lvNo">되돌리기</button><input id="lvBy" value="${esc(L.by == null ? byName() : L.by)}" maxlength="20" placeholder="넣는 사람" aria-label="넣는 사람" autocomplete="off"><button class="btn pri" data-act="lvSave"></button></div></div>`;
    const mark = () => { const e = lvEdits(), on = new Set(e.map(x => x.pid)), g = document.querySelector('[data-act="lvSave"]'); g.disabled = !e.length || L.busy; g.textContent = L.busy ? '저장 중…' : e.length ? `저장 (${e.length}명)` : '저장'; document.querySelector('[data-act="lvNo"]').disabled = !L.led && !Object.keys(L.man).length; document.querySelectorAll('[data-lv]').forEach(i => i.closest('.row').classList.toggle('mod', on.has(i.dataset.lv))); };
    document.querySelectorAll('[data-lv]').forEach(i => { i.oninput = () => { L.man[i.dataset.lv] = i.value; mark(); }; });
    document.getElementById('lvBy').oninput = e => { L.by = e.target.value; };
    document.getElementById('lvS').onchange = e => { L.store = e.target.value; drawLeave(); };
    document.getElementById('lvD').onchange = e => { if (!e.target.value || e.target.value > todayKST()) { e.target.value = L.d; return toast('기준일은 오늘이거나 지난 날짜여야 합니다.'); } L.d = e.target.value; lvFill(); drawLeave(); };
    document.getElementById('lvFile').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { L.led = Sched.parseLedger(await G.readXlsx(await f.arrayBuffer())); L.file = f.name; lvFill(); if (LV === L && route().p === 'leave') drawLeave(); } catch (err) { toast(err.message, true); } };
    mark(); window.scrollTo(0, y);
  }
  async function lvSave() {
    const L = LV, rows = lvEdits(), by = needBy(document.getElementById('lvBy')); if (!by || L.busy) return;
    const bad = rows.find(r => r.v !== '' && !(r.v >= -50 && r.v <= 100 && Number.isInteger(r.v * 2))); if (bad) return toast(`${(L.people.find(p => p.id === bad.pid) || {}).name || ''} 님의 남은 일수를 0.5일 단위 숫자로 넣어 주세요.`, true);
    const cut = rows.filter(r => r.v === '').length; if (!confirm(`${Sched.mdLong(L.d)} 기준으로 ${rows.length}명의 잔여연차를 저장할까요?${cut ? `\n빈칸으로 둔 ${cut}명은 기준이 지워집니다.` : ''}`)) return;
    L.busy = true; L.by = by; drawLeave();
    try { const o = await api('leavePut', { rows, by }); L.base = o.base; L.man = {}; L.led = null; lvFill(); toast(`${rows.length}명의 잔여연차 기준을 저장했습니다.`); } catch (e) { toast(e.message, true); }
    L.busy = false; if (LV === L && S.ses && route().p === 'leave') drawLeave();
  }

  // ---------- 앱에서 고치기(12-30 과장님) ----------
  // 한 달 보기에서는 앞뒤 달 표의 칸도 고칠 수 있음(12/1~6은 11월 표). 저장할 때 바뀐 표만 통째로 다시 저장(schedPut)
  const schOut = r => ({ s: r.s, j: r.j, n: r.n, q: r.q, d: r.d, m: r.m });
  const schDiff = f => { let n = f.rows0.length - f.rows.filter(r => r._b).length; f.rows.forEach(r => { const b = r._b; if (!b) return n++; r.d.forEach((v, i) => { if (v !== b.d[i]) n++; }); if (r.s !== b.s || r.j !== b.j || r.n !== b.n || r.m !== b.m) n++; }); return n; };
  const schDirty = () => SC.ed ? Object.values(SC.ed.files).reduce((t, f) => t + schDiff(f), 0) : 0;
  const schEdView = E => ({ on: o => E.sel && E.sel.r === o.r && E.sel.i === o.i, mod: o => !o.r._b ? !!o.r.d[o.i] : o.r.d[o.i] !== o.r._b.d[o.i], who: (s, r) => { const l = Sched.refsOf(s, r); return E.who && l.some(x => E.who.some(y => x.r === y.r)); } });
  function schEdBar(E) {
    const o = E.sel, w = E.who, n = schDirty(); let top;
    if (w) {
      const r = w[0].r, own = w.find(x => x.f.ym === SC.ym), secs = [...new Set(['홀', '주방', ...w[0].f.rows.map(x => x.s), r.s])];
      top = `<div class="ed-who"><label>구분<select data-f="s">${secs.map(v => `<option${v === r.s ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></label><label>직급<input data-f="j" value="${esc(r.j)}" maxlength="16" autocomplete="off"></label><label>성명<input data-f="n" value="${esc(r.n)}" maxlength="20" autocomplete="off"></label><label class="w">비고<input data-f="m" value="${esc(r.m)}" maxlength="60" autocomplete="off"></label><div class="ed-wb">${own ? `<button class="lnk" data-act="schDrop">${+SC.ym.slice(5)}월 표에서 이 줄 빼기</button>` : ''}<button class="btn sm" data-act="schWhoOk">확인</button></div></div>`;
    } else if (o) {
      const v = o.r.d[o.i], d = Sched.addDays(o.f.from, o.i);
      top = `<p class="ed-t"><b>${esc(o.r.n || '이름 없음')}</b> ${Sched.mdLong(d)}(${'일월화수목금토'[new Date(d + 'T00:00:00Z').getUTCDay()]}) <span>${esc(Sched.markName(v))}</span></p>${Sched.marks(v)}`;
    } else top = '<p class="ed-t mute">고칠 칸을 누르고 표시를 고르세요. 이름을 누르면 이름·직급을 고칩니다.</p>';
    return `<div class="ed-bar" id="edBar">${top}<div class="ed-b"><button class="btn" data-act="schEdNo">취소</button><input id="edBy" value="${esc(E.by == null ? byName() : E.by)}" maxlength="20" placeholder="고치는 사람" aria-label="고치는 사람" autocomplete="off"><button class="btn pri" data-act="schSave"${n && !E.busy ? '' : ' disabled'}>${E.busy ? '저장 중…' : n ? `저장 (${n}곳)` : '저장'}</button></div></div>`;
  }
  function schEdHook(sid, E) {
    const b = document.getElementById('edBar'), pg = document.querySelector('.sch-eding'); pg.style.paddingBottom = b.offsetHeight + 24 + 'px';
    document.getElementById('edBy').oninput = e => { E.by = e.target.value; };
    b.querySelectorAll('[data-f]').forEach(el => { el.oninput = () => { const v = el.value.replace(/\s+/g, ' ').trim(); E.who.forEach(x => { x.r[el.dataset.f] = v; }); const n = schDirty(), g = b.querySelector('[data-act="schSave"]'); g.disabled = !n || E.busy; g.textContent = n ? `저장 (${n}곳)` : '저장'; }; });
    const c = document.querySelector('.sch td.pick, .sch th.pick'); if (!c || !E.see) return; E.see = false;  // 고른 칸이 아래 판에 가리면 올려 줌
    requestAnimationFrame(() => { const over = c.getBoundingClientRect().bottom - (innerHeight - b.offsetHeight) + 14; if (over > 0) window.scrollBy(0, over); });
  }
  async function schSave(sid) {
    const E = SC.ed; if (E.busy) return;
    const blank = Object.values(E.files).some(f => f.rows.some(r => !r.n && (!r._b || r._b.n))); if (blank) return toast('이름이 빈 줄이 있습니다. 이름을 넣거나 그 줄을 빼 주세요.', true);
    const by = needBy(document.getElementById('edBy')); if (!by) return;
    E.busy = true; E.by = by; drawSched(sid);
    try {
      for (const f of Object.values(E.files).filter(schDiff)) {
        if (!f.rows.length) throw new Error('직원 줄을 모두 뺄 수는 없습니다.');
        const now = (await api('schedGet', { storeId: sid, ym: f.ym })).sched;  // 여는 사이 다른 사람이 저장했으면 덮어쓰지 않음
        if (!now || now.at !== f.at) throw new Error(now ? `${now.by} 님이 ${String(now.at).slice(5, 16)}에 ${+f.ym.slice(5)}월 표를 먼저 저장했습니다. 「취소」를 누른 뒤 새 내용에서 다시 고쳐 주세요.` : `${+f.ym.slice(5)}월 표가 지워졌습니다. 엑셀을 다시 올려 주세요.`);
        const rows = f.rows.map(schOut), o = await api('schedPut', { storeId: sid, by, sched: { ym: f.ym, from: f.from, n: f.n, rows, pt: f.pt } });
        SC.list = (SC.list || []).filter(m => !(m.storeId === sid && m.ym === f.ym)).concat([o.saved]); SC.cur[sid + '|' + f.ym] = Object.assign({}, o.saved, { rows, pt: f.pt }); delete E.files[f.ym];
      }
      if (SC.ed === E) SC.ed = null; toast('고친 스케줄을 저장했습니다.');
    } catch (e) { E.busy = false; toast(e.message, true); }
    if (S.ses && route().p === 'sched') renderSched(isAdm() ? route().a : '');
  }
  // 엑셀 받기(12-31 과장님): 올린 엑셀에 앱에서 고친 내용을 넣어 받음. 그 사이 다른 사람이 고쳤을 수 있어 늘 새로 읽음
  async function schXls(sid, b) {
    const ym = SC.ym, t = b.textContent; b.disabled = true; b.textContent = '만드는 중…';
    try {
      const [g, f] = await Promise.all([api('schedGet', { storeId: sid, ym }), api('schedFile', { storeId: sid, ym })]); if (!g.sched) throw new Error('스케줄이 지워졌습니다. 화면을 새로 열어 주세요.');
      const o = await SchedX.build(g.sched, storeName(sid), f.b64 ? SchedX.b64.dec(f.b64).buffer : null); if (!o.kept && o.why) console.warn('엑셀 새로 만듦:', o.why);
      const url = URL.createObjectURL(new Blob([o.bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })), a = document.createElement('a'); a.href = url; a.download = `${storeName(sid)} ${Sched.ymText(ym)} 근무스케줄.xlsx`; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 60000);
      toast(o.kept ? '올린 엑셀을 지금 앱 내용대로 받았습니다.' : f.b64 ? '올린 엑셀에 고친 내용을 넣을 자리가 없어, 앱 내용으로 새 엑셀을 만들었습니다.' : '보관한 엑셀이 없어, 앱 내용으로 새 엑셀을 만들었습니다.');
    } catch (e) { toast(e.message, true); }
    b.disabled = false; b.textContent = t;
  }
  window.addEventListener('beforeunload', e => { if (schDirty() || (LV && lvEdits().length)) { e.preventDefault(); e.returnValue = ''; } });
  // ---------- 월 마감 서명표(12-30 과장님): 미리 보고 인쇄. 같은 화면에서 인쇄해 팝업이 막히는 일이 없음 ----------
  function closeSign() { document.querySelectorAll('.sg-view, #sgCss').forEach(e => e.remove()); document.body.classList.remove('signing'); }
  async function openSign(sid, b) {
    const ym = SC.ym, files = () => SC.list.filter(m => m.storeId === sid && Sched.overlaps(m, ym)); b.disabled = true;
    try {
      await Promise.all(files().filter(m => !schRaw(m)).map(m => schLoad(sid, m)));
      if (route().p !== 'sched' || SC.ym !== ym) return;
      const L = files().map(schRaw).filter(Boolean), s = Sched.calendar(ym, L); if (!s.rows.length) return toast('이 달에 근무하는 직원이 없습니다.');
      const last = s.used.map(f => f.at).sort().pop() || '', t = todayKST(), warn = schMiss(s, schMeta(sid, ym)) + (t < Sched.monthEnd(ym) ? '<p class="note gold">아직 달이 끝나지 않았습니다. 뒤에 스케줄을 고치면 다시 출력해 주세요.</p>' : '');
      closeSign(); const css = document.createElement('style'); css.id = 'sgCss'; css.textContent = '@page{size:A4 landscape;margin:8mm}@media print{html{background:#fff}}'; document.head.appendChild(css);
      const v = document.createElement('div'); v.className = 'sg-view'; v.setAttribute('role', 'dialog'); v.setAttribute('aria-label', '월 마감 서명표');
      v.innerHTML = `<div class="sg-top"><button class="btn" data-act="signClose">닫기</button><span>A4 가로로 인쇄</span><button class="btn pri" data-act="signPrint">인쇄 · PDF 저장</button></div><div class="sg-warn">${warn}</div><div class="sg-paper">${Sched.signPages(s, storeName(sid), `스케줄 마지막 저장 ${last.slice(0, 16)} · 출력 ${t}`)}</div>`;
      document.body.appendChild(v); document.body.classList.add('signing'); signFit();
    } catch (e) { toast(e.message, true); } finally { b.disabled = false; }
  }
  function signFit() { const p = document.querySelector('.sg-paper'); if (p) p.style.zoom = Math.min(1, (innerWidth - 24) / 1100); }
  window.addEventListener('resize', signFit);

  function byName() { return LS.get('group.by') || ''; }
  function needBy(el) { const v = (el && el.value || '').trim(); if (!v) { toast('등록하는 사람 이름을 넣어 주세요.'); el && el.focus(); return null; } LS.set('group.by', v); return v; }

  // 사진 크기 맞추기(긴 변 1600px, JPEG). 화면 캡처처럼 작은 사진은 3배까지 키움 — 작으면 보건증 글자가 틀리게 읽힘(12-17). 투명한 그림은 흰 바탕으로
  async function shrink(file) {
    if (!file) return '';
    if (!/^image\//.test(file.type || 'image/')) throw new Error('사진 파일만 넣을 수 있습니다.');
    let img;
    try { img = await createImageBitmap(file); } catch (e) { img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('사진을 읽지 못했습니다. 다른 사진으로 해 주세요.')); i.src = URL.createObjectURL(file); }); }
    const k = Math.min(3, 1600 / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.drawImage(img, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', k > 1 ? 0.9 : 0.82);
  }

  async function renderPerson(pid, fresh) {
    const hq = isAdm();
    if (!S.people || !S.people.find(p => p.id === pid)) { $app.innerHTML = bar('직원', '', '#/people') + '<main class="page"><div class="loading">불러오는 중…</div></main>'; try { await loadPeople(true); fresh = true; } catch (e) { toast(e.message); return; } }
    const p = (S.people || []).find(x => x.id === pid); if (!p) { $app.innerHTML = bar('직원', '', '#/people') + '<main class="page"><p class="empty">직원을 찾을 수 없습니다.</p></main>'; return; }
    const c = certInfo(p.cert), open = (S.reqs || []).filter(r => r.pid === pid && r.state === '대기');
    $app.innerHTML = bar(p.name, storeName(p.storeId), '#/people') + `<main class="page">
      <section class="sheet kv"><div><span>직무</span><b>${esc(p.job)}</b></div><div><span>근무조</span><b>${esc(p.shift)}</b></div><div><span>입사일</span><b>${esc(p.join || '-')}</b></div><div><span>상태</span><b>${esc(p.state)}${p.state === '휴직' && p.absFrom ? ` (${esc(p.absFrom)} ~ ${esc(p.absTo)})` : ''}${p.state === '퇴사' && p.leave ? ` (${esc(p.leave)})` : ''}</b></div>${p.memo ? `<div><span>메모</span><b>${esc(p.memo)}</b></div>` : ''}<div><span>고친 때</span><b class="mute">${esc(p.at)} ${esc(p.by)}</b></div></section>
      ${open.length ? `<p class="note gold">본사 확인 기다리는 중: ${open.map(r => esc(KIND[r.kind]) + ' ' + esc(reqText(r))).join(' / ')}</p>` : ''}
      <h2 class="h2">보건증 <small>${c.left == null ? '검진일 없음' : `만료 ${esc(c.exp)} · ${ddayTxt(c.left)}`}${p.due ? ' · 접수증으로 등록' : ''}</small></h2>
      ${p.due ? (dLeft(p.due) <= 0 ? `<p class="note red">발급예정일(${esc(p.due)})이 지났습니다 — 보건증을 받아 <b>보건증 사진을 다시 올려 주세요</b>.</p>` : `<p class="note gold">접수증으로 등록했습니다 · 보건증 발급예정 ${esc(p.due)} (D-${dLeft(p.due)}) — 보건증이 나오면 사진을 다시 올려 주세요.</p>`) : ''}
      <form class="sheet form" id="certForm">
        <div class="seg" role="group" aria-label="등록할 서류"><button type="button" data-ck="cert" aria-pressed="true">보건증</button><button type="button" data-ck="recv" aria-pressed="false">접수증(발급 전)</button></div>
        <label class="fl"><span id="cDateT">검진일</span><input type="date" id="cDate" value="${esc(p.cert)}" max="${todayKST()}" required></label>
        <p class="note" id="cExp" role="status" hidden></p>
        <label class="fl" id="cDueL" hidden>발급예정일 <small>(접수증에 적힌 날짜)</small><input type="date" id="cDue"></label>
        <label class="fl"><span id="cPhotoT">보건증 사진 <small>(필수 · 보건증 앞면 전체가 반듯하게)</small></span><input type="file" id="cPhoto" accept="image/*" required></label>
        <p class="hint" id="cHint">사진의 글자를 읽어 보건증(건강진단결과서)인지, 이름·검진일이 맞는지 확인합니다. 보건증이 아닌 사진은 저장되지 않습니다.</p>
        <label class="chk"><input type="checkbox" id="cForeign"> 외국인 직원(보건증 이름이 영문 등으로 달라도 저장 · 검진일은 확인)</label>
        ${p.photo ? `<button type="button" class="btn sm" data-act="photo">지금 사진 보기${p.chk ? ' (' + esc(p.chk) + ')' : ''}</button><div id="photoBox"></div>` : ''}
        ${hq ? '<label class="chk"><input type="checkbox" id="cForce"> 글자 확인 없이 저장(본사가 사진을 직접 봄)</label>' : ''}
        <label class="fl">등록하는 사람<input id="cBy" value="${esc(byName())}" maxlength="20" required></label>
        <button class="btn pri" type="submit">보건증 저장</button>
      </form>
      ${p.state !== '퇴사' ? `<h2 class="h2">퇴사 · 휴직 <small>${hq ? '본사가 넣으면 바로 반영' : '본사 확인 뒤 반영'}</small></h2>
      <form class="sheet form" id="moveForm">
        <div class="seg" role="group"><button type="button" data-act="mv" data-v="leave" aria-pressed="true">퇴사</button>${p.state === '휴직' ? '<button type="button" data-act="mv" data-v="back" aria-pressed="false">복직</button>' : '<button type="button" data-act="mv" data-v="absence" aria-pressed="false">휴직</button>'}</div>
        <div id="mvLeave"><label class="fl">퇴사일<input type="date" id="mDate"></label></div>
        <div id="mvAbs" hidden><label class="fl">휴직 시작<input type="date" id="mFrom"></label><label class="fl">휴직 끝(예정)<input type="date" id="mTo"></label></div>
        <div id="mvBack" hidden><label class="fl">복직일<input type="date" id="mBack" value="${todayKST()}"></label></div>
        <label class="fl">사유 <small>(선택)</small><input id="mWhy" maxlength="100"></label>
        <label class="fl">등록하는 사람<input id="mBy" value="${esc(byName())}" maxlength="20" required></label>
        <button class="btn" type="submit">등록</button>
      </form>` : ''}
      ${hq ? `<h2 class="h2">본사 고치기</h2><form class="sheet form" id="editForm">
        <label class="fl">이름<input id="eName" value="${esc(p.name)}" maxlength="20"></label>
        <label class="fl">매장<select id="eStore">${S.stores.filter(s => !notStore(s.id)).map(s => `<option value="${esc(s.id)}"${s.id === p.storeId ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>
        <label class="fl">직무<select id="eJob">${JOBS.map(j => `<option${j === p.job ? ' selected' : ''}>${esc(j)}</option>`).join('')}</select></label>
        <label class="fl">근무조<select id="eShift">${SHIFTS.map(j => `<option${j === p.shift ? ' selected' : ''}>${esc(j)}</option>`).join('')}</select></label>
        <label class="fl">입사일<input type="date" id="eJoin" value="${esc(p.join)}"></label>
        <label class="fl">상태<select id="eState">${['재직', '휴직', '퇴사', '입사 확인 대기'].map(j => `<option${j === p.state ? ' selected' : ''}>${esc(j)}</option>`).join('')}</select></label>
        <label class="fl">퇴사일<input type="date" id="eLeave" value="${esc(p.leave)}"></label>
        <label class="fl">메모<input id="eMemo" value="${esc(p.memo)}" maxlength="200"></label>
        ${p.miss ? '<label class="chk"><input type="checkbox" id="eMiss" checked> 「엑셀에 없음」 표시 유지</label>' : ''}
        <label class="fl">고치는 사람<input id="eBy" value="${esc(byName())}" maxlength="20" required></label>
        <button class="btn" type="submit">고친 내용 저장</button></form>` : ''}
    </main>`;
    const after = async (msg, long) => { toast(msg, long); await loadPeople(true); renderPerson(pid, true); };
    // 저장해 둔 목록으로 먼저 그리고, 새로 받아 바뀌었으면 다시 그림(다른 사람이 접수증·보건증을 올렸을 수 있음)
    if (!fresh) loadPeople(true).then(() => { const q = (S.people || []).find(x => x.id === pid); if (q && route().p === 'p' && route().a === pid && JSON.stringify(q) !== JSON.stringify(p) && !document.querySelector('#certForm input[type=file]').files.length) renderPerson(pid, true); }).catch(() => {});
    // 보건증 / 접수증(발급 전) 고르기 — 12-14 과장님 「보건증 접수증도 등록 가능하게」
    let ck = 'cert'; const cf = document.getElementById('certForm'); certWarnLive('cDate', 'cExp');
    cf.querySelectorAll('[data-ck]').forEach(b => b.onclick = () => {
      ck = b.dataset.ck; const r = ck === 'recv'; cf.querySelectorAll('[data-ck]').forEach(x => x.setAttribute('aria-pressed', x === b));
      document.getElementById('cDueL').hidden = !r; document.getElementById('cDue').required = r;
      document.getElementById('cDateT').textContent = r ? '검진일(접수증의 진료일자)' : '검진일';
      document.getElementById('cPhotoT').innerHTML = r ? '접수증 사진 <small>(필수 · 보건소 진료비 영수증·접수증, 이름·진료일자·발급예정일이 보이게)</small>' : '보건증 사진 <small>(필수 · 보건증 앞면 전체가 반듯하게)</small>';
      document.getElementById('cHint').textContent = r ? '사진의 글자를 읽어 보건증 접수증인지, 이름·진료일자·발급예정일이 맞는지 확인합니다. 발급예정일이 지나면 「보건증 사진 다시 올리기」 알림이 뜹니다.' : '사진의 글자를 읽어 보건증(건강진단결과서)인지, 이름·검진일이 맞는지 확인합니다. 보건증이 아닌 사진은 저장되지 않습니다.';
      cf.querySelector('[type=submit]').textContent = r ? '접수증 저장' : '보건증 저장';
    });
    cf.onsubmit = async e => {
      e.preventDefault(); const by = needBy(document.getElementById('cBy')); if (!by) return; const r = ck === 'recv', what = r ? '접수증' : '보건증';
      const file = document.getElementById('cPhoto').files[0]; if (!file) return toast(what + ' 사진을 넣어 주세요.');
      const due = r ? document.getElementById('cDue').value : ''; if (r && !due) return toast('접수증의 발급예정일을 넣어 주세요.');
      const btn = e.target.querySelector('[type=submit]'); btn.disabled = true; btn.textContent = what + ' 사진 확인 중…';
      try { const photo = await shrink(file), cd = document.getElementById('cDate').value, w = certWarn(cd); const fc = document.getElementById('cForce'); await api('cert', { pid, kind: r ? 'recv' : 'cert', cert: cd, due, photo, by, force: !!(fc && fc.checked), foreign: document.getElementById('cForeign').checked }); await after(w ? `${what} 사진은 저장했습니다. 다만 ${w.t}` : r ? `접수증을 확인하고 저장했습니다. 발급예정일(${due})이 지나면 보건증 사진을 다시 올려 주세요.` : '보건증을 확인하고 저장했습니다.', !!w); }
      catch (err) { toast(err.message, true); btn.disabled = false; btn.textContent = what + ' 저장'; }
    };
    const mf = document.getElementById('moveForm');
    if (mf) {
      let kind = 'leave';
      mf.querySelectorAll('[data-act="mv"]').forEach(b => b.onclick = () => { kind = b.dataset.v; mf.querySelectorAll('[data-act="mv"]').forEach(x => x.setAttribute('aria-pressed', x === b)); document.getElementById('mvLeave').hidden = kind !== 'leave'; document.getElementById('mvAbs').hidden = kind !== 'absence'; document.getElementById('mvBack').hidden = kind !== 'back'; });
      mf.onsubmit = async e => {
        e.preventDefault(); const by = needBy(document.getElementById('mBy')); if (!by) return;
        const q = { kind, pid, by, reason: document.getElementById('mWhy').value, date: kind === 'back' ? document.getElementById('mBack').value : document.getElementById('mDate').value, from: document.getElementById('mFrom').value, to: document.getElementById('mTo').value };
        if (kind === 'leave' && !q.date) return toast('퇴사일을 넣어 주세요.');
        if (kind === 'absence' && (!q.from || !q.to)) return toast('휴직 기간을 넣어 주세요.');
        if (!confirm(`${p.name} ${KIND[kind]} 등록할까요?${hq ? '' : '\n본사가 확인하면 반영됩니다.'}`)) return;
        try { const o = await api('register', q); await after(o.dup ? '이미 같은 등록이 있습니다.' : hq ? '반영했습니다.' : '등록했습니다. 본사 확인을 기다립니다.'); } catch (err) { toast(err.message, true); }
      };
    }
    const ef = document.getElementById('editForm');
    if (ef) ef.onsubmit = async e => {
      e.preventDefault(); const by = needBy(document.getElementById('eBy')); if (!by) return;
      const v = id => document.getElementById(id).value, fields = { name: v('eName'), storeId: v('eStore'), job: v('eJob'), shift: v('eShift'), join: v('eJoin'), state: v('eState'), leave: v('eLeave'), memo: v('eMemo') };
      const miss = document.getElementById('eMiss'); if (p.miss) fields.miss = !!(miss && miss.checked);
      try { await api('editPerson', { pid, fields, by }); await after('고쳤습니다.'); } catch (err) { toast(err.message, true); }
    };
  }

  async function renderJoin() {
    const hq = isAdm();
    $app.innerHTML = bar('입사 등록', hq ? '본사가 넣으면 바로 재직' : '본사 확인 뒤 재직', '#/people') + `<main class="page"><form class="sheet form" id="joinForm">
      ${hq ? `<label class="fl">매장<select id="jStore" required><option value="">매장을 고르세요</option>${S.stores.filter(s => !notStore(s.id)).map(s => `<option value="${esc(s.id)}"${S.pstore === s.id ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>` : ''}
      <label class="fl">이름<input id="jName" maxlength="20" required autocomplete="off"></label>
      <label class="fl">직무<select id="jJob" required><option value="">고르세요</option>${JOBS.map(j => `<option>${esc(j)}</option>`).join('')}</select></label>
      <label class="fl">근무조<select id="jShift" required><option value="">고르세요</option>${SHIFTS.map(j => `<option>${esc(j)}</option>`).join('')}</select></label>
      <label class="fl">입사일<input type="date" id="jDate" required></label>
      <h3 class="sub">보건증 <small>있으면 검진일과 사진을 함께</small></h3>
      <label class="fl">검진일<input type="date" id="jCert" max="${todayKST()}"></label>
      <p class="note" id="jExp" role="status" hidden></p>
      <label class="fl">보건증 사진 <small>(보건증 앞면 전체가 반듯하게 · 아직 보건증이 없으면 접수증 사진)</small><input type="file" id="jPhoto" accept="image/*"></label>
      <label class="chk"><input type="checkbox" id="jRecv"> 아직 보건증이 안 나와 접수증(보건소 진료비 영수증)을 올림</label>
      <label class="fl" id="jDueL" hidden>발급예정일 <small>(접수증에 적힌 날짜)</small><input type="date" id="jDue"></label>
      <label class="chk"><input type="checkbox" id="jForeign"> 외국인 직원(보건증 이름이 영문 등으로 달라도 저장 · 검진일은 확인)</label>
      ${hq ? '<label class="chk"><input type="checkbox" id="jForce"> 글자 확인 없이 저장(본사가 사진을 직접 봄)</label>' : ''}
      <h3 class="sub"${isHr() ? ' hidden' : ''}>급여</h3>
      <div id="jPay"${isHr() ? ' hidden' : ''}><p class="loading">급여 칸 준비 중…</p></div>
      <label class="fl">등록하는 사람<input id="jBy" value="${esc(byName())}" maxlength="20" required></label>
      <p class="hint">주민번호·계좌·연락처는 넣지 않습니다.</p>
      <button class="btn pri" type="submit">입사 등록</button></form></main>`;
    // 급여 칸: 급여(관리자) 비밀번호가 있는 매장만. 없으면 본사가 넣음
    let payOn = false;
    if (isHr()) document.getElementById('jPay').innerHTML = ''; else salApi('status').then(st => {
      const box = document.getElementById('jPay'); if (!box) return;
      payOn = !!st.hasPw;
      box.innerHTML = payOn ? payFields('j', null) + `<label class="fl">관리자(급여) 비밀번호 <small>${hq ? '본사 급여 비밀번호' : '이 매장 급여 비밀번호'}</small><input id="jApw" type="password" autocomplete="off" required></label>`
        : `<p class="note">${hq ? '본사 급여 비밀번호를 먼저 정해야 급여를 넣을 수 있습니다(급여 화면).' : '이 매장 급여 비밀번호가 아직 없어 급여는 본사가 넣습니다.'}</p>`;
      bindPayFields('j');
    }).catch(err => { const box = document.getElementById('jPay'); if (box) box.innerHTML = `<p class="err">${esc(err.message)}</p>`; });
    certWarnLive('jCert', 'jExp');
    document.getElementById('jRecv').onchange = e => { document.getElementById('jDueL').hidden = !e.target.checked; };
    document.getElementById('joinForm').onsubmit = async e => {
      e.preventDefault(); const by = needBy(document.getElementById('jBy')); if (!by) return;
      const v = id => document.getElementById(id).value, sid = hq ? v('jStore') : S.ses.storeId, name = v('jName').trim();
      const file = document.getElementById('jPhoto').files[0];
      if (!!v('jCert') !== !!file) return toast('보건증은 검진일과 사진을 함께 넣어 주세요(없으면 둘 다 비워 두기).');
      const jr = document.getElementById('jRecv').checked && !!file; if (jr && !v('jDue')) return toast('접수증의 발급예정일을 넣어 주세요.');
      let pay = null;
      if (payOn) { try { pay = readPayFields('j'); } catch (err) { return toast(err.message); } if (!v('jApw')) return toast('관리자(급여) 비밀번호를 넣어 주세요.'); }
      const btn = e.target.querySelector('[type=submit]'); btn.disabled = true;
      try {
        if (pay) { btn.textContent = '관리자 비밀번호 확인 중…'; await unlockSal(v('jApw')); }
        btn.textContent = file ? '보건증 사진 확인 중…' : '저장 중…';
        const photo = await shrink(file), jf = document.getElementById('jForce');
        const o = await api('register', { kind: 'join', storeId: hq ? sid : '', name, job: v('jJob'), shift: v('jShift'), join: v('jDate'), cert: v('jCert'), due: jr ? v('jDue') : '', photo, force: !!(jf && jf.checked), foreign: document.getElementById('jForeign').checked, by });
        let msg = o.dup ? '이미 같은 사람이 등록돼 있습니다.' : hq ? '입사 등록했습니다.' : '입사 등록했습니다. 본사 확인을 기다립니다.';
        const jw = !o.dup && file && certWarn(v('jCert'));
        if (pay && !o.dup) {
          try {
            await savePayFor(sid, d => d.rows.push({ rid: 'a' + Date.now().toString(36), pid: o.person.id, no: '', name, join: v('jDate'), joinRaw: '', shift: v('jShift'), job: v('jJob'), w: pay.w, m: pay.m, y: pay.y, added: todayKST(), pending: !hq, hist: [{ at: todayKST(), what: '입사', to: pay, by }] }), v('jApw'), by, '입사 1명');
            msg += ' 급여도 저장했습니다.';
          } catch (err) { msg = '입사는 등록했지만 급여는 저장하지 못했습니다: ' + err.message; }
        }
        if (jw) msg += ' 다만 보건증은 ' + jw.t;
        closeSal(); toast(msg, true);
        S.people = null; location.hash = '#/people';
      } catch (err) { closeSal(); toast(err.message, true); btn.disabled = false; btn.textContent = '입사 등록'; }
    };
  }

  // ---------- 급여 ----------
  function closeSal() { clearTimeout(SAL.timer); for (const k in SAL) delete SAL[k]; SAL.open = false; }
  function touchSal() { clearTimeout(SAL.timer); SAL.timer = setTimeout(() => { closeSal(); if (route().p === 'pay') { toast('30분이 지나 급여 화면을 닫았습니다.', true); render(); } }, (CFG.SAL_IDLE_MIN || 30) * 60e3); }
  async function renderPay() {
    const hq = isHq();
    if (!SAL.open) {
      $app.innerHTML = bar('급여', hq ? '본사 · 전 매장' : isHr() ? '인사팀 · 전 매장' : storeName(S.ses.storeId), '#/') + `<main class="page"><div class="loading">확인 중…</div></main>`;
      let st; try { st = await salApi('status'); } catch (e) { $app.querySelector('.page').innerHTML = `<p class="err">${esc(e.message)}</p>`; return; }
      if (route().p !== 'pay') return;
      const first = hq && !st.hasPw;
      $app.querySelector('.page').innerHTML = `<form class="sheet form" id="salForm">
        <h2 class="h2 top">${first ? '본사 급여 비밀번호 정하기' : '급여 비밀번호'}</h2>
        ${!hq && !st.hasPw ? `<p class="empty">${isHr() ? '인사팀' : '이 매장'} 급여 비밀번호가 아직 정해지지 않았습니다. 본사에 문의해 주세요.</p>` : `
        ${first ? '<p class="hint">처음 한 번만 정합니다. 매장 로그인 비밀번호와 다르게, 6자 이상으로 정해 주세요. 잊으면 급여를 다시 올려야 합니다.</p>' : ''}
        ${st.lockedUntil ? `<p class="err">비밀번호를 5번 틀려 ${esc(st.lockedUntil)}까지 잠겨 있습니다.</p>` : ''}
        <label class="fl">${first ? '새 급여 비밀번호' : '급여 비밀번호'}<input id="spw" type="password" autocomplete="off" required></label>
        ${first ? '<label class="fl">한 번 더<input id="spw2" type="password" autocomplete="off" required></label><label class="fl">정하는 사람<input id="sby" value="' + esc(byName()) + '" maxlength="20" required></label>' : ''}
        <button class="btn pri" type="submit">${first ? '정하고 열기' : '급여 열기'}</button>
        <p class="hint">급여 화면은 30분 뒤 저절로 닫힙니다. 열 때마다 기록이 남습니다.</p>`}
      </form>${st.uploaded ? `<p class="hint">급여 자료 올린 때: ${esc(st.uploaded)}</p>` : hq ? '<p class="hint">아직 올린 급여 엑셀이 없습니다.</p>' : ''}`;
      const f = document.getElementById('salForm').querySelector('input') && document.getElementById('salForm');
      if (f) f.onsubmit = async e => {
        e.preventDefault(); const pw = document.getElementById('spw').value, btn = f.querySelector('[type=submit]'); btn.disabled = true; btn.textContent = '여는 중…';
        try {
          if (first) {
            if (pw !== document.getElementById('spw2').value) throw new Error('두 번 넣은 비밀번호가 다릅니다.');
            const by = needBy(document.getElementById('sby')); if (!by) throw new Error('정하는 사람 이름을 넣어 주세요.');
            const o = await salApi('unlock', { pw: '' }); if (!o.first) throw new Error('이미 본사 급여 비밀번호가 있습니다. 새로 고쳐 주세요.');
            SAL.sal = o.sal; const salt = Lock.newSalt(), wk = await Lock.wrapKeyFrom(pw, o.pepper, salt);
            await salApi('setPw', { target: 'HQ', pw, salt, wrap: {}, by });
            Object.assign(SAL, { open: true, t: 'HQ', wk, keys: {}, data: {}, payAt: {}, payN: 0, peppers: o.peppers || { HQ: o.pepper }, origRaw: null, at: '' });
            await loadPlan();
          } else await unlockSal(pw);
          touchSal(); render();
        } catch (err) { toast(err.message, true); btn.disabled = false; btn.textContent = first ? '정하고 열기' : '급여 열기'; }
      };
      return;
    }
    touchSal(); freshen();
    if (hq) return renderPayHq();
    if (isOps()) return renderPayOps();
    if (isHr()) return renderPayHr();
    const d = SAL.data[S.ses.storeId];
    $app.innerHTML = bar('급여', storeName(S.ses.storeId), '#/') + `<main class="page">
      <div class="sum"><span>${d ? '기준 ' + esc(d.dataDate || '') : ''}</span><span class="sp"></span><button class="btn sm" data-act="print">엑셀 양식으로 인쇄</button><button class="btn sm" data-act="salClose">급여 닫기</button></div>
      <div id="payEditBox"></div>
      ${d ? `<div class="paywrap">${payBlock(d, { edit: true })}</div>` : '<p class="empty">본사가 아직 이 매장 급여를 올리지 않았습니다.</p>'}</main>`;
  }
  async function unlockSal(pw) {
    const lp = isOps() ? null : loadLeft();
    const o = await salApi('unlock', { pw });
    if (o.first) throw new Error('본사 급여 비밀번호를 먼저 정해야 합니다.');
    SAL.sal = o.sal; const wk = await Lock.wrapKeyFrom(pw, o.pepper, o.salt), keys = {}, data = {};
    for (const k of o.keys) if (k.wrap) keys[k.storeId] = await Lock.unwrap(wk, k.wrap);
    if (isHr() && keys.hr && o.hr) { const m = await Lock.decJSON(keys.hr, o.hr); for (const id in m) keys[id] = Lock.b64u.dec(m[id]); }
    const payAt = {};
    let ops = null;
    for (const p of o.pay) if (keys[p.storeId] && p.storeId === 'ops') { ops = await Lock.decJSON(keys.ops, p.enc); payAt.ops = p.at; }
    for (const p of o.pay) if (keys[p.storeId] && p.storeId !== 'ops') { data[p.storeId] = await Lock.decJSON(keys[p.storeId], p.enc); payAt[p.storeId] = p.at; (data[p.storeId].rows || []).forEach((r, i) => { if (!r.rid) r.rid = 'x' + i; }); }
    let origRaw = null; if (o.origWrap) try { origRaw = await Lock.unwrap(wk, o.origWrap); } catch (e) {}
    Object.assign(SAL, { open: true, t: isHq() ? 'HQ' : S.ses.storeId, wk, keys, data, payAt, ops, payN: o.pay.filter(p => p.storeId !== 'ops').length, peppers: o.peppers || { [isHq() ? 'HQ' : S.ses.storeId]: o.pepper }, origRaw, feedSig: o.feedSig || {}, hrEnc: o.hr || '', at: o.uploaded || (o.pay[0] || {}).at || '' });
    await Promise.all([loadPlan(), lp, isOps() ? loadOpsLive().catch(e => { SAL.opsErr = e.message; }) : null]); matchPids();
    if (isHq()) { await refreshOps(pw); await publishFeeds(); await refreshHr(); }
  }

  // ---------- 퇴사자는 급여 합계에서 바로 빠짐(12-15 과장님 「수정사항은 바로 반영되게」) ----------
  // 급여 자료(엑셀)는 지우지 않고, 인원현황에서 퇴사인 사람만 화면·합계·인쇄에서 뺀다 → 복직시키면 저절로 돌아옴
  // loadLeft: 인원현황을 다시 읽음. 바뀐 게 있으면 true
  async function loadLeft() {
    let ps; try { ps = (await api('people', { storeId: '' })).people; } catch (e) { SAL.leftErr = e.message; return false; }
    const st = {}; ps.forEach(p => { st[p.id] = p.state; });
    const ch = JSON.stringify(SAL.pst || null) !== JSON.stringify(st);
    SAL.ppl = ps; SAL.pst = st; SAL.leftAt = Date.now(); SAL.leftErr = ''; return ch;
  }
  // 급여 줄 ↔ 인원현황 사람 잇기: 같은 매장·같은 이름. 같은 이름이 둘이면(예: 나갔다 다시 들어온 사람) 입사일로 가리고, 못 가리면 잇지 않음(합계에 그대로 둠)
  // 인원현황 입사일이 하루 다르게 저장된 사람이 있어 하루 차이까지 같은 날로 봄
  // 급여 엑셀에는 「이름(직함)」「이름(영문)」처럼 괄호가 붙은 사람이 있어 괄호는 빼고 견줌
  const nmKey = s => String(s || '').replace(/[(（][^)）]*[)）]?/g, '').replace(/\s+/g, ''), nearDay = (a, b) => !!a && !!b && Math.abs(new Date(a) - new Date(b)) <= 864e5;
  function matchPids() {
    if (!SAL.ppl || !SAL.data) return;
    for (const sid in SAL.data) {
      const rows = SAL.data[sid].rows || [], ps = SAL.ppl.filter(p => p.storeId === sid), used = new Set(rows.map(r => r.pid).filter(Boolean));
      const take = (r, l) => { if (!l.length) return; const p = l.find(x => x.state !== '퇴사') || l[0]; r.pid = p.id; used.add(p.id); };
      const cand = r => ps.filter(p => !used.has(p.id) && nmKey(p.name) === nmKey(r.name));
      rows.forEach(r => { if (!r.pid) take(r, cand(r).filter(p => nearDay(p.join, r.join))); });
      rows.forEach(r => { if (!r.pid) { const c = cand(r); if (c.length === 1 && ps.filter(p => nmKey(p.name) === nmKey(r.name)).length === 1) take(r, c); } });
    }
  }
  const isLeft = r => !!(r.pid && SAL.pst && SAL.pst[r.pid] === '퇴사');
  const liveRows = d => ((d && d.rows) || []).filter(r => !isLeft(r));
  // 매장 하나의 합계(사람 모두)와 직원별 몫을 매장 열쇠에서 나온 열쇠로 잠금. 운영팀은 합계에서 퇴사가 확인된 사람 몫만 받아 뺌
  async function feedOf(sid, d, raw) {
    const c = paySum(d, sid, true), base = { id: sid, total: c.total, count: c.count, pt: c.pt, ym: c.ym, minUp27: c.minUp27, up27n: c.up27n, under26: c.under26, prev: d.prev || null }, per = {};
    (d.rows || []).filter(r => r.pid).forEach(r => { const x = paySum(Object.assign({}, d, { rows: [r] }), sid, true), o = per[r.pid] = per[r.pid] || [0, 0, 0, 0, 0, 0]; [x.count, x.total, x.pt, x.minUp27, x.up27n, x.under26].forEach((v, i) => { o[i] += v; }); });
    const k = await Lock.feedKey(raw, sid), ids = Object.keys(per).sort(), left = {};
    for (const id of ids) left[id] = await Lock.encJSON(k, per[id]);
    return { sig: await Lock.mark(k, JSON.stringify([base, ids.map(id => [id, per[id]])])), base: await Lock.encJSON(k, base), left };
  }
  // 본사: 아직 안 올렸거나 달라진 매장 합계만 다시 올림
  async function publishFeeds() {
    try {
      const out = {}, sigs = {};
      for (const sid in SAL.data) { const f = await feedOf(sid, SAL.data[sid], SAL.keys[sid]), at = SAL.payAt[sid], was = (SAL.feedSig || {})[sid]; if (was && was.at === at && was.sig === f.sig) continue; out[sid] = Object.assign({ at }, f); sigs[sid] = { at, sig: f.sig }; }
      if (!Object.keys(out).length) return;
      const r = await salApi('saveFeeds', { feeds: out }); SAL.feedSig = SAL.feedSig || {}; (r.done || []).forEach(id => { SAL.feedSig[id] = sigs[id]; });
    } catch (err) { toast('운영팀 합계를 새로 보내지 못했습니다: ' + err.message, true); }
  }
  // 운영팀: 지금 합계(매장이 고친 급여·퇴사 확인이 바로 보임)
  async function loadOpsLive() {
    const old = SAL.ops; if (!old || !old.fk) return false;
    const l = await api('left'), o = await salApi('opsFeed', { ids: l.ids, at: l.at, sig: l.sig }), got = {};
    for (const f of o.feeds) {
      if (!old.fk[f.storeId]) continue; const k = Lock.b64u.dec(old.fk[f.storeId]), b = await Lock.decJSON(k, f.base);
      for (const e of f.left) { const v = await Lock.decJSON(k, e); ['count', 'total', 'pt', 'minUp27', 'up27n', 'under26'].forEach((n, i) => { b[n] -= v[i]; }); }
      got[f.storeId] = b;
    }
    const ord = S.stores.map(x => x.id), all = Object.assign({}, Object.fromEntries((old.stores || []).map(x => [x.id, x])), got);
    const next = Object.keys(all).sort((a, b) => ord.indexOf(a) - ord.indexOf(b)).map(id => all[id]), ch = JSON.stringify(next) !== JSON.stringify(SAL.opsLive || null);
    SAL.opsLive = next; SAL.opsErr = ''; SAL.leftAt = Date.now(); return ch;
  }
  // 급여 화면이 열려 있는 동안 다시 읽기: 화면에 들어올 때·앱으로 돌아올 때·1분마다. 고치는 중이면 다음에
  async function freshen(force) {
    if (!SAL.open || SAL.fresh || (!force && Date.now() - (SAL.leftAt || 0) < 3000)) return;
    SAL.fresh = true; const me = SAL.sal;
    try {
      const ch = isOps() ? await loadOpsLive() : await loadLeft(); if (!SAL.open || SAL.sal !== me) return;
      if (!isOps()) matchPids(); if (ch) SAL.dirty = true;
      if ((SAL.dirty || force) && route().p === 'pay' && !document.querySelector('#payEditBox form, #hqPanel *')) { SAL.dirty = false; if (isOps()) renderPayOps(); else render(); }
    } catch (e) { if (SAL.open) { SAL.opsErr = e.message; if (isOps() && route().p === 'pay') renderPayOps(); } }
    finally { SAL.fresh = false; if (SAL.open) SAL.leftAt = Date.now(); else ['fresh', 'ppl', 'pst', 'leftAt', 'opsLive', 'opsErr', 'leftErr'].forEach(k => delete SAL[k]); }
  }
  const freshTick = () => { if (SAL.open && route().p === 'pay' && document.visibilityState === 'visible') freshen(); };
  setInterval(freshTick, 60e3); document.addEventListener('visibilitychange', freshTick);
  // 운영팀용 묶음: 매장별 합계 열쇠(fk)와 그때 합계. 본사 화면이 만들어 운영팀 열쇠로 잠가 둠. 이름·개인 급여는 넣지 않음
  function opsSummary(data) {
    const ord = S.stores.map(x => x.id);
    return { stores: Object.keys(data).filter(id => id !== 'ops').sort((a, b) => ord.indexOf(a) - ord.indexOf(b)).map(id => { const c = paySum(data[id], id); return { id, total: c.total, count: c.count, pt: c.pt, ym: c.ym, minUp27: c.minUp27, up27n: c.up27n, under26: c.under26, prev: data[id].prev || null }; }) };
  }
  async function opsFk(sum) { const fk = {}; for (const x of sum.stores) if (SAL.keys[x.id]) fk[x.id] = Lock.b64u.enc(await Lock.feedKey(SAL.keys[x.id], x.id)); return fk; }
  async function opsEnc(sum) { sum.fk = await opsFk(sum); let raw = SAL.keys.ops, newKey = null; if (!raw) { raw = Lock.newRaw(); newKey = { hq: await Lock.wrap(SAL.wk, raw) }; } return { raw, newKey, enc: await Lock.encJSON(raw, Object.assign({ at: new Date().toLocaleString('sv-SE') }, sum)) }; }
  // 매장이 새로 생겨 열쇠가 달라졌을 때만 다시 잠가 올림(합계 자체는 매장별로 따로 올라감, 실패해도 급여 화면은 그대로 열림)
  async function refreshOps(pw) {
    try {
      const sum = opsSummary(SAL.data); if (!sum.stores.length || (SAL.ops && JSON.stringify(SAL.ops.fk) === JSON.stringify(await opsFk(sum)))) return;
      const e = await opsEnc(sum), r = await salApi('savePay', { storeId: 'ops', enc: e.enc, base: (SAL.payAt || {}).ops || '', pw, by: byName() || '본사', what: '운영팀 합계 갱신', newKey: e.newKey });
      SAL.keys.ops = e.raw; SAL.ops = Object.assign({ at: r.at }, sum); SAL.payAt.ops = r.at; if (r.pepper) SAL.peppers.ops = r.pepper;
    } catch (err) { console.warn('운영팀 합계 갱신 못 함', err && err.message); }
  }
  // 인사팀용 묶음: 매장 급여 열쇠 모두를 인사팀 열쇠로 잠금. 매장이 새로 생겼을 때만 다시 올림
  async function refreshHr() {
    try {
      const ids = Object.keys(SAL.keys).filter(id => !notStore(id)).sort(); if (!ids.length) return;
      const m = Object.fromEntries(ids.map(id => [id, Lock.b64u.enc(SAL.keys[id])]));
      let raw = SAL.keys.hr, newKey; if (!raw) { raw = Lock.newRaw(); newKey = { hq: await Lock.wrap(SAL.wk, raw) }; }
      else if (SAL.hrEnc) { try { if (JSON.stringify(await Lock.decJSON(raw, SAL.hrEnc)) === JSON.stringify(m)) return; } catch (e) {} }
      const enc = await Lock.encJSON(raw, m), r = await salApi('saveHr', { enc, newKey });
      SAL.keys.hr = raw; SAL.hrEnc = enc; SAL.peppers.hr = r.pepper;
    } catch (err) { console.warn('인사팀 열쇠 묶음 갱신 못 함', err && err.message); }
  }
  async function loadPlan() { if (isHr()) { SAL.plan = null; return; } try { SAL.plan = (await api('plan')).plan; } catch (e) { SAL.plan = null; } }

  // ---------- 급여 비교(12-14 과장님): 전월 대비 증감 · 2027 사업계획 인건비 대비 ----------
  // 기준 달 = 급여 기준일(없으면 파일 이름의 날짜). 전월 = 지난달 급여를 올렸을 때 그 합계를 이번 급여 안에(잠근 채로) 같이 둔 것
  // 엑셀 안 「Data : 26.10.01」은 안 고쳐진 채 오기도 해서(12월 파일도 10.01) 파일 이름의 날짜(…_20261201…)를 먼저 씀
  const ymOf = d => { const f = String((d && d.file) || '').match(/(20\d\d)(\d\d)\d\d/); if (f) return f[1] + '-' + f[2]; const m = String((d && d.dataDate) || '').match(/(\d{2,4})[.\-\/년\s]+(\d{1,2})/); return m ? (m[1].length === 2 ? '20' + m[1] : m[1]) + '-' + ('0' + m[2]).slice(-2) : ''; };
  const ymLabel = ym => ym ? `${ym.slice(2, 4)}년 ${+ym.slice(5, 7)}월` : '';
  const prevYm = ym => { if (!ym) return ''; const y = +ym.slice(0, 4), m = +ym.slice(5, 7); return m === 1 ? (y - 1) + '-12' : y + '-' + ('0' + (m - 1)).slice(-2); };
  // 4대보험 요율(근로자+회사 합계, %) — 12-14 과장님: 국민연금 9.75→10%(27년 확정)·건강 7.19% 유지·고용 1.8→2%(27년 예상)·산재 1% 유지
  // 회사 부담 = 국민연금·건강·고용 절반 + 산재 전부(26년 10.37%, 27년 10.595%). 장기요양·상하한액은 넣지 않음
  const INS = { 2026: { np: 9.75, hi: 7.19, ei: 1.8, ia: 1 }, 2027: { np: 10, hi: 7.19, ei: 2, ia: 1 } };
  const coRate = y => { const i = INS[y] || INS[y < 2026 ? 2026 : 2027]; return i.np / 2 + i.hi / 2 + i.ei / 2 + i.ia; };
  // 최저임금(시급). 근로계약서 「급여테이블2026(일반 근로계약서)」(12-14 과장님 「급여에 참고해」): 월급 = 계약 시간(기본 209 + 연장·휴일 가산) × 최저시급 근처
  //  종일: 가장 낮은 표 242시간(기본+평일연장) ~ 가장 높은 표 303.5시간(숙성육관 298.5시간), 반일: 118시간(연차 미발생은 124시간)
  //  → 그 사람의 계약 시간 = 월급 ÷ 26년 최저시급(표 범위 안으로), 27년에 필요한 월급 = 계약 시간 × 27년 최저시급
  const MINW = { 2026: 10320, 2027: 10700 };
  const CT = { 종일: { lo: 242, hi: 303.5 }, 반일: { lo: 118, hi: 124 } }, ctOf = (r, sid) => { const c = CT[r.shift]; return c && { lo: c.lo, hi: r.shift === '종일' && sid === 'mapo' ? 298.5 : c.hi }; };
  // 기준 시급: 급여가 26년 자료면 26년 최저시급으로 계약 시간을 구하고, 27년 자료면 이미 27년 시급이라 가장 낮은 표 아래만 올림
  const need27 = (r, sid, yr) => { const c = ctOf(r, sid); if (!c || typeof r.m !== 'number') return 0; const h = Math.min(c.hi, Math.max(c.lo, r.m / (MINW[yr] || MINW[2026]))); return Math.max(0, Math.round(h * MINW[2027]) - r.m); };
  // ⚠ = 26년 최저 월급(최저시급 × 209시간) 미만 종일 근무자(12-14 과장님: 계약서 기준은 27년 예상에만)
  const minMonth = y => MINW[y] * 209, under26 = r => r.shift === '종일' && typeof r.m === 'number' && r.m < minMonth(2026);
  // 27년 예상은 27년 1월 급여부터 보임(12-14 과장님 「12월까지는 26년 기준」)
  const show27 = ym => String(ym || '') >= '2027-01';
  // 파트타임(12-15 과장님 「정규직·파트타임 인원수 비율」) = 직무 「홀사원 (P.T)」이거나 근무조가 종일이 아닌 사람(반일·오전·오후), 나머지는 정규직
  const isPT = r => /P\.?T/i.test(r.job || '') || (!!r.shift && r.shift !== '종일');
  const paySum = (d, id, all) => {  // all = 퇴사자도 넣어서(운영팀 합계 만들 때만)
    const rows = all ? (d && d.rows) || [] : liveRows(d), sid = (d && d.storeId) || id, yr = +String(ymOf(d)).slice(0, 4) || 2026, nd = rows.map(r => need27(r, sid, Math.min(yr, 2027)));
    return { ym: ymOf(d), date: (d && d.dataDate) || '', total: rows.reduce((t, r) => t + (typeof r.m === 'number' ? r.m : 0), 0), count: rows.length, pt: rows.filter(isPT).length,
      minUp27: nd.reduce((t, v) => t + v, 0), up27n: nd.filter(v => v > 0).length, under26: rows.filter(under26).length };
  };
  const sgn = (n, f) => (n > 0 ? '+' : n < 0 ? '−' : '') + f(Math.abs(n));
  function payCmp(d) { return cmpOf(d.storeId, paySum(d), d.prev); }
  function cmpOf(id, cur, prev) {
    const pv = prev && prev.total != null ? prev : null, pl = SAL.plan && SAL.plan.stores && SAL.plan.stores[id], mon = +cur.ym.slice(5, 7) || 0, yr = +cur.ym.slice(0, 4) || 0;
    // 계획 달 = 급여 기준 달: 26년은 「2026년 손익계획」, 27년부터는 「2027년 사업계획」 인건비 줄
    const plan = pl && mon ? ((yr <= 2026 ? pl.y2026 : pl.y2027) || [])[mon - 1] || null : null, rate = coRate(yr || 2026), burden = Math.round(cur.total * rate / 100);
    const fc27 = Math.round((cur.total + (cur.minUp27 || 0)) * (1 + coRate(2027) / 100));
    // 전월 = 손익실적 파일의 전달 「인건비」 줄(천원→원)만 — 12-14 과장님 「11월 자료에서 인건비만 빼서 전월 자료로」
    // 손익 자료가 없는 달만 지난달 급여 엑셀(전월 비교용)로. 인원 증감은 손익에 인원이 없어 지난달 엑셀이 있을 때만
    const aym = cur.ym ? prevYm(cur.ym) : '', av = aym && SAL.plan && SAL.plan.act && SAL.plan.act[aym] && SAL.plan.act[aym][id];
    const pc = pv && pv.count != null && (!av || pv.ym === aym) ? pv.count : null;
    const p0 = av ? { ym: aym, total: av[0] * 1000, count: pc, src: '손익' } : pv;
    return { cur, pv: p0, yr, rate, burden, all: cur.total + burden, fc27, diff: p0 ? cur.total - p0.total : null, dpct: p0 && p0.total ? (cur.total - p0.total) / p0.total * 100 : null, dcnt: p0 && p0.count != null ? cur.count - p0.count : null, mon, plan, ppct: plan ? cur.total / 1000 / plan * 100 : null };
  }
  function cmpLine(d) {
    const c = payCmp(d);
    const a = c.pv ? `${c.pv.ym && c.pv.ym !== prevYm(c.cur.ym) ? '비교 달' : '전월'}(${esc(ymLabel(c.pv.ym) || c.pv.date)}${c.pv.src === '손익' ? ' 손익 인건비' : ''}) ${won(c.pv.total)}원${c.pv.count != null ? ` · ${c.pv.count}명` : ''} → <b>${sgn(c.diff, won)}원</b>${c.dpct != null ? ` (${sgn(c.dpct, x => x.toFixed(1))}%)` : ''}${c.dcnt != null ? ` · 인원 ${sgn(c.dcnt, String)}명` : ''}` : '전월 자료 없음';
    const b = c.plan ? `${String(c.yr).slice(2)}년 ${c.mon}월 계획 인건비 ${won(c.plan)}천원 대비 <b class="${c.ppct > 100 ? 'err' : ''}">${c.ppct.toFixed(1)}%</b>` : (SAL.plan ? '사업계획 인건비 없음' : '사업계획을 불러오지 못했습니다');
    const k = `4대보험(회사 부담 ${c.rate.toFixed(3).replace(/0+$/, '')}%) ${won(c.burden)}원 → 총 인건비 <b>${won(c.all)}원</b>` + (!show27(c.cur.ym) ? '' : ` · 27년 예상 ${won(c.fc27)}원 <small>(최저임금 ${won(MINW[2027])}원·27년 요율${c.cur.up27n ? `, ${c.cur.up27n}명을 계약 시간 × 27년 최저시급까지 올림` : ''})</small>`);
    const w = c.cur.under26 ? `<br><span class="err">26년 최저 월급(${won(minMonth(2026))}원) 미만 종일 근무자 ${c.cur.under26}명 — 확인 필요</span>` : '';
    return a + '<br>' + b + '<br>' + k + w;
  }
  function payCmpTable(ids, list) {
    const L = list || ids.map(id => ({ id, c: payCmp(SAL.data[id]) })), T = k => L.reduce((t, x) => t + (x.c[k] || 0), 0);
    const tc = L.reduce((t, x) => t + x.c.cur.total, 0), tb = T('burden'), tf = T('fc27'), yrs = [...new Set(L.map(x => x.c.yr).filter(Boolean))], tp = L.every(x => x.c.pv) ? L.reduce((t, x) => t + x.c.pv.total, 0) : null, tpl = L.every(x => x.c.plan) ? T('plan') : null;
    const mons = [...new Set(L.map(x => x.c.mon).filter(Boolean))], pms = [...new Set(L.filter(x => x.c.pv).map(x => x.c.pv.ym))];
    const yl = yrs.length === 1 ? String(yrs[0]).slice(2) + '년 ' : '', s27 = L.some(x => show27(x.c.cur.ym));
    // 12-14 과장님 「PC·모바일 가독성이 너무 떨어져」: 금액은 천원(계획과 같은 단위), 칸 묶음 머리, 증감 색, 계획 대비 막대, 휴대폰은 매장 카드
    const K = v => won(Math.round(v / 1000)), ud = n => n > 0 ? 'up' : n < 0 ? 'down' : '';
    const pc = p => p == null ? '' : p > 100 ? 'over' : p >= 95 ? 'near' : 'ok', pbar = (p, cls) => p == null ? '' : `<span class="${cls || 'pbar'} ${pc(p)}"><i style="width:${Math.min(100, p).toFixed(1)}%"></i></span>`;
    const wb = c => c.cur.under26 ? ` <span class="wb" title="26년 최저 월급 미만 종일 근무자">⚠ ${c.cur.under26}</span>` : '';
    const pvh = pms.length === 1 && pms[0] ? `${esc(ymLabel(pms[0]))}${L.every(x => !x.c.pv || x.c.pv.src === '손익') ? ' 손익 인건비' : ''}` : '';
    const tn = L.reduce((t, x) => t + x.c.cur.count, 0), tpt = L.every(x => x.c.cur.pt != null) ? L.reduce((t, x) => t + x.c.cur.pt, 0) : null;
    // 정규직 · 파트타임 = 사람 수 + 인원 중 비율
    const pr = (n, all) => all ? ` <small class="rt">${Math.round(n / all * 100)}%</small>` : '', ptCells = (n, pt) => pt == null ? '<td class="n">-</td><td class="n">-</td>' : `<td class="n">${n - pt}${pr(n - pt, n)}</td><td class="n">${pt}${pr(pt, n)}</td>`;
    const mh = `${yl}${mons.length === 1 ? mons[0] + '월' : ''}`.trim(), tpp = tpl ? tc / 1000 / tpl * 100 : null, tpd = tp != null ? (tc - tp) / tp * 100 : null;
    // 휴대폰 한 줄용 짧은 매장 이름: 대송참숯 광화문점 → 대송 광화문
    const shortStore = id => storeName(id).replace(/참숯|한우|소갈비/g, '').replace(/역?점$/, '').replace(/\s+/g, ' ').trim();
    // 휴대폰: 매장별 한 줄(12-14 과장님 「모바일도 매장별 한줄요약으로」) — 매장 · 총 인건비 · 전월 증감률 · 계획 대비
    const line = (name, c, tot) => `<div class="cl${tot ? ' tot' : ''}"><span class="cl-nm"><span class="cl-n1"><i>${name}</i>${tot ? '' : wb(c)}</span>${c.n ? `<small class="cl-pt">정규 ${c.n - c.pt} · 파트 ${c.pt}(${Math.round(c.pt / c.n * 100)}%)</small>` : ''}</span><span class="n cl-v">${K(c.all)}</span><span class="cl-d ${c.pv ? ud(c.diff) : ''}">${c.dpct != null ? sgn(c.dpct, x => x.toFixed(1)) + '%' : '-'}</span><span class="cl-p ${pc(c.ppct)}">${c.ppct != null ? c.ppct.toFixed(1) + '%' : '-'}</span></div>`;
    return `<section class="sheet cmp-wrap"><h2 class="h2 top">매장별 인건비 비교 <small>${mh ? mh + ' 급여 · ' : ''}단위 천원${s27 ? ' · 27년 예상' : ''}</small></h2>
      <div class="tw"><table class="mini cmp"><thead>
        <tr class="grp"><th aria-hidden="true"></th><th colspan="6" class="gs">이번 달${mh ? ` <small>${mh}</small>` : ''}</th><th colspan="3" class="gs">전월 대비${pvh ? ` <small>${pvh}</small>` : ''}</th><th colspan="2" class="gs">계획 대비${mh ? ` <small>${mh} 계획</small>` : ''}</th>${s27 ? '<th class="gs">27년 예상</th>' : ''}</tr>
        <tr><th>매장</th><th class="gs">급여</th><th title="회사가 내는 4대보험">4대보험</th><th>총 인건비</th><th>인원</th><th title="종일 근무(홀사원 P.T 빼고)">정규직</th><th title="홀사원(P.T)·반일·오전·오후">파트타임</th><th class="gs">전월</th><th>증감</th><th>증감률</th><th class="gs">계획</th><th title="급여 합계 ÷ 계획">계획 대비</th>${s27 ? '<th class="gs">총 인건비</th>' : ''}</tr></thead><tbody>
      ${L.map(({ id, c }) => `<tr><td>${esc(storeName(id))}${wb(c)}</td><td class="n gs">${K(c.cur.total)}</td><td class="n">${K(c.burden)}</td><td class="n all">${K(c.all)}</td><td class="n">${c.cur.count}${c.dcnt != null ? ` <small>(${sgn(c.dcnt, String)})</small>` : ''}</td>${ptCells(c.cur.count, c.cur.pt)}<td class="n gs">${c.pv ? K(c.pv.total) : '-'}</td><td class="n ${c.pv ? ud(c.diff) : ''}">${c.pv ? sgn(c.diff, K) : '-'}</td><td class="n ${c.pv ? ud(c.diff) : ''}">${c.dpct != null ? sgn(c.dpct, x => x.toFixed(1)) + '%' : '-'}</td><td class="n gs">${c.plan ? won(c.plan) : '-'}</td><td class="n pct${c.ppct > 100 ? ' err' : ''}">${c.ppct != null ? pbar(c.ppct) + c.ppct.toFixed(1) + '%' : '-'}</td>${s27 ? `<td class="n gs">${K(c.fc27)}</td>` : ''}</tr>`).join('')}
      </tbody><tfoot><tr><th>합계</th><td class="n gs">${K(tc)}</td><td class="n">${K(tb)}</td><td class="n all">${K(tc + tb)}</td><td class="n">${tn}</td>${ptCells(tn, tpt)}<td class="n gs">${tp != null ? K(tp) : '-'}</td><td class="n">${tp != null ? sgn(tc - tp, K) : '-'}</td><td class="n">${tpd != null ? sgn(tpd, x => x.toFixed(1)) + '%' : '-'}</td><td class="n gs">${tpl ? won(tpl) : '-'}</td><td class="n">${tpp != null ? tpp.toFixed(1) + '%' : '-'}</td>${s27 ? `<td class="n gs">${K(tf)}</td>` : ''}</tr></tfoot></table></div>
      <div class="cmpc"><div class="cl hd"><span class="cl-nm">매장</span><span class="cl-v">총 인건비</span><span class="cl-d">전월</span><span class="cl-p">계획 대비</span></div>${L.map(({ id, c }) => line(esc(shortStore(id)), Object.assign({ n: c.cur.pt != null ? c.cur.count : 0, pt: c.cur.pt }, c))).join('')}${line('합계', { n: tpt != null ? tn : 0, pt: tpt, all: tc + tb, ppct: tpp, pv: tp != null ? { total: tp } : null, diff: tp != null ? tc - tp : 0, dpct: tpd }, true)}</div>
      <details class="hint cmp-how"><summary>계산 방법 보기</summary>표의 금액은 <b>천원</b> 단위입니다(원 단위는 매장별 급여표 아래 비교 줄에). 계획은 급여 기준 달과 같은 달의 <b>인건비</b> 줄(천원, 4대보험·퇴직급여는 계획에서 따로라 급여 합계와 견줌)입니다 — 26년은 「2026년 손익계획」, 27년부터는 「2027년 사업계획」.<br>
      4대보험 = 회사가 내는 몫 = 급여 합계 × (국민연금·건강·고용 절반 + 산재): 26년 국민연금 9.75%·건강 7.19%·고용 1.8%·산재 1% → ${coRate(2026).toFixed(2)}%, 27년 국민연금 10%·건강 7.19%·고용 2%(예상)·산재 1% → ${coRate(2027).toFixed(3)}%. 장기요양보험·보험료 상하한은 넣지 않았습니다.<br>
      ${s27 ? `27년 예상 = 근로계약서 급여테이블 기준으로 올린 급여 + 27년 요율 4대보험. 계약서 월급은 「계약 시간(기본 209시간 + 연장·휴일 가산) × 최저시급」이라, 사람마다 계약 시간 = 월급 ÷ 26년 최저시급(${won(MINW[2026])}원)으로 보고(종일 242~303.5시간, 숙성육관 ~298.5시간, 반일 118~124시간) 27년 최저시급(${won(MINW[2027])}원)을 곱한 값보다 적으면 그만큼 올립니다. 오전·오후는 그대로 둡니다.<br>` : '26년 12월 급여까지는 26년 기준(최저시급·보험 요율)만 보이고, 27년 예상은 27년 1월 급여부터 보입니다.<br>'}정규직·파트타임 = 지금 급여표의 사람 수와 인원 중 비율입니다. 파트타임은 직무가 「홀사원 (P.T)」이거나 근무조가 반일·오전·오후인 사람, 나머지(종일)는 정규직입니다.<br>⚠ = 26년 최저 월급(최저시급 ${won(MINW[2026])}원 × 209시간 = ${won(minMonth(2026))}원) 미만 종일 근무자 수.<br>
      전월 = 「04_손익실적」 법인 파일의 매장 시트에서 급여 기준 달 바로 전달 실적의 <b>인건비</b> 줄(퇴직급여·복리후생비 빼고, 천원을 원으로). 손익 자료가 없는 달만 지난달 급여 엑셀과 견줍니다. 인원 증감은 지난달 급여 엑셀이 있을 때만 보입니다.${SAL.plan && SAL.plan.at ? ' 계획 읽은 때 ' + esc(SAL.plan.at) + '.' : ''} 월 급여 합계는 지금 화면의 월급(수정·입사 반영) 합계입니다.</details></section>`;
  }

  // 연봉 칸이 비었고 월이 있으면 월×12(12-14 과장님 「월×12로 채워」 — 12월 엑셀에 연봉 빈 사람 5명)
  const yOf = r => typeof r.y === 'number' ? r.y : typeof r.m === 'number' ? r.m * 12 : r.y;
  const waiting = r => r.pid && SAL.pst && SAL.pst[r.pid] ? SAL.pst[r.pid] === '입사 확인 대기' : !!r.pending;
  // No 는 엑셀 양식의 자리 번호(건너뜀·입사자는 빈칸) 대신 위에서부터 1, 2, 3…(12-16 과장님). 같은 직무 안에서는 입사일 순 — 인원현황 인쇄와 같음
  const byJoin = (a, b) => String(a.join || '9999').localeCompare(String(b.join || '9999'));
  // 엑셀과 같은 칸: No · 성명 · 입사일 · 근무조 · 주 · 월 · 연봉, 직무별 줄
  function payBlock(d, opt) {
    const ed = !!(opt && opt.edit), cols = d.cols && d.cols.length === 7 ? d.cols : ['No', '성명', '입사일', '근무조', '주', '월', '연봉'];
    let no = 0; const rows = liveRows(d), gone = ed || (opt && opt.view) ? (d.rows || []).filter(isLeft) : [], jobs = []; rows.forEach(r => { if (jobs.indexOf(r.job) < 0) jobs.push(r.job); });
    jobs.sort((a, b) => (JOBS.indexOf(a) < 0 ? 99 : JOBS.indexOf(a)) - (JOBS.indexOf(b) < 0 ? 99 : JOBS.indexOf(b)));
    const sum = k => rows.reduce((t, r) => { const v = k === 'y' ? yOf(r) : r[k]; return t + (typeof v === 'number' ? v : 0); }, 0);
    const by = s => rows.filter(r => r.shift === s).length, hall = rows.filter(r => HALL.indexOf(r.job) >= 0), kit = rows.filter(r => HALL.indexOf(r.job) < 0);
    return `<table class="pay"><caption>${esc(d.label || storeName(d.storeId))}</caption>
      <thead><tr><th>직무</th>${cols.map(c => `<th>${esc(c)}</th>`).join('')}${ed ? '<th></th>' : ''}</tr></thead><tbody>
      ${jobs.map(j => rows.filter(r => r.job === j).sort(byJoin).map((r, i, a) => `<tr${i === 0 ? ' class="jfirst"' : ''}>${i === 0 ? `<th class="job" rowspan="${a.length}">${esc(j)}</th>` : ''}<td>${++no}</td><td class="nm">${esc(r.name)}</td><td>${opt && opt.view && /^20\d\d-/.test(r.join || '') ? `<span class="yy">20</span>${esc(r.join.slice(2))}` : esc(r.join || r.joinRaw)}</td><td>${esc(r.shift)}</td><td class="n">${won(r.w)}</td><td class="n">${won(r.m)}</td><td class="n"${typeof r.y !== 'number' && typeof r.m === 'number' ? ' title="엑셀에 연봉이 비어 월×12로 채움"' : ''}>${won(yOf(r))}</td>${ed ? `<td class="ed">${r.added ? `<span class="badge ${waiting(r) ? 'b-wait' : 'b-abs'}">${waiting(r) ? '확인 전' : '신규'}</span>` : ''}${r.hist && r.hist.some(h => h.what === '수정') ? '<span class="badge b-abs">변동</span>' : ''}<button type="button" class="btn sm" data-act="payEdit" data-sid="${esc(d.storeId)}" data-rid="${esc(r.rid)}">수정</button></td>` : ''}</tr>`).join('')).join('')}
      </tbody><tfoot>
        <tr><th>합계</th><td colspan="4">${rows.length}명</td><td class="n">${won(sum('w'))}</td><td class="n">${won(sum('m'))}</td><td class="n">${won(sum('y'))}</td>${ed ? '<td></td>' : ''}</tr>
        <tr><th>현재 인원</th><td colspan="${7 + ed}">종일 ${by('종일')} · 반일 ${by('반일')} · 오전 ${by('오전')} · 오후 ${by('오후')} · 총 ${rows.length}</td></tr>
        <tr><th>홀 / 주방</th><td colspan="${7 + ed}">홀 ${hall.length}명 · 월 ${won(hall.reduce((t, r) => t + (+r.m || 0), 0))} / 주방 ${kit.length}명 · 월 ${won(kit.reduce((t, r) => t + (+r.m || 0), 0))}</td></tr>
        ${gone.length ? `<tr class="gone"><th>퇴사 제외</th><td colspan="${7 + ed}">${gone.map(r => esc(r.name) + ' <small>' + esc(r.job) + '</small>').join(', ')} — 인사행정에서 퇴사로 확인돼 합계에서 뺐습니다.</td></tr>` : ''}
        ${(ed || (opt && opt.view)) && SAL.leftErr ? `<tr><th>알림</th><td colspan="${7 + ed}" class="err">인사행정을 읽지 못해 퇴사자가 빠지지 않았을 수 있습니다.</td></tr>` : ''}
        ${ed ? `<tr class="cmp"><th>비교</th><td colspan="${7 + ed}">${cmpLine(d)}</td></tr>` : ''}
      </tfoot></table>`;
  }
  // 급여 입력 칸(입사·수정 같이 씀): 주 근무일수 · 월급(원) · 연봉(월×12 자동)
  function payFields(px, r) {
    const w = r && typeof r.w === 'number' ? r.w : 5, m = r && typeof r.m === 'number' ? r.m : '';
    return `<label class="fl">주 근무일수<select id="${px}W">${[1, 2, 3, 4, 5, 6, 7].map(n => `<option value="${n}"${n === w ? ' selected' : ''}>주 ${n}일</option>`).join('')}</select></label>
      <label class="fl">월 급여 <small>(원)</small><input id="${px}M" inputmode="numeric" autocomplete="off" value="${m === '' ? '' : won(m)}" required></label>
      <p class="hint" id="${px}Y">연봉(월 × 12): ${m === '' ? '-' : won(m * 12) + '원'}</p>`;
  }
  function bindPayFields(px) {
    const mi = document.getElementById(px + 'M'); if (!mi) return;
    mi.oninput = () => { const n = Number(mi.value.replace(/[^0-9]/g, '')); document.getElementById(px + 'Y').textContent = '연봉(월 × 12): ' + (n ? won(n * 12) + '원' : '-'); };
    mi.onblur = () => { const n = Number(mi.value.replace(/[^0-9]/g, '')); if (n) mi.value = won(n); };
  }
  function readPayFields(px) {
    const m = Number(document.getElementById(px + 'M').value.replace(/[^0-9]/g, '')), w = Number(document.getElementById(px + 'W').value);
    if (!m) throw new Error('월 급여를 넣어 주세요.');
    if (m < 100000 || m > 50000000) throw new Error('월 급여는 원 단위로 넣어 주세요(예: 2,800,000).');
    return { w, m, y: m * 12 };
  }
  // 한 매장 급여를 고쳐 다시 잠가 올림. 관리자(급여) 비밀번호는 저장소가 매번 다시 확인한다.
  async function savePayFor(sid, mutate, pw, by, what) {
    let raw = SAL.keys && SAL.keys[sid], newKey = null;
    if (!raw) { if (!isHq()) throw new Error('이 매장 급여 열쇠가 없습니다. 본사에 문의해 주세요.'); raw = Lock.newRaw(); newKey = { hq: await Lock.wrap(SAL.wk, raw) }; }
    const d = JSON.parse(JSON.stringify(SAL.data[sid] || { storeId: sid, label: storeName(sid), cols: ['No', '성명', '입사일', '근무조', '주', '월', '연봉'], rows: [], dataDate: '' }));
    mutate(d);
    const enc = await Lock.encJSON(raw, d), feed = await feedOf(sid, d, raw);
    const r = await salApi('savePay', { storeId: sid, enc, base: (SAL.payAt || {})[sid] || '', pw, by, what, newKey, feed });
    (SAL.feedSig = SAL.feedSig || {})[sid] = { at: r.at, sig: feed.sig };
    SAL.keys[sid] = raw; SAL.data[sid] = d; (SAL.payAt = SAL.payAt || {})[sid] = r.at; if (r.pepper) SAL.peppers[sid] = r.pepper;
    if (isHq()) { await refreshOps(pw); if (newKey) await refreshHr(); }
  }
  function payEditForm(sid, rid) {
    const d = SAL.data[sid], r = d && d.rows.find(x => x.rid === rid), box = document.getElementById('payEditBox'); if (!r || !box) return;
    const hist = (r.hist || []).slice().reverse();
    box.innerHTML = `<form class="sheet form edit-pay" id="peForm"><h2 class="h2 top">급여 수정 <small>${esc(storeName(sid))} · ${esc(r.job)} · ${esc(r.name)}</small></h2>
      <p class="hint">지금: 주 ${esc(r.w)}일 · 월 ${won(r.m)}원 · 연봉 ${won(yOf(r))}원</p>
      ${payFields('pe', r)}
      <label class="fl">적용 시작일<input type="date" id="peFrom" value="${todayKST()}" required></label>
      <label class="fl">사유 <small>(선택)</small><input id="peWhy" maxlength="60"></label>
      <label class="fl">바꾸는 사람<input id="peBy" value="${esc(byName())}" maxlength="20" required></label>
      <label class="fl">관리자(급여) 비밀번호 <small>바꿀 때마다 다시 넣습니다</small><input id="pePw" type="password" autocomplete="off" required></label>
      <div class="row-b"><button class="btn pri" type="submit">적용</button><button class="btn" type="button" data-act="payEditClose">닫기</button></div>
      ${hist.length ? `<h3 class="sub">변동 기록</h3><table class="mini"><thead><tr><th>날짜</th><th>내용</th><th>월</th><th>누가</th></tr></thead><tbody>${hist.map(h => `<tr><td>${esc(h.from || h.at)}</td><td>${esc(h.what)}${h.why ? ' · ' + esc(h.why) : ''}</td><td>${h.old ? won(h.old.m) + ' → ' : ''}${h.to ? won(h.to.m) : ''}</td><td>${esc(h.by)}</td></tr>`).join('')}</tbody></table>` : ''}
    </form>`;
    bindPayFields('pe'); box.scrollIntoView({ behavior: 'smooth', block: 'start' });
    document.getElementById('peForm').onsubmit = async e => {
      e.preventDefault(); const by = needBy(document.getElementById('peBy')); if (!by) return;
      let pay; try { pay = readPayFields('pe'); } catch (err) { return toast(err.message); }
      if (pay.m === r.m && pay.w === r.w) return toast('바뀐 것이 없습니다.');
      const pw = document.getElementById('pePw').value, from = document.getElementById('peFrom').value, why = document.getElementById('peWhy').value.trim();
      if (!confirm(`${r.name} 급여를 월 ${won(r.m)}원 → ${won(pay.m)}원(주 ${pay.w}일)으로 바꿀까요?`)) return;
      const btn = e.target.querySelector('[type=submit]'); btn.disabled = true; btn.textContent = '적용 중…';
      try {
        await savePayFor(sid, dd => { const x = dd.rows.find(y => y.rid === rid); x.hist = x.hist || []; x.hist.push({ at: todayKST(), from, what: '수정', why, old: { w: x.w, m: x.m, y: x.y }, to: pay, by }); x.w = pay.w; x.m = pay.m; x.y = pay.y; }, pw, by, '급여 수정 1명');
        toast(r.name + ' 급여를 바꿨습니다.'); render();
      } catch (err) { toast(err.message, true); if (SAL.open) { btn.disabled = false; btn.textContent = '적용'; } }
    };
  }
  // 인원현황 인쇄(본사만): 급여 엑셀과 같은 모양에서 주·월·연봉만 뺌. 법인 본부 4곳은 넣지 않음
  function peopleBlock(sid, list) {
    const jobs = []; list.forEach(p => { if (jobs.indexOf(p.job) < 0) jobs.push(p.job); });
    jobs.sort((a, b) => (JOBS.indexOf(a) < 0 ? 99 : JOBS.indexOf(a)) - (JOBS.indexOf(b) < 0 ? 99 : JOBS.indexOf(b)));
    let no = 0; const by = s => list.filter(p => p.shift === s).length, hall = list.filter(p => HALL.indexOf(p.job) >= 0).length, abs = list.filter(p => p.state === '휴직').length;
    return `<table class="pay ppl"><caption>${esc(storeName(sid))}</caption>
      <thead><tr><th>직무</th><th>No</th><th>성명</th><th>입사일</th><th>근무조</th></tr></thead><tbody>
      ${jobs.map(j => list.filter(p => p.job === j).sort((a, b) => String(a.join).localeCompare(String(b.join))).map((p, i, a) => `<tr${i === 0 ? ' class="jfirst"' : ''}>${i === 0 ? `<th class="job" rowspan="${a.length}">${esc(j)}</th>` : ''}<td>${++no}</td><td class="nm">${esc(p.name)}${p.state === '휴직' ? ' (휴직)' : p.state !== '재직' ? ' (' + esc(p.state) + ')' : ''}</td><td>${esc(p.join || '')}</td><td>${esc(p.shift)}</td></tr>`).join('')).join('')}
      </tbody><tfoot>
        <tr><th>현재 인원</th><td colspan="4">종일 ${by('종일')} · 반일 ${by('반일')} · 오전 ${by('오전')} · 오후 ${by('오후')} · 총 ${list.length}${abs ? ` (휴직 ${abs})` : ''}</td></tr>
        <tr><th>홀 / 주방</th><td colspan="4">홀 ${hall}명 / 주방 ${list.length - hall}명</td></tr>
      </tfoot></table>`;
  }
  async function printPeople() {
    if (!isAdm()) return;
    let all = S.people;
    if (S.pstore) { try { all = (await api('people', { storeId: S.pstore })).people; } catch (e) { return toast(e.message, true); } }
    const live = (all || []).filter(p => p.state !== '퇴사' && !/^corp-/.test(p.storeId));
    const ids = S.stores.map(s => s.id).filter(id => id !== 'HQ' && !/^corp-/.test(id) && (!S.pstore || id === S.pstore) && live.some(p => p.storeId === id));
    if (!ids.length) return toast('인쇄할 인원이 없습니다.');
    printBlocks(ids.map(id => `<div class="pb">${peopleBlock(id, live.filter(p => p.storeId === id))}</div>`).join(''), `매장별 직급별 인원현황 (${todayKST()} 기준 · 재직 ${live.filter(p => ids.indexOf(p.storeId) >= 0).length}명)`);
  }
  function printPay(ids, title) {
    printBlocks(ids.filter(id => SAL.data[id]).map(id => `<div class="pb">${payBlock(SAL.data[id])}</div>`).join(''), title);
  }
  function printBlocks(blocks, title) {
    const w = window.open('', '_blank'); if (!w) { toast('팝업이 막혔습니다. 팝업을 허용해 주세요.', true); return; }
    w.document.write(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(title)}</title><link rel="stylesheet" href="${location.href.split('#')[0].replace(/[^/]*$/, '')}style.css"><style>@page{size:A4 landscape;margin:8mm}body{background:#fff;margin:0}</style></head><body class="printing"><h1 class="ph">${esc(title)}</h1><div class="pgrid">${blocks}</div><script>setTimeout(function(){print()},400)<\/script></body></html>`);
    w.document.close();
  }

  function renderPayOps() {
    const o = SAL.ops, st = o ? SAL.opsLive || o.stores : [], L = o ? st.map(x => ({ id: x.id, c: cmpOf(x.id, { total: x.total, count: x.count, pt: x.pt, ym: x.ym, minUp27: x.minUp27 || 0, up27n: x.up27n || 0, under26: x.under26 || 0 }, x.prev) })) : [];
    $app.innerHTML = bar('급여 합계', '운영팀 · 전 매장', '#/') + `<main class="page wide">
      <div class="sum"><span>${!o ? '' : SAL.opsLive ? '지금 기준 · ' + new Date(SAL.leftAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }) + ' 확인' : '본사가 정리한 때 ' + esc(o.at || '')}</span><span class="sp"></span>${o && o.fk ? '<button class="btn sm" data-act="opsFresh">새로 고침</button>' : ''}<button class="btn sm" data-act="salClose">닫기</button></div>
      ${SAL.opsErr ? `<p class="err">지금 합계를 다시 읽지 못했습니다(${esc(SAL.opsErr)}). 「새로 고침」을 눌러 주세요.</p>` : ''}
      ${L.length ? payCmpTable(null, L) + '<p class="hint">매장별 합계만 보입니다(이름·개인 급여 없음). 입사·급여 수정은 저장하는 대로, 퇴사는 본사가 확인하는 대로 바로 반영됩니다.</p>' : '<p class="empty">본사가 아직 급여 합계를 정리하지 않았습니다.</p>'}</main>`;
  }
  // 인사팀: 전 매장 급여 보기·인쇄만(고치기·올리기·비밀번호·사업계획 비교 없음)
  function renderPayHr() {
    const stores = S.stores.filter(s => !notStore(s.id) && SAL.data[s.id]), pick = LS.get('group.payStore') || '', show = pick && SAL.data[pick] ? [pick] : stores.map(s => s.id), miss = (SAL.payN || 0) - stores.length;
    const all = show.flatMap(id => liveRows(SAL.data[id]));
    $app.innerHTML = bar('급여', '인사팀 · 전 매장', '#/') + `<main class="page wide">
      <div class="sum"><span>${stores.length ? `${show.length}곳 · ${all.length}명 · 월 합계 ${won(all.reduce((t, r) => t + (typeof r.m === 'number' ? r.m : 0), 0))}원` : ''}</span><span class="sp"></span><button class="btn sm" data-act="salClose">급여 닫기</button></div>
      ${miss > 0 ? `<p class="err">${miss}곳은 아직 열리지 않습니다. 본사가 급여 화면을 한 번 열면 보입니다.</p>` : ''}
      ${stores.length ? `<label class="fl inline">매장<select id="payStore"><option value="">전 매장</option>${stores.map(s => `<option value="${esc(s.id)}"${pick === s.id ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>
      <button class="btn sm" data-act="${show.length === 1 ? 'printOne">이 매장 인쇄' : 'printAll">전 매장 인쇄(엑셀 양식)'}</button>
      <div class="paygrid payview">${show.map(id => `<div class="paywrap">${payBlock(SAL.data[id], { view: true })}</div>`).join('')}</div>` : miss > 0 ? '' : '<p class="empty">본사가 아직 급여를 올리지 않았습니다.</p>'}</main>`;
    const ps = document.getElementById('payStore'); if (ps) ps.onchange = () => { LS.set('group.payStore', ps.value); renderPayHr(); };
  }
  function renderPayHq() {
    const ids = Object.keys(SAL.data), stores = S.stores.filter(s => s.id !== 'HQ' && SAL.data[s.id]);
    const pick = LS.get('group.payStore') || '', show = pick && SAL.data[pick] ? [pick] : stores.map(s => s.id);
    $app.innerHTML = bar('급여', '본사 · 전 매장', '#/') + `<main class="page wide">
      <div class="sum"><span>${ids.length ? `${ids.length}곳 · 올린 때 ${esc(SAL.at || '-')}` : '올린 급여 없음'}</span><span class="sp"></span><button class="btn sm" data-act="salClose">급여 닫기</button></div>
      <div class="hq-tools">
        <button class="btn sm pri" data-act="upload">급여 엑셀 올리기</button>
        ${ids.length ? '<button class="btn sm" data-act="printAll">전 매장 인쇄(엑셀 양식)</button>' : ''}
        ${SAL.origRaw ? '<button class="btn sm" data-act="orig">올린 원본 엑셀 내려받기</button>' : ''}
        <button class="btn sm" data-act="pwMgr">급여 비밀번호 관리</button>
        <button class="btn sm" data-act="salLog">열람 기록</button>
      </div>
      <div id="hqPanel"></div>
      <div id="payEditBox"></div>
      ${ids.length ? `<label class="fl inline">매장<select id="payStore"><option value="">전 매장</option>${stores.map(s => `<option value="${esc(s.id)}"${pick === s.id ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>
      ${show.length === 1 ? '<button class="btn sm" data-act="printOne">이 매장 인쇄</button>' : ''}
      ${payCmpTable(show)}
      <div class="paygrid">${show.map(id => `<div class="paywrap">${payBlock(SAL.data[id], { edit: true })}</div>`).join('')}</div>` : ''}
    </main>`;
    const ps = document.getElementById('payStore'); if (ps) ps.onchange = () => { LS.set('group.payStore', ps.value); renderPayHq(); };
  }

  async function hqPanel(kind) {
    const el = document.getElementById('hqPanel'); if (!el) return;
    if (kind === 'upload') {
      el.innerHTML = `<section class="sheet form"><h2 class="h2 top">급여 엑셀 올리기</h2>
        <p class="hint">「매장별직급별급여현황」 엑셀을 고르면 이 화면 안에서 읽고, 급여는 매장별로 잠가서 올립니다. 이름·직무·근무조·입사일은 인사행정에도 반영됩니다.</p>
        <p class="err" id="upWarn"></p>
        <input type="file" id="upFile" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"><div id="upOut"></div></section>`;
      salApi('status').then(st => { const w = document.getElementById('upWarn'); if (w && st.edits) w.textContent = `엑셀을 올린 뒤 화면에서 바꾼 급여(입사·수정)가 ${st.edits}건 있습니다. 다시 올리면 엑셀 내용으로 바뀌니, 엑셀에도 반영됐는지 먼저 확인해 주세요.`; }).catch(() => {});
      document.getElementById('upFile').onchange = e => readUpload(e.target.files[0]);
    }
    if (kind === 'pwMgr') {
      let st = {}; try { st = await salApi('status'); } catch (e) { return; }
      const set = {}; (st.pwSet || []).forEach(x => set[x.target] = x.at);
      el.innerHTML = `<section class="sheet form"><h2 class="h2 top">급여 비밀번호 관리</h2>
        <p class="note">여기는 급여를 열 때 쓰는 비밀번호입니다. 인사팀·운영팀이 로그인할 때 쓰는 비밀번호는 <a class="lk" href="#/acct">계정 비밀번호</a>에서 정합니다.</p>
        <p class="hint">매장 급여 비밀번호는 그 매장 급여만 엽니다. 운영팀은 매장별 합계만, 인사팀은 전 매장 급여를 보기만 합니다. 매장 로그인 비밀번호·본사 급여 비밀번호와 다르게, 6자 이상으로 정해 주세요. 바꾸면 예전 비밀번호는 바로 못 씁니다.</p>
        <table class="mini"><thead><tr><th>대상</th><th>정한 때</th><th></th></tr></thead><tbody>
        ${['HQ'].concat(S.stores.filter(s => s.id !== 'HQ' && (s.login !== false || s.id === 'ops' || s.id === 'hr')).map(s => s.id)).map(id => `<tr><td>${esc(storeName(id))}</td><td>${esc(set[id] || '없음')}</td><td>${id === 'HQ' || SAL.keys[id] ? `<button class="btn sm" data-act="setPw" data-id="${esc(id)}">${set[id] ? '바꾸기' : '정하기'}</button>` : '<small class="mute">급여 올린 뒤</small>'}</td></tr>`).join('')}
        </tbody></table><div id="pwBox"></div></section>`;
    }
    if (kind === 'salLog') {
      let o; try { o = await salApi('log', { n: 200 }); } catch (e) { return; }
      el.innerHTML = `<section class="sheet"><h2 class="h2 top">열람 기록 <small>최근 200건</small></h2>
        ${o.locks.length ? `<p class="err">잠긴 곳: ${o.locks.map(l => `${esc(storeName(l.target))}(${esc(l.until)}까지) <button class="btn sm" data-act="unlockReset" data-id="${esc(l.target)}">풀기</button>`).join(' ')}</p>` : ''}
        <table class="mini"><thead><tr><th>시각</th><th>누가</th><th>무엇</th><th>결과</th><th>기기</th></tr></thead><tbody>${o.log.map(r => `<tr><td>${esc(r.at)}</td><td>${esc(storeName(r.who))}</td><td>${esc(r.what)}</td><td>${esc(r.result)}</td><td>${esc(r.dev)}</td></tr>`).join('')}</tbody></table></section>`;
    }
  }
  function pwForm(id) {
    const box = document.getElementById('pwBox'); if (!box) return;
    box.innerHTML = `<form id="pwF" class="form"><h3>${esc(storeName(id))} 급여 비밀번호</h3>
      <label class="fl">새 비밀번호<input id="np1" type="password" autocomplete="new-password" required minlength="6"></label>
      <label class="fl">한 번 더<input id="np2" type="password" autocomplete="new-password" required></label>
      <label class="fl">정하는 사람<input id="npBy" value="${esc(byName())}" maxlength="20" required></label>
      <button class="btn pri" type="submit">저장</button></form>`;
    document.getElementById('pwF').onsubmit = async e => {
      e.preventDefault(); const pw = document.getElementById('np1').value, by = needBy(document.getElementById('npBy')); if (!by) return;
      if (pw !== document.getElementById('np2').value) return toast('두 번 넣은 비밀번호가 다릅니다.');
      try {
        if (id !== 'HQ') { const c = await api('checkPw', { storeId: id, pw }); if (c.same) throw new Error('매장 로그인 비밀번호와 같습니다. 다르게 정해 주세요.'); }
        const salt = Lock.newSalt(), pep = SAL.peppers[id]; if (!pep) throw new Error('급여 화면을 닫았다가 다시 열어 주세요.');
        const wk = await Lock.wrapKeyFrom(pw, pep, salt), wrap = {};
        if (id === 'HQ') { for (const k in SAL.keys) wrap[k] = await Lock.wrap(wk, SAL.keys[k]); if (SAL.origRaw) wrap.__orig = await Lock.wrap(wk, SAL.origRaw); }
        else wrap[id] = await Lock.wrap(wk, SAL.keys[id]);
        await salApi('setPw', { target: id, pw, salt, wrap, by });
        if (id === 'HQ') SAL.wk = wk;
        toast(storeName(id) + ' 급여 비밀번호를 저장했습니다.'); hqPanel('pwMgr');
      } catch (err) { toast(err.message, true); }
    };
  }

  let UP = null; // 읽은 엑셀(올리기 전까지만 화면 기억에)
  async function readUpload(file) {
    const out = document.getElementById('upOut'); if (!file) return;
    out.innerHTML = '<div class="loading">엑셀 읽는 중…</div>';
    try {
      const buf = await file.arrayBuffer(), x = await G.readXlsx(buf), pr = G.parsePayroll(x), rows = G.peopleRows(pr);
      const pv = await api('importPeople', { rows, apply: false });
      UP = { file, buf, pr, rows };
      const stores = pr.order.filter(id => pr.stores[id].rows.length);
      const cy = Object.keys(SAL.data).map(id => ymOf(SAL.data[id])).filter(Boolean).sort().pop() || '', ny = ymOf({ dataDate: pr.dataDate, file: file.name }), older = !!(cy && ny && ny < cy);
      out.innerHTML = `<div class="up-sum"><p><b>${esc(file.name)}</b> · 시트 「${esc(x.sheet)}」 · 기준 ${esc(pr.dataDate || '-')}</p>
        <p>${stores.length}곳 · ${rows.length}명 읽음${pr.warn.length ? ` · <span class="err">확인할 것 ${pr.warn.length}건</span>` : ''}</p>
        <table class="mini"><thead><tr><th>매장</th><th>인원</th></tr></thead><tbody>${stores.map(id => `<tr><td>${esc(storeName(id))}</td><td>${pr.stores[id].rows.length}</td></tr>`).join('')}</tbody></table>
        <h3>인사행정에 반영될 것</h3><p>새로 들어옴 <b>${pv.add}</b> · 바뀜 <b>${pv.change}</b> · 그대로 <b>${pv.same}</b> · 엑셀에 없음 <b>${pv.gone}</b> <small>(엑셀에 없는 사람은 지우지 않고 표시만)</small></p>
        ${pv.addList.length ? `<details><summary>새로 들어옴 ${pv.add}명</summary><p>${pv.addList.map(a => esc(storeName(a.storeId) + ' ' + a.name)).join(', ')}</p></details>` : ''}
        ${pv.changeList.length ? `<details><summary>바뀜 ${pv.change}명</summary><p>${pv.changeList.map(c => esc(storeName(c.storeId) + ' ' + c.name + ': ' + c.diff.map(d => d[0] + ' ' + (d[1] || '-') + '→' + (d[2] || '-')).join(', '))).join('<br>')}</p></details>` : ''}
        ${pv.goneList.length ? `<details><summary>엑셀에 없음 ${pv.gone}명</summary><p>${pv.goneList.map(g => esc(storeName(g.storeId) + ' ' + g.name)).join(', ')}</p></details>` : ''}
        ${pr.warn.length ? `<details open><summary>확인할 것</summary><p>${pr.warn.map(esc).join('<br>')}</p></details>` : ''}
        <label class="fl">올리는 사람<input id="upBy" value="${esc(byName())}" maxlength="20" required></label>
        ${older ? `<p class="err">이 엑셀(${esc(ymLabel(ny))})은 지금 올라가 있는 급여(${esc(ymLabel(cy))})보다 이전 달입니다. 비교만 할 거면 「전월 비교용으로만 넣기」를 누르세요 — 지금 급여·인사행정은 그대로 둡니다.</p>
        <button class="btn pri" data-act="upPrev">전월 비교용으로만 넣기</button> <button class="btn" data-act="upGo">이 엑셀로 급여 바꾸기</button>` : '<button class="btn pri" data-act="upGo">이대로 올리기</button>'}</div>`;
    } catch (e) { out.innerHTML = `<p class="err">${esc(e.message)}</p>`; }
  }
  async function doUpload(btn) {
    if (!UP) return; const by = needBy(document.getElementById('upBy')); if (!by) return;
    btn.disabled = true; btn.textContent = '올리는 중…';
    try {
      const { pr, rows, file, buf } = UP, pay = {}, keys = {}, at = new Date().toLocaleString('sv-SE');
      for (const id of pr.order) {
        const st = pr.stores[id]; if (!st.rows.length) continue;
        let raw = SAL.keys[id]; if (!raw) { raw = Lock.newRaw(); keys[id] = { store: '', hq: await Lock.wrap(SAL.wk, raw) }; }
        // 지금 급여가 지난달 것이면 그 합계를 「전월」로, 같은 달을 다시 올리면 있던 전월을 그대로
        const old = SAL.data[id], oy = ymOf(old), ny = ymOf({ dataDate: pr.dataDate, file: file.name }), prev = old ? (oy && ny && oy < ny ? paySum(old) : old.prev || null) : null;
        pay[id] = await Lock.encJSON(raw, { storeId: id, label: st.label, cols: st.cols, rows: st.rows.map((r, i) => Object.assign({ rid: 'x' + i }, r)), dataDate: pr.dataDate, title: pr.title, file: file.name, at, prev });
        SAL.keys[id] = raw;
      }
      { const nd = {}; for (const id in pay) nd[id] = await Lock.decJSON(SAL.keys[id], pay[id]); const e = await opsEnc(opsSummary(nd)); pay.ops = e.enc; if (e.newKey) keys.ops = { store: '', hq: e.newKey.hq }; SAL.keys.ops = e.raw; UP.ops = Object.assign({ fk: await opsFk(opsSummary(nd)) }, opsSummary(nd)); }
      let origRaw = SAL.origRaw, origWrap = null; if (!origRaw) { origRaw = Lock.newRaw(); origWrap = await Lock.wrap(SAL.wk, origRaw); }
      const orig = { name: file.name, enc: await Lock.encBytes(origRaw, new Uint8Array(buf)), wrap: origWrap };
      const r = await salApi('upload', { pay, keys, orig });
      SAL.origRaw = origRaw; if (r.peppers) SAL.peppers = r.peppers;
      await api('importPeople', { rows, apply: true, by });
      const opsSum = UP.ops; delete pay.ops;
      for (const id in pay) SAL.data[id] = await Lock.decJSON(SAL.keys[id], pay[id]);
      SAL.at = r.at; SAL.payAt = { ops: r.at }; for (const id in pay) SAL.payAt[id] = r.at; SAL.payN = Object.keys(pay).length; SAL.ops = Object.assign({ at: r.at }, opsSum); UP = null; S.people = null;
      await loadLeft(); matchPids(); await publishFeeds(); await refreshHr();
      toast(`급여 ${Object.keys(pay).length}곳을 올리고 인사행정에 반영했습니다.`, true); renderPayHq();
    } catch (e) { toast(e.message, true); btn.disabled = false; btn.textContent = '이대로 올리기'; }
  }
  // 지난달 엑셀을 전월 비교용으로만: 지금 급여는 그대로 두고 매장마다 그 엑셀 합계를 「전월」로 붙여 다시 잠가 올림(원본·인원현황·올린 때는 안 바뀜)
  async function doUploadPrev(btn) {
    if (!UP) return;
    const ids = Object.keys(SAL.data); if (!ids.length || ids.length < (SAL.payN || 0)) return toast('급여 화면을 닫았다가 다시 열어 주세요.', true);
    if (!confirm('지금 급여는 그대로 두고, 이 엑셀의 매장별 합계를 「전월」로 붙일까요?')) return;
    btn.disabled = true; btn.textContent = '넣는 중…';
    try {
      const { pr, file } = UP, pay = {}, next = {};
      for (const id of ids) {
        const src = pr.stores[id], d = JSON.parse(JSON.stringify(SAL.data[id]));
        d.prev = src && src.rows.length ? paySum({ dataDate: pr.dataDate, file: file.name, rows: src.rows }) : null;
        pay[id] = await Lock.encJSON(SAL.keys[id], d); next[id] = d;
      }
      const e = await opsEnc(opsSummary(next)); pay.ops = e.enc;
      const r = await salApi('upload', { pay, keys: e.newKey ? { ops: { store: '', hq: e.newKey.hq } } : {}, prevOnly: true });
      for (const id of ids) { SAL.data[id] = next[id]; SAL.payAt[id] = r.at; }
      SAL.keys.ops = e.raw; SAL.ops = Object.assign({ at: r.at, fk: await opsFk(opsSummary(next)) }, opsSummary(next)); SAL.payAt.ops = r.at;
      await publishFeeds();
      UP = null; toast(`전월 비교 자료를 ${ids.length}곳에 넣었습니다.`, true); renderPayHq();
    } catch (e) { toast(e.message, true); btn.disabled = false; btn.textContent = '전월 비교용으로만 넣기'; }
  }
  async function downloadOrig() {
    try {
      const o = await salApi('orig'); if (!o.orig) return toast('올린 원본이 없습니다.');
      const bytes = await Lock.decBytes(SAL.origRaw, o.orig.enc), url = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      const a = document.createElement('a'); a.href = url; a.download = o.orig.name || '급여현황.xlsx'; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1000);
    } catch (e) { toast(e.message, true); }
  }

  // ---------- 누름 ----------
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const a = b.dataset.act;
    if (a === 'logout') { if (confirm('로그아웃할까요? 월말 실사·점검 앱도 함께 로그아웃됩니다.')) logout(); }
    else if (a === 'schYm') { SC.ym = Sched.addYm(SC.ym, +b.dataset.v); SC.week = -1; renderSched(route().a); }
    else if (a === 'schView' || a === 'schWeek') { if (a === 'schView') SC.view = b.dataset.v; else SC.week = +b.dataset.v; const i = document.getElementById('scBy'), sid = isAdm() ? route().a : S.ses.storeId; if (SC.up && i) SC.up.by = i.value;
      if (a === 'schWeek' || SC.up) return drawSched(sid);
      // 한 달 → 주간: 그 달 표가 아직 없으면 그 달 날짜가 든 표로(1월 초는 12월 표)
      if (b.dataset.v === 'week' && !schMeta(sid, SC.ym)) { const f = SC.list.find(m => m.storeId === sid && Sched.overlaps(m, SC.ym)); if (f) SC.ym = f.ym; }
      SC.week = -1; renderSched(route().a); }
    else if (a === 'schEdit') { const sid = isAdm() ? route().a : S.ses.storeId; if (SC.ed && schDirty() && !confirm(`${storeName(SC.ed.sid)} 스케줄에 저장하지 않은 고침이 있습니다. 버리고 새로 고칠까요?`)) return; SC.ed = { sid, ym: SC.ym, files: {}, sel: null, who: null, by: null }; drawSched(sid); }
    else if (a === 'lvSave') lvSave();
    else if (a === 'lvNo') { if (LV && !LV.busy && confirm('저장하지 않은 숫자를 모두 버릴까요?')) { LV.man = {}; LV.led = null; lvFill(); drawLeave(); } }
    else if (a === 'schSign') openSign(isAdm() ? route().a : S.ses.storeId, b);
    else if (a === 'schXls') schXls(isAdm() ? route().a : S.ses.storeId, b);
    else if (a === 'signClose') closeSign();
    else if (a === 'signPrint') window.print();
    else if (/^sch(Cell|Who|WhoOk|Mark|Add|Drop|EdNo|Save)$/.test(a)) {
      const E = SC.ed; if (!E || E.busy) return; const sid = E.sid, s = E.shown;
      if (a === 'schSave') return schSave(sid);
      if (a === 'schEdNo') { const n = schDirty(); if (n && !confirm(`고친 ${n}곳을 저장하지 않고 버릴까요?`)) return; SC.ed = null; SC.list = null; return renderSched(isAdm() ? sid : ''); }
      if (a === 'schCell') { const r = s.rows[+b.dataset.r], o = Sched.srcOf(s, r, +b.dataset.i); if (!o) return toast(s.miss && s.miss[+b.dataset.i] ? '표가 없는 날입니다. 그 달 엑셀을 먼저 올려 주세요.' : '그날이 든 달의 표에 없는 직원입니다.', true); E.who = null; E.sel = o; E.see = true; }
      else if (a === 'schMark') { if (!E.sel) return; E.sel.r.d[E.sel.i] = b.dataset.v; }
      else if (a === 'schWho') { E.sel = null; E.who = Sched.refsOf(s, s.rows[+b.dataset.r]); E.see = true; }
      else if (a === 'schWhoOk') { if (!E.who[0].r.n) return toast('이름을 넣어 주세요.'); E.who = null; }
      else if (a === 'schAdd') { const m = schMeta(sid, SC.ym), f = m && schGot(m); if (!f) return; if (f.rows.length >= 120) return toast('직원 줄이 너무 많습니다.'); const r = { s: f.rows.length ? f.rows[f.rows.length - 1].s : '홀', j: '', n: '', q: '', d: Array(f.n).fill(''), m: '' }; f.rows.push(r); E.sel = null; E.who = [{ f, r }]; E.see = true; toast('이름을 넣은 뒤, 입사한 날 칸에 「입사」를 넣으면 그 전 날은 세지 않습니다.', true); }
      else if (a === 'schDrop') { const x = E.who.find(y => y.f.ym === SC.ym); if (!x || !confirm(`${x.r.n || '이름 없는 줄'}을(를) ${+SC.ym.slice(5)}월 표에서 뺄까요?\n그만둔 직원은 빼지 말고 마지막 날에 「퇴사」를 넣어 주세요.`)) return; x.f.rows = x.f.rows.filter(r => r !== x.r); E.who = null; }
      drawSched(sid);
    }
    else if (a === 'schCancel') { if (SC.up && !SC.up.busy) { SC.up = null; SC.week = -1; renderSched(route().a); } }
    else if (a === 'schDel') {
      const id = b.dataset.id, ym = SC.ym, f = schMeta(id, ym); if (!f || !confirm(`${storeName(id)} ${Sched.ymText(ym)} 표(${Sched.md(f.from)}~${Sched.md(Sched.addDays(f.from, f.n - 1))})를 지울까요?\n지우면 되돌릴 수 없고 매장이 다시 올려야 합니다.`)) return;
      b.disabled = true; try { await api('schedDel', { storeId: id, ym }); SC.list = SC.list.filter(m => !(m.storeId === id && m.ym === ym)); delete SC.cur[id + '|' + ym]; toast('지웠습니다.'); renderSched(route().a); } catch (err) { toast(err.message, true); b.disabled = false; }
    }
    else if (a === 'bell') goPend();
    else if (a === 'acctPick') renderAcct(b.dataset.id);
    else if (a === 'tab') { S.showLeft = b.dataset.v === '1'; renderPeople(); }
    else if (a === 'ok' || a === 'no') {
      const by = byName() || prompt('확인하는 사람 이름'); if (!by) return; LS.set('group.by', by);
      if (a === 'no' && !confirm('이 등록을 반려할까요?')) return;
      b.disabled = true; try { await api('confirm', { rid: b.dataset.id, ok: a === 'ok', by }); toast(a === 'ok' ? '확인했습니다.' : '반려했습니다.'); await loadPeople(true); todoTick(true); renderPeople(); } catch (err) { toast(err.message, true); b.disabled = false; }
    }
    else if (a === 'photo') { const box = document.getElementById('photoBox'); box.innerHTML = '<div class="loading">사진 받는 중…</div>'; try { const o = await api('photo', { pid: route().a }); box.innerHTML = o.photo ? `<img class="cert-img" src="${esc(o.photo)}" alt="보건증 사진">` : '<p class="empty">사진 없음</p>'; } catch (err) { box.innerHTML = `<p class="err">${esc(err.message)}</p>`; } }
    else if (a === 'opsFresh') { b.disabled = true; b.textContent = '읽는 중…'; await freshen(true); if (SAL.open && route().p === 'pay') renderPayOps(); }
    else if (a === 'salClose') { closeSal(); location.hash = '#/'; }
    else if (a === 'print') { const id = S.ses.storeId; printPay([id], storeName(id) + ' 급여 현황'); }
    else if (a === 'printOne') { const id = LS.get('group.payStore'); printPay([id], storeName(id) + ' 급여 현황'); }
    else if (a === 'printAll') { const ord = S.stores.map(s => s.id); printPay(Object.keys(SAL.data).sort((x, y) => ord.indexOf(x) - ord.indexOf(y)), '이정그룹 급여 조직도'); }
    else if (a === 'upload' || a === 'pwMgr' || a === 'salLog') { touchSal(); hqPanel(a); }
    else if (a === 'setPw') pwForm(b.dataset.id);
    else if (a === 'upGo') doUpload(b);
    else if (a === 'upPrev') doUploadPrev(b);
    else if (a === 'printPeople') printPeople();
    else if (a === 'payEdit') { touchSal(); payEditForm(b.dataset.sid, b.dataset.rid); }
    else if (a === 'payEditClose') { document.getElementById('payEditBox').innerHTML = ''; }
    else if (a === 'orig') downloadOrig();
    else if (a === 'unlockReset') { try { await salApi('unlockReset', { target: b.dataset.id }); toast('잠금을 풀었습니다.'); hqPanel('salLog'); } catch (err) { toast(err.message, true); } }
  });
  // 급여 화면을 떠나면 바로 닫음(뒤에 남기지 않음)
  window.addEventListener('hashchange', () => { if (SAL.open && route().p !== 'pay') closeSal(); });

  // ---------- 새 판 알아채기(12-14: 열어 둔 화면이 예전 판으로 남아 「전월 반영 안 됨」으로 보였음) ----------
  // 5분마다·앱으로 돌아올 때 공개 화면의 판 번호를 보고, 바뀌었으면 바로 새로 고침(급여 열람·입력·실사·점검 중이면 위에 단추만)
  const MYVER = (/app\.js\?v=([^"&\s]+)/.exec([...document.scripts].map(s => s.src).join(' ')) || [])[1] || '';
  let NEWVER = '';
  async function checkVer() {
    if (!MYVER || NEWVER) return;
    try {
      const t = await (await fetch(location.pathname + '?_=' + Date.now(), { cache: 'reload' })).text(), v = (/app\.js\?v=([^"&\s]+)/.exec(t) || [])[1];
      if (v && v !== MYVER) { NEWVER = v; verBar(); }
    } catch (e) {}
  }
  const verBusy = () => SAL.open || route().p === 'go' || route().p === 'join' || route().p === 'acct' || route().p === 'leave' || !!(LV && lvEdits().length) || !!SC.up || !!SC.ed || !!document.querySelector('.sg-view') || !!document.querySelector('input:focus, textarea:focus, select:focus, #payEditBox form');
  function verGo() { location.replace(location.pathname + '?r=' + encodeURIComponent(NEWVER) + location.hash); }
  function verBar() {
    if (!NEWVER) return;
    if (!verBusy() && document.visibilityState === 'visible' && sessionStorage.getItem('grp.verTried') !== NEWVER) { sessionStorage.setItem('grp.verTried', NEWVER); return verGo(); }
    if (document.getElementById('verBar')) return;
    const b = document.createElement('button'); b.id = 'verBar'; b.type = 'button'; b.textContent = '새 화면이 나왔습니다 · 눌러서 바꾸기';
    b.style.cssText = 'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:9999;background:#0B2B21;color:#fff;border:1px solid #CDA548;border-radius:999px;padding:10px 18px;font:inherit;font-size:14px;box-shadow:0 4px 14px rgba(0,0,0,.25)';
    b.onclick = verGo; document.body.appendChild(b);
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { if (NEWVER) verBar(); else checkVer(); } });
  setInterval(checkVer, 5 * 60e3); setTimeout(checkVer, 15e3);
  window.__grpCheckVer = checkVer;  // 시험용

  S.ses = loadSes();
  { const st = LS.get('group.stores'); if (Array.isArray(st) && st.length) S.stores = named(st); }
  render();
})();
