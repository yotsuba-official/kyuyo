/* 毎年変わる数字（税の表・料率・予約）と、検算のテスト。node test/law.test.js
   test/fixtures の CSV は、国税庁の表を写したもの（月額表は2回読んで、2回とも同じだった数字）。アプリの中の表が、それと同じかを見る。 */
var fs = require("fs"), path = require("path");
var KQ = require("../calc.js"), RP = require("../report.js"), N = require("../nencho.js"), D = require("../todoke.js"), L = require("../law.js"), A = require("../audit.js");
var ok = 0, ng = 0;
function eq(name, got, want){ var a = JSON.stringify(got), b = JSON.stringify(want); if (a === b) { ok++; console.log("○ " + name); } else { ng++; console.log("× " + name + "\n   出た：" + String(a).slice(0, 400) + "\n   正しい：" + String(b).slice(0, 400)); } }
function yes(name, cond){ eq(name, !!cond, true); }
function csv(f){ return fs.readFileSync(path.join(__dirname, "fixtures", f), "utf8").trim().split(/\r?\n/).map(function(l){ return l.split(","); }); }
function clone(v){ return JSON.parse(JSON.stringify(v)); }

console.log("■ 所得税：月額表（令和9年分）");
var GC = csv("getsu2027.csv").map(function(r){ return r.map(Number); }), G = KQ.GETSU[2027];
eq("月額表：アプリの中の表が、国税庁の表を写した CSV と1マスも違わない（" + GC.length + "行 × 11列）", G.rows, GC);
var bad = [], n = 0;
GC.forEach(function(r){
  [r[0], (r[0] + r[1]) / 2, r[1] - 1].forEach(function(a){
    for (var d = 0; d <= 7; d++) { n++; if (KQ.getsuTax(a, d, 2027, false) !== r[2 + d]) bad.push([a, d]); }
    n++; if (KQ.getsuTax(a, 0, 2027, true) !== r[10]) bad.push([a, "乙"]);
  });
});
eq("月額表：行のはじめ・まん中・終わりの金額で引いて、表のとおり（" + n + "通り）", bad, []);
eq("月額表：表より下は0円（乙欄は3.063％）。111,000円から税額が出る", [KQ.getsuTax(110999, 0, 2027), KQ.getsuTax(111000, 0, 2027), KQ.getsuTax(100000, 0, 2027, true), KQ.getsuTax(110999, 0, 2027, true)], [0, 140, 3063, 3399]);
eq("月額表：74万円ちょうど・74万円から上（その金額の税額 ＋ 超えた分 × 率。1円未満は切り捨て）",
  [KQ.getsuTax(740000, 0, 2027), KQ.getsuTax(765000, 0, 2027), KQ.getsuTax(789999, 3, 2027), KQ.getsuTax(790000, 3, 2027), KQ.getsuTax(1000000, 1, 2027), KQ.getsuTax(3600000, 0, 2027)],
  [71000, 76105, 51600 + Math.floor(49999 * 0.2042), 61810, 114670 + Math.floor(40000 * 0.33693), 1125240 + 45945]);
eq("月額表：乙欄の74万円から上（259,000円 ＋ 40.84％／172万円から 659,300円 ＋ 45.945％）", [KQ.getsuTax(750000, 0, 2027, true), KQ.getsuTax(2000000, 0, 2027, true)], [263084, 787946]);
eq("月額表：扶養が7人を超える時は、7人の税額から1人ごとに1,610円を引く（0円より下にはしない）", [KQ.getsuTax(500000, 9, 2027), KQ.getsuTax(400000, 9, 2027)], [4660 - 3220, 0]);
/* 表の上の行どうしのつながり：次の行の税額 ≒ 前の行の税額 ＋ 金額の差 × 率（基礎控除が減る区間は、のぞく） */
var T = G.top, link = [];
[0, 1, 2, 7].forEach(function(i){ for (var d = 0; d <= 7; d++) { var calc = T[i][2 + d] + (T[i + 1][0] - T[i][0]) * T[i][1] / 100000; if (Math.abs(calc - T[i + 1][2 + d]) > 10) link.push([T[i][0], d]); } });
eq("月額表：74万円から上の行どうしが、率でつながっている", link, []);
eq("月額表：最後の行（737,000円〜）と74万円の行が、なめらかにつながる（差は400円以内）", GC[GC.length - 1].slice(2, 10).every(function(v, d){ return T[0][2 + d] - v > 0 && T[0][2 + d] - v <= 400; }), true);
/* 計算式（電子計算機の特例）と比べる：行のまん中の金額なら、10円までの差。税額が出はじめる行だけ、表が0円で計算式が少し出る */
var far = [], d10 = 0;
GC.forEach(function(r, i){
  var a = (r[0] + r[1]) / 2;
  for (var d = 0; d <= 7; d++) { var x = KQ.incomeTaxKou(a, d, 2027) - r[2 + d]; if (Math.abs(x) > 10) far.push([r[0], d, r[2 + d], x, GC[i + 1][2 + d] > 0]); else if (x) d10++; }
});
yes("月額表と計算式：1,824マスのうち、10円を超える差は「税額が出はじめる行」の5マスだけ（表は0円・計算式は80円以下）", far.length === 5 && far.every(function(f){ return f[2] === 0 && f[3] <= 80 && f[4]; }));
console.log("      10円違い " + d10 + "マス／10円を超える " + far.length + "マス（どれも、税額が出はじめる行）");
var edge = 0; GC.forEach(function(r){ for (var d = 0; d <= 7; d++) edge = Math.max(edge, Math.abs(KQ.incomeTaxKou(r[1] - 1, d, 2027) - r[2 + d]), Math.abs(KQ.incomeTaxKou(r[0], d, 2027) - r[2 + d])); });
eq("月額表と計算式：行のはしの金額では、最大320円違う（だから、計算方法を今の給与ソフトと合わせる設定がいる）", edge, 320);

console.log("■ 所得税：計算式（令和9年分）と、賞与の算出率表");
var X = KQ.TAX[2027];
eq("計算式：国税庁の第1表〜第4表と同じ数字", [X.kojo.map(function(r){ return r.slice(0, 3).map(function(v){ return isFinite(v) ? v : "∞"; }); }), X.perDep, X.kiso.map(function(r){ return [isFinite(r[0]) ? r[0] : "∞", r[1]]; }), X.rate.map(function(r){ return [isFinite(r[0]) ? r[0] : "∞", r[1], r[2]]; })],
  [[[169444, 0, 57500], [299999, 30, 6667], [549999, 20, 36667], [708330, 10, 91667], ["∞", 0, 162500]], 31667,
   [[2120833, 51667], [2162499, 40000], [2204166, 26667], [2245833, 13334], ["∞", 0]],
   [[162500, 5105, 0], [275000, 10210, 8296], [579166, 20420, 36374], [750000, 23483, 54113], [1500000, 33693, 130688], [3333333, 40840, 237893], ["∞", 45945, 408061]]]);
var BC = csv("bonus2027.csv"), BT = KQ.BONUS_TAX[2027];
eq("賞与の算出率表：率（21段）が、国税庁の表と同じ", BT.rates, BC.map(function(r){ return Math.round(Number(r[0]) * 1000); }));
var kouOk = true, k2 = [];
for (var dd = 0; dd < 8; dd++) { var col = BC.slice(0, 20).map(function(r){ return Number(r[2 + dd * 2]); }); k2.push(col); if (JSON.stringify(col) !== JSON.stringify(BT.kou[dd])) kouOk = false; }
yes("賞与の算出率表：甲欄の「未満」の金額（扶養0〜7人 × 20段 ＝ 160個）が、国税庁の表と同じ", kouOk);
var gap = []; BC.forEach(function(r, i){ for (var d2 = 0; d2 < 8; d2++) if (i && Number(r[1 + d2 * 2]) !== Number(BC[i - 1][2 + d2 * 2])) gap.push([i, d2]); });
eq("賞与の算出率表：国税庁の表の「以上」は、上の段の「未満」と同じ（写しまちがいの検算）", gap, []);
eq("賞与の算出率表：乙欄（224・296・528・1,118千円）", BT.otsu.map(function(r){ return [isFinite(r[0]) ? r[0] : "∞", r[1]]; }), [[224, 10210], [296, 20420], [528, 30630], [1118, 38798], ["∞", 45945]]);
eq("賞与の率：区切りの前と後（扶養0人 87千円／扶養3人 300千円）", [KQ.bonusRate(86999, 0, "kou", 2027), KQ.bonusRate(87000, 0, "kou", 2027), KQ.bonusRate(299999, 3, "kou", 2027), KQ.bonusRate(300000, 3, "kou", 2027), KQ.bonusRate(223999, 0, "otsu", 2027), KQ.bonusRate(224000, 0, "otsu", 2027)], [0, 2042, 2042, 4084, 10210, 20420]);

console.log("■ 社会保険料：支援金の端数（国のQ&A：健康保険料率と支援金率を足した率で計算して、端数処理）");
var P = function(std, mode, kaigo, kenpo){ return KQ.shahoParts(std, std, { kenpo: kenpo || 9.98, kaigo: 1.62, kosei: 18.3 }, 0.23, { kenpo: true, kaigo: !!kaigo, kosei: true }, mode); };
eq("東京（9.85％）・標準報酬41万円・40歳以上：健保20,192／支援金472／介護3,321／厚年37,515（給与ソフト会社の計算例と同じ）", P(410000, "sum", true, 9.85), { kenpo: 20192, kaigo: 3321, kosei: 37515, kodomo: 472 });
eq("愛媛（9.98％）・標準報酬104,000円：合わせて端数処理 → 支援金119円／別々 → 120円（1円違う）", [P(104000, "sum").kodomo, P(104000, "each").kodomo], [119, 120]);
var sumBad = [], diff1 = 0;
D.STD.forEach(function(std){
  [false, true].forEach(function(kg){
    var p = P(std, "sum", kg), want = KQ.halfDown(std * (9980 + 230 + (kg ? 1620 : 0)), 200000);
    if (p.kenpo + p.kodomo + p.kaigo !== want) sumBad.push(std);
    var e = P(std, "each", kg); if (e.kenpo + e.kodomo + e.kaigo !== want) diff1++;
  });
});
eq("50等級すべて：健保＋支援金＋介護 の合計 ＝ 足した率で計算して端数処理した金額", sumBad, []);
yes("「別々に端数処理」だと、50等級 × 2通りのうち " + diff1 + "通りで1円違う（設定で合わせられる）", diff1 > 0);
eq("支援金が始まる前（率0）は、今までどおり：健保 ＋ 介護", KQ.shahoParts(300000, 300000, { kenpo: 9.98, kaigo: 1.62, kosei: 18.3 }, 0, { kenpo: true, kaigo: true, kosei: true }, "sum"), { kenpo: 14970, kaigo: 2430, kosei: 27450, kodomo: 0 });

console.log("■ 予約した変更（住民税・標準報酬月額・扶養・基本給）");
var S = KQ.defaultSettings(), E = KQ.newEmployee("e1");
Object.assign(E, { name: "試験", payType: "monthly", base: 300000, dep: 1, jumin: 10000, birth: "1990-05-05", koyo: true }); E.shaho = { on: true, kenpoStd: 300000, koseiStd: 300000 };
E.plan = [{ kind: "jumin", from: "2027-06", june: 12500, rest: 12000 }, { kind: "std", from: "2027-09", kenpoStd: 320000, koseiStd: 0 }, { kind: "dep", from: "2028-01", dep: 2 }, { kind: "pay", from: "2027-04", base: 310000 }];
var pay = function(ym, e){ return KQ.calcPay(e || E, null, { settings: S, ym: ym, manual: {} }); }, line = function(s, id){ var l = s.ded.concat(s.pay).filter(function(x){ return x.id === id; })[0]; return l ? l.amount : 0; };
eq("住民税：4月に働いた分（5月払い）は今までの金額／5月に働いた分（6月払い）は「最初の月」／6月に働いた分（7月払い）から「次の月から」", [line(pay("2027-04"), "s_jumin"), line(pay("2027-05"), "s_jumin"), line(pay("2027-06"), "s_jumin"), line(pay("2028-05"), "s_jumin")], [10000, 12500, 12000, 12000]);
eq("標準報酬月額：8月分までは30万円、9月分から32万円（健康保険料が変わる）", [line(pay("2027-08"), "s_kosei"), line(pay("2027-09"), "s_kosei")], [27450, 29280]);
eq("基本給：3月に働いた分までは30万円、4月に働いた分から31万円", [line(pay("2027-03"), "base"), line(pay("2027-04"), "base")], [300000, 310000]);
eq("扶養親族等の数：12月払いまでは1人、1月払い（12月に働いた分）から2人", [pay("2027-11").dep, pay("2027-12").dep], [1, 2]);
yes("明細に「予約の適用」が出る", pay("2027-09").plans.join("").indexOf("標準報酬月額 320,000円") >= 0);
var f1 = KQ.foldPlans(E, { ym: "2027-05", payYm: "2027-06", premYm: "2027-05" });
eq("5月に働いた分を締めると、始まっている予約（基本給・住民税）が社員の情報に入り、まだの予約（標準報酬・扶養）は残る", [f1.base, f1.jumin, f1.juminJune, f1.juminJuneYm, f1.plan.map(function(p){ return p.kind; })], [310000, 12000, 12500, "2027-06", ["std", "dep"]]);
eq("締めた後に計算し直しても、6月払いは「最初の月」の金額のまま。次の年の6月には使わない", [line(pay("2027-05", f1), "s_jumin"), line(pay("2027-06", f1), "s_jumin"), line(pay("2028-05", f1), "s_jumin")], [12500, 12000, 12000]);
eq("予約がない人・まだ始まっていない人は、変わらない（null）", [KQ.foldPlans(KQ.newEmployee("x"), { ym: "2027-05", payYm: "2027-06", premYm: "2027-05" }), KQ.foldPlans(E, { ym: "2027-01", payYm: "2027-02", premYm: "2027-01" })], [null, null]);

console.log("■ 単価の端数・割増の元・所得税の計算方法");
var att = KQ.emptyAtt("試験"); att.wdNet = 140; att.days = 20; att.kinds = { "工場残業": 10.5 }; att.ot = 10.5;
var D1 = KQ.newEmployee("d1"); Object.assign(D1, { name: "日給", payType: "daily", base: 12000, dep: 0, taxType: "kou" }); D1.shaho = { on: false }; D1.koyo = false;
var S2 = KQ.defaultSettings();
var z = function(s, e){ return KQ.calcPay(e || D1, att, { settings: s, ym: "2027-02", manual: {} }); };
eq("丸めない：12,000÷7×1.25×10.5 ＝ 22,500円", line(z(S2), "zangyo"), 22500);
S2.rules.unitRoundAt = "unit";
eq("1時間単価を丸める：1,714円 × 1.25 × 10.5 ＝ 22,496.25 → 22,496円", line(z(S2), "zangyo"), 22496);
S2.rules.unitRoundAt = "mult";
eq("割増後の単価を丸める：2,142.86 → 2,143円 × 10.5 ＝ 22,501.5 → 22,502円", line(z(S2), "zangyo"), 22502);
S2.rules.unitRoundMode = "floor";
eq("割増後の単価を切り捨て：2,142円 × 10.5 ＝ 22,491円", line(z(S2), "zangyo"), 22491);
eq("基本給は、単価の端数の設定で変わらない（日給 × 20日 ＝ 240,000円）", line(z(S2), "base"), 240000);
var S3 = KQ.defaultSettings(), D2 = clone(D1); D2.fixed = { yakushoku: 14875 };
eq("割増の元：日給の人も、「残業の元」の手当を入れる（役職手当 14,875 ÷ 148.75 ＝ 100円 → (1,714.29＋100) × 1.25 × 10.5 ＝ 23,812.5 → 23,813円）", [line(z(S3, D2), "zangyo"), line(z(S3, D2), "base")], [23813, 240000]);
var M1 = KQ.newEmployee("m1"); Object.assign(M1, { name: "月給", payType: "monthly", base: 300000, dep: 1, taxType: "kou" }); M1.shaho = { on: false }; M1.koyo = false;
var S4 = KQ.defaultSettings(), s4a = KQ.calcPay(M1, null, { settings: S4, ym: "2027-02", manual: {} });
S4.rules.taxMethod = "hyo"; var s4b = KQ.calcPay(M1, null, { settings: S4, ym: "2027-02", manual: {} });
eq("所得税の計算方法：30万円・扶養1人 → 計算式 6,130円／月額表 6,150円（国の表の 299,000〜302,000円の行）", [s4a.tax, s4b.tax], [6130, 6150]);
var O1 = clone(M1); O1.taxType = "otsu";
eq("乙欄：月額表から自動で出る（30万円 → 53,200円）。手で入れる必要がない", [KQ.calcPay(O1, null, { settings: S4, ym: "2027-02", manual: {} }).tax, KQ.calcPay(O1, null, { settings: S4, ym: "2027-02", manual: {} }).warn.length], [53200, 0]);

console.log("■ 年ごとの表を、画面から足す");
["tax", "getsu", "bonus", "nencho"].forEach(function(k){
  var cur = L.current(k), y = Object.keys(cur)[0], r = L.fromDraft(k, L.toDraft(k, cur[y]));
  yes(L.kind(k).name + "：画面の形にして戻すと、元と同じ表になる", r.ok && JSON.stringify(r.data) === JSON.stringify(cur[y]).replace(/null/g, String(KQ.BIG)));
});
var law = { tax: {}, bonus: {}, getsu: {}, nencho: {} }, d28 = L.toDraft("tax", KQ.TAX[2027]);
d28.name = "令和10年分"; d28.scalars.perDep = 40000;
var r28 = L.fromDraft("tax", d28); law.tax.y2028 = r28.data;
yes("2028年の表がない時：2027年の表で計算して、知らせを出す", KQ.taxTable(2028).exact === false && KQ.calcPay(M1, null, { settings: KQ.defaultSettings(), ym: "2028-01", manual: {} }).warn.join("").indexOf("2028年の税額表が未登録") >= 0);
KQ.setLaw(law);
eq("2028年の表を足すと、2028年の支払いから新しい表で計算する（扶養の控除 31,667 → 40,000円）。2027年は変わらない", [KQ.taxTable(2028).exact, KQ.incomeTaxKou(300000, 1, 2027), KQ.incomeTaxKou(300000, 1, 2028), KQ.incomeTaxKou(300000, 0, 2028)], [true, 6130, 5700, 7740]);
KQ.setLaw(JSON.parse(JSON.stringify(law)));
eq("保存して読み直した表（上限なし＝大きな数字で持つ）でも、高い給与まで同じ答え（500万円・扶養0人：45.945％の段）", [KQ.incomeTaxKou(300000, 1, 2028), KQ.incomeTaxKou(5000000, 0, 2028), KQ.incomeTaxKou(5000000, 0, 2027)], [5700, 1814530, 1814530]);
KQ.setLaw(null);
eq("表を消すと、内蔵の表だけに戻る", [Object.keys(KQ.TAX), KQ.taxTable(2028).exact], [["2027"], false]);
var bd = L.toDraft("tax", KQ.TAX[2027]); bd.blocks.rate[2][0] = 100;
yes("直しまちがい（金額が上の行より小さい）は、保存できない", !L.fromDraft("tax", bd).ok && L.fromDraft("tax", bd).errors.join("").indexOf("上の行より大きく") >= 0);
var nd = L.toDraft("nencho", N.TABLE[2026]); nd.name = "令和9年分"; nd.scalars.flat = 800000; nd.scalars.zero = 801000;
var nr = L.fromDraft("nencho", nd); N.setLaw({ y2027: nr.data });
eq("年末調整の表を足す：2027年は新しい数字（給与所得控除の最低額 80万円）、2026年は内蔵のまま", [N.table(2027).exact, N.salaryIncome(1500000, 2027), N.salaryIncome(1500000, 2026), N.salaryIncome(3000000, 2027)], [true, 700000, 760000, 2020000]);
N.setLaw(null);
D.setLaw({ std: D.STD.concat([1450000]), low: D.LOW.concat([1415000]), cap: [["2000-01", 650000], ["2027-09", 680000]], koseiMin: 88000 });
eq("等級の表を直す：51等級が足される。厚生年金の上限は入れた行のとおり", [D.kenpoGrade(1500000), D.koseiCap("2028-10"), D.koseiGrade(700000, "2027-09").std], [{ grade: 51, std: 1450000 }, 680000, 680000]);
D.setLaw(null);
eq("内蔵に戻すと50等級。厚生年金の1等級は88,000円", [D.STD.length, D.koseiGrade(50000, "2027-01")], [50, { grade: 1, std: 88000 }]);

console.log("■ 月額表の取り込み（国税庁の Excel を貼り付け）");
var tsv = "その月の社会保険料等\t控除後の給与等の金額\t甲\n以上\t未満\t0人\t1人\n" + GC.map(function(r){ return r.map(function(v){ return v.toLocaleString("en-US"); }).join("\t"); }).join("\n") + "\n740,000円\t\t71,000\t64,540\n740,000円を超え790,000円に満たない金額\t\t740,000円の場合の税額に…\n";
var pg = L.parseGetsu(tsv);
eq("貼り付けた表（コンマつき・見出しや文章の行まじり）から、228行を正しく読む", [pg.rows.length, pg.errors, JSON.stringify(pg.rows) === JSON.stringify(GC)], [228, [], true]);
var miss = L.parseGetsu(tsv.split("\n").filter(function(l){ return l.indexOf("299,000\t302,000") !== 0; }).join("\n"));
yes("行が抜けていると、取り込まない（どこが抜けたかを言う）", miss.errors.join("").indexOf("299,000円の次の行") >= 0);
yes("ちがう物を貼ると、取り込まない", L.parseGetsu("氏名\t金額\n青木\t100").errors.length > 0);
eq("計算式との見比べ：正しい表は最大80円の差。ちがう年の表なら大きくずれて気づける", [L.getsuVsFormula(GC, 2027).max, L.getsuVsFormula(GC.map(function(r){ return r.map(function(v, i){ return i >= 2 && i <= 9 ? Math.round(v * 1.1 / 10) * 10 : v; }); }), 2027).max > 1000], [80, true]);
var gd = L.toDraft("getsu", G); gd.rows = pg.rows; gd.name = "令和10年分";
yes("取り込んだ表を保存できる（表より上の行の1行目は、月額表の最後の「未満」と同じ金額）", L.fromDraft("getsu", gd).ok);

console.log("■ 年次更新のチェックリスト");
var db = { meta: { since: "2026-12" }, settings: KQ.defaultSettings(), employees: { a: Object.assign(KQ.newEmployee("a"), { name: "A", jumin: 5000, dep: 1 }), b: Object.assign(KQ.newEmployee("b"), { name: "B", active: false }) } };
db.employees.a.shaho = { on: true, kenpoStd: 300000, koseiStd: 0 };
var st = function(day){ var o = {}; L.checklist(db, day).forEach(function(x){ o[x.id] = x.state; }); return o; };
var s0 = st("2026-12-23");
eq("2026年12月23日：税の表は登録済（2026年分は、使い始めより前なのでいらない）。料率は登録済。労災は未入力。扶養は「もうすぐ」", [s0.tax, s0.bonus, s0.getsu, s0.shaho, s0.koyo, s0.kyoshutsu, s0.rosai, s0.minWage, s0.jumin, s0.std, s0.dep], ["ok", "ok", "info", "ok", "ok", "ok", "due", "ok", "ok", "ok", "soon"]);
var s1 = st("2027-02-20"), s2 = st("2027-03-05"), s3 = st("2027-05-10"), s4 = st("2027-06-20"), s5 = st("2027-11-05"), s6 = st("2028-01-10");
eq("健康保険の料率：2月に「もうすぐ」、3月になっても古いままなら「要更新」", [s1.shaho, s2.shaho], ["soon", "due"]);
eq("住民税：5月に「もうすぐ」、6月になっても未入力なら「要更新」", [s3.jumin, s4.jumin], ["soon", "due"]);
eq("税の表：11月に来年分が「もうすぐ」、年が明けても無ければ「要更新」。年末調整の表は10月から「要更新」", [s5.tax, s6.tax, s5.nencho, st("2027-08-01").nencho], ["soon", "due", "due", "soon"]);
db.settings.rates.shaho.push({ from: "2027-03", kenpo: 10.0, kaigo: 1.6, kosei: 18.3 });
db.employees.a.plan = [{ kind: "jumin", from: "2027-06", june: 0, rest: 5200 }];
eq("料率の行を足す・住民税を予約すると「登録済」になる。退職者（B）は数えない", [st("2027-03-05").shaho, st("2027-06-20").jumin], ["ok", "ok"]);
db.settings.rules.taxMethod = "hyo";
db.employees.a = KQ.foldPlans(db.employees.a, { ym: "2027-05", payYm: "2027-06", premYm: "2027-05" });
eq("月を締めて予約が社員の情報に入った後も、「登録済」のまま（いつの分まで更新したかを残す）", [db.employees.a.plan.length, db.employees.a.jumin, db.employees.a.done.jumin, st("2027-06-20").jumin, st("2028-06-20").jumin], [0, 5200, "2027-06", "ok", "due"]);
eq("計算方法を月額表にすると、月額表のほうを見はる", [st("2026-12-23").getsu, st("2026-12-23").tax, st("2028-01-10").getsu], ["ok", "info", "due"]);

console.log("■ 更新ファイル・祝日");
var S5 = KQ.defaultSettings(); S5.law = { tax: { y2028: r28.data } }; S5.rates.koyo.push({ from: "2027-04", worker: 5.5, employer: 9.5 }); S5.rules.minWage.push({ from: "2027-10-01", yen: 1150 }); S5.rules.holidayAdd = [{ d: "2027-06-01", name: "仮の祝日" }];
var file = JSON.parse(JSON.stringify(L.exportFile(S5, "2027-01-05"))), im = L.importFile(KQ.defaultSettings(), file);
eq("更新ファイル：書き出して、別の設定に読みこむと、足した分だけが入る", [im.ok, im.notes.length, !!im.settings.law.tax.y2028, im.settings.rates.koyo.length, im.settings.rules.minWage.length, im.settings.rules.holidayAdd.length, im.settings.payItems.length === KQ.defaultSettings().payItems.length], [true, 4, true, 2, 2, 1, true]);
eq("同じファイルをもう一度読んでも、ふえない", L.importFile(im.settings, file).notes.filter(function(x){ return x.indexOf("追加") >= 0; }), []);
yes("更新ファイルでないものは、読まない", !L.importFile(KQ.defaultSettings(), { settings: {} }).ok);
var brk = clone(file); brk.law.tax.y2028.rate[1][0] = 1;
yes("中の表がこわれているファイルは、何も入れない", !L.importFile(KQ.defaultSettings(), brk).ok);
eq("祝日：2027年は17日。手で足す・取り消すと、日曜・祝日の判定が変わる。戻すと元どおり", (function(){
  var a = Object.keys(KQ.jpHolidays(2027)).length; KQ.setHolidayFix([{ d: "2027-06-01", name: "仮の祝日" }], [{ d: "2027-11-23" }]);
  var b = [Object.keys(KQ.jpHolidays(2027)).length, KQ.redDayOf("2027-06-01"), KQ.redDayOf("2027-11-23")]; KQ.setHolidayFix([], []);
  return [a].concat(b).concat([Object.keys(KQ.jpHolidays(2027)).length, KQ.redDayOf("2027-11-23")]);
})(), [17, 17, "仮の祝日", "", 17, "勤労感謝の日"]);

console.log("■ 検算（別の書き方でやり直して、1円まで合うか）");
var SM = require("../sample.js"), sdb = SM.build ? SM.build() : null;
if (!sdb) { global.window = {}; }
var months = Object.keys(sdb.months).sort(), ymS = months[months.length - 1], Mx = KQ.calcMonth(sdb, ymS, sdb.months[ymS]);
var au = A.month(Mx.people, sdb.settings, {});
eq("サンプルの月（" + ymS + "・" + Mx.people.length + "人）：検算 " + au.n + "項目が全部合う", [au.ok, au.checks.filter(function(c){ return !c.ok; }).map(function(c){ return c.name; })], [true, []]);
var Mt = clone(Mx.people); Mt[1].slip.net += 1;
yes("差引支給額を1円ずらすと、検算が見つける", !A.month(Mt, sdb.settings, {}).ok);
var Mk = clone(Mx.people), kl = Mk[1].slip.ded.filter(function(l){ return l.id === "s_kosei"; })[0]; kl.amount += 1; Mk[1].slip.dedTotal += 1; Mk[1].slip.net -= 1; Mk[1].slip.shahoTotal += 1;
var ak = A.month(Mk, sdb.settings, {});
yes("厚生年金を1円ずらす（合計は合わせる）と、「社会保険料のやり直し」が見つける", !ak.ok && ak.checks.filter(function(c){ return !c.ok; }).some(function(c){ return c.name.indexOf("社会保険料") === 0; }));
var Mtx = clone(Mx.people), tl = Mtx[2].slip.ded.filter(function(l){ return l.id === "s_tax"; })[0]; tl.amount += 10; Mtx[2].slip.dedTotal += 10; Mtx[2].slip.net -= 10;
yes("所得税を10円ずらす（合計は合わせる）と、「所得税のやり直し」が見つける", A.month(Mtx, sdb.settings, {}).checks.filter(function(c){ return !c.ok; }).map(function(c){ return c.name; }).join("").indexOf("所得税") >= 0);
tl.edited = true;
yes("手で修正した行は、やり直しの対象にしない（足し算は見る）", A.month(Mtx, sdb.settings, {}).ok);
yes("締めた月は、足し算だけを見る", A.month(Mk, sdb.settings, { closed: true }).ok && !A.month(Mt, sdb.settings, { closed: true }).ok);
/* 総当たり：本体の計算と、検算の計算（BigInt）を比べる */
var tb = 0, tn = 0, a0, d0;
for (a0 = 50000; a0 <= 3600000; a0 += 613) for (d0 = 0; d0 <= 8; d0++) { tn += 2; if (A.taxFormula(a0, d0, KQ.TAX[2027]) !== KQ.incomeTaxKou(a0, d0, 2027)) tb++; if (A.taxTable(a0, d0, G, false) !== KQ.getsuTax(a0, d0, 2027, false)) tb++; }
eq("所得税：本体と検算の計算が、" + tn + "通りすべて同じ", tb, 0);
var sb = 0, sn = 0;
D.STD.forEach(function(std){
  [["1990-01-01", "sum"], ["1980-01-01", "sum"], ["1980-01-01", "each"], ["1955-01-01", "sum"], ["1950-01-01", "sum"]].forEach(function(c){
    [9.98, 10.03, 9.21].forEach(function(kr){
      var S6 = KQ.defaultSettings(); S6.rates.shaho = [{ from: "2026-03", kenpo: kr, kaigo: 1.62, kosei: 18.3 }]; S6.rules.kodomoRound = c[1];
      var e = Object.assign(KQ.newEmployee("q"), { name: "q", birth: c[0], payType: "monthly", base: std, koyo: true, dep: 0 }); e.shaho = { on: true, kenpoStd: std, koseiStd: Math.min(Math.max(std, 88000), 650000) };
      var s = KQ.calcPay(e, null, { settings: S6, ym: "2027-02", manual: {} }), x = A.shaho(e, s, S6), k = A.koyo(e, s, S6); sn++;
      if (line(s, "s_kenpo") !== x.kenpo || line(s, "s_kaigo") !== x.kaigo || line(s, "s_kodomo") !== x.kodomo || line(s, "s_kosei") !== x.kosei || line(s, "s_koyo") !== k) sb++;
    });
  });
});
eq("社会保険料・雇用保険料：50等級 × 年れい5通り × 料率3通り（" + sn + "通り）で、本体と検算が同じ", sb, 0);

console.log("■ 年間の合計は、毎月の合計と同じか");
var yL = RP.yearLedger(sdb, 2027), sums = { gross: 0, tax: 0, net: 0 };
RP.payYearMonths(2027, sdb.settings).forEach(function(ym){ var ms = RP.monthSlips(sdb, ym); if (ms) ms.people.forEach(function(p){ sums.gross += p.slip.gross; sums.tax += p.slip.tax; sums.net += p.slip.net; }); });
var bon = RP.bonusList(sdb).filter(function(b){ return String(b.payDate).slice(0, 4) === "2027"; });
bon.forEach(function(b){ RP.bonusRun(sdb, b).people.forEach(function(p){ sums.gross += p.slip.gross; sums.tax += p.slip.tax; sums.net += p.slip.net; }); });
var yt = { gross: 0, tax: 0, net: 0 }; yL.people.forEach(function(r){ yt.gross += r.sum.gross; yt.tax += r.sum.tax; yt.net += r.sum.net; });
eq("年間集計（2027年）の支給・所得税・差引支給額 ＝ 毎月の明細と賞与を足した金額", yt, sums);
var mt = { gross: 0, tax: 0, net: 0 }; yL.months.concat(yL.bonuses).forEach(function(c){ mt.gross += c.sum.gross; mt.tax += c.sum.tax; mt.net += c.sum.net; });
eq("年間集計：人ごとの合計を足した金額 ＝ 月ごとの合計を足した金額（たて・よこが合う）", mt, yt);
yes("年間集計に、金額が入っている（空の比べ合いではない）", yt.gross > 1000000 && yt.tax > 0);

console.log("\n結果：○ " + ok + "　× " + ng);
process.exit(ng ? 1 : 0);
