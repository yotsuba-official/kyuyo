/* おまかせ給与 — 計算の内容（画面なし）
   時間のまとめ・給与・保険・所得税の計算は、全部このファイルにある。
   画面（app.js）は、ここの関数を呼ぶだけ。node でテストできる（test/calc.test.js）。

   日報アプリ（おまかせ班長）の管理画面 kanri.html と、同じ数え方にしてある所：
     jpHolidays / redDayOf / leadAgg / ksAgg / aggregate
   日報のほうを直したら、ここも同じに直すこと。 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.KQ = factory();
})(typeof self !== "undefined" ? self : this, function () {
"use strict";
var KQ = {};

/* ================= 日報と同じ名前 ================= */
KQ.PAPER_KINDS = ["平日工場","平日現場","休日工場","休日現場","工場残業","現場残業","移動行き","移動帰り","早出","深夜","突発"];
KQ.WD_KINDS   = ["平日工場","平日現場"];
KQ.HD_KINDS   = ["休日工場","休日現場"];
KQ.WORK_KINDS = KQ.WD_KINDS.concat(KQ.HD_KINDS);
KQ.OT_KINDS   = ["工場残業","現場残業"];
KQ.OFF_REASONS = ["休み","有給","欠勤","振休","特休"];
KQ.WD = ["日","月","火","水","木","金","土"];

/* ================= 小道具 ================= */
function num(v){ v = Number(v); return isFinite(v) ? v : 0; }
function pad2(n){ return (n < 10 ? "0" : "") + n; }
function r1(v){ return Math.round(num(v) * 10) / 10; }
function sumKinds(h, kinds){ h = h || {}; return kinds.reduce(function(a,k){ return a + num(h[k]); }, 0); }
function isKana(s){ return /^[ァ-ヴー]+$/.test(s); }
function byLen(a, b){ return (isKana(a) - isKana(b)) || (a.length - b.length) || a.localeCompare(b, "ja"); }
KQ.num = num; KQ.r1 = r1; KQ.byLen = byLen;

KQ.ymAdd = function(ym, n){
  var p = String(ym).split("-"), d = new Date(Number(p[0]), Number(p[1]) - 1 + n, 1);
  return d.getFullYear() + "-" + pad2(d.getMonth() + 1);
};
KQ.lastDay = function(ym){ var p = String(ym).split("-"); return new Date(Number(p[0]), Number(p[1]), 0).getDate(); };
KQ.ymLabel = function(ym){ var p = String(ym).split("-"); return p[0] + "年" + Number(p[1]) + "月"; };
KQ.dLabel = function(ds){
  var t = new Date(ds + "T00:00:00");
  return isNaN(t) ? String(ds) : (t.getMonth() + 1) + "/" + t.getDate() + "（" + KQ.WD[t.getDay()] + "）";
};
/* 支払日。会社の決まり：月末締め・翌月15日払い */
KQ.payDate = function(ym, S){
  var c = (S && S.company) || {}, pm = KQ.ymAdd(ym, c.payOffset == null ? 1 : num(c.payOffset));
  var day = c.payDay === "end" ? KQ.lastDay(pm) : Math.min(num(c.payDay) || 15, KQ.lastDay(pm));
  return pm + "-" + pad2(day);
};
/* 一覧の中から、その月に使うものを選ぶ（from がその月以前で、最も新しいもの） */
function pick(list, key){
  var best = null, first = null;
  (list || []).forEach(function(x){
    if (!x || !x.from) return;
    if (!first || x.from < first.from) first = x;
    if (x.from <= key && (!best || x.from > best.from)) best = x;
  });
  return best ? { v: best, early: false } : { v: first, early: !!first };
}
KQ.pick = pick;

/* ================= 暦の休日（日曜・祝日）— kanri.html と同じ ================= */
var HOL_CACHE = {}, HOL_FIX = { add: {}, del: {} };
/* 法律が変わって祝日が増えた・なくなった時に、手で足す・取り消す（設定 → 年次更新 → 祝日）。
   日報アプリの管理画面にも同じ直しがいる（日曜・祝日の回数を、同じ数え方にするため） */
KQ.setHolidayFix = function(add, del){
  HOL_CACHE = {}; HOL_FIX = { add: {}, del: {} };
  (add || []).forEach(function(x){ if (x && /^\d{4}-\d{2}-\d{2}$/.test(String(x.d || ""))) HOL_FIX.add[x.d] = x.name || "祝日"; });
  (del || []).forEach(function(x){ if (x && /^\d{4}-\d{2}-\d{2}$/.test(String(x.d || ""))) HOL_FIX.del[x.d] = 1; });
};
KQ.jpHolidays = function(y){
  if (HOL_CACHE[y]) return HOL_CACHE[y];
  var h = {};
  var key = function(m, d){ return y + "-" + pad2(m) + "-" + pad2(d); };
  var nthMon = function(m, n){ var w = new Date(y, m - 1, 1).getDay(); return 1 + ((8 - w) % 7) + (n - 1) * 7; };
  var shunbun = Math.floor(20.8431 + 0.242194 * (y - 1980) - Math.floor((y - 1980) / 4));
  var shubun  = Math.floor(23.2488 + 0.242194 * (y - 1980) - Math.floor((y - 1980) / 4));
  [[1,1,"元日"],[1,nthMon(1,2),"成人の日"],[2,11,"建国記念の日"],[2,23,"天皇誕生日"],
   [3,shunbun,"春分の日"],[4,29,"昭和の日"],[5,3,"憲法記念日"],[5,4,"みどりの日"],[5,5,"こどもの日"],
   [7,nthMon(7,3),"海の日"],[8,11,"山の日"],[9,nthMon(9,3),"敬老の日"],[9,shubun,"秋分の日"],
   [10,nthMon(10,2),"スポーツの日"],[11,3,"文化の日"],[11,23,"勤労感謝の日"]]
    .forEach(function(a){ h[key(a[0], a[1])] = a[2]; });
  Object.keys(h).sort().forEach(function(k){
    var d = new Date(k + "T00:00:00");
    if (d.getDay() !== 0) return;
    var x = new Date(d);
    do { x.setDate(x.getDate() + 1); } while (h[key(x.getMonth() + 1, x.getDate())] && x.getFullYear() === y);
    if (x.getFullYear() === y) h[key(x.getMonth() + 1, x.getDate())] = "振替休日";
  });
  Object.keys(h).sort().forEach(function(k){
    var d = new Date(k + "T00:00:00"); d.setDate(d.getDate() + 1);
    var mid = key(d.getMonth() + 1, d.getDate());
    var n2 = new Date(d); n2.setDate(n2.getDate() + 1);
    if (!h[mid] && d.getDay() !== 0 && d.getFullYear() === y && h[key(n2.getMonth() + 1, n2.getDate())]) h[mid] = "国民の休日";
  });
  Object.keys(HOL_FIX.del).forEach(function(k){ if (k.slice(0, 4) === String(y)) delete h[k]; });
  Object.keys(HOL_FIX.add).forEach(function(k){ if (k.slice(0, 4) === String(y)) h[k] = HOL_FIX.add[k]; });
  return (HOL_CACHE[y] = h);
};
KQ.redDayOf = function(ds){
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ds || ""));
  if (!m) return "";
  var hol = KQ.jpHolidays(Number(m[1]))[ds];
  if (hol) return hol;
  return new Date(ds + "T00:00:00").getDay() === 0 ? "日曜" : "";
};

/* ================= 1日の時間（2026年までは8時間、2027年1月1日から7時間） ================= */
KQ.stdHours = function(ds, S){
  var p = pick(S && S.rules && S.rules.dayHours, String(ds));
  return p.v ? num(p.v.h) || 8 : 8;
};

/* ================= 職長手当（工数）— kanri.html の leadAgg と同じ =================
   1人1日ごと。同じ職長・同じ日・同じ人は時間を足してから決める。
   実働（遅刻・早退を引いた後）が、1日の半分まで→0.5、それより多い→1、0→0。
   本人も数える。役員は数えない。休みの人は入れない。
   さかい目：2026年までは4時間、2027年1月1日の日報から3.5時間（1日の半分） */
KQ.workNetOf = function(r){
  return Math.max(0, sumKinds(r.h, KQ.WORK_KINDS) - num(r.late) - num(r.early));
};
KQ.leadUnit = function(n, w, ds, S){
  var yak = (S && S.rules && S.rules.yakuin) || [];
  if (yak.indexOf(n) >= 0) return null;
  if (w <= 0) return 0;
  return w <= KQ.stdHours(ds, S) / 2 ? 0.5 : 1;
};
KQ.leadAgg = function(rows, S){
  var by = {};
  (rows || []).forEach(function(r){
    if (!r || !r.f || !r.n || r.off) return;
    var L = by[r.f] = by[r.f] || {};
    var D = L[r.d] = L[r.d] || { ppl: {} };
    var P = D.ppl[r.n] = D.ppl[r.n] || { n: r.n, w: 0 };
    P.w += KQ.workNetOf(r);
  });
  return Object.keys(by).sort(byLen).map(function(f){
    var days = Object.keys(by[f]).sort().map(function(d){
      var ppl = Object.keys(by[f][d].ppl).map(function(k){
        var p = by[f][d].ppl[k]; p.w = r1(p.w); p.u = KQ.leadUnit(p.n, p.w, d, S); return p;
      });
      return { d: d, ppl: ppl, sum: ppl.reduce(function(a, p){ return a + (p.u || 0); }, 0) };
    });
    return { f: f, days: days, sum: days.reduce(function(a, x){ return a + x.sum; }, 0) };
  });
};

/* ================= 監督・指揮者（JFE・神戸製鋼・大洲バイオマス）— kanri.html の ksAgg と同じ =================
   監督・指揮者に、人数に関係なく1日1回ずつ。同じ人・同じ日・同じ役が2枚に入っていても1回 */
KQ.ksList = function(v){
  if (Array.isArray(v)) return v.filter(Boolean);
  if (v && typeof v === "object") return Object.keys(v).sort().map(function(k){ return v[k]; }).filter(Boolean);
  return v ? [String(v)] : [];
};
KQ.isKsRow = function(r){ return !!(r && (r.kan || KQ.ksList(r.shiki).length)); };
KQ.ksAgg = function(rows){
  var by = {}, seen = {};
  (rows || []).forEach(function(r){
    if (!KQ.isKsRow(r) || r.off) return;
    var list = (r.kan ? [[r.kan, "kan"]] : []).concat(KQ.ksList(r.shiki).map(function(s){ return [s, "shiki"]; }));
    list.forEach(function(x){
      var key = x[0] + "|" + r.d + "|" + x[1];
      if (seen[key]) return;
      seen[key] = 1;
      var P = by[x[0]] = by[x[0]] || { n: x[0], kan: 0, shiki: 0 };
      P[x[1]]++;
    });
  });
  return by;
};

/* 現場ごとの特別な手当（設定 → 会社・就業）。給料の計算だけで使う数を出す。日報の管理画面と同じ数（allow・kanN・shikiN・tripD）は、変えない
   rule.special ＝ [{ kind:"kan"（監督・指揮者。where＝区分）/"lead"（職長。where＝工事件名に入っている字）, where, who, unit（1日の金額）, others:"std"（ほかの人はふつうの金額）/"none"（ほかの人は付かない） }] */
KQ.specialOf = function(S){ return ((S && S.rules && S.rules.special) || []).filter(function(x){ return x && x.where && x.who; }); };
function payCounts(rows, S, get){
  var sp = KQ.specialOf(S), live = rows.filter(function(r){ return !r.off; }), days = sp.map(function(){ return {}; });
  function hit(x, r){ return x.kind === "kan" ? r.kubun === x.where : String(r.j || "").indexOf(x.where) >= 0; }
  /* 職長：特別な現場の行を抜いてから、いつもの数え方をする */
  var lead = live.filter(function(r){
    var keep = true;
    if (r.f) sp.forEach(function(x, i){ if (x.kind !== "lead" || !hit(x, r)) return; if (r.f === x.who) { days[i][r.d] = 1; keep = false; } else if (x.others === "none") keep = false; });
    return keep;
  });
  KQ.leadAgg(lead, S).forEach(function(L){ get(L.f).allowP = L.sum; });
  /* 監督・指揮者 */
  var ks = [];
  live.forEach(function(r){
    if (!KQ.isKsRow(r)) return;
    var x = sp.filter(function(q){ return q.kind === "kan" && hit(q, r); });
    if (!x.length) { ks.push(r); return; }
    var none = x.some(function(q){ return q.others === "none"; }), who = {}, o = Object.assign({}, r);
    x.forEach(function(q){ who[q.who] = 1; if (r.kan === q.who || KQ.ksList(r.shiki).indexOf(q.who) >= 0) days[sp.indexOf(q)][r.d] = 1; });
    if (who[o.kan] || none) { if (o.kan && !who[o.kan]) get(o.kan).noKs[r.d] = r.kubun; o.kan = ""; }
    o.shiki = KQ.ksList(o.shiki).filter(function(n){ if (who[n]) return false; if (none) { get(n).noKs[r.d] = r.kubun; return false; } return true; });
    if (KQ.isKsRow(o)) ks.push(o);
  });
  var K = KQ.ksAgg(ks);
  Object.keys(K).forEach(function(n){ get(n).kanP = K[n].kan; get(n).shikiP = K[n].shiki; });
  sp.forEach(function(x, i){ var n = Object.keys(days[i]).length; if (n) get(x.who).sp.push({ kind: x.kind, where: x.where, unit: num(x.unit), n: n }); });
}

/* ================= 時間のまとめ（1人ずつ・1か月）— kanri.html の aggPeople と同じ数え方 ================= */
KQ.aggregate = function(rows, S){
  rows = (rows || []).filter(Boolean);
  var out = {};
  function get(n){
    return out[n] || (out[n] = { n: n, kinds: {}, wdNet: 0, hdNet: 0, late: 0, early: 0, total: 0,
      _d: {}, _trip: {}, _night: {}, _red: {}, _offSeen: {}, offMap: {}, offDates: {},
      allow: 0, kanN: 0, shikiN: 0, leadDays: [], rows: [], offRows: [], k: "", shozoku: "",
      kindsTrip: {}, allowP: 0, kanP: 0, shikiP: 0, sp: [], noKs: {}, _w: {}, _wd: {}, _le: {}, _tripW: {} });
  }
  rows.forEach(function(r){
    if (!r.n) return;
    var p = get(r.n);
    if (!p.k && r.k) p.k = r.k;
    if (!p.shozoku && r.shozoku) p.shozoku = r.shozoku;
    if (r.off) {
      var rs = r.offReason || "休み", key = (r.d || "") + "|" + rs;
      if (!p._offSeen[key]) { p._offSeen[key] = 1; p.offMap[rs] = (p.offMap[rs] || 0) + 1; }
      p.offDates[r.d] = rs;
      p.offRows.push(r);
      return;
    }
    var h = r.h || {};
    KQ.PAPER_KINDS.forEach(function(k){ if (h[k]) { p.kinds[k] = (p.kinds[k] || 0) + num(h[k]); if (r.s) p.kindsTrip[k] = (p.kindsTrip[k] || 0) + num(h[k]); } });
    /* 遅刻・早退は、その行の平日の時間から先に引く。足りない分は休日の時間から引く */
    var wd = sumKinds(h, KQ.WD_KINDS), hd = sumKinds(h, KQ.HD_KINDS), le = num(r.late) + num(r.early);
    p.wdNet += Math.max(0, wd - le);
    p.hdNet += Math.max(0, hd - Math.max(0, le - wd));
    p.late += num(r.late); p.early += num(r.early);
    p.total += Math.max(0, sumKinds(h, KQ.PAPER_KINDS) - le);
    p._d[r.d] = 1;
    p._w[r.d] = (p._w[r.d] || 0) + sumKinds(h, KQ.PAPER_KINDS); p._wd[r.d] = (p._wd[r.d] || 0) + wd; if (le) p._le[r.d] = 1;
    if (r.s && sumKinds(h, KQ.PAPER_KINDS) - num(h["移動行き"]) - num(h["移動帰り"]) > 0) p._tripW[r.d] = 1;
    if (r.s) p._trip[r.d] = 1;
    if (r.y) p._night[r.d] = 1;
    if (KQ.redDayOf(r.d)) p._red[r.d] = 1;
    p.rows.push(r);
  });
  KQ.leadAgg(rows, S).forEach(function(L){ var p = get(L.f); p.allow = L.sum; p.leadDays = L.days; });
  var ks = KQ.ksAgg(rows);
  Object.keys(ks).forEach(function(n){ var p = get(n); p.kanN = ks[n].kan; p.shikiN = ks[n].shiki; });
  payCounts(rows, S, get);
  Object.keys(out).forEach(function(n){
    var p = out[n], k = p.kinds;
    p.tripP = Object.keys(p._tripW).length;
    /* 平日の時間が1日より短いのに、遅刻・早退・休みの印がない日（引くかどうかを、人が確かめる） */
    p.short = Object.keys(p._wd).filter(function(d){ return p._wd[d] > 0 && p._w[d] < KQ.stdHours(d, S) && !p._le[d] && !p.offDates[d] && !KQ.redDayOf(d); }).sort().map(function(d){ return { d: d, h: r1(p._w[d]) }; });
    p.days = Object.keys(p._d).length;
    p.tripD = Object.keys(p._trip).length;
    p.nightD = Object.keys(p._night).length;
    p.redD = Object.keys(p._red).length;
    p.dates = Object.keys(p._d).sort();
    p.wd = num(k["平日工場"]) + num(k["平日現場"]);
    p.hd = num(k["休日工場"]) + num(k["休日現場"]);
    p.ot = num(k["工場残業"]) + num(k["現場残業"]);
    p.ido = num(k["移動行き"]) + num(k["移動帰り"]);
    p.otAll = p.ot + num(k["早出"]);
    p.paidDays = p.offMap["有給"] || 0;
    p.absentDays = p.offMap["欠勤"] || 0;
    p.offDays = Object.keys(p.offDates).length;
    delete p._d; delete p._trip; delete p._night; delete p._red; delete p._offSeen; delete p._w; delete p._wd; delete p._le; delete p._tripW;
  });
  return out;
};
/* ================= 日報とのつき合わせ（取り込んだ写しと、今の日報をくらべる）================= */
/* 給与アプリが日報から使う項目。ここに無い項目は、写しに残さない */
KQ.ROW_KEYS = ["d", "n", "f", "no", "j", "kubun", "h", "off", "offReason", "late", "early", "s", "y", "kan", "shiki", "k", "shozoku", "src"];
KQ.slimRow = function(r){
  var o = {};
  KQ.ROW_KEYS.forEach(function(k){ if (r[k] != null && r[k] !== "" && r[k] !== 0 && r[k] !== false) o[k] = r[k]; });
  return o;
};
/* その月の行だけを、写しの形にして返す */
KQ.monthRows = function(rows, ym){
  return (rows || []).filter(function(r){ return r && r.d && String(r.d).slice(0, 7) === ym; }).map(KQ.slimRow);
};
/* 中身が同じなら、同じ文字になるようにする（項目の順番・空の入れ物・並びと入れ物のちがいを気にしない） */
function stable(v){
  if (v && typeof v === "object") {
    var ks = Object.keys(v).filter(function(k){
      var x = v[k];
      return x != null && !(typeof x === "object" && !Object.keys(x).length);
    }).sort();
    return "{" + ks.map(function(k){ return JSON.stringify(k) + ":" + stable(v[k]); }).join(",") + "}";
  }
  return JSON.stringify(v);
}
function attKey(a){
  if (!a) return "";
  var o = {};
  Object.keys(a).forEach(function(k){ if (k !== "rows" && k !== "offRows") o[k] = a[k]; });
  return stable(o);
}
/* oldRows＝取り込んだ写し、newRows＝今の日報、empNames＝社員の「日報での名前」の並び
   返すもの：same（1行もちがわない）／add（足された・直された行）／del（消えた・直す前の行）／
            names（行が変わった人）／affected（勤怠が変わる社員。職長手当のように、ほかの人の行で変わる分も入る） */
KQ.nippoDiff = function(oldRows, newRows, S, empNames){
  oldRows = (oldRows || []).filter(Boolean); newRows = (newRows || []).filter(Boolean);
  var cnt = {}, add = 0, del = 0, names = {};
  oldRows.forEach(function(r){ var k = stable(r); cnt[k] = (cnt[k] || 0) + 1; });
  newRows.forEach(function(r){ var k = stable(r); if (cnt[k]) cnt[k]--; else { add++; if (r.n) names[r.n] = 1; } });
  oldRows.forEach(function(r){ var k = stable(r); if (cnt[k]) { cnt[k]--; del++; if (r.n) names[r.n] = 1; } });
  var out = { same: !add && !del, add: add, del: del, names: Object.keys(names).sort(byLen), affected: [] };
  if (!out.same && empNames && empNames.length) {
    var A = KQ.aggregate(oldRows, S), B = KQ.aggregate(newRows, S);
    empNames.forEach(function(n){ if (names[n] || attKey(A[n]) !== attKey(B[n])) out.affected.push(n); });
    out.affected.sort(byLen);
  }
  return out;
};

/* ================= 日報の名簿とのくらべ方 =================
   workers＝日報の名簿 [{ key, name, kubun, shozoku, joch, active }]、emps＝社員、skip＝給与の対象外にした名前の並び
   日報は名前の字で人を結びつけているので、ここでも名前の字だけでくらべる（1字ちがえば別の人）。
   返すもの：self（自社で、隠していない人の数）／in（そのうち社員に入っている数）／add（まだ入っていない人）／
            skipped（対象外にした人）／hidden（日報で隠されたのに、社員では在籍中の人）／
            missing（日報の名簿に同じ名前がない、在籍中の人） */
KQ.rosterDiff = function(workers, emps, skip){
  var byName = {}, W = {}, sk = {}, out = { self: 0, "in": 0, add: [], skipped: [], hidden: [], missing: [] };
  (skip || []).forEach(function(n){ sk[n] = 1; });
  Object.keys(emps || {}).forEach(function(k){ var e = emps[k]; byName[e.nippoName || e.name] = e; });
  (workers || []).forEach(function(w){
    if (!w || !w.name) return;
    if (!W[w.name] || W[w.name].active === false) W[w.name] = w;
    if (w.kubun !== "自社" || w.active === false) return;
    out.self++;
    if (byName[w.name]) out["in"]++;
    else (sk[w.name] ? out.skipped : out.add).push(w);
  });
  Object.keys(byName).forEach(function(n){
    var e = byName[n], w = W[n];
    if (e.active === false || e.leave) return;
    if (w && w.active === false) out.hidden.push(e);
    else if (!w) out.missing.push(e);
  });
  return out;
};

/* 空のまとめ（その月に日報が1枚もない人用） */
KQ.emptyAtt = function(n){
  return { n: n, kinds: {}, wdNet: 0, hdNet: 0, late: 0, early: 0, total: 0, offMap: {}, offDates: {},
    allow: 0, kanN: 0, shikiN: 0, leadDays: [], rows: [], offRows: [], days: 0, tripD: 0, nightD: 0, redD: 0,
    dates: [], wd: 0, hd: 0, ot: 0, ido: 0, otAll: 0, paidDays: 0, absentDays: 0, offDays: 0, k: "", shozoku: "",
    kindsTrip: {}, allowP: 0, kanP: 0, shikiP: 0, tripP: 0, sp: [], noKs: {}, short: [] };
};
/* 日報が1枚もない平日（月〜金で祝日でない日）。until より先の日は見ない */
KQ.missingWeekdays = function(att, ym, until){
  var out = [], last = KQ.lastDay(ym), have = {};
  (att.dates || []).forEach(function(d){ have[d] = 1; });
  Object.keys(att.offDates || {}).forEach(function(d){ have[d] = 1; });
  for (var i = 1; i <= last; i++) {
    var ds = ym + "-" + pad2(i);
    if (until && ds > until) break;
    var wd = new Date(ds + "T00:00:00").getDay();
    if (wd === 0 || wd === 6 || KQ.redDayOf(ds)) continue;
    if (!have[ds]) out.push(ds);
  }
  return out;
};

/* ================= 端数 ================= */
/* 保険料の決まり：50銭以下は切り捨て、50銭を超えたら切り上げ。整数だけで計算する（小数の誤差を出さない） */
function halfDown(numer, den){
  var q = Math.floor(numer / den), rem = numer - q * den;
  return rem * 2 > den ? q + 1 : q;
}
KQ.halfDown = halfDown;
KQ.roundYen = function(x, mode){
  x = num(x);
  if (mode === "floor") return Math.floor(x + 1e-9);
  if (mode === "ceil") return Math.ceil(x - 1e-9);
  return Math.round(x + (x >= 0 ? 1e-9 : -1e-9));
};

/* ================= 年れい（保険で使う）=================
   法律では、誕生日の前の日に年をとる。age 歳になる日がある月を返す */
KQ.reachYm = function(birth, age){
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(birth || ""));
  if (!m) return null;
  var d = new Date(Number(m[1]) + age, Number(m[2]) - 1, Number(m[3]));
  d.setDate(d.getDate() - 1);
  return d.getFullYear() + "-" + pad2(d.getMonth() + 1);
};
/* 介護保険：40歳になった月から、65歳になる月の前の月まで */
KQ.kaigoApplies = function(birth, ym){
  var a = KQ.reachYm(birth, 40), b = KQ.reachYm(birth, 65);
  return !!a && ym >= a && ym < b;
};
/* 厚生年金：70歳になる月の前の月まで。健康保険：75歳になる月の前の月まで */
KQ.koseiApplies = function(birth, ym){ var b = KQ.reachYm(birth, 70); return !b || ym < b; };
KQ.kenpoApplies = function(birth, ym){ var b = KQ.reachYm(birth, 75); return !b || ym < b; };

/* ================= 社会保険（健康保険・介護保険・厚生年金・子ども子育て支援金）=================
   その人の標準報酬月額 × 率 ÷ 2（会社と半分ずつ）。率は％（例 9.98）。
   健康保険と介護保険は、足した率で計算してから分ける（保険料額表と同じ） */
/* その月（ym）の社会保険料がかかるか。入った月からかかる。退職日の次の日がある月からは、かからない
   （月末に退職した時は、その月の分までかかる）。入った月に退職した時は、その月の1か月分がかかる */
KQ.shahoDue = function(emp, ym){
  var joinYm = emp.join ? String(emp.join).slice(0, 7) : "", lossYm = "";
  if (emp.leave) {
    var p = String(emp.leave).split("-"), d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]) + 1);
    lossYm = d.getFullYear() + "-" + pad2(d.getMonth() + 1);
  }
  if (joinYm && ym < joinYm) return { due: false, why: "入社月より前のため、社会保険料を控除していません" };
  if (lossYm && ym >= lossYm) {
    if (joinYm && joinYm === lossYm && ym === lossYm) return { due: true, why: "入社月に退職のため、この月の社会保険料は1か月分かかります" };
    return { due: false, why: KQ.dLabel(emp.leave) + "に退職したので、" + KQ.ymLabel(ym) + "分の社会保険料は控除していません（月末退職の場合だけ、その月の分までかかります）" };
  }
  return { due: true, why: "" };
};
/* 本人が負担する金額を、項目ごとに分ける。
   std＝健康保険の標準報酬（賞与は標準賞与額）、stdK＝厚生年金のそれ。rate＝{kenpo,kaigo,kosei}（％）、kdRate＝支援金（％。0＝まだ無い）
   f＝{kenpo,kaigo,kosei}：その人にかかるか。
   mode "sum"（はじめの形）：国のQ&A（令和8年2月 厚生労働省・こども家庭庁）のとおり、健康保険料率と支援金率を足した率で計算して端数処理する。
     健康保険＝健康保険料率だけで端数処理した額／支援金＝（健康保険＋支援金）を端数処理した額 − 健康保険／
     介護保険＝（健康保険＋支援金＋介護）を端数処理した額 −（健康保険＋支援金）。3つの合計が、国の言う金額と1円まで合う。
   mode "each"：健康保険（＋介護）と支援金を、別々に端数処理する（今使っている給与ソフトがこの形の時に合わせる） */
KQ.shahoParts = function(std, stdK, rate, kdRate, f, mode){
  var rk = Math.round(num(rate.kenpo) * 1000), rg = Math.round(num(rate.kaigo) * 1000), rn = Math.round(num(rate.kosei) * 1000);
  var rc = Math.round(num(kdRate) * 1000), o = { kenpo: 0, kaigo: 0, kosei: 0, kodomo: 0 };
  if (f.kenpo && std > 0) {
    o.kenpo = halfDown(std * rk, 200000);
    if (mode === "each") {
      if (rc) o.kodomo = halfDown(std * rc, 200000);
      if (f.kaigo) o.kaigo = halfDown(std * (rk + rg), 200000) - o.kenpo;
    } else {
      var hk = halfDown(std * (rk + rc), 200000);
      o.kodomo = hk - o.kenpo;
      if (f.kaigo) o.kaigo = halfDown(std * (rk + rc + rg), 200000) - hk;
    }
  }
  if (f.kosei && stdK > 0) o.kosei = halfDown(stdK * rn, 200000);
  return o;
};
KQ.shaho = function(emp, ym, S){
  var out = { kenpo: 0, kaigo: 0, kosei: 0, kodomo: 0, total: 0, warn: [], ym: ym, rate: null };
  var sh = emp.shaho || {};
  if (!sh.on) return out;
  var R = (S && S.rates) || {}, p = pick(R.shaho, ym);
  if (!p.v) { out.warn.push("保険料率が未入力です（設定 → 保険料率）"); return out; }
  if (p.early) out.warn.push(KQ.ymLabel(ym) + "の保険料率がないため、" + KQ.ymLabel(p.v.from) + "からの料率で計算しています");
  out.rate = p.v;
  var std = num(sh.kenpoStd), stdK = num(sh.koseiStd) || std;
  if (std <= 0) { out.warn.push("標準報酬月額が未入力です"); return out; }
  var kd = pick(R.kodomo, ym), hasK = KQ.kenpoApplies(emp.birth, ym);
  if (hasK && !emp.birth) out.warn.push("生年月日が未入力のため、介護保険料を計算していません");
  var parts = KQ.shahoParts(std, stdK, p.v, kd.v && !kd.early ? kd.v.rate : 0,
    { kenpo: hasK, kaigo: hasK && !!emp.birth && KQ.kaigoApplies(emp.birth, ym), kosei: KQ.koseiApplies(emp.birth, ym) },
    S && S.rules && S.rules.kodomoRound);
  out.kenpo = parts.kenpo; out.kaigo = parts.kaigo; out.kosei = parts.kosei; out.kodomo = parts.kodomo;
  out.total = out.kenpo + out.kaigo + out.kosei + out.kodomo;
  return out;
};
/* 雇用保険：その月の賃金 × 率（千分率。例 6 ＝ 6/1000） */
KQ.koyo = function(wage, ym, S){
  var p = pick(S && S.rates && S.rates.koyo, ym);
  if (!p.v || wage <= 0) return 0;
  return halfDown(Math.round(wage) * Math.round(num(p.v.worker) * 1000), 1000000);
};

/* ================= 所得税（毎月の給与から引く分）=================
   国税庁「電子計算機等を使用して源泉徴収税額を計算する方法」（財務省告示）で計算する。
   紙の「税額表」を引くやり方と、10円ほど違うことがある（どちらも正しいやり方。年末調整で合う）。
   年ごとに表が変わるので、年ごとに持つ。支払日の年の表を使う。
   kojo：[ここまで, 率(%), 足す額]（給与所得控除。1円未満は切り上げ）
   kiso：[ここまで, 基礎控除]
   rate：[ここまで, 率(×100000), 引く額] */
KQ.BIG = 999999999999;          /* 「上限なし」。保存できる数字で持つ（Infinity は保存すると消える） */
KQ.TAX = {
  2027: { name: "令和9年分",
    kojo: [[169444, 0, 57500], [299999, 30, 6667], [549999, 20, 36667], [708330, 10, 91667], [Infinity, 0, 162500]],
    perDep: 31667,
    kiso: [[2120833, 51667], [2162499, 40000], [2204166, 26667], [2245833, 13334], [Infinity, 0]],
    rate: [[162500, 5105, 0], [275000, 10210, 8296], [579166, 20420, 36374], [750000, 23483, 54113],
           [1500000, 33693, 130688], [3333333, 40840, 237893], [Infinity, 45945, 408061]],
    otsuUnder: 111000 }
};
function yearPick(map, year){
  var ys = Object.keys(map).map(Number).sort(function(a, b){ return a - b; });
  if (!ys.length) return null;
  if (map[year]) return { t: map[year], year: Number(year), exact: true };
  var best = ys[0];
  ys.forEach(function(y){ if (y <= year) best = y; });
  return { t: map[best], year: best, exact: false };
}
KQ.taxTable = function(year){ return yearPick(KQ.TAX, year); };

/* ================= 所得税：月額表（紙の「源泉徴収税額表」を引くやり方）=================
   KQ.GETSU[年] ＝ { name, rows:[[以上, 未満, 甲0人,…,甲7人, 乙]], top:[[以上, 率×1000, 甲0人,…,甲7人]], otsuRate, otsuTop:[[以上, 税額, 率×1000]], over7 }
   表の中身は law.js（令和9年分は国税庁の表を写して入れてある）。年が変わったら「年次更新」の画面から足す。
   rows より下の金額は 0円（乙欄は 給与 × otsuRate）。rows より上は「その金額の税額 ＋ 超えた分 × 率」（1円未満は切り捨て）。
   扶養親族等の数が7人を超える時は、7人の税額から、超える1人ごとに over7 円を引く */
KQ.GETSU = {};
KQ.getsuTable = function(year){ return yearPick(KQ.GETSU, year); };
KQ.getsuTax = function(A, dep, year, otsu){
  var g = KQ.getsuTable(year);
  if (!g) return null;
  var T = g.t, rows = T.rows, n = rows.length, i, v = 0;
  A = Math.floor(num(A)); dep = Math.max(0, Math.floor(num(dep)));
  if (A <= 0 || !n) return 0;
  var d7 = Math.min(dep, 7);
  if (otsu) {
    if (A < rows[0][0]) return Math.floor(A * num(T.otsuRate) / 100000);
    if (A < rows[n - 1][1]) { for (i = 0; i < n; i++) if (A < rows[i][1]) return rows[i][10]; }
    for (i = T.otsuTop.length - 1; i >= 0; i--) if (A >= T.otsuTop[i][0]) return Math.floor((T.otsuTop[i][1] * 100000 + (A - T.otsuTop[i][0]) * T.otsuTop[i][2]) / 100000);
    return 0;
  }
  if (A < rows[0][0]) return 0;
  if (A < rows[n - 1][1]) { for (i = 0; i < n; i++) if (A < rows[i][1]) { v = rows[i][2 + d7]; break; } }
  else { for (i = T.top.length - 1; i >= 0; i--) if (A >= T.top[i][0]) { v = Math.floor((T.top[i][2 + d7] * 100000 + (A - T.top[i][0]) * T.top[i][1]) / 100000); break; } }
  return Math.max(0, v - (dep - d7) * num(T.over7));
};
/* 甲欄（扶養控除等申告書を出している人）。A＝社会保険料を引いた後の給与、dep＝扶養親族等の数
   method "hyo"＝月額表を引く（表がある年だけ）。それ以外＝電子計算機の特例の計算式 */
KQ.incomeTaxKou = function(A, dep, year, method){
  A = Math.floor(num(A)); dep = Math.max(0, Math.floor(num(dep)));
  if (A <= 0) return 0;
  if (method === "hyo" && KQ.getsuTable(year)) return KQ.getsuTax(A, dep, year, false);
  var T = KQ.taxTable(year).t, i, kojo = 0, kiso = 0;
  for (i = 0; i < T.kojo.length; i++) if (A <= T.kojo[i][0]) { kojo = Math.ceil(A * T.kojo[i][1] / 100) + T.kojo[i][2]; break; }
  for (i = 0; i < T.kiso.length; i++) if (A <= T.kiso[i][0]) { kiso = T.kiso[i][1]; break; }
  var B = A - kojo - T.perDep * dep - kiso;
  if (B <= 0) return 0;
  for (i = 0; i < T.rate.length; i++) if (B <= T.rate[i][0]) {
    var x = B * T.rate[i][1] - T.rate[i][2] * 100000;      /* 税額 × 100000 */
    if (x <= 0) return 0;
    return Math.floor((x + 500000) / 1000000) * 10;       /* 10円未満は四捨五入 */
  }
  return 0;
};

/* ================= はじめの設定 ================= */
KQ.defaultSettings = function(){
  return {
    v: 1,
    company: { name: "よつば建設工業", addr: "", tel: "", payOffset: 1, payDay: 15, shahoMonth: "work" },
    rules: {
      dayHours: [{ from: "2000-01-01", h: 8 }, { from: "2027-01-01", h: 7 }],
      monthHours: 148.75,   /* 月給の人の「1時間あたり」を出すための、1か月の平均の時間（255日×7時間÷12） */
      monthDays: 21.25,     /* 月給の人の欠勤1日ぶんを出すための、1か月の平均の日数（255日÷12） */
      lateBase: "all",      /* 月給の人の遅刻・早退の控除のもと：all＝基本給＋「残業の元」の手当／base＝基本給だけ */
      special: [],          /* 現場ごとの特別な手当（payCounts を見る） */
      ot60: true,           /* 残業が月60時間を超えた分は、さらに25％増し（法律） */
      otAlert: 45,          /* 残業の警告ライン（時間／月） */
      round: "round",       /* 手当の1円未満：round＝四捨五入 */
      unitRoundAt: "none",  /* 残業などの単価の端数：none＝丸めない（合計で丸める）／unit＝1時間単価を丸める／mult＝倍率をかけた単価を丸める */
      unitRoundMode: "round", /* その丸め方：round＝四捨五入／ceil＝切り上げ／floor＝切り捨て */
      taxMethod: "denshi",  /* 毎月の所得税：denshi＝電子計算機の特例の計算式／hyo＝月額表を引く */
      kodomoRound: "sum",   /* 支援金の端数：sum＝健康保険料と合わせてから（国のQ&A）／each＝別々に */
      holidayAdd: [], holidayDel: [],   /* 祝日を手で足す・取り消す（法律が変わった時だけ） */
      yakuin: ["野村","松高","高市","水元","井谷","本山","大西"],   /* 職長手当で数えない人（日報の管理画面と同じ） */
      minWage: [{ from: "2026-11-01", yen: 1093 }],   /* 愛媛県の最低賃金（1時間）。変わった日ごとに行を追加 */
      ot36Start: 4                                   /* 36協定の起算月（残業チェックで、1年を数え始める月） */
    },
    payItems: [
      { id: "base",     name: "基本給",           type: "base",      side: "pay", taxable: true,  koyo: true, on: true },
      { id: "yukyu",    name: "有給",             type: "paidleave", side: "pay", taxable: true,  koyo: true, on: true },
      { id: "zangyo",   name: "残業手当",         type: "time",  kinds: ["工場残業","現場残業"], mult: 1.25, ot: true, side: "pay", taxable: true, koyo: true, on: true },
      { id: "hayade",   name: "早出手当",         type: "time",  kinds: ["早出"],  mult: 1.25, ot: true, side: "pay", taxable: true, koyo: true, on: true },
      { id: "shinya",   name: "深夜手当",         type: "time",  kinds: ["深夜"],  mult: 1.5,  side: "pay", taxable: true, koyo: true, on: true },
      { id: "kyujitsu", name: "休日出勤手当",     type: "time",  kinds: ["休日工場","休日現場"], mult: 1.35, net: "hd", side: "pay", taxable: true, koyo: true, on: true },
      { id: "ido",      name: "移動手当",         type: "time",  kinds: ["移動行き","移動帰り"], mult: 1, side: "pay", taxable: true, koyo: true, on: true },
      { id: "toppatsu", name: "突発手当",         type: "time",  kinds: ["突発"],  mult: 1.25, side: "pay", taxable: true, koyo: true, on: true },
      { id: "shokucho", name: "職長手当",         type: "count", src: "allowP", unit: 0, side: "pay", taxable: true, koyo: true, on: true },
      { id: "kantoku",  name: "監督手当",         type: "count", src: "kanP",   unit: 0, side: "pay", taxable: true, koyo: true, on: true },
      { id: "shikisha", name: "指揮者手当",       type: "count", src: "shikiP", unit: 0, side: "pay", taxable: true, koyo: true, on: true },
      { id: "shutcho",  name: "出張手当",         type: "count", src: "tripP",  unit: 0, side: "pay", taxable: true, koyo: true, on: true },
      { id: "yakin",    name: "夜勤手当",         type: "count", src: "nightD", unit: 0, side: "pay", taxable: true, koyo: true, on: true },
      { id: "kyukai",   name: "休日（日・祝）手当", type: "count", src: "redD",  unit: 0, side: "pay", taxable: true, koyo: true, on: true },
      { id: "yakushoku",name: "役職手当",         type: "fixed", side: "pay", taxable: true,  koyo: true, inOT: true, on: true },
      { id: "kazoku",   name: "家族手当",         type: "fixed", side: "pay", taxable: true,  koyo: true, on: true },
      { id: "tsukin",   name: "通勤手当",         type: "fixed", side: "pay", taxable: false, koyo: true, on: true },
      { id: "kekkin",   name: "欠勤控除",         type: "absence",   side: "pay", taxable: true, koyo: true, on: true },
      { id: "chikoku",  name: "遅刻・早退控除",   type: "lateearly", side: "pay", taxable: true, koyo: true, on: true },
      { id: "sonota",   name: "その他の支給",   type: "manual", side: "pay", taxable: true, koyo: true, on: true },
      { id: "d_tsumi",  name: "積立金",           type: "fixed",  side: "ded", on: true },
      { id: "d_sonota", name: "その他の控除",   type: "manual", side: "ded", on: true }
    ],
    rates: {
      /* 協会けんぽ 愛媛。from＝何月分から。毎年3月分で変わる */
      shaho:  [{ from: "2026-03", kenpo: 9.98, kaigo: 1.62, kosei: 18.3 }],
      /* 子ども・子育て支援金。2026年4月分から */
      kodomo: [{ from: "2026-04", rate: 0.23 }],
      /* 雇用保険の本人の分（千分率）。建設の事業＝6、一般の事業＝5（2026年度）。毎年4月に変わる */
      koyo:   [{ from: "2026-04", worker: 6, employer: 10.5 }],
      /* 会社だけが出す分。子ども・子育て拠出金（厚生年金の標準報酬 × ％）と、労災保険（賃金 × 千分率。事業の種類で決まる。0＝入れていない） */
      kyoshutsu: [{ from: "2026-04", rate: 0.36 }],
      rosai:  [{ from: "2026-04", rate: 0 }]
    },
    law: {}      /* 年ごとの税の表などを、画面から足した分（年次更新）。空なら、アプリに入っている表だけを使う */
  };
};
/* ================= 会社の決まりファイル =================
   残業の金額・手当の単価・人の名前は、プログラムには書かない（この箱は公開）。別のファイルにして、画面から読みこむ（設定 → 支給・控除項目）。
   形：{ kind:"kyuyo-company", name, items:{ 項目のid:{ 変える所だけ } }, rules:{ monthDays, monthHours, lateBase, special }, payType:"monthly" }
   返すもの：{ ok, name, list:[{ name, from, to }]（変わる所）, S（入れかえた後の設定）, emps（給与形態を変える社員のid） } */
KQ.itemText = function(i){
  var f = function(x){ return Math.round(num(x)).toLocaleString("ja-JP"); };
  if (i.on === false) return "使わない";
  if (i.type === "time") return num(i.flat) > 0 ? "1時間 " + f(i.flat) + "円" + (num(i.flatTrip) > 0 && num(i.flatTrip) !== num(i.flat) ? "（出張の日 " + f(i.flatTrip) + "円）" : "") : (num(i.mult) > 0 ? "1時間あたりの金額 × " + i.mult : "未入力");
  if (i.type === "count") return "1" + (/^allow/.test(i.src) ? "人 " : "回 ") + f(i.unit) + "円";
  return "使う";
};
KQ.specialText = function(l){ return (l || []).map(function(x){ return x.where + "の" + (x.kind === "lead" ? "職長" : "監督・指揮者") + "：" + x.who + " 1日 " + Math.round(num(x.unit)).toLocaleString("ja-JP") + "円（ほかの人は" + (x.others === "none" ? "付かない" : "ふつうの金額") + "）"; }).join("／") || "なし"; };
KQ.companyPlan = function(S, emps, file){
  if (!file || file.kind !== "kyuyo-company" || !file.items || !file.rules) return { ok: false };
  var N = JSON.parse(JSON.stringify(S)), list = [], R = file.rules, ids = [];
  var add = function(n, a, b){ if (a !== b) list.push({ name: n, from: a, to: b }); };
  N.payItems.forEach(function(i){
    var x = file.items[i.id]; if (!x) return;
    var a = KQ.itemText(i);
    ["on", "flat", "flatTrip", "mult", "unit"].forEach(function(k){ if (x[k] !== undefined) i[k] = x[k]; });
    add(i.name, a, KQ.itemText(i));
  });
  [["monthDays", "1か月の平均の日数（欠勤の控除）", "日"], ["monthHours", "1か月の平均の時間（遅刻・早退の控除）", "時間"]].forEach(function(q){
    if (R[q[0]] === undefined) return; add(q[1], num(N.rules[q[0]]) + q[2], num(R[q[0]]) + q[2]); N.rules[q[0]] = num(R[q[0]]);
  });
  if (R.lateBase) { var lt = function(v){ return v === "base" ? "基本給だけ" : "基本給 ＋ 手当"; }; add("遅刻・早退の控除のもと", lt(N.rules.lateBase), lt(R.lateBase)); N.rules.lateBase = R.lateBase === "base" ? "base" : "all"; }
  if (R.special) { add("現場ごとの特別な手当", KQ.specialText(N.rules.special), KQ.specialText(R.special)); N.rules.special = R.special.map(function(x){ return { kind: x.kind === "lead" ? "lead" : "kan", where: String(x.where || ""), who: String(x.who || ""), unit: num(x.unit), others: x.others === "none" ? "none" : "std" }; }); }
  if (file.payType === "monthly") { ids = Object.keys(emps || {}).filter(function(k){ return emps[k].payType === "daily" && !(num(emps[k].base) > 0); }); if (ids.length) add("給与形態（金額が未入力の " + ids.length + "人）", "日給", "月給（日給月給）"); }
  return { ok: true, name: file.name || "会社の決まり", list: list, S: N, emps: ids };
};
KQ.COUNT_SRC = { allowP: "職長手当の人数（工数）", kanP: "監督の回数（1日1回）", shikiP: "指揮者の回数（1日1回）", tripP: "出張の日数（移動だけの日を除く）", allow: "職長手当の人数（工数）", kanN: "監督の回数", shikiN: "指揮者の回数", tripD: "出張の日数",
  nightD: "夜勤の日数", redD: "日曜・祝日に出た回数", days: "出勤日数" };
KQ.newEmployee = function(id){
  return { id: id, no: "", name: "", nippoName: "", active: true, birth: "", join: "", leave: "", leaveWhy: "", sex: "", dept: "", city: "", addr: "", job: "", career: "", rosai: true, payType: "monthly", base: 0,
    unitOverride: 0, dep: null, taxType: "kou", shaho: { on: true, kenpoStd: 0, koseiStd: 0 }, koyo: true,
    jumin: 0, juminJune: 0, fixed: {}, unit: {}, memo: "", plan: [], done: {} };
};

/* ================= 予約した変更（いつから変わるかを、先に入れておく）=================
   emp.plan ＝ [{ kind, from:"YYYY-MM", … }]
   kind "jumin"：住民税。from＝その月に支払う給与から。june＝最初の月だけの金額（0なら rest と同じ）、rest＝次の月からの金額
   kind "std"  ：標準報酬月額。from＝その月分の保険料から。kenpoStd・koseiStd
   kind "dep"  ：扶養親族等の数。from＝その月に支払う給与から。dep
   kind "pay"  ：基本給。from＝その月に働いた分から。base（payType も変える時は payType）
   計算する月が from より前なら、今までの金額のまま。月を締めた時に、もう始まっている予約は社員の情報に書きこんで消す（foldPlans） */
KQ.PLAN_KINDS = { jumin: "住民税", std: "標準報酬月額", dep: "扶養親族等の数", pay: "基本給" };
KQ.planKey = function(kind, k){ return kind === "std" ? k.premYm : (kind === "pay" ? k.ym : k.payYm); };
KQ.planText = function(p){
  var fm = function(x){ return Math.round(num(x)).toLocaleString("ja-JP"); }, f = KQ.ymLabel(p.from);
  if (p.kind === "jumin") return f + "支払分から 住民税 " + (num(p.june) > 0 && num(p.june) !== num(p.rest) ? fm(p.june) + "円（次の月から " + fm(p.rest) + "円）" : fm(p.rest) + "円");
  if (p.kind === "std") return f + "分から 標準報酬月額 " + fm(p.kenpoStd) + "円" + (num(p.koseiStd) > 0 && num(p.koseiStd) !== num(p.kenpoStd) ? "（厚生年金 " + fm(p.koseiStd) + "円）" : "");
  if (p.kind === "dep") return f + "支払分から 扶養親族等の数 " + num(p.dep) + "人";
  if (p.kind === "pay") return f + "分から 基本給 " + fm(p.base) + "円";
  return "";
};
function plansOf(emp){
  return (emp.plan || []).filter(function(p){ return p && KQ.PLAN_KINDS[p.kind] && /^\d{4}-\d{2}$/.test(String(p.from || "")); })
    .sort(function(a, b){ return a.from < b.from ? -1 : (a.from > b.from ? 1 : 0); });
}
function applyPlan(e, p, key){
  if (p.kind === "jumin") { e.jumin = num(p.rest); e.juminJune = 0; e.juminJuneYm = ""; e.juminFirst = (key === p.from && num(p.june) > 0) ? num(p.june) : 0; }
  else if (p.kind === "std") { e.shaho.kenpoStd = num(p.kenpoStd); e.shaho.koseiStd = num(p.koseiStd); }
  else if (p.kind === "dep") e.dep = p.dep === "" || p.dep == null ? null : num(p.dep);
  else if (p.kind === "pay") { e.base = num(p.base); if (p.payType) e.payType = p.payType; }
}
/* その月の計算に使う社員の情報（予約を当てはめた写し）。k＝{ ym:働いた月, payYm:支払う月, premYm:保険料の月 } */
KQ.empView = function(emp, k){
  var ps = plansOf(emp);
  if (!ps.length) return emp;
  var e = {}, used = [];
  Object.keys(emp).forEach(function(x){ e[x] = emp[x]; });
  e.shaho = {}; Object.keys(emp.shaho || {}).forEach(function(x){ e.shaho[x] = emp.shaho[x]; });
  ps.forEach(function(p){ var key = KQ.planKey(p.kind, k); if (key && p.from <= key) { applyPlan(e, p, key); used.push(p); } });
  e.planUsed = used;
  return e;
};
/* 月を締めた時：もう始まっている予約を、社員の情報に書きこんで、予約から消す。変わった時だけ新しい社員を返す（変わらなければ null） */
KQ.foldPlans = function(emp, k){
  var ps = plansOf(emp), keep = [], hit = false, e = JSON.parse(JSON.stringify(emp));
  if (!ps.length) return null;
  e.shaho = e.shaho || {};
  ps.forEach(function(p){
    var key = KQ.planKey(p.kind, k);
    if (key && p.from <= key) {
      applyPlan(e, p, key); hit = true;
      /* いつの分まで更新したかを残す（年次更新の一覧で「入力済み」と数えるため） */
      e.done = e.done || {}; if (!e.done[p.kind] || e.done[p.kind] < p.from) e.done[p.kind] = p.from;
      /* 住民税の「最初の月だけの金額」は、その月を計算し直す時のために残す（その月にだけ使う） */
      if (p.kind === "jumin" && num(p.june) > 0 && num(p.june) !== num(p.rest)) { e.juminJune = num(p.june); e.juminJuneYm = p.from; }
    } else keep.push(p);
  });
  if (!hit) return null;
  delete e.juminFirst; delete e.planUsed;
  e.plan = keep;
  return e;
};

/* ================= 給与の計算（1人・1か月）=================
   emp＝社員、att＝時間のまとめ（aggregate の1人分）、ctx＝{ settings, ym, manual }
   manual＝その月だけ手で入れたもの { items:{手当のid:金額}, tax:所得税, yukyu:有給の日数, memo }
   返すもの：{ pay:[], ded:[], gross, taxable, nontax, dedTotal, net, unit, warn:[] … }
   pay・ded の1行＝{ id, name, amount, auto(自動で出た金額), note(計算の内訳), edited(手修正) } */
KQ.calcPay = function(emp, att, ctx){
  var S = ctx.settings, ym = ctx.ym, man = ctx.manual || {}, mItems = man.items || {};
  var payDate = KQ.payDate(ym, S), payYm = payDate.slice(0, 7), payYear = Number(payDate.slice(0, 4));
  var premYm = (S.company && S.company.shahoMonth === "pay") ? payYm : ym;      /* 何月分の保険料を引くか */
  emp = KQ.empView(emp, { ym: ym, payYm: payYm, premYm: premYm });              /* 予約した変更を当てはめる */
  att = att || KQ.emptyAtt(emp.nippoName || emp.name);
  var std = KQ.stdHours(ym + "-01", S), rule = S.rules || {}, mode = rule.round || "round";
  var yen = function(x){ return KQ.roundYen(x, mode); };
  var fm = function(x){ return Math.round(x).toLocaleString("ja-JP"); };
  var fh = function(x){ return (Math.round(x * 100) / 100).toString(); };
  var items = (S.payItems || []).filter(function(i){ return i.on !== false; });
  var fixedOf = function(id){ return num(emp.fixed && emp.fixed[id]); };
  var warn = [], pay = [], ded = [];
  var base = num(emp.base), type = emp.payType || "daily";

  /* 1時間あたりの金額。baseUnit＝基本給だけ（基本給・有給の計算に使う）／unit＝残業などの「割増の元」
     割増の元には、設定で「残業の元」にした毎月の手当を入れる（月の手当 ÷ 月平均所定労働時間）。日給・時給の人も同じ */
  var unit, baseUnit, unitNote, mh = num(rule.monthHours) || 1;
  var inOT = items.filter(function(i){ return i.type === "fixed" && i.side !== "ded" && i.inOT; })
    .reduce(function(a, i){ return a + fixedOf(i.id); }, 0);
  var plusNote = inOT > 0 ? " ＋ 手当 " + fm(inOT) + "円 ÷ " + rule.monthHours + "時間" : "";
  if (num(emp.unitOverride) > 0) { unit = baseUnit = num(emp.unitOverride); unitNote = "1時間 " + fm(unit) + "円（手で決めた金額）"; }
  else if (type === "monthly") {
    baseUnit = base / mh; unit = (base + inOT) / mh;
    unitNote = "1時間 " + fm(unit) + "円（" + fm(base + inOT) + "円 ÷ " + rule.monthHours + "時間）";
  } else if (type === "hourly") { baseUnit = base; unit = base + inOT / mh; unitNote = inOT > 0 ? "1時間 " + fm(unit) + "円（時給 " + fm(base) + "円" + plusNote + "）" : "時給 " + fm(unit) + "円"; }
  else { baseUnit = base / std; unit = base / std + inOT / mh; unitNote = "1時間 " + fm(unit) + "円（日給 " + fm(base) + "円 ÷ " + std + "時間" + plusNote + "）"; }
  /* 残業などの単価の端数（会社の決まり）。none＝丸めずに合計で丸める */
  var uAt = rule.unitRoundAt || "none", uMode = rule.unitRoundMode || "round";
  var timeAmt = function(mult, h){
    if (uAt === "unit") return yen(KQ.roundYen(unit, uMode) * mult * h);
    if (uAt === "mult") return yen(KQ.roundYen(unit * mult, uMode) * h);
    return yen(unit * mult * h);
  };
  var timeNote = function(mult, h){
    if (uAt === "unit") return fm(KQ.roundYen(unit, uMode)) + "円 × " + mult + " × " + fh(h) + "時間";
    if (uAt === "mult") return fm(KQ.roundYen(unit * mult, uMode)) + "円（" + fm(unit) + "円 × " + mult + "）× " + fh(h) + "時間";
    return fm(unit) + "円 × " + mult + " × " + fh(h) + "時間";
  };
  if (base <= 0) warn.push("基本給（日給・月給・時給）が未入力です");
  /* 法律のめやすに使う「1時間あたり」。月給 ÷（1か月の平均の日数 × その月の1日の時間） */
  var lawH = (num(rule.monthDays) || 1) * std, lawUnit = type === "monthly" ? (base + inOT) / lawH : unit, low = [];
  /* 最低賃金：基本給だけを1時間あたりにして、比べる（通勤・家族手当などは入れない決まり） */
  var mw = KQ.minWage(ym + "-" + pad2(KQ.lastDay(ym)), S);
  var mwUnit = type === "monthly" ? base / lawH : (type === "hourly" ? base : base / std);
  if (mw > 0 && base > 0 && mwUnit < mw) warn.push("基本給の時間単価 " + fm(Math.floor(mwUnit)) + "円が、最低賃金 " + fm(mw) + "円を下回っています（手当を含めて確認してください）");

  var paidDays = man.yukyu != null && man.yukyu !== "" ? num(man.yukyu) : num(att.paidDays);
  var otHours = 0;

  items.forEach(function(it){
    var amount = 0, note = "", show = false;
    if (it.type === "base") {
      show = true;
      if (type === "monthly") { amount = base; note = "月給"; }
      else if (type === "hourly") { amount = yen(baseUnit * att.wdNet); note = "時給 " + fm(base) + "円 × 平日 " + fh(att.wdNet) + "時間"; }
      else { amount = yen(baseUnit * att.wdNet); note = "日給 " + fm(base) + "円 ÷ " + std + "時間 × 平日 " + fh(att.wdNet) + "時間（" + fh(att.wdNet / std) + "日分）"; }
    } else if (it.type === "paidleave") {
      if (type !== "monthly" && paidDays > 0) {
        amount = yen(baseUnit * std * paidDays); note = "有給 " + fh(paidDays) + "日 × " + fm(baseUnit * std) + "円";
      } else if (type === "monthly" && paidDays > 0) { note = "有給 " + fh(paidDays) + "日（月給にふくむ）"; show = true; }
    } else if (it.type === "time") {
      var hrs = it.net === "hd" ? num(att.hdNet) : sumKinds(att.kinds, it.kinds || []);
      if (it.ot) otHours += hrs;
      var fl = it.net === "hd" ? 0 : num(it.flat);
      if (hrs > 0 && fl > 0) {
        /* 一律：1時間いくら。出張の日は、出張の金額（空なら同じ） */
        var ft = num(it.flatTrip) || fl, ht = sumKinds(att.kindsTrip || {}, it.kinds || []), hn = hrs - ht;
        amount = yen(fl * hn + ft * ht);
        note = ft === fl || !ht ? fm(fl) + "円 × " + fh(hrs) + "時間" : (hn > 0 ? fm(fl) + "円 × " + fh(hn) + "時間 ＋ " : "") + "出張 " + fm(ft) + "円 × " + fh(ht) + "時間";
        if (num(it.mult) > 1 && base > 0) { var need = Math.ceil(lawUnit * num(it.mult) * hrs - 1e-6); if (amount < need) { low.push({ id: it.id, name: it.name, amount: amount, need: need }); note += "（法律のめやす " + fm(need) + "円）"; } }
      }
      else if (hrs > 0) { amount = timeAmt(num(it.mult), hrs); note = timeNote(num(it.mult), hrs); if (!(num(it.mult) > 0)) { show = true; warn.push(it.name + "：" + fh(hrs) + "時間ありますが、金額の決まりが未入力です（設定 → 支給・控除項目）"); } }
    } else if (it.type === "count") {
      var cnt = num(att[it.src]);
      var u = emp.unit && emp.unit[it.id] != null && emp.unit[it.id] !== "" ? num(emp.unit[it.id]) : num(it.unit);
      if (cnt > 0) {
        amount = yen(u * cnt); note = fm(u) + "円 × " + fh(cnt) + (it.src === "allow" ? "人" : "回");
        if (it.src === "tripP" && num(att.tripD) > cnt) note += "（移動だけの " + fh(att.tripD - cnt) + "日は付かない）";
        if (u <= 0) { show = true; warn.push(it.name + "：" + fh(cnt) + (it.src === "allow" ? "人" : "回") + "ありますが、1回の金額が0円です（設定 → 手当の一覧で金額を入れるか、「使う」を外します）"); }
      }
      /* 現場ごとの特別な手当を、同じ行に足す（職長 → 職長手当、監督・指揮者 → 監督手当） */
      (att.sp || []).filter(function(x){ return (x.kind === "lead" && it.src === "allowP") || (x.kind === "kan" && it.src === "kanP"); }).forEach(function(x){
        amount += yen(x.unit * x.n); note += (note ? " ＋ " : "") + x.where + " " + fm(x.unit) + "円 × " + fh(x.n) + "日";
      });
      if (it.src === "kanP" && att.noKs && Object.keys(att.noKs).length) { show = true; note += (note ? "　" : "") + "（" + att.noKs[Object.keys(att.noKs)[0]] + "の " + Object.keys(att.noKs).length + "日は、手当の対象外の人です）"; }
    } else if (it.type === "fixed") {
      amount = fixedOf(it.id); note = amount ? "毎月決まった金額" : "";
    } else if (it.type === "absence") {
      if (type === "monthly" && num(att.absentDays) > 0) {
        amount = -yen(base / (num(rule.monthDays) || 1) * att.absentDays);
        note = "月給 ÷ " + rule.monthDays + "日 × 欠勤 " + fh(att.absentDays) + "日";
      }
    } else if (it.type === "lateearly") {
      var le = num(att.late) + num(att.early);
      if (type === "monthly" && le > 0) {
        var lu = rule.lateBase === "base" ? baseUnit : unit;
        amount = -yen(lu * le); note = fm(lu) + "円（月給 ÷ " + rule.monthHours + "時間）× 遅刻・早退 " + fh(le) + "時間";
      }
    } else if (it.type === "manual") {
      note = "その月だけ手で入れる";
    }
    var edited = mItems[it.id] != null && mItems[it.id] !== "";
    var line = { id: it.id, name: it.name, type: it.type, auto: amount, amount: edited ? num(mItems[it.id]) : amount,
      note: note, edited: edited, taxable: it.taxable !== false, koyo: it.koyo !== false };
    if (line.amount !== 0 || edited || show) (it.side === "ded" ? ded : pay).push(line);
  });

  /* 残業が月60時間を超えた分（法律：さらに25％増し） */
  if (rule.ot60 && otHours > 60) {
    var ex = otHours - 60, a60 = timeAmt(0.25, ex);
    var ed60 = mItems.zangyo60 != null && mItems.zangyo60 !== "";
    pay.push({ id: "zangyo60", name: "残業手当（60時間を超えた分）", type: "time", auto: a60, amount: ed60 ? num(mItems.zangyo60) : a60,
      note: timeNote(0.25, ex), edited: ed60, taxable: true, koyo: true });
  }
  if (num(rule.otAlert) > 0 && otHours > num(rule.otAlert)) warn.push("残業が" + fh(otHours) + "時間です（" + rule.otAlert + "時間を超えています）");

  var gross = 0, taxable = 0, koyoBase = 0;
  pay.forEach(function(l){ gross += l.amount; if (l.taxable) taxable += l.amount; if (l.koyo) koyoBase += l.amount; });
  var nontax = gross - taxable;

  /* 保険。何月分を引くか：work＝働いた月の分（翌月払いの会社の通常）／pay＝支払う月の分 */
  var sh = KQ.shaho(emp, premYm, S);
  sh.warn.forEach(function(w){ warn.push(w); });
  var due = KQ.shahoDue(emp, premYm);
  if (!due.due && (sh.kenpo || sh.kaigo || sh.kosei || sh.kodomo)) { sh.kenpo = sh.kaigo = sh.kosei = sh.kodomo = 0; warn.push(due.why); }
  else if (due.due && due.why && (sh.kenpo || sh.kosei)) warn.push(due.why);
  /* 月給の人が、月の途中で入った・退職した時（日割りの決まりは会社ごとなので、知らせるだけ） */
  if (type === "monthly") {
    var lastD = ym + "-" + pad2(KQ.lastDay(ym));
    if (emp.join && String(emp.join).slice(0, 7) === ym && emp.join !== ym + "-01") warn.push(KQ.dLabel(emp.join) + "入社の月給者です。基本給は1か月分で計算しています。日割りにする場合は、基本給を手で修正してください");
    if (emp.leave && String(emp.leave).slice(0, 7) === ym && emp.leave !== lastD) warn.push(KQ.dLabel(emp.leave) + "退職の月給者です。基本給は1か月分で計算しています。日割りにする場合は、基本給を手で修正してください");
  }
  var koyo = emp.koyo ? KQ.koyo(koyoBase, ym, S) : 0;
  var kr = pick(S.rates && S.rates.koyo, ym).v;
  var stat = [
    { id: "s_kenpo",  name: "健康保険",  auto: sh.kenpo,  note: sh.kenpo ? "標準報酬 " + fm(num(emp.shaho.kenpoStd)) + "円 × " + sh.rate.kenpo + "％ ÷ 2" : "" },
    { id: "s_kaigo",  name: "介護保険",  auto: sh.kaigo,  note: sh.kaigo ? "40〜64歳。" + sh.rate.kaigo + "％ ÷ 2" : "" },
    { id: "s_kosei",  name: "厚生年金",  auto: sh.kosei,  note: sh.kosei ? "標準報酬 " + fm(num(emp.shaho.koseiStd) || num(emp.shaho.kenpoStd)) + "円 × " + sh.rate.kosei + "％ ÷ 2" : "" },
    { id: "s_kodomo", name: "子ども・子育て支援金", auto: sh.kodomo, note: sh.kodomo ? "標準報酬 × " + pick(S.rates.kodomo, premYm).v.rate + "％ ÷ 2" : "" },
    { id: "s_koyo",   name: "雇用保険",  auto: koyo, note: koyo ? fm(koyoBase) + "円 × " + (kr ? kr.worker : 0) + " ÷ 1000" : "" }
  ];
  var shahoTotal = 0;
  stat.forEach(function(l){
    l.edited = mItems[l.id] != null && mItems[l.id] !== "";
    l.amount = l.edited ? num(mItems[l.id]) : l.auto;
    l.stat = true;
    shahoTotal += l.amount;
  });

  /* 所得税 */
  var taxBase = Math.max(0, taxable - shahoTotal), tx = KQ.taxTable(payYear), gt = KQ.getsuTable(payYear), taxAuto = 0, taxNote = "";
  var useHyo = rule.taxMethod === "hyo" && !!gt;
  if (emp.taxType === "none") taxNote = "所得税の控除なし";
  else if (emp.taxType === "otsu") {
    if (gt) {
      taxAuto = KQ.getsuTax(taxBase, 0, payYear, true);
      taxNote = "乙欄：社保控除後 " + fm(taxBase) + "円（" + gt.t.name + "の月額表）";
      if (!gt.exact) warn.push(payYear + "年の月額表が未登録です。" + gt.t.name + "の表で計算しています（年次更新）");
    } else if (taxBase < tx.t.otsuUnder) { taxAuto = Math.floor(taxBase * 3.063 / 100); taxNote = "乙欄：" + fm(taxBase) + "円 × 3.063％"; }
    else { taxNote = "乙欄は、税額表を見て手で入力します"; if (man.tax == null || man.tax === "") warn.push("乙欄のため、所得税を手で入力してください"); }
  } else {
    if (emp.dep == null || emp.dep === "") warn.push("扶養人数が未入力です（0人で計算）");
    if (rule.taxMethod === "hyo" && !gt) warn.push("月額表が登録されていないため、計算式（電子計算機の特例）で計算しています（年次更新）");
    if (useHyo) {
      if (!gt.exact) warn.push(payYear + "年の月額表が未登録です。" + gt.t.name + "の表で計算しています（年次更新）");
      taxAuto = KQ.getsuTax(taxBase, num(emp.dep), payYear, false);
      taxNote = "社保控除後 " + fm(taxBase) + "円・扶養 " + num(emp.dep) + "人（" + gt.t.name + "の月額表）";
    } else {
      if (!tx.exact) warn.push(payYear + "年の税額表が未登録です。" + tx.t.name + "の表で計算しています（年次更新）");
      taxAuto = KQ.incomeTaxKou(taxBase, num(emp.dep), payYear);
      taxNote = "社保控除後 " + fm(taxBase) + "円・扶養 " + num(emp.dep) + "人（" + tx.t.name + "の計算式）";
    }
  }
  var taxEdited = man.tax != null && man.tax !== "";
  var taxLine = { id: "s_tax", name: "所得税", auto: taxAuto, amount: taxEdited ? num(man.tax) : taxAuto, note: taxNote, edited: taxEdited, stat: true };

  /* 住民税（市町村からの通知額をそのまま。6月に支払う分だけ金額が違うことがある） */
  var isFirstM = emp.juminJuneYm ? emp.juminJuneYm === payYm : Number(payYm.slice(5)) === 6;      /* 6月に支払う分だけ、金額が違う */
  var jAuto = num(emp.juminFirst) > 0 ? num(emp.juminFirst) : ((isFirstM && num(emp.juminJune) > 0) ? num(emp.juminJune) : num(emp.jumin));
  var jEdited = mItems.s_jumin != null && mItems.s_jumin !== "";
  var jLine = { id: "s_jumin", name: "住民税", auto: jAuto, amount: jEdited ? num(mItems.s_jumin) : jAuto,
    note: jAuto ? "市町村からの通知額" : "", edited: jEdited, stat: true };

  /* 年末調整で、戻る分（マイナス）・足りない分（プラス）。年末調整の画面から入る */
  var nen = (man.nencho != null && man.nencho !== "") ? Math.round(num(man.nencho)) : 0;
  var nLine = { id: "s_nencho", name: "年末調整", auto: nen, amount: nen,
    note: "年末調整の画面で確定した金額。" + (nen < 0 ? "マイナスは還付です（差引支給額が増えます）" : "年税額の不足分です"), edited: false, stat: true, lock: true };
  var dedAll = stat.concat([taxLine, jLine, nLine]).filter(function(l){ return l.amount !== 0 || l.edited; }).concat(ded);
  var dedTotal = dedAll.reduce(function(a, l){ return a + l.amount; }, 0);
  var net = gross - dedTotal;
  if (net < 0) warn.push("差引支給額がマイナスです");

  return { empId: emp.id, name: emp.name, no: emp.no || "", payType: type, ym: ym, payDate: payDate, premYm: premYm,
    unit: unit, unitNote: unitNote, std: std, low: low, pay: pay, ded: dedAll, gross: gross, taxable: taxable, nontax: nontax,
    shahoTotal: shahoTotal, taxBase: taxBase, tax: taxLine.amount, nencho: nen, dedTotal: dedTotal, net: net, paidDays: paidDays,
    otHours: otHours, warn: warn, memo: man.memo || "", dep: emp.dep == null || emp.dep === "" ? null : num(emp.dep), taxType: emp.taxType || "kou",
    plans: (emp.planUsed || []).map(KQ.planText),
    hyojun: { kenpo: num(emp.shaho && emp.shaho.kenpoStd), kosei: num(emp.shaho && emp.shaho.koseiStd) || num(emp.shaho && emp.shaho.kenpoStd) },
    att: { days: att.days, wdNet: att.wdNet, hdNet: att.hdNet, wd: att.wd, hd: att.hd, ot: att.ot, ido: att.ido,
      hayade: num(att.kinds["早出"]), shinya: num(att.kinds["深夜"]), toppatsu: num(att.kinds["突発"]),
      late: att.late, early: att.early, allow: att.allow, kanN: att.kanN, shikiN: att.shikiN, tripD: att.tripD,
      nightD: att.nightD, redD: att.redD, paidDays: paidDays, absentDays: att.absentDays, offMap: att.offMap, kinds: att.kinds } };
};

/* ================= 1か月ぶん（全員）================= */
/* db＝{ settings, employees:{id:emp} }、month＝{ nippo:{rows}, manual:{empId:{…}} }
   返すもの：{ people:[{emp, att, slip, matched}], unmatched:[日報にあるが社員にいない名前], agg } */
KQ.calcMonth = function(db, ym, month){
  var S = db.settings, rows = (month && month.nippo && month.nippo.rows) || [];
  var agg = KQ.aggregate(rows, S), used = {}, people = [];
  var emps = Object.keys(db.employees || {}).map(function(k){ return db.employees[k]; })
    .sort(function(a, b){ return String(a.no || "").localeCompare(String(b.no || ""), "ja", { numeric: true }) || byLen(a.name, b.name); });
  emps.forEach(function(e){
    var key = e.nippoName || e.name, att = agg[key];
    if (att) used[key] = 1;
    if (e.active === false && !att) return;
    if (!att && e.leave && e.leave < ym + "-01") return;                       /* 退職した後の月は、出さない */
    if (!att && e.join && e.join > ym + "-" + pad2(KQ.lastDay(ym))) return;    /* 入る前の月は、出さない */
    var man = (month && month.manual && month.manual[e.id]) || {};
    people.push({ emp: e, att: att || KQ.emptyAtt(key), matched: !!att,
      slip: KQ.calcPay(e, att, { settings: S, ym: ym, manual: man }) });
  });
  var unmatched = Object.keys(agg).filter(function(n){ return !used[n]; }).sort(byLen).map(function(n){ return agg[n]; });
  return { people: people, unmatched: unmatched, agg: agg };
};

/* ================= 一覧表・CSV ================= */
/* 給与計算用の時間の一覧（日報の管理画面の Excel「全員1行ずつ」と同じ列） */
KQ.timeTable = function(people, S, ym){
  var std = KQ.stdHours(ym + "-01", S);
  var head = ["社員番号","氏名"].concat(KQ.PAPER_KINDS).concat(["遅刻","早退","出張(日)","夜勤(日)","休日(日・祝)(回)","合計",
    "人工(÷" + std + ")","出勤日数","有給(日)","欠勤(日)","休み(日数)","職長手当(工数)","監督回数","指揮者回数"]);
  var rows = people.map(function(p){
    var a = p.att, line = [p.emp.no || "", p.emp.name];
    KQ.PAPER_KINDS.forEach(function(k){ line.push(a.kinds[k] ? r1(a.kinds[k]) : ""); });
    line.push(a.late ? r1(a.late) : "", a.early ? r1(a.early) : "", a.tripD || "", a.nightD || "", a.redD || "", r1(a.total),
      Math.round((a.wdNet + a.hdNet) / std * 100) / 100, a.days || "", a.paidDays || "", a.absentDays || "",
      Object.keys(a.offMap).map(function(k){ return k + a.offMap[k]; }).join(" "), r1(a.allow) || "", a.kanN || "", a.shikiN || "");
    return line;
  });
  return [head].concat(rows);
};
/* 支給・控除の一覧表（1人1行。列は、その月に出てきた項目すべて） */
KQ.payTable = function(slips){
  var payIds = [], dedIds = [], names = {};
  slips.forEach(function(s){
    s.pay.forEach(function(l){ if (payIds.indexOf(l.id) < 0) payIds.push(l.id); names[l.id] = l.name; });
    s.ded.forEach(function(l){ if (dedIds.indexOf(l.id) < 0) dedIds.push(l.id); names[l.id] = l.name; });
  });
  var head = ["社員番号","氏名"].concat(payIds.map(function(i){ return names[i]; })).concat(["支給合計"])
    .concat(dedIds.map(function(i){ return names[i]; })).concat(["控除合計","差引支給額"]);
  var body = slips.map(function(s){
    var get = function(list, id){ var l = list.filter(function(x){ return x.id === id; })[0]; return l ? l.amount : 0; };
    return [s.no, s.name].concat(payIds.map(function(i){ return get(s.pay, i); })).concat([s.gross])
      .concat(dedIds.map(function(i){ return get(s.ded, i); })).concat([s.dedTotal, s.net]);
  });
  var total = ["", "合計"];
  for (var c = 2; c < head.length; c++) total.push(body.reduce(function(a, r){ return a + num(r[c]); }, 0));
  return { head: head, body: body, total: total, payCols: payIds.length, dedCols: dedIds.length };
};
KQ.toCsv = function(aoa){
  return "\uFEFF" + aoa.map(function(r){
    return r.map(function(v){
      v = v == null ? "" : String(v);
      return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
    }).join(",");
  }).join("\r\n") + "\r\n";
};

/* ================= 最低賃金 =================
   その日に効いている最低賃金（1時間の円）。設定に、変わった日ごとに足していく */
KQ.minWage = function(ds, S){
  var p = pick(S && S.rules && S.rules.minWage, String(ds));
  return p.v && !p.early ? num(p.v.yen) : 0;
};

/* ================= 金種（現金で渡す時の、お札と硬貨の枚数）================= */
KQ.KINSHU = [10000, 5000, 1000, 500, 100, 50, 10, 5, 1];
KQ.kinshu = function(amount){
  var r = Math.max(0, Math.round(num(amount)));
  return KQ.KINSHU.map(function(k){ var n = Math.floor(r / k); r -= n * k; return n; });
};

/* ================= 賞与（ボーナス）=================
   所得税：国税庁「賞与に対する源泉徴収税額の算出率の表」。前の月の給与（保険を引いた後）と扶養の人数で率を決めて、
   （賞与 − 保険）× 率。1円未満は切り捨て。
   kou[扶養の人数] ＝ 各段の「この金額（千円）未満」。21段目は上がない。rates ＝ 率 × 1000（％） */
KQ.BONUS_TAX = {
  2027: { name: "令和9年分",
    rates: [0, 2042, 4084, 6126, 8168, 10210, 12252, 14294, 16336, 18378, 20420, 22462, 24504, 26546, 28588, 30630, 32672, 35735, 38798, 41861, 45945],
    kou: [
      [87, 100, 263, 313, 346, 375, 405, 436, 520, 607, 686, 717, 755, 797, 857, 925, 1321, 1521, 2621, 3495],
      [112, 253, 292, 349, 376, 404, 432, 466, 520, 622, 707, 742, 781, 824, 885, 956, 1345, 1526, 2645, 3527],
      [147, 279, 325, 380, 402, 429, 460, 495, 528, 637, 730, 766, 807, 851, 913, 986, 1369, 1526, 2669, 3559],
      [185, 300, 357, 408, 427, 454, 487, 519, 553, 653, 753, 791, 832, 878, 941, 1016, 1394, 1538, 2693, 3590],
      [222, 300, 390, 434, 455, 480, 511, 542, 580, 668, 777, 816, 858, 906, 969, 1047, 1418, 1555, 2716, 3622],
      [255, 308, 415, 460, 482, 505, 533, 567, 607, 683, 800, 840, 884, 933, 997, 1077, 1443, 1555, 2740, 3654],
      [287, 347, 440, 486, 508, 530, 555, 592, 633, 698, 824, 865, 910, 960, 1025, 1108, 1467, 1555, 2764, 3685],
      [320, 387, 466, 510, 532, 555, 580, 617, 660, 710, 847, 889, 936, 988, 1054, 1138, 1491, 1583, 2788, 3717]
    ],
    otsu: [[224, 10210], [296, 20420], [528, 30630], [1118, 38798], [Infinity, 45945]] }
};
KQ.bonusTable = function(year){ return yearPick(KQ.BONUS_TAX, year); };
/* 率（％ × 1000）。prev＝前の月の給与から保険を引いた金額（円） */
KQ.bonusRate = function(prev, dep, taxType, year){
  var T = KQ.bonusTable(year).t, k = num(prev) / 1000, i;
  if (taxType === "otsu") { for (i = 0; i < T.otsu.length; i++) if (k < T.otsu[i][0]) return T.otsu[i][1]; return T.otsu[T.otsu.length - 1][1]; }
  var col = T.kou[Math.min(7, Math.max(0, Math.floor(num(dep))))];
  for (i = 0; i < col.length; i++) if (k < col[i]) return T.rates[i];
  return T.rates[T.rates.length - 1];
};
/* 賞与の計算（1人）。ctx＝{ settings, payDate, prev, manual:{items:{…}, tax} }
   prev＝前の月に支払った給与の「保険を引いた後」の金額。分からない時は null */
KQ.calcBonus = function(emp, amount, ctx){
  var S = ctx.settings, payDate = ctx.payDate, ym = payDate.slice(0, 7), year = Number(payDate.slice(0, 4));
  var man = ctx.manual || {}, mItems = man.items || {}, warn = [], method = S.rules && S.rules.taxMethod;
  emp = KQ.empView(emp, { ym: ym, payYm: ym, premYm: ym });
  var fm = function(x){ return Math.round(x).toLocaleString("ja-JP"); };
  amount = Math.max(0, Math.round(num(amount)));
  var std = Math.floor(amount / 1000) * 1000;       /* 標準賞与額：1,000円未満は切り捨て */
  var sh = { kenpo: 0, kaigo: 0, kosei: 0, kodomo: 0 }, rate = null, R = S.rates || {};
  if (emp.shaho && emp.shaho.on && std > 0) {
    var p = pick(R.shaho, ym);
    if (!p.v) warn.push("保険料率が未入力です（設定 → 保険料率）");
    else {
      rate = p.v;
      if (p.early) warn.push(KQ.ymLabel(ym) + "の保険料率がないため、" + KQ.ymLabel(p.v.from) + "からの料率で計算しています");
      var stdH = Math.min(std, 5730000), stdN = Math.min(std, 1500000);   /* 上限：健康保険は年度の合計573万円、厚生年金は1回150万円 */
      if (std > 1500000) warn.push("賞与が150万円を超えています。厚生年金は150万円で計算しました。健康保険の年度の上限（合計573万円）は、手で確かめてください");
      var kd = pick(R.kodomo, ym), hasK = KQ.kenpoApplies(emp.birth, ym);
      if (hasK && !emp.birth) warn.push("生年月日が未入力のため、介護保険料を計算していません");
      sh = KQ.shahoParts(stdH, stdN, rate, kd.v && !kd.early ? kd.v.rate : 0,
        { kenpo: hasK, kaigo: hasK && !!emp.birth && KQ.kaigoApplies(emp.birth, ym), kosei: KQ.koseiApplies(emp.birth, ym) }, S.rules && S.rules.kodomoRound);
    }
  }
  var koyo = emp.koyo ? KQ.koyo(amount, ym, S) : 0;
  var ded = [
    { id: "s_kenpo",  name: "健康保険", auto: sh.kenpo,  note: sh.kenpo ? "標準賞与額 " + fm(Math.min(std, 5730000)) + "円 × " + rate.kenpo + "％ ÷ 2" : "" },
    { id: "s_kaigo",  name: "介護保険", auto: sh.kaigo,  note: sh.kaigo ? "40〜64歳。" + rate.kaigo + "％ ÷ 2" : "" },
    { id: "s_kosei",  name: "厚生年金", auto: sh.kosei,  note: sh.kosei ? "標準賞与額 " + fm(Math.min(std, 1500000)) + "円 × " + rate.kosei + "％ ÷ 2" : "" },
    { id: "s_kodomo", name: "子ども・子育て支援金", auto: sh.kodomo, note: sh.kodomo ? "標準賞与額 × " + pick(R.kodomo, ym).v.rate + "％ ÷ 2" : "" },
    { id: "s_koyo",   name: "雇用保険", auto: koyo, note: koyo ? fm(amount) + "円 × " + pick(R.koyo, ym).v.worker + " ÷ 1000" : "" }
  ];
  var shahoTotal = 0;
  ded.forEach(function(l){ l.edited = mItems[l.id] != null && mItems[l.id] !== ""; l.amount = l.edited ? num(mItems[l.id]) : l.auto; l.stat = true; shahoTotal += l.amount; });
  var base = Math.max(0, amount - shahoTotal), tx = KQ.bonusTable(year), prev = ctx.prev, taxAuto = 0, taxNote = "", dep = num(emp.dep);
  if (amount > 0 && !tx.exact) warn.push(year + "年の賞与の税率表が未登録です。" + tx.t.name + "の表で計算しています");
  if (emp.taxType === "none") taxNote = "所得税の控除なし";
  else if (amount <= 0) taxNote = "";
  else if (prev == null || prev === "" || num(prev) <= 0) {
    if (emp.taxType === "otsu") { taxNote = "前月の給与がない乙欄は、手で入力します"; warn.push("前月の給与が不明のため、所得税を計算できません。手で入力してください"); }
    else { taxAuto = KQ.incomeTaxKou(base / 6, dep, year, method) * 6; taxNote = "前月の給与がないため、月額表で計算（" + fm(base) + "円 ÷ 6 の税額 × 6）";
      warn.push("前月の給与（社保控除後）が不明です。入力すると、通常の税率表で計算します"); }
  } else if (base > num(prev) * 10 && emp.taxType !== "otsu") {
    taxAuto = Math.max(0, KQ.incomeTaxKou(num(prev) + base / 6, dep, year, method) - KQ.incomeTaxKou(num(prev), dep, year, method)) * 6;
    taxNote = "賞与が前月の給与の10倍を超えるため、月額表で計算";
  } else {
    var r = KQ.bonusRate(prev, dep, emp.taxType, year);
    taxAuto = Math.floor(base * r / 100000);
    taxNote = "社保控除後 " + fm(base) + "円 × " + (r / 1000) + "％（前月 " + fm(prev) + "円・扶養 " + dep + "人・" + tx.t.name + "）";
    if (emp.taxType !== "otsu" && (emp.dep == null || emp.dep === "")) warn.push("扶養人数が未入力です（0人で計算）");
  }
  var taxEdited = man.tax != null && man.tax !== "";
  var taxLine = { id: "s_tax", name: "所得税", auto: taxAuto, amount: taxEdited ? num(man.tax) : taxAuto, note: taxNote, edited: taxEdited, stat: true };
  var all = ded.concat([taxLine]).filter(function(l){ return l.amount !== 0 || l.edited; });
  var dedTotal = all.reduce(function(a, l){ return a + l.amount; }, 0);
  return { empId: emp.id, name: emp.name, no: emp.no || "", payDate: payDate, bonus: true, std: std,
    pay: amount ? [{ id: "bonus", name: "賞与", amount: amount, auto: amount, note: "", taxable: true, koyo: true }] : [],
    ded: all, gross: amount, taxable: amount, nontax: 0, shahoTotal: shahoTotal, taxBase: base, tax: taxLine.amount,
    dedTotal: dedTotal, net: amount - dedTotal, prev: prev == null || prev === "" ? null : num(prev), warn: warn, memo: man.memo || "" };
};

/* ================= 年ごとの表：アプリに入っている分 ＋ 画面から足した分 =================
   law ＝ { tax:{y2028:{…}}, getsu:{…}, bonus:{…} }（設定の law）。同じ年があれば、画面から足した分を使う */
var BUILTIN = { tax: KQ.TAX, bonus: KQ.BONUS_TAX, getsu: {} };
KQ.BUILTIN = BUILTIN;
function mergeYears(base, add){
  var o = {};
  Object.keys(base || {}).forEach(function(y){ o[y] = base[y]; });
  Object.keys(add || {}).forEach(function(k){ var y = Number(String(k).replace(/^y/, "")); if (y && add[k] && typeof add[k] === "object") o[y] = add[k]; });
  return o;
}
KQ.mergeYears = mergeYears;
KQ.setLaw = function(law){
  law = law || {};
  KQ.TAX = mergeYears(BUILTIN.tax, law.tax);
  KQ.BONUS_TAX = mergeYears(BUILTIN.bonus, law.bonus);
  KQ.GETSU = mergeYears(BUILTIN.getsu, law.getsu);
};

return KQ;
});
