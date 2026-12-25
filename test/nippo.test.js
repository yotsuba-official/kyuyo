/* 日報アプリとのつながりのテスト。node test/nippo.test.js
   取り込んだ写し（給与アプリの中）と、今の日報をくらべる所。数字の計算は calc.test.js が見ている。 */
var KQ = require("../calc.js"), SAMPLE = require("../sample.js");
var ok = 0, ng = 0;
function eq(name, got, want){ var a = JSON.stringify(got), b = JSON.stringify(want); if (a === b) { ok++; console.log("○ " + name); } else { ng++; console.log("× " + name + "\n   出た：" + String(a).slice(0, 400) + "\n   正しい：" + String(b).slice(0, 400)); } }
function yes(name, cond){ eq(name, !!cond, true); }
function clone(v){ return JSON.parse(JSON.stringify(v)); }

var S = SAMPLE.settings(), YM = "2027-01";
var E0 = SAMPLE.employees(), EMPS = (Array.isArray(E0) ? E0 : Object.keys(E0).map(function(k){ return E0[k]; })).map(function(e){ return e.nippoName || e.name; });
var RAW = SAMPLE.nippoRows(YM, S), OLD = KQ.monthRows(RAW, YM);

console.log("■ 写しの形");
yes("サンプルの日報がある（空の比べ合いではない）", OLD.length > 100 && EMPS.length >= 5);
eq("写しに残すのは、決めた項目だけ（余分な項目・空・0 は残さない）",
  KQ.slimRow({ d: "2027-01-05", n: "山田", h: { "平日工場": 8 }, off: 0, late: 0, s: false, j: "", by: "送った人", at: 123, batch: "x" }),
  { d: "2027-01-05", n: "山田", h: { "平日工場": 8 } });
eq("その月の行だけを取り出す（前の月・次の月・こわれた行は入れない）",
  KQ.monthRows([{ d: "2026-12-31", n: "a" }, { d: "2027-01-01", n: "b" }, null, { n: "日付なし" }, { d: "2027-02-01", n: "c" }], YM).map(function(r){ return r.n; }), ["b"]);

console.log("■ 同じ日報なら「一致」");
var same = KQ.nippoDiff(OLD, KQ.monthRows(clone(RAW), YM), S, EMPS);
eq("同じ中身なら、一致（差 0件）", [same.same, same.add, same.del, same.affected], [true, 0, 0, []]);
var shuffled = clone(OLD).reverse().map(function(r){ var o = {}; Object.keys(r).reverse().forEach(function(k){ o[k] = r[k]; }); return o; });
eq("行の順番・項目の順番がちがっても、一致", KQ.nippoDiff(OLD, shuffled, S, EMPS).same, true);
/* Firebase は、空の入れ物を消す。並びを {0:…,1:…} の形で返すこともある */
var fb = clone(OLD).map(function(r){ var o = clone(r); o.empty = {}; o.none = null; return o; });
eq("空の入れ物・null が付いていても、一致", KQ.nippoDiff(OLD, fb, S, EMPS).same, true);
eq("並びと、数字のキーの入れ物は、同じものとして見る", KQ.nippoDiff([{ d: "2027-01-05", n: "a", s: ["x", "y"] }], [{ d: "2027-01-05", n: "a", s: { 0: "x", 1: "y" } }], S, ["a"]).same, true);

console.log("■ 日報が直された時");
var i0 = OLD.findIndex(function(r){ return EMPS.indexOf(r.n) >= 0 && !r.off && r.h && (r.h["平日工場"] || r.h["平日現場"]); });
yes("直す行が見つかる", i0 >= 0);
var who = OLD[i0].n;
var edited = clone(OLD); edited[i0].h["工場残業"] = (edited[i0].h["工場残業"] || 0) + 2;
var d1 = KQ.nippoDiff(OLD, edited, S, EMPS);
eq("1人の残業を2時間足すと、差あり（直した後1件・直す前1件）。その人だけが「勤怠が変わる社員」", [d1.same, d1.add, d1.del, d1.names, d1.affected], [false, 1, 1, [who], [who]]);
var A0 = KQ.aggregate(OLD, S)[who], A1 = KQ.aggregate(edited, S)[who];
eq("その人の残業の合計が、ちょうど2時間ふえている", KQ.r1(A1.ot - A0.ot), 2);

var added = clone(OLD); added.push({ d: YM + "-20", n: "協力会社の新しい人", k: "外注協力", h: { "平日現場": 8 }, f: "" });
var d2 = KQ.nippoDiff(OLD, added, S, EMPS);
eq("協力会社の人の行が足されただけなら、差ありだが、社員の勤怠は変わらない", [d2.same, d2.add, d2.del, d2.affected], [false, 1, 0, []]);

var removed = clone(OLD); removed.splice(i0, 1);
var d3 = KQ.nippoDiff(OLD, removed, S, EMPS);
eq("社員の行が1つ消されると、その人が「勤怠が変わる社員」に出る", [d3.same, d3.add, d3.del, d3.affected], [false, 0, 1, [who]]);

/* 職長手当：班の人（社員ではない人）の行が変わると、職長（社員）の手当が変わる */
var lead = OLD.filter(function(r){ return r.f && EMPS.indexOf(r.f) >= 0 && !r.off; })[0];
yes("職長つきの行がある", !!lead);
var team = clone(OLD); team.push({ d: lead.d, n: "班に足した協力会社の人", k: "外注協力", f: lead.f, h: { "平日現場": 8 } });
var d4 = KQ.nippoDiff(OLD, team, S, EMPS);
var L0 = KQ.aggregate(OLD, S)[lead.f].allow, L1 = KQ.aggregate(team, S)[lead.f].allow;
eq("班に1人足すと、職長の手当の数が変わる。行が変わっていない職長も「勤怠が変わる社員」に出る", [L1 > L0, d4.affected.indexOf(lead.f) >= 0, d4.names.indexOf(lead.f) >= 0], [true, true, false]);

eq("社員の名前を渡さない時は、行の差だけを返す", KQ.nippoDiff(OLD, edited, S).affected, []);
eq("写しが空でも、落ちない", [KQ.nippoDiff([], [], S, EMPS).same, KQ.nippoDiff(null, OLD.slice(0, 3), S, EMPS).add], [true, 3]);

console.log("■ 日報の名簿とのくらべ方");
var W = [{ key: "w001", name: "田中", kubun: "自社", active: true }, { key: "w002", name: "田中璃", kubun: "自社", active: true }, { key: "w003", name: "鈴木", kubun: "自社", active: false },
  { key: "w004", name: "協力の人", kubun: "協力", active: true }, { key: "w005", name: "外注の人", kubun: "外注協力", active: true }, { key: "w006", name: "社長", kubun: "自社", active: true }];
var nm = function(a){ return a.map(function(x){ return x.name; }); };
var R0 = KQ.rosterDiff(W, {}, []);
eq("社員が空の時：自社で、隠していない3人だけが「まだ入っていない人」（協力会社・隠した人は出ない）", [R0.self, R0["in"], nm(R0.add), R0.hidden.length, R0.missing.length], [3, 0, ["田中", "田中璃", "社長"], 0, 0]);
var E = { a: { id: "a", name: "田中 太郎", nippoName: "田中", payType: "daily", active: true } };
var R1 = KQ.rosterDiff(W, E, ["社長"]);
eq("氏名をフルネームに直しても「日報での名前」で結びつく。1字ちがいの「田中璃」は別の人。対象外の人は、足す人に出ない", [R1["in"], nm(R1.add), nm(R1.skipped)], [1, ["田中璃"], ["社長"]]);
var E2 = { a: { id: "a", name: "鈴木", nippoName: "鈴木", payType: "daily", active: true }, b: { id: "b", name: "名簿にない人", payType: "daily", active: true }, c: { id: "c", name: "事務の人", payType: "monthly", active: true },
  d: { id: "d", name: "やめた人", payType: "daily", active: false }, e: { id: "e", name: "鈴木2", nippoName: "鈴木2", payType: "daily", active: true, leave: "2026-11-30" } };
var R2 = KQ.rosterDiff(W, E2, []);
eq("日報で隠された人・名簿に同じ名前がない人を知らせる。退職した人は、知らせない", [nm(R2.hidden), nm(R2.missing)], [["鈴木"], ["名簿にない人", "事務の人"]]);
eq("名簿が空・読めない時も、落ちない", [KQ.rosterDiff(null, null, null).self, KQ.rosterDiff([null, {}], {}, []).self], [0, 0]);

console.log("\n結果：○ " + ok + "　× " + ng);
process.exit(ng ? 1 : 0);
