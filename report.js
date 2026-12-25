/* おまかせ給与 — 帳票（年間集計・賃金台帳・出勤簿・残業チェック・賞与・Excel のシート）
   計算は calc.js。ここは「並べ方」を作る所。画面なしで動く（node でテストできる）。 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./calc.js"));
  else root.KQ_REPORT = factory(root.KQ);
})(typeof self !== "undefined" ? self : this, function (KQ) {
"use strict";
var R = {}, num = KQ.num, r1 = KQ.r1;
function pad2(n){ return (n < 10 ? "0" : "") + n; }
function r2(v){ return Math.round(num(v) * 100) / 100; }
function lineAmt(list, id){ var l = (list || []).filter(function(x){ return x.id === id; })[0]; return l ? num(l.amount) : 0; }
function jd(ds){ var p = String(ds).split("-"); return Number(p[1]) + "/" + Number(p[2]); }
var TYPE = { daily: "日給", monthly: "月給", hourly: "時給" }, TAXT = { kou: "甲", otsu: "乙", none: "引かない" };
function empList(db){
  return Object.keys(db.employees || {}).map(function(k){ return db.employees[k]; })
    .sort(function(a, b){ return String(a.no || "").localeCompare(String(b.no || ""), "ja", { numeric: true }) || KQ.byLen(a.name, b.name); });
}

/* ================= その月の明細（締めた月は、締めた時のもの）================= */
R.monthSlips = function(db, ym){
  var m = db.months && db.months[ym];
  if (!m) return null;
  if (m.status === "closed" && m.final) return { closed: true, people: (m.final.people || []).map(function(p){ return { emp: p.emp, slip: p.slip }; }) };
  if (!(m.nippo && m.nippo.rows && m.nippo.rows.length)) return null;
  return { closed: false, people: KQ.calcMonth(db, ym, m).people.map(function(p){ return { emp: p.emp, slip: p.slip }; }) };
};
/* 支払日が year 年になる「働いた月」（年間集計は、支払日の年で数える。源泉徴収票・年末調整と同じ数え方） */
R.payYearMonths = function(year, S){
  var out = [];
  for (var i = -13; i <= 12; i++) { var ym = KQ.ymAdd(year + "-01", i); if (KQ.payDate(ym, S).slice(0, 4) === String(year)) out.push(ym); }
  return out;
};
/* 支払日の月 payYm に支払う給与は、どの「働いた月」の分か */
R.workYmOfPay = function(payYm, S){
  for (var i = -3; i <= 3; i++) { var ym = KQ.ymAdd(payYm, i); if (KQ.payDate(ym, S).slice(0, 7) === payYm) return ym; }
  return null;
};

/* ================= 賞与 ================= */
/* 賞与の「前の月の給与（保険を引いた後）」を、前の月に支払った給与から出す。分からなければ null */
R.prevSalaryBase = function(db, empId, payDate){
  var w = R.workYmOfPay(KQ.ymAdd(payDate.slice(0, 7), -1), db.settings);
  var ms = w && R.monthSlips(db, w);
  if (!ms) return null;
  var p = ms.people.filter(function(x){ return x.emp.id === empId; })[0];
  return p ? num(p.slip.taxBase) : null;
};
R.bonusRun = function(db, b){
  if (b.status === "closed" && b.final) return { closed: true, people: (b.final.people || []).map(function(p){ return { emp: p.emp, slip: p.slip, row: {} }; }) };
  var rows = b.rows || {};
  var people = empList(db).filter(function(e){ return e.active !== false || rows[e.id]; }).map(function(e){
    var row = rows[e.id] || {}, auto = R.prevSalaryBase(db, e.id, b.payDate);
    var prev = row.prev != null && row.prev !== "" ? num(row.prev) : auto;
    return { emp: e, row: row, prevAuto: auto,
      slip: KQ.calcBonus(e, row.amount, { settings: db.settings, payDate: b.payDate, prev: prev, manual: { items: row.items, tax: row.tax, memo: row.memo } }) };
  });
  return { closed: false, people: people };
};
R.bonusList = function(db){
  return Object.keys(db.bonuses || {}).map(function(k){ return db.bonuses[k]; }).filter(function(b){ return b && b.payDate; })
    .sort(function(a, b){ return String(a.payDate).localeCompare(String(b.payDate)); });
};

/* ================= 年間集計（支払日が year 年の分）================= */
R.yearLedger = function(db, year){
  var S = db.settings, months = R.payYearMonths(year, S), people = {}, order = [];
  function get(emp){
    if (!people[emp.id]) { people[emp.id] = { emp: (db.employees && db.employees[emp.id]) || emp, cells: {}, bonus: [],
      sum: { n: 0, gross: 0, nontax: 0, shaho: 0, tax: 0, nencho: 0, jumin: 0, ded: 0, net: 0, days: 0, wd: 0, ot: 0, hd: 0 } }; order.push(emp.id); }
    return people[emp.id];
  }
  function add(P, s, isBonus){
    var q = P.sum;
    q.gross += num(s.gross); q.nontax += num(s.nontax); q.shaho += num(s.shahoTotal); q.tax += num(s.tax); q.nencho += num(s.nencho);
    q.jumin += lineAmt(s.ded, "s_jumin"); q.ded += num(s.dedTotal); q.net += num(s.net);
    if (!isBonus) { q.n++; var a = s.att || {}; q.days += num(a.days); q.wd += num(a.wdNet); q.ot += num(a.ot) + num(a.hayade); q.hd += num(a.hdNet); }
  }
  var cols = months.map(function(ym){
    var ms = R.monthSlips(db, ym), c = { ym: ym, payDate: KQ.payDate(ym, S), has: !!ms, closed: !!(ms && ms.closed),
      sum: { n: 0, gross: 0, tax: 0, nencho: 0, jumin: 0, kenpo: 0, kaigo: 0, kosei: 0, kodomo: 0, koyo: 0, net: 0 }, city: {} };
    if (ms) ms.people.forEach(function(p){
      var P = get(p.emp), s = p.slip; P.cells[ym] = s; add(P, s, false);
      var q = c.sum; q.n++; q.gross += num(s.gross); q.tax += num(s.tax); q.nencho += num(s.nencho); q.net += num(s.net);
      ["kenpo", "kaigo", "kosei", "kodomo", "koyo"].forEach(function(k){ q[k] += lineAmt(s.ded, "s_" + k); });
      var j = lineAmt(s.ded, "s_jumin"); q.jumin += j;
      if (j) { var city = (P.emp.city || "").trim() || "（市町村が未入力）"; c.city[city] = (c.city[city] || 0) + j; }
    });
    return c;
  });
  var bonuses = R.bonusList(db).filter(function(b){ return String(b.payDate).slice(0, 4) === String(year); }).map(function(b){
    var run = R.bonusRun(db, b), c = { id: b.id, name: b.name || "賞与", payDate: b.payDate, closed: run.closed,
      sum: { n: 0, gross: 0, tax: 0, nencho: 0, jumin: 0, kenpo: 0, kaigo: 0, kosei: 0, kodomo: 0, koyo: 0, net: 0 } };
    run.people.forEach(function(p){
      if (!num(p.slip.gross)) return;
      var P = get(p.emp); P.bonus.push({ id: b.id, slip: p.slip }); add(P, p.slip, true);
      var q = c.sum; q.n++; q.gross += num(p.slip.gross); q.tax += num(p.slip.tax); q.net += num(p.slip.net);
      ["kenpo", "kaigo", "kosei", "kodomo", "koyo"].forEach(function(k){ q[k] += lineAmt(p.slip.ded, "s_" + k); });
    });
    return c;
  });
  var list = order.map(function(id){ return people[id]; })
    .sort(function(a, b){ return String(a.emp.no || "").localeCompare(String(b.emp.no || ""), "ja", { numeric: true }) || KQ.byLen(a.emp.name, b.emp.name); });
  return { year: year, months: cols, bonuses: bonuses, people: list };
};
/* 賃金台帳（1人・1年）。行＝項目、列＝月（＋賞与＋合計） */
R.ledgerTable = function(L, P){
  var S_cols = L.months.filter(function(c){ return P.cells[c.ym]; });
  var cols = S_cols.map(function(c){ return { label: KQ.ymLabel(c.ym).replace(/^\d+年/, "") + "分", slip: P.cells[c.ym], sub: jd(c.payDate) + "払い", closed: c.closed }; })
    .concat(P.bonus.map(function(b){ var c = L.bonuses.filter(function(x){ return x.id === b.id; })[0]; return { label: c.name, slip: b.slip, sub: jd(c.payDate) + "払い", closed: c.closed, bonus: true }; }));
  var payIds = [], dedIds = [], names = {};
  cols.forEach(function(c){
    (c.slip.pay || []).forEach(function(l){ if (payIds.indexOf(l.id) < 0) payIds.push(l.id); names[l.id] = l.name; });
    (c.slip.ded || []).forEach(function(l){ if (dedIds.indexOf(l.id) < 0) dedIds.push(l.id); names[l.id] = l.name; });
  });
  var rows = [], tot = function(vals){ return vals.reduce(function(a, v){ return a + num(v); }, 0); };
  function row(label, fn, kind, sum){
    var vals = cols.map(function(c){ var v = fn(c); return v == null ? "" : v; });
    var tv = sum === false ? "" : tot(vals);
    rows.push({ label: label, vals: vals, total: kind === "time" && !tv ? "" : tv, kind: kind || "" });
  }
  var att = function(k, dec){ return function(c){ if (c.bonus) return ""; var v = num((c.slip.att || {})[k]); return v ? (dec ? r1(v) : v) : ""; }; };
  row("支払日", function(c){ return c.sub; }, "text", false);
  row("出勤日数", att("days"), "time");
  row("労働時間（平日）", att("wdNet", 1), "time");
  row("残業時間", att("ot", 1), "time");
  row("早出時間", att("hayade", 1), "time");
  row("休日時間", att("hdNet", 1), "time");
  row("深夜時間", att("shinya", 1), "time");
  row("移動時間", att("ido", 1), "time");
  row("有給（日）", att("paidDays", 1), "time");
  payIds.forEach(function(id){ row(names[id], function(c){ return lineAmt(c.slip.pay, id) || ""; }, "pay"); });
  row("支給合計", function(c){ return num(c.slip.gross); }, "sum");
  dedIds.forEach(function(id){ row(names[id], function(c){ return lineAmt(c.slip.ded, id) || ""; }, "ded"); });
  row("控除合計", function(c){ return num(c.slip.dedTotal); }, "sum");
  row("差引支給額", function(c){ return num(c.slip.net); }, "net");
  return { cols: cols, rows: rows };
};

/* ================= 残業チェック（36協定）=================
   法律の上限（建設業も2024年4月から）：月45時間・年360時間。特別な約束（特別条項）があっても、
   年720時間まで／45時間を超えてよいのは年6回まで／残業＋休日が月100時間未満／残業＋休日の2〜6か月の平均が80時間以内。
   ここでは「残業＋早出」を残業、「休日工場＋休日現場」を休日として数える。
   1日7時間の会社では、7〜8時間目も残業に入るので、法律の数え方より少し多めに出る（安全なほうにずれる）。 */
R.OT = { month: 45, year: 360, yearMax: 720, monthMax: 100, avg: 80, times: 6 };
R.otYearMonths = function(year, startMonth){
  var out = [], s = year + "-" + pad2(Math.min(12, Math.max(1, num(startMonth) || 4)));
  for (var i = 0; i < 12; i++) out.push(KQ.ymAdd(s, i));
  return out;
};
R.otWatch = function(db, months){
  var S = db.settings, aggs = months.map(function(ym){
    var m = db.months && db.months[ym];
    return m && m.nippo && m.nippo.rows && m.nippo.rows.length ? KQ.aggregate(m.nippo.rows, S) : null;
  });
  var people = empList(db).map(function(e){
    var key = e.nippoName || e.name, any = false;
    var m = months.map(function(ym, i){
      var a = aggs[i] && aggs[i][key];
      if (!aggs[i]) return { ym: ym, has: false, ot: 0, hd: 0 };
      if (a) any = true;
      return { ym: ym, has: true, ot: a ? r1(a.otAll) : 0, hd: a ? r1(a.hdNet) : 0 };
    });
    var sum = m.reduce(function(x, c){ return x + c.ot; }, 0), over = m.filter(function(c){ return c.ot > R.OT.month; }).length, flags = [];
    var max = m.reduce(function(x, c){ return Math.max(x, c.ot + c.hd); }, 0), avgBad = null;
    for (var n = 2; n <= 6 && !avgBad; n++) for (var i = 0; i + n <= m.length; i++) {
      var w = m.slice(i, i + n);
      if (!w.every(function(c){ return c.has; })) continue;
      var av = w.reduce(function(x, c){ return x + c.ot + c.hd; }, 0) / n;
      if (av > R.OT.avg) { avgBad = { from: w[0].ym, to: w[n - 1].ym, avg: r1(av) }; break; }
    }
    if (max >= R.OT.monthMax) flags.push({ level: "stop", text: "残業＋休日が月100時間以上の月があります" });
    if (avgBad) flags.push({ level: "stop", text: KQ.ymLabel(avgBad.from) + "〜" + KQ.ymLabel(avgBad.to) + "の、残業＋休日の平均が80時間を超えています（" + avgBad.avg + "時間）" });
    if (sum > R.OT.yearMax) flags.push({ level: "stop", text: "残業が年720時間を超えています" });
    else if (sum > R.OT.year) flags.push({ level: "warn", text: "残業が年360時間を超えています（特別条項の約束が要ります）" });
    if (over > R.OT.times) flags.push({ level: "stop", text: "45時間を超えた月が" + over + "回です（年6回まで）" });
    else if (over > 0) flags.push({ level: "warn", text: "45時間を超えた月が" + over + "回あります（特別条項の約束が要ります。年6回まで）" });
    return { emp: e, m: m, sum: r1(sum), over: over, max: r1(max), flags: flags, any: any };
  }).filter(function(p){ return p.any || p.emp.active !== false; });
  return { months: months, people: people };
};

/* ================= 出勤簿（1人・1か月。1日1行）================= */
R.attBook = function(att, ym){
  var last = KQ.lastDay(ym), days = [], K = KQ.PAPER_KINDS, tot = { wd: 0, ot: 0, hd: 0, ido: 0, hayade: 0, shinya: 0, toppatsu: 0, late: 0, early: 0, days: 0, off: 0 };
  for (var i = 1; i <= last; i++) {
    var d = ym + "-" + pad2(i), rows = (att.rows || []).filter(function(r){ return r.d === d; }), h = {}, late = 0, early = 0, jobs = [], leads = [], trip = false, night = false;
    rows.forEach(function(r){
      K.forEach(function(k){ if (r.h && r.h[k]) h[k] = (h[k] || 0) + num(r.h[k]); });
      late += num(r.late); early += num(r.early);
      var j = [r.no, r.j].filter(Boolean).join(" "); if (j && jobs.indexOf(j) < 0) jobs.push(j);
      var ld = KQ.isKsRow(r) ? [r.kan ? "監督 " + r.kan : "", KQ.ksList(r.shiki).length ? "指揮者 " + KQ.ksList(r.shiki).join("・") : ""].filter(Boolean).join("／") : (r.f || "");
      if (ld && leads.indexOf(ld) < 0) leads.push(ld);
      if (r.s) trip = true; if (r.y) night = true;
    });
    var wdt = new Date(d + "T00:00:00").getDay(), red = KQ.redDayOf(d);
    var day = { d: d, day: i, wd: KQ.WD[wdt], red: red, sat: wdt === 6, work: rows.length > 0,
      hWd: num(h["平日工場"]) + num(h["平日現場"]), hOt: num(h["工場残業"]) + num(h["現場残業"]), hHd: num(h["休日工場"]) + num(h["休日現場"]),
      hIdo: num(h["移動行き"]) + num(h["移動帰り"]), hayade: num(h["早出"]), shinya: num(h["深夜"]), toppatsu: num(h["突発"]),
      late: late, early: early, off: (att.offDates && att.offDates[d]) || "", jobs: jobs.join("／"), lead: leads.join("／"),
      mark: [trip ? "出張" : "", night ? "夜勤" : ""].filter(Boolean).join("・") };
    days.push(day);
    tot.wd += day.hWd; tot.ot += day.hOt; tot.hd += day.hHd; tot.ido += day.hIdo; tot.hayade += day.hayade; tot.shinya += day.shinya; tot.toppatsu += day.toppatsu;
    tot.late += late; tot.early += early; if (day.work) tot.days++; if (day.off) tot.off++;
  }
  return { days: days, total: tot };
};

/* ================= Excel のシート（内容だけ。ファイルにするのは xlsx.js）================= */
var H = function(v){ return { v: v, s: "head" }; }, T = function(v){ return { v: v, s: "total" }; }, B = function(v){ return { v: v, s: "bold" }; };
var n1 = function(v){ v = num(v); return v ? { v: r1(v), s: "num1" } : ""; };
R.sheetPay = function(M, ym){
  var t = KQ.payTable(M.people.map(function(p){ return p.slip; }));
  return { name: "給与一覧", head: 1, freeze: { row: 1, col: 2 }, rows: [t.head].concat(t.body).concat([t.total.map(function(v){ return T(v); })]) };
};
R.sheetTime = function(M, S, ym){
  var a = KQ.timeTable(M.people, S, ym);
  return { name: "時間一覧", head: 1, freeze: { row: 1, col: 2 }, rows: [a[0]].concat(a.slice(1).map(function(r){ return r.map(function(v, i){ return typeof v === "number" && i > 1 && Math.round(v) !== v ? { v: v, s: v * 10 % 1 ? "num2" : "num1" } : v; }); })) };
};
R.sheetLines = function(M){
  var rows = [["社員番号", "氏名", "区分", "項目", "金額", "計算の内訳", "手修正"]];
  M.people.forEach(function(p){
    var s = p.slip;
    (s.pay || []).forEach(function(l){ rows.push([s.no, s.name, "支給", l.name, num(l.amount), l.note || "", l.edited ? "○（自動は " + num(l.auto) + "）" : ""]); });
    rows.push([s.no, s.name, "支給", B("支給合計"), T(num(s.gross)), "", ""]);
    (s.ded || []).forEach(function(l){ rows.push([s.no, s.name, "控除", l.name, num(l.amount), l.note || "", l.edited ? "○（自動は " + num(l.auto) + "）" : ""]); });
    rows.push([s.no, s.name, "控除", B("控除合計"), T(num(s.dedTotal)), "", ""]);
    rows.push([s.no, s.name, "", B("差引支給額"), T(num(s.net)), s.unitNote || "", ""]);
  });
  return { name: "明細（計算の内訳）", head: 1, freeze: { row: 1, col: 2 }, widths: [9, 12, 6, 24, 12, 56, 18], rows: rows };
};
R.sheetDaily = function(M, ym){
  var rows = [["社員番号", "氏名", "日付", "曜日", "平日", "残業", "休日", "移動", "早出", "深夜", "突発", "遅刻", "早退", "休み", "出張・夜勤", "工事", "職長／監督・指揮者"]];
  M.people.forEach(function(p){
    var bk = R.attBook(p.att, ym);
    bk.days.forEach(function(d){
      if (!d.work && !d.off) return;
      rows.push([p.emp.no || "", p.emp.name, d.d, d.wd + (d.red && d.red !== "日曜" ? "・祝" : ""), n1(d.hWd), n1(d.hOt), n1(d.hHd), n1(d.hIdo), n1(d.hayade), n1(d.shinya), n1(d.toppatsu), n1(d.late), n1(d.early), d.off, d.mark, d.jobs, d.lead]);
    });
  });
  return { name: "出勤簿（1日ずつ）", head: 1, freeze: { row: 1, col: 3 }, rows: rows };
};
R.sheetKinshu = function(M){
  var rows = [["社員番号", "氏名", "差引支給額"].concat(KQ.KINSHU.map(function(k){ return k.toLocaleString("ja-JP") + "円"; }))], tot = KQ.KINSHU.map(function(){ return 0; }), sum = 0;
  M.people.forEach(function(p){
    var k = KQ.kinshu(p.slip.net); sum += num(p.slip.net); k.forEach(function(v, i){ tot[i] += v; });
    rows.push([p.slip.no, p.slip.name, num(p.slip.net)].concat(k.map(function(v){ return v || ""; })));
  });
  rows.push([T(""), T("合計"), T(sum)].concat(tot.map(function(v){ return T(v); })));
  return { name: "手取りの一覧（金種）", head: 1, rows: rows };
};
R.sheetEmployees = function(db){
  var S = db.settings, fixed = (S.payItems || []).filter(function(i){ return i.on !== false && i.type === "fixed"; });
  var rows = [["社員番号", "氏名", "日報での名前", "在籍", "性別", "所属", "生年月日", "入社日", "退職日", "給与形態", "金額", "扶養の人数", "所得税", "住民税（毎月）", "住民税（6月）", "住民税の市町村",
    "社会保険", "標準報酬（健保）", "標準報酬（厚年）", "雇用保険"].concat(fixed.map(function(i){ return i.name; })).concat(["メモ"])];
  empList(db).forEach(function(e){
    var sh = e.shaho || {};
    rows.push([e.no || "", e.name, e.nippoName || e.name, e.active === false ? "退職者" : "○", e.sex || "", e.dept || "", e.birth || "", e.join || "", e.leave || "", TYPE[e.payType] || "", num(e.base),
      e.dep == null || e.dep === "" ? "" : num(e.dep), TAXT[e.taxType] || "", num(e.jumin) || "", num(e.juminJune) || "", e.city || "", sh.on ? "○" : "", num(sh.kenpoStd) || "", num(sh.koseiStd) || "", e.koyo ? "○" : ""]
      .concat(fixed.map(function(i){ return num(e.fixed && e.fixed[i.id]) || ""; })).concat([e.memo || ""]));
  });
  return { name: "社員", head: 1, freeze: { row: 1, col: 2 }, rows: rows };
};
R.sheetSettings = function(db){
  var S = db.settings, c = S.company, r = S.rules, rows = [[{ v: "会社の決まり", s: "title" }], ["項目", "内容"]];
  rows.push(["会社の名前", c.name || ""], ["支払日", (num(c.payOffset) ? "次の月の" : "同じ月の") + (c.payDay === "end" ? "末日" : c.payDay + "日")], ["社会保険を引く月", c.shahoMonth === "pay" ? "支払う月の分" : "働いた月の分"],
    ["月給の人の1か月の時間", num(r.monthHours)], ["月給の人の1か月の日数", num(r.monthDays)], ["残業60時間超の増し", r.ot60 ? "する" : "しない"], ["残業を知らせる時間", num(r.otAlert)],
    ["36協定の1年が始まる月", num(r.ot36Start) + "月"], ["職長手当で数えない人", (r.yakuin || []).join("、")], ["現場ごとの特別な手当", KQ.specialText(r.special)]);
  (r.dayHours || []).forEach(function(d){ rows.push(["1日の時間（" + d.from + " から）", num(d.h)]); });
  (r.minWage || []).forEach(function(d){ rows.push(["最低賃金（" + d.from + " から）", num(d.yen)]); });
  rows.push([], [{ v: "手当と控除", s: "title" }], [H("名前"), H("支給か控除か"), H("種類"), H("倍率／1回の金額"), H("使う"), H("税金がかかる"), H("雇用保険"), H("残業の元")]);
  (S.payItems || []).forEach(function(i){
    rows.push([i.name, i.side === "ded" ? "控除" : "支給", i.type, i.type === "time" ? (num(i.flat) > 0 ? KQ.itemText(i) : { v: num(i.mult), s: "num2" }) : (i.type === "count" ? num(i.unit) : ""), i.on === false ? "" : "○",
      i.side === "ded" ? "" : (i.taxable === false ? "" : "○"), i.side === "ded" ? "" : (i.koyo === false ? "" : "○"), i.inOT ? "○" : ""]);
  });
  rows.push([], [{ v: "保険の率", s: "title" }], [H("何月分から"), H("健康保険（％）"), H("介護保険（％）"), H("厚生年金（％）")]);
  (S.rates.shaho || []).forEach(function(x){ rows.push([x.from, { v: num(x.kenpo), s: "num2" }, { v: num(x.kaigo), s: "num2" }, { v: num(x.kosei), s: "num2" }]); });
  rows.push([H("何月分から"), H("子ども・子育て支援金（％）")]);
  (S.rates.kodomo || []).forEach(function(x){ rows.push([x.from, { v: num(x.rate), s: "num2" }]); });
  rows.push([H("何月から"), H("雇用保険・本人（/1000）")]);
  (S.rates.koyo || []).forEach(function(x){ rows.push([x.from, { v: num(x.worker), s: "num1" }]); });
  return { name: "設定", head: 2, freeze: { row: 0, col: 0 }, widths: [34, 22, 14, 18, 8, 14, 10, 10], rows: rows };
};
R.sheetYear = function(L){
  var rows = [["社員番号", "氏名", "給与の月数", "出勤日数", "支給計", "うち非課税", "社会保険料", "所得税", "年末調整（−は還付）", "住民税", "控除計", "差引支給額", "うち賞与"]], t = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  L.people.forEach(function(P){
    var q = P.sum, bonus = P.bonus.reduce(function(a, b){ return a + num(b.slip.gross); }, 0), v = [q.n, q.days, q.gross, q.nontax, q.shaho, q.tax, q.nencho, q.jumin, q.ded, q.net, bonus];
    v.forEach(function(x, i){ t[i] += x; });
    rows.push([P.emp.no || "", P.emp.name].concat(v));
  });
  rows.push([T(""), T("合計")].concat(t.map(function(x){ return T(x); })));
  return { name: L.year + "年 年間合計", head: 1, freeze: { row: 1, col: 2 }, rows: rows };
};
R.sheetLedger = function(L){
  var rows = [];
  L.people.forEach(function(P){
    var t = R.ledgerTable(L, P);
    if (!t.cols.length) return;
    rows.push([{ v: "賃金台帳　" + L.year + "年（支払日）　" + (P.emp.no ? "No." + P.emp.no + "　" : "") + P.emp.name + (P.emp.sex ? "（" + P.emp.sex + "）" : "") + (P.emp.dept ? "　" + P.emp.dept : ""), s: "title" }]);
    rows.push([H("項目")].concat(t.cols.map(function(c){ return H(c.label + (c.closed ? "" : "（まだ締めていない）")); })).concat([H("合計")]));
    t.rows.forEach(function(r){
      var st = r.kind === "sum" || r.kind === "net" ? "total" : null;
      rows.push([st ? T(r.label) : r.label].concat(r.vals.map(function(v){ return st ? T(v) : (r.kind === "time" && typeof v === "number" && Math.round(v) !== v ? { v: v, s: "num1" } : v); }))
        .concat([r.total === "" ? "" : (st ? T(r.total) : (r.kind === "time" ? { v: r1(r.total), s: "num1" } : r.total))]));
    });
    rows.push([]);
  });
  if (!rows.length) rows.push(["この年の給与は、まだありません"]);
  return { name: "賃金台帳", head: 0, freeze: { row: 0, col: 1 }, widths: [24], rows: rows };
};
R.sheetRemit = function(L){
  var rows = [["支払日", "対象", "人数", "支給計", "所得税", "年末調整（−は還付）", "住民税", "健康保険", "介護保険", "厚生年金", "子ども・子育て支援金", "雇用保険", "差引支給額", "締め"]], t = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  var all = L.months.filter(function(c){ return c.has; }).map(function(c){ return { d: c.payDate, what: KQ.ymLabel(c.ym) + "分の給与", c: c }; })
    .concat(L.bonuses.map(function(c){ return { d: c.payDate, what: c.name, c: c }; })).sort(function(a, b){ return a.d.localeCompare(b.d); });
  all.forEach(function(x){
    var q = x.c.sum, v = [q.n, q.gross, q.tax, num(q.nencho), q.jumin, q.kenpo, q.kaigo, q.kosei, q.kodomo, q.koyo, q.net];
    v.forEach(function(n, i){ t[i] += n; });
    rows.push([x.d, x.what].concat(v).concat([x.c.closed ? "締め済み" : "未締め"]));
  });
  rows.push([T("合計"), T("")].concat(t.map(function(n, i){ return T(i === 0 ? "" : n); })).concat([T("")]));
  var cities = {};
  L.months.forEach(function(c){ Object.keys(c.city).forEach(function(k){ cities[k] = 1; }); });
  var names = Object.keys(cities).sort();
  if (names.length) {
    rows.push([], [{ v: "住民税（納付先の市町村別）", s: "title" }], [H("支払日")].concat(names.map(function(n){ return H(n); })).concat([H("合計")]));
    L.months.filter(function(c){ return c.has; }).forEach(function(c){
      var v = names.map(function(n){ return num(c.city[n]) || ""; });
      rows.push([c.payDate].concat(v).concat([T(names.reduce(function(a, n){ return a + num(c.city[n]); }, 0))]));
    });
  }
  return { name: "納付（税・社会保険料）", head: 1, rows: rows };
};
R.sheetOt = function(W){
  var rows = [["社員番号", "氏名"].concat(W.months.map(function(ym){ return KQ.ymLabel(ym).replace(/^\d+年/, ""); })).concat(["年間の残業", "45時間超の回数", "残業＋休日の最大月", "要確認"])];
  W.people.forEach(function(p){
    rows.push([p.emp.no || "", p.emp.name].concat(p.m.map(function(c){ return c.has ? { v: c.ot, s: "num1" } : ""; }))
      .concat([{ v: p.sum, s: "num1" }, p.over || "", { v: p.max, s: "num1" }, p.flags.map(function(f){ return f.text; }).join("／")]));
  });
  return { name: "残業（36協定）", head: 1, freeze: { row: 1, col: 2 }, rows: rows };
};
R.sheetBonus = function(db, year){
  var rows = [["支払日", "名前", "社員番号", "氏名", "賞与", "健康保険", "介護保険", "厚生年金", "子ども・子育て支援金", "雇用保険", "所得税", "控除の合計", "差引支給額", "前の月の給与（保険の後）", "締め"]], any = false;
  R.bonusList(db).filter(function(b){ return String(b.payDate).slice(0, 4) === String(year); }).forEach(function(b){
    var run = R.bonusRun(db, b);
    run.people.forEach(function(p){
      var s = p.slip; if (!num(s.gross)) return; any = true;
      rows.push([b.payDate, b.name || "賞与", s.no, s.name, num(s.gross)].concat(["kenpo", "kaigo", "kosei", "kodomo", "koyo", "tax"].map(function(k){ return lineAmt(s.ded, "s_" + k) || ""; }))
        .concat([num(s.dedTotal), num(s.net), s.prev == null ? "" : num(s.prev), run.closed ? "締め済み" : "未締め"]));
    });
  });
  return any ? { name: "賞与", head: 1, freeze: { row: 1, col: 4 }, rows: rows } : null;
};
/* すべてを1つのファイルに。M＝その月の計算、L＝年間集計、W＝残業チェック */
R.allSheets = function(db, ym, M, L, W){
  var mm = KQ.ymLabel(ym).replace(/^\d+年/, ""), out = [];
  var add = function(s, prefix){ if (s) { s.name = (prefix || "") + s.name; out.push(s); } };
  add(R.sheetPay(M, ym), mm + "_"); add(R.sheetTime(M, db.settings, ym), mm + "_"); add(R.sheetLines(M), mm + "_"); add(R.sheetDaily(M, ym), mm + "_"); add(R.sheetKinshu(M), mm + "_");
  if (L) { add(R.sheetYear(L)); add(R.sheetLedger(L)); add(R.sheetRemit(L)); add(R.sheetBonus(db, L.year)); }
  if (W) add(R.sheetOt(W));
  add(R.sheetEmployees(db)); add(R.sheetSettings(db));
  return out;
};

return R;
});
