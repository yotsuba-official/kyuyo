/* 会社の決まりファイル・一律の金額・現場ごとの特別な手当のテスト。  node test/company.test.js
   ここの金額と名前は、作りもの。本物の決まりは、この箱（公開）には置かない */
"use strict";
const KQ = require("../calc.js");
let ok = 0, ng = 0;
const eq = (n, a, b) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x === y) { ok++; console.log("○ " + n); } else { ng++; console.log("× " + n + "\n   アプリ " + x + "\n   正しい " + y); } };
const FILE = { kind: "kyuyo-company", name: "見本の決まり", items: { zangyo: { flat: 1000, flatTrip: 1100 }, kyujitsu: { on: false }, kyukai: { unit: 300 }, ido: { flat: 500 }, toppatsu: { mult: 0 }, shokucho: { unit: 10 }, kantoku: { unit: 600 }, shikisha: { unit: 400 }, shutcho: { unit: 700 } },
  rules: { monthDays: 20, monthHours: 140, lateBase: "base", special: [{ kind: "kan", where: "山の現場", who: "一郎", unit: 900, others: "none" }, { kind: "lead", where: "船", who: "二郎", unit: 80, others: "std" }] }, payType: "monthly" };
const P = KQ.companyPlan(KQ.defaultSettings(), { a: { payType: "daily", base: 0 }, b: { payType: "daily", base: 9 } }, FILE), S = P.S;
const row = (d, n, h, o) => Object.assign({ d, n, k: "自社", kubun: "現場", j: "工事", h }, o), W = { "平日現場": 8 };
const slip = (rows, n, e) => KQ.calcPay(Object.assign(KQ.newEmployee("e"), { name: n, base: 280000, dep: 0, shaho: { on: false }, koyo: false }, e), KQ.aggregate(rows, S)[n], { settings: S, ym: "2026-12", manual: {} });
const amt = (s, id) => { const l = s.pay.find(x => x.id === id); return l ? l.amount : 0; };
eq("ファイル：変わる所の一覧と、給与形態を変える人（金額が未入力の日給の人だけ）", [P.ok, P.list.length, P.emps], [true, 14, ["a"]]);
eq("ファイル：もう一度読むと、変わる所は無い。ちがうファイルは読まない", [KQ.companyPlan(S, {}, FILE).list.length, KQ.companyPlan(S, {}, { settings: 1 }).ok], [0, false]);
let s = slip([row("2026-12-01", "あ", { "平日現場": 8, "現場残業": 2 }), row("2026-12-02", "あ", { "平日現場": 8, "現場残業": 3 }, { s: 1 }), row("2026-12-03", "あ", { "移動行き": 4 }, { s: 1 }), row("2026-12-06", "あ", { "休日現場": 9 })], "あ");
eq("一律：2時間 × 1,000 ＋ 出張 3時間 × 1,100 ＝ 5,300円。移動 4 × 500。出張は、移動だけの日を除いて1日。日曜は1回の金額だけ", ["zangyo", "ido", "shutcho", "kyukai", "kyujitsu"].map(i => amt(s, i)), [5300, 2000, 700, 300, 0]);
eq("遅刻：基本給だけ ÷ 140時間（手当は入れない）", amt(slip([row("2026-12-01", "あ", W, { late: 1 })], "あ", { fixed: { yakushoku: 14000 } }), "chikoku"), -2000);
let r = [row("2026-12-01", "一郎", W, { kubun: "山の現場", kan: "三郎", shiki: ["一郎", "四郎"] }), row("2026-12-02", "一郎", W, { kubun: "JFE", kan: "一郎" }), row("2026-12-01", "三郎", W, { kubun: "山の現場", kan: "三郎", shiki: ["一郎", "四郎"] }), row("2026-12-01", "四郎", W, { kubun: "山の現場", kan: "三郎", shiki: ["一郎", "四郎"] })];
eq("特別な手当（監督・指揮者）：決まった人は 900 ＋ ほかの現場 600。ほかの人には付かない", [amt(slip(r, "一郎"), "kantoku"), amt(slip(r, "一郎"), "shikisha"), amt(slip(r, "三郎"), "kantoku"), amt(slip(r, "四郎"), "shikisha")], [1500, 0, 0, 0]);
r = ["二郎", "あ"].map(n => row("2026-12-01", n, W, { f: "二郎", j: "大きな船" })).concat(["二郎", "あ"].map(n => row("2026-12-02", n, W, { f: "二郎" })), [row("2026-12-03", "あ", W, { f: "あ", j: "大きな船" })]);
eq("特別な手当（職長）：決まった人は 1日 80 ＋ ほかの工事 2人 × 10。ほかの人は、ふつうに人数で", [amt(slip(r, "二郎"), "shokucho"), amt(slip(r, "あ"), "shokucho")], [100, 10]);
eq("日報の管理画面と同じ数（allow）は変わらない", KQ.aggregate(r, S)["二郎"].allow, 4);
s = slip([row("2026-12-01", "あ", { "平日現場": 8, "突発": 1, "現場残業": 1 })], "あ");
eq("金額の決まりが無い時間は、0円にして知らせる。一律が法律のめやす（280,000 ÷ 160 × 1.25 ＝ 2,188円）を下回ると low に入る", [amt(s, "toppatsu"), s.warn.some(w => /突発手当：1時間/.test(w)), s.low.map(x => x.need)], [0, true, [2188]]);
eq("短い平日：遅刻・移動・2つの現場の日は出さない", KQ.aggregate([row("2026-12-01", "あ", { "平日現場": 4 }), row("2026-12-02", "あ", { "平日現場": 4 }, { late: 4 }), row("2026-12-03", "あ", { "平日現場": 4, "移動行き": 4 }), row("2026-12-04", "あ", { "平日現場": 3 }), row("2026-12-04", "あ", { "平日工場": 5 })], S)["あ"].short, [{ d: "2026-12-01", h: 4 }]);
console.log("\n結果：○ " + ok + "　× " + ng);
process.exit(ng ? 1 : 0);
