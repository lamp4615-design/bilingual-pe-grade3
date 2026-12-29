/* 各頁面：每個函式回傳 {html, after()}。
   資訊架構（老師上課前的使用順序）：
   首頁「今天上哪一節」→ 單節頁（本節重點＋五個分頁：上課流程／語詞口令／場地器材／評量／目標課綱）
   單元頁（概覽／各節／語詞／評量／課綱）；QR code 頁；教師後台（另開，資料共用同一份教案） */
const Pages = {};

/* ---------- 共用小工具 ---------- */
const CNUM = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'];
const starTxt = (n) => '★'.repeat(n) + '☆'.repeat(3 - n);
const asList = (v) => (Array.isArray(v) ? v : v ? [v] : []);
const strip = (t) => String(t || '').replace(/^(技能|認知|情意)：/, '');
/* 活動名稱「Part 1 揮棒與瞄準」→ {tag:'Part 1', name:'揮棒與瞄準'}；名稱要完整顯示，不能只剩 Part 1 */
const actName = (a) => { const m = String(a['名稱'] || '').match(/^(Part\s*\d+)\s*(.*)$/); return m ? { tag: m[1], name: m[2] || m[1] } : { tag: '', name: a['名稱'] }; };
/* 沒有計分表的單元（接力賽）：他評和自評的項目都要列出來 */
const evText = (s) => { const e = s['學生評量'] || {}; return [(e['同儕'] || []).length ? '他評 ' + e['同儕'].join('、') : '', (e['自評'] || []).length ? '自評 ' + e['自評'].join('、') : ''].filter(Boolean).join('；'); };
const SPEAK_OK = typeof window !== 'undefined' && 'speechSynthesis' in window;
/* 文字中的英文口令（以 ! 或 ? 結尾）加強顯示，方便一眼找到要說的話 */
function hi(text) {
  return String(text || '').split(/((?:[“"])?[A-Z][A-Za-z' ,.\-]*[!?](?:[”"])?)/).map((p, i) => (i % 2 ? `<b class="en">${esc(p)}</b>` : esc(p))).join('');
}
/* 可點的英文字詞：按一下唸出來（瀏覽器內建語音，免網路） */
const sayChip = (t, cls) => `<button type="button" class="chip say ${cls || ''}" data-say="${esc(t)}" lang="en">${SPEAK_OK ? '<span class="spk" aria-hidden="true">🔊</span>' : ''}${esc(t)}</button>`;
const sayChips = (arr, cls) => (arr || []).map((t) => sayChip(t, cls)).join('');
function bindSay(root) {
  if (!SPEAK_OK) return;
  $$('[data-say]', root).forEach((b) => { b.onclick = () => { const u = new SpeechSynthesisUtterance(b.dataset.say.replace(/（.*?）/g, '')); u.lang = 'en-US'; u.rate = 0.85; speechSynthesis.cancel(); speechSynthesis.speak(u); }; });
}
/* 把一段流程拆成步驟：①②③、階段一二、「名稱（N 分）：」、「流程：」「計分…：」 */
function splitSteps(text) {
  text = String(text || '');
  const marks = new Set();
  for (const m of text.matchAll(/[①②③④⑤⑥⑦⑧⑨⑩]|階段[一二三四五]/g)) marks.add(m.index);
  for (const m of text.matchAll(/(^|[。；])\s*((?:[^。；：①-⑩]{1,16}[（(]\d+\s*分(?:鐘)?[）)])|流程|每個打擊的流程|計分[^：。；]{0,12})：/g)) marks.add(m.index + m[1].length);
  const idx = [...marks].sort((a, b) => a - b);
  if (!idx.length) return [{ title: '', body: text }];
  const out = [];
  if (idx[0] > 0 && text.slice(0, idx[0]).trim()) out.push({ title: '', body: text.slice(0, idx[0]).trim() });
  idx.forEach((st, k) => {
    const seg = text.slice(st, idx[k + 1] === undefined ? text.length : idx[k + 1]).trim();
    const c = seg.indexOf('：');
    if (c > 0 && c <= 30) out.push({ title: seg.slice(0, c).replace(/^[①-⑩]\s*/, (x) => x.trim() + ' '), body: seg.slice(c + 1) });
    else out.push({ title: '', body: seg });
  });
  return out.filter((x) => x.body || x.title);
}
function stepBody(body) {
  const parts = body.split('➔').map((x) => x.trim()).filter(Boolean);
  if (parts.length >= 3) return `<ol class="chain">${parts.map((p) => `<li>${hi(p)}</li>`).join('')}</ol>`;
  return `<p>${hi(body)}</p>`;
}
const stepsHtml = (text) => `<div class="stepz">${splitSteps(text).map((s) => `<div class="stp">${s.title ? `<div class="stp-t">${hi(s.title)}</div>` : ''}${stepBody(s.body)}</div>`).join('')}</div>`;
/* 評量規準的某一項在第 no 節的等第文字與自評題（有「各節等第」「各節自評」就用該節的） */
function rubricFor(L, item, no) {
  const r = (L['評量規準'] || []).find((x) => x['項目'] === item); if (!r) return null;
  return { r, grade: (r['各節等第'] || {})[String(no)] || r['等第'], self: (r['各節自評'] || {})[String(no)] || r['學生自評'] };
}
/* 學習項目（新字詞、英語用語）依節次 */
function wordsOf(learning, n) {
  const it = (learning && learning['項目']) || [];
  const first = (i) => (i['首次節'] != null ? i['首次節'] : Math.min(...(i['出現節'] || [99])));
  return {
    words: it.filter((i) => i['類型'] === '新字詞' && first(i) === n).map((i) => i['內容']),
    newPhr: it.filter((i) => i['類型'] === '英語用語' && i['新'] && first(i) === n).map((i) => i['內容']),
    review: it.filter((i) => i['類型'] === '英語用語' && (i['出現節'] || []).includes(n) && first(i) < n).map((i) => i['內容'])
  };
}
/* 教師後台深層連結：直接開到某單元某節的某個分頁 */
function consoleLink(tab, uid, sec, label, cls) {
  const u = API.consoleUrl(); if (!u) return '';
  const q = `tab=${tab}&unit=${encodeURIComponent(uid)}${sec ? '&sec=' + sec : ''}${store.get('cur_class', '') ? '&cls=' + encodeURIComponent(store.get('cur_class', '')) : ''}`;
  return `<a class="btn sm ${cls || 'ghost'}" href="${esc(u + (u.includes('?') ? '&' : '?') + q)}" target="_blank" rel="noopener">${label} ↗</a>`;
}
/* 教師後台的按鈕（另開分頁）：q 是後台網址的參數，例如 'tab=rec'；沒設定後台網址就不顯示 */
const consoleHref = (q) => { const u = API.consoleUrl(); return u ? u + (u.includes('?') ? '&' : '?') + q : ''; };
function consoleBtn(q, label, primary) {
  const u = API.consoleUrl(); if (!u) return '';
  return `<a class="btn ${primary ? '' : 'ghost'}" href="${esc(consoleHref(q))}" target="_blank" rel="noopener">${label} ↗</a>`;
}
const consoleQ = (tab, uid, sec) => `tab=${tab}&unit=${encodeURIComponent(uid)}${sec ? '&sec=' + sec : ''}${store.get('cur_class', '') ? '&cls=' + encodeURIComponent(store.get('cur_class', '')) : ''}`;
/* 上課進度：教師後台「教學紀錄」（後端 progress 動作）；讀不到就回傳 null */
const within = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('逾時')), ms))]);   // 後端慢時首頁不要卡住
let _prog = null, _progAt = 0;
async function progress() {
  if (_prog && Date.now() - _progAt < 120000) return _prog;
  try { _prog = await within(API.student('progress', {}), 5000); _progAt = Date.now(); } catch (e) { _prog = null; }
  return _prog;
}
async function classList() {
  try { const r = await within(DATA.roster(), 5000); return [...new Set(r.map((x) => x['班級']).filter(Boolean))].sort(); } catch (e) { return []; }
}

/* ---------- 首頁：今天上哪一節 ---------- */
Pages.home = async function () {
  const units = await DATA.units();
  const uid = units.some((u) => u.id === store.get('cur_unit')) ? store.get('cur_unit') : units[units.length - 1].id;
  const [{ lesson: L }, prog, classes] = await Promise.all([DATA.unit(uid), progress(), classList()]);
  let cls = store.get('cur_class', '');
  if (classes.length && !classes.includes(cls)) { cls = classes[0]; store.set('cur_class', cls); }
  const mine = (prog || []).filter((r) => r['單元'] === L['課程名稱'] && (!cls || r['班級'] === cls)).sort((a, b) => (a['日期'] < b['日期'] ? -1 : a['日期'] > b['日期'] ? 1 : a['節'] - b['節']));
  const done = {}; mine.forEach((r) => { done[r['節']] = r; });
  const last = mine[mine.length - 1];
  const S = L['節次'];
  let sug = S[0]['節'], why = '單元第一節';
  if (last) {
    const nxt = S.find((s) => s['節'] > last['節']);
    if (last['進度'] && last['進度'] !== '已完成') { sug = last['節']; why = `上次（${last['日期']}）第 ${last['節']} 節「${last['進度']}」，接著完成`; }
    else if (nxt) { sug = nxt['節']; why = `上次（${last['日期']}）上完第 ${last['節']} 節`; }
    else { sug = last['節']; why = '全部節次都上過了'; }
  } else if (store.get('last_' + uid)) { sug = store.get('last_' + uid); why = '這台裝置上次看的節次（後台沒有教學紀錄）'; }
  const s = S.find((x) => x['節'] === sug) || S[0];
  const pc = s['同儕計分'];
  const tile = (x) => { const d = done[x['節']]; const st = d ? (d['進度'] === '已完成' ? 'done' : 'part') : '';
    return `<a class="tile ${st} ${x['節'] === sug ? 'sug' : ''}" href="#/u/${uid}/s/${x['節']}"><span class="no">${x['節']}</span>
      <span class="tt"><b>${esc(x['主題'])}</b>${x['主題英文'] ? `<small lang="en">${esc(x['主題英文'])}</small>` : ''}</span>
      <span class="st">${d ? (d['進度'] === '已完成' ? '✓ ' : '◐ ') + esc(String(d['日期']).slice(5)) : x['節'] === sug ? '建議' : ''}</span></a>`; };
  return {
    html: `<section class="pick">
      <h1>今天上哪一節？</h1>
      <div class="row pickbar">
        <div class="seg" role="tablist">${units.map((u) => `<button role="tab" data-unit="${esc(u.id)}" class="${u.id === uid ? 'on' : ''}">${esc(u.title)}</button>`).join('')}</div>
        ${classes.length ? `<label class="inl">班級 <select id="cls">${classes.map((c) => `<option ${c === cls ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>` : ''}
      </div>
      <a class="card today" href="#/u/${uid}/s/${s['節']}">
        <div class="small muted">建議今天　·　${esc(why)}</div>
        <div class="today-h"><span class="no big">${s['節']}</span><div><h2>${esc(s['主題'])}</h2>${s['主題英文'] ? `<div class="lead-en" lang="en">${esc(s['主題英文'])}</div>` : ''}</div></div>
        <ul class="facts">
          ${(s['本節目標'] || []).length ? `<li><b>技能</b>${esc(strip(s['本節目標'][0]))}</li>` : ''}
          <li><b>評量</b>${esc(pc ? pc['對應評量項目'] + '（學生他評）' : evText(s))}</li>
          ${last && last['節'] === s['節'] && last['未完成'] ? `<li><b>上次沒完成</b>${esc(last['未完成'])}</li>` : ''}
          ${last && last['下次複習'] ? `<li><b>要複習</b>${esc(last['下次複習'])}</li>` : ''}
        </ul>
        <span class="btn">開始備課 →</span></a>
      <h2 class="h-sm">全部節次 <span class="small muted">${prog ? '✓ 已上完　◐ 部分完成（來自教師後台的教學紀錄）' : '上課進度要在教師後台「教學紀錄」登記後才會顯示'}</span></h2>
      <div class="tiles">${S.map(tile).join('')}</div>
      ${API.consoleUrl() ? `<div class="card tools">
        <h2 class="h-sm">下課後：教師後台 <span class="small muted">另開分頁，用你的 Google 帳號登入</span></h2>
        <div class="grp"><span class="small muted">體育成績（跑步、跳遠、跳繩…）</span><div class="row">${consoleBtn('tab=rec', '登記成績', true)}${consoleBtn('tab=view', '成績總覽')}<a class="btn ghost" href="#/jump">跳繩得分對照表一覽 →</a></div></div>
        <div class="grp"><span class="small muted">第 ${s['節']} 節（${esc(L['課程名稱'])}）</span><div class="row">${pc ? consoleBtn(consoleQ('peer', uid, s['節']), '看他評結果') : ''}${consoleBtn(consoleQ('grade', uid, s['節']), '課堂評分')}${consoleBtn(consoleQ('jrn', uid, last ? last['節'] : s['節']), '教學紀錄')}</div></div>
      </div>` : ''}
      <div class="row quick">
        <a class="btn ghost" href="#/u/${uid}">${esc(L['課程名稱'])}單元總覽</a>
        <a class="btn ghost" href="#/go">QR code（學生 iPad、老師手機）</a>
      </div></section>`,
    after: () => {
      $$('[data-unit]').forEach((b) => { b.onclick = () => { store.set('cur_unit', b.dataset.unit); route(); }; });
      if ($('#cls')) $('#cls').onchange = (e) => { store.set('cur_class', e.target.value); route(); };
    }
  };
};

/* ---------- 跳繩成績：普及化跳繩得分對照表一覽 ＋ 登記入口 ----------
   對照表是公開資料（不含學生）；真正「登記」在教師後台（要 Google 登入），這裡每個項目一顆按鈕直接開到該項目。 */
Pages.jump = async function () {
  const E = JUMP.events, rows = JUMP.scores, tierName = (s) => JUMP.tierOf(s).k;
  const reg = (e) => consoleBtn('tab=rec&item=' + encodeURIComponent(e.name), `${e.short}　<small>${e.sub}</small>`, true);
  const head = E.map((e) => `<th scope="col"><b>${e.short}</b><small>${e.sub}</small>${API.consoleUrl() ? `<a class="noprint" href="${esc(consoleHref('tab=rec&item=' + encodeURIComponent(e.name)))}" target="_blank" rel="noopener">登記 ↗</a>` : ''}</th>`).join('');
  const ex = 90, exI = E[0].col.findIndex((t) => ex >= t), exScore = JUMP.scores[exI], exTier = JUMP.tierOf(exScore);
  const body = rows.map((s, i) => {
    const t = JUMP.tierOf(s), first = i === 0 || tierName(rows[i - 1]) !== t.k, span = rows.filter((x) => tierName(x) === t.k).length;
    return `<tr class="${first ? 'tier-top' : ''}">${first ? `<td rowspan="${span}" class="tcell"><span class="jt ${t.c}">${t.k}</span></td>` : ''}<th scope="row">${s}</th>${E.map((e) => `<td>${e.col[i]}</td>`).join('')}</tr>`;
  }).join('');
  const hasConsole = !!API.consoleUrl();
  return {
    html: `<h1>跳繩成績</h1>
      <p class="muted">普及化跳繩各單項計次得分對照表（臺中市 104 學年度）。<b>次數達到某一列的數字，就得到那一列的分數</b>；連 10 分那列都沒達到，記 0 分（待加強）。</p>
      <div class="card tools">
        <h2 class="h-sm">登記成績 <span class="small muted">${hasConsole ? '選項目，另開教師後台（用你的 Google 帳號登入）。小幫手數次數，用你的 iPad／手機登記。' : ''}</span></h2>
        ${hasConsole ? `<div class="grp"><span class="small muted">個人</span><div class="row">${E.filter((e) => !e.team).map(reg).join('')}</div></div>
        <div class="grp"><span class="small muted">團體（一隊填一個數字）</span><div class="row">${E.filter((e) => e.team).map(reg).join('')}</div></div>
        <div class="grp"><div class="row">${consoleBtn('tab=view', '成績總覽（含得分、等第）')}</div></div>`
        : '<p class="small muted">還沒設定教師後台網址：到 ⚙ 設定貼上網址，這裡就會出現登記按鈕。</p>'}
      </div>
      <h2 class="h-sm">得分對照表一覽 <button class="btn sm ghost noprint" id="jprint">列印這張表</button></h2>
      <div class="card scroll"><table class="jtab">
        <thead><tr><th rowspan="2" scope="col">等第</th><th rowspan="2" scope="col">得分</th><th colspan="4" class="g1">個人（跳了幾下）</th><th colspan="2" class="g1">團體（一隊共幾下）</th></tr><tr>${head}</tr></thead>
        <tbody>${body}</tbody></table></div>
      <p class="small muted">怎麼看：以${E[0].short}為例，跳了 ${ex} 下 → 由上往下找，第一個「不超過 ${ex}」的次數是 ${E[0].col[exI]}，得 <b>${exScore} 分</b>（${exTier.k}）。</p>`,
    after: () => { if ($('#jprint')) $('#jprint').onclick = () => window.print(); }
  };
};

/* ---------- 單元頁共用 ---------- */
function unitTabs(id, cur) {
  const t = [['', '概覽'], ['s', '各節'], ['words', '語詞'], ['assess', '評量'], ['map', '課綱']];
  return `<div class="tabs">${t.map(([k, n]) => `<a class="${cur === k ? 'on' : ''}" href="#/u/${id}${k ? '/' + k : ''}">${n}</a>`).join('')}</div>`;
}
function unitHead(L) {
  return `<div class="small noprint"><a href="#/u">← 全部單元</a></div><h1>${esc(L['單元名稱'])}</h1>
    <div class="row small muted"><span>${esc(L['實施年級'])} ${esc(L['班級人數'])} 人</span><span>·</span><span>${L['節次'].length} 節 × ${esc(L['每節分鐘'] || 40)} 分</span><span>·</span><span>${esc((L['場地'] || []).join('、'))}</span>${L['狀態'] ? `<span class="chip new">${esc(L['狀態'])}</span>` : ''}</div>`;
}
Pages.units = async function () {
  const units = await DATA.units(); let cards = '';
  for (const u of units) {
    const { lesson: L } = await DATA.unit(u.id);
    cards += `<a class="card ucard" href="#/u/${esc(u.id)}"><h3>${esc(L['單元名稱'])}</h3>
      <div class="small muted">${esc(L['實施年級'])} · ${L['節次'].length} 節 · ${esc(L['單元週數'])} 週</div>
      <ol class="small mini-list">${L['節次'].map((s) => `<li>${esc(s['主題'])}</li>`).join('')}</ol></a>`;
  }
  return { html: `<h1>教案</h1><div class="grid">${cards}</div>` };
};

/* ---------- 單元概覽：先看重點，背景資料收合 ---------- */
Pages.unit = async function (id) {
  const { lesson: L } = await DATA.unit(id);
  const tm = L['中英文使用時機'] || {}, lg = L['語言目標'] || {};
  const det = (t, body) => (body ? `<details class="card"><summary>${t}</summary>${body}</details>` : '');
  const list = (a) => (a && a.length ? `<ul>${a.map((x) => `<li>${esc(typeof x === 'string' ? x : JSON.stringify(x))}</li>`).join('')}</ul>` : '');
  return {
    html: `${unitHead(L)}${unitTabs(id, '')}
    <div class="card"><h3>單元學習目標</h3><ol class="goals">${L['內容目標'].map((g) => `<li>${esc(g['文字'])} <span class="small muted">${esc(g['id'])}</span></li>`).join('')}</ol></div>
    <div class="card"><h3>十節怎麼串起來</h3><div class="flowline">${L['節次'].map((s) => `<a href="#/u/${id}/s/${s['節']}"><span class="no">${s['節']}</span><span>${esc(s['主題'])}</span></a>`).join('')}</div></div>
    <h2 class="h-sm">設計背景（需要時展開）</h2>
    ${det('教學設計理念', `<p>${esc(L['教學設計理念'])}</p>`)}
    ${det('中／英文使用時機', `<div class="scroll"><table><thead><tr><th></th><th>英文</th><th>中文</th></tr></thead><tbody>${['教師', '學生'].filter((w) => tm[w]).map((w) => `<tr><td><b>${w}</b></td><td>${esc(tm[w]['英文'])}</td><td>${esc(tm[w]['中文'])}</td></tr>`).join('')}</tbody></table></div>
      <p class="small"><b>Language of learning</b> ${chips(lg.of, 'say')}</p><p class="small"><b>for learning</b> ${chips(lg['for'], 'say')}</p><p class="small"><b>through learning</b> ${chips(lg.through, 'say')}</p>`)}
    ${det('教學方法與策略', list((L['教學方法'] || []).concat(L['教學策略'] || [])))}
    ${det('學生準備度', L['學生準備度'] ? `<ul>${Object.entries(L['學生準備度']).map(([k, v]) => `<li><b>${esc(k)}</b>：${esc(Array.isArray(v) ? v.join('、') : v)}</li>`).join('')}</ul>` : '')}
    ${det('器材與教學資源（全單元）', `<div>${chips(L['教學資源'], 'say')}</div>`)}
    ${det('議題融入', list(L['議題融入']))}`
  };
};

/* ---------- 各節列表 ---------- */
Pages.sessions = async function (id) {
  const { lesson: L } = await DATA.unit(id);
  return {
    html: `${unitHead(L)}${unitTabs(id, 's')}<div class="grid">${L['節次'].map((s) => `
      <a class="card sess" href="#/u/${id}/s/${s['節']}"><div class="no">${s['節']}</div>
        <div><b>${esc(s['主題'])}</b>${s['主題英文'] ? `<div class="small" lang="en">${esc(s['主題英文'])}</div>` : ''}
        <div class="small" style="margin-top:6px">${esc(strip(((s['本節目標'] || [])[0]) || (s['複習'] || [])[0] || ''))}</div>
        ${s['同儕計分'] ? `<div class="small muted">評量：${esc(s['同儕計分']['對應評量項目'])}</div>` : ''}</div></a>`).join('')}</div>`
  };
};

/* ---------- 單節頁：本節重點＋五個分頁 ---------- */
const VIEWS = [['flow', '上課流程', '每段做什麼、說什麼'], ['words', '語詞口令', '要說的英文、新字詞'], ['field', '場地器材', '器材清單、配置圖'], ['assess', '評量', '學生他評、等第、自評'], ['goals', '目標課綱', '本節目標、對應條文']];
function vFlow(s) {
  const seg = (key, name, min, body, a) => { const x = a && a['名稱'] ? actName(a) : { tag: '', name };
    return `<section class="seg-card" id="${key}"><h3><span>${x.tag ? `<span class="ptag">${esc(x.tag)}</span>` : ''}${esc(x.name)}</span><span class="min">${min} 分</span></h3>
    ${a && a['教師語句'] ? `<div class="say-row"><b>老師說</b>${sayChips(a['教師語句'])}</div>` : ''}
    ${a && a['學生回應'] ? `<div class="say-row"><b>學生說</b>${sayChips(a['學生回應'], 'ss')}</div>` : ''}
    ${body}
    ${a && a['提醒'] ? `<div class="tip"><b>注意</b>${hi(a['提醒'].replace(/^※\s*/, ''))}</div>` : ''}
    ${a && (a['TPR流程'] || a['CLIL4C']) ? `<details class="more"><summary>TPR／4C／對應條文</summary>
      ${a['TPR流程'] ? `<div class="steps"><div><b>聽 LISTEN</b>${esc(a['TPR流程']['聽'])}</div><div><b>做 DO</b>${esc(a['TPR流程']['做'])}</div><div><b>說 SAY</b>${esc(a['TPR流程']['說'])}</div></div>` : ''}
      ${a['CLIL4C'] ? `<p class="small">內容：${esc(a['CLIL4C']['內容'])}；溝通：${esc(a['CLIL4C']['溝通'])}；認知：${esc(a['CLIL4C']['認知'])}；文化：${esc(a['CLIL4C']['文化'])}</p>` : ''}
      <div class="small">${chips(a['對應學習表現'], 'code')}${chips(a['對應學習內容'], 'code')}${chips(a['對應目標'])}</div></details>` : ''}</section>`; };
  const t = s['總結'];
  const parts = [['w', '', '暖身', s['暖身分鐘']]].concat(s['活動'].map((a, i) => { const x = actName(a); return ['a' + i, x.tag, x.name, a['分鐘']]; }), [['sum', '', '總結', s['總結分鐘']]]);
  return `<div class="timeline noprint">${parts.map(([k, tg, n, m]) => `<a href="javascript:void(0)" data-jump="${k}" style="flex:${m}" title="${esc((tg ? tg + ' ' : '') + n)}">${tg ? `<small>${esc(tg)}</small>` : ''}<span>${esc(n)}</span><small>${m} 分</small></a>`).join('')}</div>
    ${seg('w', '暖身（準備）', s['暖身分鐘'], stepsHtml(s['暖身']['說明']), s['暖身'])}
    ${s['活動'].map((a, i) => seg('a' + i, a['名稱'], a['分鐘'], stepsHtml(a['流程']), a)).join('')}
    ${seg('sum', '總結', s['總結分鐘'], `<div class="stepz"><div class="stp"><div class="stp-t">提問</div><ol>${t['提問'].map((q) => `<li>${hi(q)}</li>`).join('')}</ol></div>
      <div class="stp"><div class="stp-t">Exit ticket</div><p>${hi(t['Exit'])}</p></div><div class="stp"><div class="stp-t">小組積分與預告</div><p>${hi(t['預告'])}</p></div></div>`)}`;
}
function vWords(s, n, learning, D) {
  const w = wordsOf(learning, n);
  const all = []; [s['暖身']].concat(s['活動']).forEach((a) => (a['教師語句'] || []).forEach((x) => { if (!all.includes(x)) all.push(x); }));
  const resp = []; s['活動'].forEach((a) => (a['學生回應'] || []).forEach((x) => { if (!resp.includes(x)) resp.push(x); }));
  const d = D && D['節次'].find((x) => x['節'] === n);
  const spk = (wh) => `<span class="who w-${esc(wh)}">${esc({ T: '老師', Ss: '全班' }[wh] || wh)}</span>`;
  return `<p class="small muted">${SPEAK_OK ? '點一下字詞會唸出來（瀏覽器語音）。' : ''}</p>
    <div class="card"><h3>本節新字詞 <span class="small muted">${w.words.length} 個</span></h3>${w.words.length ? `<div class="bigchips">${sayChips(w.words, 'new')}</div>` : '<p class="muted small">本節沒有新字詞，著重複習。</p>'}
      ${w.newPhr.length ? `<h4>本節新口令</h4><div>${sayChips(w.newPhr, 'new')}</div>` : ''}</div>
    <div class="card"><h3>老師口令（依出現順序）</h3><div>${sayChips(all)}</div>
      ${resp.length ? `<h4>學生回應</h4><div>${sayChips(resp, 'ss')}</div>` : ''}</div>
    <div class="card"><h3>複習（承接前面節次）</h3><ul>${(s['複習'] || []).map((x) => `<li>${hi(x)}</li>`).join('')}</ul>
      ${w.review.length ? `<h4>本節會再用到的舊口令</h4><div>${sayChips(w.review)}</div>` : ''}</div>
    ${d ? `<div class="card"><h3>情境對話腳本</h3><p class="muted small">情境：${esc(d['生活情境'])}</p>${(d['場景'] || []).map((sc) => `<details><summary>${esc(sc['名稱'])}</summary><p class="small muted">${esc(sc['說明'])}</p>${sc['對話'].map((l) =>
      `<div class="dlg">${spk(l['說話者'])}<div>${esc(l['英文'])}${l['中文'] ? `<div class="zh">${esc(l['中文'])}</div>` : ''}${l['提示'] ? `<div class="hint">${esc(l['提示'])}</div>` : ''}</div></div>`).join('')}</details>`).join('')}
      ${(d['預期不熟悉'] || []).length ? `<h4>預期較不熟悉</h4><ul>${d['預期不熟悉'].map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}</div>` : ''}`;
}
function vField(id, s) {
  const g = s['圖'] || {}, figs = asList(g['場地']).concat(asList(g['動作'])), notes = s['場地配置說明'] || [];
  const key = `prep_${id}_${s['節']}`, ck = store.get(key, []);
  const img = (nm) => `<figure><a href="img/${esc(id)}/${encodeURIComponent(nm)}" target="_blank" rel="noopener"><img loading="lazy" src="img/${esc(id)}/${encodeURIComponent(nm)}" alt="${esc(nm.replace(/\.\w+$/, '').replace(/^圖\d+_/, ''))}"></a><figcaption>${esc(nm.replace(/\.\w+$/, '').replace(/_/g, ' '))}</figcaption></figure>`;
  return `<div class="card"><h3>器材清單 <span class="small muted">上課前勾一勾（存在這台裝置）</span></h3>
      <ul class="checks" data-key="${key}">${(s['器材'] || []).map((e, i) => `<li><label><input type="checkbox" data-i="${i}" ${ck.includes(i) ? 'checked' : ''}> ${esc(e)}</label></li>`).join('')}</ul>
      <button class="btn sm ghost" id="ckclear">全部取消勾選</button></div>
    <div class="card"><h3>場地與動線</h3><p class="small muted">場地：${esc(s['場地'] || '')}</p>${notes.length ? `<ul class="plain">${notes.map((t) => `<li>${hi(t)}</li>`).join('')}</ul>` : ''}
      ${figs.length ? `<div class="figs">${figs.map(img).join('')}</div><p class="small muted noprint">點圖可放大。</p>` : ''}</div>`;
}
/* 他評對照圖：一個計分項目的每個分數（有圖就放圖）；沒有圖的先用文字 */
function peerPics(id, pc, refs) {
  const img = (k) => (k && refs.has(k) ? `<img loading="lazy" src="img/${esc(id)}/${encodeURIComponent('評分')}/${encodeURIComponent(k)}.jpg" alt="">` : '');
  return `<div class="ppics">${pc['項目'].map((it) => { const ref = it['參考'] || [];
    return `<div class="ppic"><b>${esc(it['名稱'])}</b><div class="small muted">${esc(it['看']['中文'])} <span lang="en">${esc(it['看']['英文'])}</span></div>
      ${ref.some((r) => img(r['圖'])) ? `<div class="pp-row">${ref.filter((r) => img(r['圖'])).map((r) => `<figure>${img(r['圖'])}<figcaption>${r['對'] ? '✓' : '✗'} ${esc(r['文字'])}</figcaption></figure>`).join('')}</div>` : ''}
      <div class="pp-row">${it['選項'].map((o) => `<figure>${img(o['圖'])}<figcaption><b>${o['分']} 分</b> ${esc(o['文字'])}</figcaption></figure>`).join('')}</div></div>`; }).join('')}</div>`;
}
/* 這一節還缺哪幾張對照圖（評03…） */
const missingPics = (pc, refs) => [...new Set(pc['項目'].flatMap((it) => it['選項'].concat(it['參考'] || [])).map((x) => x['圖']).filter((k) => k && !refs.has(k)).map((k) => k.slice(0, 3)))].sort();
function vAssess(id, L, s, refs, size) {
  const pc = s['同儕計分'] && peerPlan(s['同儕計分'], size), ev = s['學生評量'] || { '自評': [], '同儕': [] }, hasPic = !!(pc && pc['項目'].every((i) => i['選項']));
  const watch = (ev['同儕'] || []).map((it) => { const x = rubricFor(L, it, s['節']), w = x && x.r['同儕觀察']; return `<li><b>${esc(it)}</b>　${esc(w ? w['中文'] : '')} <span class="muted small" lang="en">${esc(w ? w['英文'] : '')}</span></li>`; }).join('');
  const self = ev['自評'].map((it) => { const x = rubricFor(L, it, s['節']); return `<li><b>${esc(it)}</b>　${esc(x ? x.self['中文'] : '')} <span class="muted small" lang="en">${esc(x ? x.self['英文'] : '')}</span></li>`; }).join('');
  const tItems = s['教師評量'] || ev['自評'].concat(ev['同儕'] || []);
  const tg = tItems.map((it) => { const x = rubricFor(L, it, s['節']); if (!x) return '';
    return `<tr><td><b>${esc(it)}</b>${pc && pc['對應評量項目'] === it ? '<div class="small muted">由學生他評換算</div>' : ''}</td><td>${esc(x.grade['優異'])}</td><td>${esc(x.grade['達成'])}</td><td>${esc(x.grade['努力中'])}</td></tr>`; }).join('');
  let peer = '';
  if (pc) {
    const pair = !!pc['配對'];
    const rot = `<table class="mini"><thead><tr><th>輪</th><th>${pair ? '觀察員 → 打者（一對一）' : '計分員'}</th>${pair ? '' : '<th>受評順序</th>'}</tr></thead><tbody>${pc['輪替'].map((r) => pair
      ? `<tr><td>第 ${r['輪']} 輪</td><td>${r['計分員'].map((k, i) => `${k}→${r['打者'][i]}`).join('　')}</td></tr>`
      : `<tr><td>第 ${r['輪']} 輪</td><td>${r['計分員'].join('、')} 號</td><td>${r['打者'].join(' → ')}</td></tr>`).join('')}</tbody></table>`;
    const head = `<tr><th>${pair ? '輪／打者' : '打者編號'}</th>${pc['項目'].map((it) => `<th>${esc(it['名稱'])}<br><small>${it['分數'].join('／')}</small></th>`).join('')}<th>本次得分<br><small>0～${pc['滿分']}</small></th></tr>`;
    const blank = (lb) => `<tr><td>${lb}</td>${pc['項目'].map(() => '<td></td>').join('')}<td></td></tr>`;
    const sheet = pair
      ? `<div class="sheet"><b>第${CNUM[s['節']]}節　觀察員：＿＿隊＿＿號（每位觀察員一張）</b><table class="mini sheet-t"><thead>${head}</thead><tbody>${pc['輪替'].map((r) => blank(`第 ${r['輪']} 輪　打者＿＿隊＿＿號`)).join('')}</tbody></table></div>`
      : pc['輪替'].map((r) => `<div class="sheet"><b>第${CNUM[s['節']]}節　第 ${r['輪']} 輪　組別：＿＿　計分員：${r['計分員'].join('、')} 號（每位計分員各填一張）</b><table class="mini sheet-t"><thead>${head}</thead><tbody>${r['打者'].map((b) => blank(b + ' 號')).join('')}</tbody></table></div>`).join('');
    const crit = `<h4>計分項目</h4><table class="mini"><thead><tr><th>項目</th><th>分數</th><th>怎麼給分</th></tr></thead><tbody>${pc['項目'].map((it) => `<tr><td><b>${esc(it['名稱'])}</b></td><td>${it['分數'].join('／')}</td><td>${esc(it['說明'])}</td></tr>`).join('')}</tbody></table>`;
    peer = `<div class="card score" id="peer"><h3>學生他評　<span class="small muted">計分員用 iPad 看圖評同學，分數直接進教師後台</span></h3>
      <p class="small">${esc(pc['方式'])}</p>
      ${hasPic ? peerPics(id, pc, refs) : ''}${hasPic && missingPics(pc, refs).length ? `<p class="small muted noprint">還缺的對照圖：${missingPics(pc, refs).join('、')}。缺圖的項目，平板會先用文字按鈕。</p>` : ''}
      ${pc['觀察隊'] ? `<p class="small"><b>誰觀察誰：</b>${Object.entries(pc['觀察隊']).map(([a, o]) => `${esc(a)} 隊進攻 → ${esc(o)} 隊觀察`).join('；')}</p>` : ''}
      ${hasPic ? '' : crit}<div class="two"><div><h4>輪替</h4>${rot}</div>
        <div><h4>星級 → 等第</h4><ul class="plain small">${pc['星級'].map((x) => `<li>${starTxt(x['星'])} ${esc(x['稱號'])}　${x['門檻'] ? '平均 ≥ ' + x['門檻'] : '其餘'} → <b>${esc(pc['星級對應等第'][String(x['星'])] || '')}</b></li>`).join('')}</ul>
        ${s['小組得分'] ? `<p class="small"><b>小組得分：</b>每次得分加總換算百分比，≥60% 優異、40–59% 達成、&lt;40% 努力中</p>` : ''}</div></div>
      <details><summary>紙本計分表（沒有平板或網路時用）</summary>${hasPic ? crit : ''}${sheet}</details>
      <div class="row noprint"><button class="btn sm ghost" id="printsheet">只列印計分表</button></div></div>`;
  }
  const evalUrl = `${location.href.split('#')[0]}#/eval/${id}/${s['節']}${API.code() ? '?code=' + encodeURIComponent(API.code()) : ''}`;
  return `<div class="sum3">
      <div class="card"><div class="k">課中・學生他評（iPad）</div><b>${esc(pc ? pc['對應評量項目'] : (ev['同儕'] || []).join('、') || '—')}</b><div class="small muted">${pc ? `滿分 ${pc['滿分']}，${pc['配對'] ? '觀察員一對一' : '每輪 ' + pc['計分員人數'] + (size >= 7 && pc['計分員人數'] > 1 ? '–3' : '') + ' 位計分員'}，換算成等第` : (ev['同儕'] || []).length ? '觀察夥伴，給星星和一句英文鼓勵' : '本節沒有他評'}</div></div>
      <div class="card"><div class="k">總結・iPad 自評</div><b>${ev['自評'].length} 題</b><div class="small muted">${esc(ev['自評'].join('、'))}（不算分數）</div></div>
      <div class="card"><div class="k">課後・教師評分</div><b>${tItems.length} 項三等第</b><div class="small muted">${esc(tItems.join('、'))}</div></div></div>
    ${peer}
    <div class="card"><h3>學生 iPad 入口　<span class="small muted">${pc || watch ? '他評和自評是同一個 QR code，打開後再選' : '自評'}</span></h3><div class="row" style="align-items:flex-start;gap:16px"><div class="qr" id="evqr"></div>
      <div style="flex:1;min-width:220px">${pc ? `<p class="small"><b>⭐ 我來評同學</b>：選組 → 選輪次 → 計分員看圖評分。第一次使用前，先在教師後台「同儕計分」設定組員。</p>` : ''}${watch ? `<p class="small"><b>⭐ 觀察夥伴</b></p><ul class="small">${watch}</ul>` : ''}<p class="small"><b>😀 我的自評</b></p><ol class="small">${self || '<li>—</li>'}</ol>
      <div class="row noprint"><button class="btn sm" id="copylink">複製學生連結</button><a class="btn sm ghost" href="#/eval/${id}/${s['節']}">預覽學生頁</a></div></div></div></div>
    <div class="card"><h3>教師課堂評分（三等第）</h3><div class="scroll"><table class="mini"><thead><tr><th>項目</th><th>優異</th><th>達成</th><th>努力中</th></tr></thead><tbody>${tg}</tbody></table></div></div>
    ${API.consoleUrl() ? `<div class="card post"><h3>下課後到教師後台</h3><p class="small muted">直接開到這一節，不用再選單元與節次。</p><div class="row">
      ${pc ? consoleLink('peer', id, s['節'], '① 看他評結果', '') : ''}${consoleLink('grade', id, s['節'], (pc ? '② ' : '① ') + '登記課堂評分', pc ? 'ghost' : '')}${consoleLink('jrn', id, s['節'], (pc ? '③ ' : '② ') + '寫教學紀錄')}</div></div>` : ''}
    <span hidden id="evurl">${esc(evalUrl)}</span>`;
}
async function vGoals(s, L) {
  const cur = await DATA.curriculum();
  const codes = (k) => { const set = []; [s['暖身']].concat(s['活動']).forEach((a) => (a[k] || []).forEach((c) => { if (!set.includes(c)) set.push(c); })); return set; };
  const goalIds = codes('對應目標');
  const row = (c, kind) => `<tr><td><span class="chip code">${esc(c)}</span></td><td>${esc((cur[kind] || {})[c] || '')}</td></tr>`;
  return `${(s['本節目標'] || []).length ? `<div class="card"><h3>本節目標</h3><ul class="goals3">${s['本節目標'].map((x) => { const m = x.match(/^(技能|認知|情意)：(.*)$/); return m ? `<li><span class="tag-${m[1]}">${m[1]}</span>${hi(m[2])}</li>` : `<li>${hi(x)}</li>`; }).join('')}</ul></div>` : ''}
    <div class="card"><h3>對應單元目標</h3><ul>${L['內容目標'].filter((g) => goalIds.includes(g.id)).map((g) => `<li><b>${esc(g.id)}</b> ${esc(g['文字'])}</li>`).join('') || '<li>—</li>'}</ul></div>
    <div class="card"><h3>對應課綱條文</h3><div class="scroll"><table class="mini"><thead><tr><th colspan="2">學習表現</th></tr></thead><tbody>${codes('對應學習表現').map((c) => row(c, '學習表現')).join('')}</tbody>
      <thead><tr><th colspan="2">學習內容</th></tr></thead><tbody>${codes('對應學習內容').map((c) => row(c, '學習內容')).join('')}</tbody></table></div></div>`;
}
/* 一組幾人：老師點過就記住；沒點過就看這一班名單（超過 18 人＝7 人一組） */
async function groupSizeOf(cls) {
  const chosen = store.get('size_' + cls, 0); if (chosen) return chosen;
  try { const r = await within(DATA.roster(), 2500); return cls && r.filter((x) => x['班級'] === cls).length > 18 ? 7 : 6; } catch (e) { return 6; }
}
Pages.session = async function (id, no, q) {
  const { lesson: L, dialogue: D, learning, refs } = await DATA.unit(id);
  const s = L['節次'].find((x) => x['節'] === Number(no));
  if (!s) throw new Error('沒有第 ' + no + ' 節');
  store.set('cur_unit', id); store.set('last_' + id, s['節']);
  const n = s['節'], v = VIEWS.some((x) => x[0] === (q && q.v)) ? q.v : 'flow';
  const prev = L['節次'].find((x) => x['節'] === n - 1), next = L['節次'].find((x) => x['節'] === n + 1);
  const w = wordsOf(learning, n), pc = s['同儕計分'], seven = s['七人組'];
  const cls = store.get('cur_class', ''), size = seven ? await groupSizeOf(cls) : 6;
  const panels = { flow: vFlow(s), words: vWords(s, n, learning, D), field: vField(id, s), assess: vAssess(id, L, s, refs, size), goals: await vGoals(s, L) };
  return {
    html: `<div class="small noprint crumbs"><a href="#/">今天上哪一節</a> › <a href="#/u/${id}/s">${esc(L['課程名稱'])}</a> › 第 ${n} 節</div>
    <div class="shead"><span class="no big">${n}</span><div><h1>${esc(s['主題'])}</h1>${s['主題英文'] ? `<div class="lead-en" lang="en">${esc(s['主題英文'])}</div>` : ''}</div></div>
    <div class="card key"><ul class="facts">
      ${(s['本節目標'] || []).length ? `<li><b>技能</b>${esc(strip(s['本節目標'][0]))}</li>` : ''}
      <li><b>評量</b>${esc(pc ? pc['對應評量項目'] + '（學生他評，滿分 ' + pc['滿分'] + '）' : evText(s))}</li>
      <li><b>新字詞</b><span>${w.words.length ? sayChips(w.words, 'new') : '<span class="muted">無（複習為主）</span>'}</span></li>
      <li><b>流程</b><span>暖身 ${s['暖身分鐘']} 分 → ${s['活動'].map((a) => { const x = actName(a); return `${x.tag ? esc(x.tag) + ' ' : ''}<b class="an">${esc(x.name)}</b> ${a['分鐘']} 分`; }).join(' → ')} → 總結 ${s['總結分鐘']} 分</span></li></ul>
      ${seven ? `<div class="gsize noprint"><span>${cls ? esc(cls) + ' ' : ''}一組幾人？</span>${[[6, '6 人（18 人班）'], [7, '7 人（21 人班）']].map(([k, t]) => `<button type="button" data-size="${k}" class="${k === size ? 'on' : ''}" aria-pressed="${k === size}">${t}</button>`).join('')}</div>` : ''}
      ${seven && size === 7 ? `<div class="seven"><b>7 人一組，這一節這樣調</b><ul>${seven['調整'].map((x) => `<li>${hi(x)}</li>`).join('')}</ul><p class="small muted">下面教案內文仍以 6 人寫；「評量」分頁的輪替表和計分表已換成 7 人版。</p></div>` : ''}</div>
    <nav class="vtabs noprint" aria-label="本節內容">${VIEWS.map(([k, t, d]) => `<button data-v="${k}" class="${k === v ? 'on' : ''}"><b>${t}</b><small>${d}</small></button>`).join('')}</nav>
    ${VIEWS.map(([k]) => `<div class="panel" data-p="${k}" ${k === v ? '' : 'hidden'}>${panels[k]}</div>`).join('')}
    <div class="row noprint pn">${prev ? `<a class="btn ghost" href="#/u/${id}/s/${prev['節']}?v=${v}">← 第 ${prev['節']} 節</a>` : '<span></span>'}
      ${next ? `<a class="btn ghost" href="#/u/${id}/s/${next['節']}?v=${v}">第 ${next['節']} 節 →</a>` : '<span></span>'}</div>`,
    after: () => {
      const show = (k) => { $$('.vtabs button').forEach((b) => b.classList.toggle('on', b.dataset.v === k)); $$('.panel').forEach((p) => { p.hidden = p.dataset.p !== k; });
        $$('.pn a').forEach((a) => { a.href = a.href.replace(/\?v=\w+/, '?v=' + k); });
        history.replaceState(null, '', `#/u/${id}/s/${n}?v=${k}`); const t = $('.vtabs'); if (t.getBoundingClientRect().top < 0 || window.scrollY > t.offsetTop) window.scrollTo(0, t.offsetTop - 70); };
      $$('.vtabs button').forEach((b) => { b.onclick = () => show(b.dataset.v); });
      $$('[data-size]').forEach((b) => { b.onclick = () => { store.set('size_' + cls, Number(b.dataset.size)); route(); }; });
      $$('[data-jump]').forEach((a) => { a.onclick = () => { const el = document.getElementById(a.dataset.jump); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }; });
      bindSay(document);
      const ul = $('.checks'); if (ul) { ul.onchange = () => store.set(ul.dataset.key, $$('input', ul).filter((x) => x.checked).map((x) => +x.dataset.i)); $('#ckclear').onclick = () => { $$('input', ul).forEach((x) => { x.checked = false; }); store.set(ul.dataset.key, []); }; }
      const url = $('#evurl').textContent;
      try { $('#evqr').innerHTML = qrSvg(url, 3); } catch (e) { /* 沒有 QR 函式庫時略過 */ }
      $('#copylink').onclick = () => copyText(url, '已複製連結，貼到 iPad 或做成 QR code');
      if ($('#printsheet')) $('#printsheet').onclick = () => {
        const det = $('#peer details'); const was = det.open; det.open = true; document.body.classList.add('print-sheet');
        const done = () => { document.body.classList.remove('print-sheet'); det.open = was; window.removeEventListener('afterprint', done); };
        window.addEventListener('afterprint', done); window.print();
      };
    }
  };
};

/* ---------- 語詞：全單元的新字詞與口令（依節次）。原「學習紀錄」併入這裡 ---------- */
Pages.words = async function (id) {
  const { lesson: L, learning } = await DATA.unit(id);
  const it = learning['項目'] || [];
  const matrix = (list) => `<div class="scroll"><table class="matrix"><thead><tr><th>內容</th>${L['節次'].map((s) => `<th>${s['節']}</th>`).join('')}</tr></thead><tbody>${list.map((i) =>
    `<tr><td>${esc(i['內容'])}</td>${L['節次'].map((s) => `<td>${(i['出現節'] || []).includes(s['節']) ? '<span class="dot"></span>' : ''}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  return {
    html: `${unitHead(L)}${unitTabs(id, 'words')}
    <p class="small muted">每一節新教的字詞與口令${SPEAK_OK ? '；點一下會唸出來' : ''}。點節次可進入該節。</p>
    <div class="card"><div class="scroll"><table class="vocab"><thead><tr><th>節</th><th>新字詞</th><th>新口令</th></tr></thead><tbody>${L['節次'].map((s) => { const w = wordsOf(learning, s['節']);
      return `<tr><td><a href="#/u/${id}/s/${s['節']}?v=words">${s['節']}</a></td><td>${sayChips(w.words, 'new') || '<span class="muted small">—</span>'}</td><td>${sayChips(w.newPhr) || '<span class="muted small">—</span>'}</td></tr>`; }).join('')}</tbody></table></div></div>
    <details class="card"><summary>字詞 × 節次（螺旋複習對照）</summary>${matrix(it.filter((i) => i['類型'] === '新字詞'))}</details>
    <details class="card"><summary>英語用語 × 節次</summary>${matrix(it.filter((i) => i['類型'] === '英語用語' && !(i['先備'] && !i['新'])))}</details>
    <details class="card"><summary>教學目標 × 節次</summary>${matrix(it.filter((i) => i['類型'] === '目標'))}</details>`,
    after: () => bindSay(document)
  };
};
Pages.records = async function () { const us = await DATA.units(); return Pages.words(store.get('cur_unit') && us.some((u) => u.id === store.get('cur_unit')) ? store.get('cur_unit') : us[us.length - 1].id); };

/* ---------- 課綱對照 ---------- */
Pages.map = async function (id) {
  const { lesson: L } = await DATA.unit(id);
  const [cur, rules] = await Promise.all([DATA.curriculum(), DATA.rules()]);
  const head = `<tr><th>條文</th>${L['節次'].map((s) => `<th>${s['節']}</th>`).join('')}</tr>`;
  const rows = (codes, kind, pk) => codes.map((c) => { const cov = coveredBy(L, pk, c);
    return `<tr><td><span class="chip code">${esc(c)}</span> <span class="small">${esc(cur[kind][c] || '')}</span></td>${L['節次'].map((s) => `<td>${cov.includes(s['節']) ? '<span class="dot"></span>' : ''}</td>`).join('')}</tr>`; }).join('');
  const support = L['領綱核心素養'].map((c) => { const ok = (rules[c] || []).filter((p) => L['學習表現'].includes(p));
    return `<tr><td>${esc(c)}<div class="small muted">${esc(cur['領綱核心素養'][c] || '')}</div></td><td>${chips(ok, 'code')}</td></tr>`; }).join('');
  return {
    html: `${unitHead(L)}${unitTabs(id, 'map')}
    <div class="card"><h3>核心素養</h3><div><b class="small muted">總綱</b> ${chips(L['總綱核心素養'])}</div><div><b class="small muted">領綱</b> ${chips(L['領綱核心素養'].concat(L['英語領綱核心素養'] || []))}</div>
      <p class="small muted">英語對照　表現：${chips(L['英語學習表現'], 'code')}　內容：${chips(L['英語學習內容'], 'code')}</p></div>
    <div class="card"><h3>學習表現 × 節次</h3><div class="scroll"><table class="matrix"><thead>${head}</thead><tbody>${rows(L['學習表現'], '學習表現', '對應學習表現')}</tbody></table></div></div>
    <div class="card"><h3>學習內容 × 節次</h3><div class="scroll"><table class="matrix"><thead>${head}</thead><tbody>${rows(L['學習內容'], '學習內容', '對應學習內容')}</tbody></table></div></div>
    <details class="card"><summary>領綱素養 ← 由哪些學習表現支持</summary><div class="scroll"><table><thead><tr><th>領綱核心素養</th><th>支持它的學習表現</th></tr></thead><tbody>${support}</tbody></table></div></details>`
  };
};

/* ---------- 評量（全單元）：一覽表在前，規準細節收合 ---------- */
Pages.assess = async function (id) {
  const { lesson: L } = await DATA.unit(id);
  const d = L['學生評量設計'] || {}, S = L['節次'];
  const used = (item) => S.filter((s) => (s['教師評量'] || []).includes(item) || (s['學生評量'] && (s['學生評量']['自評'] || []).concat(s['學生評量']['同儕'] || []).includes(item))).map((s) => s['節']);
  const overview = S.some((s) => s['同儕計分']) ? `<div class="card"><h3>各節評量一覽</h3><div class="scroll"><table class="mini"><thead><tr><th>節</th><th>主題</th><th>學生他評項目</th><th>計分方式</th><th>★★★ 門檻</th><th>iPad 自評</th></tr></thead><tbody>${S.map((s) => { const pc = s['同儕計分'] || {};
    const top = (pc['星級'] || []).find((x) => x['星'] === 3);
    return `<tr><td><a href="#/u/${id}/s/${s['節']}?v=assess">${s['節']}</a></td><td>${esc(s['主題'])}</td><td><b>${esc(pc['對應評量項目'] || '—')}</b></td><td>${pc['配對'] ? '觀察員一對一' : pc['計分員人數'] ? '每輪 ' + pc['計分員人數'] + ' 位' : '—'}，滿分 ${pc['滿分'] || '—'}</td><td>${top ? '≥ ' + top['門檻'] : '—'}</td><td>${esc(((s['學生評量'] || {})['自評'] || []).join('、'))}</td></tr>`; }).join('')}</tbody></table></div></div>` : '';
  const item = (r) => { const u = used(r['項目']);
    return `<details class="card ritem"><summary><b>${esc(r['項目'])}</b> <span class="small muted">${u.length ? '第 ' + (u.length === S.length ? '1–' + S.length : u.join('、')) + ' 節' : ''}</span> ${chips(r['對應學習表現'], 'code')}</summary>
      <div class="scroll"><table class="mini"><thead><tr><th></th><th>優異</th><th>達成</th><th>努力中</th></tr></thead><tbody><tr><td>通用</td><td>${esc(r['等第']['優異'])}</td><td>${esc(r['等第']['達成'])}</td><td>${esc(r['等第']['努力中'])}</td></tr>
      ${Object.entries(r['各節等第'] || {}).sort((a, b) => a[0] - b[0]).map(([n, g]) => `<tr><td>第 ${n} 節</td><td>${esc(g['優異'])}</td><td>${esc(g['達成'])}</td><td>${esc(g['努力中'])}</td></tr>`).join('')}</tbody></table></div>
      <p class="small"><b>學生自評：</b>${esc(r['學生自評']['中文'])} <span class="muted">${esc(r['學生自評']['英文'])}</span></p>
      ${Object.entries(r['各節自評'] || {}).length ? `<ul class="small">${Object.entries(r['各節自評']).sort((a, b) => a[0] - b[0]).map(([n, q2]) => `<li>第 ${n} 節：${esc(q2['中文'])} <span class="muted">${esc(q2['英文'])}</span></li>`).join('')}</ul>` : ''}</details>`; };
  return {
    html: `${unitHead(L)}${unitTabs(id, 'assess')}
    <div class="card"><h3>評量怎麼進行</h3><ul>${L['評量方式'].map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
      ${Object.entries(d).map(([k, v]) => `<p class="small"><b>${esc(k)}</b>：${esc(v)}</p>`).join('')}</div>
    ${overview}
    <h2 class="h-sm">評量規準（點開看三等第與各節版本）</h2>${L['評量規準'].map(item).join('')}`
  };
};

/* ---------- QR code 頁：手機／平板開哪個網址、QR code ---------- */
const qrSvg = (text, cell) => { const q = qrcode(0, 'M'); q.addData(text); q.make(); return q.createSvgTag({ cellSize: cell || 4, margin: 2, scalable: true }); };
Pages.go = async function () {
  const units = await DATA.units();
  const lessons = [];
  for (const u of units) lessons.push({ uid: u.id, L: (await DATA.unit(u.id)).lesson });
  const base = location.href.split('#')[0];
  const cu = API.consoleUrl();
  return {
    html: `<h1>QR code</h1><p class="muted">上課時，用手機或平板掃 QR code 就能開啟：老師開教師後台、學生開 iPad 他評與自評。</p>
    <h2>老師：教師後台（手機或電腦）</h2>
    ${cu ? `<div class="card"><div class="row" style="align-items:flex-start;gap:16px"><div id="qr-run" style="width:140px;flex:none"></div>
      <div style="flex:1;min-width:200px"><ol class="small"><li>手機掃左邊 QR code，或按下方按鈕。</li><li>第一次會要求登入 Google，請用<b>擁有這份試算表的帳號</b>。</li><li>後台可以：登記成績（含跳繩）、課堂評分、同儕計分、教學紀錄、分組。</li></ol>
      <div class="row"><a class="btn" href="${esc(cu)}" target="_blank" rel="noopener">開啟教師後台</a>
      <a class="btn ghost" href="${esc(cu + (cu.includes('?') ? '&' : '?') + 'tab=rec&item=' + encodeURIComponent('跳繩-跑步跳(1分鐘)'))}" target="_blank" rel="noopener">登記跳繩成績 ↗</a></div>
      <p class="small muted">「登記跳繩成績」會直接開到<b>體育成績 → 登記成績</b>，項目已選好跑步跳；要換項目（開叉跳、團體…）用畫面上的「項目」選單。給小幫手用時，請用你的 iPad／手機（要登入你的 Google 帳號）。</p></div></div></div>` : `<div class="notice warn">還沒設定教師後台網址。請到<a href="#/settings">設定</a>貼上。</div>`}
    <h2>學生：iPad 他評與自評</h2>
    <div class="card"><div class="row"><label style="margin:0">班級代碼</label><input id="gcode" size="10" value="${esc(API.code())}" placeholder="例如 1234"><span class="small muted">會寫進 QR code，學生不用自己輸入。</span></div>
      <p class="small muted">每一節課有一個 QR code。學生掃了之後：選班級 → 選「我來評同學」或「我的自評」→ 選組，照畫面做。</p></div>
    ${lessons.map(({ uid, L }) => `<details class="card" ${uid === store.get('cur_unit') ? 'open' : ''}><summary>${esc(L['單元名稱'])}</summary>
    <div class="grid">${L['節次'].map((s) => `<div class="card" style="text-align:center"><b>第 ${s['節']} 節</b><div class="small muted">${esc(s['主題'])}</div><div class="qrbox" data-u="${esc(uid)}" data-n="${s['節']}" style="width:160px;margin:8px auto"></div>
      <a class="btn sm ghost" href="#/eval/${uid}/${s['節']}${API.code() ? '?code=' + encodeURIComponent(API.code()) : ''}">預覽</a> <button class="btn sm ghost cp" data-u="${esc(uid)}" data-n="${s['節']}">複製連結</button></div>`).join('')}</div></details>`).join('')}
    <p class="small muted noprint">提醒：平板可以用 Safari／Chrome「加入主畫面」，下次就像 App 一樣一點就開。</p>`,
    after: () => {
      const evalUrl = (u, n) => { const c = $('#gcode').value.trim(); return `${base}#/eval/${u}/${n}${c ? '?code=' + encodeURIComponent(c) : ''}`; };
      const draw = () => { $$('.qrbox').forEach((el) => { el.innerHTML = qrSvg(evalUrl(el.dataset.u, el.dataset.n)); }); };
      if (cu) $('#qr-run').innerHTML = qrSvg(cu);
      draw();
      $('#gcode').oninput = () => { store.set('class_code', $('#gcode').value.trim()); draw(); };
      $$('.cp').forEach((b) => { b.onclick = () => copyText(evalUrl(b.dataset.u, b.dataset.n), '已複製連結'); });
    }
  };
};

/* ---------- 設定 ---------- */
Pages.settings = async function () {
  return {
    html: `<h1>設定</h1><p class="muted">這些設定只存在這台裝置的瀏覽器；沒填就用網站預設值。</p>
    <div class="card"><label>Apps Script 網頁應用程式網址（學生端）</label><input id="u" style="width:100%" value="${esc(store.get('api_url', ''))}" placeholder="${esc((window.APP_CONFIG && window.APP_CONFIG.APPS_SCRIPT_URL) || 'https://script.google.com/macros/s/…/exec')}">
      <label>教師後台網址（部署成「只有我自己」的 /exec 網址）</label><input id="cu" style="width:100%" value="${esc(store.get('console_url', ''))}" placeholder="${esc((window.APP_CONFIG && window.APP_CONFIG.TEACHER_CONSOLE_URL) || 'https://script.google.com/macros/s/…/exec')}">
      <label>班級代碼（學生評分連結與上課進度用）</label><input id="cc" value="${esc(API.code())}">
      <div class="row" style="margin-top:12px"><button class="btn" id="save">儲存</button><button class="btn ghost" id="test">測試連線</button><span id="r" class="small muted"></span></div></div>
    <p class="small muted">後端建置步驟見專案內 <code>網站/appscript/README.md</code>。</p>`,
    after: () => {
      const save = () => { store.set('api_url', $('#u').value.trim()); store.set('console_url', $('#cu').value.trim()); store.set('class_code', $('#cc').value.trim()); };
      $('#save').onclick = () => { save(); toast('已儲存'); };
      $('#test').onclick = async () => { save(); $('#r').textContent = '測試中…';
        try { const d = await API.call('ping', {}); $('#r').textContent = d.role === 'student' ? '連線成功，班級代碼正確' : '連線成功，但班級代碼不對（或還沒填）'; }
        catch (e) { $('#r').textContent = '失敗：' + e.message; } };
    }
  };
};
