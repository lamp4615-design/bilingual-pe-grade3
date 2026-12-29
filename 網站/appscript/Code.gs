/**
 * 雙語體育共學站 — 後端（Google Apps Script）
 * 綁定在一份 Google 試算表上使用。部署步驟見 README.md。
 *
 * 兩種使用者、兩個部署（同一份程式）：
 *  - 學生（iPad）：部署成「所有人」。網站用「班級代碼 CLASS_CODE」呼叫 roster、submitAssessment。
 *  - 老師：部署成「只有我自己」。直接開這個網址就是「教師後台」（Console.html），
 *    身分由 Google 登入判斷，不需要另外設密碼。
 * 祕密設定只有 CLASS_CODE，放在「指令碼屬性」，不要寫進程式或 GitHub。
 */

const SHEET = {
  roster: '學生名單', assess: '學生評量', weak: '不熟悉清單',
  taught: '教學進度', reflect: '教學省思', review: '複習排程', scores: '體育成績', groups: '分組紀錄', tgrade: '教師評量', entries: '賽事選手',
  ugroups: '單元分組', peer: '同儕計分', journal: '教學紀錄'
};
/* 教學紀錄的六個觀察面向（行動研究論文：教師＝班級經營、教學內容、教學技巧；學生＝參與度、回饋、專注度），每項 1–3 */
const JOURNAL_DIMS = ['班級經營', '教學內容', '教學技巧', '參與度', '回饋', '專注度'];
const CLASSES = ['甲班', '乙班'];
const HEADERS = {
  '學生名單': ['座號', '隊', '暱稱', '班級', '性別'],
  '學生評量': ['時間', '單元', '節', '類型', '評量者座號', '評量者隊', '被評者座號', '項目', '等第', '鼓勵語', '班級'],
  '不熟悉清單': ['id', '類型', '內容', '來源', '次數', '狀態', '最近練習', '備註'],
  '教學進度': ['日期', '單元', '節', '狀態', '備註'],
  '教學省思': ['日期', '單元', '節', '做得好', '要調整', '下次複習'],
  '複習排程': ['單元', '節', '項目', '下次複習日', '次數'],
  '體育成績': ['日期', '班級', '項目', '座號', '次別', '成績', '單位', '備註', '登錄時間'],
  '教師評量': ['時間', '單元', '節', '班級', '座號', '項目', '等第', '備註'],
  '分組紀錄': ['分組ID', '建立時間', '名稱', '日期', '策略', '參數', '備註', '組別', '班級', '座號', '棒次', '成績'],
  '賽事選手': ['名單ID', '建立時間', '名稱', '賽事', '參數', '備註', '班級', '座號', '性別', '角色', '棒次', '成績'],
  '單元分組': ['單元', '班級', '組別', '組內編號', '座號', '更新時間'],
  '同儕計分': ['時間', '單元', '節', '班級', '組別', '輪', '計分員座號', '打者座號', '項目分數', '得分'],
  '教學紀錄': ['日期', '單元', '節', '班級', '進度', '未完成', '班級經營', '班級經營備註', '教學內容', '教學內容備註', '教學技巧', '教學技巧備註',
    '參與度', '參與度備註', '回饋', '回饋備註', '專注度', '專注度備註', '英語比例', '學生說出', '中文輔助', '做得好', '要調整', '下次複習', '個別觀察', '更新時間']
};

/** 第一次使用：在 Apps Script 編輯器執行一次 setup()，會建立所有工作表與表頭。 */
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(HEADERS).forEach(function (name) {
    const sh = ss.getSheetByName(name) || ss.insertSheet(name);
    if (sh.getLastRow() === 0) {
      sh.getRange(1, 1, 1, HEADERS[name].length).setValues([HEADERS[name]]).setFontWeight('bold');
      sh.setFrozenRows(1);
    } else {                                  // 舊版工作表：補上新增的欄位（例如「班級」）
      const have = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
      HEADERS[name].forEach(function (h) {
        if (have.indexOf(h) < 0) { sh.getRange(1, sh.getLastColumn() + 1).setValue(h).setFontWeight('bold'); have.push(h); }
      });
    }
  });
  // 舊資料沒有班級的，一律視為甲班
  [SHEET.roster, SHEET.assess].forEach(function (name) {
    const sh = sheet_(name), col = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].indexOf('班級') + 1;
    if (sh.getLastRow() > 1) {
      const r = sh.getRange(2, col, sh.getLastRow() - 1, 1), v = r.getValues();
      r.setValues(v.map(function (x) { return [x[0] || CLASSES[0]]; }));
    }
  });
  ss.getSheetByName(SHEET.groups).getRange('B:B').setNumberFormat('@');
  ss.getSheetByName(SHEET.groups).getRange('D:D').setNumberFormat('@');
  const roster = ss.getSheetByName(SHEET.roster);
  if (roster.getLastRow() === 1) {          // 預設每班 18 人、6 隊、每隊 3 人；之後用網站「設定」頁匯入真正的座號名單
    const rows = [];
    CLASSES.forEach(function (c) { for (let i = 1; i <= 18; i++) rows.push([i, Math.ceil(i / 3), '', c, '']); });
    roster.getRange(2, 1, rows.length, 5).setValues(rows);
  }
  ['Sheet1', '工作表1'].forEach(function (n) {
    const d = ss.getSheetByName(n);
    if (d && ss.getSheets().length > 1 && d.getLastRow() === 0) ss.deleteSheet(d);
  });
  Logger.log('完成。請到「專案設定 → 指令碼屬性」新增 CLASS_CODE（學生用的班級代碼）。');
}

/** 只有試算表擁有者（部署時「只有我自己」開啟）才會看到教師後台；其他人只看到服務狀態。 */
function isOwner_() {
  const me = Session.getActiveUser().getEmail();
  return !!me && me === Session.getEffectiveUser().getEmail();
}
function assertOwner_() { if (!isOwner_()) throw new Error('只有試算表擁有者可以使用教師後台'); }

function doGet() {
  if (isOwner_()) {
    return HtmlService.createHtmlOutputFromFile('Console').setTitle('教師後台')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1');
  }
  return out({ ok: true, service: 'bilingual-pe-api', time: new Date().toISOString() });
}

/** 學生端 API：只開放取名單與送出自評／互評。老師功能全在教師後台（google.script.run），不經過這裡。 */
function doPost(e) {
  try {
    const req = JSON.parse(e.postData.contents);
    const p = req.payload || {};
    const studentOK = !!req.classCode && req.classCode === PropertiesService.getScriptProperties().getProperty('CLASS_CODE');
    const studentActions = { roster: rosterForStudents_, unitGroups: unitGroupsForStudents_, submitAssessment: submitAssessment_, submitPeer: submitPeer_, progress: progressForStudents_ };
    if (req.action === 'ping') return out({ ok: true, data: { role: studentOK ? 'student' : 'none' } });
    if (studentActions[req.action] && studentOK) return out({ ok: true, data: studentActions[req.action](p) });
    return out({ ok: false, error: '沒有權限或未知的動作：' + req.action });
  } catch (err) {
    return out({ ok: false, error: String(err) });
  }
}

/* ---------- 工具 ---------- */
function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function sheet_(name) { return SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name); }
function rows_(name) {
  const v = sheet_(name).getDataRange().getValues(), h = v.shift();
  return v.map(function (r) { const o = {}; h.forEach(function (k, i) { o[k] = r[i]; }); return o; });
}
function append_(name, obj) {
  const lock = LockService.getScriptLock(); lock.waitLock(10000);
  try { sheet_(name).appendRow(HEADERS[name].map(function (k) { return obj[k] === undefined ? '' : obj[k]; })); }
  finally { lock.releaseLock(); }
}
function now_() { return Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd HH:mm:ss'); }
function today_() { return Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd'); }

/* ---------- 學生（iPad） ---------- */
function roster_() { return rows_(SHEET.roster).map(function (r) { r['班級'] = r['班級'] || CLASSES[0]; r['性別'] = r['性別'] || ''; return r; }); }
/** 學生端只拿得到座號、隊、暱稱、班級；性別只給老師後台（選運動會選手用）。 */
function rosterForStudents_() { return roster_().map(function (r) { return { '座號': r['座號'], '隊': r['隊'], '暱稱': r['暱稱'], '班級': r['班級'] }; }); }
/** 這個單元在後台「同儕計分 → 組員設定」設好的分組（A/B/C…）。iPad 自評選組用；沒設定時回空陣列，iPad 改用名單的「隊」。 */
function unitGroupsForStudents_(p) {
  if (!sheet_(SHEET.ugroups) || !p.單元) return [];
  return rows_(SHEET.ugroups).filter(function (r) { return r.單元 === p.單元; })
    .map(function (r) { return { '班級': r.班級, '組別': String(r.組別), '組內編號': Number(r.組內編號), '座號': Number(r.座號) }; });
}
/** 評量者隊：名單的隊（數字）或單元分組的組別（A/B/C…）。 */
function teamOf_(v) {
  const t = String(v == null ? '' : v).trim();
  return /^[A-Z]$/.test(t) ? t : (Number(t) > 0 ? Number(t) : '');
}
function sex_(v) {
  const t = String(v == null ? '' : v).trim().toLowerCase();
  if (!t) return '';
  if (['男', 'm', 'male', 'boy', '男生'].indexOf(t) >= 0) return '男';
  if (['女', 'f', 'female', 'girl', '女生'].indexOf(t) >= 0) return '女';
  throw new Error('性別只能填「男」或「女」（收到：' + v + '）');
}

function submitAssessment_(p) {
  const grade = Number(p.等第);
  if ([1, 2, 3].indexOf(grade) < 0) throw new Error('等第必須是 1、2、3');
  if (['自評', '同儕'].indexOf(p.類型) < 0) throw new Error('類型必須是 自評 或 同儕');
  append_(SHEET.assess, {
    班級: p.班級 || CLASSES[0], 時間: now_(), 單元: p.單元, 節: Number(p.節), 類型: p.類型, 評量者座號: Number(p.評量者座號), 評量者隊: teamOf_(p.評量者隊),
    被評者座號: p.被評者座號 ? Number(p.被評者座號) : '', 項目: p.項目, 等第: grade, 鼓勵語: String(p.鼓勵語 || '').slice(0, 60)
  });
  return { saved: true };
}

/* 以下「老師：…」的函式是舊版（需密碼）網站用的資料層；網站已不再呼叫，待移到教師後台（Console.html）時再接上 tc_ 函式。 */
/* ---------- 老師：評量 ---------- */
function assessSummary_(p) {
  const rows = rows_(SHEET.assess).filter(function (r) {
    return (!p.單元 || r.單元 === p.單元) && (!p.節 || Number(r.節) === Number(p.節)) && (!p.班級 || (r.班級 || CLASSES[0]) === p.班級);
  });
  const byItem = {}, byStudent = {};
  rows.forEach(function (r) {
    const k = r.類型 + '｜' + r.項目;
    byItem[k] = byItem[k] || { 1: 0, 2: 0, 3: 0 };
    byItem[k][r.等第]++;
    const sid = r.類型 === '自評' ? r.評量者座號 : r.被評者座號;
    if (sid) {
      const key = (r.班級 || CLASSES[0]) + '｜' + sid + '｜' + r.類型 + '｜' + r.項目;
      byStudent[key] = byStudent[key] || { sum: 0, n: 0 };
      byStudent[key].sum += Number(r.等第);
      byStudent[key].n++;
    }
  });
  return { total: rows.length, byItem: byItem, byStudent: byStudent, recent: rows.slice(-30) };
}

/* ---------- 老師：不熟悉清單 ---------- */
function getWeak_() { return rows_(SHEET.weak); }
function saveWeak_(p) {
  const sh = sheet_(SHEET.weak), lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const data = sh.getDataRange().getValues(), h = data[0];
    (p.items || []).forEach(function (it) {
      let idx = -1;
      for (let i = 1; i < data.length; i++) {
        if (data[i][h.indexOf('內容')] === it.內容 && data[i][h.indexOf('來源')] === it.來源) { idx = i; break; }
      }
      if (idx > 0) {
        if (!it.只更新狀態) {
          sh.getRange(idx + 1, h.indexOf('次數') + 1).setValue(Number(data[idx][h.indexOf('次數')] || 0) + 1);
          sh.getRange(idx + 1, h.indexOf('最近練習') + 1).setValue(today_());
        }
        sh.getRange(idx + 1, h.indexOf('狀態') + 1).setValue(it.狀態 || data[idx][h.indexOf('狀態')]);
        if (it.備註) sh.getRange(idx + 1, h.indexOf('備註') + 1).setValue(it.備註);
      } else {
        const id = 'W' + ('000' + sh.getLastRow()).slice(-3);
        sh.appendRow([id, it.類型 || '', it.內容, it.來源 || '', 1, it.狀態 || '新', today_(), it.備註 || '']);
        data.push([id, it.類型 || '', it.內容, it.來源 || '', 1, it.狀態 || '新', today_(), it.備註 || '']);
      }
    });
  } finally { lock.releaseLock(); }
  return getWeak_();
}

/* ---------- 老師：教學進度與省思 ---------- */
function markTaught_(p) {
  append_(SHEET.taught, { 日期: p.日期 || today_(), 單元: p.單元, 節: Number(p.節), 狀態: p.狀態 || '已教', 備註: p.備註 || '' });
  return getProgress_();
}
function getProgress_() { return rows_(SHEET.taught); }
function saveReflection_(p) {
  append_(SHEET.reflect, {
    日期: p.日期 || today_(), 單元: p.單元, 節: Number(p.節),
    做得好: p.做得好 || '', 要調整: p.要調整 || '', 下次複習: p.下次複習 || ''
  });
  return getReflections_({});
}
function getReflections_(p) { return rows_(SHEET.reflect).filter(function (r) { return !p.單元 || r.單元 === p.單元; }); }

/* ---------- 老師：學生名單 ---------- */
/* 只取代 p.班級 這一班的名單，另一班不動。p.roster = [{座號, 隊, 暱稱, 性別}]（性別選填：男／女） */
function saveRoster_(p) {
  if (CLASSES.indexOf(p.班級) < 0) throw new Error('班級必須是 ' + CLASSES.join(' 或 '));
  const mine = (p.roster || []).map(function (r) { return { 座號: Number(r.座號), 隊: Number(r.隊), 暱稱: String(r.暱稱 || ''), 班級: p.班級, 性別: sex_(r.性別) }; });
  const seen = {};
  mine.forEach(function (r) {
    if (!(r.座號 > 0) || !(r.隊 > 0)) throw new Error('座號與隊必須是正整數（座號 ' + r.座號 + '）');
    if (seen[r.座號]) throw new Error('座號重複：' + r.座號);
    if (['', '男', '女'].indexOf(r.性別) < 0) throw new Error('性別只能是 男 或 女（座號 ' + r.座號 + '）');
    seen[r.座號] = true;
  });
  const others = roster_().filter(function (r) { return r.班級 !== p.班級; });
  const all = others.concat(mine);
  const sh = sheet_(SHEET.roster), h = HEADERS[SHEET.roster];
  sh.clearContents();
  sh.getRange(1, 1, 1, h.length).setValues([h]).setFontWeight('bold');
  if (all.length) sh.getRange(2, 1, all.length, h.length).setValues(all.map(function (r) { return h.map(function (k) { return r[k]; }); }));
  return roster_();
}

/* ---------- 老師：體育成績（例如 100 公尺跑秒數） ---------- */
/* 同一天、同班級、同項目、同座號、同次別只留一筆（重送＝更正）。日期以純文字存，避免試算表自動轉成日期。 */
function dateStr_(v) { return v instanceof Date ? Utilities.formatDate(v, 'Asia/Taipei', 'yyyy-MM-dd') : String(v).slice(0, 10); }
function scoreRows_() {
  return rows_(SHEET.scores).map(function (r) {            // Date 物件無法傳給 google.script.run，統一轉成文字
    Object.keys(r).forEach(function (k) { r[k] = plain_(r[k]); });
    r['日期'] = dateStr_(r['日期']);
    return r;
  });
}
function getScores_(p) { return scoreRows_().filter(function (r) { return (!p.項目 || r['項目'] === p.項目) && (!p.班級 || r['班級'] === p.班級); }); }
function saveScores_(p) {
  const items = p.items || [], h = HEADERS[SHEET.scores];
  items.forEach(function (it) {
    const v = Number(it.成績);
    if (it.成績 === '' || it.成績 == null || !(v >= 0 && v < 1000)) throw new Error('座號 ' + it.座號 + ' 的成績必須是 0 到 999 的數字');   // 跳繩「一下都沒跳起來」＝ 0，所以 0 可以
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(it.日期))) throw new Error('日期格式必須是 YYYY-MM-DD');
    if (!it.項目) throw new Error('缺少項目');
    if (CLASSES.indexOf(it.班級) < 0) throw new Error('班級必須是 ' + CLASSES.join(' 或 '));
  });
  const lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    const sh = sheet_(SHEET.scores), index = {};
    const key = function (d, c, i, s, t) { return [d, c, i, Number(s), Number(t)].join('|'); };
    scoreRows_().forEach(function (r, i) { index[key(r['日期'], r['班級'], r['項目'], r['座號'], r['次別'])] = i + 2; });
    items.forEach(function (it) {
      const k = key(it.日期, it.班級, it.項目, it.座號, it.次別 || 1);
      const row = [it.日期, it.班級, it.項目, Number(it.座號), Number(it.次別 || 1), Number(it.成績), it.單位 || '', String(it.備註 || '').slice(0, 60), now_()];
      const at = index[k] || sh.getLastRow() + 1;
      sh.getRange(at, 1).setNumberFormat('@');
      sh.getRange(at, 1, 1, h.length).setValues([row]);
      index[k] = at;
    });
  } finally { lock.releaseLock(); }
  return getScores_({ '項目': items.length ? items[0].項目 : '', '班級': items.length ? items[0].班級 : '' });
}
// 刪除登記錯的成績：keys 每筆＝{日期, 班級, 項目, 座號, 次別}，只刪完全對得上的那一筆。回傳該項目、該班剩下的成績。
function deleteScores_(p) {
  const keys = p.keys || [];
  keys.forEach(function (k) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(k.日期))) throw new Error('日期格式必須是 YYYY-MM-DD');
    if (!k.項目) throw new Error('缺少項目');
    if (CLASSES.indexOf(k.班級) < 0) throw new Error('班級必須是 ' + CLASSES.join(' 或 '));
  });
  const key = function (d, c, i, s, t) { return [d, c, i, Number(s), Number(t)].join('|'); };
  const want = {}; keys.forEach(function (k) { want[key(k.日期, k.班級, k.項目, k.座號, k.次別 || 1)] = true; });
  const lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    const sh = sheet_(SHEET.scores), at = [];
    scoreRows_().forEach(function (r, i) { if (want[key(r['日期'], r['班級'], r['項目'], r['座號'], r['次別'])]) at.push(i + 2); });
    at.sort(function (a, b) { return b - a; }).forEach(function (n) { sh.deleteRow(n); });   // 由下往上刪，列號才不會跑掉
  } finally { lock.releaseLock(); }
  return getScores_({ '項目': keys.length ? keys[0].項目 : '', '班級': keys.length ? keys[0].班級 : '' });
}

/* ---------- 教師後台（Console.html 以 google.script.run 呼叫；每個都先確認是擁有者） ---------- */
function tc_init() { assertOwner_(); return { roster: roster_(), classes: CLASSES }; }
function tc_getScores(item) { assertOwner_(); return getScores_({ '項目': item }); }
function tc_saveScores(items) { assertOwner_(); return saveScores_({ items: items }); }
function tc_deleteScores(keys) { assertOwner_(); return deleteScores_({ keys: keys }); }
function tc_saveRoster(cls, roster) { assertOwner_(); return saveRoster_({ '班級': cls, roster: roster }); }
/* 每位學生的自評／同儕評量原始紀錄（一筆一列，由後台自己整理成個人表現）。
   欄位順序：[時間, 單元, 節, 類型, 評量者座號, 被評者座號(自評為0), 項目, 等第(1-3), 鼓勵語]。只回最近 4000 筆。 */
function tc_studentAssess(cls) {
  assertOwner_();
  return rows_(SHEET.assess).filter(function (r) { return (r['班級'] || CLASSES[0]) === cls; }).map(function (r) {
    return [String(plain_(r['時間'])), String(r['單元']), Number(r['節']), String(r['類型']), Number(r['評量者座號']),
      r['被評者座號'] === '' ? 0 : Number(r['被評者座號']), String(r['項目']), Number(r['等第']), String(r['鼓勵語'] || '')];
  }).slice(-4000);
}
function tc_assessSummary(cls) { assertOwner_(); const r = assessSummary_({ '班級': cls }); delete r.recent; return r; }

/* 分組紀錄：一次分組存成多列（每位學生一列），用「分組ID」串起來，下一堂課可以直接叫出來沿用。 */
function plain_(v) { return v instanceof Date ? Utilities.formatDate(v, 'Asia/Taipei', 'yyyy-MM-dd HH:mm:ss') : v; }
function tc_getGroupings() {
  assertOwner_();
  const by = {}, order = [];
  rows_(SHEET.groups).forEach(function (r) {
    const id = r['分組ID'];
    if (!by[id]) {
      by[id] = { id: id, 建立時間: String(plain_(r['建立時間'])), 名稱: r['名稱'], 日期: String(plain_(r['日期'])).slice(0, 10),
        策略: r['策略'], 參數: r['參數'], 備註: r['備註'], members: [] };
      order.push(id);
    }
    by[id].members.push({ 組別: Number(r['組別']), 班級: r['班級'], 座號: Number(r['座號']), 棒次: r['棒次'] === '' ? '' : Number(r['棒次']), 成績: r['成績'] === '' ? '' : Number(r['成績']) });
  });
  return order.reverse().slice(0, 30).map(function (id) { return by[id]; });
}
function tc_saveGrouping(g) {
  assertOwner_();
  if (!g || !g.members || !g.members.length) throw new Error('沒有任何分組可以儲存');
  const lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    const sh = sheet_(SHEET.groups), h = HEADERS[SHEET.groups];
    const id = 'G' + Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyyMMddHHmmss');
    const rows = g.members.map(function (m) {
      return [id, now_(), String(g.名稱 || '').slice(0, 40), String(g.日期 || today_()), String(g.策略 || ''), String(g.參數 || ''), String(g.備註 || '').slice(0, 100),
        Number(m.組別), String(m.班級), Number(m.座號), m.棒次 === '' || m.棒次 == null ? '' : Number(m.棒次), m.成績 === '' || m.成績 == null ? '' : Number(m.成績)];
    });
    sh.getRange(sh.getLastRow() + 1, 1, rows.length, h.length).setValues(rows);
  } finally { lock.releaseLock(); }
  return tc_getGroupings();
}
function tc_deleteGrouping(id) {
  assertOwner_();
  const lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    const sh = sheet_(SHEET.groups), v = sh.getDataRange().getValues();
    for (let i = v.length - 1; i >= 1; i--) if (v[i][0] === id) sh.deleteRow(i + 1);
  } finally { lock.releaseLock(); }
  return tc_getGroupings();
}

/* ---------- 課堂評分：老師逐人登記三等第與備註 ----------
 * p = { 單元, 節, 班級, records: [{ 座號, 項目, 等第(0=清除, 1–3), 備註 }] }；項目為「備註」時只存備註文字。
 * 每人每節每項目一列，重存會覆蓋。 */
function tc_getTeacherGrades(p) {
  assertOwner_();
  return rows_(SHEET.tgrade).map(function (r) { Object.keys(r).forEach(function (k) { r[k] = plain_(r[k]); }); return r; }).filter(function (r) {
    return (!p.單元 || r.單元 === p.單元) && (!p.節 || Number(r.節) === Number(p.節)) && (!p.班級 || r.班級 === p.班級);
  });
}
function tc_saveTeacherGrades(p) {
  assertOwner_();
  if (CLASSES.indexOf(p.班級) < 0) throw new Error('班級必須是 ' + CLASSES.join(' 或 '));
  (p.records || []).forEach(function (r) {
    if (r.項目 !== '備註' && [0, 1, 2, 3].indexOf(Number(r.等第 || 0)) < 0) throw new Error('等第必須是 0–3');
  });
  const lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    const sh = sheet_(SHEET.tgrade), h = HEADERS[SHEET.tgrade], data = sh.getDataRange().getValues();
    const col = function (k) { return h.indexOf(k); };
    (p.records || []).forEach(function (r) {
      const isNote = r.項目 === '備註', g = Number(r.等第 || 0);
      let idx = -1;
      for (let i = 1; i < data.length; i++) {
        if (data[i][col('單元')] === p.單元 && Number(data[i][col('節')]) === Number(p.節) && data[i][col('班級')] === p.班級 &&
            Number(data[i][col('座號')]) === Number(r.座號) && data[i][col('項目')] === r.項目) { idx = i; break; }
      }
      const empty = isNote ? !r.備註 : g === 0;
      if (idx > 0 && empty) { sh.deleteRow(idx + 1); data.splice(idx, 1); }
      else if (idx > 0) {
        sh.getRange(idx + 1, col('時間') + 1).setValue(now_());
        sh.getRange(idx + 1, col('等第') + 1).setValue(isNote ? '' : g);
        sh.getRange(idx + 1, col('備註') + 1).setValue(String(r.備註 || '').slice(0, 200));
        data[idx][col('等第')] = isNote ? '' : g;
      } else if (!empty) {
        const row = [now_(), p.單元, Number(p.節), p.班級, Number(r.座號), r.項目, isNote ? '' : g, String(r.備註 || '').slice(0, 200)];
        sh.appendRow(row); data.push(row);
      }
    });
  } finally { lock.releaseLock(); }
  return tc_getTeacherGrades({ 單元: p.單元, 節: p.節, 班級: p.班級 });
}

/* ---------- 單元分組與同儕計分（例如樂樂棒球：3 組 × 6 人，紙本計分表課後輸入） ----------
 * 單元分組：每個單元、每班各自一套，組別 A/B/C…，組內編號 1–6 對應座號（計分表與輪替表用組內編號）。
 * 同儕計分：一位計分員對一位打者的一次評分一列；重存同一單元／節／班級／組別＝整組覆蓋。 */
function ensure_(name) {                      // 新增的工作表不必重跑 setup，第一次用到時自動建立
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); sh.getRange(1, 1, 1, HEADERS[name].length).setValues([HEADERS[name]]).setFontWeight('bold'); sh.setFrozenRows(1); }
  return sh;
}
function replaceRows_(name, drop, add) {      // 刪掉 drop(列物件) 為真的列，再加上 add（陣列的陣列）
  const sh = ensure_(name), h = HEADERS[name], v = sh.getDataRange().getValues(); v.shift();
  const keep = v.filter(function (r) { const o = {}; h.forEach(function (k, i) { o[k] = r[i]; }); return !drop(o); });
  const all = keep.concat(add);
  sh.clearContents();
  sh.getRange(1, 1, 1, h.length).setValues([h]).setFontWeight('bold');
  if (all.length) sh.getRange(2, 1, all.length, h.length).setValues(all);
}
function tc_getUnitGroups(p) {
  assertOwner_(); ensure_(SHEET.ugroups);
  return rows_(SHEET.ugroups).filter(function (r) { return r.單元 === p.單元 && r.班級 === p.班級; })
    .map(function (r) { return { 組別: String(r.組別), 組內編號: Number(r.組內編號), 座號: Number(r.座號) }; });
}
function tc_saveUnitGroups(p) {
  assertOwner_();
  if (!p.單元) throw new Error('缺少單元');
  if (CLASSES.indexOf(p.班級) < 0) throw new Error('班級必須是 ' + CLASSES.join(' 或 '));
  const seen = {}, add = [];
  (p.members || []).forEach(function (m) {
    const no = Number(m.座號), k = Number(m.組內編號);
    if (!(no > 0) || !(k > 0)) throw new Error('座號與組內編號必須是正整數');
    if (!/^[A-Z]$/.test(String(m.組別))) throw new Error('組別必須是 A、B、C…');
    if (seen[no]) throw new Error('座號 ' + no + ' 被分到兩個位置');
    seen[no] = true;
    add.push([p.單元, p.班級, String(m.組別), k, no, now_()]);
  });
  const lock = LockService.getScriptLock(); lock.waitLock(15000);
  try { replaceRows_(SHEET.ugroups, function (o) { return o.單元 === p.單元 && o.班級 === p.班級; }, add); }
  finally { lock.releaseLock(); }
  return tc_getUnitGroups(p);
}
function tc_getPeerScores(p) {
  assertOwner_(); ensure_(SHEET.peer);
  return rows_(SHEET.peer).filter(function (r) { return r.單元 === p.單元 && Number(r.節) === Number(p.節) && r.班級 === p.班級; })
    .map(function (r) {
      return { 時間: String(plain_(r.時間)), 組別: String(r.組別), 輪: Number(r.輪), 計分員座號: Number(r.計分員座號), 打者座號: Number(r.打者座號),
        項目分數: String(r.項目分數 || ''), 得分: Number(r.得分) };
    });
}
function tc_savePeerScores(p) {
  assertOwner_();
  if (!p.單元 || !(Number(p.節) > 0)) throw new Error('缺少單元或節次');
  if (CLASSES.indexOf(p.班級) < 0) throw new Error('班級必須是 ' + CLASSES.join(' 或 '));
  if (!/^[A-Z]$/.test(String(p.組別))) throw new Error('組別必須是 A、B、C…');
  const t = now_();
  const add = (p.rows || []).map(function (r) {
    const g = Number(r.得分);
    if (!(g >= 0 && g <= 50)) throw new Error('得分必須是 0–50 的數字');
    if (!(Number(r.計分員座號) > 0) || !(Number(r.打者座號) > 0) || !(Number(r.輪) > 0)) throw new Error('輪、計分員座號、打者座號必須是正整數');
    if (Number(r.計分員座號) === Number(r.打者座號)) throw new Error('計分員不能評自己（座號 ' + r.打者座號 + '）');
    return [t, p.單元, Number(p.節), p.班級, String(p.組別), Number(r.輪), Number(r.計分員座號), Number(r.打者座號), String(r.項目分數 || '').slice(0, 100), g];
  });
  const lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    replaceRows_(SHEET.peer, function (o) { return o.單元 === p.單元 && Number(o.節) === Number(p.節) && o.班級 === p.班級 && String(o.組別) === String(p.組別); }, add);
  } finally { lock.releaseLock(); }
  return tc_getPeerScores(p);
}

/** 學生他評（iPad）：一位計分員替一位同學評一次＝一列。同一輪、同一組計分員與受評者重送＝更正那一列，其他列不動。
 *  兩個座號都必須在後台「組員設定」的名單裡；總分由這裡加總，不採用平板送來的總分。 */
function submitPeer_(p) {
  const bad = function (m) { throw new Error('計分資料不正確：' + m); };
  const sec = Number(p.節), rd = Number(p.輪), s = Number(p.計分員座號), b = Number(p.打者座號), g = String(p.組別), items = p.項目分數;
  if (!p.單元 || !(sec > 0) || !(rd > 0) || rd > 12) bad('缺少單元、節次或輪次');
  if (CLASSES.indexOf(p.班級) < 0) bad('班級');
  if (!Array.isArray(items) || !items.length || items.length > 8 || items.some(function (x) { return [0, 1, 2, 3].indexOf(x) < 0; })) bad('項目分數');
  if (s === b) bad('不能評自己');
  const mem = unitGroupsForStudents_({ 單元: p.單元 }).filter(function (r) { return r.班級 === p.班級; });
  if (!mem.some(function (r) { return r.座號 === b && r.組別 === g; })) bad('受評者不在 ' + g + ' 組');
  if (!mem.some(function (r) { return r.座號 === s; })) bad('計分員不在分組名單');
  const rec = [now_(), p.單元, sec, p.班級, g, rd, s, b, JSON.stringify(items), items.reduce(function (a, x) { return a + x; }, 0)];
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const sh = ensure_(SHEET.peer), v = sh.getDataRange().getValues(); let at = 0;
    for (let i = 1; i < v.length; i++) {
      const r = v[i];
      if (r[1] === p.單元 && Number(r[2]) === sec && r[3] === p.班級 && String(r[4]) === g && Number(r[5]) === rd && Number(r[6]) === s && Number(r[7]) === b) { at = i + 1; break; }
    }
    if (at) sh.getRange(at, 1, 1, rec.length).setValues([rec]); else sh.appendRow(rec);
  } finally { lock.releaseLock(); }
  return { saved: true };
}

/* ---------- 教學紀錄（每節課後的觀察日誌＋省思）：同一單元／節／班級／日期一筆，重存＝更正 ---------- */
function journalRow_(r) {
  const o = {}; HEADERS[SHEET.journal].forEach(function (k) { o[k] = plain_(r[k]); });
  o.日期 = dateStr_(r.日期); o.節 = Number(r.節);
  JOURNAL_DIMS.forEach(function (k) { o[k] = r[k] === '' ? '' : Number(r[k]); });
  return o;
}
/** 網站首頁「今天上哪一節」用：只給上課進度（日期、單元、節、班級、進度、未完成、下次複習）。
 *  省思、六面向評分、個別觀察、要調整都不給（學生端拿得到班級代碼）。 */
function progressForStudents_() {
  ensure_(SHEET.journal);
  return rows_(SHEET.journal).map(function (r) {
    return { 日期: dateStr_(r.日期), 單元: plain_(r.單元), 節: Number(r.節), 班級: plain_(r.班級), 進度: plain_(r.進度), 未完成: plain_(r.未完成), 下次複習: plain_(r.下次複習) };
  });
}
function tc_getJournals(p) {
  assertOwner_(); ensure_(SHEET.journal); p = p || {};
  return rows_(SHEET.journal).filter(function (r) { return (!p.單元 || r.單元 === p.單元) && (!p.班級 || r.班級 === p.班級); })
    .map(journalRow_).sort(function (a, b) { return a.日期 < b.日期 ? -1 : a.日期 > b.日期 ? 1 : a.節 - b.節; });
}
function tc_saveJournal(p) {
  assertOwner_();
  if (!p.單元 || !(Number(p.節) > 0)) throw new Error('缺少單元或節次');
  if (CLASSES.indexOf(p.班級) < 0) throw new Error('班級必須是 ' + CLASSES.join(' 或 '));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(p.日期))) throw new Error('日期格式必須是 YYYY-MM-DD');
  if (['已完成', '部分完成', '延後'].indexOf(p.進度) < 0) throw new Error('進度必須是 已完成、部分完成 或 延後');
  JOURNAL_DIMS.forEach(function (k) { if (p[k] !== '' && p[k] != null && [1, 2, 3].indexOf(Number(p[k])) < 0) throw new Error(k + ' 必須是 1–3'); });
  const txt = function (k, n) { return String(p[k] == null ? '' : p[k]).slice(0, n || 500); };
  const rec = { 日期: String(p.日期), 單元: p.單元, 節: Number(p.節), 班級: p.班級, 進度: p.進度, 未完成: txt('未完成'),
    英語比例: txt('英語比例', 20), 學生說出: txt('學生說出'), 中文輔助: txt('中文輔助'), 做得好: txt('做得好', 1000), 要調整: txt('要調整', 1000),
    下次複習: txt('下次複習'), 個別觀察: txt('個別觀察', 2000), 更新時間: now_() };
  JOURNAL_DIMS.forEach(function (k) { rec[k] = p[k] === '' || p[k] == null ? '' : Number(p[k]); rec[k + '備註'] = txt(k + '備註', 300); });
  const lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    ensure_(SHEET.journal).getRange('A:A').setNumberFormat('@');      // 日期存純文字，避免試算表轉成日期
    replaceRows_(SHEET.journal, function (o) { return o.單元 === rec.單元 && Number(o.節) === rec.節 && o.班級 === rec.班級 && dateStr_(o.日期) === rec.日期; },
      [HEADERS[SHEET.journal].map(function (k) { return rec[k]; })]);
  } finally { lock.releaseLock(); }
  return tc_getJournals({ 單元: rec.單元, 班級: rec.班級 });
}
function tc_deleteJournal(p) {
  assertOwner_();
  const lock = LockService.getScriptLock(); lock.waitLock(15000);
  try { replaceRows_(SHEET.journal, function (o) { return o.單元 === p.單元 && Number(o.節) === Number(p.節) && o.班級 === p.班級 && dateStr_(o.日期) === String(p.日期); }, []); }
  finally { lock.releaseLock(); }
  return tc_getJournals({ 單元: p.單元, 班級: p.班級 });
}

/* ---------- 運動會選手名單（400 公尺接力、80 公尺…）：一次存成多列，用「名單ID」串起來，可隨時叫出來調整 ---------- */
function tc_getEntries() {
  assertOwner_();
  const by = {}, order = [];
  rows_(SHEET.entries).forEach(function (r) {
    const id = r['名單ID'];
    if (!by[id]) {
      by[id] = { id: id, 建立時間: String(plain_(r['建立時間'])), 名稱: r['名稱'], 賽事: r['賽事'], 參數: r['參數'], 備註: r['備註'], members: [] };
      order.push(id);
    }
    by[id].members.push({ 班級: r['班級'], 座號: Number(r['座號']), 性別: r['性別'], 角色: r['角色'], 棒次: r['棒次'] === '' ? '' : Number(r['棒次']), 成績: r['成績'] === '' ? '' : Number(r['成績']) });
  });
  return order.reverse().slice(0, 30).map(function (id) { return by[id]; });
}
function tc_saveEntry(g) {
  assertOwner_();
  if (!g || !g.members || !g.members.length) throw new Error('沒有任何選手可以儲存');
  g.members.forEach(function (m) {
    if (CLASSES.indexOf(m.班級) < 0) throw new Error('班級必須是 ' + CLASSES.join(' 或 '));
    if (['正選', '候補'].indexOf(m.角色) < 0) throw new Error('角色必須是 正選 或 候補');
  });
  const lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    const sh = sheet_(SHEET.entries), h = HEADERS[SHEET.entries];
    const id = 'E' + Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyyMMddHHmmss');
    const rows = g.members.map(function (m) {
      return [id, now_(), String(g.名稱 || '').slice(0, 40), String(g.賽事 || '').slice(0, 40), String(g.參數 || ''), String(g.備註 || '').slice(0, 100),
        String(m.班級), Number(m.座號), sex_(m.性別), String(m.角色), m.棒次 === '' || m.棒次 == null ? '' : Number(m.棒次), m.成績 === '' || m.成績 == null ? '' : Number(m.成績)];
    });
    sh.getRange(sh.getLastRow() + 1, 1, rows.length, h.length).setValues(rows);
  } finally { lock.releaseLock(); }
  return tc_getEntries();
}
function tc_deleteEntry(id) {
  assertOwner_();
  const lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    const sh = sheet_(SHEET.entries), v = sh.getDataRange().getValues();
    for (let i = v.length - 1; i >= 1; i--) if (v[i][0] === id) sh.deleteRow(i + 1);
  } finally { lock.releaseLock(); }
  return tc_getEntries();
}
