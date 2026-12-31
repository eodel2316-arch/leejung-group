// 근무 스케줄 엑셀 보관·받기(12-31 과장님 「올리는 파일 저장해놓고 엑셀로 출력, 앱에서 고치면 반영」)
//  slim  = 올린 파일에서 스케줄 시트 하나만 떼어 보관할 파일로 만듦(다른 시트·메모·그림·개인 번호는 뺌)
//  patch = 보관한 파일에 앱에서 바뀐 칸만 써넣음. 합계 칸도 다시 셈
//  fresh = 보관한 파일이 없거나 자리가 모자라면 앱 내용으로 새로 만듦
//  build = 위 둘 중 되는 것을 만들고, 만든 엑셀을 다시 읽어 앱 내용과 같은지 확인한 뒤 돌려줌
(function () {
  'use strict';
  const enc = new TextEncoder(), xe = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const un = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, d) => String.fromCharCode(+d)).replace(/&amp;/g, '&');
  const CELL = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g, ROW = /<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g, attr = (s, k) => { const m = new RegExp('(?:^|\\s)' + k + '="([^"]*)"').exec(s); return m ? m[1] : ''; };
  const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"', HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

  // ---------- 압축 파일(xlsx) 쓰기 ----------
  let CRC = null;
  function crc32(b) { if (!CRC) CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; }); let c = ~0; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return ~c >>> 0; }
  async function zip(files) {
    const parts = [], dir = []; let at = 0;
    for (const [name, text] of files) {
      const raw = enc.encode(text), nm = enc.encode(name); let data = raw, how = 0;
      if (typeof CompressionStream !== 'undefined') { data = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()); how = 8; }
      const h = new DataView(new ArrayBuffer(26)); [[0, 20], [2, 0x800], [4, how], [6, 0], [8, 0x21]].forEach(([o, v]) => h.setUint16(o, v, true)); h.setUint32(10, crc32(raw), true); h.setUint32(14, data.length, true); h.setUint32(18, raw.length, true); h.setUint16(22, nm.length, true);
      const hb = new Uint8Array(h.buffer), c = new DataView(new ArrayBuffer(14)); c.setUint32(10, at, true);
      parts.push(new Uint8Array([80, 75, 3, 4]), hb, nm, data); dir.push(new Uint8Array([80, 75, 1, 2, 20, 0]), hb, new Uint8Array(c.buffer), nm); at += 30 + nm.length + data.length;
    }
    const size = dir.reduce((t, b) => t + b.length, 0), e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, at, true);
    return new Uint8Array(await new Blob([...parts, ...dir, new Uint8Array(e.buffer)]).arrayBuffer());
  }
  // 시트 하나짜리 파일. fullCalcOnLoad = 엑셀에서 열면 계산식을 다시 셈
  const pack = ({ sheet, name, styles, theme, sst, names, wbPr }) => zip([
    ['[Content_Types].xml', HEAD + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>' + (theme ? '<Override PartName="/xl/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>' : '') + '</Types>'],
    ['_rels/.rels', HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml', HEAD + `<workbook ${NS}>${wbPr || '<workbookPr/>'}<bookViews><workbookView xWindow="0" yWindow="0" windowWidth="28800" windowHeight="15000"/></bookViews><sheets><sheet name="${name}" sheetId="1" r:id="rId1"/></sheets>${names ? `<definedNames>${names}</definedNames>` : ''}<calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`],
    ['xl/_rels/workbook.xml.rels', HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>' + (theme ? '<Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/>' : '') + '</Relationships>'],
    ['xl/worksheets/sheet1.xml', sheet], ['xl/styles.xml', styles], ['xl/sharedStrings.xml', sst]].concat(theme ? [['xl/theme/theme1.xml', theme]] : []));

  // ---------- 보관할 파일: 스케줄 시트 하나만 ----------
  // 식에 쓰인 이름들(함수·칸 주소·TRUE/FALSE 는 빼고)
  const nameUse = f => (f.replace(/"[^"]*"/g, '').match(/[A-Za-z_\u3131-\uD7A3][\w.\u3131-\uD7A3]*(?!\s*\(|[\w.\u3131-\uD7A3])/g) || []).filter(w => !/^[A-Z]{1,3}\d*$/i.test(w) && !/^(TRUE|FALSE|E)$/i.test(w));
  async function slim(buf, no) {
    const z = await G.unzip(buf), x = await G.readXlsx(buf, no), wb = await z.text('xl/workbook.xml'), styles = await z.text('xl/styles.xml');
    if (!styles) throw new Error('엑셀의 모양 정보가 없습니다.');
    let xml = await z.text(x.path); const theme = z.names.find(n => /^xl\/theme\/[^/]+\.xml$/.test(n)), keep = {}; let names = '';
    // 이 시트만 가리키는 이름(인쇄 범위 같은 것)만 남김
    for (const m of wb.matchAll(/<definedName\b([^>]*)>([\s\S]*?)<\/definedName>/g)) {
      const own = attr(m[1], 'localSheetId'), t = un(m[2]), nm = attr(m[1], 'name'), pre = [...t.matchAll(/(?:'((?:[^']|'')+)'|([^\s'!,(]+))!/g)].map(a => (a[1] || a[2]).replace(/''/g, "'"));
      if ((own === '' ? /^_xlnm/.test(nm) : +own !== (no || 0)) || !pre.length || pre.some(p => p !== x.sheet) || /#REF|\[/.test(t)) continue;
      keep[nm] = 1; names += `<definedName${m[1].replace(/localSheetId="\d+"/, 'localSheetId="0"')}>${m[2]}</definedName>`;
    }
    const bad = f => { const t = un(f).replace(/"[^"]*"/g, ''); return /[!\[#]/.test(t) || nameUse(t).some(w => !keep[w]); };
    // 글자 모음: 이 시트에서 쓰는 것만 다시 모음(다른 시트의 글이 따라오지 않게)
    const raw = [...(await z.text('xl/sharedStrings.xml') || '').matchAll(/<si>([\s\S]*?)<\/si>|<si\/>/g)].map(m => (m[1] || '').replace(/<rPh\b[\s\S]*?<\/rPh>|<phoneticPr\b[^>]*\/>/g, '')), text = s => un([...s.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(a => a[1]).join(''));
    const sst = [], idx = {}, lost = new Set();
    for (const m of xml.matchAll(/<f\b([^>]*)>([^<]*)<\/f>/g)) if (attr(m[1], 't') === 'shared' && bad(m[2])) lost.add(attr(m[1], 'si'));
    xml = xml.replace(CELL, (all, at, inner) => {
      if (!inner) return all; let t = attr(at, 't') || 'n'; const none = `<c${at.replace(/\s+t="[^"]*"/, '')}/>`, v = (/<v>([\s\S]*?)<\/v>/.exec(inner) || [])[1];
      const f = /<f\b([^>]*?)(?:\/>|>([^<]*)<\/f>)/.exec(inner); if (f && (f[2] ? bad(f[2]) : lost.has(attr(f[1], 'si')))) { inner = inner.replace(f[0], ''); if (v == null) return none; if (t === 'e') return none; }
      const s = t === 's' ? text(raw[+v] || '') : t === 'str' ? un(v || '') : t === 'inlineStr' ? text(inner) : t === 'n' && /^\d+$/.test(v || '') ? v : ''; if (s && Sched.secret(s)) return none;
      if (t === 's') { if (!(v in idx)) { idx[v] = sst.length; sst.push(raw[+v] || ''); } inner = `<v>${idx[v]}</v>`; }
      return `<c${at}>${inner}</c>`;
    });
    const drop = t => { xml = xml.replace(new RegExp(`<${t}\\b[^>]*?/>|<${t}\\b[^>]*>[\\s\\S]*?</${t}>`, 'g'), ''); };
    ['mc:AlternateContent', 'extLst', 'legacyDrawing', 'legacyDrawingHF', 'drawing', 'picture', 'oleObjects', 'controls', 'tableParts', 'hyperlinks', 'customSheetViews', 'webPublishItems', 'smartTags', 'phoneticPr', 'headerFooter'].forEach(drop);
    xml = xml.replace(/(<pageSetup\b[^>]*?)\s+r:id="[^"]*"/g, '$1').replace(/<(cfRule|dataValidation)\b(?:[^>]*\/>|[^>]*>[\s\S]*?<\/\1>)/g, m => [...m.matchAll(/<formula\d?>([^<]*)<\/formula\d?>/g)].some(f => bad(f[1])) ? '' : m)
      .replace(/<conditionalFormatting\b[^>]*>\s*<\/conditionalFormatting>/g, '').replace(/<dataValidations\b[^>]*>\s*<\/dataValidations>/g, '').replace(/(<dataValidations\b[^>]*?)\s+count="\d+"/, '$1');
    return pack({ sheet: xml, name: xe(x.sheet), styles, theme: theme && await z.text(theme), names, wbPr: /<workbookPr\b[^>]*date1904="(1|true)"/.test(wb) ? '<workbookPr date1904="1"/>' : '', sst: HEAD + `<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${sst.map(s => `<si>${s}</si>`).join('')}</sst>` });
  }

  // ---------- 계산식 다시 셈(양식에 쓰인 것만): 휴대폰 미리보기는 식을 셈하지 않고 저장된 값을 보여 주기 때문 ----------
  const TOK = /\s*(?:("(?:[^"]|"")*")|(\d+(?:\.\d+)?(?:E[+-]?\d+)?)|(\$?[A-Z]{1,3}\$?\d+)(?![\w(])|([A-Z][A-Z0-9.]*)|(<=|>=|<>|[-+*\/&=<>(),:^%]))/gy;
  function lex(s) { const o = []; TOK.lastIndex = 0; while (TOK.lastIndex < s.length) { if (!s.slice(TOK.lastIndex).trim()) break; const m = TOK.exec(s); if (!m) throw new Error('식'); o.push(m[1] ? { k: 's', v: m[1].slice(1, -1).replace(/""/g, '"') } : m[2] ? { k: 'n', v: +m[2] } : m[3] ? { k: 'r', v: m[3] } : m[4] ? { k: 'f', v: m[4] } : { k: m[5] }); } return o; }
  const rc = a => { const m = /^\$?([A-Z]+)\$?(\d+)$/.exec(a); return [G.colNum(m[1]), +m[2]]; };
  const shift = (f, dc, dr) => f.split(/("[^"]*")/).map((p, i) => i % 2 ? p : p.replace(/(\$?)([A-Z]{1,3})(\$?)(\d+)(?![\w(])/g, (_, a, c, b, r) => a + (a ? c : G.colName(G.colNum(c) + dc)) + b + (b ? r : +r + dr))).join('');
  function evaluate(src, val) {  // val(c, r) = 칸 값(빈칸 undefined)
    const T = lex(src); let p = 0; const is = k => T[p] && T[p].k === k, eat = k => is(k) ? T[p++] : null, need = k => { if (!eat(k)) throw new Error('식'); };
    const num = v => { if (v == null || v === '') { if (v === '') throw new Error('글자 셈'); return 0; } if (typeof v === 'boolean') return +v; if (typeof v !== 'number') throw new Error('글자 셈'); return v; }, one = v => Array.isArray(v) ? (v.length === 1 ? v[0] : (() => { throw new Error('범위'); })()) : v;
    const cmp = (a, o, b) => { if (a == null) a = typeof b === 'string' ? '' : 0; if (b == null) b = typeof a === 'string' ? '' : 0; if (typeof a === 'string' && typeof b === 'string') { a = a.toLowerCase(); b = b.toLowerCase(); } else if (typeof a !== typeof b) return o === '<>'; return o === '=' ? a === b : o === '<>' ? a !== b : o === '<' ? a < b : o === '>' ? a > b : o === '<=' ? a <= b : a >= b; };
    const FN = {
      SUM: a => a.flat().reduce((t, v) => t + (typeof v === 'number' ? v : 0), 0), COUNT: a => a.flat().filter(v => typeof v === 'number').length, COUNTA: a => a.flat().filter(v => v !== undefined).length, AND: a => a.flat().every(Boolean), OR: a => a.flat().some(Boolean),
      ISNUMBER: a => typeof one(a[0]) === 'number', ROUND: a => { const k = 10 ** num(one(a[1])), n = num(one(a[0])); return Math.sign(n) * Math.round(Math.abs(n) * k + 1e-9) / k; }, MOD: a => { const n = num(one(a[0])), d = num(one(a[1])); return n - d * Math.floor(n / d); }, MAX: a => Math.max(0, ...a.flat().filter(v => typeof v === 'number')),
      COUNTIF: a => { const c = one(a[1]), m = /^(<=|>=|<>|=|<|>)?([\s\S]*)$/.exec(String(c)), n = m[2] !== '' && !isNaN(m[2]) ? +m[2] : m[2]; if (/[*?~]/.test(m[2])) throw new Error('식'); return a[0].filter(v => v !== undefined ? (typeof n === 'number' && typeof v === 'string' && !m[1] ? v === m[2] : cmp(v, m[1] || '=', n)) : m[1] === '<>').length; }
    };
    function atom() {
      let t;
      if ((t = eat('n')) || (t = eat('s'))) return t.v;
      if (eat('(')) { const v = expr(); need(')'); return v; }
      if (eat('-')) return -num(one(unary())); if (eat('+')) return unary();
      if ((t = eat('r'))) { const a = rc(t.v); if (!eat(':')) return [val(...a)]; const e = eat('r'); if (!e) throw new Error('식'); const b = rc(e.v), o = []; for (let r = a[1]; r <= b[1]; r++) for (let c = a[0]; c <= b[0]; c++) o.push(val(c, r)); return o; }
      if ((t = eat('f'))) {
        if (t.v === 'TRUE' || t.v === 'FALSE') return t.v === 'TRUE'; need('(');
        if (t.v === 'IF') { const c = one(expr()); let a, b = false, e1, e2; need(','); let q = p; try { a = is(',') || is(')') ? 0 : expr(); } catch (e) { e1 = e; p = skip(q); } if (eat(',')) { q = p; try { b = expr(); } catch (e) { e2 = e; p = skip(q); } } need(')'); if (c ? e1 : e2) throw c ? e1 : e2; return one(c ? a : b); }
        const a = []; if (!is(')')) do a.push(expr()); while (eat(',')); need(')'); if (!FN[t.v]) throw new Error('모르는 함수'); return FN[t.v](t.v === 'COUNTIF' ? a : a.map(v => Array.isArray(v) ? v : [v]));
      }
      throw new Error('식');
    }
    // 고르지 않은 쪽의 오류(글자 셈 등)는 넘기고, 그 인자가 시작한 곳(i)부터 끝을 찾아 감
    const skip = i => { let d = 0; for (let q = i; q < T.length; q++) { const k = T[q].k; if (k === '(') d++; else if (k === ')') { if (!d) return q; d--; } else if (k === ',' && !d) return q; } return T.length; };
    function unary() { let v = atom(); while (eat('%')) v = num(one(v)) / 100; return v; }
    function mul() { let v = unary(); for (;;) if (eat('*')) v = num(one(v)) * num(one(unary())); else if (eat('/')) { const d = num(one(unary())); if (!d) throw new Error('0'); v = num(one(v)) / d; } else return v; }
    function add() { let v = mul(); for (;;) if (eat('+')) v = num(one(v)) + num(one(mul())); else if (eat('-')) v = num(one(v)) - num(one(mul())); else return v; }
    function expr() { let v = add(); for (const o of ['<=', '>=', '<>', '=', '<', '>']) if (is(o)) { p++; v = cmp(one(v), o, one(add())); break; } return v; }
    const v = one(expr()); if (p < T.length) throw new Error('식'); return v == null ? 0 : v;
  }
  // 파트타이머 근무시간 식: 휴게시간을 뺌(sched.js 의 REST 와 같은 기준)
  const NET = (a, b) => { const h = `ROUND(MOD(${b}-${a},1)*24,2)`; return `IF(AND(ISNUMBER(${a}),ISNUMBER(${b})),${h}-IF(${h}>=8,1,IF(${h}>=4,0.5,0)),"")`; };
  const frac = t => t ? (+t.slice(0, 2) * 60 + +t.slice(3)) / 1440 : '';
  const cellXml = (at, v) => { at = at.replace(/\s+t="[^"]*"/, ''); return v && v.f ? `<c${at}><f>${xe(v.f)}</f></c>` : v === '' || v == null ? `<c${at}/>` : typeof v === 'number' ? `<c${at}><v>${v}</v></c>` : `<c${at} t="inlineStr"><is><t xml:space="preserve">${xe(v)}</t></is></c>`; };
  // 칸 값 바꾸기: edits = { 'E6': 값 }. show = 숨긴 줄이면 다시 보이게 할 줄 번호. 바뀐 뒤 계산식 칸의 값도 새로 셈
  function apply(xml, cells, edits, show) {
    const rows = {}; Object.keys(edits).forEach(k => { const r = rc(k)[1]; (rows[r] = rows[r] || {})[k] = edits[k]; });
    xml = xml.replace(ROW, (all, at, inner) => {
      const n = +attr(at, 'r'), E = rows[n]; if (show.has(n)) at = at.replace(/\s+hidden="[^"]*"/, ''); if (!E) return show.has(n) ? `<row${at}>${inner || ''}</row>` : all; delete rows[n];
      const L = [...(inner || '').matchAll(CELL)].map(m => ({ c: rc(attr(m[1], 'r'))[0], x: m[0], at: m[1], in: m[2] || '' }));
      for (const k in E) { const c = rc(k)[0], o = L.find(y => y.c === c); if (o) { if (!(E[k] && E[k].f) && /<f\b[^>]*\bref="/.test(o.in)) throw new Error('식이 든 칸'); o.x = cellXml(o.at, E[k]); } else if (E[k] !== '') { L.push({ c, x: cellXml(` r="${k}"`, E[k]) }); L.sort((a, b) => a.c - b.c); } }
      return `<row${at.replace(/\s+spans="[^"]*"/, '')}>${L.map(o => o.x).join('')}</row>`;
    });
    if (Object.keys(rows).length) throw new Error('엑셀에 없는 줄');
    const now = Object.assign({}, cells); for (const k in edits) if (edits[k] === '') delete now[k]; else now[k] = edits[k];
    const F = {}, sh = {}, memo = {}; for (const m of xml.matchAll(CELL)) { const f = m[2] && /<f\b([^>]*?)(?:\/>|>([^<]*)<\/f>)/.exec(m[2]); if (!f) continue; const k = attr(m[1], 'r'), si = attr(f[1], 't') === 'shared' ? attr(f[1], 'si') : ''; if (si !== '' && f[2]) sh[si] = { k, f: un(f[2]) }; F[k] = { si, f: f[2] ? un(f[2]) : '', odd: /^(array|dataTable)$/.test(attr(f[1], 't')) }; }
    for (const k in F) if (!F[k].f && !sh[F[k].si]) throw new Error('식의 짝이 없음');  // 함께 쓰는 식의 첫 칸만 바뀌면 나머지가 깨짐
    const val = (c, r) => { const k = G.colName(c) + r; if (!F[k]) return now[k]; if (!(k in memo)) { memo[k] = new Error('돌고 돎'); try { const o = F[k]; let f = o.f; if (o.odd) throw new Error('배열식'); if (!f) { const m = sh[o.si], a = rc(m.k); f = shift(m.f, c - a[0], r - a[1]); } memo[k] = evaluate(f, val); } catch (e) { memo[k] = e; } } if (memo[k] instanceof Error) throw memo[k]; return memo[k]; };
    return xml.replace(CELL, (all, at, inner) => { const k = attr(at, 'r'); if (!F[k]) return all; const f = /<f\b[^>]*?(?:\/>|>[^<]*<\/f>)/.exec(inner)[0]; let v; try { v = val(...rc(k)); } catch (e) { v = null; } at = at.replace(/\s+t="[^"]*"/, '');  // 못 세는 식은 옛 값을 지워 둠(엑셀이 열 때 셈)
      return v === null || (typeof v === 'number' && !isFinite(v)) ? `<c${at}>${f}</c>` : `<c${at}${typeof v === 'string' ? ' t="str"' : typeof v === 'boolean' ? ' t="b"' : ''}>${f}<v>${typeof v === 'string' ? xe(v) : +v}</v></c>`; });
  }

  // ---------- 보관한 파일 + 앱에서 바뀐 칸 ----------
  async function patch(buf, s) {
    const x = await G.readXlsx(buf), p = Sched.parse(x, s.ym), A = p.at; if (p.from !== s.from || p.n !== s.n) throw new Error('기간이 다름'); if (JSON.stringify(p.pt) !== JSON.stringify((s.pt || []).map(({ s, n, d }) => ({ s, n, d })))) throw new Error('파트타이머 표가 다름');
    const left = s.rows.slice(), got = [], pass = (ok) => { for (let i = 0; i < left.length; i++) { const r = left[i], g = A.grid.find(g => !g.on && g.s === r.s && ok(g.i < 0 ? null : p.rows[g.i], r)); if (g) { g.on = 1; got.push([g, r]); left.splice(i--, 1); } } }, eq = (a, b) => Sched.flat(a) === Sched.flat(b);
    pass((o, r) => o && eq(o.n, r.n) && eq(o.j, r.j)); pass((o, r) => o && eq(o.n, r.n)); pass(o => o); pass(o => !o);  // 같은 사람 → 이름 바꾼 줄 → 빈 줄
    if (left.length) throw new Error('빈 줄이 모자람');
    const E = {}, show = new Set(), in2 = (c, r) => x.merges.some(([a, b]) => { const u = rc(a), v = rc(b); return c >= u[0] && c <= v[0] && r >= u[1] && r <= v[1] && (c !== u[0] || r !== u[1]); });
    const put = (c, r, v) => { if (!c || in2(c, r)) throw new Error('쓸 칸이 없음'); E[G.colName(c) + r] = v; }, none = { j: '', n: '', m: '', d: Array(s.n).fill('') };
    const row = (g, o, r, add) => { if (o.j !== r.j) put(A.nc - 1, g.r, r.j); if (o.n !== r.n) put(A.nc, g.r, r.n); if (o.m !== r.m) put(A.mc, g.r, r.m); r.d.forEach((v, i) => { if (v !== o.d[i]) put(A.dc + i, g.r, v); }); if (!add && r.q !== undefined && o.q !== r.q || add && r.q !== '') put(A.qc, g.r, r.q); };
    got.forEach(([g, r]) => { if (g.i < 0) show.add(g.r); row(g, g.i < 0 ? none : p.rows[g.i], r, g.i < 0); }); A.grid.filter(g => !g.on && g.i >= 0).forEach(g => row(g, p.rows[g.i], none));
    const z = await G.unzip(buf), files = [];
    if (A.calc.length) {  // 파트타이머 근무시간: 양식의 식은 휴게시간을 안 빼므로 앱과 같게 바꿈. 매장이 숫자로 적은 칸은 그대로 둠
      const xml = await z.text(x.path), fx = new Set([...xml.matchAll(CELL)].filter(m => /<f\b/.test(m[2] || '')).map(m => attr(m[1], 'r')));
      // 「오후 3시」·1130 처럼 적은 시각은 앱은 읽지만 엑셀은 셈하지 못하므로 진짜 시각으로 바꿈
      const time = k => { const v = x.cells[k], t = v == null ? '' : Sched.clock(v); if (t) { const n = frac(t); if (typeof v !== 'number' || Math.abs(v - n) > 1e-6) E[k] = n; } };
      A.calc.forEach(r => { for (let i = 0; i < s.n; i++) { const c = G.colName(A.dc + i); time(c + (r - 2)); time(c + (r - 1)); if (fx.has(c + r)) E[c + r] = { f: NET(c + (r - 2), c + (r - 1)) }; } });
      for (const k in x.cells) if (typeof x.cells[k] === 'string' && x.cells[k].includes('휴게시간을 빼지 않은 시간')) E[k] = x.cells[k].replace('휴게시간을 빼지 않은 시간', `휴게시간(${Sched.REST})을 뺀 시간`);
    }
    if (!Object.keys(E).length) return new Uint8Array(buf);  // 바꿀 것이 없으면 올린 그대로
    for (const n of z.names) { const t = await z.text(n); files.push([n, n === x.path ? apply(t, x.cells, E, show) : t]); }
    return zip(files);
  }

  // ---------- 앱 내용으로 새로 만들기: 표준 양식과 같은 순서(다시 올릴 수도 있음) ----------
  const FILL = { off: 'E7E6E6', half: 'E7E6E6', leave: 'E2EFDA', unpaid: 'FCE4D6', extra: 'FFF2CC', fam: 'E4DFEC', join: 'DDEBF7', quit: 'DDEBF7' };
  async function fresh(s, store) {
    const reg = [], fonts = ['<font><sz val="11"/><name val="맑은 고딕"/></font>'], fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'], xfs = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>'], add = (l, v) => { const i = l.indexOf(v); return i < 0 ? l.push(v) - 1 : i; };
    const st = o => { const k = JSON.stringify(o); let i = reg.indexOf(k); if (i < 0) { i = reg.push(k) - 1; xfs.push(`<xf numFmtId="${o.nf || 0}" fontId="${add(fonts, `<font>${o.b ? '<b/>' : ''}<sz val="${o.z || 11}"/>${o.c ? `<color rgb="FF${o.c}"/>` : ''}<name val="맑은 고딕"/></font>`)}" fillId="${o.f ? add(fills, `<fill><patternFill patternType="solid"><fgColor rgb="FF${o.f}"/></patternFill></fill>`) : 0}" borderId="${o.x ? 0 : 1}" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="${o.h || 'center'}" vertical="center"${o.w ? ' wrapText="1"' : ''}/></xf>`); } return i + 1; };
    const R = [], M = [], C = G.colName, n = s.n, dc = 5, end = dc + n - 1, days = [...Array(n)].map((_, i) => Sched.addDays(s.from, i)), wd = days.map(d => new Date(d + 'T00:00:00Z').getUTCDay()), red = i => wd[i] === 0 ? 'C00000' : wd[i] === 6 ? '0070C0' : '', H = 'F2F2F2';
    const put = (r, c, v, o, f) => { const w = R[r] = R[r] || { c: [], h: 20 }; w.c[c] = `<c r="${C(c)}${r}" s="${st(o)}"${f ? `${typeof v === 'string' ? ' t="str"' : ''}><f>${xe(f)}</f><v>${xe(v)}</v></c>` : v === '' ? '/>' : typeof v === 'number' ? `><v>${v}</v></c>` : ` t="inlineStr"><is><t xml:space="preserve">${xe(v)}</t></is></c>`}`; }, box = (r1, c1, r2, c2, v, o) => { for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) put(r, c, r === r1 && c === c1 ? v : '', o); if (r1 !== r2 || c1 !== c2) M.push(`${C(c1)}${r1}:${C(c2)}${r2}`); };
    const TOT = [['휴무', r => `COUNTIF(${r},"●")+COUNTIF(${r},"◐")/2+COUNTIF(${r},"½휴특")/2`, 'off'], ['연차', r => `COUNTIF(${r},"연차")+COUNTIF(${r},"반차")/2`, 'leave'], ['무급', r => `COUNTIF(${r},"무급")+COUNTIF(${r},"◎")/2`, 'unpaid'], ['휴일\n근무', r => `COUNTIF(${r},"휴특")+COUNTIF(${r},"½휴특")/2`, 'extra'], ['경조\n기타', r => `COUNTIF(${r},"경조")+COUNTIF(${r},"기타")`, 'etc']], qc = end + 1, mc = qc + TOT.length + 1, hd = { b: 1, f: H, w: 1 };
    box(1, 1, 1, mc, `${s.ym.slice(2, 4)}년 ${+s.ym.slice(5)}월 근무스케줄`, { b: 1, z: 17, x: 1 }); R[1].h = 30; put(2, 1, '매장', { b: 1, x: 1 }); box(2, 2, 2, 4, store, { b: 1, x: 1, h: 'left' });
    // 날짜 머리줄(주마다 묶음). 위 표와 파트타이머 표가 같이 씀
    const head = r => { Sched.weeks(s).forEach(w => box(r, dc + w.i[0], r, dc + w.i[w.i.length - 1], w.i.length > 1 ? `${Sched.md(w.from)} ~ ${Sched.md(w.to)}` : '', hd)); days.forEach((d, i) => { put(r + 1, dc + i, +d.slice(8), { b: 1, f: H, c: red(i) }); put(r + 2, dc + i, '일월화수목금토'[wd[i]], { b: 1, f: H, c: red(i) }); }); };
    // 「직급·성명」은 날짜 숫자와 같은 줄에 있어야 다시 올릴 때 읽힘 → 세 줄을 합치지 않고 가운데 줄에 적음
    head(3); ['구분', 'No.', '직급', '성명'].forEach((t, i) => { box(3, i + 1, 3, i + 1, '', hd); box(4, i + 1, 5, i + 1, t, hd); }); [['당월\n휴무', qc], ...TOT.map((t, i) => [t[0], qc + 1 + i]), ['비고', mc]].forEach(([t, c]) => box(3, c, 5, c, t, hd));
    let r = 6, no = 0;
    Sched.sections(s).forEach(g => { const r0 = r; g.rows.forEach(x => {
      put(r, 1, '', hd); put(r, 2, ++no, {}); put(r, 3, x.j, { w: 1 }); put(r, 4, x.n, { b: 1 }); x.d.forEach((v, i) => { const c = Sched.CODES[v]; put(r, dc + i, v, { f: c ? FILL[c.c] : '' }); });
      const T = Sched.totals(x), rg = `${C(dc)}${r}:${C(end)}${r}`; put(r, qc, x.q === undefined ? '' : x.q, { f: 'FFFF00' }); TOT.forEach((t, i) => put(r, qc + 1 + i, T[t[2]], { nf: 164 }, t[1](rg))); put(r, mc, x.m, { w: 1, h: 'left' }); R[r].h = 26; r++; }); box(r0, 1, r - 1, 1, g.s, hd); });
    r++; put(r, 1, '※ 참고', { b: 1, x: 1, h: 'left' }); put(r++, 3, '빈칸 = 근무', { x: 1, h: 'left' }); Object.keys(Sched.CODES).filter(k => s.rows.some(y => y.d.includes(k))).forEach(k => { put(r, 2, k, { f: FILL[Sched.CODES[k].c] }); put(r++, 3, Sched.CODES[k].t, { x: 1, h: 'left' }); });
    if ((s.pt || []).length) {
      r++; put(r, 1, '파트타이머 근무시간', { b: 1, x: 1, z: 12, h: 'left' }); put(r++, dc, `근무시간은 휴게시간(${Sched.REST})을 뺀 시간입니다.`, { x: 1, z: 10, h: 'left' }); head(r); ['구분', 'No.', '성명', '항목'].forEach((t, i) => { box(r, i + 1, r, i + 1, '', hd); box(r + 1, i + 1, r + 2, i + 1, t, hd); }); box(r, qc, r + 2, qc + 1, '시간 합계', hd); r += 3;
      s.pt.forEach((x, k) => { box(r, 1, r + 2, 1, x.s, {}); box(r, 2, r + 2, 2, k + 1, {}); box(r, 3, r + 2, 3, x.n, { b: 1 }); ['출근', '퇴근', '근무시간'].forEach((t, i) => put(r + i, 4, t, i === 2 ? { z: 10, b: 1, c: '0070C0' } : { z: 10 }));
        x.d.forEach((v, i) => { const [a, b] = (v || '-').split('-'), c = C(dc + i), h = Sched.hours(v); put(r, dc + i, frac(a), { z: 10, nf: 20 }); put(r + 1, dc + i, frac(b), { z: 10, nf: 20 }); put(r + 2, dc + i, a && b ? Math.round(h * 100) / 100 : '', { z: 10, b: 1, c: '0070C0', nf: 164 }, NET(c + r, c + (r + 1))); });
        box(r, qc, r + 2, qc + 1, '', { b: 1, nf: 164 }); put(r, qc, Math.round(x.d.reduce((t, v) => t + Sched.hours(v), 0) * 100) / 100, { b: 1, nf: 164 }, `SUM(${C(dc)}${r + 2}:${C(end)}${r + 2})`); r += 3; });
    }
    const col = (a, b, w) => `<col min="${a}" max="${b}" width="${w}" customWidth="1"/>`;
    const sheet = HEAD + `<worksheet ${NS}><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView showGridLines="0" tabSelected="1" zoomScale="80" zoomScaleNormal="80" workbookViewId="0"><pane xSplit="4" ySplit="5" topLeftCell="E6" activePane="bottomRight" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="16.5"/><cols>${col(1, 1, 7)}${col(2, 2, 6)}${col(3, 3, 11)}${col(4, 4, 13)}${col(dc, end, 6)}${col(qc, mc - 1, 7)}${col(mc, mc, 30)}</cols><sheetData>${R.map((w, i) => w ? `<row r="${i}" ht="${w.h}" customHeight="1">${w.c.join('')}</row>` : '').join('')}</sheetData>${M.length ? `<mergeCells count="${M.length}">${M.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : ''}<pageMargins left="0.3" right="0.3" top="0.4" bottom="0.4" header="0.2" footer="0.2"/><pageSetup paperSize="9" orientation="landscape" fitToHeight="0"/></worksheet>`;
    const bd = '<left style="thin"><color rgb="FFBFBFBF"/></left><right style="thin"><color rgb="FFBFBFBF"/></right><top style="thin"><color rgb="FFBFBFBF"/></top><bottom style="thin"><color rgb="FFBFBFBF"/></bottom>';
    const styles = HEAD + `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="0.0;-0.0;"/></numFmts><fonts count="${fonts.length}">${fonts.join('')}</fonts><fills count="${fills.length}">${fills.join('')}</fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>${bd}<diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs><cellStyles count="1"><cellStyle name="표준" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
    return pack({ sheet, name: `${s.ym.slice(2, 4)}년 ${+s.ym.slice(5)}월`, styles, sst: HEAD + '<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="0" uniqueCount="0"/>' });
  }

  // 만든 엑셀을 다시 읽어 앱 내용과 같은지 봄(직원 줄 순서만 다를 수 있음)
  async function check(bytes, s) {
    const p = Sched.parse(await G.readXlsx(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length)), s.ym), k = (r, q) => JSON.stringify([r.s, r.j, r.n, r.d, r.m, q ? r.q : 0]), L = p.rows.slice();
    if (p.from !== s.from || p.n !== s.n || p.rows.length !== s.rows.length) return false;
    for (const r of s.rows) { const q = typeof r.q === 'number', i = L.findIndex(o => k(o, q) === k(r, q)); if (i < 0) return false; L.splice(i, 1); }
    return JSON.stringify(p.pt) === JSON.stringify((s.pt || []).map(({ s, n, d }) => ({ s, n, d })));
  }
  // → { bytes, from: '올린 파일' | '새로' }
  async function build(s, store, buf) {
    let why = '';
    if (buf) try { const bytes = await patch(buf, s); if (await check(bytes, s)) return { bytes, kept: true }; why = '다시 읽은 내용이 다름'; } catch (e) { why = e.message; }
    const bytes = await fresh(s, store); if (!await check(bytes, s)) throw new Error('엑셀을 만들었지만 앱 내용과 달라 내려받지 않았습니다. 본사에 알려 주세요.');
    return { bytes, kept: false, why };
  }
  const b64 = { enc(u) { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); }, dec(s) { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; } };
  window.SchedX = { slim, patch, fresh, build, check, evaluate, shift, b64 };
})();
