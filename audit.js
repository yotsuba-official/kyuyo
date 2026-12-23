/* おまかせ給与：検算（計算とは別の書き方で、もう一度たしかめる。画面なしで動く）
   ・明細の行を足し直して、合計・差引支給額と合うか
   ・社会保険料・雇用保険料・所得税を、整数だけの計算（BigInt）でやり直して、明細と1円まで合うか
   ・一覧表の合計・金種の合計が、明細の合計と合うか
   手で修正した行は、やり直しの対象にしない（合計の足し算には入れる）。締めた月は、締めた時の設定が残っていないので、足し算だけを見る。 */
(function(root, factory){
  if (typeof module === "object" && module.exports) module.exports = factory(require("./calc.js"));
  else root.KQ_AUDIT = factory(root.KQ);
})(this, function(KQ){
"use strict";
var A = {}, num = KQ.num;
var HAS_BIG = typeof BigInt === "function";
function B(v){ return BigInt(Math.round(num(v))); }
/* 小数を、10の scale 乗をかけた整数にする（9.98 → scale 3 → 9980）。文字にしてから数えるので、小数の誤差が入らない */
function dec(v, scale){
  var s = String(v == null || v === "" ? 0 : v).trim(), neg = s.charAt(0) === "-";
  if (neg) s = s.slice(1);
  if (/e/i.test(s)) s = Number(s).toFixed(scale + 2);
  var p = s.split("."), frac = (p[1] || "").slice(0, scale);
  while (frac.length < scale) frac += "0";
  var out = BigInt((p[0] || "0") + frac);
  return neg ? -out : out;
}
/* 50銭以下は切り捨て、50銭を超えたら切り上げ */
function hd(n, d){ var q = n / d, r = n % d; return r * 2n > d ? q + 1n : q; }
function lineOf(list, id){ var l = (list || []).filter(function(x){ return x.id === id; })[0]; return l || null; }
function amt(list, id){ var l = lineOf(list, id); return l ? num(l.amount) : 0; }
function pickRow(list, key){
  var best = null, first = null;
  (list || []).forEach(function(x){ if (!x || !x.from) return; if (!first || x.from < first.from) first = x; if (x.from <= key && (!best || x.from > best.from)) best = x; });
  return best ? { v: best, early: false } : { v: first, early: !!first };
}

/* 社会保険料（本人の分）をやり直す */
A.shaho = function(emp, slip, S){
  var out = { kenpo: 0, kaigo: 0, kodomo: 0, kosei: 0 }, R = S.rates || {}, ym = slip.premYm;
  if (!emp.shaho || !emp.shaho.on || !slip.hyojun) return out;
  if (!KQ.shahoDue(emp, ym).due) return out;
  var p = pickRow(R.shaho, ym), kd = pickRow(R.kodomo, ym);
  if (!p.v) return out;
  var std = B(slip.hyojun.kenpo), stdK = B(slip.hyojun.kosei), den = 200000n;
  if (std <= 0n) return out;
  var rk = dec(p.v.kenpo, 3), rg = dec(p.v.kaigo, 3), rn = dec(p.v.kosei, 3), rc = kd.v && !kd.early ? dec(kd.v.rate, 3) : 0n;
  if (KQ.kenpoApplies(emp.birth, ym)) {
    var kenpo = hd(std * rk, den), kaigoOn = !!emp.birth && KQ.kaigoApplies(emp.birth, ym);
    out.kenpo = Number(kenpo);
    if (S.rules && S.rules.kodomoRound === "each") {
      out.kodomo = Number(rc ? hd(std * rc, den) : 0n);
      if (kaigoOn) out.kaigo = Number(hd(std * (rk + rg), den) - kenpo);
    } else {
      var hk = hd(std * (rk + rc), den);
      out.kodomo = Number(hk - kenpo);
      if (kaigoOn) out.kaigo = Number(hd(std * (rk + rc + rg), den) - hk);
    }
  }
  if (KQ.koseiApplies(emp.birth, ym)) out.kosei = Number(hd(stdK * rn, den));
  return out;
};
/* 雇用保険料（本人の分）をやり直す：雇用保険のかかる支給の合計 × 率 ÷ 1000 */
A.koyo = function(emp, slip, S){
  if (!emp.koyo) return 0;
  var base = 0; (slip.pay || []).forEach(function(l){ if (l.koyo) base += num(l.amount); });
  var p = pickRow(S.rates && S.rates.koyo, slip.ym);
  if (!p.v || base <= 0) return 0;
  return Number(hd(B(base) * dec(p.v.worker, 3), 1000000n));
};
/* 所得税（毎月・甲欄）を、計算式でやり直す。T＝その年の表 */
A.taxFormula = function(Aamt, dep, T){
  var a = B(Math.floor(num(Aamt))), i, kojo = 0n, kiso = 0n, d = BigInt(Math.max(0, Math.floor(num(dep))));
  if (a <= 0n) return 0;
  for (i = 0; i < T.kojo.length; i++) if (num(Aamt) <= T.kojo[i][0]) { var pc = dec(T.kojo[i][1], 3); kojo = (a * pc + 99999n) / 100000n + B(T.kojo[i][2]); break; }
  for (i = 0; i < T.kiso.length; i++) if (num(Aamt) <= T.kiso[i][0]) { kiso = B(T.kiso[i][1]); break; }
  var b = a - kojo - B(T.perDep) * d - kiso;
  if (b <= 0n) return 0;
  for (i = 0; i < T.rate.length; i++) if (Number(b) <= T.rate[i][0]) {
    var x = b * B(T.rate[i][1]) - B(T.rate[i][2]) * 100000n;      /* 税額 × 100000 */
    if (x <= 0n) return 0;
    return Number(((x + 500000n) / 1000000n) * 10n);
  }
  return 0;
};
/* 所得税（毎月）を、月額表でやり直す（行を1つずつ探す、別の書き方） */
A.taxTable = function(Aamt, dep, G, otsu){
  var a = Math.floor(num(Aamt)), rows = G.rows, hit = null, d = Math.max(0, Math.floor(num(dep))), d7 = Math.min(7, d), v, seg = null;
  if (a <= 0) return 0;
  if (a < rows[0][0]) return otsu ? Number(B(a) * B(G.otsuRate) / 100000n) : 0;
  rows.forEach(function(r){ if (a >= r[0] && a < r[1]) hit = r; });
  if (hit) v = otsu ? hit[10] : hit[2 + d7];
  else {
    (otsu ? G.otsuTop : G.top).forEach(function(r){ if (a >= r[0]) seg = r; });
    if (!seg) return 0;
    v = otsu ? Number(B(seg[1]) + B(a - seg[0]) * B(seg[2]) / 100000n) : Number(B(seg[2 + d7]) + B(a - seg[0]) * B(seg[1]) / 100000n);
  }
  return otsu ? v : Math.max(0, v - (d - d7) * num(G.over7));
};
A.tax = function(slip, S){
  var year = Number(String(slip.payDate).slice(0, 4)), rule = S.rules || {}, tt = slip.taxType || "kou", g = KQ.getsuTable(year), t = KQ.taxTable(year);
  if (tt === "none") return 0;
  if (tt === "otsu") {
    if (g) return A.taxTable(slip.taxBase, 0, g.t, true);
    return slip.taxBase < t.t.otsuUnder ? Number(B(Math.floor(slip.taxBase)) * 3063n / 100000n) : null;   /* null＝手で入れる決まり */
  }
  if (rule.taxMethod === "hyo" && g) return A.taxTable(slip.taxBase, slip.dep, g.t, false);
  return A.taxFormula(slip.taxBase, slip.dep, t.t);
};

/* 1か月ぶんの検算。people＝[{emp, slip}]、opt.closed＝締めた月（足し算だけ） */
A.month = function(people, S, opt){
  opt = opt || {};
  var checks = [], slips = people.map(function(p){ return p.slip; });
  var add = function(name, bad, note){ checks.push({ name: name, ok: !bad.length, bad: bad, note: note || "" }); };
  var each = function(fn){ var bad = []; people.forEach(function(p){ var r = fn(p.slip, p.emp); if (r) bad.push(p.emp.name + (typeof r === "string" ? "（" + r + "）" : "")); }); return bad; };
  var sum = function(list){ return (list || []).reduce(function(a, l){ return a + num(l.amount); }, 0); };
  var fm = function(x){ return Math.round(x).toLocaleString("ja-JP"); };
  add("支給の行の合計 ＝ 支給計", each(function(s){ return sum(s.pay) !== num(s.gross) && (fm(sum(s.pay)) + " と " + fm(s.gross)); }));
  add("控除の行の合計 ＝ 控除計", each(function(s){ return sum(s.ded) !== num(s.dedTotal) && (fm(sum(s.ded)) + " と " + fm(s.dedTotal)); }));
  add("支給計 − 控除計 ＝ 差引支給額", each(function(s){ return num(s.gross) - num(s.dedTotal) !== num(s.net); }));
  add("課税分 ＋ 非課税分 ＝ 支給計", each(function(s){ return num(s.taxable) + num(s.nontax) !== num(s.gross); }));
  add("すべての金額が1円単位", each(function(s){ return (s.pay || []).concat(s.ded || []).some(function(l){ return num(l.amount) !== Math.round(num(l.amount)); }) || num(s.net) !== Math.round(num(s.net)); }));
  if (!opt.closed) {
    if (!HAS_BIG) checks.push({ name: "保険料・所得税のやり直し計算", ok: true, bad: [], note: "このブラウザでは、やり直し計算ができません（足し算の検算だけ行いました）", skip: true });
    else {
      add("社会保険料（別の計算でやり直し）", each(function(s, e){
        var x = A.shaho(KQ.empView(e, { ym: s.ym, payYm: String(s.payDate).slice(0, 7), premYm: s.premYm }), s, S), bad = "";
        [["s_kenpo", "kenpo", "健康保険"], ["s_kaigo", "kaigo", "介護保険"], ["s_kodomo", "kodomo", "支援金"], ["s_kosei", "kosei", "厚生年金"]].forEach(function(k){
          var l = lineOf(s.ded, k[0]); if (l && l.edited) return;
          if (amt(s.ded, k[0]) !== x[k[1]]) bad = k[2] + " " + fm(amt(s.ded, k[0])) + " と " + fm(x[k[1]]);
        });
        return bad;
      }));
      add("雇用保険料（別の計算でやり直し）", each(function(s, e){
        var l = lineOf(s.ded, "s_koyo"); if (l && l.edited) return false;
        var x = A.koyo(e, s, S); return amt(s.ded, "s_koyo") !== x && (fm(amt(s.ded, "s_koyo")) + " と " + fm(x));
      }));
      add("所得税（別の計算でやり直し）", each(function(s){
        var l = lineOf(s.ded, "s_tax"); if (l && l.edited) return false;
        if (num(s.taxBase) !== Math.max(0, num(s.taxable) - num(s.shahoTotal))) return "社保控除後の金額";
        var x = A.tax(s, S); if (x == null) return false;
        return amt(s.ded, "s_tax") !== x && (fm(amt(s.ded, "s_tax")) + " と " + fm(x));
      }));
    }
  }
  var T = KQ.payTable(slips), net = slips.reduce(function(a, s){ return a + num(s.net); }, 0), gross = slips.reduce(function(a, s){ return a + num(s.gross); }, 0), ded = slips.reduce(function(a, s){ return a + num(s.dedTotal); }, 0);
  var tl = T.total, tg = tl[2 + T.payCols], td = tl[tl.length - 2], tn = tl[tl.length - 1];
  add("一覧表の合計 ＝ 明細の合計", (tg !== gross || td !== ded || tn !== net) ? ["一覧表"] : []);
  var cash = 0; slips.forEach(function(s){ KQ.kinshu(s.net).forEach(function(n, i){ cash += n * KQ.KINSHU[i]; }); });
  var pos = slips.reduce(function(a, s){ return a + Math.max(0, Math.round(num(s.net))); }, 0);
  add("金種の合計 ＝ 差引支給額の合計", cash !== pos ? ["金種"] : []);
  return { ok: checks.every(function(c){ return c.ok; }), checks: checks, n: checks.filter(function(c){ return !c.skip; }).length, people: people.length };
};
return A;
});
