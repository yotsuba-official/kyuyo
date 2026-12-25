/* 帳票・賞与・Excel のテスト。  node test/report.test.js */
"use strict";
const assert = require("assert");
const KQ = require("../calc.js"), R = require("../report.js"), X = require("../xlsx.js"), SAMPLE = require("../sample.js");
let pass = 0, fail = 0;
function t(name, fn){
  try { fn(); pass++; console.log("  ○ " + name); }
  catch (e) { fail++; console.log("  × " + name + "\n      " + String(e.message).split("\n").join("\n      ")); }
}
const S = KQ.defaultSettings();
const emp = (o) => Object.assign(KQ.newEmployee("x"), { name: "テスト", nippoName: "テスト", birth: "1990-06-15", payType: "daily", base: 12000, dep: 1,
  shaho: { on: true, kenpoStd: 300000, koseiStd: 300000 } }, o || {});

console.log("■ 賞与");
t("賞与の率の表：どの扶養の列も、20個のさかい目が小さい順。扶養が増えると、さかい目は下がらない", () => {
  const T = KQ.BONUS_TAX[2027];
  assert.strictEqual(T.rates.length, 21);
  assert.strictEqual(T.kou.length, 8);
  T.kou.forEach((col, d) => { assert.strictEqual(col.length, 20); for (let i = 1; i < col.length; i++) assert.ok(col[i] >= col[i - 1], d + "人 " + i); });
  for (let i = 0; i < 20; i++) for (let d = 1; d < 8; d++) assert.ok(T.kou[d][i] >= T.kou[d - 1][i], "段 " + i + " 扶養 " + d);
});
t("国税庁の表のマスと同じ率になる（5か所＋乙）", () => {
  /* 20.420％・3人＝653〜753／32.672％・6人＝1,108〜1,467／16.336％・0人＝436〜520／6.126％・5人＝415〜460／38.798％・1人＝1,526〜2,645 */
  const r = (prev, dep, type) => KQ.bonusRate(prev, dep, type || "kou", 2027);
  assert.deepStrictEqual([r(653000, 3), r(752999, 3), r(753000, 3)], [20420, 20420, 22462]);
  assert.deepStrictEqual([r(1107999, 6), r(1108000, 6), r(1466999, 6)], [30630, 32672, 32672]);
  assert.deepStrictEqual([r(435999, 0), r(436000, 0), r(519999, 0), r(520000, 0)], [14294, 16336, 16336, 18378]);
  assert.deepStrictEqual([r(415000, 5), r(459999, 5)], [6126, 6126]);
  assert.deepStrictEqual([r(1526000, 1), r(2644999, 1)], [38798, 38798]);
  assert.deepStrictEqual([r(86999, 0), r(87000, 0), r(5000000, 0), r(400000, 9)], [0, 2042, 45945, r(400000, 7)]);
  assert.deepStrictEqual([r(223999, 0, "otsu"), r(224000, 0, "otsu"), r(296000, 0, "otsu"), r(528000, 0, "otsu"), r(1118000, 0, "otsu")], [10210, 20420, 30630, 38798, 45945]);
});
t("手計算：賞与50万円・扶養1人・前の月25万円 → 保険 74,275円／所得税 8,693円／手取り 417,032円", () => {
  /* 健保 500,000×9.98%÷2＝24,950／厚年 45,750／支援金 575／雇用 3,000 → 425,725 × 2.042% ＝ 8,693.3 */
  const b = KQ.calcBonus(emp(), 500000, { settings: S, payDate: "2027-07-10", prev: 250000 });
  const a = (id) => (b.ded.find(l => l.id === id) || { amount: 0 }).amount;
  assert.deepStrictEqual([a("s_kenpo"), a("s_kaigo"), a("s_kosei"), a("s_kodomo"), a("s_koyo"), a("s_tax")], [24950, 0, 45750, 575, 3000, 8693]);
  assert.strictEqual(b.net, 417032);
});
t("1,000円未満は切り捨ててから保険を計算。雇用保険は切り捨てない金額で", () => {
  const b = KQ.calcBonus(emp(), 300999, { settings: S, payDate: "2027-07-10", prev: 250000 });
  assert.strictEqual(b.std, 300000);
  assert.strictEqual(b.ded.find(l => l.id === "s_kenpo").amount, 14970);
  assert.strictEqual(b.ded.find(l => l.id === "s_koyo").amount, KQ.koyo(300999, "2027-07", S));
});
t("厚生年金は1回150万円まで。超えたら知らせる", () => {
  const b = KQ.calcBonus(emp(), 2000000, { settings: S, payDate: "2027-07-10", prev: 600000 });
  assert.strictEqual(b.ded.find(l => l.id === "s_kosei").amount, 137250);   /* 1,500,000×18.3%÷2 */
  assert.strictEqual(b.ded.find(l => l.id === "s_kenpo").amount, 99800);    /* 2,000,000×9.98%÷2 */
  assert.ok(b.warn.some(w => w.indexOf("150万円") >= 0));
});
t("前の月の給与がない時は、月の計算（÷6 → ×6）で出して、知らせる。所得税は手で直せる", () => {
  const b = KQ.calcBonus(emp(), 300000, { settings: S, payDate: "2027-07-10", prev: null });
  const base = b.taxBase;
  assert.strictEqual(b.tax, KQ.incomeTaxKou(base / 6, 1, 2027) * 6);
  assert.ok(b.warn.length >= 1);
  assert.strictEqual(KQ.calcBonus(emp(), 300000, { settings: S, payDate: "2027-07-10", prev: null, manual: { tax: 5000 } }).tax, 5000);
});
t("賞与が前の月の給与の10倍を超えたら、月の計算で出す", () => {
  const b = KQ.calcBonus(emp({ shaho: { on: false }, koyo: false }), 1500000, { settings: S, payDate: "2027-07-10", prev: 120000 });
  assert.strictEqual(b.tax, (KQ.incomeTaxKou(120000 + 1500000 / 6, 1, 2027) - KQ.incomeTaxKou(120000, 1, 2027)) * 6);
});
t("賞与0円の人は、何も引かない", () => {
  const b = KQ.calcBonus(emp(), 0, { settings: S, payDate: "2027-07-10", prev: 250000 });
  assert.deepStrictEqual([b.gross, b.dedTotal, b.net, b.ded.length], [0, 0, 0, 0]);
});

console.log("■ 最低賃金・金種");
t("最低賃金：2026年11月1日から1,093円。日給7,000円（÷7＝1,000円）の人は知らされる。日給12,000円は知らされない", () => {
  assert.strictEqual(KQ.minWage("2026-10-31", S), 0);
  assert.strictEqual(KQ.minWage("2026-11-01", S), 1093);
  const att = KQ.emptyAtt("テスト"); att.wdNet = 140;
  const low = KQ.calcPay(emp({ base: 7000 }), att, { settings: S, ym: "2027-01", manual: {} });
  assert.ok(low.warn.some(w => w.indexOf("最低賃金") >= 0));
  const ok = KQ.calcPay(emp({ base: 12000 }), att, { settings: S, ym: "2027-01", manual: {} });
  assert.ok(!ok.warn.some(w => w.indexOf("最低賃金") >= 0));
});
t("金種：187,090円 ＝ 1万×18・5千×1・千×2・50×1・10×4。枚数×金額の合計が元の金額に戻る", () => {
  assert.deepStrictEqual(KQ.kinshu(187090), [18, 1, 2, 0, 0, 1, 4, 0, 0]);
  [0, 1, 9999, 123456, 401577].forEach(n => assert.strictEqual(KQ.kinshu(n).reduce((a, c, i) => a + c * KQ.KINSHU[i], 0), n));
});

console.log("■ 年間集計・賃金台帳");
const db = SAMPLE.build();
const L = R.yearLedger(db, 2027);
t("支払日が2027年になるのは、2026年12月〜2027年11月に働いた分の12か月", () => {
  assert.deepStrictEqual(L.months.map(c => c.ym), ["2026-12", "2027-01", "2027-02", "2027-03", "2027-04", "2027-05", "2027-06", "2027-07", "2027-08", "2027-09", "2027-10", "2027-11"]);
  assert.strictEqual(L.months.filter(c => c.has).length, 2);
});
t("1年の合計は、月ごとの明細と賞与を足した数と同じ（全員）", () => {
  assert.strictEqual(L.people.length, 8);
  L.people.forEach(P => {
    const slips = Object.values(P.cells).concat(P.bonus.map(b => b.slip));
    assert.strictEqual(P.sum.gross, slips.reduce((a, s) => a + s.gross, 0), P.emp.name);
    assert.strictEqual(P.sum.net, slips.reduce((a, s) => a + s.net, 0), P.emp.name);
    assert.strictEqual(P.sum.tax, slips.reduce((a, s) => a + s.tax, 0), P.emp.name);
    assert.strictEqual(P.sum.gross - P.sum.ded, P.sum.net, P.emp.name);
  });
});
t("賃金台帳：列は「12月分・1月分・賞与」、合計の列は行の足し算。支給合計 − 控除合計 ＝ 差引支給額", () => {
  const P = L.people.find(p => p.emp.name === "石田"), T = R.ledgerTable(L, P);
  assert.deepStrictEqual(T.cols.map(c => c.label), ["12月分", "1月分", "決算賞与（サンプル）"]);
  const row = (label) => T.rows.find(r => r.label === label);
  assert.strictEqual(row("支給合計").total, P.sum.gross);
  assert.strictEqual(row("支給合計").total - row("控除合計").total, row("差引支給額").total);
  assert.strictEqual(row("所得税").total, P.sum.tax);
  assert.ok(row("出勤日数").total >= 40);
});
t("賞与の「前の月の給与」は、前の月に支払った給与（保険を引いた後）から自動で入る", () => {
  const b = db.bonuses.b_sample, run = R.bonusRun(db, b), p = run.people.find(x => x.emp.name === "石田");
  const dec = KQ.calcMonth(db, "2026-12", db.months["2026-12"]).people.find(x => x.emp.name === "石田").slip;
  assert.strictEqual(p.prevAuto, dec.taxBase);     /* 2月25日払い → 前の月＝1月15日払い＝12月に働いた分 */
  assert.strictEqual(p.slip.prev, dec.taxBase);
  assert.strictEqual(p.slip.tax, Math.floor(p.slip.taxBase * KQ.bonusRate(dec.taxBase, 1, "kou", 2027) / 100000));
});
t("納める税金と保険：月ごとの所得税の合計が、全員の明細の足し算と同じ。住民税は市町村ごとに分かれる", () => {
  const c = L.months.find(x => x.ym === "2027-01"), M = KQ.calcMonth(db, "2027-01", db.months["2027-01"]);
  assert.strictEqual(c.sum.tax, M.people.reduce((a, p) => a + p.slip.tax, 0));
  assert.strictEqual(Object.values(c.city).reduce((a, v) => a + v, 0), c.sum.jumin);
  assert.ok(Object.keys(c.city).length >= 3);
});
t("締めた月は、締めた時の明細を使う（あとで日給を変えても、1年の合計は変わらない）", () => {
  const d2 = SAMPLE.build(), M = KQ.calcMonth(d2, "2026-12", d2.months["2026-12"]);
  d2.months["2026-12"].status = "closed";
  d2.months["2026-12"].final = { at: 1, by: "t", people: M.people.map(p => ({ emp: JSON.parse(JSON.stringify(p.emp)), slip: JSON.parse(JSON.stringify(p.slip)) })) };
  const before = R.yearLedger(d2, 2027).people.find(p => p.emp.name === "石田").cells["2026-12"].gross;
  d2.employees.e2.base = 99999;
  const L2 = R.yearLedger(d2, 2027).people.find(p => p.emp.name === "石田");
  assert.strictEqual(L2.cells["2026-12"].gross, before);
  assert.notStrictEqual(L2.cells["2027-01"].gross, R.yearLedger(SAMPLE.build(), 2027).people.find(p => p.emp.name === "石田").cells["2027-01"].gross);
});

console.log("■ 残業チェック（36協定）");
function otDb(hours){   /* hours＝月ごとの残業時間。1人だけの会社を作る */
  const d = { settings: KQ.defaultSettings(), employees: { e1: emp({ id: "e1" }) }, months: {} };
  hours.forEach((h, i) => {
    const ym = KQ.ymAdd("2027-04", i), ot = Array.isArray(h) ? h[0] : h, hd = Array.isArray(h) ? h[1] : 0;
    d.months[ym] = { nippo: { rows: [{ d: ym + "-10", n: "テスト", f: "テスト", h: { "平日現場": 7, "現場残業": ot, "休日現場": hd } }] } };
  });
  return d;
}
const months = R.otYearMonths(2027, 4);
t("1年は、36協定の始まりの月から12か月（4月始まり → 2027年4月〜2028年3月）", () => {
  assert.deepStrictEqual([months[0], months[11], months.length], ["2027-04", "2028-03", 12]);
});
t("45時間を超えた月が2回 → 知らせる。年360時間超 → 知らせる。どちらも「止まる」ではない", () => {
  const p = R.otWatch(otDb([46, 50, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30]), months).people[0];
  assert.deepStrictEqual([p.over, p.sum], [2, 396]);
  assert.ok(p.flags.some(f => f.text.indexOf("45時間を超えた月が2回") === 0) && p.flags.some(f => f.text.indexOf("年360時間") >= 0));
  assert.ok(p.flags.every(f => f.level === "warn"));
});
t("45時間超が7回 → 年6回までを超えて「止まる」。年720時間超 → 「止まる」", () => {
  const p = R.otWatch(otDb([70, 70, 70, 70, 70, 70, 70, 60, 60, 60, 60, 60]), months).people[0];
  assert.ok(p.flags.some(f => f.level === "stop" && f.text.indexOf("年6回まで") >= 0));
  assert.ok(p.flags.some(f => f.level === "stop" && f.text.indexOf("年720時間") >= 0));
});
t("残業＋休日が月100時間以上 → 「止まる」。2か月の平均が80時間超 → 「止まる」", () => {
  const a = R.otWatch(otDb([[80, 20], 10, 10]), months).people[0];
  assert.ok(a.flags.some(f => f.level === "stop" && f.text.indexOf("月100時間以上") >= 0));
  const b = R.otWatch(otDb([[70, 15], [70, 10], 10]), months).people[0];   /* (85＋80)÷2＝82.5 */
  assert.ok(b.flags.some(f => f.level === "stop" && f.text.indexOf("平均が80時間") >= 0));
  const c = R.otWatch(otDb([20, 30, 40, 44]), months).people[0];
  assert.strictEqual(c.flags.length, 0);
});

console.log("■ 出勤簿");
t("出勤簿：月の日数ぶんの行。合計が、時間のまとめと同じ", () => {
  const M = KQ.calcMonth(db, "2027-01", db.months["2027-01"]);
  M.people.forEach(p => {
    const bk = R.attBook(p.att, "2027-01");
    assert.strictEqual(bk.days.length, 31);
    assert.strictEqual(KQ.r1(bk.total.wd), KQ.r1(p.att.wd), p.emp.name + " 平日");
    assert.strictEqual(KQ.r1(bk.total.ot), KQ.r1(p.att.ot), p.emp.name + " 残業");
    assert.strictEqual(KQ.r1(bk.total.hd), KQ.r1(p.att.hd), p.emp.name + " 休日");
    assert.strictEqual(bk.total.days, p.att.days, p.emp.name + " 出勤");
    assert.strictEqual(bk.total.off, p.att.offDays, p.emp.name + " 休み");
  });
  const bk = R.attBook(M.people[1].att, "2027-01");
  assert.strictEqual(bk.days[0].red, "元日");
  assert.strictEqual(bk.days[10].red, "成人の日");
});

console.log("■ Excel");
t("すべてを1つのファイルに：月の5枚＋年の4枚＋賞与＋残業＋社員＋設定。中の数字が計算と同じ", () => {
  const M = KQ.calcMonth(db, "2027-01", db.months["2027-01"]);
  const W = R.otWatch(db, R.otYearMonths(2026, 4));
  const sheets = R.allSheets(db, "2027-01", M, L, W);
  assert.deepStrictEqual(sheets.map(s => s.name), ["1月_給与一覧", "1月_時間一覧", "1月_明細（計算の内訳）", "1月_出勤簿（1日ずつ）", "1月_手取りの一覧（金種）",
    "2027年 年間合計", "賃金台帳", "納付（税・社会保険料）", "賞与", "残業（36協定）", "社員", "設定"]);
  const pay = sheets[0].rows, last = pay[pay.length - 1], netCol = pay[0].indexOf("差引支給額");
  assert.strictEqual(last[netCol].v, M.people.reduce((a, p) => a + p.slip.net, 0));
  const bytes = X.build(sheets);
  assert.ok(bytes instanceof Uint8Array && bytes.length > 5000);
  assert.deepStrictEqual([bytes[0], bytes[1], bytes[2], bytes[3]], [0x50, 0x4B, 0x03, 0x04]);     /* ZIP の先頭の印 */
  const text = Buffer.from(bytes).toString("utf8");
  assert.ok(text.indexOf('<sheet name="1月_給与一覧"') > 0 && text.indexOf('<sheet name="賃金台帳"') > 0);
  assert.ok(text.indexOf("差引支給額") > 0);
  require("fs").writeFileSync("/tmp/kq_test.xlsx", Buffer.from(bytes));
});
t("シートの名前：31字まで・使えない字を直す・同じ名前に番号。文字の & < > がこわれない", () => {
  const bytes = X.build([{ name: "a/b:c?d*e[f]", rows: [["A&B<C>", 1.5, 1234]] }, { name: "x".repeat(40), rows: [[1]] }, { name: "x".repeat(40), rows: [[2]] }]);
  const text = Buffer.from(bytes).toString("utf8");
  assert.ok(text.indexOf('name="a・b・c・d・e・f・"') > 0);
  assert.ok(text.indexOf("A&amp;B&lt;C&gt;") > 0);
  assert.ok(text.indexOf('name="' + "x".repeat(28) + '(2)"') > 0);
});

console.log("\n結果：○ " + pass + "　× " + fail);
process.exit(fail ? 1 : 0);
