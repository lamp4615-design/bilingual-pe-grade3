/* 學生 iPad 評量頁：#/eval/{單元}/{節}?code=班級代碼
   有「同儕計分」的節次先選：⭐ 我來評同學（他評，看圖對照）／😀 我的自評。
   他評：選組 → 選輪次 → 計分員輪流替受評同學逐項評分（點最像的圖）→ 分數先存平板、背景送到「同儕計分」工作表。
   自評：選組 → 選座號 → 表情。接力賽等單元另有「觀察夥伴」（星星＋英文鼓勵）。斷線時先存在裝置，連線後補送。 */
const Eval = {
  queueKey: 'eval_queue', busy: false, again: false, problem: '',
  pending() { return store.get(this.queueKey, []).length; },
  _remove(it) { const q = store.get(this.queueKey, []), k = JSON.stringify(it), i = q.findIndex((x) => JSON.stringify(x) === k); if (i >= 0) { q.splice(i, 1); store.set(this.queueKey, q); } },
  /* 補送：一次只有一個在跑；送成功才從佇列拿掉（送的途中新加入的不會被蓋掉） */
  async flush() {
    if (!API.enabled()) return;
    if (this.busy) { this.again = true; return; }
    this.busy = true;
    try {
      do {
        this.again = false;
        for (const it of store.get(this.queueKey, [])) {
          try {
            if (it._a) await within(API.student(it._a, it.p), 30000); else await API.student('submitAssessment', it);
            this._remove(it); this.problem = '';
          } catch (e) {
            if (e.server && /資料不正確/.test(e.message)) { this._remove(it); this.problem = e.message.replace(/^Error:\s*/, ''); }   // 後端判定內容有錯，重送也沒用
            else if (e.server && /未知的動作/.test(e.message)) this.problem = '後台還沒更新，分數先存在這台平板。請告訴老師。';
            else if (!e.server) break;                     // 網路不通：等下次
          }
        }
      } while (this.again);
    } finally { this.busy = false; window.dispatchEvent(new Event('evalqueue')); }
  },
  /* 先存再送：學生不用等網路。key 相同（同一位計分員重評同一位）只留最新的 */
  enqueue(action, p, key) {
    const q = store.get(this.queueKey, []).filter((x) => x._k !== key); q.push({ _a: action, _k: key, p }); store.set(this.queueKey, q); this.flush();
  },
  /* 回傳 'ok'（已送出）、'queued'（網路不穩，先存在這台平板，之後自動補送）、'demo'（示範模式，不送也不存） */
  async send(rec, demo) {
    if (demo || !API.enabled()) return 'demo';
    try { await API.student('submitAssessment', rec); return 'ok'; }
    catch (e) { const q = store.get(this.queueKey, []); q.push(rec); store.set(this.queueKey, q); return 'queued'; }
  }
};
const FACES = [[3, '😀', '我很棒', 'Great!'], [2, '🙂', '還不錯', 'OK'], [1, '💪', '我還要練習', 'Try again']];
const STARS = [[3, '⭐⭐⭐'], [2, '⭐⭐'], [1, '⭐']];

Pages.eval = async function (id, no, q) {
  const { lesson: L, refs } = await DATA.unit(id);
  const s = L['節次'].find((x) => x['節'] === Number(no));
  if (!s) throw new Error('沒有第 ' + no + ' 節');
  if (q.code) store.set('class_code', q.code);
  const ev = s['學生評量'] || { '自評': [], '同儕': [] };
  const rub = Object.fromEntries(L['評量規準'].map((r) => [r['項目'], r]));
  let roster, demo = false;
  try { roster = await API.student('roster'); } catch (e) { demo = true; roster = Array.from({ length: 18 }, (_, i) => ({ '班級': '甲班', '座號': i + 1, '隊': Math.floor(i / 3) + 1, '暱稱': '' })); }
  // 這個單元在教師後台設好的分組（例如樂樂棒球 A/B/C 組）；沒設定或舊版後端時用名單的「隊」
  let groups = [];
  if (!demo) { try { groups = (await API.student('unitGroups', { '單元': L['課程名稱'] })) || []; } catch (e) { groups = []; } }
  else if (s['同儕計分']) groups = Array.from({ length: 18 }, (_, i) => ({ '班級': '甲班', '組別': 'ABC'[Math.floor(i / 6)], '組內編號': i % 6 + 1, '座號': i + 1 }));
  Eval.flush();
  const classes = [...new Set(roster.map((r) => r['班級'] || '甲班'))].sort();
  const pc = s['同儕計分'] && s['同儕計分']['項目'].every((i) => i['選項']) ? s['同儕計分'] : null;      // 有他評的節次
  const first = pc ? 'mode' : 'team';
  const st = { step: classes.length > 1 ? 'cls' : first, cls: classes[0], team: null, me: null, mode: null, idx: 0, target: null, tteam: null, grades: [], count: 0, queued: 0 };
  let busy = false;                                      // 送出中：忽略連點，避免同一題送兩次、跳過下一題
  const selfQ = (item) => ((rub[item] || {})['各節自評'] || {})[String(s['節'])] || rub[item]['學生自評'];   // 自評題：有該節版本就用該節的
  const mine = () => roster.filter((r) => (r['班級'] || '甲班') === st.cls);
  const grpOf = () => groups.filter((g) => (g['班級'] || '甲班') === st.cls);
  const byGroup = () => grpOf().length > 0;
  const OTHER = '?';                                     // 分組裡找不到自己的同學
  const unassigned = () => mine().filter((r) => !grpOf().some((g) => Number(g['座號']) === Number(r['座號'])));
  const teamsOf = () => {
    if (!byGroup()) return [...new Set(mine().map((r) => String(r['隊'])))].sort((a, b) => Number(a) - Number(b));
    const t = [...new Set(grpOf().map((g) => String(g['組別'])))].sort();
    return unassigned().length ? t.concat(OTHER) : t;
  };
  const person = (no) => mine().find((r) => Number(r['座號']) === Number(no)) || { '座號': no, '暱稱': '' };
  const membersOf = (t) => {
    if (!byGroup()) return mine().filter((r) => String(r['隊']) === t);
    if (t === OTHER) return unassigned();
    return grpOf().filter((g) => String(g['組別']) === t).sort((a, b) => a['組內編號'] - b['組內編號'])
      .map((g) => Object.assign({}, person(g['座號']), { '組內編號': g['組內編號'] }));
  };
  const tcls = (t) => 'team-' + (/^\d+$/.test(t) ? t : (teamsOf().indexOf(t) % 6) + 1);
  const tname = (t) => (t === OTHER ? '其他<br><small>Others</small>' : byGroup() ? esc(t) + ' 組' : esc(t));
  const askTeam = () => (byGroup() ? '你是哪一組？ Which group?' : '你是第幾隊？ Which team?');
  const label = (r) => `${r['座號']}${r['暱稱'] ? ' ' + r['暱稱'] : ''}`;
  const mbtn = (r, t, attr) => `<button class="${tcls(t)}" ${attr}="${r['座號']}">${esc(label(r))}${r['組內編號'] ? `<br><small>組內 ${r['組內編號']} 號</small>` : ''}</button>`;
  /* ---------- 他評 ---------- */
  const who = pc ? pc['受評者'] || '打者' : '', pair = !!(pc && pc['配對']);
  const seat = (g, k) => { const r = grpOf().find((x) => String(x['組別']) === g && Number(x['組內編號']) === k); return r ? Number(r['座號']) : 0; };
  const pgroups = () => [...new Set(grpOf().map((g) => String(g['組別'])))].sort();
  const obs = (g) => (pair ? (pc['觀察隊'] || {})[g] || '' : g);                      // 計分員是哪一組
  const sizeOf = (g) => Math.max(0, ...grpOf().filter((x) => String(x['組別']) === g).map((x) => Number(x['組內編號'])));
  const rounds = () => peerPlan(pc, sizeOf(st.grp))['輪替'];                          // 這一組 6 人或 7 人的輪替
  const d8 = new Date(), day = `${d8.getFullYear()}-${d8.getMonth() + 1}-${d8.getDate()}`;
  const pkey = () => `peer_${id}_${s['節']}_${st.cls}_${st.grp}_${day}`;               // 這台平板今天評過的（看進度、算小組積分）
  const saved = () => store.get(pkey(), {});
  const turns = (rd) => {                                                             // 一輪裡「誰評誰」的順序：同一位同學由各計分員輪流評完，再換下一位
    const out = [], add = (sk, bk) => { const sn = seat(obs(st.grp), sk), bn = seat(st.grp, bk); if (sn && bn && sn !== bn) out.push({ rd: rd['輪'], sk, bk, sn, bn, k: rd['輪'] + '|' + sn + '|' + bn }); };
    if (pair) rd['打者'].forEach((bk, i) => add(rd['計分員'][i], bk)); else rd['打者'].forEach((bk) => rd['計分員'].forEach((sk) => add(sk, bk)));
    return out;
  };
  const nextTurn = () => { const m = saved(); return st.turns.findIndex((t) => !m[t.k]); };
  const pname = (k, n) => `${k} 號<small>（座號 ${esc(label(person(n)))}）</small>`;
  const pic = (k) => (k && refs.has(k) ? `<img src="img/${esc(id)}/${encodeURIComponent('評分')}/${encodeURIComponent(k)}.jpg" alt="">` : '');
  const teamPoints = () => {                                                          // 小組積分：每次表現取各計分員平均，再全部相加（和後台、紙本「相加除以計分員人數」相同）
    const by = {}; Object.entries(saved()).forEach(([k, r]) => { if (!r.v) return; const [rd, , b] = k.split('|'); (by[rd + '|' + b] = by[rd + '|' + b] || []).push(r.v.reduce((x, y) => x + y, 0)); });
    const v = Object.values(by).map((x) => x.reduce((m, y) => m + y, 0) / x.length); return { n: v.length, sum: Math.round(v.reduce((x, y) => x + y, 0) * 10) / 10 };
  };
  const startRound = (no) => { st.rd = no; st.turns = turns(rounds().find((r) => r['輪'] === no)); const i = nextTurn(); st.ti = i; st.step = i < 0 ? 'pdone' : 'pready'; };
  const afterTurn = () => { const i = nextTurn(); st.ti = i; st.step = i < 0 ? 'pdone' : 'pready'; };
  const sync = () => (demo ? '' : `<p class="sync" id="sync">${Eval.problem ? '⚠ ' + esc(Eval.problem) : Eval.pending() ? `☁ 還有 ${Eval.pending()} 筆在傳送，不用等，可以繼續評。` : '☁ 分數都送出了'}</p>`);
  function peerView(head) {
    if (st.step === 'mode') return head + `<p class="lead">${esc(st.cls)}：你要做什麼？ What are you doing?</p>
      <div class="big two-big"><button data-start="peer" class="main">⭐ 我來評同學<br><small>Score a classmate</small></button><button data-start="self">😀 我的自評<br><small>My self-check</small></button></div>${classes.length > 1 ? back('cls') : ''}</div>`;
    if (st.step === 'pgrp') return head + (pgroups().length
      ? `<p class="lead">${pair ? '現在哪一隊在打擊？ Which team is batting?' : '你們是哪一組？ Which group?'}</p><div class="big">${pgroups().map((g) => `<button class="${tcls(g)}" data-pgrp="${esc(g)}">${esc(g)} ${pair ? '隊' : '組'}${pair ? `<br><small>${esc(obs(g))} 隊來評</small>` : ''}</button>`).join('')}</div>`
      : `<p class="notice warn">還不能評分：老師還沒有設定這一班的組員。<br>老師請到教師後台「同儕計分」→「組員設定」，存好後再重新打開這一頁。</p>`) + back('mode') + '</div>';
    if (st.step === 'pround') { const m = saved();
      return head + `<p class="lead">${esc(st.grp)} ${pair ? '隊打擊，' + esc(obs(st.grp)) + ' 隊來評' : '組'}：第幾輪？ Which round?</p><div class="big rounds">${rounds().map((r) => { const t = turns(r), dn = t.filter((x) => m[x.k]).length;
        return `<button data-round="${r['輪']}" class="${t.length && dn === t.length ? 'on' : ''}">第 ${r['輪']} 輪<small>${pair ? '' : '計分員 ' + r['計分員'].join('、') + ' 號'}</small><small>${t.length ? (dn === t.length ? '✓ 評完了' : dn ? `評了 ${dn}／${t.length}` : '') : '沒有組員資料'}</small></button>`; }).join('')}</div>
        <p style="text-align:center"><button class="btn" data-go="ppoints">🏆 看小組積分</button></p>${sync()}${back('pgrp')}</div>`; }
    if (st.step === 'ppoints') { const p = teamPoints(); return head + `<p class="lead">${esc(st.grp)} ${pair ? '隊' : '組'}小組積分 Team points</p><p class="points">${p.sum}</p><p class="lead">已評 ${p.n} 次。這是這台平板今天評的分數。</p>${sync()}${back('pround')}</div>`; }
    if (st.step === 'pdone') { const nx = rounds().find((r) => r['輪'] > st.rd && turns(r).some((t) => !saved()[t.k])), skipped = st.turns.filter((t) => (saved()[t.k] || {}).skip).length;
      return head + `<p class="q" style="font-size:2.4rem">🎉</p><p class="q">第 ${st.rd} 輪評完了！</p><p class="q-en">Good job, scorers!</p>${skipped ? `<p class="lead">跳過 ${skipped} 次</p>` : ''}
        <div class="big">${nx ? `<button data-round="${nx['輪']}" class="${tcls(st.grp)}">評第 ${nx['輪']} 輪<br><small>Next round</small></button>` : ''}<button data-go="ppoints">🏆 小組積分<br><small>Team points</small></button></div>
        <details class="lead"><summary>評錯了？選一位重新評</summary><div class="chips-big">${st.turns.map((t, i) => `<button data-redo="${i}">${t.sk} 號評 ${t.bk} 號${(saved()[t.k] || {}).skip ? '（跳過）' : ''}</button>`).join('')}</div></details>${sync()}${back('pround')}</div>`; }
    const t = st.turns[st.ti];
    const bar = `<p class="pbar">第 ${st.rd} 輪　<b>${t.sk} 號</b> 評 <b>${esc(who)} ${t.bk} 號</b></p>`;
    if (st.step === 'pready') return head + `<div class="handoff"><p class="lead">第 ${st.rd} 輪　${st.ti + 1}／${st.turns.length}</p><p class="q">平板給 ${pair ? esc(obs(st.grp)) + ' 隊 ' : '計分員 '}${pname(t.sk, t.sn)}</p>
        <p class="q">要看的${esc(who)}是 ${pair ? esc(st.grp) + ' 隊 ' : ''}${pname(t.bk, t.bn)}</p><p class="lead">先看他做完，再開始評。自己評自己的，不要看別人的分數。</p>
        <div class="big two-big"><button data-go="pitem" class="main">開始評分<br><small>Start</small></button></div>
        <p style="text-align:center"><button class="btn ghost" data-skip="1">有人沒來，或這次沒有做：跳過</button></p></div>${sync()}${back('pround')}</div>`;
    if (st.step === 'pitem') { const it = pc['項目'][st.ii], opts = it['選項'], allPic = opts.every((o) => pic(o['圖']));
      const ref = allPic ? [] : (it['參考'] || opts.filter((o) => o['圖']).map((o) => ({ '圖': o['圖'], '文字': o['文字'], '對': o['分'] > 0 }))).filter((r) => pic(r['圖']));
      return head + bar + `<p class="q">${esc(it['看']['中文'])}</p><p class="q-en" lang="en">${esc(it['看']['英文'])}</p>
        ${ref.length ? `<div class="refs">${ref.map((r) => `<figure class="${r['對'] ? 'r-yes' : 'r-not'}">${pic(r['圖'])}<figcaption>${r['對'] ? '✓' : '✗'} ${esc(r['文字'])}</figcaption></figure>`).join('')}</div>` : ''}
        ${allPic ? '<p class="lead">點最像的那一張圖</p>' : ''}<div class="opts n${opts.length} ${allPic ? 'pics' : ''}">${opts.map((o) => `<button data-opt="${o['分']}" class="${st.vals[st.ii] === o['分'] ? 'on' : ''}">${allPic ? pic(o['圖']) : ''}<b>${esc(o['文字'])}</b><small>${o['分']} 分</small></button>`).join('')}</div>
        <p class="lead">${st.ii + 1}／${pc['項目'].length}</p><p style="text-align:center"><button class="btn ghost" data-prev="1">← 上一題</button></p></div>`; }
    if (st.step === 'pcheck') return head + bar + `<p class="q">看一下，對嗎？</p><p class="q-en">Check your scores.</p><div class="pcheck">${pc['項目'].map((it, i) => { const o = it['選項'].find((x) => x['分'] === st.vals[i]);
        return `<button data-edit="${i}"><span>${esc(it['名稱'])}</span><b>${esc(o['文字'])}</b><i>${o['分']} 分</i></button>`; }).join('')}</div><p class="lead">要改就點那一列。</p>
        <div class="big two-big"><button data-psend="1" class="main">送出<br><small>Send</small></button></div></div>`;
    return '';
  }
  /* 回傳 true＝這個按鈕是他評用的，已處理 */
  function peerClick(d) {
    if (d.start) { st.step = d.start === 'peer' ? 'pgrp' : 'team'; return true; }
    if (d.pgrp) { st.grp = d.pgrp; st.step = 'pround'; return true; }
    if (d.round) { startRound(+d.round); return true; }
    if (d.redo) { st.ti = +d.redo; st.ii = 0; st.vals = []; st.edit = false; st.step = 'pready'; return true; }
    if (d.go === 'pitem') { st.ii = 0; st.vals = []; st.edit = false; st.step = 'pitem'; return true; }
    if (d.prev) { if (st.edit) { st.edit = false; st.step = 'pcheck'; } else if (st.ii > 0) st.ii--; else st.step = 'pready'; return true; }
    if (d.opt !== undefined) { st.vals[st.ii] = +d.opt; if (st.edit || st.ii === pc['項目'].length - 1) { st.edit = false; st.step = 'pcheck'; } else st.ii++; return true; }
    if (d.edit !== undefined) { st.ii = +d.edit; st.edit = true; st.step = 'pitem'; return true; }
    if (d.skip || d.psend) {
      const t = st.turns[st.ti], m = saved();
      if (d.skip) { if (!(m[t.k] || {}).v) m[t.k] = { skip: 1 }; store.set(pkey(), m); afterTurn(); return true; }     // 已經送過的分數不會因為按跳過而消失
      m[t.k] = { v: st.vals.slice() }; store.set(pkey(), m);
      if (!demo) Eval.enqueue('submitPeer', { '單元': L['課程名稱'], '節': s['節'], '班級': st.cls, '組別': st.grp, '輪': t.rd, '計分員座號': t.sn, '打者座號': t.bn, '項目分數': st.vals.slice() },
        ['peer', L['課程名稱'], s['節'], st.cls, st.grp, t.k].join('|'));
      afterTurn(); return true;
    }
    return false;
  }
  const back = (to) => `<p style="text-align:center"><button class="btn ghost" data-go="${to}">← 回上一步</button></p>`;

  function view() {
    const head = `<div class="eval"><h1>第 ${s['節']} 節　${esc(s['主題'])}</h1>
      ${demo ? '<p class="notice warn" style="text-align:center">示範模式：沒有連上後端，作答不會送出、也不會保存。</p>' : ''}`;
    if (pc && /^(mode|p(grp|round|points|done|ready|item|check))$/.test(st.step)) return peerView(head);
    if (st.step === 'cls') return head + `<p class="lead">你是哪一班？ Which class?</p><div class="big">${classes.map((c) => `<button data-cls="${esc(c)}">${esc(c)}</button>`).join('')}</div></div>`;
    if (st.step === 'team') return head + `<p class="lead">${esc(st.cls)}：${askTeam()}</p><div class="big">${teamsOf().map((t) => `<button class="${tcls(t)}" data-team="${esc(t)}">${tname(t)}</button>`).join('')}</div>${pc ? back('mode') : classes.length > 1 ? back('cls') : ''}</div>`;
    if (st.step === 'me') return head + `<p class="lead">你是幾號？ Who are you?</p><div class="big">${membersOf(st.team).map((r) => mbtn(r, st.team, 'data-me')).join('')}</div>${back('team')}</div>`;
    if (st.step === 'menu') return head + `<p class="lead">${esc(label(person(st.me)))} 號，你好！ Hello!</p>
      <div class="big">${ev['自評'].length ? '<button data-mode="self">😀 我的自評<br><small>My Self-Check</small></button>' : ''}
      ${ev['同儕'].length ? '<button data-mode="peer">⭐ 觀察夥伴<br><small>Watch a Teammate</small></button>' : ''}</div>
      ${st.count ? `<p class="lead">已送出 ${st.count} 筆，謝謝你！</p>` : ''}${back('me')}</div>`;
    if (st.step === 'self') {
      const r = selfQ(ev['自評'][st.idx]);
      return head + `<p class="q">${esc(r['中文'])}</p><p class="q-en">${esc(r['英文'])}</p>
        <div class="big faces">${FACES.map(([g, f, zh, en]) => `<button data-g="${g}">${f}<small>${zh}<br>${en}</small></button>`).join('')}</div>
        <p class="lead">${esc(label(person(st.me)))} 號　${st.idx + 1} / ${ev['自評'].length}　（自評不算分數）</p>${st.idx === 0 ? back(ev['同儕'].length ? 'menu' : 'me') : ''}</div>`;
    }
    if (st.step === 'ptarget') return head + `<p class="lead">${byGroup() ? '你要觀察哪一組？ Which group?' : '你要觀察哪一隊？ Which team?'}</p><div class="big">${teamsOf().map((t) => `<button class="${tcls(t)}" data-tteam="${esc(t)}">${tname(t)}</button>`).join('')}</div>${back('menu')}</div>`;
    if (st.step === 'ptarget2') return head + `<p class="lead">觀察誰？ Who?</p><div class="big">${membersOf(st.tteam).filter((r) => Number(r['座號']) !== st.me).map((r) => mbtn(r, st.tteam, 'data-target')).join('')}</div>${back('ptarget')}</div>`;
    if (st.step === 'peer') {
      const r = rub[ev['同儕'][st.idx]];
      return head + `<p class="lead">觀察 ${st.target} 號</p><p class="q">${esc(r['同儕觀察']['中文'])}</p><p class="q-en">${esc(r['同儕觀察']['英文'])}</p>
        <div class="big stars">${STARS.map(([g, t]) => `<button data-g="${g}">${t}</button>`).join('')}</div><p class="lead">${st.idx + 1} / ${ev['同儕'].length}</p></div>`;
    }
    if (st.step === 'cheer') {
      const opts = [...new Set(['Good job!', 'Great teamwork!', 'Nice pass!', ...ev['同儕'].flatMap((n) => rub[n]['同儕觀察']['英文'].split('/').map((x) => x.trim()))])];
      return head + `<p class="q">送他一句鼓勵！</p><p class="q-en">Say something nice!</p><div class="chips-big">${opts.map((o) => `<button data-cheer="${esc(o)}" class="${st.cheer === o ? 'on' : ''}">${esc(o)}</button>`).join('')}</div>
        <p style="text-align:center"><button class="btn" id="sendpeer" style="font-size:1.3rem;padding:12px 32px" ${st.cheer ? '' : 'disabled'}>送出 Send</button></p></div>`;
    }
    if (st.step === 'thanks') return head + `<p class="q" style="font-size:2.4rem">🎉</p><p class="q">謝謝你！</p><p class="q-en">Thank you!</p>
      ${st.queued ? `<p class="notice warn" style="text-align:center">網路不穩：有 ${Eval.pending()} 筆先存在這台平板，連上網路後會自動補送。</p>` : ''}
      <p class="lead">把平板交給下一位同學 Pass it on!</p>
      <div class="big"><button data-go="me" class="${tcls(st.team)}">下一位同學<br><small>Next student</small></button>${ev['同儕'].length ? '<button data-go="menu">回到我的選單<br><small>My menu</small></button>' : ''}</div>${pc ? back('mode') : ''}</div>`;
    return '';
  }
  function base(item, type) {
    return { '班級': st.cls, '單元': L['課程名稱'], '節': s['節'], '類型': type, '評量者座號': st.me, '評量者隊': st.team === OTHER ? '' : st.team, '項目': item };
  }
  function bind(root) {
    root.onclick = async (e) => {
      const b = e.target.closest('button'); if (!b || busy) return;
      const d = b.dataset;
      if (pc && peerClick(d)) { draw(); window.scrollTo(0, 0); return; }
      if (d.cls) { st.cls = d.cls; st.step = first; }
      else if (d.team) { st.team = d.team; st.step = 'me'; }
      else if (d.me) { st.me = +d.me; st.count = 0; st.queued = 0; st.step = ev['同儕'].length ? 'menu' : 'self'; st.idx = 0; }
      else if (d.mode) { st.mode = d.mode; st.idx = 0; st.grades = []; st.step = d.mode === 'self' ? 'self' : 'ptarget'; }
      else if (d.tteam) { st.tteam = d.tteam; st.step = 'ptarget2'; }
      else if (d.target) { st.target = +d.target; st.step = 'peer'; st.idx = 0; st.grades = []; }
      else if (d.go) { st.step = d.go; }
      else if (d.cheer) { st.cheer = d.cheer; }
      else if (d.g) {
        const g = +d.g;
        if (st.step === 'self') {
          const item = ev['自評'][st.idx];
          busy = true; root.classList.add('busy');
          const r = await Eval.send(Object.assign(base(item, '自評'), { '等第': g }), demo).finally(() => { busy = false; root.classList.remove('busy'); });
          st.count++; if (r === 'queued') st.queued++;
          st.idx++; if (st.idx >= ev['自評'].length) st.step = 'thanks';
        } else { st.grades.push(g); st.idx++; if (st.idx >= ev['同儕'].length) { st.step = 'cheer'; st.cheer = null; } }
      } else if (b.id === 'sendpeer') {
        busy = true; root.classList.add('busy');
        try { for (let i = 0; i < ev['同儕'].length; i++) { const r = await Eval.send(Object.assign(base(ev['同儕'][i], '同儕'), { '被評者座號': st.target, '等第': st.grades[i], '鼓勵語': st.cheer }), demo); if (r === 'queued') st.queued++; } }
        finally { busy = false; root.classList.remove('busy'); }
        st.count += ev['同儕'].length; st.step = 'thanks';
      } else return;
      draw();
    };
  }
  function draw() { const el = $('#evalroot'); el.innerHTML = view(); }
  return { html: `<div id="evalroot"></div>`, after: () => { draw(); bind($('#evalroot')); window.scrollTo(0, 0);
    const upd = () => { if (!$('#evalroot')) { window.removeEventListener('evalqueue', upd); return; } const el = $('#sync'); if (el) el.outerHTML = sync(); }; window.addEventListener('evalqueue', upd); } };
};
