/* 計算のテスト。  node test/calc.test.js  で動かす。
   日報アプリとの照らし合わせもする：  node test/calc.test.js 〈kanri.html の場所〉 */
"use strict";
const assert = require("assert");
const fs = require("fs");
const vm = require("vm");
const path = require("path");
const KQ = require("../calc.js");
const SAMPLE = require("../sample.js");

let pass = 0, fail = 0;
function t(name, fn){
  try { fn(); pass++; console.log("  ○ " + name); }
  catch (e) { fail++; console.log("  × " + name + "\n      " + String(e.message).split("\n").join("\n      ")); }
}
const S = KQ.defaultSettings();

console.log("■ 所得税（令和9年分・電算機の計算のしかた）");
/* 国税庁「令和9年分 源泉徴収税額表（月額表）」の甲欄の数字。行のまん中の金額で計算して比べる。
   税額表とは作り方が少し違うので、10円までの差は同じとみなす（国税庁も「若干の差」を認めている） */
const NTA = [
  /* [以上, 未満, 0人, 1人, 2人, 3人] */
  [111000, 113000,   140,    0,    0,    0],
  [113000, 115000,   250,    0,    0,    0],
  [123000, 125000,   760,    0,    0,    0],
  [167000, 169000,  3000, 1390,    0,    0],
  [199000, 201000,  4170, 2550,  940,    0],
  [251000, 254000,  6040, 4430, 2810, 1190],
  [299000, 302000,  7760, 6150, 4530, 2910],
  [350000, 353000, 11390, 8230, 6620, 4990],
  [401000, 404000, 15560,12320, 9100, 7080],
  [500000, 503000, 27520,21040,17180,13950],
  [599000, 602000, 44720,38250,31780,25320],
  [737000, 740000, 70690,64230,57760,51300]
];
t("税額表の12行 × 扶養0〜3人（48個）が、10円以内で合う", () => {
  let exact = 0, near = 0;
  NTA.forEach(r => {
    const A = (r[0] + r[1]) / 2;
    for (let dep = 0; dep <= 3; dep++) {
      const got = KQ.incomeTaxKou(A, dep, 2027), want = r[2 + dep];
      assert.ok(Math.abs(got - want) <= 10, `${A}円・扶養${dep}人：計算 ${got}円／税額表 ${want}円`);
      if (got === want) exact++; else near++;
    }
  });
  console.log(`      ぴったり ${exact}個・10円違い ${near}個`);
});
t("手計算：社保控除後 200,000円・扶養0人 → 4,170円", () => {
  /* 控除 200,000×30%＋6,667＝66,667 ／ 基礎 51,667 ／ B＝81,666 ／ ×5.105%＝4,169.05 → 4,170 */
  assert.strictEqual(KQ.incomeTaxKou(200000, 0, 2027), 4170);
});
t("手計算：600,500円・扶養0人 → 44,720円（20.42％の段）", () => {
  assert.strictEqual(KQ.incomeTaxKou(600500, 0, 2027), 44720);
});
t("給与が少ない・扶養が多いときは 0円。マイナスにならない", () => {
  assert.strictEqual(KQ.incomeTaxKou(100000, 0, 2027), 0);
  assert.strictEqual(KQ.incomeTaxKou(250000, 7, 2027), 0);
  assert.strictEqual(KQ.incomeTaxKou(0, 0, 2027), 0);
  assert.strictEqual(KQ.incomeTaxKou(-5000, 0, 2027), 0);
});
t("扶養が1人増えると、税金はへる（または同じ）", () => {
  for (let A = 90000; A <= 900000; A += 7777) for (let d = 0; d < 6; d++)
    assert.ok(KQ.incomeTaxKou(A, d + 1, 2027) <= KQ.incomeTaxKou(A, d, 2027));
});
t("給与が増えると、税金はへらない。10円きざみ", () => {
  let prev = 0;
  for (let A = 80000; A <= 3600000; A += 613) { const x = KQ.incomeTaxKou(A, 1, 2027); assert.ok(x >= prev - 10, "A=" + A); assert.strictEqual(x % 10, 0); prev = x; }
});
t("表のない年は、最も近い前の年の表を使い、そのことが分かる", () => {
  assert.strictEqual(KQ.taxTable(2028).exact, false);
  assert.strictEqual(KQ.taxTable(2028).year, 2027);
  assert.strictEqual(KQ.taxTable(2027).exact, true);
});

console.log("■ 社会保険・雇用保険");
const empBase = (o) => Object.assign(KQ.newEmployee("x"), { payType: "daily", name: "テスト", nippoName: "テスト", birth: "1990-06-15", base: 12000, dep: 0,
  shaho: { on: true, kenpoStd: 300000, koseiStd: 300000 } }, o || {});
t("標準報酬30万円・39歳以下（愛媛 9.98％）：健保 14,970／厚年 27,450／支援金 345／介護 0", () => {
  const r = KQ.shaho(empBase(), "2027-01", S);
  assert.deepStrictEqual([r.kenpo, r.kaigo, r.kosei, r.kodomo], [14970, 0, 27450, 345]);
});
t("標準報酬30万円・45歳：介護 2,430（健保＋介護 17,400 − 健保 14,970）", () => {
  const r = KQ.shaho(empBase({ birth: "1981-06-15" }), "2027-01", S);
  assert.deepStrictEqual([r.kenpo, r.kaigo], [14970, 2430]);
});
t("50銭ちょうどは切り捨て、50銭を超えたら切り上げ", () => {
  assert.strictEqual(KQ.halfDown(3, 2), 1);     /* 1.5 → 1 */
  assert.strictEqual(KQ.halfDown(5, 2), 2);     /* 2.5 → 2 */
  assert.strictEqual(KQ.halfDown(151, 100), 2); /* 1.51 → 2 */
  assert.strictEqual(KQ.halfDown(149, 100), 1);
  /* 標準報酬11万円 × 0.23％ ÷ 2 ＝ 126.5 → 126 */
  assert.strictEqual(KQ.shaho(empBase({ shaho: { on: true, kenpoStd: 110000, koseiStd: 110000 } }), "2027-01", S).kodomo, 126);
});
t("介護保険は、40歳になる月（誕生日の前の日がある月）から、65歳になる月の前の月まで", () => {
  assert.strictEqual(KQ.kaigoApplies("1987-02-01", "2027-01"), true);   /* 2/1生まれ → 1/31に40歳 → 1月から */
  assert.strictEqual(KQ.kaigoApplies("1987-02-02", "2027-01"), false);  /* 2/2生まれ → 2/1に40歳 → 2月から */
  assert.strictEqual(KQ.kaigoApplies("1987-02-02", "2027-02"), true);
  assert.strictEqual(KQ.kaigoApplies("1962-03-10", "2027-02"), true);
  assert.strictEqual(KQ.kaigoApplies("1962-03-10", "2027-03"), false);  /* 65歳になる月からは引かない */
});
t("厚生年金は70歳になる月から引かない。健康保険は75歳になる月から引かない", () => {
  const e = empBase({ birth: "1957-01-20" });
  assert.ok(KQ.shaho(e, "2026-12", S).kosei > 0);
  assert.strictEqual(KQ.shaho(e, "2027-01", S).kosei, 0);
  assert.ok(KQ.shaho(e, "2027-01", S).kenpo > 0);
  assert.strictEqual(KQ.shaho(empBase({ birth: "1952-01-20" }), "2027-01", S).kenpo, 0);
});
t("社会保険に入っていない人は 0円", () => {
  assert.strictEqual(KQ.shaho(empBase({ shaho: { on: false } }), "2027-01", S).total, 0);
});
t("子ども・子育て支援金は 2026年4月分から。3月分は 0円", () => {
  assert.strictEqual(KQ.shaho(empBase(), "2026-03", S).kodomo, 0);
  assert.strictEqual(KQ.shaho(empBase(), "2026-04", S).kodomo, 345);
});
t("率を足すと、その月から新しい率になる", () => {
  const S2 = KQ.defaultSettings();
  S2.rates.shaho.push({ from: "2027-03", kenpo: 10.0, kaigo: 1.6, kosei: 18.3 });
  assert.strictEqual(KQ.shaho(empBase(), "2027-02", S2).kenpo, 14970);
  assert.strictEqual(KQ.shaho(empBase(), "2027-03", S2).kenpo, 15000);
});
t("雇用保険：289,350円 × 6/1000 ＝ 1,736.1 → 1,736円／250円 → 1.5 → 1円", () => {
  assert.strictEqual(KQ.koyo(289350, "2027-01", S), 1736);
  assert.strictEqual(KQ.koyo(250, "2027-01", S), 1);
  assert.strictEqual(KQ.koyo(0, "2027-01", S), 0);
});

console.log("■ 暦・1日の時間");
t("2027年の祝日が、内閣府の発表どおり17日", () => {
  const want = ["2027-01-01","2027-01-11","2027-02-11","2027-02-23","2027-03-21","2027-03-22","2027-04-29","2027-05-03",
    "2027-05-04","2027-05-05","2027-07-19","2027-08-11","2027-09-20","2027-09-23","2027-10-11","2027-11-03","2027-11-23"];
  assert.deepStrictEqual(Object.keys(KQ.jpHolidays(2027)).sort(), want);
  assert.strictEqual(KQ.jpHolidays(2027)["2027-03-22"], "振替休日");
});
t("1日の時間：2026年12月31日までは8時間、2027年1月1日から7時間", () => {
  assert.strictEqual(KQ.stdHours("2026-12-31", S), 8);
  assert.strictEqual(KQ.stdHours("2027-01-01", S), 7);
});
t("支払日：1月に働いた分は 2月15日", () => {
  assert.strictEqual(KQ.payDate("2027-01", S), "2027-02-15");
  assert.strictEqual(KQ.payDate("2026-12", S), "2027-01-15");
});

console.log("■ 職長手当（工数）");
const SY = KQ.defaultSettings(); SY.rules.yakuin = ["役員"];
const row = (o) => Object.assign({ d: "2026-12-10", n: "A", f: "A", h: { "平日現場": 8 } }, o);
t("2026年：4時間ちょうど→0.5／4.5時間→1／残業だけ→0／役員→数えない", () => {
  const L = KQ.leadAgg([
    row({ n: "A" }), row({ n: "B", h: { "平日現場": 4 } }), row({ n: "C", h: { "平日現場": 4.5 } }),
    row({ n: "D", h: { "現場残業": 2 } }), row({ n: "役員" }), row({ n: "E", off: 1, h: {} })
  ], SY)[0];
  const u = {}; L.days[0].ppl.forEach(p => u[p.n] = p.u);
  assert.deepStrictEqual(u, { A: 1, B: 0.5, C: 1, D: 0, "役員": null });
  assert.strictEqual(L.sum, 2.5);
});
t("2027年1月から：3.5時間→0.5／4時間→1", () => {
  const L = KQ.leadAgg([
    row({ d: "2027-01-12", n: "A", h: { "平日現場": 7 } }), row({ d: "2027-01-12", n: "B", h: { "平日現場": 3.5 } }),
    row({ d: "2027-01-12", n: "C", h: { "平日現場": 4 } })
  ], SY)[0];
  assert.strictEqual(L.sum, 2.5);
});
t("同じ職長・同じ日・同じ人は、時間を足してから決める（2時間＋3時間＝5時間→1）。遅刻は引く", () => {
  const L = KQ.leadAgg([
    row({ n: "B", h: { "平日現場": 2 } }), row({ n: "B", h: { "平日工場": 3 } }),
    row({ n: "C", h: { "平日現場": 5 }, late: 1 })
  ], SY)[0];
  const u = {}; L.days[0].ppl.forEach(p => u[p.n] = p.u);
  assert.deepStrictEqual(u, { B: 1, C: 0.5 });
});
t("監督・指揮者：同じ人・同じ日・同じ役は1回。職長手当には入らない", () => {
  const rows = [
    { d: "2026-12-10", n: "A", f: "", kan: "K", shiki: ["S1", "S2"], h: { "平日現場": 8 } },
    { d: "2026-12-10", n: "B", f: "", kan: "K", shiki: { 0: "S1" }, h: { "平日現場": 8 } },
    { d: "2026-12-11", n: "A", f: "", kan: "", shiki: ["S1"], h: { "平日現場": 8 } }
  ];
  const ks = KQ.ksAgg(rows);
  assert.deepStrictEqual([ks.K.kan, ks.S1.shiki, ks.S2.shiki], [1, 2, 1]);
  assert.strictEqual(KQ.leadAgg(rows, SY).length, 0);
});

console.log("■ 給与の計算（手計算と比べる）");
t("日給12,000円・平日140時間・残業10時間・休日7時間・扶養1人・41歳", () => {
  const e = empBase({ birth: "1984-11-30", base: 12000, dep: 1, jumin: 9800, shaho: { on: true, kenpoStd: 280000, koseiStd: 280000 } });
  const att = KQ.emptyAtt("テスト");
  att.kinds = { "平日現場": 140, "現場残業": 10, "休日現場": 7 }; att.wdNet = 140; att.hdNet = 7; att.wd = 140; att.hd = 7; att.ot = 10; att.days = 21;
  const s = KQ.calcPay(e, att, { settings: S, ym: "2027-01", manual: {} });
  const amt = (list, id) => (list.find(l => l.id === id) || { amount: 0 }).amount;
  assert.strictEqual(amt(s.pay, "base"), 240000);       /* 12,000÷7×140 */
  assert.strictEqual(amt(s.pay, "zangyo"), 21429);      /* 1,714.2857×1.25×10＝21,428.57 */
  assert.strictEqual(amt(s.pay, "kyujitsu"), 16200);    /* 1,714.2857×1.35×7 */
  assert.strictEqual(s.gross, 277629);
  assert.strictEqual(amt(s.ded, "s_kenpo"), 13972);     /* 280,000×9.98%÷2 */
  assert.strictEqual(amt(s.ded, "s_kaigo"), 2268);      /* 280,000×11.60%÷2＝16,240 −13,972 */
  assert.strictEqual(amt(s.ded, "s_kosei"), 25620);
  assert.strictEqual(amt(s.ded, "s_kodomo"), 322);
  assert.strictEqual(amt(s.ded, "s_koyo"), 1666);       /* 277,629×6/1000＝1,665.77 */
  assert.strictEqual(s.taxBase, 233781);
  assert.strictEqual(amt(s.ded, "s_tax"), 3760);        /* B＝73,645 ×5.105%＝3,759.6 */
  assert.strictEqual(amt(s.ded, "s_jumin"), 9800);
  assert.strictEqual(s.net, 220221);
  assert.strictEqual(s.payDate, "2027-02-15");
});
t("月給23万円：欠勤1日と遅刻1時間を引く。通勤手当は税金がかからないが、雇用保険には入る", () => {
  const e = empBase({ payType: "monthly", base: 230000, fixed: { tsukin: 8000 }, shaho: { on: false } });
  const att = KQ.emptyAtt("テスト"); att.wdNet = 130; att.absentDays = 1; att.late = 1; att.offMap = { "欠勤": 1 };
  const s = KQ.calcPay(e, att, { settings: S, ym: "2027-01", manual: {} });
  const amt = (list, id) => (list.find(l => l.id === id) || { amount: 0 }).amount;
  assert.strictEqual(amt(s.pay, "base"), 230000);
  assert.strictEqual(amt(s.pay, "kekkin"), -10824);     /* 230,000÷21.25＝10,823.53 */
  assert.strictEqual(amt(s.pay, "chikoku"), -1546);     /* 230,000÷148.75＝1,546.22 */
  assert.strictEqual(s.gross, 230000 - 10824 - 1546 + 8000);
  assert.strictEqual(s.nontax, 8000);
  assert.strictEqual(amt(s.ded, "s_koyo"), KQ.koyo(s.gross, "2027-01", S));
  assert.strictEqual(s.taxBase, s.taxable - amt(s.ded, "s_koyo"));
});
t("手修正金額が使われ、「自動の金額」も残る。所得税も手で直せる", () => {
  const e = empBase();
  const att = KQ.emptyAtt("テスト"); att.wdNet = 140;
  const s = KQ.calcPay(e, att, { settings: S, ym: "2027-01", manual: { items: { sonota: 5000, base: 250000 }, tax: 1234 } });
  const b = s.pay.find(l => l.id === "base");
  assert.deepStrictEqual([b.amount, b.auto, b.edited], [250000, 240000, true]);
  assert.strictEqual(s.pay.find(l => l.id === "sonota").amount, 5000);
  assert.strictEqual(s.tax, 1234);
  assert.strictEqual(s.gross, 255000);
});
t("残業が60時間を超えた分は、さらに25％。45時間を超えたら知らせる", () => {
  const e = empBase({ base: 14000 });   /* 1時間 2,000円 */
  const att = KQ.emptyAtt("テスト"); att.wdNet = 140; att.kinds = { "現場残業": 62, "早出": 2 };
  const s = KQ.calcPay(e, att, { settings: S, ym: "2027-01", manual: {} });
  assert.strictEqual(s.pay.find(l => l.id === "zangyo60").amount, 2000);   /* 2,000×0.25×4時間 */
  assert.ok(s.warn.some(w => w.indexOf("残業が") === 0));
});
t("有給：日給の人は 日給×日数 がつく。手で入れた日数が先", () => {
  const e = empBase();
  const att = KQ.emptyAtt("テスト"); att.wdNet = 133; att.paidDays = 1;
  assert.strictEqual(KQ.calcPay(e, att, { settings: S, ym: "2027-01", manual: {} }).pay.find(l => l.id === "yukyu").amount, 12000);
  assert.strictEqual(KQ.calcPay(e, att, { settings: S, ym: "2027-01", manual: { yukyu: 2 } }).pay.find(l => l.id === "yukyu").amount, 24000);
});
t("6月に支払う分だけ、6月用の住民税を使う（5月に働いた分）", () => {
  const e = empBase({ jumin: 9800, juminJune: 10300 });
  const att = KQ.emptyAtt("テスト"); att.wdNet = 140;
  const j = (ym) => KQ.calcPay(e, att, { settings: S, ym: ym, manual: {} }).ded.find(l => l.id === "s_jumin").amount;
  assert.deepStrictEqual([j("2027-04"), j("2027-05"), j("2027-06")], [9800, 10300, 9800]);
});
t("金額はすべて整数（1円未満が出ない）", () => {
  const db = SAMPLE.build();
  ["2026-12", "2027-01"].forEach(ym => KQ.calcMonth(db, ym, db.months[ym]).people.forEach(p => {
    p.slip.pay.concat(p.slip.ded).forEach(l => assert.ok(Number.isInteger(l.amount), p.emp.name + " " + l.name + " " + l.amount));
    assert.ok(Number.isInteger(p.slip.net));
    assert.strictEqual(p.slip.gross - p.slip.dedTotal, p.slip.net);
  }));
});
t("サンプルの月：社員8人が出て、協力会社の「田中」は「登録のない名前」に入る", () => {
  const db = SAMPLE.build(), M = KQ.calcMonth(db, "2027-01", db.months["2027-01"]);
  assert.strictEqual(M.people.length, 8);
  assert.deepStrictEqual(M.unmatched.map(u => u.n), ["田中"]);
});
t("CSV：カンマや改行が入っても形がくずれない。先頭にExcel用の印（BOM）", () => {
  const csv = KQ.toCsv([["a", "b,c"], ['d"e', "f\ng"]]);
  assert.strictEqual(csv, '\uFEFFa,"b,c"\r\n"d""e","f\ng"\r\n');
});

/* ---------------- 日報アプリ（kanri.html）と同じ数になるか ---------------- */
const kanriPath = process.argv[2];
if (kanriPath && fs.existsSync(kanriPath)) {
  console.log("■ 日報の管理画面（kanri.html）と、時間のまとめが同じになるか");
  const src = fs.readFileSync(kanriPath, "utf8");
  function fnSrc(name){
    const i = src.indexOf("function " + name + "(");
    if (i < 0) throw new Error("kanri.html に " + name + " がありません");
    let depth = 0, j = src.indexOf("{", i);
    for (; j < src.length; j++) { if (src[j] === "{") depth++; else if (src[j] === "}") { depth--; if (depth === 0) break; } }
    return src.slice(i, j + 1);
  }
  function constSrc(name){
    const m = new RegExp("^const " + name + "\\s*=.*$", "m").exec(src);
    if (!m) throw new Error("kanri.html に " + name + " がありません");
    return m[0];
  }
  const consts = ["MAIN_KINDS","MORE_KINDS","ALL_KINDS","OT_KINDS","PAPER_KINDS","WORK_KINDS","OT2_KINDS","ALLOW_BORDER","JP_HOL_CACHE"].map(constSrc).join("\n");
  const fns = ["r1","totalOf","netOf","rowsOf","isKana","byLen","kubunGroup","workerOf","workNetOf","leadUnit","leadAgg",
    "ksList","isKsRow","ksAgg","jpHolidays","redDayOf","aggPeople"].map(fnSrc).join("\n");
  const db = SAMPLE.build();
  const run = (ym) => {
    const ctx = { result: null };
    vm.createContext(ctx);
    vm.runInContext('const YAKUIN = ["青木"];\n' + consts + "\nlet ALLDATA = " + JSON.stringify({ [ym]: { rows: db.months[ym].nippo.rows } }) +
      ', WORKERS = [], curMonth = "' + ym + '";\n' + fns + "\nresult = aggPeople();", ctx);
    return ctx.result;
  };
  ["2026-12", "2027-01"].forEach(ym => {
    t(ym + "：全員の時間・日数・回数が、日報の管理画面と同じ" + (ym === "2026-12" ? "（職長手当も）" : "（職長手当は日報側がまだ4時間のさかい目なので、比べない）"), () => {
      const theirs = run(ym), mine = KQ.aggregate(db.months[ym].nippo.rows, db.settings);
      assert.ok(theirs.length >= 9);
      theirs.forEach(p => {
        const m = mine[p.n];
        assert.ok(m, p.n + " がいない");
        KQ.PAPER_KINDS.forEach(k => assert.strictEqual(KQ.r1(m.kinds[k] || 0), KQ.r1(p.kinds[k] || 0), p.n + " " + k));
        assert.strictEqual(m.days, p.days, p.n + " 出勤日数");
        assert.strictEqual(m.tripD, p.tripD, p.n + " 出張");
        assert.strictEqual(m.nightD, p.nightD, p.n + " 夜勤");
        assert.strictEqual(m.redD, p.redD, p.n + " 休日回数");
        assert.strictEqual(KQ.r1(m.total), KQ.r1(p.total), p.n + " 合計");
        assert.deepStrictEqual(Object.assign({}, m.offMap), Object.assign({}, p.offMap), p.n + " 休み");
        assert.strictEqual(m.kanN, p.kanN, p.n + " 監督");
        assert.strictEqual(m.shikiN, p.shikiN, p.n + " 指揮者");
        if (ym === "2026-12") assert.strictEqual(m.allow, p.allow, p.n + " 職長手当");
      });
    });
  });
} else {
  console.log("（日報の管理画面との照らし合わせは、kanri.html の場所を渡すと動きます）");
}

console.log("\n結果：○ " + pass + "　× " + fail);
process.exit(fail ? 1 : 0);
