/* 年末調整と届けのテスト。node test/nencho.test.js */
var KQ = require("../calc.js"), RP = require("../report.js"), N = require("../nencho.js"), D = require("../todoke.js");
var ok = 0, ng = 0;
function eq(name, got, want){ var a = JSON.stringify(got), b = JSON.stringify(want); if (a === b) { ok++; console.log("○ " + name); } else { ng++; console.log("× " + name + "\n   出た：" + a + "\n   正しい：" + b); } }
function yes(name, cond){ eq(name, !!cond, true); }

/* ---- 給与所得控除後の金額：国税庁「令和8年分の年末調整等のための給与所得控除後の給与等の金額の表」から読んだ行 ---- */
var T = [[740999, 0], [741000, 1000], [1000000, 260000], [1500000, 760000], [1900000, 1160000], [2000000, 1260000], [2190999, 1450999],
  [2191000, 1451000], [2192999, 1451000], [2193000, 1453000], [2195999, 1453000], [2196000, 1456000], [2199999, 1456000],
  [2200000, 1460000], [2203999, 1460000], [2204000, 1462800], [2500000, 1670000], [3000000, 2020000], [3596000, 2437200], [3599999, 2437200],
  [3600000, 2440000], [3604000, 2443200], [4000000, 2760000], [5000000, 3560000], [6000000, 4360000], [6596000, 4836800], [6599999, 4836800],
  [6600000, 4840000], [7654321, 5788888], [8499999, 6549999], [8500000, 6550000], [8970000, 7020000], [20000000, 18050000]];
eq("給与所得控除後の金額：国の表の " + T.length + " 行と同じ", T.map(function(x){ return N.salaryIncome(x[0], 2026); }), T.map(function(x){ return x[1]; }));
eq("所得金額調整控除：8,765,432円 → 26,544円（国の例）", N.adjust(8765432), 26544);
eq("所得金額調整控除：1,000万円を超えても15万円まで", N.adjust(12000000), 150000);
eq("所得金額調整控除：850万円以下は0円", N.adjust(8500000), 0);
eq("基礎控除：区切りの前と後", [4890000, 4890001, 6550000, 6550001, 23500000, 23500001, 24000001, 24500001, 25000001].map(function(x){ return N.basic(x, 2026); }),
  [1040000, 670000, 670000, 620000, 620000, 480000, 320000, 160000, 0]);
eq("速算表：2,696,000円 → 172,100円（国の例）", N.tax(2696000, 2026), 172100);
eq("速算表：区切り", [1950000, 1951000, 3300000, 6950000, 9000000, 18000000].map(function(x){ return N.tax(x, 2026); }), [97500, 97600, 232500, 962500, 1434000, 4404000]);

/* ---- 国税庁「令和8年分 年末調整のしかた」の設例（57〜61ページ）---- */
var rei = N.calc({ gross: 8970000, tax: 156670, shaho: 1386102 },
  { chosei: true, seimei: 120000, jishin: 50000, haigu: 380000, tokutei: 410000, dep: { ippan: 1, tokutei: 1, dokyo: 1 }, sho: { ippan: 1 }, jutaku: 76500 }, 2026);
eq("設例：給与所得 7,020,000・調整控除 47,000・扶養と障害者 1,860,000・基礎控除 620,000", [rei.kyuyo, rei.chosei, rei.dep.total, rei.kiso], [7020000, 47000, 1860000, 620000]);
eq("設例：所得控除の合計 4,826,102・税金がかかる所得 2,146,000・所得税 117,100", [rei.kojo, rei.taxable, rei.san], [4826102, 2146000, 117100]);
eq("設例：住宅ローン控除の後 40,600・年調年税額 41,400・戻る分 115,270", [rei.nencho, rei.nenzei, rei.diff], [40600, 41400, -115270]);

/* ---- その他の決まり ---- */
var a = N.calc({ gross: 3000000, tax: 50000, shaho: 450000 }, {}, 2026);
/* 3,000,000 → 2,020,000。合計所得 2,020,000 → 基礎控除 1,040,000。2,020,000−450,000−1,040,000＝530,000 → 税 26,500 → ×102.1％＝27,056.5 → 27,000 */
eq("通常の人：基礎控除は自動で104万円。年調年税額 27,000・戻る分 23,000", [a.kiso, a.taxable, a.san, a.nenzei, a.diff], [1040000, 530000, 26500, 27000, -23000]);
var b = N.calc({ gross: 3000000, tax: 20000, shaho: 450000 }, {}, 2026);
eq("引いた税金が少ない人：足りない分はプラス", b.diff, 7000);
var c = N.calc({ gross: 3000000, tax: 0, shaho: 0 }, { jutaku: 999999 }, 2026);
eq("住宅ローン控除は、所得税まで（引ききれない分は使えない）", [c.nencho, c.nenzei, c.jutakuUsed, c.jutakuOver > 0], [0, 0, c.san, true]);
var d = N.calc({ gross: 2000000, tax: 30000, shaho: 300000 }, { prevGross: 1000000, prevTax: 10000, prevShaho: 150000 }, 2026);
eq("前の会社の分を足す（給与・税金・社会保険）", [d.gross, d.paid, d.shaho], [3000000, 40000, 450000]);
eq("2,000万円を超える人は、年末調整をしない", N.calc({ gross: 20000001, tax: 0, shaho: 0 }, {}, 2026).ok, false);
yes("令和9年の年は、令和8年分の表で計算して、知らせを出す", (function(){ var r = N.calc({ gross: 3000000, tax: 0, shaho: 0 }, {}, 2027); return r.ok && !r.exact && r.warn.length === 1 && r.nenzei === N.calc({ gross: 3000000, tax: 0, shaho: 0 }, {}, 2026).nenzei; })());
eq("基礎控除を手で入れたら、その金額を使う", N.calc({ gross: 3000000, tax: 0, shaho: 0 }, { kiso: 620000 }, 2026).kiso, 620000);
eq("寡婦・ひとり親・勤労学生", [N.depTotal({ kafu: "kafu" }, 2026).total, N.depTotal({ kafu: "hitori" }, 2026).total, N.depTotal({ gakusei: true }, 2026).total], [270000, 350000, 270000]);
eq("同居の特別障害者 75万円・特別障害者 40万円・老人扶養（その他）48万円", N.depTotal({ sho: { dokyo: 1, tokubetsu: 1 }, dep: { rojin: 1 } }, 2026).total, 750000 + 400000 + 480000);

/* ---- 標準報酬の等級（協会けんぽの保険料額表）---- */
eq("健康保険の等級：区切り", [0, 62999, 63000, 92999, 93000, 100999, 101000, 209999, 210000, 369999, 370000, 394999, 395000, 634999, 635000, 1354999, 1355000, 3000000].map(function(x){ var g = D.kenpoGrade(x); return g.grade + ":" + g.std; }),
  ["1:58000", "1:58000", "2:68000", "4:88000", "5:98000", "5:98000", "6:104000", "17:200000", "18:220000", "25:360000", "26:380000", "26:380000", "27:410000", "34:620000", "35:650000", "49:1330000", "50:1390000", "50:1390000"]);
eq("厚生年金の等級：下は88,000円・上は65万円（2027年8月まで）", [50000, 93000, 300000, 700000].map(function(x){ var g = D.koseiGrade(x, "2027-08"); return g.grade + ":" + g.std; }), ["1:88000", "2:98000", "19:300000", "32:650000"]);
eq("厚生年金の上の線：2027年9月 68万・2028年9月 71万・2029年9月 75万", ["2027-09", "2028-09", "2029-09"].map(function(ym){ var g = D.koseiGrade(900000, ym); return g.grade + ":" + g.std; }), ["33:680000", "34:710000", "35:750000"]);
eq("等級の表は50こで、下の線が小さい順", [D.STD.length, D.LOW.length, D.LOW.every(function(v, i){ return i === 0 || v > D.LOW[i - 1]; }), D.STD.every(function(v, i){ return v >= D.LOW[i] && (i === 49 || v < D.LOW[i + 1]); })], [50, 50, true, true]);

/* ---- にせの会社で、届けと会社の分 ---- */
function mkDb(){
  var S = KQ.defaultSettings();
  S.payItems.forEach(function(i){ if (i.type === "count") i.unit = 0; });
  var E = function(id, o){ var e = KQ.newEmployee(id); Object.keys(o).forEach(function(k){ e[k] = o[k]; }); return e; };
  return { settings: S, months: {}, bonuses: {}, nencho: {}, employees: {
    a: E("a", { no: "1", name: "あ", payType: "daily", base: 14000, dep: 0, birth: "1990-05-05", shaho: { on: true, kenpoStd: 300000, koseiStd: 300000 } }),
    b: E("b", { no: "2", name: "い", payType: "monthly", base: 400000, dep: 1, birth: "1975-05-05", shaho: { on: true, kenpoStd: 410000, koseiStd: 410000 } }),
    c: E("c", { no: "3", name: "う", payType: "daily", base: 12000, dep: 0, birth: "2000-01-01", shaho: { on: false, kenpoStd: 0, koseiStd: 0 }, koyo: false, rosai: true }) } };
}
function rowsFor(ym, name, days, h){
  var out = [], d = 0, n = KQ.lastDay(ym);
  for (var i = 1; i <= n && d < days; i++) { var ds = ym + "-" + (i < 10 ? "0" : "") + i; if (KQ.redDayOf(ds) || new Date(ds + "T00:00:00").getDay() === 6) continue; out.push({ d: ds, n: name, k: "自社", kubun: "工場", h: { "平日工場": h } }); d++; }
  return out;
}
var db = mkDb();
["2027-03", "2027-04", "2027-05"].forEach(function(ym, i){
  db.months[ym] = { status: "open", manual: {}, nippo: { rows: rowsFor(ym, "あ", [18, 16, 18][i], 7).concat(rowsFor(ym, "い", 20, 7)).concat(rowsFor(ym, "う", 10, 7)) } };
});
var st = D.santei(db, 2027), sa = st.rows[0], sb = st.rows[1];
eq("算定基礎：社会保険に入っていない人は出ない", st.rows.map(function(r){ return r.emp.name; }), ["あ", "い"]);
eq("算定基礎：日給の人は、17日より少ない月を平均に入れない（18日・16日・18日 → 2か月の平均）", [sa.cells.map(function(c){ return c.days + ":" + c.ok; }), sa.n, sa.avg], [["18:true", "16:false", "18:true"], 2, 252000]);
eq("算定基礎：平均 252,000円 → 20等級 260,000円（今は300,000円なので、変わる）", [sa.kenpo.grade, sa.kenpo.std, sa.kosei.std, sa.change], [20, 260000, 260000, true]);
eq("算定基礎：月給の人は暦の日数で数える。平均 400,000円 → 410,000円（変わらない）", [sb.cells.map(function(c){ return c.days; }), sb.avg, sb.kenpo.std, sb.change], [[31, 30, 31], 400000, 410000, false]);
/* 月額変更：日給を 14,000 → 20,000 に上げた人 */
var db2 = mkDb();
["2027-02", "2027-03", "2027-04", "2027-05"].forEach(function(ym){ db2.months[ym] = { status: "open", manual: {}, nippo: { rows: rowsFor(ym, "あ", 18, 7).concat(rowsFor(ym, "い", 18, 7)) } }; });
db2.months["2027-02"] = { status: "closed", manual: {}, nippo: db2.months["2027-02"].nippo, final: { people: KQ.calcMonth(db2, "2027-02", db2.months["2027-02"]).people.map(function(p){ return { emp: p.emp, slip: p.slip }; }) } };
db2.employees.a.base = 20000;
var gp = D.geppen(db2, "2027-06"), ga = gp.rows[0], gb = gp.rows[1];
eq("月額変更：日給が上がった人は、平均 360,000円 → 25等級（今は22等級）で、知らせが出る", [ga.avg, ga.kenpo.grade, ga.curGrade, ga.diff, ga.changed, ga.level], [360000, 25, 22, 3, true, "warn"]);
eq("月額変更：変わっていない人は、知らせが出ない", [gb.diff, gb.changed, gb.level], [0, false, ""]);
var db3 = mkDb(); db3.employees.a.shaho.kenpoStd = 200000;
["2027-02", "2027-03", "2027-04", "2027-05"].forEach(function(ym){ db3.months[ym] = { status: "open", manual: {}, nippo: { rows: rowsFor(ym, "あ", 18, 7) } }; });
eq("月額変更：等級は2つ以上違うが、固定の給与が同じ人は「届けはいりません」", (function(){ var r = D.geppen(db3, "2027-06").rows[0]; return [r.diff >= 2, r.changed, r.level]; })(), [true, false, ""]);
/* 労働保険 */
var ro = D.roudou(db, 2027);
eq("労働保険：4月・5月に働いた分だけ入る（3月分は前の年度）。労災は3人、雇用保険は2人", [ro.months, ro.rows[0].nAll, ro.rows[0].nKoyo, ro.rows[0].wageAll, ro.rows[0].wageKoyo], [2, 3, 2, 224000 + 400000 + 120000, 224000 + 400000]);
eq("労働保険：もとの金額は1,000円未満を切り捨て。雇用保険は 本人6＋会社10.5＝16.5/1000", [ro.baseKoyo, ro.koyoRate, ro.koyoYen, ro.rosaiYen], [Math.floor(ro.total.wageKoyo / 1000) * 1000, 16.5, Math.floor(Math.floor(ro.total.wageKoyo / 1000) * 1000 * 16.5 / 1000), null]);
eq("雇用保険の会社の分：入っていない時は、本人の分から決める", [D.koyoEmployer({ worker: 6 }), D.koyoEmployer({ worker: 5 }), D.koyoEmployer({ worker: 6, employer: 9 })], [10.5, 8.5, 9]);
/* 会社が出す分 */
var L = RP.yearLedger(db, 2027), em = D.employer(db, L), r0 = em.rows[0], own0 = L.months.filter(function(c){ return c.has; })[0].sum;
eq("会社が出す分：健康保険・厚生年金・支援金は、本人から引いた分と同じ", [r0.kenpo, r0.kosei, r0.kodomo], [own0.kenpo + own0.kaigo, own0.kosei, own0.kodomo]);
eq("会社が出す分：子ども・子育て拠出金は、厚生年金の標準報酬 × 0.36％（300,000＋410,000 → 2,556円）", r0.kyoshutsu, 2556);
eq("会社が出す分：雇用保険は、本人の分 × 10.5 ÷ 6", r0.koyo, Math.round(own0.koyo * 10.5 / 6));
eq("会社が出す分：労災の率が入っていない時は0円で、知らせる", [r0.rosai, em.rosaiSet], [0, false]);

/* ---- 退職日・入った日 ---- */
var db4 = mkDb(); db4.employees.a.leave = "2027-04-15"; db4.employees.b.leave = "2027-04-30"; db4.employees.c.join = "2027-06-01";
db4.months["2027-04"] = { status: "open", manual: {}, nippo: { rows: rowsFor("2027-04", "あ", 10, 7).concat(rowsFor("2027-04", "い", 20, 7)) } };
db4.months["2027-05"] = { status: "open", manual: {}, nippo: { rows: [] } };
var m4 = KQ.calcMonth(db4, "2027-04", db4.months["2027-04"]), m5 = KQ.calcMonth(db4, "2027-05", db4.months["2027-05"]);
var s4a = m4.people.filter(function(p){ return p.emp.id === "a"; })[0].slip, s4b = m4.people.filter(function(p){ return p.emp.id === "b"; })[0].slip;
eq("月の途中で退職者：その月の社会保険料は引かない（知らせが出る）", [s4a.ded.filter(function(l){ return /^s_(kenpo|kosei|kaigo|kodomo)$/.test(l.id); }).length, s4a.warn.some(function(w){ return /退職したので/.test(w); })], [0, true]);
yes("月末に退職者：その月の社会保険料は引く", s4b.ded.filter(function(l){ return l.id === "s_kosei"; })[0].amount > 0);
eq("退職した次の月からは出ない。まだ入っていない人も出ない", [m5.people.map(function(p){ return p.emp.id; }), m4.people.map(function(p){ return p.emp.id; })], [[], ["a", "b"]]);
eq("社会保険がかかる月：入った月から。退職日の次の日がある月からは、かからない", [KQ.shahoDue({ join: "2027-04-10" }, "2027-03").due, KQ.shahoDue({ join: "2027-04-10" }, "2027-04").due, KQ.shahoDue({ leave: "2027-04-29" }, "2027-04").due, KQ.shahoDue({ leave: "2027-04-30" }, "2027-04").due, KQ.shahoDue({ leave: "2027-04-30" }, "2027-05").due, KQ.shahoDue({ join: "2027-04-05", leave: "2027-04-20" }, "2027-04").due],
  [false, true, false, true, false, true]);
var db5 = mkDb(); db5.employees.b.join = "2027-04-12";
db5.months["2027-04"] = { status: "open", manual: {}, nippo: { rows: rowsFor("2027-04", "い", 12, 7) } };
yes("月給の人が月の途中で入った時は、日割りを知らせる", KQ.calcMonth(db5, "2027-04", db5.months["2027-04"]).people.filter(function(p){ return p.emp.id === "b"; })[0].slip.warn.some(function(w){ return /日割り/.test(w); }));

/* ---- 年末調整を、年間集計から ---- */
var db6 = mkDb();
["2026-12", "2027-01", "2027-02"].forEach(function(ym){ db6.months[ym] = { status: "open", manual: {}, nippo: { rows: rowsFor(ym, "あ", 20, 7).concat(rowsFor(ym, "い", 20, 7)) } }; });
var L6 = RP.yearLedger(db6, 2027), run = N.run(db6, L6, 2027), pa = L6.people[0];
eq("年末調整：年間集計の「税金がかかる支給・引いた所得税・社会保険料」を使う", [run[0].src.gross, run[0].src.tax, run[0].src.shaho], [pa.sum.gross - pa.sum.nontax, pa.sum.tax, pa.sum.shaho]);
eq("年末調整：足りない分・戻る分 ＝ 年調年税額 − もう引いた所得税", run[0].res.diff, run[0].res.nenzei - pa.sum.tax);
/* 戻る分を給与に入れる */
db6.months["2027-02"].manual.a = { nencho: run[0].res.diff };
var sN = KQ.calcMonth(db6, "2027-02", db6.months["2027-02"]).people[0].slip, s0 = L6.people[0].cells["2027-02"];
eq("年末調整の金額を給与に入れると、控除に1行増えて、手取りがその分だけ変わる（所得税の合計は変わらない）", [sN.ded.filter(function(l){ return l.id === "s_nencho"; })[0].amount, sN.net - s0.net, sN.tax], [run[0].res.diff, -run[0].res.diff, s0.tax]);
db6.nencho = {}; db6.nencho[N.key(2027)] = { a: { skip: true, skipWhy: "年の途中で退職した" } };
var run2 = N.run(db6, RP.yearLedger(db6, 2027), 2027), g2 = N.gensen(run2[0], db6, 2027), g3 = N.gensen(run2[1], db6, 2027);
eq("源泉徴収票：年末調整をしない人は、支払金額・引いた所得税・社会保険料だけ（摘要に年調未済）", [g2.nencho, g2.zei, g2.shotoku, /年調未済/.test(g2.tekiyo)], [false, run2[0].res.paid, "", true]);
eq("源泉徴収票：年末調整をした人は、年調年税額と控除の合計がのる", [g3.nencho, g3.zei, g3.kojo, g3.kiso], [true, run2[1].res.nenzei, run2[1].res.kojo, run2[1].res.kiso]);
/* シート */
var sheets = [N.sheetList(run2, 2027), N.sheetGensen(run2, db6, 2027), D.sheetSantei(st), D.sheetGeppen(gp), D.sheetRoudou(ro), D.sheetEmployer(em), D.sheetMeibo(db)];
eq("Excel のシート：7枚。どの行も、見出しより長くない", [sheets.map(function(s){ return s.name; }), sheets.every(function(s){ return s.rows.every(function(r){ return r.length <= s.rows[0].length || s.name === "労働保険の年度更新"; }); })],
  [["年末調整", "源泉徴収票のもと", "算定基礎", "月額変更の判定", "労働保険の年度更新", "会社負担", "労働者名簿"], true]);

console.log("\n結果：○ " + ok + "　× " + ng);
process.exit(ng ? 1 : 0);
