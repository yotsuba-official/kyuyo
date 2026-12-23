/* おまかせ給与：年末調整と源泉徴収票の計算（画面なしで動く）
   もとにした決まり：国税庁「令和8年分 年末調整のしかた」
   ・給与所得控除後の給与等の金額の表（47〜54ページ）
   ・算出所得税額の速算表、基礎控除額の表、扶養控除額等の表（55〜56ページ）
   ・年税額の計算（35〜39ページ）
   配偶者控除・配偶者特別控除、特定親族特別控除、生命保険料控除、地震保険料控除、住宅借入金等特別控除は、
   本人が出す申告書に書いてある「控除額」を、そのまま入れてもらう（国税庁の年末調整計算シートと同じやり方）。 */
(function(root, factory){
  if (typeof module === "object" && module.exports) module.exports = factory(require("./calc.js"));
  else root.KQ_NENCHO = factory(root.KQ);
})(this, function(KQ){
"use strict";
var N = {}, num = KQ.num;

/* 年ごとの表。年が変わったら、国税庁の「年末調整のしかた」を見て、新しい年の表を足す */
N.TABLE = {
  2026: {
    name: "令和8年分",
    /* 給与所得控除後の給与等の金額 */
    salary: { zero: 741000, flat: 740000, low: [[2191000, 1451000], [2193000, 1453000], [2196000, 1456000]],
      a: 2200000, b: 3600000, c: 6600000, d: 8500000, max: 20000000,
      /* 計算式の数字：a〜b は「4,000円きざみの金額 × m1/10 − s1」、b〜c は「× m2/10 − s2」、c〜d は「給与 × m3/10 − s3」、d から上は「給与 − s4」 */
      k: { step: 4000, m1: 7, s1: 80000, m2: 8, s2: 440000, m3: 9, s3: 1100000, s4: 1950000 } },
    /* 基礎控除：合計所得金額が「この金額以下」なら、この控除額 */
    basic: [[4890000, 1040000], [6550000, 670000], [23500000, 620000], [24000000, 480000], [24500000, 320000], [25000000, 160000]],
    dep: { ippan: 380000, tokutei: 630000, rojin: 480000, dokyo: 580000 },
    sho: { ippan: 270000, tokubetsu: 400000, dokyo: 750000 },
    kafu: 270000, hitori: 350000, gakusei: 270000,
    /* 速算表：課税給与所得金額が「この金額以下」なら、率（％）と控除額 */
    rate: [[1950000, 5, 0], [3300000, 10, 97500], [6950000, 20, 427500], [9000000, 23, 636000], [18000000, 33, 1536000], [18050000, 40, 2796000]],
    surtax: 1021,        /* 年調年税額＝年調所得税額 × 102.1％ */
    seimeiMax: 120000, jishinMax: 50000, haiguMax: 480000
  }
};
/* アプリに入っている表 ＋ 画面から足した表（設定の law.nencho。年次更新の画面から足す） */
N.BUILTIN = N.TABLE;
N.setLaw = function(add){ N.TABLE = KQ.mergeYears(N.BUILTIN, add); };
N.table = function(year){
  var ys = Object.keys(N.TABLE).map(Number).sort(function(a, b){ return a - b; }), pickY = ys[0];
  ys.forEach(function(y){ if (y <= year) pickY = y; });
  return { t: N.TABLE[pickY], year: pickY, exact: pickY === Number(year) };
};

/* 給与所得控除後の給与等の金額（1年の給与の合計から） */
N.salaryIncome = function(x, year){
  var s = N.table(year).t.salary, i, k = s.k || { step: 4000, m1: 7, s1: 80000, m2: 8, s2: 440000, m3: 9, s3: 1100000, s4: 1950000 };
  x = Math.floor(num(x));
  if (x < s.zero) return 0;
  if (!s.low.length || x < s.low[0][0]) { if (x < s.a) return x - s.flat; }
  for (i = s.low.length - 1; i >= 0; i--) if (x >= s.low[i][0] && x < s.a) return s.low[i][1];
  if (x < s.c) { var A = Math.floor(x / k.step) * k.step; return x < s.b ? A / 10 * k.m1 - k.s1 : A / 10 * k.m2 - k.s2; }
  if (x < s.d) return Math.floor(x * k.m3 / 10) - k.s3;
  return x - k.s4;
};
/* 所得金額調整控除（給与が850万円を超えて、申告書を出した人）：（給与 − 850万円）× 10％。1,000万円まで。1円未満は切り上げ */
N.adjust = function(x){
  x = Math.min(Math.floor(num(x)), 10000000);
  return x > 8500000 ? Math.ceil((x - 8500000) / 10) : 0;
};
/* 基礎控除（合計所得金額から） */
N.basic = function(total, year){
  var b = N.table(year).t.basic, i;
  for (i = 0; i < b.length; i++) if (total <= b[i][0]) return b[i][1];
  return 0;
};
/* 扶養控除と、障害者などの控除 */
N.depTotal = function(inp, year){
  var t = N.table(year).t, d = inp.dep || {}, s = inp.sho || {}, lines = [], total = 0;
  var add = function(name, n, unit){ n = Math.max(0, Math.round(num(n))); if (!n) return; lines.push({ name: name, n: n, unit: unit, amount: n * unit }); total += n * unit; };
  add("一般の扶養親族", d.ippan, t.dep.ippan);
  add("特定扶養親族（19〜22歳）", d.tokutei, t.dep.tokutei);
  add("同居老親等", d.dokyo, t.dep.dokyo);
  add("その他の老人扶養親族", d.rojin, t.dep.rojin);
  add("一般の障害者", s.ippan, t.sho.ippan);
  add("特別障害者", s.tokubetsu, t.sho.tokubetsu);
  add("同居特別障害者", s.dokyo, t.sho.dokyo);
  if (inp.kafu === "kafu") add("寡婦", 1, t.kafu);
  if (inp.kafu === "hitori") add("ひとり親", 1, t.hitori);
  if (inp.gakusei) add("勤労学生", 1, t.gakusei);
  return { lines: lines, total: total };
};
/* 算出所得税額（速算表） */
N.tax = function(taxable, year){
  var r = N.table(year).t.rate, i;
  for (i = 0; i < r.length; i++) if (taxable <= r[i][0]) return Math.floor(taxable * r[i][1] / 100) - r[i][2];
  return Math.floor(taxable * 40 / 100) - 2796000;
};

/* 1人の年末調整。
   src＝このアプリで払った分 { gross：税金がかかる支給の合計（給与＋賞与）, tax：引いた所得税の合計, shaho：給与から引いた社会保険料の合計 }
   inp＝申告書から入れるもの（下の項目）。year＝支払った年 */
N.calc = function(src, inp, year){
  inp = inp || {}; src = src || {};
  var tb = N.table(year), t = tb.t, warn = [];
  var fm = function(x){ return Math.round(x).toLocaleString("ja-JP"); };
  if (!tb.exact) warn.push(year + "年分の年末調整の表が未登録です。" + t.name + "の基準で計算しています。国税庁の「年末調整のしかた」が公表されたら、表を更新してください");
  var own = Math.round(num(src.gross)), prev = Math.round(num(inp.prevGross)), gross = own + prev;
  var paidOwn = Math.round(num(src.tax)), paidPrev = Math.round(num(inp.prevTax)), paid = paidOwn + paidPrev;
  var shahoOwn = Math.round(num(src.shaho)), shaho = shahoOwn + Math.round(num(inp.prevShaho)) + Math.round(num(inp.shahoDecl));
  var base = { year: year, table: t.name, exact: tb.exact, gross: gross, grossOwn: own, grossPrev: prev, paid: paid, paidOwn: paidOwn, paidPrev: paidPrev,
    shaho: shaho, shahoOwn: shahoOwn, shahoPrev: Math.round(num(inp.prevShaho)), shahoDecl: Math.round(num(inp.shahoDecl)), warn: warn };
  if (gross > t.salary.max) { base.ok = false; base.why = "給与の収入金額が2,000万円を超える人は、年末調整の対象外です（本人が確定申告をします）"; return base; }

  var kyuyo = N.salaryIncome(gross, year), chosei = inp.chosei ? N.adjust(gross) : 0, shotoku = kyuyo - chosei;
  var other = Math.round(num(inp.otherIncome)), total = shotoku + other;
  var kisoAuto = N.basic(total, year), kisoEdited = inp.kiso != null && inp.kiso !== "", kiso = kisoEdited ? Math.round(num(inp.kiso)) : kisoAuto;
  var dep = N.depTotal(inp, year);
  var shokibo = Math.round(num(inp.shokibo)), seimei = Math.round(num(inp.seimei)), jishin = Math.round(num(inp.jishin));
  var haigu = Math.round(num(inp.haigu)), tokutei = Math.round(num(inp.tokutei));
  if (seimei > t.seimeiMax) warn.push("生命保険料控除は、" + fm(t.seimeiMax) + "円が上限です");
  if (jishin > t.jishinMax) warn.push("地震保険料控除は、" + fm(t.jishinMax) + "円が上限です");
  if (haigu > t.haiguMax) warn.push("配偶者（特別）控除は、" + fm(t.haiguMax) + "円が上限です");
  if (haigu > 0 && total > 10000000) warn.push("本人の所得が1,000万円を超える人は、配偶者控除・配偶者特別控除を受けられません");
  if (inp.chosei && gross <= 8500000) warn.push("所得金額調整控除は、給与が850万円を超える人だけです（0円で計算しています）");
  if (total > 25000000) warn.push("合計所得金額が2,500万円を超える人は、基礎控除がありません");

  var kojo = shaho + shokibo + seimei + jishin + haigu + tokutei + dep.total + kiso;
  var taxable = Math.max(0, Math.floor((shotoku - kojo) / 1000) * 1000);
  var san = N.tax(taxable, year);
  var jutaku = Math.max(0, Math.round(num(inp.jutaku))), jutakuUsed = Math.min(jutaku, san), nencho = san - jutakuUsed;
  var nenzei = Math.floor(nencho * t.surtax / 1000 / 100) * 100;
  var diff = nenzei - paid;      /* プラス＝足りない（給与から引く）。マイナス＝引きすぎ（本人に戻す） */

  base.ok = true;
  base.kyuyo = kyuyo; base.chosei = chosei; base.shotoku = shotoku; base.other = other; base.total = total;
  base.kiso = kiso; base.kisoAuto = kisoAuto; base.kisoEdited = kisoEdited;
  base.dep = dep; base.shokibo = shokibo; base.seimei = seimei; base.jishin = jishin; base.haigu = haigu; base.tokutei = tokutei;
  base.kojo = kojo; base.taxable = taxable; base.san = san; base.jutaku = jutaku; base.jutakuUsed = jutakuUsed; base.jutakuOver = jutaku - jutakuUsed;
  base.nencho = nencho; base.nenzei = nenzei; base.diff = diff;
  base.steps = [
    { name: "給与・賞与の総額（課税分）", amount: gross, note: prev ? "当社 " + fm(own) + "円 ＋ 前職 " + fm(prev) + "円" : "" },
    { name: "給与所得控除後の金額", amount: kyuyo, note: "国税庁の表（" + t.name + "）による" }
  ];
  if (chosei) base.steps.push({ name: "所得金額調整控除", amount: -chosei, note: "（給与 − 850万円）× 10％" });
  base.steps.push({ name: "社会保険料控除", amount: -shaho, note: "給与から控除 " + fm(shahoOwn) + "円" + (shaho !== shahoOwn ? " ＋ 前職・申告分 " + fm(shaho - shahoOwn) + "円" : "") });
  if (shokibo) base.steps.push({ name: "小規模企業共済等掛金控除", amount: -shokibo, note: "" });
  if (seimei) base.steps.push({ name: "生命保険料控除", amount: -seimei, note: "申告書の控除額" });
  if (jishin) base.steps.push({ name: "地震保険料控除", amount: -jishin, note: "申告書の控除額" });
  if (haigu) base.steps.push({ name: "配偶者（特別）控除", amount: -haigu, note: "申告書の控除額" });
  if (tokutei) base.steps.push({ name: "特定親族特別控除", amount: -tokutei, note: "申告書の控除額" });
  dep.lines.forEach(function(l){ base.steps.push({ name: l.name, amount: -l.amount, note: l.n + "人 × " + fm(l.unit) + "円" }); });
  base.steps.push({ name: "基礎控除", amount: -kiso, note: kisoEdited ? "指定した金額（自動計算は " + fm(kisoAuto) + "円）" : "合計所得金額 " + fm(total) + "円から自動計算" });
  base.steps.push({ name: "課税給与所得金額", amount: taxable, note: "1,000円未満は切り捨て", sum: true });
  base.steps.push({ name: "算出所得税額", amount: san, note: "" });
  if (jutaku) base.steps.push({ name: "住宅借入金等特別控除", amount: -jutakuUsed, note: jutaku > san ? "控除しきれない額 " + fm(jutaku - san) + "円は切り捨て" : "" });
  base.steps.push({ name: "年調年税額", amount: nenzei, note: "× 102.1％。100円未満は切り捨て", sum: true });
  base.steps.push({ name: "徴収済みの所得税", amount: -paid, note: prev || paidPrev ? "当社 " + fm(paidOwn) + "円 ＋ 前職 " + fm(paidPrev) + "円" : "毎月の給与・賞与から徴収した分" });
  return base;
};

/* しまう時の名前（年をそのまま名前にすると、Firebase が並びと間違えることがあるので、y を付ける） */
N.key = function(year){ return "y" + year; };
/* 1年の、全員の年末調整。L＝年間集計（report.js の yearLedger）。入れたものは db.nencho["y"＋年][社員のid] */
N.run = function(db, L, year){
  var store = (db.nencho && db.nencho[N.key(year)]) || {};
  return L.people.map(function(P){
    var inp = store[P.emp.id] || {}, q = P.sum;
    var src = { gross: num(q.gross) - num(q.nontax), tax: num(q.tax), shaho: num(q.shaho) };
    var open = Object.keys(P.cells).filter(function(ym){ var c = L.months.filter(function(m){ return m.ym === ym; })[0]; return c && !c.closed; }).length;
    var res = inp.done && inp.done.result ? inp.done.result : N.calc(src, inp, year);
    var skip = !!inp.skip || P.emp.taxType !== "kou";
    return { emp: P.emp, inp: inp, src: src, res: res, live: N.calc(src, inp, year), done: !!(inp.done && inp.done.result), skip: skip,
      skipWhy: inp.skip ? (inp.skipWhy || "年末調整の対象外") : (P.emp.taxType !== "kou" ? "扶養控除等申告書の提出なし（乙欄など）" : ""),
      months: q.n, openMonths: open, settled: inp.settleYm || "" };
  });
};

/* 源泉徴収票に載せる数字 */
N.gensen = function(row, db, year){
  var e = row.emp, i = row.inp || {}, r = row.res || {}, d = i.dep || {}, s = i.sho || {}, C = (db.settings && db.settings.company) || {};
  var nen = !row.skip && r.ok;
  var joinY = e.join && String(e.join).slice(0, 4) === String(year), leaveY = e.leave && String(e.leave).slice(0, 4) === String(year);
  return {
    year: year, name: e.name, no: e.no || "", addr: e.addr || "", birth: e.birth || "", nencho: !!nen,
    shiharai: r.gross || 0,
    shotoku: nen ? r.shotoku : "", kojo: nen ? r.kojo : "", zei: nen ? r.nenzei : (r.paid || 0),
    haiguAri: nen ? (i.haiguType === "ari" ? "有" : (i.haiguType === "rojin" ? "有（老人）" : "")) : "", haigu: nen ? (r.haigu || 0) : "",
    depTokutei: nen ? num(d.tokutei) : "", depRojin: nen ? num(d.rojin) + num(d.dokyo) : "", depDokyo: nen ? num(d.dokyo) : "", depIppan: nen ? num(d.ippan) : "",
    u16: nen ? num(d.u16) : "", shoTokubetsu: nen ? num(s.tokubetsu) + num(s.dokyo) : "", shoDokyo: nen ? num(s.dokyo) : "", shoIppan: nen ? num(s.ippan) : "",
    shaho: r.shaho || 0, shokibo: nen ? (r.shokibo || 0) : "", seimei: nen ? r.seimei : "", jishin: nen ? r.jishin : "",
    jutaku: nen ? r.jutakuUsed : "", jutakuOver: nen ? r.jutakuOver : "", kiso: nen ? r.kiso : "", chosei: nen ? r.chosei : "", tokutei: nen ? r.tokutei : "",
    kafu: nen && i.kafu === "kafu", hitori: nen && i.kafu === "hitori", gakusei: nen && !!i.gakusei,
    prev: r.grossPrev ? "前の会社の給与 " + r.grossPrev.toLocaleString("ja-JP") + "円・所得税 " + (r.paidPrev || 0).toLocaleString("ja-JP") + "円・社会保険料 " + (r.shahoPrev || 0).toLocaleString("ja-JP") + "円" : "",
    tekiyo: (nen ? "" : "年調未済　") + (i.tekiyo || ""),
    join: joinY ? e.join : "", leave: leaveY ? e.leave : "",
    company: C.name || "", companyAddr: C.addr || "", companyTel: C.tel || ""
  };
};

/* Excel のシート */
var H = function(v){ return { v: v, s: "head" }; }, T = function(v){ return { v: v, s: "total" }; };
N.sheetList = function(rows, year){
  var out = [["社員番号", "氏名", "年末調整", "給与・賞与（課税分）", "給与所得", "所得控除の合計", "課税給与所得金額", "算出所得税額", "住宅借入金等特別控除", "年調年税額", "徴収済みの所得税", "過不足（＋不足・−還付）", "反映した月", "メモ"]];
  var t = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  rows.forEach(function(x){
    var r = x.res;
    if (x.skip || !r.ok) { out.push([x.emp.no || "", x.emp.name, "対象外：" + (x.skip ? x.skipWhy : r.why), r.gross || 0, "", "", "", "", "", "", r.paid || 0, "", "", ""]); t[0] += num(r.gross); t[7] += num(r.paid); return; }
    var v = [r.gross, r.kyuyo - r.chosei, r.kojo, r.taxable, r.san, r.jutakuUsed, r.nenzei, r.paid, r.diff];
    v.forEach(function(n, i){ t[i] += num(n); });
    out.push([x.emp.no || "", x.emp.name, x.done ? "確定" : "未確定"].concat(v).concat([x.settled ? KQ.ymLabel(x.settled) + "分の給与" : "", (r.warn || []).join("／")]));
  });
  out.push([T(""), T("合計"), T("")].concat(t.map(function(n){ return T(n); })).concat([T(""), T("")]));
  return { name: "年末調整", head: 1, freeze: { row: 1, col: 2 }, rows: out };
};
N.sheetGensen = function(rows, db, year){
  var out = [["社員番号", "氏名", "住所", "生年月日", "支払金額", "給与所得控除後の金額", "所得控除の額の合計額", "源泉徴収税額", "控除対象配偶者", "配偶者（特別）控除の額",
    "扶養・特定", "扶養・老人", "うち同居老親等", "扶養・その他", "16歳未満", "障害者・特別", "うち同居", "障害者・その他", "社会保険料等の金額", "うち小規模企業共済等", "生命保険料の控除額", "地震保険料の控除額",
    "住宅借入金等特別控除の額", "基礎控除の額", "所得金額調整控除額", "特定親族特別控除の額", "寡婦", "ひとり親", "勤労学生", "入社（この年）", "退職（この年）", "摘要"]];
  rows.forEach(function(x){
    var g = N.gensen(x, db, year);
    out.push([g.no, g.name, g.addr, g.birth, g.shiharai, g.shotoku, g.kojo, g.zei, g.haiguAri, g.haigu, g.depTokutei, g.depRojin, g.depDokyo, g.depIppan, g.u16, g.shoTokubetsu, g.shoDokyo, g.shoIppan,
      g.shaho, g.shokibo, g.seimei, g.jishin, g.jutaku, g.kiso, g.chosei, g.tokutei, g.kafu ? "○" : "", g.hitori ? "○" : "", g.gakusei ? "○" : "", g.join, g.leave, (g.tekiyo + (g.prev ? "　" + g.prev : "")).trim()]);
  });
  return { name: "源泉徴収票のもと", head: 1, freeze: { row: 1, col: 2 }, rows: out };
};

return N;
});
