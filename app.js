/* おまかせ給与 — 画面
   計算は calc.js、データの出し入れは store.js。ここは「見せる」と「押されたら動く」だけ。
   画面は6つ：ホーム／「勤怠」／「給与計算」／「明細・帳票」／社員／設定 */
(function () {
"use strict";
var KQ = window.KQ, Store = window.KQ_STORE, CFG = window.KQ_CONFIG || {};
/* Claude のサンプルページの中で動いている時は、印刷とファイル保存のやり方が違う */
var IN_ARTIFACT = !!window.claude || /claude|anthropic/i.test(location.hostname);
var root = document.getElementById("app"), overlay = document.getElementById("overlay");
var TABS = ["home", "time", "pay", "slips", "bonus", "year", "nencho", "todoke", "people", "nenji", "setup"];
var ui = { tab: "home", auto: {}, roster: null, pick: null, plan: null, ym: null, sel: null, edit: null, slipTab: "slip", setupTab: "rule", emp: null, checked: null,
  year: null, yearTab: "sum", otYear: null, ledgerEmp: null, yearLoading: false, bonus: null, bonusSlips: false, chk: {} };
var M = null, DL = null, Y = null, RP = window.KQ_REPORT;
if (window.claude && typeof window.claude.use === "function") window.claude.use("downloads").then(function(d){ DL = d; }).catch(function(){});

/* ================= 小道具 ================= */
function esc(s){ return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;"); }
function num(v){ return KQ.num(v); }
function yen(n){ return Math.round(num(n)).toLocaleString("ja-JP"); }
function hrs(n){ n = num(n); return n ? (Math.round(n * 10) / 10).toFixed(1) : '<span class="faint">—</span>'; }
function cnt(n){ n = num(n); return n ? String(Math.round(n * 10) / 10) : '<span class="faint">—</span>'; }
function cu(n, unit){ n = num(n); return n ? String(Math.round(n * 10) / 10) + unit : '<span class="faint">—</span>'; }
function pad2(n){ return (n < 10 ? "0" : "") + n; }
function dt(ms){ var d = new Date(ms); return (d.getMonth() + 1) + "/" + d.getDate() + " " + pad2(d.getHours()) + ":" + pad2(d.getMinutes()); }
function jdate(ds){ var p = String(ds).split("-"); return p[0] + "年" + Number(p[1]) + "月" + Number(p[2]) + "日"; }
function today(){ var d = new Date(); return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()); }
function clone(v){ return JSON.parse(JSON.stringify(v)); }
function getPath(o, path){ return path.split(".").reduce(function(a, k){ return a == null ? a : a[k]; }, o); }
function setPath(o, path, v){
  var ks = path.split("."), i;
  for (i = 0; i < ks.length - 1; i++) { if (o[ks[i]] == null || typeof o[ks[i]] !== "object") o[ks[i]] = {}; o = o[ks[i]]; }
  if (v === "" || v == null) delete o[ks[ks.length - 1]]; else o[ks[ks.length - 1]] = v;
}
function valOf(t){
  if (t.type === "checkbox") return t.checked;
  if (t.dataset.t === "num") return t.value === "" ? "" : Number(t.value);
  return t.value;
}
var toastTimer = null;
function toast(msg){
  var old = document.getElementById("toast"); if (old) old.remove();
  var d = document.createElement("div"); d.id = "toast"; d.setAttribute("role", "status"); d.textContent = msg;
  document.body.appendChild(d);
  clearTimeout(toastTimer); toastTimer = setTimeout(function(){ d.remove(); }, 4200);
}
/* 「はい／やめる」をたずねる窓（ブラウザの confirm は使わない） */
function ask(title, text, okLabel, stop){
  return new Promise(function(res){
    overlay.innerHTML = '<div class="modal" role="dialog" aria-modal="true"><div class="box"><h3>' + esc(title) + '</h3><p>' + esc(text) +
      '</p><div class="row"><button class="btn o" id="askNo">キャンセル</button><button class="btn' + (stop ? " stop" : "") + '" id="askOk">' + esc(okLabel || "はい") + '</button></div></div></div>';
    var done = function(v){ overlay.innerHTML = ""; document.removeEventListener("keydown", onKey, true); res(v); };
    var onKey = function(ev){ if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); done(false); } };
    document.addEventListener("keydown", onKey, true);
    document.getElementById("askNo").onclick = function(){ done(false); };
    document.getElementById("askOk").onclick = function(){ done(true); };
    document.getElementById("askNo").focus();
  });
}
function saveFile(name, data){
  if (IN_ARTIFACT) {
    if (!DL) { toast("このサンプルの画面からは、ファイルを保存できません。パソコンに置いたアプリで保存できます。"); return; }
    DL.save({ filename: name, data: data }).then(function(){ toast("保存しました：" + name); })
      .catch(function(e){ if (!e || e.code !== "declined") toast("保存できませんでした"); });
    return;
  }
  var type = /\.csv$/.test(name) ? "text/csv" : (/\.xlsx$/.test(name) ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : "application/json");
  var a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data], { type: type }));
  a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function(){ URL.revokeObjectURL(a.href); }, 2000);
  toast("保存しました：" + name);
}
function doPrint(){
  if (IN_ARTIFACT) { toast("このサンプルの画面からは印刷できません。パソコンに置いたアプリで印刷できます。"); return; }
  window.print();
}

/* ================= その月のデータ ================= */
function mo(){ return Store.db.months[ui.ym]; }
function isClosed(){ var m = mo(); return !!(m && m.status === "closed" && m.final); }
function ensureMonth(){
  if (!Store.db.months[ui.ym]) { Store.db.months[ui.ym] = { status: "open", manual: {} }; Store.set(["months", ui.ym, "status"], "open"); }
  return Store.db.months[ui.ym];
}
function fixSlip(s){
  s.pay = s.pay || []; s.ded = s.ded || []; s.warn = s.warn || []; s.att = s.att || {};
  s.att.kinds = s.att.kinds || {}; s.att.offMap = s.att.offMap || {};
  return s;
}
function recalc(){
  var m = mo(), S = Store.db.settings;
  if (isClosed()) {
    /* 締めた月は、締めた時の計算をそのまま出す（あとで設定や社員を直しても変わらない） */
    var rows = (m.nippo && m.nippo.rows) || [], agg = KQ.aggregate(rows, S), used = {};
    var people = m.final.people.map(function(p){
      var key = p.emp.nippoName || p.emp.name; used[key] = 1;
      return { emp: p.emp, att: agg[key] || KQ.emptyAtt(key), matched: !!agg[key], slip: fixSlip(p.slip) };
    });
    M = { people: people, agg: agg, closed: true,
      unmatched: Object.keys(agg).filter(function(n){ return !used[n]; }).sort(KQ.byLen).map(function(n){ return agg[n]; }) };
  } else {
    M = KQ.calcMonth(Store.db, ui.ym, m); M.closed = false;
  }
  M.ym = ui.ym;
  M.rowN = (m && m.nippo && m.nippo.rows && m.nippo.rows.length) || 0;
  M.hasNippo = M.rowN > 0;
  M.until = today() < ui.ym + "-" + pad2(KQ.lastDay(ui.ym)) ? today() : ui.ym + "-" + pad2(KQ.lastDay(ui.ym));
  var pm = RP.monthSlips(Store.db, KQ.ymAdd(ui.ym, -1));
  M.prev = {}; M.prevTotals = null;
  if (pm) { var pt = { gross: 0, ded: 0, net: 0 }; pm.people.forEach(function(p){ M.prev[p.emp.id] = p.slip; pt.gross += num(p.slip.gross); pt.ded += num(p.slip.dedTotal); pt.net += num(p.slip.net); }); M.prevTotals = pt; }
  M.issues = issues();
  if (ui.sel && !M.people.some(function(p){ return p.emp.id === ui.sel; })) ui.sel = null;
}
/* 日報の「未登録の氏名」のうち、社員に入れるはずの人（自社で、給与の対象外にしていない人）。
   日報の区分が空の人は、職長が手で打った「名簿にない応援」（他社・スポットの人）なので、自社に数えない */
function isMine(u){ return u.k === "自社" && Store.db.settings.nippoSkip.indexOf(u.n) < 0; }
/* 要確認の一覧。level：stop＝先に進めない／warn＝確認 */
function issues(){
  var out = [];
  if (!Object.keys(Store.db.employees).length) out.push({ level: "stop", text: "社員が登録されていません", tab: "people", btn: "登録する" });
  if (!M.hasNippo) out.push({ level: "stop", text: KQ.ymLabel(ui.ym) + "の日報が未取込です", tab: "time", btn: "取り込む" });
  if (M.closed) return out;
  var ck = ui.chk[ui.ym];
  if (ck && !ck.err && ck.same === false && ck.affected && ck.affected.length)
    out.push({ level: "stop", text: "取り込んだあとに日報が変わっています（" + ck.affected.slice(0, 4).join("・") + (ck.affected.length > 4 ? " ほか" : "") + "）。取り込み直してください", tab: "time", btn: "開く" });
  var mine = M.unmatched.filter(isMine), RD = roster(), up = mo() && mo().nippo && mo().nippo.upd;
  if (up) out.push({ level: "warn", text: "日報が直されたので、自動で取り込み直しました。勤怠が変わった人：" + names8(up.names), tab: "time", btn: "開く" });
  if (RD && RD.add.length && Object.keys(Store.db.employees).length) out.push({ level: "warn", text: "日報の名簿にいて、社員に未登録：" + names8(RD.add.map(function(w){ return w.name; })), tab: "people", btn: "登録する" });
  if (RD && RD.hidden.length) out.push({ level: "warn", text: "日報の名簿で隠されています（退職の確認）：" + names8(RD.hidden.map(function(e){ return e.name; })), tab: "people", btn: "開く" });
  if (RD) { var inAdd = {}; RD.add.forEach(function(w){ inAdd[w.name] = 1; }); mine = mine.filter(function(u){ return !inAdd[u.n]; }); }
  if (mine.length) out.push({ level: "warn", text: "日報にあり、社員に未登録：" + names8(mine.map(function(u){ return u.n; })), tab: "time", btn: "開く" });
  if (M.hasNippo) {
    var sh = M.people.filter(function(p){ return p.att.short && p.att.short.length; }), lw = M.people.filter(function(p){ return p.slip.low && p.slip.low.length; });
    if (sh.length) out.push({ level: "warn", text: "平日の時間が短いのに、遅刻・早退・休みの印がない日があります（給与から引くか確認）：" + names8(sh.map(function(p){ return p.emp.name + " " + p.att.short.map(function(x){ return Number(x.d.slice(8)) + "日"; }).join("・"); })), tab: "time", sel: sh[0].emp.id, btn: "開く" });
    if (lw.length) out.push({ level: "warn", text: "残業などの一律の金額が、法律のめやすを下回る可能性があります（社労士さんに確認）：" + names8(lw.map(function(p){ return p.emp.name; })), tab: "pay", sel: lw[0].emp.id, btn: "開く" });
  }
  M.people.forEach(function(p){
    if (M.hasNippo && !p.matched) out.push({ level: "warn", text: p.emp.name + "さん：この月の日報がありません", tab: "time", sel: p.emp.id, btn: "開く" });
    p.slip.warn.forEach(function(w){ out.push({ level: "warn", text: p.emp.name + "さん：" + w, tab: "pay", sel: p.emp.id, btn: "開く" }); });
  });
  return out;
}
function totals(){
  var t = { gross: 0, ded: 0, net: 0 };
  M.people.forEach(function(p){ t.gross += p.slip.gross; t.ded += p.slip.dedTotal; t.net += p.slip.net; });
  return t;
}
function person(id){ return M.people.filter(function(p){ return p.emp.id === id; })[0]; }

/* ================= 枠ぐみ ================= */
function navHtml(){
  var payN = M ? M.issues.filter(function(x){ return x.tab === "pay"; }).length : 0, timeN = M ? M.issues.filter(function(x){ return x.tab === "time" && x.level !== "stop"; }).length : 0;
  var s1 = !!(M && M.hasNippo), s3 = !!(M && M.closed), s2 = s1 && (s3 || (!payN && M.people.length > 0));
  var it = function(tab, label, no, done, ct){
    var on = ui.tab === tab;
    return '<a href="#' + tab + '" class="' + (on ? "on" : "") + '"' + (on ? ' aria-current="page"' : "") + '><span class="n' + (no ? (done ? " done" : "") : " none") + '" aria-hidden="true">' + (no ? (done ? "✓" : no) : "") +
      '</span><span class="lb">' + label + '</span>' + (ct ? '<span class="ct" title="要確認 ' + ct + '件">' + ct + '</span>' : "") + '</a>';
  };
  var demo = Store.db.meta && Store.db.meta.demo;
  return '<nav aria-label="メニュー"><div class="brand"><h1>' + esc(CFG.appName || "おまかせ給与") + '</h1><p>' + esc(Store.db.settings.company.name || "") + '</p></div>' +
    it("home", "ホーム") +
    '<div class="grp">毎月</div>' + it("time", "勤怠", 1, s1, s3 ? 0 : timeN) + it("pay", "給与計算", 2, s2, s3 ? 0 : payN) + it("slips", "明細・帳票", 3, s3) +
    '<div class="grp">年間</div>' + it("bonus", "賞与") + it("year", "年間集計") + it("nencho", "年末調整") + it("todoke", "届出") +
    '<div class="grp">台帳</div>' + it("people", "社員") + it("nenji", "年次更新", 0, false, Store.db ? njDue() : 0) + it("setup", "設定") +
    '<details class="keys"><summary>キー操作</summary><dl><dt>/</dt><dd>氏名で絞り込み</dd><dt>↑ ↓</dt><dd>一覧の行を移動</dd><dt>[ ]</dt><dd>前の月・次の月</dd><dt>Esc</dt><dd>詳細を閉じる</dd></dl></details>' +
    '<div class="foot">' + (Store.mode === "firebase" ? esc(Store.who()) + '<br><button class="btn o s" data-act="lockNow" style="margin-top:6px">画面をロック</button>' :
      (demo ? "サンプルデータで表示中" : "試用モード") + "<br>" + (Store.canSave ? "このPCに保存" : "保存されません")) + '</div></nav>';
}
function md(ds){ var p = String(ds).split("-"); return Number(p[1]) + "月" + Number(p[2]) + "日（" + KQ.WD[new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])).getDay()] + "）"; }
/* 月の帯：どの画面でも同じ場所に出る。月の切り替え・支払日・締めの印・絞り込み・Excel */
function ctxHtml(){
  var S = Store.db.settings, mm = Number(ui.ym.slice(5)), m = mo();
  var state = M.closed ? '<div class="hanko" role="img" aria-label="締め済み" title="締め済み' + (m && m.final && m.final.at ? "（" + dt(m.final.at) + (m.final.by ? " " + esc(m.final.by) : "") + "）" : "") + '">締</div>' :
    '<span class="state">' + (M.hasNippo ? "未締め" : "日報 未取込") + '</span>';
  return '<header class="ctx noprint"><div class="mon"><button data-act="mon" data-n="-1" aria-label="前の月" title="前の月（ [ キー）">‹</button><div class="ym">' + KQ.ymLabel(ui.ym) + '<small>分</small></div>' +
    '<button data-act="mon" data-n="1" aria-label="次の月" title="次の月（ ] キー）">›</button></div>' + state +
    '<div class="per"><span><b>支払日</b>' + md(KQ.payDate(ui.ym, S)) + '</span><span><b>勤務期間</b>' + mm + '月1日〜' + KQ.lastDay(ui.ym) + '日</span><span><b>所定</b>1日' + KQ.stdHours(ui.ym + "-01", S) + '時間</span></div>' +
    '<div class="sp"></div><div class="q"><input id="q" type="search" placeholder="氏名で絞り込み" value="' + esc(ui.q || "") + '" aria-label="氏名で絞り込み" autocomplete="off"><kbd>/</kbd></div>' +
    '<button class="btn o" data-act="xlsAll" title="この月と年間の帳票を、1つのExcelファイルに出力">Excel一括出力</button></header>';
}
function bannerHtml(){ return ""; }
function monthBar(){ return ""; }
function topHtml(title, sub, right){
  return '<div class="top"><div><h2>' + title + '</h2><div class="sub">' + (sub || "") + '</div></div><div class="row">' + (right || "") + '</div></div>';
}
function periodText(){ return ""; }
function closedChip(){ return ""; }

/* ================= ホーム ================= */
function viewHome(){
  var m = mo(), t = totals(), payN = M.issues.filter(function(x){ return x.tab === "pay"; }).length;
  var s1 = M.hasNippo, s3 = M.closed, none = !M.people.length, s2 = s1 && (s3 || (!payN && !none)), now = !s1 ? 1 : (!s3 ? (payN || none ? 2 : 3) : 0);
  var st = function(n, done, title, text, btn, tab){
    return '<div class="st' + (done ? " done" : "") + (now === n ? " now" : "") + '"><div class="hd"><span class="no">' + (done ? "✓" : n) + '</span><h3>' + title + '</h3><span class="tag">' + (done ? "完了" : (now === n ? "次の作業" : "")) +
      '</span></div><p>' + text + '</p><div><a class="btn' + (now === n ? "" : " o") + '" href="#' + tab + '">' + btn + '</a></div></div>';
  };
  var h = topHtml(KQ.ymLabel(ui.ym) + "分の給与", "", "");
  h += gateHtml() + '<div class="flow">' +
    st(1, s1, "勤怠", s1 ? "日報 " + M.rowN + "件を取り込み済み（" + dt(m.nippo.at) + "）" : "日報アプリから、この月の勤務時間を取り込みます。", s1 ? "勤怠を確認" : "日報を取り込む", "time") +
    st(2, s2, "給与計算", !s1 ? "勤怠を取り込むと、自動で計算します。" : (s3 ? M.people.length + "人分を計算し、締めました。" : (none ? "社員を登録すると、自動で計算します。" : payN ? "要確認が " + payN + "件あります。" : M.people.length + "人分を計算しました。金額を確認して、月を締めます。")), "給与計算を開く", "pay") +
    st(3, s3, "明細・帳票", s3 ? "締め済み（" + dt(m.final.at) + (m.final.by ? "　" + esc(m.final.by) : "") + "）。給与明細を印刷できます。" : "月を締めると、給与明細と帳票の金額が確定します。", "明細・帳票を開く", "slips") + '</div>';
  var nd = njDue();
  if (nd) h += '<div class="warnbox">年次更新：更新が必要な項目が ' + nd + '件あります（料率・税の表など）。<a href="#nenji">年次更新を開く</a></div>';
  var pt = M.prevTotals, dc = function(cur, prev){
    if (!pt) return '<td class="d faint">—</td>';
    var d = cur - prev; return '<td class="d' + (d < 0 ? " minus" : "") + '">' + (d > 0 ? "+" : "") + yen(d) + '</td>';
  };
  h += '<div class="home2"><div class="card"><h3>' + KQ.ymLabel(ui.ym) + '分の合計</h3><table class="sumt"><thead><tr><th></th><th>金額（円）</th><th>前月差</th></tr></thead><tbody>' +
    '<tr><td>支給（' + M.people.length + '人）</td><td class="v">' + yen(t.gross) + '</td>' + dc(t.gross, pt && pt.gross) + '</tr>' +
    '<tr><td>控除</td><td class="v">' + yen(t.ded) + '</td>' + dc(t.ded, pt && pt.ded) + '</tr>' +
    '<tr class="net"><td>差引支給額</td><td class="v">' + yen(t.net) + '</td>' + dc(t.net, pt && pt.net) + '</tr></tbody></table></div>';
  var top = M.issues.slice(0, 8);
  h += '<div class="card"><h3>要確認' + (M.issues.length ? "　" + M.issues.length + "件" : "") + '</h3>';
  if (!M.issues.length) h += '<p class="lead">ありません。</p>';
  else h += '<ul class="todo">' + top.map(function(i){
    return '<li><span class="chip ' + (i.level === "stop" ? "stop" : "warn") + '">' + (i.level === "stop" ? "要対応" : "確認") + '</span><span>' + esc(i.text) +
      '</span><button class="btn o s" data-act="go" data-tab="' + i.tab + '" data-sel="' + esc(i.sel || "") + '">' + esc(i.btn) + '</button></li>';
  }).join("") + '</ul>' + (M.issues.length > top.length ? '<p class="lead" style="margin-top:6px">ほか ' + (M.issues.length - top.length) + '件は、<a href="#pay">給与計算</a>の一覧で「要確認」に絞ると見られます。</p>' : "");
  return h + '</div></div>' + calHtml();
}
/* 年間スケジュール（支払月ごとの定例業務） */
var CAL = { 1: [["源泉徴収票を交付（1/31まで）", "nencho"], ["税の表・扶養の人数を更新", "nenji"]], 3: [["健康保険・介護保険の料率改定", "nenji"]], 4: [["雇用保険の料率改定", "nenji"]],
  6: [["住民税の年度切替", "nenji"], ["労働保険の年度更新（〜7/10）", "todoke"]], 7: [["算定基礎届（7/1〜7/10）", "todoke"]], 9: [["標準報酬月額の改定（9月分〜）", "nenji"]],
  10: [["最低賃金の改定を確認", "nenji"]], 11: [["年末調整の申告書を回収", "nencho"]], 12: [["年末調整", "nencho"], ["来年の税の表を確認", "nenji"]] };
function calHtml(){
  var pd = KQ.payDate(ui.ym, Store.db.settings), cur = Number(pd.slice(5, 7)), h = '<div class="card" style="margin-top:16px"><h3>年間スケジュール<span class="faint" style="font-weight:400;font-size:12px">　支払月ごとの定例業務（' + pd.slice(0, 4) + '年）</span></h3><div class="cal">';
  var bon = {};
  RP.bonusList(Store.db).forEach(function(b){ if (String(b.payDate).slice(0, 4) === pd.slice(0, 4)) { var k = Number(String(b.payDate).slice(5, 7)); (bon[k] = bon[k] || []).push(b); } });
  for (var i = 1; i <= 12; i++) h += '<div class="m' + (i === cur ? " cur" : "") + '"><b>' + i + '月</b>' + (CAL[i] || []).map(function(x){ return '<a href="#' + x[1] + '">' + esc(x[0]) + '</a>'; }).join("") +
    (bon[i] || []).map(function(b){ return '<a href="#bonus">' + esc(b.name || "賞与") + '（' + Number(String(b.payDate).slice(8)) + '日払い）</a>'; }).join("") + '</div>';
  return h + '</div></div>';
}

/* ================= ① 勤怠 ================= */
function importBar(){
  if (M.closed) return "";
  var b = "";
  if (!IN_ARTIFACT && CFG.nippoDbUrl) b += '<button class="btn" data-act="fetchNippo">日報アプリから取り込む</button>';
  b += '<label class="btn' + (b ? " o" : "") + '" tabindex="0">ファイルから取り込む<input type="file" id="nippoFile" accept=".json,application/json" hidden></label>';
  if (Store.db.meta && Store.db.meta.demo) b += '<button class="btn o" data-act="sampleNippo">サンプルの日報を入れる</button>';
  return b;
}
function viewTime(){
  var m = mo(), S = Store.db.settings;
  var h = topHtml("勤怠" + closedChip(), periodText(), monthBar());
  h += '<div class="card noprint"><div class="row" style="justify-content:space-between"><div><h3>' +
    (M.hasNippo ? "日報 " + M.rowN + "件取り込み済み" : "まだ日報を取り込んでいません") + '</h3><p class="lead">' +
    (M.hasNippo ? "取り込んだ日：" + dt(m.nippo.at) + "（" + esc(m.nippo.src || "") + "）。" + (m.nippo.src === "日報アプリ" ? "日報を修正すると、この画面を開いた時に自動で反映されます。" : "日報を修正した時は、取り込み直すと反映されます。") :
      "日報アプリ（おまかせ班長）から、この月の勤務時間を取り込みます。") +
    '<br>時間の修正は、日報の管理画面で行います。</p></div><div class="row">' + importBar() + '</div></div>' + updHtml() + chkHtml() + '</div><div class="gap"></div>';
  var rows = M.people.map(function(p){
    var a = p.att, k = a.kinds, etc = num(k["早出"]) + num(k["深夜"]) + num(k["突発"]);
    var miss = !M.hasNippo ? [] : KQ.missingWeekdays(a, ui.ym, M.until);
    var chips = "";
    if (M.hasNippo && !p.matched) chips += '<span class="chip warn">日報なし</span> ';
    else if (miss.length) chips += '<span class="chip mute">日報のない平日 ' + miss.length + '日</span> ';
    if (a.short && a.short.length) chips += '<span class="chip mute">短い平日 ' + a.short.length + '日</span> ';
    if (num(S.rules.otAlert) > 0 && a.otAll > num(S.rules.otAlert)) chips += '<span class="chip warn">残業 ' + S.rules.otAlert + '時間超</span>';
    return '<tr class="pick' + (ui.sel === p.emp.id ? " sel" : "") + '" data-act="sel" data-id="' + esc(p.emp.id) + '" tabindex="0"><td class="nm">' + esc(p.emp.name) + '</td><td>' + cnt(a.days) +
      '</td><td>' + hrs(a.wdNet) + '</td><td>' + hrs(a.ot) + '</td><td>' + hrs(a.hdNet) + '</td><td>' + hrs(a.ido + etc) + '</td><td>' + cnt(a.offDays) + '</td><td class="l">' + chips + '</td></tr>';
  }).join("");
  h += '<div class="split wide-left"><div><div class="tw"><table class="t"><thead><tr><th>氏名</th><th>出勤(日)</th><th>平日</th><th>残業</th><th>休日</th><th>移動ほか</th><th>休み(日)</th><th class="l"></th></tr></thead><tbody>' +
    (rows || '<tr><td colspan="8" class="l muted">社員がいません</td></tr>') + '</tbody></table></div><details class="help noprint"><summary>この表について</summary><p>単位は時間です。「移動ほか」は、移動・早出・深夜・突発の合計です。氏名を選ぶと、右に日ごとの内容が出ます。区分ごとの時間は「明細・帳票」の「時間の一覧」で確認できます。</p></details>';
  if (M.unmatched.length) {
    var mine = M.closed ? [] : M.unmatched.filter(isMine);
    h += '<div class="gap"></div><div class="card"><div class="row" style="justify-content:space-between"><h3>未登録の氏名（' + M.unmatched.length + '人）</h3>' +
      (mine.length > 1 ? '<button class="btn o s" data-act="addAllFromNippo">自社の ' + mine.length + '人をまとめて社員に追加</button>' : "") +
      '</div><p class="lead">日報にあって、社員に登録されていない氏名です。協力会社や応援の方であれば、そのままで構いません。</p><div class="gap" style="height:8px"></div><div class="tw"><table class="t"><thead><tr><th>氏名</th><th class="l">区分</th><th>出勤(日)</th><th>時間の合計</th><th></th></tr></thead><tbody>' +
      M.unmatched.map(function(u){
        return '<tr><td class="nm">' + esc(u.n) + '</td><td class="l">' + esc(u.k || "応援（名簿にない人）") + (u.shozoku ? "・" + esc(u.shozoku) : "") + '</td><td>' + cnt(u.days) + '</td><td>' + hrs(u.total) + '</td><td>' +
          (M.closed ? "" : '<button class="btn o s" data-act="addFromNippo" data-name="' + esc(u.n) + '">社員に追加</button>') + '</td></tr>';
      }).join("") + '</tbody></table></div></div>';
  }
  h += '</div><div class="pane">' + timePane() + '</div></div>';
  return h;
}
function timePane(){
  var p = ui.sel && person(ui.sel);
  if (!p) return '<div class="hint">左の一覧から氏名を選ぶと、日ごとの勤務時間が表示されます。</div>';
  var a = p.att, k = a.kinds, S = Store.db.settings, std = KQ.stdHours(ui.ym + "-01", S);
  var kv = function(l, v){ return '<div><div class="l">' + l + '</div><div class="v">' + v + '</div></div>'; };
  var h = '<h3>' + esc(p.emp.name) + '<span class="muted" style="font-size:13px;font-weight:400">　' + KQ.ymLabel(ui.ym) + '</span></h3><div class="kv">' +
    kv("出勤", cu(a.days, "日")) + kv("平日（実働）", hrs(a.wdNet)) + kv("残業", hrs(a.ot)) + kv("休日", hrs(a.hdNet)) +
    kv("移動", hrs(a.ido)) + kv("早出", hrs(k["早出"])) + kv("深夜", hrs(k["深夜"])) + kv("突発", hrs(k["突発"])) +
    kv("遅刻・早退", hrs(a.late + a.early)) + kv("職長手当", cu(a.allow, "人")) + kv("監督／指揮者", cnt(a.kanN) + "／" + cnt(a.shikiN)) + kv("出張／夜勤", cnt(a.tripD) + "／" + cnt(a.nightD)) +
    kv("日祝出勤", cu(a.redD, "回")) + kv("人工（÷" + std + "）", (Math.round((a.wdNet + a.hdNet) / std * 100) / 100).toFixed(2)) +
    kv("有給", cu(a.paidDays, "日")) + kv("欠勤", cu(a.absentDays, "日")) + '</div>';
  var miss = !M.hasNippo ? [] : KQ.missingWeekdays(a, ui.ym, M.until);
  if (a.short && a.short.length) h += '<div class="warnbox">時間が短い平日（遅刻・早退・休みの印なし）：' + a.short.map(function(x){ return Number(x.d.slice(8)) + "日 " + hrs(x.h) + "時間"; }).join("・") + '。給与から引く時は、日報の管理画面で遅刻・早退を入れてください。</div>';
  if (miss.length) h += '<div class="warnbox">日報のない平日：' + miss.map(function(d){ return Number(d.slice(8)) + "日"; }).join("・") + '</div>';
  var all = a.rows.concat(a.offRows).sort(function(x, y){ return String(x.d).localeCompare(String(y.d)); });
  if (!all.length) return h + '<div class="hint">この月の日報は、ありません。</div>';
  h += '<table class="days"><tbody>' + all.map(function(r){
    var red = KQ.redDayOf(r.d), parts;
    if (r.off) parts = '<b>' + esc(r.offReason || "休み") + '</b>';
    else {
      parts = KQ.PAPER_KINDS.filter(function(x){ return r.h && r.h[x]; }).map(function(x){ return esc(x) + " " + num(r.h[x]).toFixed(1); });
      if (r.late) parts.push("遅刻 −" + num(r.late).toFixed(1));
      if (r.early) parts.push("早退 −" + num(r.early).toFixed(1));
      if (r.s) parts.push("出張"); if (r.y) parts.push("夜勤");
      parts = parts.join("／") || "—";
    }
    var lead = KQ.isKsRow(r) ? [r.kan ? "監督 " + r.kan : "", KQ.ksList(r.shiki).length ? "指揮者 " + KQ.ksList(r.shiki).join("・") : ""].filter(Boolean).join("／") : (r.f ? "職長 " + r.f : "");
    return '<tr><td class="' + (red ? "red" : "") + '">' + KQ.dLabel(r.d) + (red && red !== "日曜" ? '<div class="sub">' + esc(red) + '</div>' : "") + '</td><td>' + parts +
      '<div class="sub">' + esc([r.no, r.j].filter(Boolean).join(" ")) + (lead ? "　" + esc(lead) : "") + '</div></td></tr>';
  }).join("") + '</tbody></table>';
  return h;
}

/* ================= ② 給与計算 ================= */
var TYPE_LABEL = { daily: "日給", monthly: "月給", hourly: "時給" };
function bigDiff(cur, prev){ var d = cur - prev; return Math.abs(d) >= 30000 && Math.abs(d) >= Math.abs(prev) * 0.2; }
function viewPay(){
  var t = totals(), stop = M.issues.filter(function(i){ return i.level === "stop"; }).length;
  var right = M.closed ? '<button class="btn o noprint" data-act="reopen">締めを解除</button>' :
    '<button class="btn noprint" data-act="close"' + (stop ? " disabled" : "") + '>この月を締める</button>';
  var h = topHtml("給与計算", "", right), mode = ui.payMode === "cmp" ? "cmp" : "list";
  if (!M.hasNippo) h += '<div class="warnbox">日報が未取込のため、時間は 0 で計算しています。先に <a href="#time">勤怠</a> で取り込んでください。</div>';
  h += '<div class="tabs noprint" role="tablist"><button role="tab" aria-selected="' + (mode === "list") + '" class="' + (mode === "list" ? "on" : "") + '" data-act="payMode" data-k="list">計算</button><button role="tab" aria-selected="' + (mode === "cmp") + '" class="' + (mode === "cmp" ? "on" : "") + '" data-act="payMode" data-k="cmp">他ソフトと照合</button></div>';
  if (mode === "cmp") return h + viewCmp();
  var isEd = function(s){ return s.pay.concat(s.ded).some(function(l){ return l.edited; }); };
  var f = ui.payFilter || "all", nW = M.people.filter(function(p){ return p.slip.warn.length; }).length, nE = M.people.filter(function(p){ return isEd(p.slip); }).length;
  var list = M.people.filter(function(p){ return f === "warn" ? p.slip.warn.length : (f === "edit" ? isEd(p.slip) : true); });
  var seg = function(k, label){ return '<button class="' + (f === k ? "on" : "") + '" data-act="payFilter" data-k="' + k + '" aria-pressed="' + (f === k) + '">' + label + '</button>'; };
  var rows = list.map(function(p){
    var s = p.slip, n = s.warn.length, pv = M.prev && M.prev[p.emp.id], d = pv ? s.net - num(pv.net) : null, big = pv && bigDiff(s.net, num(pv.net));
    return '<tr class="pick' + (ui.sel === p.emp.id ? " sel" : "") + '" data-act="sel" data-id="' + esc(p.emp.id) + '" tabindex="0"><td class="nm">' + esc(p.emp.name) + '<small>' + (TYPE_LABEL[s.payType] || "") + '</small></td><td>' + yen(s.gross) +
      '</td><td>' + yen(s.dedTotal) + '</td><td><b>' + yen(s.net) + '</b></td><td>' + (d == null ? '<span class="faint">—</span>' : '<span class="' + (d < 0 ? "dn" : "up") + '">' + (d > 0 ? "+" : "") + yen(d) + '</span>') +
      '</td><td class="l">' + (n ? '<span class="chip warn">要確認 ' + n + '</span> ' : "") + (big ? '<span class="chip warn" title="差引支給額が、前月から2割以上（3万円以上）変わっています">前月差大</span> ' : "") + (isEd(s) ? '<span class="chip mute">手修正</span>' : "") + '</td></tr>';
  }).join("");
  h += '<div class="split wide-left"><div><div class="listbar noprint"><div class="seg" role="group" aria-label="表示する人">' + seg("all", "すべて " + M.people.length) + seg("warn", "要確認 " + nW) + seg("edit", "手修正 " + nE) + '</div><span class="sp"></span><span>単位：円</span></div>' +
    '<div class="tw"><table class="t"><thead><tr><th>氏名</th><th>支給</th><th>控除</th><th>差引支給額</th><th>前月差</th><th class="l">状態</th></tr></thead><tbody>' +
    (rows || '<tr><td colspan="6" class="l muted">' + (M.people.length ? "該当する人はいません" : "社員が登録されていません") + '</td></tr>') + '</tbody><tfoot><tr><td>合計（' + M.people.length + '人）</td><td>' + yen(t.gross) + '</td><td>' + yen(t.ded) + '</td><td>' + yen(t.net) +
    '</td><td>' + (M.prevTotals ? (t.net - M.prevTotals.net > 0 ? "+" : "") + yen(t.net - M.prevTotals.net) : "") + '</td><td></td></tr></tfoot></table></div>' + auditHtml() + '</div><div class="pane">' + payPane() + '</div></div>';
  return h;
}
function lineHtml(l, canEdit, attr){
  var editing = ui.edit === l.id, key = l.id === "s_tax" ? "tax" : "items." + l.id;
  var a = editing ? '<input type="number" id="ed_' + esc(l.id) + '" value="' + l.amount + '" data-' + (attr || "man") + '="' + key + '" data-t="num" aria-label="' + esc(l.name) + 'の金額">' :
    '<span class="a' + (l.amount < 0 ? " minus" : "") + '">' + yen(l.amount) + '</span>';
  var btn = !canEdit || l.lock ? "" : (l.edited ? '<button class="btn o s" data-act="resetLine" data-id="' + esc(l.id) + '">自動に戻す</button>' :
    (editing ? "" : '<button class="btn o s" data-act="editLine" data-id="' + esc(l.id) + '">修正</button>'));
  return '<div class="ln"><span class="n">' + esc(l.name) + (l.edited ? ' <span class="ed">手修正（自動は ' + yen(l.auto) + ' 円）</span>' : "") + '</span>' + a + '<span>' + btn + '</span>' +
    (l.note ? '<span class="why">' + esc(l.note) + '</span>' : "") + '</div>';
}
function payPane(){
  var p = ui.sel && person(ui.sel);
  if (!p) return '<div class="hint">左の一覧から氏名を選ぶと、計算の内訳が表示されます。</div>';
  var s = p.slip, can = !M.closed, man = (mo() && mo().manual && mo().manual[p.emp.id]) || {}, S = Store.db.settings;
  var h = '<h3>' + esc(p.emp.name) + '<span class="muted" style="font-size:13px;font-weight:400">　' + (TYPE_LABEL[s.payType] || "") + '・' + esc(s.unitNote) + '</span></h3>';
  if (s.warn.length) h += '<div class="warnbox"><ul>' + s.warn.map(function(w){ return '<li>' + esc(w) + '</li>'; }).join("") + '</ul></div>';
  if (s.plans && s.plans.length) h += '<p class="lead" style="margin:6px 0 0">予約の適用：' + esc(s.plans.join("／")) + '</p>';
  h += '<div class="sec">支給</div><div class="lines">' + s.pay.map(function(l){ return lineHtml(l, can); }).join("") + '</div>' +
    '<div class="sum"><span>支給の合計</span><span>' + yen(s.gross) + '</span></div>';
  h += '<div class="sec">控除</div><div class="lines">' + (s.ded.map(function(l){ return lineHtml(l, can); }).join("") || '<div class="ln"><span class="muted">ありません</span></div>') + '</div>' +
    '<div class="sum"><span>控除の合計</span><span>' + yen(s.dedTotal) + '</span></div>';
  h += '<div class="sum net"><span>手取り（差引支給額）</span><span>' + yen(s.net) + ' 円</span></div>';
  if (can) {
    var mi = function(id){ return man.items && man.items[id] != null ? man.items[id] : ""; };
    h += '<div class="sec">この月だけの入力</div><div class="form">';
    S.payItems.filter(function(i){ return i.on !== false && i.type === "manual"; }).forEach(function(i){
      h += '<div class="fld"><label for="mi_' + esc(i.id) + '">' + esc(i.name) + '（円）</label><input id="mi_' + esc(i.id) + '" type="number" value="' + esc(mi(i.id)) + '" data-man="items.' + esc(i.id) + '" data-t="num"></div>';
    });
    h += '<div class="fld"><label for="mi_yukyu">有給の日数（日報の「有給」は ' + num(p.att.paidDays) + '日）</label><input id="mi_yukyu" type="number" step="0.5" value="' + esc(man.yukyu != null ? man.yukyu : "") + '" placeholder="' + num(p.att.paidDays) + '" data-man="yukyu" data-t="num"><div class="h">日報と違う場合だけ入力します</div></div>' +
      '<div class="fld"><label for="mi_memo">明細に記載するメモ</label><input id="mi_memo" type="text" value="' + esc(man.memo || "") + '" data-man="memo"></div></div>';
  }
  return h;
}

/* ================= ③ 明細・帳票 ================= */
function slipHtml(p){
  var s = p.slip, a = s.att, S = Store.db.settings;
  var grid = function(side, lines, totalLabel, total){
    var cells = lines.map(function(l){ return [l.name, yen(l.amount)]; }), per = 6, out = "", i, j;
    if (!cells.length) cells.push(["", ""]);
    var rowsN = Math.ceil(cells.length / per);
    for (i = 0; i < rowsN; i++) {
      var hd = "", vl = "";
      for (j = 0; j < per; j++) {
        var c = cells[i * per + j];
        hd += '<th>' + (c ? esc(c[0]) : "") + '</th>';
        vl += '<td>' + (c ? c[1] : "") + '</td>';
      }
      out += '<tr>' + (i === 0 ? '<th class="side" rowspan="' + rowsN * 2 + '">' + side + '</th>' : "") + hd + '</tr><tr>' + vl + '</tr>';
    }
    return '<table><tbody>' + out + '</tbody></table>';
  };
  var f1 = function(v){ v = num(v); return v ? (Math.round(v * 10) / 10).toFixed(1) : ""; };
  var kin = [["出勤日数", a.days || ""], ["平日(時間)", f1(a.wdNet)], ["残業", f1(a.ot)], ["休日", f1(a.hdNet)], ["移動", f1(a.ido)], ["早出", f1(a.hayade)],
    ["深夜", f1(a.shinya)], ["突発", f1(a.toppatsu)], ["遅刻・早退", f1(num(a.late) + num(a.early))], ["有給(日)", a.paidDays || ""], ["欠勤(日)", a.absentDays || ""], ["職長(人)", f1(a.allow)]];
  var kt = '<table><tbody>';
  for (var i = 0; i < 2; i++) {
    kt += '<tr>' + (i === 0 ? '<th class="side" rowspan="4">勤怠</th>' : "") + kin.slice(i * 6, i * 6 + 6).map(function(c){ return '<th>' + c[0] + '</th>'; }).join("") + '</tr><tr>' +
      kin.slice(i * 6, i * 6 + 6).map(function(c){ return '<td>' + c[1] + '</td>'; }).join("") + '</tr>';
  }
  kt += '</tbody></table>';
  return '<div class="slip"><div class="hd"><h4>給与明細　' + KQ.ymLabel(s.ym) + '分</h4><div class="who">' + (s.no ? '<small>No.' + esc(s.no) + '</small>' : "") + esc(s.name) + ' 様</div></div>' +
    '<div class="meta"><span>' + esc(S.company.name || "") + '</span><span>支払日　' + jdate(s.payDate) + '</span></div>' + kt +
    grid("支給", s.pay, "支給合計", s.gross) + grid("控除", s.ded, "控除合計", s.dedTotal) +
    '<div class="tot"><div><div class="l">総支給額</div><div class="v">' + yen(s.gross) + '</div></div><div><div class="l">控除合計</div><div class="v">' + yen(s.dedTotal) +
    '</div></div><div><div class="l">差引支給額</div><div class="v">' + yen(s.net) + '</div></div></div>' + (s.memo ? '<div class="memo">' + esc(s.memo) + '</div>' : "") + '</div>';
}
function aoaTable(head, body, foot){
  return '<div class="tw"><table class="t"><thead><tr>' + head.map(function(c, i){ return '<th' + (i === 1 ? ' class="l"' : "") + '>' + esc(c) + '</th>'; }).join("") + '</tr></thead><tbody>' +
    body.map(function(r){ return '<tr>' + r.map(function(c, i){ return '<td' + (i === 1 ? ' class="l nm"' : "") + (c === 0 || c === "" ? ' class="z"' : "") + '>' + (typeof c === "number" && i > 1 ? (Number.isInteger(c) && Math.abs(c) >= 1000 ? yen(c) : c) : esc(c)) + '</td>'; }).join("") + '</tr>'; }).join("") +
    '</tbody>' + (foot ? '<tfoot><tr>' + foot.map(function(c, i){ return '<td' + (i === 1 ? ' class="l"' : "") + '>' + (typeof c === "number" ? yen(c) : esc(c)) + '</td>'; }).join("") + '</tr></tfoot>' : "") + '</table></div>';
}
function viewSlips(){
  var h = topHtml("明細・帳票" + closedChip(), periodText(), monthBar());
  if (!M.closed) h += '<div class="warnbox noprint">未締めのため、金額は確定していません。確定するには <a href="#pay">「給与計算」</a> で月を締めます。</div>';
  var tabs = [["slip", "給与明細"], ["list", "支給・控除の一覧表"], ["time", "時間の一覧"], ["book", "出勤簿"], ["cash", "手取りの一覧"]];
  h += '<div class="tabs noprint" role="tablist">' + tabs.map(function(t){ return '<button role="tab" aria-selected="' + (ui.slipTab === t[0]) + '" class="' + (ui.slipTab === t[0] ? "on" : "") + '" data-act="slipTab" data-k="' + t[0] + '">' + t[1] + '</button>'; }).join("") + '</div>';
  if (!M.people.length) return h + '<p class="muted">社員がいません。</p>';
  var ck = ui.checked || {}, sel = M.people.filter(function(p){ return ck[p.emp.id] !== false; });
  var pickBtns = '<button class="btn o" data-act="checkAll" data-v="1">全員を選択</button><button class="btn o" data-act="checkAll" data-v="0">選択を解除</button>';
  var xl = function(act, csv){ return '<button class="btn" data-act="' + act + '">Excel出力</button>' + (csv ? '<button class="btn o" data-act="' + csv + '">CSV出力</button>' : "") + '<button class="btn o" data-act="print">印刷</button>'; };
  if (ui.slipTab === "slip") {
    h += '<div class="row noprint" style="margin-bottom:14px"><button class="btn" data-act="print">' + sel.length + '人分を印刷</button>' + pickBtns + '<span class="lead">A4に2人分ずつ</span></div>' +
      pickChips() + '<div class="slips">' + sel.map(slipHtml).join("") + '</div>';
  } else if (ui.slipTab === "list") {
    var T = KQ.payTable(M.people.map(function(p){ return p.slip; }));
    h += '<div class="row noprint" style="margin-bottom:14px">' + xl("xlsPay", "csvPay") + '</div>' + aoaTable(T.head, T.body, T.total);
  } else if (ui.slipTab === "time") {
    var A = KQ.timeTable(M.people, Store.db.settings, ui.ym);
    h += '<div class="row noprint" style="margin-bottom:14px">' + xl("xlsTime", "csvTime") + '<span class="lead">日報の管理画面の Excel「全員1行ずつ」と同じ並びです。ミロクに入れる時間は、ここを見ます。</span></div>' + aoaTable(A[0], A.slice(1));
  } else if (ui.slipTab === "book") {
    h += '<div class="row noprint" style="margin-bottom:14px"><button class="btn" data-act="print">' + sel.length + '人分を印刷</button>' + pickBtns + '<button class="btn o" data-act="xlsBook">Excel出力</button><span class="lead">1人1枚。出勤簿は、法律で作って残す帳簿です。</span></div>' +
      pickChips() + '<div class="books">' + sel.map(bookHtml).join("") + '</div>';
  } else {
    h += '<div class="row noprint" style="margin-bottom:14px">' + xl("xlsCash") + '<span class="lead">振込の時は「差引支給額」を使います。現金で渡す時は、お札と硬貨の枚数が分かります。</span></div>' + sheetHtml(RP.sheetKinshu(M));
  }
  return h;
}

/* ================= Excel・表の共通の部品 ================= */
function cv(c){ return c && typeof c === "object" ? c.v : c; }
function cs(c){ return c && typeof c === "object" ? c.s : ""; }
/* Excel のシートと同じ内容を、そのまま画面の表にする（画面と Excel の数字がずれないように） */
function sheetHtml(sh, leftCols){
  leftCols = leftCols == null ? 2 : leftCols;
  var head = sh.head == null ? 1 : sh.head, out = "", lc = leftCols, maxc = sh.rows.reduce(function(a, r){ return Math.max(a, r.length); }, 1);
  sh.rows.forEach(function(r, ri){
    if (!r.length) { out += '<tr class="sp"><td colspan="' + maxc + '"></td></tr>'; return; }
    if (cs(r[0]) === "title" || r.length === 1 && ri >= head) { out += '<tr class="ttl"><td colspan="' + maxc + '">' + esc(cv(r[0])) + '</td></tr>'; return; }
    var isHead = ri < head || cs(r[0]) === "head";
    /* 合計の行＝半分より多くが合計のマス。1マスだけ合計の時は、そのマスだけ太字にする */
    var isTot = r.filter(function(c){ return cs(c) === "total"; }).length > r.length / 2;
    if (isHead && ri >= head) lc = 1;      /* 表の中の、2つ目の表（左にそろえるのは1列目だけ） */
    out += '<tr' + (isTot ? ' class="tot"' : "") + '>' + r.map(function(c, i){
      var v = cv(c), s = cs(c), txt = v == null ? "" : (typeof v === "number" ? (s === "num1" ? v.toFixed(1) : (Math.round(v) === v ? yen(v) : String(v))) : esc(v));
      var cl = (i < lc || typeof v !== "number" ? "l" : "") + (!isTot && s === "total" ? " b" : "");
      return isHead ? '<th' + (i < lc ? ' class="l"' : "") + '>' + txt + '</th>' : '<td' + (cl ? ' class="' + cl.trim() + '"' : "") + '>' + txt + '</td>';
    }).join("") + '</tr>';
  });
  return '<div class="tw"><table class="t sheet"><tbody>' + out + '</tbody></table></div>';
}
function saveXlsx(name, sheets){
  var bytes;
  try { bytes = window.KQ_XLSX.build(sheets); } catch (e) { toast("Excel のファイルを作れませんでした"); return; }
  saveFile(name, bytes);
}
/* 年間集計に要る月を、先に読んでおく（本番では、月ごとに Firebase から読むため） */
function payYearOf(ym){ return Number(KQ.payDate(ym, Store.db.settings).slice(0, 4)); }
/* 36協定の1年：今見ている月が入っている1年（4月始まりなら、1月は前の年の4月〜） */
function otYearOf(ym){ var st = num(Store.db.settings.rules.ot36Start) || 4, y = Number(ym.slice(0, 4)); return Number(ym.slice(5)) >= st ? y : y - 1; }
function loadYear(year){
  var S = Store.db.settings, oy = ui.otYear || otYearOf(ui.ym), list = RP.payYearMonths(year, S).concat(RP.otYearMonths(oy, S.rules.ot36Start));
  return Store.loadMonths(list).then(function(){
    Y = { year: year, L: RP.yearLedger(Store.db, year), W: RP.otWatch(Store.db, RP.otYearMonths(oy, S.rules.ot36Start)) };
    return Y;
  });
}
function xlsAll(){
  toast("Excel のファイルを作っています…");
  loadYear(payYearOf(ui.ym)).then(function(y){
    var base = RP.allSheets(Store.db, ui.ym, M, y.L, y.W);
    return extraSheets(y.year, y.L).then(function(more){ saveXlsx("おまかせ給与_" + ui.ym + ".xlsx", base.concat(more)); });
  }).catch(function(){ toast("1年分のデータを読み込めませんでした"); });
}

/* ================= ③ の中：出勤簿 ================= */
function bookHtml(p){
  var bk = RP.attBook(p.att, ui.ym), t = bk.total, f = function(v){ v = num(v); return v ? (Math.round(v * 10) / 10).toFixed(1) : ""; };
  var rows = bk.days.map(function(d){
    return '<tr class="' + (d.red ? "red" : (d.sat ? "sat" : "")) + '"><td>' + d.day + '</td><td>' + d.wd + (d.red && d.red !== "日曜" ? "・祝" : "") + '</td><td>' + f(d.hWd) + '</td><td>' + f(d.hOt) + '</td><td>' + f(d.hHd) + '</td><td>' + f(d.hIdo) +
      '</td><td>' + f(d.hayade) + '</td><td>' + f(d.shinya) + '</td><td>' + f(d.toppatsu) + '</td><td>' + f(d.late + d.early) + '</td><td>' + esc(d.off) + '</td><td class="l">' + esc([d.jobs, d.lead ? "（" + d.lead + "）" : "", d.mark].filter(Boolean).join(" ")) + '</td></tr>';
  }).join("");
  return '<div class="book"><div class="hd"><h4>出勤簿　' + KQ.ymLabel(ui.ym) + '</h4><div class="who">' + (p.emp.no ? '<small>No.' + esc(p.emp.no) + '</small>' : "") + esc(p.emp.name) + '</div></div>' +
    '<div class="meta"><span>' + esc(Store.db.settings.company.name || "") + (p.emp.dept ? "　" + esc(p.emp.dept) : "") + '</span><span>出勤 ' + t.days + '日　休み ' + t.off + '日</span></div>' +
    '<table><thead><tr><th>日</th><th>曜</th><th>平日</th><th>残業</th><th>休日</th><th>移動</th><th>早出</th><th>深夜</th><th>突発</th><th>遅刻早退</th><th>休み</th><th class="l">工事（職長）</th></tr></thead><tbody>' + rows +
    '</tbody><tfoot><tr><td colspan="2">合計</td><td>' + f(t.wd) + '</td><td>' + f(t.ot) + '</td><td>' + f(t.hd) + '</td><td>' + f(t.ido) + '</td><td>' + f(t.hayade) + '</td><td>' + f(t.shinya) + '</td><td>' + f(t.toppatsu) + '</td><td>' + f(t.late + t.early) + '</td><td></td><td></td></tr></tfoot></table>' +
    '<div class="memo">時間は、日報アプリ（おまかせ班長）の記録です。始まり・終わりの時刻は日報にないので、出ません。</div></div>';
}
function pickChips(){
  var ck = ui.checked || {};
  return '<div class="row noprint" style="margin-bottom:16px">' + M.people.map(function(p){
    return '<label class="chip ' + (ck[p.emp.id] !== false ? "ok" : "mute") + '" style="cursor:pointer;padding:4px 12px;font-size:13px"><input type="checkbox" data-chk="' + esc(p.emp.id) + '"' + (ck[p.emp.id] !== false ? " checked" : "") + ' style="margin-right:6px">' + esc(p.emp.name) + '</label>';
  }).join("") + '</div>';
}

/* ================= 賞与 ================= */
function curBonus(){ var b = Store.db.bonuses || {}; return ui.bonus && b[ui.bonus] ? b[ui.bonus] : null; }
function saveBonus(b){ return Store.set(["bonuses", b.id], JSON.parse(JSON.stringify(b))); }
function bonusPrevYm(b){ return RP.workYmOfPay(KQ.ymAdd(String(b.payDate).slice(0, 7), -1), Store.db.settings); }
function viewBonus(){
  var list = RP.bonusList(Store.db), b = curBonus();
  if (!b && list.length) { b = list[list.length - 1]; ui.bonus = b.id; }
  var h = topHtml("賞与", "", '<button class="btn noprint" data-act="newBonus">賞与を追加</button>');
  if (!b) return h + '<div class="card"><h3>賞与は、まだありません</h3><p class="lead">「賞与を追加」で、支払日と1人ずつの金額を入力します。所得税は、前月の給与と扶養人数から自動で計算します。</p></div>';
  var w = bonusPrevYm(b);
  if (w && !Store.has(w)) { Store.loadMonth(w).then(render); return h + '<p class="muted">読み込み中…</p>'; }
  var run = RP.bonusRun(Store.db, b), closed = run.closed, tot = { g: 0, d: 0, n: 0 };
  h += '<div class="tabs noprint" role="tablist">' + list.map(function(x){ return '<button role="tab" aria-selected="' + (x.id === b.id) + '" class="' + (x.id === b.id ? "on" : "") + '" data-act="pickBonus" data-id="' + esc(x.id) + '">' + esc(x.name || "賞与") + '（' + esc(x.payDate) + '）</button>'; }).join("") + '</div>';
  h += '<div class="card noprint"><div class="form"><div class="fld"><label for="bn_name">名前</label><input id="bn_name" type="text" value="' + esc(b.name || "") + '" data-bon="name"' + (closed ? " disabled" : "") + '></div>' +
    '<div class="fld"><label for="bn_date">支払日</label><input id="bn_date" type="date" value="' + esc(b.payDate) + '" data-bon="payDate"' + (closed ? " disabled" : "") + '><div class="h">保険の率と税金の表は、支払日で決まります。</div></div></div>' +
    '<div class="row" style="margin-top:12px">' + (closed ? '<span class="chip ok">締め済み</span><button class="btn o" data-act="reopenBonus">締めを解除</button>' : '<button class="btn" data-act="closeBonus">この賞与を締める</button><button class="btn o" data-act="delBonus">この賞与を削除</button>') +
    '<button class="btn o" data-act="bonusSlips">' + (ui.bonusSlips ? "入力に戻る" : "賞与明細を印刷") + '</button><button class="btn o" data-act="xlsBonus">Excel出力</button></div></div><div class="gap"></div>';
  if (ui.bonusSlips) {
    var paid = run.people.filter(function(p){ return num(p.slip.gross) > 0; });
    return h + '<div class="row noprint" style="margin-bottom:14px"><button class="btn" data-act="print">' + paid.length + '人分を印刷</button></div><div class="slips">' + paid.map(function(p){ return bonusSlipHtml(b, p.slip); }).join("") + '</div>';
  }
  var rows = run.people.map(function(p){
    var s = p.slip, row = p.row || {}, sh = num(s.shahoTotal);
    tot.g += num(s.gross); tot.d += num(s.dedTotal); tot.n += num(s.net);
    return '<tr class="pick' + (ui.sel === p.emp.id ? " sel" : "") + '" data-act="sel" data-id="' + esc(p.emp.id) + '"><td class="nm">' + esc(p.emp.name) + '</td><td>' +
      (closed ? yen(s.gross) : '<input type="number" class="cellin" value="' + esc(row.amount != null ? row.amount : "") + '" data-brow="' + esc(p.emp.id) + '" data-k="amount" aria-label="' + esc(p.emp.name) + 'の賞与">') + '</td><td>' +
      (closed ? (s.prev == null ? "—" : yen(s.prev)) : '<input type="number" class="cellin" value="' + esc(row.prev != null ? row.prev : "") + '" placeholder="' + (p.prevAuto == null ? "分からない" : yen(p.prevAuto)) + '" data-brow="' + esc(p.emp.id) + '" data-k="prev" aria-label="' + esc(p.emp.name) + 'の前の月の給与">') +
      '</td><td>' + yen(sh) + '</td><td>' + yen(s.tax) + '</td><td><b>' + yen(s.net) + '</b></td><td class="l">' + (num(s.gross) > 0 && s.warn.length ? '<span class="chip warn">要確認 ' + s.warn.length + '</span>' : "") + '</td></tr>';
  }).join("");
  h += '<div class="split wide-left"><div><div class="tw"><table class="t"><thead><tr><th>氏名</th><th>賞与（円）</th><th>前月の給与<br>（社保控除後）</th><th>保険</th><th>所得税</th><th>手取り</th><th class="l"></th></tr></thead><tbody>' +
    (rows || '<tr><td colspan="7" class="l muted">社員がいません</td></tr>') + '</tbody><tfoot><tr><td>合計</td><td>' + yen(tot.g) + '</td><td></td><td colspan="2">' + yen(tot.d) + '</td><td>' + yen(tot.n) + '</td><td></td></tr></tfoot></table></div>' +
    '<details class="help noprint"><summary>この表について</summary><p>「前月の給与」は、前月に支払った給与（社会保険料を引いた後）から自動で入ります（薄い文字）。違う場合だけ入力します。氏名を選ぶと、右に計算の内訳が出ます。</p></details></div><div class="pane">' + bonusPane(run, closed) + '</div></div>';
  return h;
}
function bonusPane(run, closed){
  var p = ui.sel && run.people.filter(function(x){ return x.emp.id === ui.sel; })[0];
  if (!p) return '<div class="hint">左の表で名前を押すと、賞与の計算の内容が出ます。</div>';
  var s = p.slip, h = '<h3>' + esc(p.emp.name) + '</h3>';
  if (!num(s.gross)) return h + '<div class="hint">賞与の金額を入れると、計算します。</div>';
  if (s.warn.length) h += '<div class="warnbox"><ul>' + s.warn.map(function(w){ return '<li>' + esc(w) + '</li>'; }).join("") + '</ul></div>';
  h += '<div class="sec">支給</div><div class="lines"><div class="ln"><span class="n">賞与</span><span class="a">' + yen(s.gross) + ' 円</span><span></span></div></div>' +
    '<div class="sec">控除</div><div class="lines">' + (s.ded.map(function(l){ return lineHtml(l, !closed, "bman"); }).join("") || '<div class="ln"><span class="muted">ありません</span></div>') + '</div>' +
    '<div class="sum"><span>控除の合計</span><span>' + yen(s.dedTotal) + '</span></div><div class="sum net"><span>手取り（差引支給額）</span><span>' + yen(s.net) + ' 円</span></div>';
  return h;
}
function bonusSlipHtml(b, s){
  var grid = function(side, lines){
    var cells = lines.map(function(l){ return [l.name, yen(l.amount)]; }), hd = "", vl = "";
    for (var j = 0; j < 6; j++) { hd += '<th>' + (cells[j] ? esc(cells[j][0]) : "") + '</th>'; vl += '<td>' + (cells[j] ? cells[j][1] : "") + '</td>'; }
    return '<table><tbody><tr><th class="side" rowspan="2">' + side + '</th>' + hd + '</tr><tr>' + vl + '</tr></tbody></table>';
  };
  return '<div class="slip"><div class="hd"><h4>賞与明細　' + esc(b.name || "賞与") + '</h4><div class="who">' + (s.no ? '<small>No.' + esc(s.no) + '</small>' : "") + esc(s.name) + ' 様</div></div>' +
    '<div class="meta"><span>' + esc(Store.db.settings.company.name || "") + '</span><span>支払日　' + jdate(s.payDate || b.payDate) + '</span></div>' + grid("支給", s.pay) + grid("控除", s.ded) +
    '<div class="tot"><div><div class="l">総支給額</div><div class="v">' + yen(s.gross) + '</div></div><div><div class="l">控除合計</div><div class="v">' + yen(s.dedTotal) + '</div></div><div><div class="l">差引支給額</div><div class="v">' + yen(s.net) + '</div></div></div></div>';
}

/* ================= 年間集計 ================= */
function viewYear(){
  var year = ui.year || payYearOf(ui.ym);
  var bar = '<div class="yr noprint"><button data-act="year" data-n="-1" aria-label="前の年">‹</button><div class="ym">' + year + '年</div><button data-act="year" data-n="1" aria-label="次の年">›</button></div>';
  var h = topHtml("年間集計", "支払日が " + year + "年の給与・賞与", bar + '<button class="btn noprint" data-act="xlsYear">この年をExcel出力</button>');
  if (!Y || Y.year !== year) {
    if (!ui.yearLoading) { ui.yearLoading = true; ui.year = year; loadYear(year).then(function(){ ui.yearLoading = false; render(); }).catch(function(){ ui.yearLoading = false; toast("読み込めませんでした"); }); }
    return h + '<p class="muted">読み込み中…</p>';
  }
  var L = Y.L, tabs = [["sum", "年間合計"], ["ledger", "賃金台帳"], ["remit", "納付（税・社会保険料）"], ["ot", "残業（36協定）"]];
  h += '<div class="tabs noprint" role="tablist">' + tabs.map(function(t){ return '<button role="tab" aria-selected="' + (ui.yearTab === t[0]) + '" class="' + (ui.yearTab === t[0] ? "on" : "") + '" data-act="yearTab" data-k="' + t[0] + '">' + t[1] + '</button>'; }).join("") + '</div>';
  var open = L.months.filter(function(c){ return c.has && !c.closed; }).length;
  if (open && ui.yearTab !== "ot") h += '<div class="warnbox noprint">未締めの月が ' + open + 'か月含まれます。金額は確定していません。</div>';
  if (ui.yearTab === "sum") {
    h += '<details class="help noprint"><summary>この表について</summary><p>社員ごとの年間合計です。年末調整と源泉徴収票の基礎になります。</p></details>' +
      (L.people.length ? sheetHtml(RP.sheetYear(L)) : '<div class="empty">この年に支払った給与は、まだありません。</div>');
  } else if (ui.yearTab === "ledger") {
    var ppl = L.people.filter(function(P){ return Object.keys(P.cells).length || P.bonus.length; });
    if (!ppl.length) return h + '<div class="empty">この年に支払った給与は、まだありません。</div>';
    var P = ppl.filter(function(x){ return x.emp.id === ui.ledgerEmp; })[0] || ppl[0], t = RP.ledgerTable(L, P);
    h += '<div class="row noprint" style="margin-bottom:14px"><label for="ledSel">対象：</label><select id="ledSel" data-ui="ledgerEmp" style="min-height:40px;padding:6px 10px">' + ppl.map(function(x){ return '<option value="' + esc(x.emp.id) + '"' + (x === P ? " selected" : "") + '>' + esc((x.emp.no ? x.emp.no + " " : "") + x.emp.name) + '</option>'; }).join("") +
      '</select><button class="btn o" data-act="print">印刷</button><span class="lead">法定帳簿です。全員分は「この年をExcel出力」に入ります。</span></div>';
    h += '<div class="ledger"><h3 style="margin-bottom:8px">賃金台帳　' + year + '年　' + (P.emp.no ? "No." + esc(P.emp.no) + "　" : "") + esc(P.emp.name) + (P.emp.sex ? "（" + esc(P.emp.sex) + "）" : "") + (P.emp.dept ? "　" + esc(P.emp.dept) : "") + '</h3><div class="tw"><table class="t sheet"><tbody><tr><th class="l">項目</th>' +
      t.cols.map(function(c){ return '<th>' + esc(c.label) + (c.closed ? "" : '<br><span class="chip mute">まだ締めていない</span>') + '</th>'; }).join("") + '<th>合計</th></tr>' +
      t.rows.map(function(r){
        var f = function(v){ return v === "" || v == null ? "" : (typeof v === "number" ? (r.kind === "time" ? (Math.round(v * 10) / 10).toString() : yen(v)) : esc(v)); };
        return '<tr class="' + (r.kind === "sum" || r.kind === "net" ? "tot" : "") + '"><td class="l">' + esc(r.label) + '</td>' + r.vals.map(function(v){ return '<td>' + f(v) + '</td>'; }).join("") + '<td>' + f(r.total) + '</td></tr>';
      }).join("") + '</tbody></table></div></div>';
  } else if (ui.yearTab === "remit") {
    h += '<details class="help noprint"><summary>この表について</summary><p>支払日ごとに、給与から預かった税金と社会保険料（本人負担分）です。所得税の納付と、市町村への住民税の納付に使います。年末調整で還付した月は「所得税＋年末調整」が、その月の納付額です。会社負担分は「届出」の「会社負担」にあります。</p></details>' + sheetHtml(RP.sheetRemit(L));
  } else {
    var W = Y.W, oy = ui.otYear || otYearOf(ui.ym), st = num(Store.db.settings.rules.ot36Start) || 4;
    h += '<div class="row noprint" style="margin-bottom:12px"><div class="yr"><button data-act="otYear" data-n="-1" aria-label="前の1年">‹</button><div class="ym" style="min-width:230px">' + oy + '年' + st + '月〜の1年</div><button data-act="otYear" data-n="1" aria-label="次の1年">›</button></div></div>' +
      '<details class="help noprint"><summary>36協定の上限と数え方</summary><p>残業（残業＋早出）を、36協定の1年で並べます。月45時間を超えた月に色が付きます。上限は、月45時間・年360時間です。特別条項があっても、年720時間、45時間超は年6回まで、残業＋休日労働は月100時間未満、2〜6か月平均80時間以内です。所定が1日7時間のため、7〜8時間目も残業に数えており、法定の数え方より多めに出ます。</p></details>';
    h += '<div class="tw"><table class="t"><thead><tr><th>氏名</th>' + W.months.map(function(ym){ return '<th>' + Number(ym.slice(5)) + '月</th>'; }).join("") + '<th>1年</th><th class="l">要確認</th></tr></thead><tbody>' +
      (W.people.map(function(p){
        return '<tr><td class="nm">' + esc(p.emp.name) + '</td>' + p.m.map(function(c){ return '<td class="' + (c.ot > RP.OT.month ? "hot" : "") + '">' + (c.has ? (c.ot ? c.ot.toFixed(1) : '<span class="faint">0</span>') : '<span class="faint">—</span>') + '</td>'; }).join("") +
          '<td><b>' + p.sum.toFixed(1) + '</b></td><td class="l" style="white-space:normal">' + (p.flags.map(function(f){ return '<span class="chip ' + (f.level === "stop" ? "stop" : "warn") + '" style="white-space:normal">' + esc(f.text) + '</span>'; }).join(" ") || '<span class="chip ok">だいじょうぶ</span>') + '</td></tr>';
      }).join("") || '<tr><td colspan="15" class="l muted">社員がいません</td></tr>') + '</tbody></table></div>';
  }
  return h;
}

/* ================= 社員 ================= */
function viewPeople(){
  var S = Store.db.settings, list = Object.keys(Store.db.employees).map(function(k){ return Store.db.employees[k]; })
    .sort(function(a, b){ return (a.active === false) - (b.active === false) || String(a.no || "").localeCompare(String(b.no || ""), "ja", { numeric: true }) || KQ.byLen(a.name, b.name); });
  var h = topHtml("社員", "", '<button class="btn" data-act="newEmp">社員を追加</button>');
  var rows = list.map(function(e){
    return '<tr class="pick' + (ui.emp && ui.emp.id === e.id ? " sel" : "") + '" data-act="pickEmp" data-id="' + esc(e.id) + '" tabindex="0"><td class="nm">' + esc(e.name) + '<small>' + esc(e.no ? "No." + e.no : "") + '</small></td><td class="l">' + (TYPE_LABEL[e.payType] || "") +
      '</td><td>' + (num(e.base) ? yen(e.base) : '<span class="chip warn">未入力</span>') + '</td><td>' + (e.dep == null || e.dep === "" ? '<span class="chip warn">未入力</span>' : e.dep + "人") + '</td><td class="l">' + (e.active === false ? '<span class="chip mute">退職者</span>' : "") + '</td></tr>';
  }).join("");
  h += rosterHtml() + '<div class="split"><div><div class="tw"><table class="t"><thead><tr><th>氏名</th><th class="l">給与形態</th><th>金額</th><th>扶養</th><th class="l"></th></tr></thead><tbody>' +
    (rows || '<tr><td colspan="5" class="l muted">社員が登録されていません。' + (nippoLinked() ? "上の「名簿から社員に入れる」" : "「社員を追加」") + 'を押してください。</td></tr>') + '</tbody></table></div></div><div class="pane">' + empPane(S) + '</div></div>';
  return h;
}
function empPane(S){
  var e = ui.emp;
  if (!e) return '<div class="hint">左の一覧から氏名を選ぶと、内容を編集できます。</div>';
  var f = function(label, path, type, hint, extra){
    var v = getPath(e, path);
    if (type === "number" && v === 0 && path !== "dep") v = "";
    return '<div class="fld"><label for="e_' + path + '">' + label + '</label><input id="e_' + path + '" type="' + (type || "text") + '" value="' + esc(v == null ? "" : v) + '" data-emp="' + path + '"' + (type === "number" ? ' data-t="num"' : "") + (extra || "") + '>' + (hint ? '<div class="h">' + hint + '</div>' : "") + '</div>';
  };
  var chk = function(label, path){ return '<div class="fld chk"><label><input type="checkbox" data-emp="' + path + '"' + (getPath(e, path) ? " checked" : "") + '>' + label + '</label></div>'; };
  var sel = function(label, path, opts, hint){
    var v = getPath(e, path);
    return '<div class="fld"><label for="e_' + path + '">' + label + '</label><select id="e_' + path + '" data-emp="' + path + '" data-rerender="1">' + opts.map(function(o){ return '<option value="' + o[0] + '"' + (v === o[0] ? " selected" : "") + '>' + o[1] + '</option>'; }).join("") + '</select>' + (hint ? '<div class="h">' + hint + '</div>' : "") + '</div>';
  };
  var baseLabel = e.payType === "monthly" ? "月給（円）" : (e.payType === "hourly" ? "時給（円）" : "日給（円）");
  var h = '<h3>' + (e._new ? "新しい社員" : esc(e.name)) + '</h3><div class="sec">基本</div><div class="form">' +
    f("氏名", "name") + f("社員番号", "no") +
    f("日報アプリ上の氏名", "nippoName", "text", "日報に出てくる名前と、1字も違わないように入れます。空なら「名前」と同じ。") +
    f("生年月日", "birth", "date", "介護保険（40〜64歳）を自動で入れるために使います。") + sel("性別", "sex", [["", "（入れない）"], ["男", "男"], ["女", "女"]], "賃金台帳に載せる項目です。") +
    f("所属", "dept", "text", "工事・工場・事務所など。出勤簿と賃金台帳に出ます。") + f("入社日", "join", "date", "月の途中で入った月から、社会保険料がかかります。") + f("退職日", "leave", "date", "次の月から、計算に出なくなります。月末より前に退職した月は、社会保険料を引きません。") + chk("在籍中", "active") + '</div>';
  h += '<div class="sec">名簿・源泉徴収票の記載事項</div><div class="form">' + f("住所", "addr", "text", "源泉徴収票と労働者名簿に出ます。") + f("業務内容", "job", "text", "溶接・配管・事務など。") +
    f("経歴", "career", "text", "労働者名簿の「履歴」です。") + f("退職理由", "leaveWhy", "text", "退職者だけ。") + '</div>';
  h += '<div class="sec">給与</div><div class="form">' + sel("給与形態", "payType", [["daily", "日給（日給 × 働いた分）"], ["monthly", "月給・日給月給（毎月同じ。欠勤・遅刻の分を引く）"], ["hourly", "時給"]]) +
    f(baseLabel, "base", "number") + f("時間単価を指定（円）", "unitOverride", "number", "通常は空欄です。空欄なら自動で計算します。") + '</div>';
  var fixed = S.payItems.filter(function(i){ return i.on !== false && i.type === "fixed"; });
  if (fixed.length) h += '<div class="sec">毎月固定の手当・控除</div><div class="form">' + fixed.map(function(i){ return f(esc(i.name) + (i.side === "ded" ? "（引く）" : "") + "（円）", "fixed." + i.id, "number"); }).join("") + '</div>';
  var counts = S.payItems.filter(function(i){ return i.on !== false && i.type === "count"; });
  if (counts.length) h += '<div class="sec">回数手当の単価（他の人と違う場合だけ）</div><div class="form">' + counts.map(function(i){ return f(esc(i.name) + "（1回の円）", "unit." + i.id, "number", "", ' placeholder="' + num(i.unit) + '"'); }).join("") + '</div>';
  h += '<div class="sec">税金</div><div class="form">' + sel("所得税", "taxType", [["kou", "甲（扶養控除等申告書を出している）"], ["otsu", "乙（出していない・ほかに主な勤め先がある）"], ["none", "引かない"]]) +
    f("扶養親族等の数（人）", "dep", "number", "扶養控除等申告書の人数。本人が障害者・ひとり親などの時は、その分を足します。") +
    f("住民税・毎月（円）", "jumin", "number", "市町村から届く通知の金額。") + f("住民税・6月に支払う分（円）", "juminJune", "number", "6月だけ金額が違う時に入れます。") +
    f("住民税を納める市町村", "city", "text", "「年間集計 → 納付」で、市町村ごとに合計します。") + '</div>';
  h += '<div class="sec">保険</div><div class="form">' + chk("社会保険（健康保険・厚生年金）に入っている", "shaho.on") + chk("雇用保険に入っている", "koyo") + chk("労災保険の対象（役員は外す）", "rosai") +
    f("標準報酬月額・健康保険（円）", "shaho.kenpoStd", "number", "年金事務所からの通知の金額。") + f("標準報酬月額・厚生年金（円）", "shaho.koseiStd", "number", "空なら健康保険と同じ。") + '</div>';
  if (e.plan && e.plan.length) h += '<div class="sec">予約されている変更</div><div class="lines">' + e.plan.map(function(p){
    return '<div class="ln"><span class="n">' + esc(KQ.planText(p)) + '</span><span></span><span><button class="btn o s" data-act="njPlanDel" data-id="' + esc(e.id) + '" data-kind="' + esc(p.kind) + '" data-from="' + esc(p.from) + '">取消</button></span></div>'; }).join("") +
    '</div><p class="lead" style="margin-top:6px">予約は、適用開始の月から自動で切りかわります。<a href="#nenji">年次更新 → 社員の更新</a> で入れます。</p>';
  h += '<div class="sec">メモ</div><div class="fld"><textarea data-emp="memo" rows="2" aria-label="メモ">' + esc(e.memo || "") + '</textarea></div>' +
    '<div class="row actions"><button class="btn" data-act="saveEmp">保存</button><button class="btn o" data-act="cancelEmp">キャンセル</button></div>' +
    '<p class="lead" style="margin-top:10px">マイナンバーは登録しません。</p>';
  return h;
}

/* ================= 設定 ================= */
var ITEM_TYPE = { base: "基本給（自動）", paidleave: "有給（自動）", time: "時間 × 金額", count: "回数 × 1回の金額", fixed: "毎月決まった金額（人ごと）",
  manual: "その月だけ手で入れる", absence: "月給の人の欠勤（自動）", lateearly: "月給の人の遅刻・早退（自動）" };
function setInput(path, type, extra){
  var v = getPath(Store.db.settings, path);
  if (type === "checkbox") return '<input type="checkbox" data-set="' + path + '"' + (v ? " checked" : "") + (extra || "") + '>';
  return '<input type="' + (type || "text") + '" value="' + esc(v == null ? "" : v) + '" data-set="' + path + '"' + (type === "number" ? ' data-t="num" step="any"' : "") + (extra || "") + '>';
}
/* 会社の決まりファイル：読みこむと、変わる所を先に見せる。「入れる」を押すまで、設定は変わらない */
function planHtml(){
  var L = ui.plan;
  if (!L) return '<div class="card"><h3>会社の決まりファイル</h3><p class="lead">残業の金額や手当の単価を、ファイルからまとめて入れます。変わる所を確かめてから入れられます。</p><div class="row" style="margin-top:10px"><label class="btn o" tabindex="0">ファイルを選ぶ<input type="file" id="companyFile" accept=".json,application/json" hidden></label></div></div><div class="gap"></div>';
  return '<div class="card"><h3>' + esc(L.name) + '</h3>' + (L.list.length ? '<p class="lead">次の ' + L.list.length + 'か所が変わります。締めた月は変わりません。</p><table class="e" style="margin-top:8px"><thead><tr><th>項目</th><th>今</th><th>入れた後</th></tr></thead><tbody>' +
    L.list.map(function(x){ return '<tr><td style="white-space:nowrap">' + esc(x.name) + '</td><td class="muted">' + esc(x.from) + '</td><td><b>' + esc(x.to) + '</b></td></tr>'; }).join("") + '</tbody></table><div class="row" style="margin-top:12px"><button class="btn" data-act="planOk">この内容を入れる</button><button class="btn o" data-act="planNo">やめる</button></div>'
    : '<p class="lead">もう全部入っています。変わる所はありません。</p><div class="row" style="margin-top:12px"><button class="btn o" data-act="planNo">閉じる</button></div>') + '</div><div class="gap"></div>';
}
function viewSetup(){
  var S = Store.db.settings, R = S.rules, h = topHtml("設定", "変更は、締めていない月の計算にすぐ反映されます。", "");
  var tabs = [["rule", "会社・就業"], ["items", "支給・控除項目"], ["rates", "保険料率"], ["tax", "税"], ["data", "データ"], ["log", "変更履歴"]];
  h += '<div class="tabs" role="tablist">' + tabs.map(function(t){ return '<button role="tab" aria-selected="' + (ui.setupTab === t[0]) + '" class="' + (ui.setupTab === t[0] ? "on" : "") + '" data-act="setupTab" data-k="' + t[0] + '">' + t[1] + '</button>'; }).join("") + '</div>';
  var fld = function(label, inner, hint){ return '<div class="fld"><label>' + label + '</label>' + inner + (hint ? '<div class="h">' + hint + '</div>' : "") + '</div>'; };
  if (ui.setupTab === "rule") {
    var payDayOpt = ["5", "10", "15", "20", "25", "end"].map(function(d){ return '<option value="' + d + '"' + (String(S.company.payDay) === d ? " selected" : "") + '>' + (d === "end" ? "末日" : d + "日") + '</option>'; }).join("");
    h += '<div class="card"><h3>会社</h3><div class="form">' + fld("会社名（明細に印字）", setInput("company.name")) + fld("所在地（源泉徴収票に印字）", setInput("company.addr")) + fld("電話番号（源泉徴収票に印字）", setInput("company.tel")) +
      fld("支払日（毎月末日締め）", '<div class="row"><select data-set="company.payOffset" data-t="num" style="width:auto"><option value="1"' + (num(S.company.payOffset) === 1 ? " selected" : "") + '>次の月の</option><option value="0"' + (num(S.company.payOffset) === 0 ? " selected" : "") + '>同じ月の</option></select><select data-set="company.payDay" style="width:auto">' + payDayOpt + '</select></div>', "所得税の表は、支払日の年のものを使います。") +
      fld("社会保険料の控除月", '<select data-set="company.shahoMonth"><option value="work"' + (S.company.shahoMonth !== "pay" ? " selected" : "") + '>勤務月の分（翌月払いの標準）</option><option value="pay"' + (S.company.shahoMonth === "pay" ? " selected" : "") + '>支払月の分</option></select>', "保険の率が変わる月（3月分）の引き方が、これで決まります。") + '</div></div><div class="gap"></div>';
    h += '<div class="card"><h3>所定労働時間</h3><p class="lead">日給者の時間単価と、職長手当の判定（1日の半分以上）に使います。日報アプリと同じ値にします。</p><table class="e" style="max-width:420px;margin-top:8px"><thead><tr><th>適用開始日</th><th>1日の時間</th><th></th></tr></thead><tbody>' +
      R.dayHours.map(function(d, i){ return '<tr><td>' + setInput("rules.dayHours." + i + ".from", "date") + '</td><td>' + setInput("rules.dayHours." + i + ".h", "number") + '</td><td>' + (R.dayHours.length > 1 ? '<button class="btn o s" data-act="delRow" data-path="rules.dayHours" data-i="' + i + '">削除</button>' : "") + '</td></tr>'; }).join("") +
      '</tbody></table><div style="margin-top:8px"><button class="btn o s" data-act="addRow" data-path="rules.dayHours">行を追加</button></div></div><div class="gap"></div>';
    h += '<div class="card"><h3>月給者・残業</h3><div class="form">' +
      fld("月平均所定労働時間（月給者の時間単価）", setInput("rules.monthHours", "number"), "1か月の平均の日数 × 1日の時間。21.7日 × 7時間 ＝ 151.9。遅刻・早退の控除にも使います。") +
      fld("月平均所定労働日数（月給者の欠勤控除）", setInput("rules.monthDays", "number"), "年間の働く日 ÷ 12。欠勤1日は、月給 ÷ この日数を引きます。") +
      fld("遅刻・早退の控除のもと", '<select data-set="rules.lateBase"><option value="all"' + (R.lateBase !== "base" ? " selected" : "") + '>基本給 ＋ 「残業の元」の手当</option><option value="base"' + (R.lateBase === "base" ? " selected" : "") + '>基本給だけ</option></select>') +
      fld("残業の警告ライン（時間／月）", setInput("rules.otAlert", "number")) +
      '<div class="fld chk"><label>' + setInput("rules.ot60", "checkbox") + '月60時間超の残業を、さらに25％割増（法定）</label></div>' +
      fld("36協定の起算月", setInput("rules.ot36Start", "number", ' min="1" max="12"'), "「年間集計 → 残業チェック」で、ここから12か月を数えます。") +
      '<div class="fld full"><label>職長手当で数えない人（役員）。日報アプリ上の氏名を「、」で区切る</label><input type="text" value="' + esc(R.yakuin.join("、")) + '" data-set="rules.yakuin" data-t="list"><div class="h">日報の管理画面と同じ人にしておきます。</div></div></div></div><div class="gap"></div>';
    h += '<div class="card"><h3>現場ごとの特別な手当</h3><p class="lead">決まった現場で、決まった人にだけ付く1日の金額です。職長は「工事名に入っている字」、監督・指揮者は「日報の区分」で見分けます。職長手当・監督手当の行に足します。</p>' + (R.special.length ? '<table class="e" style="margin-top:8px"><thead><tr><th>役</th><th>工事名の字／区分</th><th>人（日報の氏名）</th><th>1日（円）</th><th>ほかの人</th><th></th></tr></thead><tbody>' +
      R.special.map(function(x, i){ var p = "rules.special." + i + ".", o = function(k, l){ return '<select data-set="' + p + k + '">' + l.map(function(q){ return '<option value="' + q[0] + '"' + (x[k] === q[0] ? " selected" : "") + '>' + q[1] + '</option>'; }).join("") + '</select>'; };
        return '<tr><td>' + o("kind", [["lead", "職長"], ["kan", "監督・指揮者"]]) + '</td><td>' + setInput(p + "where", "text") + '</td><td>' + setInput(p + "who", "text") + '</td><td>' + setInput(p + "unit", "number") + '</td><td>' + o("others", [["std", "ふつうの金額"], ["none", "付かない"]]) + '</td><td><button class="btn o s" data-act="delRow" data-path="rules.special" data-i="' + i + '">削除</button></td></tr>'; }).join("") + '</tbody></table>' : "") +
      '<div style="margin-top:8px"><button class="btn o s" data-act="addSpecial">行を追加</button></div></div><div class="gap"></div>';
    var sopt = function(path, opts){ var v = getPath(S, path); return '<select data-set="' + path + '">' + opts.map(function(o){ return '<option value="' + o[0] + '"' + (String(v) === o[0] ? " selected" : "") + '>' + o[1] + '</option>'; }).join("") + '</select>'; };
    h += '<div class="card"><h3>計算方法・端数処理</h3><p class="lead">今お使いの給与ソフトと同じ設定にすると、金額が1円まで合います。</p><div class="form selw" style="margin-top:8px">' +
      fld("毎月の所得税", sopt("rules.taxMethod", [["denshi", "計算式（電子計算機の特例）"], ["hyo", "月額表（源泉徴収税額表を引く）"]]), "どちらも法律で認められた方法です。月ごとの金額は数十円〜数百円違うことがあり、年末調整で同じになります。") +
      fld("子ども・子育て支援金の端数", sopt("rules.kodomoRound", [["sum", "健康保険料と合算して端数処理（国のQ&A）"], ["each", "健康保険料と別々に端数処理"]]), "標準報酬月額によって、1円違うことがあります。") +
      fld("手当の1円未満", sopt("rules.round", [["round", "四捨五入"], ["floor", "切り捨て"], ["ceil", "切り上げ"]])) +
      fld("残業などの単価の端数", sopt("rules.unitRoundAt", [["none", "単価は丸めない（手当の合計で端数処理）"], ["unit", "1時間あたりの単価を丸める"], ["mult", "割増をかけた後の単価を丸める"]]), "就業規則・賃金規程の決まりに合わせます。") +
      fld("単価の丸め方", sopt("rules.unitRoundMode", [["round", "四捨五入（50銭以上を切り上げ）"], ["ceil", "切り上げ"], ["floor", "切り捨て"]]), "「単価は丸めない」の時は使いません。") + '</div></div><div class="gap"></div>';
    h += '<div class="card"><h3>最低賃金</h3><p class="lead">基本給の時間単価がこれを下回る人を「要確認」に出します。改定されたら行を追加します（愛媛県は毎年秋）。</p><table class="e" style="max-width:420px;margin-top:8px"><thead><tr><th>この日から</th><th>1時間（円）</th><th></th></tr></thead><tbody>' +
      R.minWage.map(function(d, i){ return '<tr><td>' + setInput("rules.minWage." + i + ".from", "date") + '</td><td>' + setInput("rules.minWage." + i + ".yen", "number") + '</td><td>' + (R.minWage.length > 1 ? '<button class="btn o s" data-act="delRow" data-path="rules.minWage" data-i="' + i + '">削除</button>' : "") + '</td></tr>'; }).join("") +
      '</tbody></table><div style="margin-top:8px"><button class="btn o s" data-act="addRow" data-path="rules.minWage">行を追加</button></div></div>';
  } else if (ui.setupTab === "items") {
    h += planHtml() + '<div class="card"><h3>支給・控除項目</h3><p class="lead">「使う」を外した項目は、明細に出ません。0円の項目も出ません。時間の手当は、「一律」に1時間の金額を入れると、その金額で計算します。空なら「1時間あたりの金額 × 倍率」です。「残業の元」は、残業などの時間単価（割増賃金の基礎）に含める毎月の手当です（月の手当 ÷ 月平均所定労働時間）。</p><div class="tw" style="margin-top:10px;border:none"><table class="e"><thead><tr><th>使う</th><th>項目名</th><th>計算方法</th><th>倍率・単価</th><th>課税</th><th>雇用保険</th><th>残業の元</th><th></th></tr></thead><tbody>' +
      S.payItems.map(function(it, i){
        var p = "payItems." + i + ".", mid = it.type === "time" ? (it.net === "hd" ? "" : '<div class="flat"><label>一律 ' + setInput(p + "flat", "number", ' aria-label="一律（1時間の円）"') + '</label><label>出張の日 ' + setInput(p + "flatTrip", "number", ' aria-label="出張の日の一律（1時間の円）"') + '</label></div>') + '<div class="flat"><label>' + (num(it.flat) > 0 ? "法律の倍率（くらべる用） " : "倍率 ") + setInput(p + "mult", "number", ' aria-label="倍率"') + '</label></div>' + (it.kinds ? '<div class="h faint" style="font-size:11.5px">' + esc(it.kinds.join("・")) + '</div>' : "") :
          (it.type === "count" ? setInput(p + "unit", "number", ' aria-label="1回の金額"') + '<div class="h faint" style="font-size:11.5px">' + esc(KQ.COUNT_SRC[it.src] || "") + '</div>' : '<span class="faint">—</span>');
        var ded = it.side === "ded";
        return '<tr><td>' + (it.id === "base" ? "" : setInput(p + "on", "checkbox", ' aria-label="使う"')) + '</td><td>' + setInput(p + "name", "text", ' aria-label="名前"') + '</td><td style="font-size:12.5px;color:var(--muted)">' + (ded ? "控除：" : "") + (ITEM_TYPE[it.type] || "") +
          '</td><td style="width:230px">' + mid + '</td><td>' + (ded ? "" : setInput(p + "taxable", "checkbox", ' aria-label="税金がかかる"')) + '</td><td>' + (ded ? "" : setInput(p + "koyo", "checkbox", ' aria-label="雇用保険"')) +
          '</td><td>' + (it.type === "fixed" && !ded ? setInput(p + "inOT", "checkbox", ' aria-label="残業の元"') : "") + '</td><td>' + (String(it.id).indexOf("c_") === 0 ? '<button class="btn o s" data-act="delRow" data-path="payItems" data-i="' + i + '">削除</button>' : "") + '</td></tr>';
      }).join("") + '</tbody></table></div><div class="row" style="margin-top:12px"><button class="btn o s" data-act="addItem" data-type="fixed" data-side="pay">毎月固定の手当を追加</button><button class="btn o s" data-act="addItem" data-type="manual" data-side="pay">その月だけの手当を追加</button><button class="btn o s" data-act="addItem" data-type="fixed" data-side="ded">毎月固定の控除を追加</button></div></div>';
  } else if (ui.setupTab === "rates") {
    var tbl = function(title, lead, key, cols){
      return '<div class="card"><h3>' + title + '</h3><p class="lead">' + lead + '</p><table class="e" style="max-width:720px;margin-top:8px"><thead><tr><th>適用開始（月分）</th>' + cols.map(function(c){ return '<th>' + c[1] + '</th>'; }).join("") + '<th></th></tr></thead><tbody>' +
        S.rates[key].map(function(r, i){ return '<tr><td>' + setInput("rates." + key + "." + i + ".from", "month") + '</td>' + cols.map(function(c){ return '<td>' + setInput("rates." + key + "." + i + "." + c[0], "number") + '</td>'; }).join("") +
          '<td>' + (S.rates[key].length > 1 ? '<button class="btn o s" data-act="delRow" data-path="rates.' + key + '" data-i="' + i + '">削除</button>' : "") + '</td></tr>'; }).join("") +
        '</tbody></table><div style="margin-top:8px"><button class="btn o s" data-act="addRow" data-path="rates.' + key + '">料率の行を追加</button></div></div><div class="gap"></div>';
    };
    h += tbl("健康保険・介護保険・厚生年金", "会社と本人で折半します。全体の料率（％）を入力します。協会けんぽは毎年3月分から改定されます（都道府県別）。改定時は行を追加し、前の行は残します。", "shaho", [["kenpo", "健康保険（％）"], ["kaigo", "介護保険（％）"], ["kosei", "厚生年金（％）"]]) +
      tbl("子ども・子育て支援金", "2026年4月分から。全体の料率（％）を入力します。", "kodomo", [["rate", "率（％）"]]) +
      tbl("雇用保険", "千分率で入力します（6 ＝ 6/1000）。2026年度は、建設の事業が本人6・会社10.5、一般の事業が本人5・会社8.5。毎年4月に改定されます。", "koyo", [["worker", "本人の分（/1000）"], ["employer", "会社の分（/1000）"]]) +
      tbl("子ども・子育て拠出金（会社負担のみ）", "厚生年金の標準報酬月額 × 料率（％）。全額が会社負担です。", "kyoshutsu", [["rate", "率（％）"]]) +
      tbl("労災保険（会社負担のみ）", "千分率で入力します。事業の種類で決まります（労働局から届く年度更新の書類に記載）。0 のままなら計算しません。", "rosai", [["rate", "率（/1000）"]]);
  } else if (ui.setupTab === "tax") {
    var tm = S.rules.taxMethod === "hyo", nm = function(map){ return Object.keys(map).sort().map(function(y){ return y + "年：" + esc(map[y].name || ""); }).join("、") || "未登録"; };
    h += '<div class="card"><h3>所得税</h3><p class="lead">毎月の所得税は、' + (tm ? "月額表（源泉徴収税額表）を引いて" : "国税庁の「電子計算機等を使用して源泉徴収税額を計算する方法」の計算式で") + '計算します。計算方法は「会社・就業」のタブで変えられます。金額は1人ずつ手で修正できます（給与計算の所得税の行で「修正」）。住民税は計算せず、市町村からの通知額を社員ごとに入力します。</p>' +
      '<table class="e" style="max-width:720px;margin-top:10px"><thead><tr><th>表</th><th>入っている年</th></tr></thead><tbody><tr><td>計算式（電子計算機の特例）</td><td>' + nm(KQ.TAX) + '</td></tr><tr><td>月額表</td><td>' + nm(KQ.GETSU) + '</td></tr><tr><td>賞与の算出率表</td><td>' + nm(KQ.BONUS_TAX) + '</td></tr><tr><td>年末調整</td><td>' + nm(NE.TABLE) + '</td></tr></tbody></table>' +
      '<p class="lead" style="margin-top:10px">表は、支払日の年のものを使います。表がない年は、直近の年の表で計算し、「要確認」に出します。新しい年の表は「年次更新」で追加します。</p><div class="row" style="margin-top:10px"><button class="btn o" data-act="njGo" data-tab="nenji" data-sub="tables">年次更新で表を追加・修正</button></div></div>';
  } else if (ui.setupTab === "data") {
    if (Store.mode === "firebase") h += '<div class="card"><h3>暗証番号</h3><p class="lead">アプリを開く時の、4けたの番号です。どのパソコンからも、この番号だけで開けます。変えると、すべてのパソコンで新しい番号になります。</p><div class="row" style="margin-top:10px"><button class="btn o" data-act="changePin">暗証番号を変える</button></div></div><div class="gap"></div>' + gateHtml() + devHtml();
    h += '<div class="card"><h3>バックアップ</h3><p class="lead">設定・社員・月ごとの計算を、1つのファイルに保存します。給与の金額が含まれるため、保管場所に注意してください。</p><div class="row" style="margin-top:10px"><button class="btn" data-act="backup">バックアップを保存</button><label class="btn o" tabindex="0">バックアップから戻す<input type="file" id="restoreFile" accept=".json,application/json" hidden></label></div></div><div class="gap"></div>';
    if (Store.mode === "local") h += '<div class="card"><h3>サンプルデータ</h3><p class="lead">今は、' + (Store.db.meta.demo ? "サンプルの社員と日報が入っています。" : "サンプルデータは入っていません。") + '</p><div class="row" style="margin-top:10px"><button class="btn o" data-act="resetDemo">サンプルデータに戻す</button><button class="btn o" data-act="resetEmpty">すべて削除して、空の状態にする</button></div></div><div class="gap"></div>';
    h += '<div class="card"><h3>データの保存先</h3><p class="lead">' + (Store.mode === "firebase" ? "Firebase（暗証番号を入れた「使えるパソコン」だけが見られます）" : "このPCのブラウザ内（試用モード）。ほかのPCからは見えません。本番では Firebase に接続します。") + '</p></div>';
  } else {
    var log = Store.db.log.slice(-100).reverse();
    h += '<div class="card"><h3>変更履歴</h3>' + (log.length ? '<table class="e"><thead><tr><th>日時</th><th>操作者</th><th>内容</th></tr></thead><tbody>' + log.map(function(l){ return '<tr><td style="white-space:nowrap">' + dt(l.at) + '</td><td>' + esc(l.who) + '</td><td>' + esc(l.what) + '</td></tr>'; }).join("") + '</tbody></table>' : '<p class="lead">まだ、ありません。</p>') + '</div>';
  }
  return h;
}

/* ================= 入り口（本番だけ。4けたの暗証番号だけで開ける）================= */
function pinPage(inner){
  root.innerHTML = '<div class="loginwrap"><div class="side"><h1>' + esc(CFG.appName || "おまかせ給与") + '</h1><p>給与計算・明細・年末調整</p></div><form class="login" id="pinForm" autocomplete="off">' + inner + '</form></div>';
}
function pinField(id, label){ return '<div class="fld"><label for="' + id + '">' + label + '</label><input id="' + id + '" class="pin" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off" required></div>'; }
function digits(el){ el.value = el.value.replace(/[０-９]/g, function(c){ return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); }).replace(/\D/g, "").slice(0, 4); return el.value; }
/* 登録ずみのパソコンは、番号をここでたしかめる（このタブで開いたあとは、たずねない）。はじめてのパソコンは、番号が合えば、その場で登録する */
function gate(){
  if (!Store.user) { viewPin(null, ""); return Promise.resolve(); }
  return Store.getLock().then(function(lock){
    if (!lock) { viewSetPin(false); return; }
    if (Store.isOpen()) return start();
    viewPin(lock, "");
  }, function(e){
    if (!Store.denied(e)) throw e;
    viewPin(null, "");
  });
}
/* lock＝登録ずみのパソコンの時だけ入る。null は、はじめてのパソコン */
function viewPin(lock, err){
  pinPage('<h2>暗証番号</h2>' + pinField("pin1", "数字4けた") + '<button class="btn" type="submit">開く</button><div class="err" role="alert">' + esc(err) + '</div>');
  var f = document.getElementById("pinForm"), el = document.getElementById("pin1"), busy = false;
  var closed = "番号のまちがいが続いたので、新しいパソコンの受付を止めています。もう使えているパソコンの「設定 → データ」で、受付を元に戻してください。";
  function go1(){
    if (busy || el.value.length !== 4) return;
    busy = true; el.disabled = true;
    (lock ? Store.checkPin(el.value, lock) : Store.join(el.value)).then(function(r){
      if (r.ok) return start();
      if (lock) viewPin(r.left ? lock : null, r.left ? "番号がちがいます。あと" + r.left + "回まちがえると、このパソコンの登録が外れます。" : "5回まちがえたので、このパソコンの登録を外しました。正しい番号を入れると、また登録されます。");
      else viewPin(null, r.none ? "暗証番号が、まだ決まっていません。" : (r.closed ? closed : "番号がちがいます。あと" + r.left + "回まちがえると、受付が止まります。"));
    }).catch(function(){ viewPin(lock, "つながりませんでした。インターネットを確かめて、もう一度入れてください。"); });
  }
  el.addEventListener("input", function(){ digits(el); go1(); });
  f.addEventListener("submit", function(ev){ ev.preventDefault(); digits(el); go1(); });
  el.focus();
}
function viewSetPin(change, err){
  pinPage('<h2>暗証番号を' + (change ? "変える" : "決める") + '</h2><p class="lead">この4けただけで、どのパソコンからも開けます。番号は、使う人みんなで同じです。</p>' + pinField("pin1", "数字4けた") + pinField("pin2", "もう一度") +
    '<button class="btn" type="submit">この番号にする</button><div class="err" role="alert">' + esc(err || "") + '</div>' + (change ? '<button class="btn o s" type="button" id="pinBack">やめる</button>' : ""));
  var a = document.getElementById("pin1"), b = document.getElementById("pin2");
  [a, b].forEach(function(x){ x.addEventListener("input", function(){ digits(x); if (x === a && a.value.length === 4) b.focus(); }); });
  if (change) document.getElementById("pinBack").addEventListener("click", function(){ render(); });
  document.getElementById("pinForm").addEventListener("submit", function(ev){
    ev.preventDefault();
    if (!Store.pinOk(a.value)) { viewSetPin(change, "数字4けたで入れてください。"); return; }
    if (a.value !== b.value) { viewSetPin(change, "2つの番号がちがいます。もう一度入れてください。"); return; }
    Store.setPin(a.value).then(function(){
      if (change) { Store.log("暗証番号を変えた"); render(); toast("暗証番号を変えました"); return; }
      return start();
    }).catch(function(e){ viewSetPin(change, "保存できませんでした。" + (e && e.message || "")); });
  });
  a.focus();
}

/* 新しいパソコンが入った・番号のまちがいが続いた時の知らせ（ホームと設定に出す） */
function gateHtml(){
  if (Store.mode !== "firebase") return "";
  var me = Store.me(), nw = Object.keys(Store.devices).filter(function(k){ return k !== me && Store.devices[k].fresh; }).map(function(k){ return Store.devices[k]; }), h = "";
  if (nw.length) h += '<div class="warnbox">新しいパソコンが、暗証番号で入りました：' + nw.map(function(d){ return esc(d.name) + "（" + esc(d.kind || "") + "　" + dt(d.at) + "）"; }).join("、") + '。心当たりがない時は、「設定 → データ」で外して、暗証番号を変えてください。 <button class="btn s" data-act="devSeen">確認しました</button>' + (ui.tab === "setup" ? "" : ' <button class="btn o s" data-act="gateOpen">設定を開く</button>') + '</div>';
  if (Store.tries >= 3) h += '<div class="warnbox">はじめてのパソコンから、暗証番号のまちがいが ' + Store.tries + '回ありました。' + (Store.tries >= Store.JOIN_MAX ? "新しいパソコンの受付を止めています（今使えているパソコンは、そのまま使えます）。" : "") + ' <button class="btn s" data-act="gateReset">確認して、受付を元に戻す</button></div>';
  return h;
}
function loadGate(){
  if (Store.mode !== "firebase" || (ui.gateAt && Date.now() - ui.gateAt < CHK_EVERY)) return;
  var first = !ui.gateAt; ui.gateAt = Date.now();
  if (first) return;   /* 開いた直後は、start で読んである */
  Store.loadGate().then(function(){ whenIdle(function(){ if (Store.db && ui.tab === "home") render(); }); }).catch(function(){});
}
function devHtml(){
  var me = Store.me(), D = Store.devices, ks = Object.keys(D).sort(function(a, b){ return num(D[a].at) - num(D[b].at); });
  return '<div class="card"><h3>使えるパソコン</h3><p class="lead">暗証番号を入れたパソコンの一覧です。名前は変えられます。知らないパソコンがあれば外して、暗証番号も変えてください。</p><table class="e" style="max-width:760px;margin-top:10px"><thead><tr><th>名前</th><th>種類</th><th>登録した日</th><th>最後に開いた日</th><th></th></tr></thead><tbody>' +
    ks.map(function(k){ var d = D[k];
      return '<tr><td><input type="text" value="' + esc(d.name) + '" maxlength="20" data-dev="' + esc(k) + '" aria-label="パソコンの名前"></td><td>' + esc(d.kind || "") + '</td><td>' + dt(d.at) + '</td><td>' + dt(d.last) + '</td><td>' +
        (k === me ? "このパソコン" : (d.adm ? "" : '<button class="btn o s" data-act="devDrop" data-id="' + esc(k) + '">外す</button>')) + '</td></tr>'; }).join("") + '</tbody></table></div><div class="gap"></div>';
}

/* ================= 画面を出す ================= */
function render(){
  if (!Store.db) return;   /* ロック中は、中身を出さない */
  var pane = root.querySelector(".pane"), st = pane ? pane.scrollTop : 0;
  var view = { home: viewHome, time: viewTime, pay: viewPay, slips: viewSlips, bonus: viewBonus, year: viewYear, nencho: viewNencho, todoke: viewTodoke, people: viewPeople, nenji: viewNenji, setup: viewSetup }[ui.tab] || viewHome;
  var body = view();
  root.innerHTML = '<div class="app">' + navHtml() + '<div class="work">' + ctxHtml() + '<main>' + body + '</main></div></div>';
  applyFilter();
  var p2 = root.querySelector(".pane"); if (p2) p2.scrollTop = st;
  if (ui.edit) { var inp = document.getElementById("ed_" + ui.edit); if (inp) { inp.focus(); inp.select(); } }
  maybeCheck();
}
function refresh(){ if (!Store.db) return; Y = null; NX = null; TX = null; recalc(); render(); }
/* 表の中を Tab で進んでいる時に、作り直しで入力の場所を見失わないようにする */
function renderKeep(){
  setTimeout(function(){
    var ae = document.activeElement, sel = null, main = root.querySelector("main"), st = main ? main.scrollTop : 0, wy = window.scrollY;
    if (ae && ae.dataset) ["lawb", "laws", "lawg", "njd", "cmp"].forEach(function(k){ if (ae.dataset[k] != null) sel = "[data-" + k + '="' + ae.dataset[k] + '"]'; });
    if (!sel && ae && ae.id && ae !== document.body) sel = "#" + ae.id;
    render();
    var m2 = root.querySelector("main"); if (m2) m2.scrollTop = st; window.scrollTo(0, wy);
    if (sel) { var el = root.querySelector(sel); if (el && el.focus) { el.focus({ preventScroll: true }); if (el.select && el.type !== "checkbox" && el.tagName !== "SELECT") { try { el.select(); } catch (e) {} } } }
  }, 0);
}
/* 社員の入力に、保存していない変更がある時は、たずねてから移る */
function leaveEmp(next){
  if (!ui.emp || !ui.empDirty) { ui.empDirty = false; next(); return; }
  ask("保存していない変更があります", (ui.emp.name || "新しい社員") + " の変更を破棄しますか？", "破棄する", true).then(function(ok){ if (ok) { ui.empDirty = false; next(); } });
}
/* 氏名で絞り込み：一覧の行を、その場で隠す（画面は作り直さないので、入力が止まらない） */
function applyFilter(){
  var q = (ui.q || "").trim();
  Array.prototype.forEach.call(root.querySelectorAll("tr.pick"), function(tr){ var c = tr.querySelector(".nm") || tr; tr.hidden = !!q && c.textContent.indexOf(q) < 0; });
}
/* 今の月と、前月差に使う前の月を読む */
function loadCur(ym){ return Store.loadMonth(ym).then(function(){ return Store.loadMonths([KQ.ymAdd(ym, -1)]); }); }
function go(tab, sel){
  if (sel !== undefined) ui.sel = sel || null;
  ui.edit = null;
  if (location.hash !== "#" + tab) location.hash = tab; else { ui.tab = tab; render(); }
}
function setMonth(ym){
  var back = M && M.ym;
  ui.ym = ym; ui.sel = null; ui.edit = null;
  loadCur(ym).then(refresh).catch(function(){ if (back && ui.ym === ym) ui.ym = back; toast("その月を読み込めませんでした"); });
}
function saveSettings(what){
  Store.set(["settings"], Store.db.settings);
  if (what) Store.log("設定：" + what);
  refresh();
}
function manOf(id){ var m = ensureMonth(); m.manual = m.manual || {}; return m.manual[id] || (m.manual[id] = {}); }
function saveMan(id){
  var man = manOf(id);
  if (man.items && !Object.keys(man.items).length) delete man.items;
  Store.set(["months", ui.ym, "manual", id], Object.keys(man).length ? man : null);
}
function applyRows(rows, src){
  rows = KQ.monthRows(rows, ui.ym);
  if (!rows.length) { toast(KQ.ymLabel(ui.ym) + "の日報が、見つかりませんでした"); return; }
  ensureMonth();
  Store.set(["months", ui.ym, "nippo"], { rows: rows, at: Date.now(), src: src });
  Store.log(KQ.ymLabel(ui.ym) + "の日報を取り込んだ（" + rows.length + "件・" + src + "）");
  /* 日報アプリから読んだ直後は、写しと日報が同じ。ファイルやサンプルの時は、まだ分からない */
  if (src === "日報アプリ") ui.chk[ui.ym] = { at: Date.now(), same: true, add: 0, del: 0, names: [], affected: [] }; else delete ui.chk[ui.ym];
  refresh();
  toast("日報 " + rows.length + "件を取り込みました");
}

/* 自動の取り込み（押さなくても、日報アプリの時間が入る）。
   ・まだ入っていない月：今月と先月だけ、画面を開いた時に入れる（前の月を見ただけで、記録が増えないように）
   ・入っている月：日報が直されていたら、入れ直す。締めた月は、さわらない
   月が終わったあとに取り込んだ分が、そのあとで変わった時は、だれが変わったかを upd に残し、「確認しました」を押すまで出しておく
   （月のとちゅうに取り込んだ分がふえるのは、ふつうのことなので、知らせない） */
function putRows(ym, rows, names){
  var old = Store.db.months[ym] && Store.db.months[ym].nippo, rec = { rows: rows, at: Date.now(), src: "日報アプリ" };
  var last = ym + "-" + pad2(KQ.lastDay(ym)), od = old && old.at ? new Date(old.at) : null;
  var ended = !!od && od.getFullYear() + "-" + pad2(od.getMonth() + 1) + "-" + pad2(od.getDate()) > last, list = (old && old.upd && old.upd.names || []).slice();
  if (ended) (names || []).forEach(function(n){ if (list.indexOf(n) < 0) list.push(n); });
  if (list.length) rec.upd = { at: names && names.length ? Date.now() : old.upd.at, names: list };
  ensureMonth();
  Store.set(["months", ym, "nippo"], rec);
  if (!old) Store.log(KQ.ymLabel(ym) + "の日報を、自動で取り込んだ（" + rows.length + "件）");
  else if (ended && names && names.length) Store.log(KQ.ymLabel(ym) + "の日報が直されていたので、自動で取り込み直した（" + names.join("・") + "）");
  ui.chk[ym] = { at: Date.now(), same: true, add: 0, del: 0, names: [], affected: [] };
}
/* 入力している最中は、画面を作り直さない（打ちかけの字が消えるため）。終わるのを待ってから fn を動かす */
function whenIdle(fn){
  var ae = document.activeElement;
  if (overlay.innerHTML || (ae && root.contains(ae) && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName) && ae.type !== "checkbox")) { setTimeout(function(){ whenIdle(fn); }, 1500); return; }
  fn();
}
/* 自動で入れる。書く前に、その月をサーバーから読み直して、締めていないこと・ちがいがあることを、もう一度たしかめる */
function autoPut(ym, rows){
  return new Promise(function(res){ whenIdle(res); }).then(function(){ return Store.db && ui.ym === ym ? Store.reloadMonth(ym) : null; }).then(function(){
    if (!Store.db || ui.ym !== ym) return;
    recalc();
    if (M.closed) { delete ui.chk[ym]; refresh(); return; }
    var had = M.hasNippo, d = had ? KQ.nippoDiff(mo().nippo.rows, rows, Store.db.settings, empNames()) : { same: false, affected: [] };
    if (had && mo().nippo.src !== "日報アプリ") { d.at = Date.now(); ui.chk[ym] = d; }
    else if (d.same) ui.chk[ym] = Object.assign(d, { at: Date.now() });
    else putRows(ym, rows, d.affected);
    refresh();
    if (!had) toast(KQ.ymLabel(ym) + "の日報 " + rows.length + "件を、自動で取り込みました");
  });
}
function nippoLinked(){ return !IN_ARTIFACT && !!CFG.nippoDbUrl && !!Store.db && !(Store.db.meta && Store.db.meta.demo); }
function autoFetch(){
  var ym = ui.ym, now = today().slice(0, 7), c = ui.auto[ym];
  if (!nippoLinked() || !M || M.ym !== ym || M.closed || M.hasNippo || (ym !== now && ym !== KQ.ymAdd(now, -1))) return;
  if (c && (c.busy || Date.now() - c.at < CHK_EVERY)) return;
  ui.auto[ym] = { busy: true, at: Date.now() };
  Store.fetchNippo(ym).then(function(v){
    var rows = KQ.monthRows(v, ym);
    ui.auto[ym] = { at: Date.now(), none: !rows.length };
    if (rows.length) return autoPut(ym, rows);
    whenIdle(function(){ if (Store.db && ui.ym === ym) render(); });
  }).catch(function(e){ ui.auto[ym] = { at: Date.now(), err: Store.nippoErrText(e) }; whenIdle(function(){ if (Store.db && ui.ym === ym) render(); }); });
}

/* ---------- 日報の名簿（社員のもと）---------- */
function names8(a){ return a.slice(0, 8).join("・") + (a.length > 8 ? " ほか" + (a.length - 8) + "人" : ""); }
/* 日報の名簿と社員のちがい。まだ読んでいない時は null */
function roster(){ return ui.roster && ui.roster.list && nippoLinked() ? KQ.rosterDiff(ui.roster.list, Store.db.employees, Store.db.settings.nippoSkip) : null; }
function loadRoster(force){
  var R = ui.roster;
  if (!nippoLinked() || (R && R.busy) || (!force && R && Date.now() - R.at < CHK_EVERY)) return;
  ui.roster = { busy: true, at: Date.now(), list: R && R.list };
  Store.fetchWorkers().then(function(l){ ui.roster = { at: Date.now(), list: l }; })
    .catch(function(e){ ui.roster = { at: Date.now(), list: R && R.list, err: Store.nippoErrText(e) }; })
    .then(function(){ whenIdle(function(){ if (Store.db && (ui.tab === "people" || ui.tab === "home")) { M.issues = issues(); render(); } }); });
}
function rosterHtml(){
  if (!nippoLinked()) return "";
  var R = ui.roster, D = roster(), wrap = function(x){ return '<div class="card noprint roster">' + x + '</div><div class="gap"></div>'; };
  if (!D) return wrap(R && R.err ? '<div class="row" style="justify-content:space-between"><span class="muted">' + esc(R.err) + '</span><button class="btn o s" data-act="rosterLoad">もう一度読む</button></div>' : '<span class="muted">日報アプリの名簿を読んでいます…</span>');
  if (ui.pick) return wrap(pickHtml(D));
  var h = '<div class="row" style="justify-content:space-between"><div><h3>日報アプリの名簿</h3><p class="lead">' +
    (D.add.length ? "自社の " + D.self + "人のうち、<b>" + D.add.length + "人</b>が、まだ社員に入っていません" + (D["in"] ? "：" + esc(names8(D.add.map(function(w){ return w.name; }))) : "") + "。"
      : (D.hidden.length || D.missing.length ? "" : '<span class="chip ok">名簿と一致</span> ') + '自社の ' + D.self + "人" + (D.skipped.length ? "（うち対象外 " + D.skipped.length + "人）" : "") + "。新しい人が日報に入ると、ここに出ます。") +
    '</p></div><div class="row">' + (D.add.length ? '<button class="btn" data-act="pickOpen">名簿から社員に入れる</button>' : "") +
    (!D.add.length && D.skipped.length ? '<button class="btn o s" data-act="pickOpen">対象外の人を見る</button>' : "") + '</div></div>';
  if (D.hidden.length) h += '<div class="warnbox">日報の名簿で「隠す」になっています。退職した人は、退職日を入れてください。' + D.hidden.map(function(e){ return '<button class="btn o s" data-act="pickEmp" data-id="' + esc(e.id) + '">' + esc(e.name) + '</button>'; }).join("") + '</div>';
  if (D.missing.length) h += '<div class="warnbox">日報の名簿に、同じ氏名がありません。「日報アプリ上の氏名」が1字でも違うと、時間が入りません。' + D.missing.slice(0, 12).map(function(e){ return '<button class="btn o s" data-act="pickEmp" data-id="' + esc(e.id) + '">' + esc(e.name) + '</button>'; }).join("") + (D.missing.length > 12 ? " ほか" + (D.missing.length - 12) + "人" : "") + '</div>';
  return wrap(h);
}
/* チェックを1つ変えた時。押した場所を見失わないように、同じ人のチェックに戻す */
function renderPick(name){
  render();
  Array.prototype.some.call(root.querySelectorAll("[data-pick]"), function(x){ if (x.dataset.pick === name) { x.focus({ preventScroll: true }); return true; } });
}
/* 選ぶ画面のチェック。さわっていない人は、未登録ならあり、対象外ならなし */
function picked(D){ var o = {}; D.add.forEach(function(w){ o[w.name] = ui.pick[w.name] !== false; }); D.skipped.forEach(function(w){ o[w.name] = ui.pick[w.name] === true; }); return o; }
function pickHtml(D){
  var all = D.add.concat(D.skipped), pk = picked(D), n = all.filter(function(w){ return pk[w.name]; }).length;
  return '<h3>給与を計算する人を選ぶ</h3><p class="lead">日報の名簿の、自社の人です。給与を計算しない人は、チェックを外してください。外した人は「対象外」として覚えます（あとで戻せます）。</p>' +
    '<div class="row" style="margin:8px 0"><button class="btn o s" data-act="pickAll" data-v="1">全員にチェック</button><button class="btn o s" data-act="pickAll" data-v="0">全員はずす</button></div>' +
    '<div class="pickgrid">' + all.map(function(w){
      return '<label><input type="checkbox" data-pick="' + esc(w.name) + '"' + (pk[w.name] ? " checked" : "") + '><span>' + esc(w.name) + (w.joch ? '<small>' + esc(w.joch) + '</small>' : "") + '</span></label>';
    }).join("") + '</div><div class="row"><button class="btn" data-act="pickSave">' + (n ? n + "人を社員に入れる" : "全員を対象外にする") + '</button><button class="btn o" data-act="pickClose">やめる</button></div>';
}

/* ---------- 日報アプリとの照合（取り込んだ写しが、今の日報と同じか）---------- */
var CHK_EVERY = 15 * 60 * 1000;
function canCheck(){
  var m = mo();
  return !IN_ARTIFACT && !!CFG.nippoDbUrl && !!M && M.hasNippo && !(Store.db.meta && Store.db.meta.demo) && !(m && m.nippo && m.nippo.src === "サンプルの日報");
}
function empNames(){
  return M.people.map(function(p){ return p.emp.nippoName || p.emp.name; });
}
/* 今の日報を読んで、写しとくらべる。結果は ui.chk[月] に置く（保存はしない）。読めなかった時は err が入る */
function checkNippo(auto){
  var ym = ui.ym, m = mo(), fresh = null;
  if (!canCheck()) return Promise.resolve(null);
  var old = (m.nippo && m.nippo.rows) || [];
  ui.chk[ym] = Object.assign({}, ui.chk[ym], { busy: true });
  return Store.fetchNippo(ym).then(function(rows){
    fresh = KQ.monthRows(rows, ym);
    var d = KQ.nippoDiff(old, fresh, Store.db.settings, ui.ym === ym ? empNames() : []);
    d.at = Date.now();
    ui.chk[ym] = d;
    return d;
  }).catch(function(e){
    ui.chk[ym] = { at: Date.now(), err: Store.nippoErrText(e) };
    return ui.chk[ym];
  }).then(function(d){
    if (ui.ym !== ym || !Store.db) return d;
    /* 画面を開いた時の照合で、日報が直されていたら、そのまま入れ直す（ファイルから入れた月と、締めた月は、知らせるだけ） */
    if (auto && !d.err && !d.same && fresh.length && !M.closed && m.nippo.src === "日報アプリ") {
      autoPut(ym, fresh).catch(function(){ if (Store.db && ui.ym === ym) { M.issues = issues(); render(); } });
      return d;
    }
    M.issues = issues(); render();
    return d;
  });
}
/* 画面を出した時に、前の照合から時間がたっていたら、もう一度たしかめる */
function maybeCheck(){
  if (ui.tab === "home") loadGate();
  if (["home", "people"].indexOf(ui.tab) >= 0) loadRoster();
  if (["home", "time", "pay"].indexOf(ui.tab) < 0) return;
  autoFetch();
  if (!canCheck()) return;
  var c = ui.chk[ui.ym];
  if (c && (c.busy || Date.now() - c.at < CHK_EVERY)) return;
  checkNippo(true);
}
function updHtml(){
  var m = mo(), u = m && m.nippo && m.nippo.upd;
  if (!u || M.closed) return "";
  return '<div class="warnbox">日報が直されたので、自動で取り込み直しました（' + dt(u.at) + '）。勤怠が変わった人：' + esc(u.names.join("・")) + ' <button class="btn s" data-act="ackUpd">確認しました</button></div>';
}
function chkHtml(){
  if (!canCheck()) {
    var au = ui.auto[ui.ym];
    if (!au || M.hasNippo || M.closed || !nippoLinked()) return "";
    return '<div class="chkline"><span class="muted">' + (au.busy ? "日報アプリから読んでいます…" : (au.err ? esc(au.err) : (au.none ? "日報アプリに、この月の日報はまだありません。" : ""))) + '</span></div>';
  }
  var c = ui.chk[ui.ym], btn = '<button class="btn o s" data-act="chkNippo">日報アプリと照合</button>';
  if (!c || (c.busy && !c.at)) return '<div class="chkline"><span class="muted">' + (c ? "日報アプリと照合しています…" : "日報アプリとの照合は、まだです。") + '</span>' + (c ? "" : btn) + '</div>';
  if (c.err) return '<div class="chkline"><span class="muted">' + esc(c.err) + '</span>' + btn + '</div>';
  if (c.same) return '<div class="chkline"><span class="chip ok">日報アプリと一致</span><span class="muted">' + dt(c.at) + ' に確認</span>' + btn + '</div>';
  var who = c.affected.length ? "社員 " + c.affected.length + "人の勤怠が変わります：" + c.affected.slice(0, 8).join("・") + (c.affected.length > 8 ? " ほか" : "") + "。" : "社員の勤怠は変わりません（協力会社の方の日報だけが変わっています）。";
  var what = "取り込んだあとに、日報が変わっています（追加・修正 " + c.add + "件／削除・修正前 " + c.del + "件）。" + who;
  var again = ' <button class="btn o s" data-act="chkNippo">もう一度照合</button>';
  if (M.closed) return '<div class="warnbox">' + esc(what.replace("取り込んだあとに", "締めたあとに")) + (c.affected.length ? " 直す時は、給与計算で「締めを解除」してから、取り込み直します。" : "") + again + '</div>';
  return '<div class="warnbox">' + esc(what) + ' <button class="btn s" data-act="fetchNippo">取り込み直す</button>' + again + '</div>';
}
function readJsonFile(file, cb){
  var fr = new FileReader();
  fr.onload = function(){ var o = null; try { o = JSON.parse(fr.result); } catch (e) {} if (!o) toast("ファイルを読めませんでした（JSON の形ではないようです）"); else cb(o); };
  fr.readAsText(file);
}

/* ================= 押された時 ================= */
var act = {
  mon: function(d){ setMonth(KQ.ymAdd(ui.ym, Number(d.n))); },
  go: function(d){ go(d.tab, d.sel || null); },
  sel: function(d){ ui.sel = ui.sel === d.id ? null : d.id; ui.edit = null; render(); },
  slipTab: function(d){ ui.slipTab = d.k; render(); },
  payFilter: function(d){ ui.payFilter = d.k; render(); },
  setupTab: function(d){ ui.setupTab = d.k; render(); },
  print: function(){ doPrint(); },
  lockNow: function(){
    var go2 = function(){ ui.empDirty = false; ui.lawDirty = false; ui.emp = null; ui.law = null; ui.pick = null; M = null; Y = null; NX = null; TX = null; Store.lockNow(); gate().catch(function(){ toast("つながりませんでした。インターネットを確かめてください。"); }); };
    if (ui.empDirty || ui.lawDirty) ask("保存していない変更があります", "変更を破棄して、画面をロックしますか？", "破棄する", true).then(function(ok){ if (ok) go2(); }); else go2();
  },
  changePin: function(){ viewSetPin(true); },
  gateOpen: function(){ ui.setupTab = "data"; go("setup"); },
  devDrop: function(d){
    var v = Store.devices[d.id]; if (!v) return;
    ask(v.name + " を外しますか？", "外したパソコンは、もう一度番号を入れるまで、中を見られなくなります。\n\n番号を知っている人を止めたい時は、外すだけでは足りません。暗証番号も変えてください。", "外す", true).then(function(ok){
      if (!ok) return;
      Store.setDevice(d.id, null).then(function(){ Store.log("使えるパソコンから外した：" + v.name); render(); toast(v.name + " を外しました"); }, function(){ toast("外せませんでした。インターネットを確かめてください"); });
    });
  },
  devSeen: function(){ Object.keys(Store.devices).forEach(function(k){ if (Store.devices[k].fresh && k !== Store.me()) Store.setDevice(k, { fresh: null }); }); render(); },
  gateReset: function(){ Store.resetTries().then(function(){ Store.log("番号のまちがいの回数を0に戻した"); render(); toast("受付を元に戻しました"); }, function(){ toast("戻せませんでした。インターネットを確かめてください"); }); },

  fetchNippo: function(){
    toast("日報アプリから読み込み中…");
    Store.fetchNippo(ui.ym).then(function(rows){ applyRows(rows, "日報アプリ"); })
      .catch(function(e){ toast(Store.nippoErrText(e)); });
  },
  ackUpd: function(){ var m = mo(); if (!m || !m.nippo) return; delete m.nippo.upd; Store.set(["months", ui.ym, "nippo", "upd"], null); refresh(); },
  rosterLoad: function(){ loadRoster(true); render(); },
  pickOpen: function(){ var D = roster(); if (!D) return; ui.pick = {}; render(); },
  pickClose: function(){ ui.pick = null; render(); },
  pickAll: function(d){ var D = roster(); D.add.concat(D.skipped).forEach(function(w){ ui.pick[w.name] = d.v === "1"; }); render(); },
  pickSave: function(){
    var D0 = roster(); if (!D0 || !ui.pick || ui.pickBusy) return;
    var pick = picked(D0); ui.pickBusy = true;
    /* 書く前に、社員をサーバーから読み直す（別のパソコンで、もう入れて金額まで入力した人を、空で上書きしないため） */
    Store.reloadEmployees().then(function(){
      var D = roster(), all = D.add.concat(D.skipped), n = 0, skip = [];
      all.forEach(function(w, i){
        if (!pick[w.name]) { if (w.name in pick) skip.push(w.name); return; }
        /* id は日報の名簿の番号から作る（2台のパソコンで同時に押しても、同じ人が2人にならない） */
        var id = "n_" + String(w.key).replace(/[^\w-]/g, "_"); if (Store.db.employees[id]) id = "e" + (Date.now() + i).toString(36);
        var e = KQ.newEmployee(id); e.name = w.name; e.nippoName = w.name; e.dept = w.joch || "";
        Store.set(["employees", id], e); n++;
      });
      Store.set(["settings", "nippoSkip"], skip);
      Store.log("日報の名簿から、社員を " + n + "人入れた（対象外 " + skip.length + "人）");
      ui.pick = null; refresh();
      toast(n ? n + "人を社員に入れました。氏名を選んで、給与の形と金額を入れてください" : "対象外にしました");
    }).catch(function(){ toast("社員を読み込めませんでした。インターネットを確かめて、もう一度押してください"); }).then(function(){ ui.pickBusy = false; });
  },
  chkNippo: function(){
    ui.chk[ui.ym] = { busy: true }; render();
    checkNippo().then(function(c){ if (c && !c.err) toast(c.same ? "日報アプリと一致しています" : "日報が変わっています。内容を確かめてください"); });
  },
  addAllFromNippo: function(){
    var list = M.unmatched.filter(isMine).map(function(u){ return u.n; });
    if (!list.length) return;
    ask("自社の " + list.length + "人を、社員に追加しますか？", list.slice(0, 30).join("・") + (list.length > 30 ? " ほか" : "") +
      "\n\n名前だけを、日報と同じ字で登録します。給与の形・金額・保険などは、あとで「社員」の画面で1人ずつ入れます。", "追加する").then(function(ok){
      if (!ok) return;
      var t0 = Date.now();
      list.forEach(function(n, i){
        var e = KQ.newEmployee("e" + (t0 + i).toString(36)); e.name = n; e.nippoName = n;
        Store.set(["employees", e.id], e);
      });
      Store.log("日報の氏名から、社員を " + list.length + "人追加した");
      refresh(); toast(list.length + "人を追加しました。「社員」の画面で、給与の形と金額を入れてください");
    });
  },
  sampleNippo: function(){ applyRows(window.KQ_SAMPLE.nippoRows(ui.ym, Store.db.settings), "サンプルの日報"); },
  addFromNippo: function(d){
    var e = KQ.newEmployee("e" + Date.now().toString(36)); e.name = d.name; e.nippoName = d.name; e._new = true;
    ui.emp = e; go("people");
  },

  editLine: function(d){ ui.edit = d.id; render(); },
  resetLine: function(d){
    if (ui.tab === "bonus") {
      var b = curBonus(), row = b && b.rows && b.rows[ui.sel];
      if (row) { if (d.id === "s_tax") delete row.tax; else if (row.items) delete row.items[d.id]; saveBonus(b); }
      ui.edit = null; Y = null; render(); return;
    }
    var man = manOf(ui.sel);
    if (d.id === "s_tax") delete man.tax; else if (man.items) delete man.items[d.id];
    ui.edit = null; saveMan(ui.sel); refresh();
  },
  close: function(){
    var stop0 = M.issues.filter(function(i){ return i.level === "stop"; });
    if (stop0.length) { toast(stop0[0].text); return; }
    /* 締める直前に、もう一度、今の日報とくらべる（取り込んだあとに直されていたら、止める） */
    var ym0 = ui.ym;
    (canCheck() ? checkNippo() : Promise.resolve(null)).then(function(ck){
      if (ui.ym !== ym0 || ui.tab !== "pay") return;
      act.close2(ck);
    });
  },
  close2: function(ck){
    var stop = M.issues.filter(function(i){ return i.level === "stop"; });
    if (stop.length) { toast(stop[0].text); return; }
    var n = M.issues.length, au = auditNow();
    if (!au.ok) { toast("検算が合わない項目があります：" + au.checks.filter(function(c){ return !c.ok; })[0].name + "。一覧の下の「検算」を確かめてください"); return; }
    var tt = totals(), big = M.people.filter(function(p){ var pv = M.prev && M.prev[p.emp.id]; return pv && bigDiff(p.slip.net, num(pv.net)); }).length;
    var nippoNote = !ck ? "" : (ck.err ? "\n日報アプリと照合できませんでした（取り込んだ時の日報で締めます）。" : (ck.same ? "\n日報アプリと一致しています。" : "\n日報は変わっていますが、社員の勤怠は同じです。"));
    ask(KQ.ymLabel(ui.ym) + "分を締めますか？", M.people.length + "人　支給 " + yen(tt.gross) + "円　差引支給額 " + yen(tt.net) + "円" +
      (n ? "\n要確認が " + n + "件残っています。" : "") + (big ? "\n前月から大きく変わった人が " + big + "人います。" : "") + nippoNote +
      "\n\n締めると、この月の勤怠と給与は修正できなくなります（「締めを解除」で戻せます）。", "締める").then(function(ok){
      if (!ok) return;
      var fin = { at: Date.now(), by: Store.who(), people: M.people.map(function(p){ var e = clone(p.emp); delete e._new; return { emp: e, slip: clone(p.slip) }; }) };
      Store.set(["months", ui.ym, "final"], fin);
      Store.set(["months", ui.ym, "status"], "closed");
      Store.log(KQ.ymLabel(ui.ym) + "を締めた（" + fin.people.length + "人）");
      var S0 = Store.db.settings, pd0 = KQ.payDate(ui.ym, S0).slice(0, 7), keys = { ym: ui.ym, payYm: pd0, premYm: S0.company.shahoMonth === "pay" ? pd0 : ui.ym }, nf = 0;
      Object.keys(Store.db.employees).forEach(function(id){ var f = KQ.foldPlans(Store.db.employees[id], keys); if (f) { Store.set(["employees", id], f); nf++; } });
      if (nf) { Store.log("予約していた変更を、社員の情報に反映した（" + nf + "人）"); if (ui.emp && !ui.empDirty && Store.db.employees[ui.emp.id]) ui.emp = clone(Store.db.employees[ui.emp.id]); }
      ui.edit = null; refresh(); toast(KQ.ymLabel(ui.ym) + "を締めました");
    });
  },
  reopen: function(){
    ask(KQ.ymLabel(ui.ym) + "の締めを解除しますか？", "外すと、今の設定と社員の情報で計算し直します。締めた時と金額が変わることがあります。すでに明細を渡している場合は、注意してください。", "締めを解除", true).then(function(ok){
      if (!ok) return;
      Store.set(["months", ui.ym, "status"], "open");
      Store.set(["months", ui.ym, "final"], null);
      Store.log(KQ.ymLabel(ui.ym) + "の締めを解除した");
      refresh();
    });
  },

  checkAll: function(d){ ui.checked = {}; if (d.v === "0") M.people.forEach(function(p){ ui.checked[p.emp.id] = false; }); render(); },
  csvPay: function(){ var T = KQ.payTable(M.people.map(function(p){ return p.slip; })); saveFile("給与一覧_" + ui.ym + ".csv", KQ.toCsv([T.head].concat(T.body).concat([T.total]))); },
  xlsAll: function(){ xlsAll(); },
  xlsPay: function(){ saveXlsx("給与一覧_" + ui.ym + ".xlsx", [RP.sheetPay(M, ui.ym)]); },
  xlsTime: function(){ saveXlsx("時間一覧_" + ui.ym + ".xlsx", [RP.sheetTime(M, Store.db.settings, ui.ym)]); },
  xlsBook: function(){ saveXlsx("出勤簿_" + ui.ym + ".xlsx", [RP.sheetDaily(M, ui.ym)]); },
  xlsCash: function(){ saveXlsx("手取りの一覧_" + ui.ym + ".xlsx", [RP.sheetKinshu(M)]); },
  xlsYear: function(){
    var year = ui.year || payYearOf(ui.ym);
    loadYear(year).then(function(y){
      saveXlsx("給与_年間集計_" + year + ".xlsx", [RP.sheetYear(y.L), RP.sheetLedger(y.L), RP.sheetRemit(y.L), RP.sheetBonus(Store.db, year), RP.sheetOt(y.W), RP.sheetEmployees(Store.db)].filter(Boolean));
    });
  },
  year: function(d){ ui.year = (ui.year || payYearOf(ui.ym)) + Number(d.n); ui.otYear = null; Y = null; render(); },
  yearTab: function(d){ ui.yearTab = d.k; render(); },
  otYear: function(d){ ui.otYear = (ui.otYear || otYearOf(ui.ym)) + Number(d.n); Y = null; render(); },

  newBonus: function(){
    var b = { id: "b" + Date.now().toString(36), name: "賞与", payDate: today(), status: "open", rows: {} };
    Store.db.bonuses = Store.db.bonuses || {};
    saveBonus(b); Store.log("賞与を足した"); ui.bonus = b.id; ui.bonusSlips = false; ui.sel = null; Y = null; render();
  },
  pickBonus: function(d){ ui.bonus = d.id; ui.bonusSlips = false; ui.sel = null; ui.edit = null; render(); },
  bonusSlips: function(){ ui.bonusSlips = !ui.bonusSlips; render(); },
  closeBonus: function(){
    var b = curBonus(); if (!b) return;
    var run = RP.bonusRun(Store.db, b), paid = run.people.filter(function(p){ return num(p.slip.gross) > 0; });
    if (!paid.length) { toast("賞与の金額が、まだ1人も入っていません"); return; }
    ask("「" + (b.name || "賞与") + "」を締めますか？", "締めると、金額を修正できなくなります（あとで「締めを解除」こともできます）。" + paid.length + "人分です。", "締める").then(function(ok){
      if (!ok) return;
      b.final = { at: Date.now(), by: Store.who(), people: paid.map(function(p){ return { emp: clone(p.emp), slip: clone(p.slip) }; }) };
      b.status = "closed"; saveBonus(b); Store.log("賞与を締めた：" + (b.name || "賞与") + "（" + paid.length + "人）"); Y = null; render();
    });
  },
  reopenBonus: function(){
    var b = curBonus(); if (!b) return;
    ask("締めを解除しますか？", "外すと、今の設定と社員の情報で計算し直します。金額が変わることがあります。", "締めを解除", true).then(function(ok){
      if (!ok) return;
      b.status = "open"; delete b.final; saveBonus(b); Store.log("賞与の締めを解除した：" + (b.name || "賞与")); Y = null; render();
    });
  },
  delBonus: function(){
    var b = curBonus(); if (!b) return;
    ask("この賞与を消しますか？", "「" + (b.name || "賞与") + "」（" + b.payDate + "）に入れた金額が、すべて消えます。", "消す", true).then(function(ok){
      if (!ok) return;
      Store.set(["bonuses", b.id], null); Store.log("賞与を消した：" + (b.name || "賞与")); ui.bonus = null; ui.sel = null; Y = null; render();
    });
  },
  xlsBonus: function(){
    var b = curBonus(), sh = b && RP.sheetBonus(Store.db, Number(String(b.payDate).slice(0, 4)));
    if (!sh) { toast("賞与の金額が、まだ入っていません"); return; }
    saveXlsx("賞与_" + String(b.payDate).slice(0, 4) + ".xlsx", [sh]);
  },

  csvTime: function(){ saveFile("時間一覧_" + ui.ym + ".csv", KQ.toCsv(KQ.timeTable(M.people, Store.db.settings, ui.ym))); },

  newEmp: function(){ leaveEmp(function(){ var e = KQ.newEmployee("e" + Date.now().toString(36)); e._new = true; ui.emp = e; render(); }); },
  pickEmp: function(d){ if (ui.emp && ui.emp.id === d.id) return; leaveEmp(function(){ ui.emp = clone(Store.db.employees[d.id]); render(); }); },
  cancelEmp: function(){ leaveEmp(function(){ ui.emp = null; render(); }); },
  saveEmp: function(){
    var e = ui.emp, isNew = !!e._new;
    e.name = String(e.name || "").trim(); e.nippoName = String(e.nippoName || "").trim() || e.name;
    if (!e.name) { toast("名前を入れてください"); return; }
    var dup = Object.keys(Store.db.employees).some(function(k){ var o = Store.db.employees[k]; return o.id !== e.id && (o.nippoName || o.name) === e.nippoName; });
    if (dup) { toast("「日報アプリ上の氏名」が同じ社員が、すでに登録されています：" + e.nippoName); return; }
    /* 予約がもう始まっている項目は、ここで直しても計算に使われない。先に知らせる */
    var old = Store.db.employees[e.id], S1 = Store.db.settings, pd1 = KQ.payDate(ui.ym, S1).slice(0, 7), k1 = { ym: ui.ym, payYm: pd1, premYm: S1.company.shahoMonth === "pay" ? pd1 : ui.ym };
    if (old && e.plan && e.plan.length) {
      var chg = { jumin: num(old.jumin) !== num(e.jumin) || num(old.juminJune) !== num(e.juminJune), dep: String(old.dep) !== String(e.dep), pay: num(old.base) !== num(e.base) || old.payType !== e.payType,
        std: num(old.shaho && old.shaho.kenpoStd) !== num(e.shaho && e.shaho.kenpoStd) || num(old.shaho && old.shaho.koseiStd) !== num(e.shaho && e.shaho.koseiStd) };
      var hit = e.plan.filter(function(p){ return chg[p.kind] && p.from <= KQ.planKey(p.kind, k1); })[0];
      if (hit) { toast(KQ.PLAN_KINDS[hit.kind] + "は、予約（" + KQ.planText(hit) + "）が使われています。直す時は、下の「予約されている変更」を取り消してから保存してください"); return; }
    }
    delete e._new;
    if (!e.shaho) e.shaho = { on: false };
    Store.set(["employees", e.id], clone(e));
    Store.log((isNew ? "社員を追加：" : "社員を変更：") + e.name);
    ui.emp = clone(e); ui.empDirty = false; refresh(); toast("保存しました");
  },

  planOk: function(){
    var L = ui.plan; if (!L) return; ui.plan = null;
    Store.applyCompany(L).then(function(){ Store.log("会社の決まりファイルを入れた：" + L.name + "（" + L.list.length + "か所）"); refresh(); toast("会社の決まりを入れました"); }, function(){ refresh(); toast("保存できませんでした。インターネットを確かめて、もう一度入れてください"); });
  },
  planNo: function(){ ui.plan = null; render(); },
  addSpecial: function(){ Store.db.settings.rules.special.push({ kind: "lead", where: "", who: "", unit: 0, others: "std" }); saveSettings("現場ごとの特別な手当を追加"); },
  addRow: function(d){
    var list = getPath(Store.db.settings, d.path), last = list[list.length - 1] || {}, row = clone(last);
    row.from = (d.path === "rules.dayHours" || d.path === "rules.minWage") ? today() : today().slice(0, 7);
    list.push(row); saveSettings("行を追加");
  },
  delRow: function(d){
    var list = getPath(Store.db.settings, d.path), i = Number(d.i), name = list[i] && (list[i].name || list[i].from || [list[i].where, list[i].who].filter(Boolean).join("・") || "");
    ask("この行を削除しますか？", String(name), "消す", true).then(function(ok){ if (!ok) return; list.splice(i, 1); saveSettings("行を削除：" + name); });
  },
  addItem: function(d){
    var ded = d.side === "ded";
    Store.db.settings.payItems.push({ id: "c_" + Date.now().toString(36), name: ded ? "新しい控除" : "新しい手当", type: d.type, side: d.side, taxable: true, koyo: true, on: true });
    saveSettings("手当を追加"); toast("最も下に足しました。名前を入れてください。");
  },

  backup: function(){
    Store.exportAll().then(function(o){ saveFile("給与バックアップ_" + today() + ".json", JSON.stringify(o)); Store.log("バックアップを保存した"); })
      .catch(function(){ toast("バックアップを作れませんでした"); });
  },
  resetDemo: function(){
    ask("サンプルを入れ直しますか？", "今、このブラウザに入っているものは、すべて消えます。", "入れ直す", true).then(function(ok){ if (!ok) return; Store.resetLocal("demo"); boot(); toast("サンプルを入れ直しました"); });
  },
  resetEmpty: function(){
    ask("すべて消して、空から始めますか？", "サンプルの社員・日報が消えて、何も入っていない状態になります。設定は、はじめの形に戻ります。", "空にする", true).then(function(ok){ if (!ok) return; Store.resetLocal("empty"); boot(); toast("空にしました。社員を登録所から始めます。"); });
  }
};

root.addEventListener("click", function(ev){
  var t = ev.target.closest("[data-act]");
  if (!t || t.disabled) return;
  var fn = act[t.dataset.act];
  if (fn) fn(t.dataset, t, ev);
});
root.addEventListener("keydown", function(ev){
  if (ev.key !== "Enter" && ev.key !== " ") return;
  var t = ev.target;
  if (t.matches && t.matches("tr.pick")) { ev.preventDefault(); t.click(); }
  else if (t.matches && t.matches("label.btn")) { ev.preventDefault(); var f = t.querySelector("input[type=file]"); if (f) f.click(); }
});
root.addEventListener("change", function(ev){
  var t = ev.target, d = t.dataset;
  if (d.dev != null) {
    var dn = t.value.trim().slice(0, 20); if (!dn || !Store.devices[d.dev]) { render(); return; }
    Store.setDevice(d.dev, { name: dn }).then(function(){ render(); toast("名前を変えました"); }, function(){ toast("保存できませんでした"); }); return;
  }
  if (d.pick != null && ui.pick) { ui.pick[d.pick] = t.checked; renderPick(d.pick); return; }
  if (t.id === "nippoFile" && t.files[0]) { readJsonFile(t.files[0], function(o){ applyRows(Store.rowsFromJson(o, ui.ym), "ファイル"); }); return; }
  if (t.id === "companyFile" && t.files[0]) {
    var cf = new FileReader();
    cf.onload = function(){
      var o = null; try { o = JSON.parse(cf.result); } catch (e) {}
      var L = KQ.companyPlan(Store.db.settings, Store.db.employees, o);
      if (!L.ok) { toast("会社の決まりファイルではないようです"); t.value = ""; return; }
      ui.plan = L; render();
    };
    cf.readAsText(t.files[0]); return;
  }
  if (t.id === "restoreFile" && t.files[0]) {
    readJsonFile(t.files[0], function(o){
      ask("バックアップから戻しますか？", "今のデータは、ファイルの内容で置きかわります。", "戻す", true).then(function(ok){
        if (!ok) return;
        Store.importAll(o).then(function(){ Store.log("バックアップから戻した"); boot(); toast("戻しました"); }).catch(function(e){ toast(e.message || "戻せませんでした"); });
      });
    });
    return;
  }
  if (t.id === "lawFile" && t.files[0]) {
    readJsonFile(t.files[0], function(o){
      var r = LAW.importFile(Store.db.settings, o);
      if (!r.ok) { toast(r.error); return; }
      if (!r.notes.length) { toast("このファイルの内容は、すでに全部入っています"); return; }
      ask("更新ファイルを読み込みますか？", r.notes.slice(0, 12).join("\n") + (r.notes.length > 12 ? "\nほか " + (r.notes.length - 12) + "件" : ""), "読み込む").then(function(ok){
        if (!ok) return;
        Store.db.settings = r.settings; saveSettings("更新ファイルを読み込んだ（" + r.notes.length + "件）"); toast(r.notes.length + "件を更新しました");
      });
    });
    return;
  }
  if (ui.law && (d.lawn || d.laws || d.lawb || d.lawg)) {
    var E = ui.law, lv = lawNumIn(t.value);
    if (d.lawn) E.draft.name = t.value;
    else if (d.laws) E.draft.scalars[d.laws] = lv;
    else if (d.lawb) { var bp = d.lawb.split("|"); E.draft.blocks[bp[0]][Number(bp[1])][Number(bp[2])] = lv; }
    else { var gp = d.lawg.split("|"), gi = Number(gp[1]);
      if (gp[0] === "std" || gp[0] === "low") E.draft[gp[0]][gi] = lv; else if (gp[0] === "koseiMin") E.draft.koseiMin = lv; else if (gp[0] === "cap0") E.draft.cap[gi][0] = String(t.value).trim(); else E.draft.cap[gi][1] = lv; }
    ui.lawDirty = true; renderKeep(); return;
  }
  if (d.njfrom) { ui.njFrom = ui.njFrom || {}; if (t.value) ui.njFrom[d.njfrom] = t.value; render(); return; }
  if (d.njd) { var np = d.njd.split("|"), nk = ui.njKind || "jumin"; ui.njDraft = ui.njDraft || {}; ui.njDraft[nk] = ui.njDraft[nk] || {}; var nr = ui.njDraft[nk][np[0]] = ui.njDraft[nk][np[0]] || {}; nr[np[1]] = t.value === "" ? "" : Number(t.value); return; }
  if (d.cmp) {
    var cp = d.cmp.split("|"), crow = clone(cmpRows()[cp[0]] || {});
    if (t.value === "") delete crow[cp[1]]; else crow[cp[1]] = Number(t.value);
    cmpSave(cp[0], crow); renderKeep(); return;
  }
  if (d.chk) { ui.checked = ui.checked || {}; ui.checked[d.chk] = t.checked; render(); return; }
  if (d.ui) { ui[d.ui] = t.value; render(); return; }
  if (d.bon || d.brow || d.bman) {
    var b = curBonus();
    if (!b || b.status === "closed") return;
    if (d.bon) {
      if (d.bon === "payDate" && !t.value) { render(); return; }
      b[d.bon] = t.value;
    } else {
      var id = d.brow || ui.sel;
      b.rows = b.rows || {};
      var row = b.rows[id] || (b.rows[id] = {});
      if (d.brow) { if (t.value === "") delete row[d.k]; else row[d.k] = Number(t.value); }
      else { setPath(row, d.bman, valOf(t)); ui.edit = null; }
      if (!Object.keys(row).length) delete b.rows[id];
    }
    saveBonus(b); Y = null;
    /* 表の中を Tab で進んでいる時に、書きかえで入力の場所を見失わないようにする */
    setTimeout(function(){
      var ae = document.activeElement, key = ae && ae.dataset && ae.dataset.brow ? [ae.dataset.brow, ae.dataset.k] : null;
      render();
      if (key) { var el = root.querySelector('[data-brow="' + key[0] + '"][data-k="' + key[1] + '"]'); if (el) { el.focus(); el.select(); } }
    }, 0);
    return;
  }
  if (d.nen) {
    var ny = nenYear(), nid = ui.nenSel;
    if (!nid) return;
    var ninp = nenInp(ny, nid), nv = valOf(t);
    if (ninp.done) return;
    setPath(ninp, d.nen, nv === false ? "" : nv);
    saveNen(ny, nid);
    setTimeout(function(){
      var ae = document.activeElement, key = ae && ae.dataset ? ae.dataset.nen : null;
      render();
      if (key) { var el = root.querySelector('[data-nen="' + key + '"]'); if (el && el.focus) { el.focus(); if (el.select && el.type !== "checkbox") el.select(); } }
    }, 0);
    return;
  }
  if (d.set) {
    var v = valOf(t);
    if (d.t === "list") v = String(t.value).split(/[、,\s]+/).filter(Boolean);
    if (v === "" && d.t === "num") v = 0;
    if (v === "" && (t.type === "date" || t.type === "month")) { render(); return; }   /* 日付を空にはしない */
    var ks = d.set.split("."), o = Store.db.settings;
    for (var i = 0; i < ks.length - 1; i++) o = o[ks[i]];
    o[ks[ks.length - 1]] = v;
    saveSettings(d.set);
    return;
  }
  if (d.emp && ui.emp) {
    var v2 = valOf(t);
    if (d.emp === "dep") ui.emp.dep = v2 === "" ? null : v2;
    else if (d.emp.indexOf(".") > 0) setPath(ui.emp, d.emp, v2);          /* 空にしたら、その項目を消す */
    else ui.emp[d.emp] = (v2 === "" && d.t === "num") ? 0 : v2;
    ui.empDirty = true;
    if (d.rerender) render();
    return;
  }
  if (d.man && ui.sel && !M.closed) {
    var man = manOf(ui.sel), mv = valOf(t);
    setPath(man, d.man, mv);
    ui.edit = null;
    saveMan(ui.sel); refresh();
  }
});
root.addEventListener("input", function(ev){
  if (ev.target.id === "q") { ui.q = ev.target.value; applyFilter(); }
});
document.addEventListener("keydown", function(ev){
  if (!Store.db || !M || overlay.innerHTML || ev.ctrlKey || ev.metaKey || ev.altKey) return;
  var t = ev.target, typing = t && t.matches && t.matches("input,select,textarea");
  if (typing) {
    if (ev.key === "Escape") { if (t.id === "q" && t.value) { t.value = ""; ui.q = ""; applyFilter(); } t.blur(); }
    else if (t.id === "q" && (ev.key === "ArrowDown" || ev.key === "Enter")) { var first = root.querySelector("tr.pick:not([hidden])"); if (first) { ev.preventDefault(); first.focus(); if (!first.classList.contains("sel")) first.click(); } }
    return;
  }
  if (ev.key === "/") { var q = document.getElementById("q"); if (q) { ev.preventDefault(); q.focus(); q.select(); } return; }
  if (ev.key === "[" || ev.key === "]") { ev.preventDefault(); setMonth(KQ.ymAdd(ui.ym, ev.key === "[" ? -1 : 1)); return; }
  if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
    var rows = Array.prototype.slice.call(root.querySelectorAll("tr.pick:not([hidden])"));
    if (!rows.length) return;
    var cur = rows.indexOf(root.querySelector("tr.pick.sel")), nx = cur < 0 ? 0 : Math.max(0, Math.min(rows.length - 1, cur + (ev.key === "ArrowDown" ? 1 : -1)));
    ev.preventDefault();
    if (nx !== cur) { var id = rows[nx].dataset.id; rows[nx].click(); var again = root.querySelector('tr.pick[data-id="' + id + '"]'); if (again) { again.focus(); again.scrollIntoView({ block: "nearest" }); } }
    return;
  }
  if (ev.key === "Escape") {
    if (ui.tab === "people" && ui.emp) { ui.emp = null; render(); }
    else { var sel = root.querySelector("tr.pick.sel"); if (sel) sel.click(); }
  }
});
window.addEventListener("hashchange", function(){
  var t = location.hash.replace("#", "");
  if (TABS.indexOf(t) < 0) t = "home";
  if (ui.empDirty && ui.emp && ui.tab === "people" && t !== "people") {
    location.hash = "people";
    leaveEmp(function(){ ui.emp = null; location.hash = t; });
    return;
  }
  if (ui.law && ui.lawDirty && ui.tab === "nenji" && t !== "nenji") {
    location.hash = "nenji";
    ask("保存していない変更があります", "直している途中の表を破棄しますか？", "破棄する", true).then(function(ok){ if (ok) { ui.law = null; ui.lawDirty = false; location.hash = t; } });
    return;
  }
  if (t !== "nenji") { ui.law = null; ui.lawDirty = false; }
  ui.tab = t; ui.edit = null;
  if (Store.db) { render(); window.scrollTo(0, 0); }
});

/* ================= 年末調整 ================= */
var NE = window.KQ_NENCHO, TD = window.KQ_TODOKE, NX = null, TX = null;
function nenYear(){ return ui.nenYear || payYearOf(ui.ym); }
function wareki(y){ return "令和" + (y - 2018) + "年"; }
function yearBar(actName, y, label){
  return '<div class="yr noprint"><button data-act="' + actName + '" data-n="-1" aria-label="前の年">‹</button><div class="ym">' + esc(label || (y + "年")) +
    '</div><button data-act="' + actName + '" data-n="1" aria-label="次の年">›</button></div>';
}
function loadNen(year){
  var S = Store.db.settings;
  return Store.loadMonths(RP.payYearMonths(year, S)).then(function(){
    var L = RP.yearLedger(Store.db, year);
    NX = { year: year, L: L, rows: NE.run(Store.db, L, year) };
    return NX;
  });
}
function nenStore(year){ var k = NE.key(year); Store.db.nencho = Store.db.nencho || {}; return Store.db.nencho[k] || (Store.db.nencho[k] = {}); }
function nenInp(year, id){ var st = nenStore(year); return st[id] || (st[id] = {}); }
function saveNen(year, id){
  var st = nenStore(year), v = st[id] || {};
  ["dep", "sho"].forEach(function(k){ if (v[k] && !Object.keys(v[k]).length) delete v[k]; });
  if (NX && NX.year === year) NX.rows = NE.run(Store.db, NX.L, year);      /* 申告書の数字だけが変わった時は、その場で計算し直す */
  return Store.set(["nencho", NE.key(year), id], Object.keys(v).length ? clone(v) : null);
}
/* 年末調整の金額を入れる給与：その年の最後の支払い（12月払い）か、次の年の最初の支払い（1月払い） */
function nenMonths(year){
  var S = Store.db.settings, a = RP.workYmOfPay(year + "-12", S), b = RP.workYmOfPay((year + 1) + "-01", S), out = [];
  if (a) out.push([a, jdate(KQ.payDate(a, S)) + "払い（" + KQ.ymLabel(a) + "分の給与）"]);
  if (b) out.push([b, jdate(KQ.payDate(b, S)) + "払い（" + KQ.ymLabel(b) + "分の給与）"]);
  return out;
}
function diffText(d){ return d < 0 ? "還付 " + yen(-d) + " 円" : (d > 0 ? "不足 " + yen(d) + " 円" : "0 円"); }
function nenChip(x){
  if (x.skip) return '<span class="chip mute">対象外</span>';
  if (!x.res.ok) return '<span class="chip mute">対象外</span>';
  if (x.done) return '<span class="chip ok">確定</span>' + (x.live.ok && x.live.diff !== x.res.diff ? ' <span class="chip warn">確定後に変更あり</span>' : "") + (x.settled ? ' <span class="chip mute">反映済</span>' : "");
  return '<span class="chip warn">未確定</span>';
}
function viewNencho(){
  var year = nenYear(), tb = NE.table(year);
  var h = topHtml("年末調整", wareki(year) + "分（支払日が " + year + "年の給与・賞与）", yearBar("nenYear", year) + '<button class="btn noprint" data-act="xlsNen">Excel出力</button>');
  if (!NX || NX.year !== year) {
    if (!ui.nenLoading) { ui.nenLoading = true; loadNen(year).then(function(){ ui.nenLoading = false; render(); }).catch(function(){ ui.nenLoading = false; toast("読み込めませんでした"); }); }
    return h + '<p class="muted">読み込み中…</p>';
  }
  var rows = NX.rows, tabs = [["calc", "計算する"], ["list", "一覧表"], ["gensen", "源泉徴収票"]];
  ui.nenTab = ui.nenTab || "calc";
  if (!tb.exact) h += '<div class="warnbox noprint">' + year + '年分の表は未登録のため、<b>' + esc(tb.t.name) + '</b>の基準で計算しています。国税庁の「' + wareki(year) + '分 年末調整のしかた」が公表されたら、表を更新してください。</div>';
  h += '<div class="tabs noprint" role="tablist">' + tabs.map(function(t){ return '<button role="tab" aria-selected="' + (ui.nenTab === t[0]) + '" class="' + (ui.nenTab === t[0] ? "on" : "") + '" data-act="nenTab" data-k="' + t[0] + '">' + t[1] + '</button>'; }).join("") + '</div>';
  if (!rows.length) return h + '<div class="empty">この年に支払った給与は、まだありません。</div>';
  var open = NX.L.months.filter(function(c){ return c.has && !c.closed; }).length;
  if (ui.nenTab === "calc") {
    if (open) h += '<div class="warnbox noprint">未締めの月が ' + open + 'か月あります。年末調整は、年内の給与をすべて締めてから確定します。</div>';
    var trs = rows.map(function(x){
      var r = x.res;
      return '<tr class="pick' + (ui.nenSel === x.emp.id ? " sel" : "") + '" data-act="nenSel" data-id="' + esc(x.emp.id) + '" tabindex="0"><td class="nm">' + esc(x.emp.name) + '<small>' + x.months + 'か月分</small></td><td>' + yen(r.gross) +
        '</td><td>' + (x.skip || !r.ok ? "" : yen(r.nenzei)) + '</td><td>' + (x.skip || !r.ok ? "" : '<b class="' + (r.diff < 0 ? "minus" : "") + '">' + yen(r.diff) + '</b>') + '</td><td class="l">' + nenChip(x) + '</td></tr>';
    }).join("");
    h += '<div class="split"><div><div class="tw"><table class="t"><thead><tr><th>氏名</th><th>給与・賞与</th><th>年税額</th><th>過不足</th><th class="l"></th></tr></thead><tbody>' + trs + '</tbody></table></div>' +
      '<p class="lead" style="margin-top:10px">氏名を選び、本人が提出した申告書の金額を入力します。マイナスは還付（本人に戻す金額）です。</p></div><div class="pane">' + nenPane(year) + '</div></div>';
  } else if (ui.nenTab === "list") {
    var ms = nenMonths(year), target = ui.nenYm || (ms[0] && ms[0][0]) || "";
    h += '<div class="row noprint" style="margin-bottom:12px"><label for="nenYm">反映先：</label><select id="nenYm" data-ui="nenYm" style="min-height:40px;padding:6px 10px">' + ms.map(function(m){ return '<option value="' + m[0] + '"' + (m[0] === target ? " selected" : "") + '>' + esc(m[1]) + '</option>'; }).join("") +
      '</select><button class="btn" data-act="nenApplyAll">確定分をまとめて給与に反映</button><span class="lead">反映すると、その月の給与の控除に「年末調整」の行が入ります。</span></div>' + sheetHtml(NE.sheetList(rows, year));
  } else {
    var list = rows.filter(function(x){ return !ui.gsEmp || x.emp.id === ui.gsEmp; });
    h += '<div class="row noprint" style="margin-bottom:12px"><label for="gsSel">対象：</label><select id="gsSel" data-ui="gsEmp" style="min-height:40px;padding:6px 10px"><option value="">全員</option>' +
      rows.map(function(x){ return '<option value="' + esc(x.emp.id) + '"' + (ui.gsEmp === x.emp.id ? " selected" : "") + '>' + esc(x.emp.name) + '</option>'; }).join("") +
      '</select><button class="btn" data-act="print">印刷</button><span class="lead">A4に2人分ずつ</span></div>' +
      '<details class="help noprint"><summary>源泉徴収票について</summary><p>マイナンバーと扶養親族の氏名は、このアプリに登録していません。本人交付用には、扶養親族の氏名を書き足してください。税務署・市町村への提出分は、この金額を e-Tax・eLTAX または所定の用紙に転記します（Excel の「源泉徴収票のもと」に同じ数字が入ります）。</p></details>' +
      '<div class="slips">' + list.map(function(x){ return gensenHtml(NE.gensen(x, Store.db, year)); }).join("") + '</div>';
  }
  return h;
}
function nenPane(year){
  var x = ui.nenSel && NX.rows.filter(function(r){ return r.emp.id === ui.nenSel; })[0];
  if (!x) return '<div class="hint">左の一覧から氏名を選ぶと、申告書の入力欄と計算の内訳が表示されます。</div>';
  var i = x.inp || {}, r = x.res, lock = x.done, dis = lock ? " disabled" : "";
  var nf = function(label, path, hint, ph){
    var v = getPath(i, path);
    return '<div class="fld"><label for="n_' + path + '">' + label + '</label><input id="n_' + path + '" type="number" value="' + esc(v == null ? "" : v) + '" data-nen="' + path + '" data-t="num"' + (ph != null ? ' placeholder="' + esc(ph) + '"' : "") + dis + '>' + (hint ? '<div class="h">' + hint + '</div>' : "") + '</div>';
  };
  var sel = function(label, path, opts){
    var v = getPath(i, path) || "";
    return '<div class="fld"><label for="n_' + path + '">' + label + '</label><select id="n_' + path + '" data-nen="' + path + '"' + dis + '>' + opts.map(function(o){ return '<option value="' + o[0] + '"' + (v === o[0] ? " selected" : "") + '>' + o[1] + '</option>'; }).join("") + '</select></div>';
  };
  var chk = function(label, path){ return '<div class="fld chk"><label><input type="checkbox" data-nen="' + path + '"' + (getPath(i, path) ? " checked" : "") + dis + '>' + label + '</label></div>'; };
  var h = '<h3>' + esc(x.emp.name) + '<span class="muted" style="font-size:13px;font-weight:400">　' + year + '年に支払った ' + x.months + 'か月分' + (x.openMonths ? "（まだ締めていない月 " + x.openMonths + "）" : "") + '</span></h3>';
  if (x.emp.taxType !== "kou") return h + '<div class="warnbox">扶養控除等申告書の提出がない人（乙欄など）は、年末調整の対象外です。源泉徴収票には、支払金額と源泉徴収税額だけを記載します。</div>';
  h += '<div class="form">' + chk("年末調整の対象外にする（年の途中で退職した人など）", "skip") + (i.skip ? '<div class="fld"><label for="n_skipWhy">対象外の理由</label><input id="n_skipWhy" type="text" value="' + esc(i.skipWhy || "") + '" data-nen="skipWhy"' + dis + '></div>' : "") + '</div>';
  if (i.skip) return h + '<p class="lead">源泉徴収票には、支払金額 ' + yen(r.gross) + ' 円と、源泉徴収税額 ' + yen(r.paid) + ' 円を記載します（摘要に「年調未済」）。</p>';
  if (!r.ok) return h + '<div class="warnbox">' + esc(r.why) + '</div>';
  if (lock) h += '<div class="warnbox" style="background:var(--tint);color:var(--green)">確定済みです。修正するには、下の「確定を解除」を押します。</div>';
  h += '<div class="sec">扶養控除等申告書・配偶者控除等申告書</div><div class="form">' +
    sel("配偶者", "haiguType", [["", "控除対象の配偶者なし"], ["ari", "控除対象の配偶者あり"], ["rojin", "控除対象の配偶者あり（70歳以上）"]]) +
    nf("配偶者（特別）控除額（円）", "haigu", "配偶者控除等申告書の控除額を転記します。") +
    nf("一般の扶養親族・16歳以上（人）", "dep.ippan") + nf("特定扶養親族・19〜22歳（人）", "dep.tokutei") +
    nf("同居老親等・70歳以上（人）", "dep.dokyo") + nf("その他の老人扶養親族・70歳以上（人）", "dep.rojin") +
    nf("16歳未満の扶養親族（人）", "dep.u16", "税額には影響しません。源泉徴収票に記載します。") +
    nf("特定親族特別控除額（円）", "tokutei", "特定親族特別控除申告書の控除額を転記します。") +
    nf("一般の障害者（人）", "sho.ippan", "本人・配偶者・扶養親族の合計です。") + nf("特別障害者（人）", "sho.tokubetsu") + nf("同居特別障害者（人）", "sho.dokyo") +
    sel("本人", "kafu", [["", "該当なし"], ["kafu", "寡婦"], ["hitori", "ひとり親"]]) + chk("本人が勤労学生に該当", "gakusei") + '</div>';
  h += '<div class="sec">保険料控除申告書・住宅借入金等特別控除</div><div class="form">' +
    nf("生命保険料控除額（円）", "seimei", "申告書で計算した控除額（上限12万円）。") + nf("地震保険料控除額（円）", "jishin", "申告書で計算した控除額（上限5万円）。") +
    nf("申告による社会保険料（円）", "shahoDecl", "国民年金・国民健康保険など。給与から控除した分は自動で集計済みです。") +
    nf("小規模企業共済等掛金・iDeCo（円）", "shokibo") + nf("住宅借入金等特別控除額（円）", "jutaku", "申告書の控除額を転記します。") + '</div>';
  h += '<div class="sec">前職（年の途中で入社した人）</div><div class="form">' +
    nf("前職の給与（円）", "prevGross", "前職の源泉徴収票の「支払金額」。") + nf("前職の源泉徴収税額（円）", "prevTax") + nf("前職の社会保険料（円）", "prevShaho") + '</div>';
  h += '<div class="sec">その他</div><div class="form">' + nf("給与以外の所得（円）", "otherIncome", "基礎控除額の判定に使います。通常は空欄です。") +
    nf("基礎控除額を指定（円）", "kiso", "通常は空欄（自動計算）。", r.kisoAuto) + chk("所得金額調整控除を適用（給与850万円超・申告書あり）", "chosei") +
    '<div class="fld"><label for="n_tekiyo">源泉徴収票の摘要</label><input id="n_tekiyo" type="text" value="' + esc(i.tekiyo || "") + '" data-nen="tekiyo"' + dis + '></div></div>';
  if (r.warn && r.warn.length) h += '<div class="warnbox"><ul>' + r.warn.map(function(w){ return '<li>' + esc(w) + '</li>'; }).join("") + '</ul></div>';
  h += '<div class="sec">計算の内訳</div><div class="lines">' + r.steps.map(function(s){
    return '<div class="ln"><span class="n">' + (s.sum ? "<b>" + esc(s.name) + "</b>" : esc(s.name)) + '</span><span class="a' + (s.amount < 0 ? " minus" : "") + '">' + yen(s.amount) + ' 円</span><span></span>' + (s.note ? '<span class="why">' + esc(s.note) + '</span>' : "") + '</div>';
  }).join("") + '</div><div class="sum net"><span>' + (r.diff < 0 ? "還付（本人に戻す）" : (r.diff > 0 ? "不足（給与から徴収）" : "過不足なし")) + '</span><span>' + diffText(r.diff) + '</span></div>';
  if (lock && x.live.ok && x.live.diff !== r.diff) h += '<div class="warnbox">確定後に、この年の給与または所得税が変わっています（現在の計算では ' + diffText(x.live.diff) + '）。確定を解除して、やり直してください。</div>';
  var ms = nenMonths(year), target = ui.nenYm || (ms[0] && ms[0][0]) || "";
  h += '<div class="row" style="margin-top:16px">' + (lock ?
    '<select data-ui="nenYm" aria-label="入れる給与" style="min-height:40px;padding:6px 10px">' + ms.map(function(m){ return '<option value="' + m[0] + '"' + (m[0] === target ? " selected" : "") + '>' + esc(m[1]) + '</option>'; }).join("") + '</select>' +
    '<button class="btn" data-act="nenApply" data-id="' + esc(x.emp.id) + '">給与に反映</button><button class="btn o" data-act="nenUndo" data-id="' + esc(x.emp.id) + '">確定を解除</button>' :
    '<button class="btn" data-act="nenDone" data-id="' + esc(x.emp.id) + '">確定する</button>') + '</div>';
  if (x.settled) h += '<p class="lead" style="margin-top:8px">' + esc(KQ.ymLabel(x.settled)) + '分の給与に反映済みです。</p>';
  return h;
}
function gensenHtml(g){
  var f = function(v){ return v === "" || v == null ? "" : (typeof v === "number" ? yen(v) : esc(v)); }, mark = function(b){ return b ? "○" : ""; };
  return '<section class="slip gs"><div class="hd"><h4>' + wareki(g.year) + '分　給与所得の源泉徴収票</h4><div class="who">' + (g.no ? "<small>No." + esc(g.no) + "</small>" : "") + esc(g.name) + ' 様</div></div>' +
    '<div class="meta"><span>住所：' + esc(g.addr || "（入っていません）") + '</span><span>生年月日：' + (g.birth ? jdate(g.birth) : "") + '</span></div>' +
    '<table><tr><th>種別</th><th>支払金額</th><th>給与所得控除後の金額<br>（調整控除後）</th><th>所得控除の額の合計額</th><th>源泉徴収税額</th></tr>' +
    '<tr><td style="text-align:center">給与・賞与</td><td>' + f(g.shiharai) + '</td><td>' + f(g.shotoku) + '</td><td>' + f(g.kojo) + '</td><td><b>' + f(g.zei) + '</b></td></tr></table>' +
    '<table><tr><th>控除対象配偶者</th><th>配偶者（特別）<br>控除の額</th><th>扶養・特定</th><th>扶養・老人<br>（うち同居）</th><th>扶養・その他</th><th>16歳未満</th><th>障害者・特別<br>（うち同居）</th><th>障害者・その他</th></tr>' +
    '<tr><td style="text-align:center">' + f(g.haiguAri) + '</td><td>' + f(g.haigu) + '</td><td>' + f(g.depTokutei || "") + '</td><td>' + (g.depRojin ? g.depRojin + "（" + (g.depDokyo || 0) + "）" : "") + '</td><td>' + f(g.depIppan || "") + '</td><td>' + f(g.u16 || "") +
    '</td><td>' + (g.shoTokubetsu ? g.shoTokubetsu + "（" + (g.shoDokyo || 0) + "）" : "") + '</td><td>' + f(g.shoIppan || "") + '</td></tr></table>' +
    '<table><tr><th>社会保険料等の金額<br>（うち小規模企業共済等）</th><th>生命保険料の控除額</th><th>地震保険料の控除額</th><th>住宅借入金等<br>特別控除の額</th><th>基礎控除の額</th><th>所得金額<br>調整控除額</th><th>特定親族<br>特別控除の額</th></tr>' +
    '<tr><td>' + f(g.shaho) + (g.shokibo ? "（" + yen(g.shokibo) + "）" : "") + '</td><td>' + f(g.seimei) + '</td><td>' + f(g.jishin) + '</td><td>' + f(g.jutaku) + '</td><td>' + f(g.kiso) + '</td><td>' + f(g.chosei) + '</td><td>' + f(g.tokutei) + '</td></tr></table>' +
    '<table><tr><th>寡婦</th><th>ひとり親</th><th>勤労学生</th><th>就職（この年）</th><th>退職（この年）</th><th style="width:44%">摘要</th></tr>' +
    '<tr><td style="text-align:center">' + mark(g.kafu) + '</td><td style="text-align:center">' + mark(g.hitori) + '</td><td style="text-align:center">' + mark(g.gakusei) + '</td><td style="text-align:center">' + (g.join ? jdate(g.join) : "") + '</td><td style="text-align:center">' + (g.leave ? jdate(g.leave) : "") +
    '</td><td style="text-align:left;font-size:11px">' + esc((g.tekiyo + (g.prev ? "　" + g.prev : "")).trim()) + '</td></tr></table>' +
    '<div class="memo">支払者：' + esc(g.company) + (g.companyAddr ? "　" + esc(g.companyAddr) : "") + (g.companyTel ? "　電話 " + esc(g.companyTel) : "") + '</div></section>';
}
function nenApplyOne(year, x, ym){
  var m = Store.db.months[ym];
  if (!m) { m = Store.db.months[ym] = { status: "open", manual: {} }; Store.set(["months", ym, "status"], "open"); }
  if (m.status === "closed") return false;
  m.manual = m.manual || {};
  var man = m.manual[x.emp.id] || (m.manual[x.emp.id] = {});
  if (x.settled && x.settled !== ym && Store.db.months[x.settled] && Store.db.months[x.settled].status !== "closed") {
    var old = Store.db.months[x.settled].manual && Store.db.months[x.settled].manual[x.emp.id];
    if (old) { delete old.nencho; Store.set(["months", x.settled, "manual", x.emp.id], Object.keys(old).length ? clone(old) : null); }
  }
  if (x.res.diff) man.nencho = x.res.diff; else delete man.nencho;
  Store.set(["months", ym, "manual", x.emp.id], Object.keys(man).length ? clone(man) : null);
  nenInp(year, x.emp.id).settleYm = ym;
  saveNen(year, x.emp.id);
  NX = null;                                                              /* 給与が変わったので、年間集計から読み直す */
  return true;
}

/* ================= 届出 ================= */
function tdYear(){ return ui.tdYear || payYearOf(ui.ym); }
function tdFy(){ if (ui.tdFy) return ui.tdFy; var y = Number(ui.ym.slice(0, 4)); return Number(ui.ym.slice(5)) >= 4 ? y : y - 1; }
function tdKey(){ return [ui.tdTab, tdYear(), tdFy(), ui.ym].join("|"); }
function tdPlan(){
  var S = Store.db.settings, tab = ui.tdTab, y = tdYear(), list = [], make = function(){ return null; }, i;
  if (tab === "santei") { list = ["04", "05", "06"].map(function(m){ return RP.workYmOfPay(y + "-" + m, S); }); make = function(){ return TD.santei(Store.db, y); }; }
  else if (tab === "geppen") { var payYm = KQ.payDate(ui.ym, S).slice(0, 7); list = [-3, -2, -1, 0].map(function(n){ return RP.workYmOfPay(KQ.ymAdd(payYm, n), S); }); make = function(){ return TD.geppen(Store.db, payYm); }; }
  else if (tab === "roudou") { var fy = tdFy(); for (i = 0; i < 12; i++) list.push(KQ.ymAdd(fy + "-04", i)); make = function(){ return TD.roudou(Store.db, fy); }; }
  else if (tab === "employer") { list = RP.payYearMonths(y, S); make = function(){ return TD.employer(Store.db, RP.yearLedger(Store.db, y)); }; }
  return { list: list.filter(Boolean), make: make };
}
function loadTd(){
  var key = tdKey(), plan = tdPlan();
  return Store.loadMonths(plan.list).then(function(){ TX = { key: key, data: plan.make() }; return TX; });
}
function tdSheet(){
  var d = TX && TX.data;
  if (ui.tdTab === "meibo") return TD.sheetMeibo(Store.db);
  if (!d) return null;
  return ui.tdTab === "santei" ? TD.sheetSantei(d) : (ui.tdTab === "geppen" ? TD.sheetGeppen(d) : (ui.tdTab === "roudou" ? TD.sheetRoudou(d) : TD.sheetEmployer(d)));
}
function viewTodoke(){
  ui.tdTab = ui.tdTab || "santei";
  var tab = ui.tdTab, y = tdYear(), fy = tdFy();
  var bar = tab === "geppen" ? monthBar() : (tab === "roudou" ? yearBar("tdFy", fy, fy + "年度") : (tab === "meibo" ? "" : yearBar("tdYear", y)));
  var h = topHtml("届出", "届出書に転記する金額と、会社負担の保険料", bar + '<button class="btn noprint" data-act="xlsTd">Excel出力</button>');
  var tabs = [["santei", "算定基礎（7月）"], ["geppen", "月額変更の判定"], ["roudou", "労働保険（年度更新）"], ["employer", "会社負担"], ["meibo", "労働者名簿"]];
  h += '<div class="tabs noprint" role="tablist">' + tabs.map(function(t){ return '<button role="tab" aria-selected="' + (tab === t[0]) + '" class="' + (tab === t[0] ? "on" : "") + '" data-act="tdTab" data-k="' + t[0] + '">' + t[1] + '</button>'; }).join("") + '</div>';
  if (tab === "meibo") {
    return h + '<div class="row noprint" style="margin-bottom:12px"><button class="btn o" data-act="print">印刷</button><span class="lead">労働者名簿は、法律で作って残す帳簿です（賃金台帳・出勤簿と合わせて3つ）。住所・業務内容・経歴・退職理由は、「社員」の画面で入れます。</span></div>' + sheetHtml(TD.sheetMeibo(Store.db));
  }
  if (!TX || TX.key !== tdKey()) {
    if (!ui.tdLoading) { ui.tdLoading = true; loadTd().then(function(){ ui.tdLoading = false; render(); }).catch(function(){ ui.tdLoading = false; toast("読み込めませんでした"); }); }
    return h + '<p class="muted">読み込み中…</p>';
  }
  var d = TX.data, lead = function(t){ return '<details class="help noprint"><summary>この表について</summary><p>' + t + '</p></details>'; };
  if (tab === "santei") {
    h += lead(y + '年の4・5・6月に<b>支払った</b>給与の平均から、' + y + '年9月分からの標準報酬月額の案を出します。日数が17日より少ない月は、平均に入れません。賞与は入りません。<br>年金事務所から決定の通知が来たら、「社員」の画面の標準報酬月額を更新します。短い時間で働く人・休んでいた人などは、決まりが違うので、年金事務所に確かめてください。');
    h += d.rows.length ? sheetHtml(TD.sheetSantei(d)) : '<div class="empty">この年の4〜6月に支払った給与が、まだありません。</div>';
  } else if (tab === "geppen") {
    h += lead(KQ.ymLabel(d.payYm) + 'までの3か月に支払った給与の平均と、今の標準報酬月額を比べます。<b>固定の給与（基本給や毎月の手当）が変わって</b>、等級が2つ以上違う時に、月額変更届がいります。残業が増えただけの時は、いりません。');
    var hot = d.rows.filter(function(r){ return r.level === "warn"; });
    h += hot.length ? '<div class="warnbox">確かめる人が ' + hot.length + '人 います：' + hot.map(function(r){ return esc(r.emp.name); }).join("、") + '</div>' : "";
    h += d.rows.length ? sheetHtml(TD.sheetGeppen(d)) : '<div class="empty">この3か月に支払った給与が、まだありません。</div>';
  } else if (tab === "roudou") {
    h += lead(fy + '年4月〜' + (fy + 1) + '年3月に働いた分の賃金の合計です（賞与は、その間に支払った分）。毎年6月1日〜7月10日の「労働保険の年度更新」で使います。<br>労災保険の人数からは、「社員」の画面で「労災保険の対象」のチェックを外した人（役員など）をのぞいています。建設の現場の労災保険（元請の工事ごとに計算する分）は、ここには入りません。');
    if (d.rosaiYen == null) h += '<div class="warnbox noprint">労災保険の料率が未入力のため、労災保険料は計算していません（<a href="#setup">設定</a> の保険料率）。</div>';
    h += d.months ? sheetHtml(TD.sheetRoudou(d), 1) : '<div class="empty">この年度の給与が、まだありません。</div>';
  } else {
    h += lead('支払日が ' + y + '年 の給与と賞与について、会社が出す保険料の<b>目安</b>です。健康保険・厚生年金・支援金は、本人から引いた分と同じ金額（半分ずつ）として出しています。年金事務所からの請求とは、数円違うことがあります。');
    if (!d.rosaiSet) h += '<div class="warnbox noprint">労災保険の料率が未入力のため、労災保険は 0円です（<a href="#setup">設定</a> の保険料率）。</div>';
    h += d.rows.length ? sheetHtml(TD.sheetEmployer(d)) : '<div class="empty">この年に支払った給与は、まだありません。</div>';
  }
  return h;
}
act.nenYear = function(d){ ui.nenYear = nenYear() + Number(d.n); ui.nenSel = null; ui.nenYm = null; NX = null; render(); };
act.nenTab = function(d){ ui.nenTab = d.k; render(); };
act.nenSel = function(d){ ui.nenSel = ui.nenSel === d.id ? null : d.id; render(); };
act.nenDone = function(d){
  var year = nenYear(), x = NX && NX.rows.filter(function(r){ return r.emp.id === d.id; })[0];
  if (!x || !x.live.ok) return;
  ask("この人の年末調整を確定しますか？", x.emp.name + "：" + diffText(x.live.diff), "確定する").then(function(ok){
    if (!ok) return;
    nenInp(year, d.id).done = { at: Date.now(), by: Store.mode === "firebase" ? Store.who() : "", result: clone(x.live) };
    saveNen(year, d.id); Store.log("年末調整を確定：" + year + "年 " + x.emp.name); render();
  });
};
act.nenUndo = function(d){
  var year = nenYear(), inp = nenInp(year, d.id), x = NX && NX.rows.filter(function(r){ return r.emp.id === d.id; })[0];
  ask("確定を解除しますか？", "給与に反映済み金額は、そのまま残ります。計算し直したら、もう一度「この給与に反映」を押してください。", "外す").then(function(ok){
    if (!ok) return;
    delete inp.done; saveNen(year, d.id); Store.log("年末調整の確定を解除した：" + year + "年 " + (x ? x.emp.name : "")); render();
  });
};
act.nenApply = function(d){
  var year = nenYear(), ms = nenMonths(year), ym = ui.nenYm || (ms[0] && ms[0][0]), x = NX && NX.rows.filter(function(r){ return r.emp.id === d.id; })[0];
  if (!x || !x.done || !ym) return;
  Store.loadMonths([ym]).then(function(){
    if (!nenApplyOne(year, x, ym)) { toast(KQ.ymLabel(ym) + "分は締めてあります。「「給与計算」」で締めを解除してから、入れてください"); return; }
    Store.log("年末調整を給与に反映済み：" + x.emp.name + " " + KQ.ymLabel(ym) + "分"); Y = null; recalc(); render(); toast(KQ.ymLabel(ym) + "分の給与に反映しました");
  });
};
act.nenApplyAll = function(){
  var year = nenYear(), ms = nenMonths(year), ym = ui.nenYm || (ms[0] && ms[0][0]), list = NX ? NX.rows.filter(function(r){ return r.done && !r.skip; }) : [];
  if (!ym) return;
  if (!list.length) { toast("確定した人が、まだいません"); return; }
  ask("確定した " + list.length + "人分を、給与に反映しますか？", ms.filter(function(m){ return m[0] === ym; })[0][1] + " の控除に、1行ずつ入ります。", "入れる").then(function(ok){
    if (!ok) return;
    Store.loadMonths([ym]).then(function(){
      var n = 0; list.forEach(function(x){ if (nenApplyOne(year, x, ym)) n++; });
      if (!n) { toast(KQ.ymLabel(ym) + "分は締めてあります。締めを解除してから、入れてください"); return; }
      Store.log("年末調整を給与に反映済み：" + n + "人 " + KQ.ymLabel(ym) + "分"); Y = null; recalc(); render(); toast(n + "人分を、" + KQ.ymLabel(ym) + "分の給与に反映しました");
    });
  });
};
act.xlsNen = function(){
  var year = nenYear();
  loadNen(year).then(function(x){ saveXlsx("年末調整_" + year + ".xlsx", [NE.sheetList(x.rows, year), NE.sheetGensen(x.rows, Store.db, year)]); });
};
act.tdTab = function(d){ ui.tdTab = d.k; render(); };
act.tdYear = function(d){ ui.tdYear = tdYear() + Number(d.n); TX = null; render(); };
act.tdFy = function(d){ ui.tdFy = tdFy() + Number(d.n); TX = null; render(); };
act.xlsTd = function(){
  var go = function(){ var sh = tdSheet(); if (sh) saveXlsx(sh.name + "_" + (ui.tdTab === "geppen" ? ui.ym : (ui.tdTab === "roudou" ? tdFy() + "年度" : (ui.tdTab === "meibo" ? today() : tdYear()))) + ".xlsx", [sh]); };
  if (ui.tdTab === "meibo") go(); else loadTd().then(go);
};
/* 「Excel一括出力」に足すシート（年末調整・届出） */
function extraSheets(year, L){
  var S = Store.db.settings, payYm = KQ.payDate(ui.ym, S).slice(0, 7), y4 = Number(ui.ym.slice(0, 4)), fy = Number(ui.ym.slice(5)) >= 4 ? y4 : y4 - 1, list = [], i;
  [-3, -2, -1, 0].forEach(function(n){ list.push(RP.workYmOfPay(KQ.ymAdd(payYm, n), S)); });
  for (i = 0; i < 12; i++) list.push(KQ.ymAdd(fy + "-04", i));
  return Store.loadMonths(list.filter(Boolean)).then(function(){
    var rows = NE.run(Store.db, L, year);
    return [NE.sheetList(rows, year), NE.sheetGensen(rows, Store.db, year), TD.sheetSantei(TD.santei(Store.db, year)), TD.sheetGeppen(TD.geppen(Store.db, payYm)),
      TD.sheetRoudou(TD.roudou(Store.db, fy)), TD.sheetEmployer(TD.employer(Store.db, L)), TD.sheetMeibo(Store.db)];
  });
}

/* ================= 年次更新（毎年変わる数字）================= */
var LAW = window.KQ_LAW, AUD = window.KQ_AUDIT;
var NJ_TABS = [["list", "一覧"], ["tables", "税・等級の表"], ["people", "社員の更新"], ["holiday", "祝日"], ["file", "更新ファイル"]];
var NJ_STATE = { due: '<span class="chip warn">要更新</span>', soon: '<span class="chip mute">もうすぐ</span>', ok: '<span class="chip ok">登録済</span>', info: '<span class="faint">—</span>' };
function njList(){ return LAW.checklist(Store.db, today()); }
function njDue(){ try { return LAW.dueCount(njList()); } catch (e) { return 0; } }
function viewNenji(){
  ui.njTab = ui.njTab || "list";
  var h = topHtml("年次更新", "毎年変わる料率・税の表・社員ごとの金額", "");
  h += '<div class="tabs noprint" role="tablist">' + NJ_TABS.map(function(t){ return '<button role="tab" aria-selected="' + (ui.njTab === t[0]) + '" class="' + (ui.njTab === t[0] ? "on" : "") + '" data-act="njTab" data-k="' + t[0] + '">' + t[1] + '</button>'; }).join("") + '</div>';
  if (ui.njTab === "tables") return h + njTables();
  if (ui.njTab === "people") return h + njPeople();
  if (ui.njTab === "holiday") return h + njHoliday();
  if (ui.njTab === "file") return h + njFile();
  var list = njList(), due = LAW.dueCount(list), grp = "", rows = "";
  list.forEach(function(x){
    if (x.group !== grp) { grp = x.group; rows += '<tr class="ttl"><td colspan="6">' + esc(grp) + '</td></tr>'; }
    var quick = "";
    if ((x.state === "due" || x.state === "soon") && x.path) quick = '<button class="btn o s" data-act="njSame" data-id="' + x.id + '" title="料率が前と同じ時に、同じ数字で ' + KQ.ymLabel(x.cyc) + '分からの行を追加します">変更なしで登録</button> ';
    rows += '<tr><td class="l">' + esc(x.when) + '</td><td class="l"><b>' + esc(x.name) + '</b><div class="faint" style="font-size:11.5px">' + esc(x.src) + '</div></td><td class="l">' + esc(x.now) + '</td><td class="l">' + NJ_STATE[x.state] +
      '</td><td class="l">' + esc(x.todo) + '</td><td class="l" style="white-space:nowrap">' + quick + '<button class="btn o s" data-act="njGo" data-tab="' + x.go.tab + '" data-sub="' + x.go.sub + '" data-kind="' + (x.go.kind || "") + '">開く</button></td></tr>';
  });
  h += due ? '<div class="warnbox">更新が必要な項目が ' + due + '件あります。古い数字のまま計算すると、金額がずれます。</div>' : '<div class="okbox">今日（' + md(today()) + '）の時点で、更新が必要な項目はありません。</div>';
  h += '<div class="tw"><table class="t sheet nj"><thead><tr><th class="l">時期</th><th class="l">項目・出典</th><th class="l">現在の登録</th><th class="l">状態</th><th class="l">次にすること</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>';
  h += '<details class="help"><summary>この画面について</summary><p>料率や税の表は、適用開始の月（年）をつけて追加していきます。前の数字は消さずに残すので、前の月を計算し直しても、その月の数字で計算されます。締めた月の金額は変わりません。<br>「登録済」は、その時期の分が登録されているという意味です。数字そのものが正しいかは、出典の資料と見比べてください。</p></details>';
  return h;
}
function njNum(v){ return v === "" || v == null ? "" : String(v); }

/* ---- 税・等級の表 ---- */
function njTables(){
  var S = Store.db.settings;
  if (ui.law) return ui.law.kind === "grade" ? njGradeEditor() : njEditor();
  var h = '<div class="card"><h3>毎月の所得税の計算方法</h3><div class="form"><div class="fld"><label for="taxMethod">計算方法</label><select id="taxMethod" data-set="rules.taxMethod">' +
    '<option value="denshi"' + (S.rules.taxMethod !== "hyo" ? " selected" : "") + '>計算式（電子計算機の特例）</option><option value="hyo"' + (S.rules.taxMethod === "hyo" ? " selected" : "") + '>月額表（源泉徴収税額表を引く）</option></select>' +
    '<div class="h">どちらも法律で認められた方法です。同じ月でも、金額が数十円〜数百円違うことがあります（年末調整で同じになります）。今お使いの給与ソフトと同じ方法にすると、毎月の金額が合います。</div></div></div></div><div class="gap"></div>';
  LAW.KINDS.forEach(function(K){
    var ys = LAW.years(K.id, S), last = ys[ys.length - 1], ny = last ? last.year + 1 : Number(today().slice(0, 4));
    h += '<div class="card"><h3>' + esc(K.name) + '<span class="faint" style="font-weight:400;font-size:12px">　' + esc(K.sub) + '</span></h3><p class="lead">出典：' + esc(K.src) + '。' + esc(K.when) + '。</p>' +
      '<table class="e" style="max-width:720px;margin-top:8px"><thead><tr><th>支払日の年</th><th>表の名前</th><th>種類</th><th></th></tr></thead><tbody>' +
      (ys.map(function(y){ return '<tr><td>' + y.year + '年</td><td>' + esc(y.name) + '</td><td>' + (y.custom ? (y.builtin ? "修正済み（内蔵あり）" : "画面から登録") : "内蔵") + '</td><td style="white-space:nowrap"><button class="btn o s" data-act="lawOpen" data-kind="' + K.id + '" data-y="' + y.year + '">開く</button>' +
        (y.custom ? ' <button class="btn o s" data-act="lawDel" data-kind="' + K.id + '" data-y="' + y.year + '">' + (y.builtin ? "内蔵に戻す" : "削除") + '</button>' : "") + '</td></tr>'; }).join("") || '<tr><td colspan="4" class="muted">登録されていません</td></tr>') +
      '</tbody></table><div class="row" style="margin-top:10px"><input type="number" id="lawY_' + K.id + '" value="' + ny + '" min="2020" max="2100" style="width:96px" aria-label="追加する年"><span>年分を</span>' +
      (last ? '<button class="btn o s" data-act="lawNew" data-kind="' + K.id + '" data-mode="copy">前年をコピーして追加（数字を直す）</button><button class="btn o s" data-act="lawNew" data-kind="' + K.id + '" data-mode="same">前年と同じで登録</button>' : '<button class="btn o s" data-act="lawNew" data-kind="' + K.id + '" data-mode="copy">追加</button>') + '</div></div><div class="gap"></div>';
  });
  var cap = TD.KOSEI_CAP, gCustom = !!(S.law && S.law.grade);
  h += '<div class="card"><h3>標準報酬月額の等級表<span class="faint" style="font-weight:400;font-size:12px">　算定基礎・月額変更の判定に使用</span></h3><p class="lead">出典：日本年金機構・協会けんぽ「保険料額表」。' + TD.STD.length + '等級（' + yen(TD.STD[0]) + '円〜' + yen(TD.STD[TD.STD.length - 1]) + '円）。厚生年金の上限：' +
    cap.map(function(x){ return (x[0] <= "2000-01" ? "" : KQ.ymLabel(x[0]) + "分から ") + yen(x[1]) + "円"; }).join("、") + '。' + (gCustom ? "（画面から修正済み）" : "（内蔵）") + '</p><div class="row" style="margin-top:10px"><button class="btn o s" data-act="lawOpen" data-kind="grade">開く</button>' +
    (gCustom ? '<button class="btn o s" data-act="lawDel" data-kind="grade">内蔵に戻す</button>' : "") + '</div></div>';
  return h;
}
function njGrid(b, rows, ro){
  return '<table class="e grid' + (b.cols.length > 6 ? " wide" : "") + '"><thead><tr>' + b.cols.map(function(c){ return '<th>' + esc(c) + '</th>'; }).join("") + '</tr></thead><tbody>' + rows.map(function(r, i){
    return '<tr>' + b.cols.map(function(c, j){ return '<td><input type="text" inputmode="decimal" value="' + esc(njNum(r[j])) + '" data-lawb="' + b.k + '|' + i + '|' + j + '" aria-label="' + esc(c) + ' ' + (i + 1) + '行目"' + (ro ? " disabled" : "") +
      (b.lastBlank && i === rows.length - 1 && (j === 0 ? b.k !== "kou" : b.k === "kou") && r[j] === "" ? ' placeholder="上限なし"' : "") + '></td>'; }).join("") + '</tr>'; }).join("") +
    '</tbody></table>' + (ro ? "" : '<div class="row" style="margin:6px 0 2px"><button class="btn o s" data-act="lawRow" data-b="' + b.k + '" data-op="add">行を追加</button><button class="btn o s" data-act="lawRow" data-b="' + b.k + '" data-op="del"' + (rows.length ? "" : " disabled") + '>最後の行を削除</button></div>');
}
function njEditor(){
  var E = ui.law, K = LAW.kind(E.kind), sc = LAW.schema(E.kind), d = E.draft, chk = LAW.fromDraft(E.kind, d);
  var h = '<div class="card"><h3>' + esc(K.name) + '　' + E.year + '年' + (E.isNew ? "（新規）" : "") + '</h3><p class="lead">出典：' + esc(K.src) + '。出典の資料と、数字を1つずつ見比べて入力します。上限のない行は、金額を空らんにします。</p>' +
    '<div class="form" style="margin-top:10px"><div class="fld"><label for="lawName">表の名前</label><input id="lawName" type="text" value="' + esc(d.name) + '" data-lawn="1"></div></div>';
  if (sc.rows) {
    var rs = d.rows || [], pv = rs.slice(0, 3).concat(rs.length > 5 ? [null] : []).concat(rs.length > 3 ? rs.slice(-2) : []);
    h += '<div class="sec">月額表（' + rs.length + '行' + (rs.length ? "：" + yen(rs[0][0]) + '円〜' + yen(rs[rs.length - 1][1]) + '円未満' : "") + '）</div>' +
      (rs.length ? '<table class="e grid"><thead><tr><th>以上</th><th>未満</th><th>0人</th><th>1人</th><th>2人</th><th>3人</th><th>4人</th><th>5人</th><th>6人</th><th>7人</th><th>乙</th></tr></thead><tbody>' +
        pv.map(function(r){ return r ? '<tr>' + r.map(function(v){ return '<td class="r">' + yen(v) + '</td>'; }).join("") + '</tr>' : '<tr><td colspan="11" class="faint" style="text-align:center">…（中略）…</td></tr>'; }).join("") + '</tbody></table>' : "") +
      '<div class="fld" style="margin-top:8px"><label for="getsuPaste">国税庁の月額表（Excel）を開き、表全体を選んでコピーして、ここに貼り付けます</label><textarea id="getsuPaste" rows="4" placeholder="111,000	113,000	140	0	0	0	0	0	0	0	4,000 …"></textarea></div>' +
      '<div class="row"><button class="btn o s" data-act="lawPaste">貼り付けた表を取り込む</button></div>' + (E.msg ? '<div class="' + (E.msgOk ? "okbox" : "warnbox") + '">' + E.msg + '</div>' : "");
  }
  if (sc.scalars.length) h += '<div class="sec">金額・率</div><div class="form">' + sc.scalars.map(function(x){
    return '<div class="fld"><label for="ls_' + x[0] + '">' + esc(x[1]) + '</label><input id="ls_' + x[0] + '" type="text" inputmode="decimal" value="' + esc(njNum(d.scalars[x[0]])) + '" data-laws="' + x[0] + '"></div>'; }).join("") + '</div>';
  sc.blocks.forEach(function(b){ h += '<div class="sec">' + esc(b.title) + '</div>' + njGrid(b, d.blocks[b.k] || []); });
  if (!chk.ok) h += '<div class="warnbox"><ul>' + chk.errors.map(function(e){ return '<li>' + esc(e) + '</li>'; }).join("") + '</ul></div>';
  else {
    var sm = LAW.samples(E.kind, chk.data);
    h += '<div class="sec">計算例（出典の表と同じ数字か、確かめてください）</div><table class="e grid" style="max-width:640px"><thead><tr>' + sm.head.map(function(c){ return '<th>' + esc(c) + '</th>'; }).join("") + '</tr></thead><tbody>' +
      sm.rows.map(function(r){ return '<tr>' + r.map(function(v, i){ return '<td class="r">' + (v === "" ? "" : (sm.pct && i ? v + "％" : yen(v) + "円")) + '</td>'; }).join("") + '</tr>'; }).join("") + '</tbody></table>';
  }
  h += '<div class="row actions" style="margin-top:14px"><button class="btn" data-act="lawSave"' + (chk.ok ? "" : " disabled") + '>保存</button><button class="btn o" data-act="lawCancel">キャンセル</button></div></div>';
  return h;
}
function njGradeEditor(){
  var g = ui.law.draft, errs = LAW.gradeCheck(g);
  var h = '<div class="card"><h3>標準報酬月額の等級表</h3><p class="lead">健康保険の等級です。厚生年金は、下の「1等級の金額」から「上限」までを使います。</p><div class="sec">等級</div><table class="e grid" style="max-width:520px"><thead><tr><th>等級</th><th>標準報酬月額（円）</th><th>報酬月額がこの金額以上（円）</th></tr></thead><tbody>' +
    g.std.map(function(v, i){ return '<tr><td class="r">' + (i + 1) + '</td><td><input type="text" inputmode="numeric" value="' + esc(njNum(v)) + '" data-lawg="std|' + i + '" aria-label="' + (i + 1) + '等級の標準報酬月額"></td><td><input type="text" inputmode="numeric" value="' + esc(njNum(g.low[i])) + '" data-lawg="low|' + i + '" aria-label="' + (i + 1) + '等級の下の線"></td></tr>'; }).join("") +
    '</tbody></table><div class="row" style="margin:6px 0"><button class="btn o s" data-act="lawRow" data-b="grade" data-op="add">等級を追加</button><button class="btn o s" data-act="lawRow" data-b="grade" data-op="del">最後の等級を削除</button></div>' +
    '<div class="sec">厚生年金</div><div class="form"><div class="fld"><label for="lg_min">1等級の標準報酬月額（円）</label><input id="lg_min" type="text" inputmode="numeric" value="' + esc(njNum(g.koseiMin)) + '" data-lawg="koseiMin|0"></div></div>' +
    '<table class="e grid" style="max-width:420px;margin-top:8px"><thead><tr><th>この月分から（例 2027-09）</th><th>上限の標準報酬月額（円）</th></tr></thead><tbody>' +
    g.cap.map(function(x, i){ return '<tr><td><input type="text" value="' + esc(x[0]) + '" data-lawg="cap0|' + i + '" aria-label="適用開始の月"></td><td><input type="text" inputmode="numeric" value="' + esc(njNum(x[1])) + '" data-lawg="cap1|' + i + '" aria-label="上限"></td></tr>'; }).join("") +
    '</tbody></table><div class="row" style="margin:6px 0"><button class="btn o s" data-act="lawRow" data-b="cap" data-op="add">行を追加</button><button class="btn o s" data-act="lawRow" data-b="cap" data-op="del">最後の行を削除</button></div>';
  if (errs.length) h += '<div class="warnbox"><ul>' + errs.slice(0, 5).map(function(e){ return '<li>' + esc(e) + '</li>'; }).join("") + '</ul></div>';
  return h + '<div class="row actions" style="margin-top:14px"><button class="btn" data-act="lawSave"' + (errs.length ? " disabled" : "") + '>保存</button><button class="btn o" data-act="lawCancel">キャンセル</button></div></div>';
}
function lawNumIn(v){ v = String(v).replace(/[,，\s円％%]/g, ""); return v === "" ? "" : (isFinite(Number(v)) ? Number(v) : v); }

/* ---- 社員の更新（住民税・標準報酬月額・扶養・基本給）---- */
var NJ_KIND = { jumin: ["住民税", "6月に支払う給与から", 6, "payYm"], std: ["標準報酬月額", "9月分の保険料から", 9, "premYm"], dep: ["扶養親族等の数", "1月に支払う給与から", 1, "payYm"], pay: ["基本給", "この月に働いた分から", 0, "ym"] };
function njFrom(kind){
  if (ui.njFrom && ui.njFrom[kind]) return ui.njFrom[kind];
  var it = njList().filter(function(x){ return x.id === kind; })[0];
  return it && (it.from || it.cyc) ? (it.from || it.cyc) : KQ.ymAdd(today().slice(0, 7), 1);
}
function njPeople(){
  var kind = ui.njKind || "jumin", K = NJ_KIND[kind], from = njFrom(kind), emps = LAW.activeEmps(Store.db, today()), dr = (ui.njDraft && ui.njDraft[kind]) || {};
  if (kind === "std") emps = emps.filter(function(e){ return e.shaho && e.shaho.on; });
  if (kind === "dep") emps = emps.filter(function(e){ return (e.taxType || "kou") === "kou"; });
  emps.sort(function(a, b){ return String(a.no || "").localeCompare(String(b.no || ""), "ja", { numeric: true }) || KQ.byLen(a.name, b.name); });
  var h = '<div class="listbar noprint"><div class="seg" role="group" aria-label="更新する項目">' + Object.keys(NJ_KIND).map(function(k){ return '<button class="' + (kind === k ? "on" : "") + '" data-act="njKind" data-k="' + k + '" aria-pressed="' + (kind === k) + '">' + NJ_KIND[k][0] + '</button>'; }).join("") +
    '</div><label for="njFrom" style="margin-left:14px">適用開始</label><input type="month" id="njFrom" value="' + esc(from) + '" data-njfrom="' + kind + '" style="height:28px"><span>' + esc(K[1]) + '</span><span class="sp"></span></div>';
  var inp = function(id, f, ph, w){ var v = dr[id] && dr[id][f] != null ? dr[id][f] : ""; return '<input type="number" value="' + esc(v) + '" data-njd="' + esc(id) + '|' + f + '" placeholder="' + esc(ph) + '" style="width:' + (w || 120) + 'px" aria-label="' + esc(ph) + '">'; };
  var head = { jumin: ["今の金額（毎月／6月）", "最初の月（" + Number(from.slice(5)) + "月支払分）", "次の月から"], std: ["今の標準報酬月額（健保／厚年）", "新しい標準報酬月額（健保）", "厚生年金（空なら同じ）"], dep: ["今の人数", "新しい人数", ""], pay: ["今の基本給", "新しい基本給（円）", ""] }[kind];
  var rows = emps.map(function(e){
    var cur = (e.plan || []).filter(function(p){ return p.kind === kind && p.from === from; })[0], now, a, b = "";
    if (kind === "jumin") { now = yen(e.jumin) + "円" + (num(e.juminJune) ? " ／ " + yen(e.juminJune) + "円" : ""); a = inp(e.id, "june", "最初の月"); b = inp(e.id, "rest", "次の月から"); }
    else if (kind === "std") { now = yen(e.shaho.kenpoStd) + "円" + (num(e.shaho.koseiStd) && num(e.shaho.koseiStd) !== num(e.shaho.kenpoStd) ? " ／ " + yen(e.shaho.koseiStd) + "円" : ""); a = inp(e.id, "kenpoStd", "健康保険", 130); b = inp(e.id, "koseiStd", "厚生年金", 130); }
    else if (kind === "dep") { now = e.dep == null || e.dep === "" ? "未入力" : e.dep + "人"; a = inp(e.id, "dep", "人数", 80); }
    else { now = (TYPE_LABEL[e.payType] || "") + " " + yen(e.base) + "円"; a = inp(e.id, "base", "基本給", 130); }
    var others = (e.plan || []).filter(function(p){ return p.kind === kind && p.from !== from; }).map(function(p){ return KQ.planText(p); });
    return '<tr><td class="nm l">' + esc(e.name) + '<small>' + esc(e.no ? "No." + e.no : "") + '</small></td><td class="l">' + now + '</td><td class="l">' + a + '</td>' + (head[2] ? '<td class="l">' + b + '</td>' : "") +
      '<td class="l">' + (cur ? '<span class="chip ok">予約済</span> ' + esc(KQ.planText(cur)) + ' <button class="btn o s" data-act="njPlanDel" data-id="' + esc(e.id) + '" data-kind="' + kind + '" data-from="' + esc(cur.from) + '">取消</button>' : '<span class="faint">未入力</span>') +
      (others.length ? '<div class="faint" style="font-size:11.5px">ほかの予約：' + esc(others.join("／")) + '</div>' : "") + '</td></tr>';
  }).join("");
  h += '<div class="tw"><table class="t nj"><thead><tr><th class="l">氏名</th><th class="l">' + head[0] + '</th><th class="l">' + head[1] + '</th>' + (head[2] ? '<th class="l">' + head[2] + '</th>' : "") + '<th class="l">' + KQ.ymLabel(from) + 'からの予約</th></tr></thead><tbody>' +
    (rows || '<tr><td colspan="5" class="l muted">対象の社員がいません</td></tr>') + '</tbody></table></div>';
  h += '<div class="row" style="margin-top:12px"><button class="btn" data-act="njPlanSave">入力した分を予約</button><button class="btn o" data-act="njPlanKeep" title="入力していない人を、今の金額のまま「確認済み」にします">入力していない人は「変更なし」で確認</button>' +
    (kind === "std" ? '<button class="btn o" data-act="njSantei" title="届出 → 算定基礎 の案を、入力らんに入れます">算定基礎の案を入れる</button>' : "") + '</div>';
  h += '<details class="help"><summary>予約について</summary><p>ここで入れた金額は、適用開始の月から自動で切りかわります。それより前の月は、今の金額のまま計算します。<br>住民税：市町村から5月に届く通知書の「6月分」と「7月分以降」を入れます。標準報酬月額：年金事務所から届く決定通知書の金額を入れます。扶養親族等の数：本人が出した扶養控除等申告書の人数（本人が障害者・寡婦・ひとり親・勤労学生の時と、扶養親族が障害者の時は、その分を足します）。<br>月を締めた時に、始まっている予約は「社員」の画面の金額に書きこまれます。</p></details>';
  return h;
}

/* ---- 祝日 ---- */
function njHoliday(){
  var y = ui.njHolY || (Number(today().slice(5, 7)) >= 10 ? Number(today().slice(0, 4)) + 1 : Number(today().slice(0, 4))), R = Store.db.settings.rules;
  var hol = KQ.jpHolidays(y), addM = {}, del = (R.holidayDel || []).filter(function(x){ return String(x.d).slice(0, 4) === String(y); });
  (R.holidayAdd || []).forEach(function(x){ addM[x.d] = 1; });
  var h = '<div class="listbar noprint">' + yearBar("njHolY", y) + '<span>' + Object.keys(hol).length + '日</span><span class="sp"></span></div>';
  h += '<div class="tw" style="max-width:640px"><table class="t nj"><thead><tr><th class="l">日付</th><th class="l">名前</th><th class="l">出どころ</th><th></th></tr></thead><tbody>' +
    Object.keys(hol).sort().map(function(d){ return '<tr><td class="l">' + md(d) + '</td><td class="l">' + esc(hol[d]) + '</td><td class="l">' + (addM[d] ? "手で追加" : "計算") + '</td><td class="l"><button class="btn o s" data-act="njHolDel" data-d="' + d + '">' + (addM[d] ? "削除" : "取り消す") + '</button></td></tr>'; }).join("") +
    del.map(function(x){ return '<tr><td class="l faint">' + md(x.d) + '</td><td class="l faint">（取り消し中）</td><td class="l faint">計算</td><td class="l"><button class="btn o s" data-act="njHolBack" data-d="' + esc(x.d) + '">戻す</button></td></tr>'; }).join("") + '</tbody></table></div>';
  h += '<div class="row" style="margin-top:12px"><input type="date" id="holD" min="' + y + '-01-01" max="' + y + '-12-31" aria-label="足す日付"><input type="text" id="holN" placeholder="祝日の名前" style="width:200px" aria-label="祝日の名前"><button class="btn o" data-act="njHolAdd">祝日を追加</button></div>';
  h += '<details class="help"><summary>祝日について</summary><p>祝日は、法律の決まり（春分・秋分は計算式）から自動で出しています。内閣府が毎年2月に発表する次の年の祝日と見比べて、違う日があれば、足す・取り消します。<br>祝日は「日曜・祝日に出た回数」に使います。日報アプリの管理画面と同じ日にしておきます（日報アプリ側は別に直す必要があります）。</p></details>';
  return h;
}
/* ---- 更新ファイル ---- */
function njFile(){
  return '<div class="card"><h3>更新ファイル</h3><p class="lead">税の表・等級表・料率・最低賃金・所定労働時間・祝日の修正を、1つのファイルにまとめます。社員や給与の金額は入りません。</p>' +
    '<div class="row" style="margin-top:10px"><button class="btn" data-act="lawExport">更新ファイルを書き出す</button><label class="btn o" tabindex="0">更新ファイルを読み込む<input type="file" id="lawFile" accept=".json,application/json" hidden></label></div></div>' +
    '<details class="help"><summary>使い方</summary><p>税の表が変わる年は、新しい表が入った更新ファイルを読み込むと、手で数字を入れなくても更新できます。読み込む前に、何が変わるかを表示します。同じ年・同じ適用開始の月のものは、ファイルの内容で置きかえます。ほかの数字は変わりません。</p></details>';
}

act.njTab = function(d){ ui.njTab = d.k; ui.law = null; render(); };
act.njGo = function(d){
  if (d.tab === "setup") { ui.setupTab = d.sub || "rule"; go("setup"); return; }
  ui.njTab = d.sub || "list"; ui.law = null; if (d.kind) ui.njKind = d.kind; go("nenji");
};
act.njSame = function(d){
  var x = njList().filter(function(i){ return i.id === d.id; })[0];
  if (!x || !x.path) return;
  var list = getPath(Store.db.settings, x.path), last = list.slice().sort(function(a, b){ return String(a.from) < String(b.from) ? -1 : 1; })[list.length - 1];
  if (!last) { toast("先に、料率を1行入れてください（設定 → 保険料率）"); return; }
  ask(x.name + "：" + KQ.ymLabel(x.cyc) + "分から、今と同じ料率で登録しますか？", x.now + "\n\n料率が変わっていないことを、出典（" + x.src + "）で確かめてから登録してください。", "同じ料率で登録").then(function(ok){
    if (!ok) return;
    var row = clone(last); row.from = x.cyc; list.push(row);
    saveSettings(x.name + "：" + x.cyc + "分から同じ料率で登録");
  });
};
act.njKind = function(d){ ui.njKind = d.k; render(); };
act.njHolY = function(d){ ui.njHolY = (ui.njHolY || Number(today().slice(0, 4))) + Number(d.n); render(); };
act.njHolAdd = function(){
  var dd = document.getElementById("holD").value, nm = document.getElementById("holN").value.trim(), R = Store.db.settings.rules;
  if (!dd) { toast("日付を入れてください"); return; }
  R.holidayDel = (R.holidayDel || []).filter(function(x){ return x.d !== dd; });
  R.holidayAdd = (R.holidayAdd || []).filter(function(x){ return x.d !== dd; });
  R.holidayAdd.push({ d: dd, name: nm || "祝日" });
  saveSettings("祝日を追加：" + dd);
};
act.njHolDel = function(d){
  var R = Store.db.settings.rules, was = (R.holidayAdd || []).some(function(x){ return x.d === d.d; });
  R.holidayAdd = (R.holidayAdd || []).filter(function(x){ return x.d !== d.d; });
  if (!was) { R.holidayDel = R.holidayDel || []; R.holidayDel.push({ d: d.d }); }
  saveSettings((was ? "祝日を削除：" : "祝日を取り消し：") + d.d);
};
act.njHolBack = function(d){ var R = Store.db.settings.rules; R.holidayDel = (R.holidayDel || []).filter(function(x){ return x.d !== d.d; }); saveSettings("祝日を戻した：" + d.d); };

act.lawOpen = function(d){
  if (d.kind === "grade") { ui.law = { kind: "grade", draft: LAW.gradeDraft() }; render(); return; }
  var y = Number(d.y), t = LAW.current(d.kind)[y];
  if (!t) return;
  ui.law = { kind: d.kind, year: y, draft: LAW.toDraft(d.kind, t), isNew: false };
  render();
};
act.lawNew = function(d){
  var y = Number(document.getElementById("lawY_" + d.kind).value), cur = LAW.current(d.kind), ys = Object.keys(cur).map(Number).sort(function(a, b){ return a - b; });
  if (!(y >= 2020 && y <= 2100)) { toast("年を、4けたで入れてください"); return; }
  if (cur[y]) { toast(y + "年の表は、すでにあります。「開く」から直せます"); return; }
  var base = null; ys.forEach(function(yy){ if (yy <= y) base = yy; }); if (base == null) base = ys[0];
  var draft = base != null ? LAW.toDraft(d.kind, cur[base]) : LAW.toDraftSafe(d.kind, null);
  if (d.mode === "same" && base != null) {
    draft.name = LAW.wareki(y) + "（" + (cur[base].name || base + "年") + "と同じ）";
    var r = LAW.fromDraft(d.kind, draft);
    if (!r.ok) { toast(r.errors[0]); return; }
    ask(LAW.kind(d.kind).name + "：" + y + "年分を、" + (cur[base].name || base + "年") + "と同じ数字で登録しますか？", "表が変わっていないことを、出典（" + LAW.kind(d.kind).src + "）で確かめてから登録してください。", "同じ数字で登録").then(function(ok){
      if (!ok) return;
      lawStore(d.kind, y, r.data); saveSettings(LAW.kind(d.kind).name + "：" + y + "年分を前年と同じで登録");
    });
    return;
  }
  draft.name = LAW.wareki(y);
  ui.law = { kind: d.kind, year: y, draft: draft, isNew: true };
  render();
};
function lawStore(kind, y, data){
  var S = Store.db.settings; S.law = S.law || {};
  if (kind === "grade") { S.law.grade = data; return; }
  S.law[kind] = S.law[kind] || {}; S.law[kind]["y" + y] = data;
}
act.lawSave = function(){
  var E = ui.law; if (!E) return;
  if (E.kind === "grade") {
    if (LAW.gradeCheck(E.draft).length) return;
    lawStore("grade", 0, { std: E.draft.std.map(Number), low: E.draft.low.map(Number), cap: E.draft.cap.map(function(x){ return [String(x[0]), Number(x[1])]; }), koseiMin: Number(E.draft.koseiMin) });
    ui.law = null; ui.lawDirty = false; saveSettings("標準報酬月額の等級表を修正"); toast("保存しました"); return;
  }
  var r = LAW.fromDraft(E.kind, E.draft);
  if (!r.ok) { toast(r.errors[0]); return; }
  lawStore(E.kind, E.year, r.data);
  var nm = LAW.kind(E.kind).name + "：" + E.year + "年分を" + (E.isNew ? "登録" : "修正");
  ui.law = null; ui.lawDirty = false; saveSettings(nm); toast("保存しました");
};
act.lawCancel = function(){ ui.law = null; ui.lawDirty = false; render(); };
act.lawDel = function(d){
  var S = Store.db.settings, grade = d.kind === "grade", K = grade ? { name: "標準報酬月額の等級表" } : LAW.kind(d.kind), back = grade || !!LAW.builtin(d.kind)[Number(d.y)];
  ask(K.name + (grade ? "" : "：" + d.y + "年分") + "を、" + (back ? "内蔵の表に戻しますか？" : "削除しますか？"), back ? "画面から直した数字は消えます。" : "この年の給与は、前の年の表で計算されるようになります（「要確認」に表示されます）。", back ? "内蔵に戻す" : "削除", true).then(function(ok){
    if (!ok) return;
    if (grade) delete S.law.grade; else if (S.law[d.kind]) delete S.law[d.kind]["y" + d.y];
    saveSettings(K.name + (grade ? "" : "：" + d.y + "年分") + "を" + (back ? "内蔵に戻した" : "削除"));
  });
};
act.lawRow = function(d){
  var E = ui.law; if (!E) return;
  if (E.kind === "grade") {
    var g = E.draft;
    if (d.b === "grade") { if (d.op === "add") { g.std.push(""); g.low.push(""); } else if (g.std.length > 1) { g.std.pop(); g.low.pop(); } }
    else { if (d.op === "add") g.cap.push(["", ""]); else if (g.cap.length > 1) g.cap.pop(); }
    render(); return;
  }
  var rows = E.draft.blocks[d.b] = E.draft.blocks[d.b] || [], n = LAW.schema(E.kind).blocks.filter(function(b){ return b.k === d.b; })[0].cols.length;
  if (d.op === "add") { var r = []; for (var i = 0; i < n; i++) r.push(""); rows.push(r); } else rows.pop();
  render();
};
act.lawPaste = function(){
  var E = ui.law, ta = document.getElementById("getsuPaste");
  if (!E || !ta) return;
  if (!ta.value.trim()) { toast("表を貼り付けてから押してください"); return; }
  var r = LAW.parseGetsu(ta.value);
  if (r.errors.length) { E.msg = "取り込めませんでした：" + esc(r.errors.join("／")); E.msgOk = false; render(); return; }
  E.draft.rows = r.rows;
  var vs = KQ.TAX[E.year] ? LAW.getsuVsFormula(r.rows, E.year) : null;
  E.msg = r.rows.length + "行を取り込みました（" + yen(r.rows[0][0]) + "円〜" + yen(r.rows[r.rows.length - 1][1]) + "円未満）。" +
    (vs ? "同じ年の計算式との差は、最大 " + yen(vs.max) + "円です" + (vs.max > 20 ? "。<b>差が大きいので、表の年が合っているか確かめてください。</b>" : "（10円前後なら正常）。") : "同じ年の計算式が登録されていないため、見比べはしていません。") +
    "「表より上の金額」の行も、出典と見比べてください。";
  E.msgOk = !(vs && vs.max > 20);
  render();
};
act.lawExport = function(){ saveFile("おまかせ給与_更新ファイル_" + today() + ".json", JSON.stringify(LAW.exportFile(Store.db.settings, today()))); Store.log("更新ファイルを書き出した"); };

function planSet(e, p){
  e.plan = (e.plan || []).filter(function(x){ return !(x.kind === p.kind && x.from === p.from); });
  e.plan.push(p);
  e.plan.sort(function(a, b){ return a.from < b.from ? -1 : (a.from > b.from ? 1 : 0); });
}
function njPlanOf(kind, e, v, from, keep){
  var has = function(k){ return v && v[k] !== "" && v[k] != null; };
  if (kind === "jumin") { if (keep) return { kind: kind, from: from, june: 0, rest: num(e.jumin) }; if (!has("rest") && !has("june")) return null; return { kind: kind, from: from, june: has("june") ? num(v.june) : 0, rest: has("rest") ? num(v.rest) : num(v.june) }; }
  if (kind === "std") { if (keep) return { kind: kind, from: from, kenpoStd: num(e.shaho.kenpoStd), koseiStd: num(e.shaho.koseiStd) }; if (!has("kenpoStd")) return null; return { kind: kind, from: from, kenpoStd: num(v.kenpoStd), koseiStd: has("koseiStd") ? num(v.koseiStd) : 0 }; }
  if (kind === "dep") { if (keep) return e.dep == null || e.dep === "" ? null : { kind: kind, from: from, dep: num(e.dep) }; if (!has("dep")) return null; return { kind: kind, from: from, dep: num(v.dep) }; }
  if (keep) return null; if (!has("base")) return null; return { kind: kind, from: from, base: num(v.base) };
}
function njPlanRun(keep){
  var kind = ui.njKind || "jumin", from = njFrom(kind), dr = (ui.njDraft && ui.njDraft[kind]) || {}, n = 0, skip = 0;
  if (!/^\d{4}-\d{2}$/.test(from)) { toast("適用開始の月を入れてください"); return; }
  LAW.activeEmps(Store.db, today()).forEach(function(e0){
    if (kind === "std" && !(e0.shaho && e0.shaho.on)) return;
    if (kind === "dep" && (e0.taxType || "kou") !== "kou") return;
    var v = dr[e0.id], already = (e0.plan || []).some(function(p){ return p.kind === kind && p.from === from; });
    if (keep && (already || (v && Object.keys(v).some(function(k){ return v[k] !== "" && v[k] != null; })))) return;
    var p = njPlanOf(kind, e0, v, from, keep);
    if (!p) { if (keep) skip++; return; }
    if (kind === "std" && TD.gradeOfStd(p.kenpoStd) === 0) { skip++; return; }
    var e = clone(e0); planSet(e, p);
    Store.set(["employees", e.id], e); n++;
    if (dr[e0.id]) delete dr[e0.id];
  });
  if (!n) { toast(keep ? (skip ? "今の金額が入っていない人は、確認済みにできません" : "確認する人がいません") : (skip ? "標準報酬月額が、等級の表にない金額です" : "新しい金額を入れてから押してください")); return; }
  Store.log(NJ_KIND[kind][0] + "：" + KQ.ymLabel(from) + "からの" + (keep ? "「変更なし」を確認" : "変更を予約") + "（" + n + "人）");
  refresh(); toast(n + "人分を" + (keep ? "確認済みにしました" : "予約しました") + (skip ? "（" + skip + "人は入力を確かめてください）" : ""));
}
act.njPlanSave = function(){ njPlanRun(false); };
act.njPlanKeep = function(){ njPlanRun(true); };
act.njPlanDel = function(d){
  var e = clone(Store.db.employees[d.id]); if (!e) return;
  e.plan = (e.plan || []).filter(function(p){ return !(p.kind === d.kind && p.from === d.from); });
  Store.set(["employees", e.id], e); Store.log("予約を取消：" + e.name + " " + (KQ.PLAN_KINDS[d.kind] || "") + " " + d.from);
  if (ui.emp && ui.emp.id === e.id) { if (ui.empDirty) ui.emp.plan = clone(e.plan); else ui.emp = clone(e); }
  refresh();
};
act.njSantei = function(){
  var from = njFrom("std"), y = Number(from.slice(0, 4)), S = Store.db.settings;
  Store.loadMonths(["04", "05", "06"].map(function(m){ return RP.workYmOfPay(y + "-" + m, S); }).filter(Boolean)).then(function(){
    var d = TD.santei(Store.db, y), n = 0;
    ui.njDraft = ui.njDraft || {}; ui.njDraft.std = ui.njDraft.std || {};
    d.rows.forEach(function(r){ if (r.kenpo) { ui.njDraft.std[r.emp.id] = { kenpoStd: r.kenpo.std, koseiStd: r.kosei.std !== r.kenpo.std ? r.kosei.std : "" }; n++; } });
    render(); toast(n ? y + "年の算定基礎の案を、" + n + "人分入れました。年金事務所の通知と見比べてから「予約」を押してください" : y + "年の4〜6月に支払った給与が、まだありません");
  });
};

/* ================= 検算と、他の給与ソフトとの照合 ================= */
function auditNow(){ return AUD.month(M.people, Store.db.settings, { closed: M.closed }); }
function auditHtml(){
  if (!M.people.length) return "";
  var au = auditNow(), ng = au.checks.filter(function(c){ return !c.ok; });
  return '<details class="audit ' + (au.ok ? "ok" : "ng") + ' noprint"><summary>検算　' + (au.ok ? au.n + '項目すべて一致' : '<b>' + ng.length + '項目が合いません</b>') + '</summary><ul>' +
    au.checks.map(function(c){ return '<li class="' + (c.ok ? "" : "x") + '"><span class="mk" aria-hidden="true">' + (c.skip ? "－" : (c.ok ? "○" : "×")) + '</span>' + esc(c.name) + (c.ok ? "" : '：' + esc(c.bad.slice(0, 5).join("、"))) + (c.note ? '<span class="faint">　' + esc(c.note) + '</span>' : "") + '</li>'; }).join("") +
    '</ul><p class="faint">保険料・所得税は、給与計算とは別の書き方（整数だけの計算）でやり直して比べています。手で修正した行は、やり直しの対象外です。' + (M.closed ? "締めた月は、足し算の検算だけ行います。" : "") + '</p></details>';
}
var CMP = [["gross", "支給計"], ["kenpo", "健康保険等"], ["kosei", "厚生年金"], ["koyo", "雇用保険"], ["tax", "所得税"], ["jumin", "住民税"], ["ded", "控除計"], ["net", "差引支給額"]];
function cmpMine(s){
  var a = function(id){ var l = s.ded.filter(function(x){ return x.id === id; })[0]; return l ? num(l.amount) : 0; };
  return { gross: num(s.gross), kenpo: a("s_kenpo") + a("s_kaigo") + a("s_kodomo"), kosei: a("s_kosei"), koyo: a("s_koyo"), tax: a("s_tax"), jumin: a("s_jumin"), ded: num(s.dedTotal), net: num(s.net) };
}
function cmpRows(){ var m = mo(); return (m && m.check && m.check.rows) || {}; }
function cmpStat(){
  var rows = cmpRows(), st = { same: 0, diff: 0, none: 0, list: [] };
  M.people.forEach(function(p){
    var o = rows[p.emp.id], mine = cmpMine(p.slip), keys = o ? CMP.filter(function(c){ return o[c[0]] != null && o[c[0]] !== ""; }) : [];
    if (!keys.length) { st.none++; return; }
    var bad = keys.filter(function(c){ return num(o[c[0]]) !== mine[c[0]]; });
    if (bad.length) { st.diff++; st.list.push({ p: p, bad: bad, o: o, mine: mine }); } else st.same++;
  });
  return st;
}
function cmpHint(x){
  var ks = x.bad.map(function(c){ return c[0]; }), only = function(list){ return ks.every(function(k){ return list.indexOf(k) >= 0; }); }, df = function(k){ return Math.abs(num(x.o[k]) - x.mine[k]); };
  if (ks.indexOf("tax") >= 0 && only(["tax", "ded", "net"])) return "所得税だけが違います。計算方法（計算式／月額表）と、扶養親族等の数を確かめます";
  if (ks.indexOf("kenpo") >= 0 && df("kenpo") === 1 && only(["kenpo", "tax", "ded", "net"])) return "健康保険等が1円違います。支援金の端数処理（設定 → 会社・就業）を確かめます";
  if (ks.indexOf("kenpo") >= 0 || ks.indexOf("kosei") >= 0) return "社会保険料が違います。標準報酬月額・料率・何月分を控除するか（設定）を確かめます";
  if (ks.indexOf("gross") >= 0) return "支給計が違います。手当の倍率・単価の端数・時間数を確かめます";
  if (ks.indexOf("koyo") >= 0) return "雇用保険が違います。料率と、雇用保険の対象にする手当を確かめます";
  if (ks.indexOf("jumin") >= 0) return "住民税が違います。市町村からの通知額を確かめます";
  return "控除計・差引支給額が違います。その他の控除を確かめます";
}
function viewCmp(){
  var rows = cmpRows(), st = cmpStat(), can = true;
  var h = '<p class="lead" style="margin:0 0 8px">今お使いの給与ソフトで計算した同じ月の金額を入れると、1円単位で比べます。「健康保険等」は、健康保険・介護保険・子ども子育て支援金の合計です。</p>';
  if (st.same + st.diff) h += '<div class="' + (st.diff ? "warnbox" : "okbox") + '">' + (st.diff ? "差がある人：" + st.diff + "人　" : "") + "すべて一致：" + st.same + "人" + (st.none ? "　未入力：" + st.none + "人" : "") + '</div>';
  h += '<div class="tw"><table class="t cmp"><thead><tr><th class="l">氏名</th>' + CMP.map(function(c){ return '<th>' + c[1] + '</th>'; }).join("") + '</tr></thead><tbody>' + M.people.map(function(p){
    var o = rows[p.emp.id] || {}, mine = cmpMine(p.slip);
    return '<tr><td class="nm l">' + esc(p.emp.name) + '<small>アプリ／他ソフト</small></td>' + CMP.map(function(c){
      var v = o[c[0]], has = v != null && v !== "", d = has ? num(v) - mine[c[0]] : 0;
      return '<td class="' + (has ? (d ? "ng" : "ok") : "") + '"><div class="mine">' + yen(mine[c[0]]) + '</div><input type="number" value="' + esc(has ? v : "") + '" data-cmp="' + esc(p.emp.id) + '|' + c[0] + '" aria-label="' + esc(p.emp.name) + ' ' + c[1] + '（他ソフト）">' +
        (has ? '<div class="df">' + (d ? "差 " + (d > 0 ? "+" : "") + yen(d) : "一致") + '</div>' : '<div class="df"></div>') + '</td>'; }).join("") + '</tr>';
  }).join("") + '</tbody></table></div>';
  if (st.list.length) h += '<div class="card" style="margin-top:12px"><h3>差がある人</h3><ul class="plain">' + st.list.map(function(x){ return '<li><b>' + esc(x.p.emp.name) + '</b>　' + x.bad.map(function(c){ return c[1] + " " + (num(x.o[c[0]]) - x.mine[c[0]] > 0 ? "+" : "") + yen(num(x.o[c[0]]) - x.mine[c[0]]); }).join("・") + '<div class="faint">' + esc(cmpHint(x)) + '</div></li>'; }).join("") + '</ul></div>';
  h += '<div class="card" style="margin-top:12px"><h3>Excel から貼り付け</h3><p class="lead">他ソフトの一覧表（支給控除一覧表など）を Excel で開き、見出しの行から選んでコピーして貼り付けます。見出しに「氏名」と、支給合計・健康保険・介護保険・厚生年金・雇用保険・所得税・住民税・控除合計・差引支給額 があれば、自動で読み取ります。</p>' +
    '<div class="fld" style="margin-top:8px"><textarea id="cmpPaste" rows="4" aria-label="他ソフトの一覧表を貼り付け" placeholder="氏名	支給合計	健康保険	介護保険	厚生年金	雇用保険	所得税	住民税	控除合計	差引支給額"></textarea></div>' +
    '<div class="row"><button class="btn o" data-act="cmpPaste">貼り付けた表を取り込む</button><button class="btn o" data-act="cmpXls"' + (st.same + st.diff ? "" : " disabled") + '>照合結果をExcel出力</button><button class="btn o" data-act="cmpClear"' + (Object.keys(rows).length ? "" : " disabled") + '>入力をすべて消す</button></div></div>';
  return h;
}
function cmpParse(text){
  var lines = String(text || "").split(/\r?\n/).filter(function(l){ return l.trim(); }).map(function(l){ return l.indexOf("\t") >= 0 ? l.split("\t") : l.split(","); });
  var hi = -1, map = {}, i;
  var key = function(c){
    c = String(c).replace(/\s/g, "");
    if (/氏名|名前/.test(c)) return "name";
    if (/社員(番号|コード|No)|コード/i.test(c)) return "no";
    if (/差引|手取/.test(c)) return "net";
    if (/控除(合計|計|額合計)/.test(c)) return "ded";
    if (/総支給|支給(合計|計|額合計)|課税支給合計/.test(c) && !/非課税/.test(c)) return "gross";
    if (/健康保険|健保|介護|支援金|子ども/.test(c)) return "kenpo";
    if (/厚生年金|厚年/.test(c)) return "kosei";
    if (/雇用保険/.test(c)) return "koyo";
    if (/所得税/.test(c)) return "tax";
    if (/住民税/.test(c)) return "jumin";
    return "";
  };
  for (i = 0; i < lines.length && hi < 0; i++) if (lines[i].some(function(c){ return key(c) === "name"; })) hi = i;
  if (hi < 0) return { error: "見出しの行に「氏名」が見つかりません。見出しの行から選んで、貼り付けてください" };
  lines[hi].forEach(function(c, j){ var k = key(c); if (k === "gross" && /課税支給合計/.test(c)) return; if (k) (map[k] = map[k] || []).push(j); });
  if (Object.keys(map).length < 3) return { error: "読み取れる列が少なすぎます（氏名のほかに、支給合計・所得税・差引支給額などの見出しが必要です）" };
  var nv = function(v){ v = String(v == null ? "" : v).replace(/[,，\s円¥￥"]/g, "").replace(/^△|^▲/, "-"); return v === "" || !isFinite(Number(v)) ? null : Number(v); };
  var norm = function(s){ return String(s || "").replace(/[\s　]/g, ""); }, out = {}, miss = [], n = 0;
  lines.slice(hi + 1).forEach(function(r){
    var nm = norm(r[map.name[0]]), no = map.no ? norm(r[map.no[0]]) : "";
    if (!nm && !no) return;
    var p = M.people.filter(function(x){ return (nm && (norm(x.emp.name) === nm || norm(x.emp.nippoName) === nm)) || (no && String(x.emp.no || "") === no); })[0];
    if (!p) { if (nm && !/合計|計$/.test(nm)) miss.push(nm); return; }
    var row = {};
    CMP.forEach(function(c){ if (!map[c[0]]) return; var sum = null; map[c[0]].forEach(function(j){ var v = nv(r[j]); if (v != null) sum = (sum || 0) + v; }); if (sum != null) row[c[0]] = sum; });
    if (Object.keys(row).length) { out[p.emp.id] = row; n++; }
  });
  return { rows: out, n: n, miss: miss, cols: Object.keys(map).filter(function(k){ return k !== "name" && k !== "no"; }).length };
}
function cmpSave(id, row){
  ensureMonth();
  var m = mo(); m.check = m.check || { rows: {} }; m.check.rows = m.check.rows || {};
  if (row && Object.keys(row).length) m.check.rows[id] = row; else delete m.check.rows[id];
  Store.set(["months", ui.ym, "check", "rows", id], row && Object.keys(row).length ? row : null);
}
act.payMode = function(d){ ui.payMode = d.k; ui.sel = null; render(); };
act.cmpPaste = function(){
  var ta = document.getElementById("cmpPaste"), r = cmpParse(ta ? ta.value : "");
  if (r.error) { toast(r.error); return; }
  if (!r.n) { toast("氏名が合う人が、1人もいませんでした" + (r.miss.length ? "（" + r.miss.slice(0, 3).join("・") + "）" : "")); return; }
  Object.keys(r.rows).forEach(function(id){ cmpSave(id, r.rows[id]); });
  Store.log(KQ.ymLabel(ui.ym) + "：他ソフトの金額を取り込んだ（" + r.n + "人）");
  render(); toast(r.n + "人分を取り込みました" + (r.miss.length ? "。社員に見つからない名前：" + r.miss.slice(0, 4).join("・") : ""));
};
act.cmpClear = function(){
  ask("照合の入力を、すべて消しますか？", KQ.ymLabel(ui.ym) + "分に入れた、他ソフトの金額が消えます。給与の計算は変わりません。", "消す", true).then(function(ok){
    if (!ok) return;
    var m = mo(); if (m) delete m.check;
    Store.set(["months", ui.ym, "check"], null); render();
  });
};
function cmpSheet(){
  var rows = cmpRows(), head = ["社員番号", "氏名"], body = [];
  CMP.forEach(function(c){ head.push(c[1] + "（アプリ）", c[1] + "（他ソフト）", c[1] + "（差）"); });
  M.people.forEach(function(p){
    var o = rows[p.emp.id] || {}, mine = cmpMine(p.slip), r = [p.emp.no || "", p.emp.name];
    CMP.forEach(function(c){ var has = o[c[0]] != null && o[c[0]] !== ""; r.push(mine[c[0]], has ? num(o[c[0]]) : "", has ? num(o[c[0]]) - mine[c[0]] : ""); });
    body.push(r);
  });
  return { name: "照合_" + ui.ym, head: 1, rows: [head].concat(body) };
}
act.cmpXls = function(){ saveXlsx("照合_" + ui.ym + ".xlsx", [cmpSheet()]); };

/* ================= はじまり ================= */
function defaultYm(){
  var ks = Object.keys(Store.db.months || {}).sort();
  if (Store.mode === "local" && ks.length) return ks[ks.length - 1];
  return KQ.ymAdd(today().slice(0, 7), -1);   /* 通常は、先月の分を計算する */
}
function boot(){
  ui.auto = {}; ui.pick = null; ui.plan = null;
  ui.ym = defaultYm(); ui.sel = null; ui.emp = null; ui.edit = null; ui.checked = null;
  var t = location.hash.replace("#", "");
  ui.tab = TABS.indexOf(t) >= 0 ? t : "home";
  return loadCur(ui.ym).then(refresh);
}
function start(){ return Store.loadAll().then(function(){ return Store.enter().catch(function(){}); }).then(boot).then(hotRestore); }
/* サンプルのページが新しい版に入れかわった時、見ていた所と、入力の途中の社員を戻す */
function hotRestore(){
  var h = window.claude && window.claude.hot;
  if (!h) return;
  try {
    if (typeof h.snapshot === "function") h.snapshot(function(){ return { ym: ui.ym, sel: ui.sel, emp: ui.emp, slipTab: ui.slipTab, setupTab: ui.setupTab }; });
    if (typeof h.ready === "function") h.ready(function(d){
      if (!d || !d.ym) return;
      ui.emp = d.emp || null; ui.slipTab = d.slipTab || "slip"; ui.setupTab = d.setupTab || "rule";
      ui.ym = d.ym;
      loadCur(d.ym).then(function(){ recalc(); ui.sel = d.sel || null; refresh(); });
    });
  } catch (e) {}
}
Store.onError = toast;
if (CFG.firebase && !CFG.firebase.apiKey) {
  /* つなぐ先の設定が、とちゅう。ためしモードで開くと、本物のデータをブラウザの中だけに入れてしまうので、開かない */
  root.innerHTML = '<div class="loginwrap"><div class="side"><h1>' + esc(CFG.appName || "おまかせ給与") + '</h1><p>給与計算・明細・年末調整</p></div>' +
    '<div class="login"><h2>準備中です</h2><p>つなぐ先の設定が、まだ終わっていません。<br>設定が終わると、ここに暗証番号の画面が出ます。</p></div></div>';
} else
Store.init().then(function(){
  if (Store.mode === "firebase") {
    return gate();
  }
  return start();
}).catch(function(e){
  root.innerHTML = '<p style="padding:40px">はじめられませんでした。<br><span class="muted">' + esc(e && e.message || e) + '</span></p>';
});
})();
