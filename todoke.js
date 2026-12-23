/* おまかせ給与：役所に出す届けの「もとの数字」と、会社が出す分（画面なしで動く）
   ・算定基礎（7月）：4・5・6月に支払った給与の平均から、9月分からの標準報酬月額の案を出す
   ・月額変更の気づき：3か月の平均が、今の等級と2等級以上違う人を見つける
   ・労働保険の年度更新（6〜7月）：4月〜次の年の3月の賃金の合計
   ・会社が出す分（法定福利費）の目安
   ・労働者名簿
   等級の表は、協会けんぽ・日本年金機構の「保険料額表」（全国同じ）。 */
(function(root, factory){
  if (typeof module === "object" && module.exports) module.exports = factory(require("./calc.js"), require("./report.js"));
  else root.KQ_TODOKE = factory(root.KQ, root.KQ_REPORT);
})(this, function(KQ, RP){
"use strict";
var D = {}, num = KQ.num;
function lineAmt(list, id){ var l = (list || []).filter(function(x){ return x.id === id; })[0]; return l ? num(l.amount) : 0; }

/* 標準報酬月額（健康保険の1〜50等級）。LOW＝その等級になる報酬月額の下の線 */
D.STD = [58000, 68000, 78000, 88000, 98000, 104000, 110000, 118000, 126000, 134000, 142000, 150000, 160000, 170000, 180000, 190000, 200000,
  220000, 240000, 260000, 280000, 300000, 320000, 340000, 360000, 380000, 410000, 440000, 470000, 500000, 530000, 560000, 590000, 620000, 650000,
  680000, 710000, 750000, 790000, 830000, 880000, 930000, 980000, 1030000, 1090000, 1150000, 1210000, 1270000, 1330000, 1390000];
D.LOW = [0, 63000, 73000, 83000, 93000, 101000, 107000, 114000, 122000, 130000, 138000, 146000, 155000, 165000, 175000, 185000, 195000,
  210000, 230000, 250000, 270000, 290000, 310000, 330000, 350000, 370000, 395000, 425000, 455000, 485000, 515000, 545000, 575000, 605000, 635000,
  665000, 695000, 730000, 770000, 810000, 855000, 905000, 955000, 1005000, 1055000, 1115000, 1175000, 1235000, 1295000, 1355000];
/* 厚生年金の上の線（標準報酬月額）。2027年9月から3回、上がる */
D.KOSEI_CAP = [["2000-01", 650000], ["2027-09", 680000], ["2028-09", 710000], ["2029-09", 750000]];
D.KOSEI_MIN = 88000;
/* アプリに入っている等級の表 ＋ 画面から直した表（設定の law.grade。年次更新の画面から直す） */
var GRADE0 = { std: D.STD, low: D.LOW, cap: D.KOSEI_CAP, koseiMin: D.KOSEI_MIN };
D.BUILTIN = GRADE0;
D.setLaw = function(g){
  var ok = g && Array.isArray(g.std) && Array.isArray(g.low) && g.std.length === g.low.length && g.std.length > 0;
  D.STD = ok ? g.std.map(Number) : GRADE0.std; D.LOW = ok ? g.low.map(Number) : GRADE0.low;
  D.KOSEI_CAP = g && Array.isArray(g.cap) && g.cap.length ? g.cap.map(function(x){ return [String(x[0]), Number(x[1])]; }) : GRADE0.cap;
  D.KOSEI_MIN = g && Number(g.koseiMin) > 0 ? Number(g.koseiMin) : GRADE0.koseiMin;
};
D.koseiCap = function(ym){ var c = D.KOSEI_CAP[0][1]; D.KOSEI_CAP.forEach(function(x){ if (ym >= x[0]) c = x[1]; }); return c; };
/* 報酬の平均から、健康保険の等級と標準報酬月額 */
D.kenpoGrade = function(avg){
  var g = 1, i;
  for (i = 0; i < D.LOW.length; i++) if (avg >= D.LOW[i]) g = i + 1;
  return { grade: g, std: D.STD[g - 1] };
};
/* 厚生年金（1等級＝88,000円。上は、その月の上の線まで）。ym＝使い始める月 */
D.koseiGrade = function(avg, ym){
  var k = D.kenpoGrade(avg), cap = D.koseiCap(ym || "2000-01"), std = Math.min(Math.max(k.std, D.KOSEI_MIN), cap);
  return { grade: D.STD.indexOf(std) + 1 - D.STD.indexOf(D.KOSEI_MIN), std: std };
};
/* 標準報酬月額から、健康保険の等級（表にない金額は0） */
D.gradeOfStd = function(std){ var i = D.STD.indexOf(Math.round(num(std))); return i < 0 ? 0 : i + 1; };

/* 支払基礎日数：月給は暦の日数（欠勤で引く人は、決まった日数 − 欠勤）。日給・時給は、出た日 ＋ 有給 */
D.baseDays = function(slip, ym, S){
  var a = slip.att || {};
  if (slip.payType === "monthly") return num(a.absentDays) > 0 ? Math.max(0, Math.round(num(S.rules.monthDays) || 21) - num(a.absentDays)) : KQ.lastDay(ym);
  return num(a.days) + num(a.paidDays);
};
function empsOf(ms){ return (ms && ms.people) || []; }
function cellOf(db, payYm){
  var S = db.settings, ym = RP.workYmOfPay(payYm, S), ms = ym ? RP.monthSlips(db, ym) : null, map = {};
  empsOf(ms).forEach(function(p){ map[p.emp.id] = { emp: p.emp, slip: p.slip, days: D.baseDays(p.slip, ym, S), amount: num(p.slip.gross) }; });
  return { payYm: payYm, ym: ym, has: !!ms, closed: !!(ms && ms.closed), map: map };
}
function sortEmp(a, b){ return String(a.emp.no || "").localeCompare(String(b.emp.no || ""), "ja", { numeric: true }) || KQ.byLen(a.emp.name, b.emp.name); }

/* 算定基礎：その年の4・5・6月に支払った給与 */
D.santei = function(db, year){
  var cols = ["04", "05", "06"].map(function(m){ return cellOf(db, year + "-" + m); }), people = {}, useYm = year + "-09";
  cols.forEach(function(c){ Object.keys(c.map).forEach(function(id){ people[id] = people[id] || { emp: (db.employees && db.employees[id]) || c.map[id].emp }; }); });
  var rows = Object.keys(people).map(function(id){ return people[id]; }).filter(function(p){ return p.emp.shaho && p.emp.shaho.on; }).sort(sortEmp).map(function(p){
    var cells = cols.map(function(c){ var x = c.map[p.emp.id]; return x ? { days: x.days, amount: x.amount, ok: x.days >= 17 } : null; });
    var ok = cells.filter(function(x){ return x && x.ok; }), sum = ok.reduce(function(a, x){ return a + x.amount; }, 0), avg = ok.length ? Math.floor(sum / ok.length) : 0;
    var cur = { kenpo: num(p.emp.shaho.kenpoStd), kosei: num(p.emp.shaho.koseiStd) || num(p.emp.shaho.kenpoStd) };
    var kp = ok.length ? D.kenpoGrade(avg) : null, ks = ok.length ? D.koseiGrade(avg, useYm) : null, note = "";
    if (!ok.length) note = "支払基礎日数17日以上の月がありません。従前の標準報酬月額になります（年金事務所に確認してください）";
    else if (ok.length < 3) note = ok.length + "か月の平均（17日未満の月・給与のない月は除外）";
    return { emp: p.emp, cells: cells, n: ok.length, sum: sum, avg: avg, kenpo: kp, kosei: ks, cur: cur,
      change: !!(kp && (kp.std !== cur.kenpo || ks.std !== cur.kosei)), note: note };
  });
  return { year: year, cols: cols, rows: rows, useYm: useYm };
};

/* 月額変更の気づき：payYm までの3か月に支払った給与の平均と、今の等級を比べる */
D.geppen = function(db, payYm){
  var S = db.settings, cols = [-2, -1, 0].map(function(i){ return cellOf(db, KQ.ymAdd(payYm, i)); }), before = cellOf(db, KQ.ymAdd(payYm, -3)), people = {};
  var fixedIds = (S.payItems || []).filter(function(i){ return i.type === "fixed" && i.side !== "ded"; }).map(function(i){ return i.id; });
  var sig = function(slip){ return Math.round(num(slip.unit) * 100) + "|" + fixedIds.map(function(id){ return lineAmt(slip.pay, id); }).join(","); };
  cols.forEach(function(c){ Object.keys(c.map).forEach(function(id){ people[id] = people[id] || { emp: (db.employees && db.employees[id]) || c.map[id].emp }; }); });
  var rows = Object.keys(people).map(function(id){ return people[id]; }).filter(function(p){ return p.emp.shaho && p.emp.shaho.on; }).sort(sortEmp).map(function(p){
    var cells = cols.map(function(c){ var x = c.map[p.emp.id]; return x ? { days: x.days, amount: x.amount, ok: x.days >= 17 } : null; });
    var full = cells.every(function(x){ return x && x.ok; }), avg = full ? Math.floor(cells.reduce(function(a, x){ return a + x.amount; }, 0) / 3) : 0;
    var curStd = num(p.emp.shaho.kenpoStd), curG = D.gradeOfStd(curStd), kp = full ? D.kenpoGrade(avg) : null, diff = kp && curG ? kp.grade - curG : null;
    var b = before.map[p.emp.id], f = cols[0].map[p.emp.id], changed = b && f ? sig(b.slip) !== sig(f.slip) : null, level = "", text = "";
    if (!full) text = "支払基礎日数17日以上の月が3か月そろっていないため、判定していません";
    else if (!curG) text = "現在の標準報酬月額が等級表にない金額です。社員の登録内容を確認してください";
    else if (Math.abs(diff) < 2) text = "現在の等級と同水準です";
    else if (changed === false) text = "2等級以上の差がありますが、固定的賃金（基本給・毎月の手当）に変動が見られません。通常、届出は不要です";
    else { level = "warn"; text = "2等級以上の差があります。" + (changed ? "固定的賃金に変動があります。" : "固定的賃金に変動があれば、") + "月額変更届が必要です。確認してください"; }
    return { emp: p.emp, cells: cells, full: full, avg: avg, kenpo: kp, curStd: curStd, curGrade: curG, diff: diff, changed: changed, level: level, text: text };
  });
  return { payYm: payYm, cols: cols, rows: rows };
};

/* 労働保険の年度更新：fy年4月〜次の年3月に働いた分の賃金（賞与は、その間に支払った分） */
D.roudou = function(db, fy){
  var S = db.settings, months = [], i, tot = { nAll: 0, wageAll: 0, nKoyo: 0, wageKoyo: 0 };
  var isRosai = function(e){ return e.rosai !== false; }, isKoyo = function(e){ return !!e.koyo; };
  for (i = 0; i < 12; i++) {
    var ym = KQ.ymAdd(fy + "-04", i), ms = RP.monthSlips(db, ym), c = { ym: ym, label: KQ.ymLabel(ym) + "分の給与", has: !!ms, closed: !!(ms && ms.closed), nAll: 0, wageAll: 0, nKoyo: 0, wageKoyo: 0 };
    empsOf(ms).forEach(function(p){
      var e = (db.employees && db.employees[p.emp.id]) || p.emp, w = num(p.slip.gross);
      if (isRosai(e)) { c.nAll++; c.wageAll += w; }
      if (isKoyo(e)) { c.nKoyo++; c.wageKoyo += w; }
    });
    months.push(c);
  }
  var from = fy + "-04-01", to = (fy + 1) + "-03-31";
  var bonus = RP.bonusList(db).filter(function(b){ return b.payDate >= from && b.payDate <= to; }).map(function(b){
    var run = RP.bonusRun(db, b), c = { ym: "", label: (b.name || "賞与") + "（" + b.payDate + " 払い）", has: true, closed: run.closed, nAll: 0, wageAll: 0, nKoyo: 0, wageKoyo: 0, bonus: true };
    run.people.forEach(function(p){
      var w = num(p.slip.gross); if (!w) return;
      var e = (db.employees && db.employees[p.emp.id]) || p.emp;
      if (isRosai(e)) { c.nAll++; c.wageAll += w; }
      if (isKoyo(e)) { c.nKoyo++; c.wageKoyo += w; }
    });
    return c;
  });
  var all = months.concat(bonus);
  all.forEach(function(c){ tot.wageAll += c.wageAll; tot.wageKoyo += c.wageKoyo; });
  var kr = KQ.pick(S.rates && S.rates.koyo, fy + "-04").v || {}, rr = KQ.pick(S.rates && S.rates.rosai, fy + "-04").v || {};
  var koyoRate = num(kr.worker) + D.koyoEmployer(kr), rosaiRate = num(rr.rate);
  var baseAll = Math.floor(tot.wageAll / 1000) * 1000, baseKoyo = Math.floor(tot.wageKoyo / 1000) * 1000;
  return { fy: fy, rows: all, total: tot, baseAll: baseAll, baseKoyo: baseKoyo, koyoRate: koyoRate, rosaiRate: rosaiRate,
    koyoYen: Math.floor(baseKoyo * koyoRate / 1000), rosaiYen: rosaiRate ? Math.floor(baseAll * rosaiRate / 1000) : null,
    months: months.filter(function(c){ return c.has; }).length };
};
/* 雇用保険の会社の分（千分率）。入っていない時は、本人の分から決める（建設 6→10.5、一般 5→8.5） */
D.koyoEmployer = function(row){
  if (!row) return 0;
  if (row.employer != null && row.employer !== "") return num(row.employer);
  var w = num(row.worker);
  return w === 6 ? 10.5 : (w === 5 ? 8.5 : (w === 6.5 ? 11 : (w === 5.5 ? 9 : w)));
};

/* 会社が出す分（目安）。L＝年間集計。健康保険・介護・厚生年金・支援金は、本人と同じ金額（半分ずつ）として出す */
D.employer = function(db, L){
  var S = db.settings, R = S.rates || {};
  var one = function(slip, emp, ym){
    var sh = KQ.pick(R.shaho, ym).v || {}, ky = KQ.pick(R.kyoshutsu, ym).v || {}, ko = KQ.pick(R.koyo, ym).v || {}, ro = KQ.pick(R.rosai, ym).v || {};
    var kosei = lineAmt(slip.ded, "s_kosei"), koyo = lineAmt(slip.ded, "s_koyo"), half = num(sh.kosei) / 2;
    return { kenpo: lineAmt(slip.ded, "s_kenpo") + lineAmt(slip.ded, "s_kaigo"), kosei: kosei, kodomo: lineAmt(slip.ded, "s_kodomo"),
      kyoshutsu: half ? kosei * num(ky.rate) / half : 0,
      koyo: num(ko.worker) ? koyo * D.koyoEmployer(ko) / num(ko.worker) : 0,
      rosai: emp.rosai !== false ? num(slip.gross) * num(ro.rate) / 1000 : 0,
      own: lineAmt(slip.ded, "s_kenpo") + lineAmt(slip.ded, "s_kaigo") + kosei + lineAmt(slip.ded, "s_kodomo") + koyo };
  };
  var keys = ["kenpo", "kosei", "kodomo", "kyoshutsu", "koyo", "rosai", "own"], rows = [], tot = {};
  keys.forEach(function(k){ tot[k] = 0; });
  var push = function(payDate, what, closed, list, ym){
    var c = { payDate: payDate, what: what, closed: closed };
    keys.forEach(function(k){ c[k] = 0; });
    list.forEach(function(x){ var v = one(x.slip, (db.employees && db.employees[x.emp.id]) || x.emp, ym); keys.forEach(function(k){ c[k] += v[k]; }); });
    keys.forEach(function(k){ c[k] = Math.round(c[k]); tot[k] += c[k]; });
    c.total = c.kenpo + c.kosei + c.kodomo + c.kyoshutsu + c.koyo + c.rosai;
    rows.push(c);
  };
  L.months.filter(function(c){ return c.has; }).forEach(function(c){
    var list = L.people.filter(function(P){ return P.cells[c.ym]; }).map(function(P){ return { emp: P.emp, slip: P.cells[c.ym] }; });
    push(c.payDate, KQ.ymLabel(c.ym) + "分の給与", c.closed, list, c.ym);
  });
  L.bonuses.forEach(function(b){
    var list = [];
    L.people.forEach(function(P){ P.bonus.forEach(function(x){ if (x.id === b.id) list.push({ emp: P.emp, slip: x.slip }); }); });
    push(b.payDate, b.name, b.closed, list, String(b.payDate).slice(0, 7));
  });
  rows.sort(function(a, b){ return String(a.payDate).localeCompare(String(b.payDate)); });
  tot.total = tot.kenpo + tot.kosei + tot.kodomo + tot.kyoshutsu + tot.koyo + tot.rosai;
  var ro = KQ.pick(R.rosai, L.year + "-04").v || {};
  return { rows: rows, total: tot, rosaiSet: num(ro.rate) > 0 };
};

/* 労働者名簿 */
D.meibo = function(db){
  return Object.keys(db.employees || {}).map(function(k){ return db.employees[k]; })
    .sort(function(a, b){ return String(a.no || "").localeCompare(String(b.no || ""), "ja", { numeric: true }) || KQ.byLen(a.name, b.name); });
};

/* Excel のシート */
var H = function(v){ return { v: v, s: "head" }; }, T = function(v){ return { v: v, s: "total" }; };
D.sheetSantei = function(X){
  var mon = X.cols.map(function(c){ return Number(c.payYm.slice(5)) + "月に支払った分"; });
  var rows = [["社員番号", "氏名", mon[0] + "・日数", mon[0] + "・金額", mon[1] + "・日数", mon[1] + "・金額", mon[2] + "・日数", mon[2] + "・金額", "算入月数", "合計", "平均",
    "新・標準報酬（健康保険）", "新・標準報酬（厚生年金）", "現・健康保険", "現・厚生年金", "変更", "備考"]];
  X.rows.forEach(function(r){
    var cs = []; r.cells.forEach(function(c){ cs.push(c ? c.days : "", c ? c.amount : ""); });
    rows.push([r.emp.no || "", r.emp.name].concat(cs).concat([r.n, r.sum, r.avg, r.kenpo ? r.kenpo.std : "", r.kosei ? r.kosei.std : "", r.cur.kenpo, r.cur.kosei, r.change ? "変更あり" : "", r.note]));
  });
  return { name: "算定基礎", head: 1, freeze: { row: 1, col: 2 }, rows: rows };
};
D.sheetGeppen = function(G){
  var mon = G.cols.map(function(c){ return Number(c.payYm.slice(5)) + "月に支払った分"; });
  var rows = [["社員番号", "氏名", mon[0], mon[1], mon[2], "3か月平均", "平均の等級", "現在の等級", "等級差", "固定的賃金", "判定"]];
  G.rows.forEach(function(r){
    rows.push([r.emp.no || "", r.emp.name].concat(r.cells.map(function(c){ return c ? c.amount : ""; }))
      .concat([r.full ? r.avg : "", r.kenpo ? r.kenpo.grade : "", r.curGrade || "", r.diff == null ? "" : r.diff, r.changed == null ? "不明" : (r.changed ? "変動あり" : "変動なし"), r.text]));
  });
  return { name: "月額変更の判定", head: 1, freeze: { row: 1, col: 2 }, rows: rows };
};
D.sheetRoudou = function(X){
  var rows = [["対象", "労災保険の人数", "労災保険の賃金", "雇用保険の人数", "雇用保険の賃金", "締め"]];
  X.rows.forEach(function(c){ rows.push([c.label, c.has ? c.nAll : "", c.has ? c.wageAll : "", c.has ? c.nKoyo : "", c.has ? c.wageKoyo : "", c.has ? (c.closed ? "締め済み" : "未締め") : "給与なし"]); });
  rows.push([T("合計"), T(""), T(X.total.wageAll), T(""), T(X.total.wageKoyo), T("")]);
  rows.push([], [{ v: "保険料の算定基礎（1,000円未満切り捨て）", s: "title" }], [H("保険"), H("算定基礎額"), H("料率（/1000）"), H("保険料の目安")]);
  rows.push(["雇用保険（本人＋会社）", X.baseKoyo, X.koyoRate, X.koyoYen]);
  rows.push(["労災保険（会社だけ）", X.baseAll, X.rosaiRate || "", X.rosaiYen == null ? "料率が未入力" : X.rosaiYen]);
  return { name: "労働保険の年度更新", head: 1, rows: rows };
};
D.sheetEmployer = function(E){
  var rows = [["支払日", "対象", "健康保険・介護保険", "厚生年金", "子ども・子育て支援金", "子ども・子育て拠出金", "雇用保険", "労災保険", "会社負担の合計", "（本人負担の保険料）", "締め"]];
  E.rows.forEach(function(c){ rows.push([c.payDate, c.what, c.kenpo, c.kosei, c.kodomo, c.kyoshutsu, c.koyo, c.rosai, c.total, c.own, c.closed ? "締め済み" : "未締め"]); });
  var t = E.total;
  rows.push([T("合計"), T(""), T(t.kenpo), T(t.kosei), T(t.kodomo), T(t.kyoshutsu), T(t.koyo), T(t.rosai), T(t.total), T(t.own), T("")]);
  return { name: "会社負担", head: 1, rows: rows };
};
D.sheetMeibo = function(db){
  var rows = [["社員番号", "氏名", "生年月日", "性別", "住所", "業務内容", "入社日", "退職日", "退職理由", "履歴", "所属"]];
  D.meibo(db).forEach(function(e){ rows.push([e.no || "", e.name, e.birth || "", e.sex || "", e.addr || "", e.job || "", e.join || "", e.leave || "", e.leaveWhy || "", e.career || "", e.dept || ""]); });
  return { name: "労働者名簿", head: 1, freeze: { row: 1, col: 2 }, rows: rows };
};

return D;
});
