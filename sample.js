/* おまかせ給与 — サンプルのデータ（名前も金額も、すべて作りもの）
   サンプルデータで、画面をためすためだけに使う。本物の社員・本物の給与は入っていない。
   日報の行の形は、おまかせ班長（nippo/{YYYY-MM}/rows）と同じにしてある。 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./calc.js"));
  else root.KQ_SAMPLE = factory(root.KQ);
})(typeof self !== "undefined" ? self : this, function (KQ) {
"use strict";

function rng(seed){ return function(){ seed |= 0; seed = seed + 0x6D2B79F5 | 0; var t = Math.imul(seed ^ seed >>> 15, 1 | seed);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function pad2(n){ return (n < 10 ? "0" : "") + n; }

function employees(){
  var list = [
    ["e1","101","青木","monthly",450000, 2,"1968-05-10", true, 440000, false, 28500, { yakushoku: 50000 }],
    ["e2","102","石田","daily",   15000, 1,"1979-09-02", true, 380000, true,  18200, {}],
    ["e3","103","上野","daily",   13000, 0,"1990-03-15", true, 300000, true,  12400, {}],
    ["e4","104","榎本","daily",   12000, 3,"1984-11-30", true, 280000, true,   9800, { kazoku: 10000 }],
    ["e5","105","岡田","daily",   11000, 0,"2001-07-21", true, 240000, true,   7300, {}],
    ["e6","106","加藤","daily",   14500, 2,"1975-01-08", true, 360000, true,  16900, {}],
    ["e7","107","木村","daily",   12500, 1,"1996-12-05", true, 280000, true,  10100, {}],
    ["e8","108","久保","monthly",230000, 0,"1988-04-18", true, 240000, true,  11300, { tsukin: 8000 }]
  ];
  var out = {};
  list.forEach(function(a){
    var e = KQ.newEmployee(a[0]);
    e.no = a[1]; e.name = a[2]; e.nippoName = a[2]; e.payType = a[3]; e.base = a[4]; e.dep = a[5]; e.birth = a[6];
    e.shaho = { on: a[7], kenpoStd: a[8], koseiStd: a[8] }; e.koyo = a[9]; e.jumin = a[10]; e.fixed = a[11];
    e.join = "2015-04-01";
    e.sex = e.name === "久保" ? "女" : "男";
    e.dept = e.name === "久保" ? "事務所" : (["加藤", "岡田", "木村"].indexOf(e.name) >= 0 ? "松前工場" : "工事");
    e.city = ["松山市", "砥部町", "伊予市", "松前町"][Number(e.no) % 4];
    e.addr = "愛媛県（サンプル）" + e.city + " 1-" + Number(e.no) % 100;
    e.job = e.dept === "事務所" ? "事務" : (e.dept === "松前工場" ? "製缶・溶接" : "配管・据付");
    if (e.name === "青木") e.rosai = false;   /* 役員のサンプル（労災保険の対象から外す） */
    if (e.name === "木村") e.dep = null;   /* 「扶養がまだ入っていない人」のサンプル */
    out[e.id] = e;
  });
  return out;
}

/* 1か月ぶんの日報（作りもの）。平日＋第1・第3土曜に出勤。年末年始は休み */
function nippoRows(ym, S){
  var rand = rng(Number(ym.replace("-", ""))), rows = [], std = KQ.stdHours(ym + "-01", S), last = KQ.lastDay(ym);
  var half = std / 2, batch = 0;
  var A = { f: "石田", no: "HD26101", j: "ポンプ架台 据付", kubun: "現場", wk: "平日現場", hk: "休日現場", ok: "現場残業", ppl: ["石田","上野","榎本","青木"] };
  var B = { f: "加藤", no: "YY26055", j: "配管ユニット 製作", kubun: "松前工場", wk: "平日工場", hk: "休日工場", ok: "工場残業", ppl: ["加藤","岡田","木村"] };
  function push(o){ o.k = o.k || "自社"; o.at = Date.parse(o.d + "T17:30:00+09:00"); rows.push(o); }
  var satN = 0, workDayN = 0, firstSun = null;
  for (var i = 1; i <= last; i++) {
    var d = ym + "-" + pad2(i), wd = new Date(d + "T00:00:00").getDay(), md = d.slice(5);
    if (md >= "12-29" || md <= "01-03") continue;
    if (wd === 0) {
      if (!firstSun && i > 7) {   /* 日曜に1回だけ出る（休日出勤） */
        firstSun = d; batch++;
        ["石田","上野"].forEach(function(n){ var h = {}; h[A.hk] = std;
          push({ d: d, n: n, f: A.f, no: A.no, j: A.j, kubun: A.kubun, h: h, by: A.f, batch: "b" + batch }); });
      }
      continue;
    }
    if (KQ.redDayOf(d)) continue;
    if (wd === 6) { satN++; if (satN !== 1 && satN !== 3) continue; }
    workDayN++;
    [A, B].forEach(function(T, ti){
      batch++;
      var ot = rand() < 0.35 ? Math.round(rand() * 5) / 2 : 0;        /* 残業 0〜2.5時間（30分きざみ） */
      var ksDay = ti === 0 && workDayN === 6;                           /* 監督・指揮者の現場の日 */
      var trip = ti === 0 && (workDayN === 9 || workDayN === 10);       /* 出張の日 */
      T.ppl.forEach(function(n){
        if (n === "青木" && workDayN % 3 !== 0) return;                 /* 役員は、ときどき現場に出る */
        var r = { d: d, n: n, f: T.f, no: T.no, j: T.j, kubun: T.kubun, h: {}, by: T.f, batch: "b" + batch };
        if (n === "木村" && workDayN === 4) { push({ d: d, n: n, f: T.f, off: 1, offReason: "有給", by: T.f, batch: "b" + batch }); return; }
        if (n === "岡田" && workDayN === 12) { push({ d: d, n: n, f: T.f, off: 1, offReason: "欠勤", by: T.f, batch: "b" + batch }); return; }
        if (n === "榎本" && workDayN === 15) { push({ d: d, n: n, f: T.f, off: 1, offReason: "休み", by: T.f, batch: "b" + batch }); return; }
        r.h[T.wk] = std;
        if (ot && n !== "青木" && !((n === "岡田" || n === "榎本") && workDayN % 2)) r.h[T.ok] = ot;
        if (n === "岡田" && workDayN === 7) r.late = 1;                 /* 1時間の遅刻 */
        if (n === "木村" && workDayN === 8) r.h[T.wk] = half;           /* 半日 */
        if (n === "上野" && workDayN === 11) {                          /* 1日に2つの現場 */
          r.h[T.wk] = std - 2;
          var r2 = { d: d, n: n, f: "加藤", no: B.no, j: B.j, kubun: B.kubun, h: { "平日工場": 2 }, by: "加藤", batch: "b" + batch + "x" };
          push(r2);
        }
        if (trip) { r.s = 1; r.h["移動行き"] = workDayN === 9 ? 2 : 0; r.h["移動帰り"] = workDayN === 10 ? 2 : 0;
          if (!r.h["移動行き"]) delete r.h["移動行き"]; if (!r.h["移動帰り"]) delete r.h["移動帰り"]; }
        if (ti === 1 && workDayN === 5 && n !== "岡田") r.h["早出"] = 1;
        if (ti === 1 && workDayN === 14 && n === "加藤") { r.h["深夜"] = 2; r.y = 1; }
        if (ksDay) { r.f = ""; r.kan = "石田"; r.shiki = ["上野"]; r.kubun = "JFE"; r.j = "JFE 1日定修"; r.no = "JP26030"; }
        push(r);
      });
    });
    /* 事務所の人は、かんたん日報で自分の分を送る */
    push({ d: d, n: "久保", f: "", no: "", j: "事務所", kubun: "その他", h: { "平日工場": std }, by: "久保", src: "joch", batch: "j" + i });
    /* 協力会社の人（給与アプリには登録しない） */
    if (workDayN % 2 === 0) push({ d: d, n: "田中", f: "加藤", no: B.no, j: B.j, kubun: B.kubun, h: { "平日工場": std },
      k: "外注協力", shozoku: "サンプル工業", by: "加藤", batch: "b" + batch });
  }
  return rows;
}

function settings(){
  var S = KQ.defaultSettings();
  S.rules.yakuin = ["青木"];
  S.company.addr = "愛媛県（サンプルの住所）"; S.company.tel = "000-000-0000";
  var price = { shokucho: 500, kantoku: 3000, shikisha: 2000, shutcho: 2000, yakin: 3000 };
  S.payItems.forEach(function(i){ if (price[i.id]) i.unit = price[i.id]; if (i.id === "kyukai") i.on = false; });
  return S;
}

function build(){
  var S = settings(), months = {};
  ["2026-12", "2027-01"].forEach(function(ym){
    months[ym] = { status: "open", nippo: { rows: nippoRows(ym, S), at: Date.parse(KQ.ymAdd(ym, 1) + "-01T09:10:00+09:00"), src: "サンプルの日報" }, manual: {} };
  });
  /* サンプルの賞与（2027年2月25日払い）。前の月の給与は、1月15日に支払った分（12月に働いた分）から自動で入る */
  var bonuses = { b_sample: { id: "b_sample", name: "決算賞与（サンプル）", payDate: "2027-02-25", status: "open",
    rows: { e2: { amount: 300000 }, e3: { amount: 250000 }, e4: { amount: 220000 }, e5: { amount: 150000 }, e6: { amount: 280000 }, e7: { amount: 200000 }, e8: { amount: 200000 } } } };
  /* サンプルの年末調整（2027年に支払った分）。申告書から入れる数字の例 */
  var nencho = { y2027: {
    e1: { haiguType: "ari", haigu: 380000, dep: { ippan: 1 }, seimei: 80000, jishin: 15000 },
    e2: { dep: { tokutei: 1 }, seimei: 40000 },
    e4: { haiguType: "ari", haigu: 380000, dep: { ippan: 1, u16: 1 } },
    e6: { haiguType: "ari", haigu: 380000, dep: { dokyo: 1 }, seimei: 50000 } } };
  return { meta: { v: 1, demo: true, createdAt: Date.now() }, settings: S, employees: employees(), months: months, bonuses: bonuses, nencho: nencho, log: [] };
}

return { build: build, nippoRows: nippoRows, employees: employees, settings: settings };
});
