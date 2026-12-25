/* おまかせ給与 — データのしまい場所
   試用モード（config.js の firebase が null）：このブラウザの中（localStorage）にしまう
   本番（firebase が入っている）：Firebase Realtime Database の data/ の下にしまう。4けたの暗証番号を入れて「使えるパソコン」に登録されたパソコンだけ

   データの形（どちらのモードも同じ）
     meta      … { v, demo }
     settings  … 会社の決まり・手当の一覧・保険の率
     employees … { 社員のid: 社員 }
     months    … { "2027-01": { status:"open"|"closed", nippo:{rows,at,src}, manual:{社員のid:{items,tax,yukyu,memo}}, final:{at,by,people} } }
     log       … 変更の記録 */
(function () {
"use strict";
var CFG = window.KQ_CONFIG || {};
var LS_KEY = "omakase-kyuyo.v1";
var Store = { mode: "local", db: null, user: null, canSave: true, onError: function(){} };
var loaded = {}, fbRoot = null, fbAuth = null, fbDb = null;

function clean(v){ return v === undefined ? null : JSON.parse(JSON.stringify(v)); }
function emptyDb(){ return { meta: { v: 1, demo: false }, settings: KQ.defaultSettings(), employees: {}, months: {}, bonuses: {}, nencho: {}, log: [] }; }
/* Firebase は空の入れ物を消し、並びを {0:…,1:…} で返すことがある。いつも同じ形にそろえる */
function arr(v){ if (Array.isArray(v)) return v.filter(function(x){ return x != null; }); if (v && typeof v === "object") return Object.keys(v).map(function(k){ return v[k]; }); return []; }
/* 並びの中の並びまで、形をそろえる（数字だけのキーの入れ物は、並びに戻す） */
function deepArr(v){
  if (Array.isArray(v)) return v.map(deepArr);
  if (v && typeof v === "object") {
    var ks = Object.keys(v);
    if (ks.length && ks.every(function(k){ return /^\d+$/.test(k); })) return ks.sort(function(a, b){ return a - b; }).map(function(k){ return deepArr(v[k]); });
    var o = {}; ks.forEach(function(k){ o[k] = deepArr(v[k]); }); return o;
  }
  return v;
}
/* 年次更新で足した表。保存先が空の並びを消してしまうので、足りない並びを戻す */
function fixLaw(law){
  law = deepArr(law || {});
  var need = { tax: ["kojo", "kiso", "rate"], getsu: ["rows", "top", "otsuTop"], bonus: ["rates", "kou", "otsu"], nencho: ["basic", "rate"] };
  Object.keys(need).forEach(function(kind){
    var m = law[kind]; if (!m || typeof m !== "object") { delete law[kind]; return; }
    Object.keys(m).forEach(function(y){
      var t = m[y]; if (!t || typeof t !== "object") { delete m[y]; return; }
      need[kind].forEach(function(k){ if (!Array.isArray(t[k])) t[k] = []; });
      if (kind === "nencho") { t.salary = t.salary || {}; if (!Array.isArray(t.salary.low)) t.salary.low = []; }
      if (kind === "bonus") { while (t.kou.length < 8) t.kou.push([]); }
    });
  });
  return law;
}
function fixSettings(s){
  var d = KQ.defaultSettings();
  s = s || d;
  s.company = Object.assign({}, d.company, s.company);
  s.rules = Object.assign({}, d.rules, s.rules);
  s.rules.dayHours = arr(s.rules.dayHours); s.rules.yakuin = arr(s.rules.yakuin);
  s.rules.minWage = arr(s.rules.minWage);
  s.rules.holidayAdd = arr(s.rules.holidayAdd); s.rules.holidayDel = arr(s.rules.holidayDel);
  s.rules.special = arr(s.rules.special);
  s.law = fixLaw(s.law);
  s.nippoSkip = arr(s.nippoSkip);   /* 日報の名簿にいるが、給与の対象外にした人の名前 */
  s.payItems = arr(s.payItems); if (!s.payItems.length) s.payItems = d.payItems;
  /* 前の設定の数え方の名前を、給料用（現場ごとの特別な手当・移動だけの日を分けたもの）に読みかえる */
  var SRC = { allow: "allowP", kanN: "kanP", shikiN: "shikiP", tripD: "tripP" };
  s.payItems.forEach(function(i){ if (i.kinds) i.kinds = arr(i.kinds); if (i.type === "count" && SRC[i.src]) i.src = SRC[i.src]; });
  s.rates = s.rates || {};
  ["shaho", "kodomo", "koyo", "kyoshutsu", "rosai"].forEach(function(k){ s.rates[k] = arr(s.rates[k]); if (!s.rates[k].length && d.rates[k]) s.rates[k] = d.rates[k]; });
  return s;
}
function fixMonth(m){
  m = m || {};
  m.status = m.status || "open";
  m.manual = m.manual || {};
  if (m.nippo) { m.nippo.rows = arr(m.nippo.rows); if (m.nippo.upd) m.nippo.upd.names = arr(m.nippo.upd.names); }
  if (m.final) m.final.people = arr(m.final.people);
  if (m.check) m.check.rows = m.check.rows || {};
  return m;
}
function fixDb(db){
  db.meta = db.meta || { v: 1 };
  /* 使い始めた月。これより前に切りかわった「毎年の更新」は、未入力として知らせない */
  if (!db.meta.since) { var now = new Date(); db.meta.since = now.getFullYear() + "-" + (now.getMonth() < 9 ? "0" : "") + (now.getMonth() + 1); }
  db.settings = fixSettings(db.settings);
  if (window.KQ_LAW) window.KQ_LAW.apply(db.settings);
  db.employees = db.employees || {};
  Object.keys(db.employees).forEach(function(k){
    var e = db.employees[k];
    db.employees[k] = Object.assign(KQ.newEmployee(k), e, { shaho: Object.assign({ on: true, kenpoStd: 0, koseiStd: 0 }, e.shaho), fixed: e.fixed || {}, unit: e.unit || {}, plan: arr(e.plan), done: e.done || {} });
  });
  db.months = db.months || {};
  Object.keys(db.months).forEach(function(k){ db.months[k] = fixMonth(db.months[k]); });
  db.bonuses = db.bonuses || {};
  Object.keys(db.bonuses).forEach(function(k){
    var b = db.bonuses[k]; b.id = b.id || k; b.rows = b.rows || {}; b.status = b.status || "open";
    if (b.final) { b.final.people = arr(b.final.people); b.final.people.forEach(function(p){ p.slip.pay = arr(p.slip.pay); p.slip.ded = arr(p.slip.ded); p.slip.warn = arr(p.slip.warn); }); }
  });
  db.nencho = db.nencho || {};
  Object.keys(db.nencho).forEach(function(y){
    db.nencho[y] = db.nencho[y] || {};
    Object.keys(db.nencho[y]).forEach(function(id){
      var r = db.nencho[y][id] && db.nencho[y][id].done && db.nencho[y][id].done.result;
      if (r) { r.steps = arr(r.steps); r.warn = arr(r.warn); r.dep = r.dep || { lines: [], total: 0 }; r.dep.lines = arr(r.dep.lines); }
    });
  });
  db.log = arr(db.log);
  return db;
}

/* ---------- 試用モード ---------- */
function initLocal(){
  var raw = null, db = null;
  try { raw = localStorage.getItem(LS_KEY); } catch (e) { Store.canSave = false; }
  if (raw) { try { db = JSON.parse(raw); } catch (e) { db = null; } }
  if (!db || !db.settings) db = KQ_SAMPLE.build();
  Store.db = fixDb(db);
  Store.mode = "local";
  return Promise.resolve();
}
function saveLocal(){
  /* 直すたびに、すぐ保存する（直してすぐ画面を閉じても消えないように） */
  if (!Store.canSave) return;
  try { localStorage.setItem(LS_KEY, JSON.stringify(Store.db)); }
  catch (e) { Store.canSave = false; Store.onError("このブラウザには保存できませんでした（入りきらないか、保存が止められています）。画面を閉じると、入れたものが消えます。"); }
}

/* ---------- 本番（Firebase）---------- */
function loadScript(src){
  return new Promise(function(res, rej){
    var s = document.createElement("script"); s.src = src; s.onload = res;
    s.onerror = function(){ rej(new Error("読み込めませんでした：" + src)); };
    document.head.appendChild(s);
  });
}
function initFirebase(){
  var base = "https://www.gstatic.com/firebasejs/8.10.1/";
  return loadScript(base + "firebase-app.js")
    .then(function(){ return loadScript(base + "firebase-auth.js"); })
    .then(function(){ return loadScript(base + "firebase-database.js"); })
    .then(function(){
      firebase.initializeApp(CFG.firebase);
      fbAuth = firebase.auth();
      fbDb = firebase.database();
      fbRoot = fbDb.ref("data");
      Store.mode = "firebase";
      /* 1回登録したパソコンは覚えておく。そのかわり、開くたびに4けたの暗証番号をたずねる（app.js の gate） */
      return fbAuth.setPersistence(firebase.auth.Auth.Persistence.LOCAL);
    })
    .then(function(){
      return new Promise(function(res){ var off = fbAuth.onAuthStateChanged(function(u){ Store.user = u; off(); res(); }); });
    });
}
/* ---------- 4けたの暗証番号だけで開ける ----------
   メールもパスワードも使わない。はじめてのパソコンでも、番号が合えば、その場で「使えるパソコン」に登録される。
   ・番号そのものは、プログラムにもデータベースにも書かない。data/lock に { salt, hash }（元に戻せない形）だけを置く
   ・はじめてのパソコンの番号が合っているかは、画面ではなく、データベースの守りのルール（database.rules.json）が決める。
     画面のプログラムを書きかえても、番号が合わなければ、中のデータは1つも読めない
   ・4けたは1万通りしかないので、はじめてのパソコンからのまちがいは、全部合わせて10回まで（gate/try の n）。
     10回になると新しいパソコンの受付が止まり、登録ずみのパソコンで元に戻すまで、だれも登録できない */
var PIN_MAX = 5, JOIN_MAX = 10, K_FAIL = "omakase-kyuyo.pinfail", K_JOIN = "omakase-kyuyo.joinfail", K_OPEN = "omakase-kyuyo.open";
Store.JOIN_MAX = JOIN_MAX;
function kv(st, k, v){ try { var s = window[st]; if (v === undefined) return s.getItem(k); if (v === null) s.removeItem(k); else s.setItem(k, v); } catch (e) {} return null; }
function uid(){ return Store.user ? String(Store.user.uid || Store.user.email) : ""; }
function hex(buf){ return Array.prototype.map.call(new Uint8Array(buf), function(b){ return ("0" + b.toString(16)).slice(-2); }).join(""); }
function pinHash(pin, salt){
  var enc = new TextEncoder();
  return crypto.subtle.importKey("raw", enc.encode(String(pin)), "PBKDF2", false, ["deriveBits"])
    .then(function(k){ return crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode(salt), iterations: 210000 }, k, 256); }).then(hex);
}
Store.pinOk = function(pin){ return /^\d{4}$/.test(String(pin || "")); };
Store.getLock = function(){ return fbRoot.child("lock").once("value").then(function(s){ var v = s.val(); return v && v.salt && v.hash ? v : null; }); };
Store.setPin = function(pin){
  if (!Store.pinOk(pin)) return Promise.reject(new Error("数字4けたで入れてください"));
  var salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  return pinHash(pin, salt).then(function(h){ return fbRoot.child("lock").set({ salt: salt, hash: h }); }).then(function(){ Store.markOpen(); });
};
/* 登録ずみのパソコンで、番号をたしかめる。返すもの：{ ok } か { ok:false, left:あと何回 }。続けて5回まちがえたら、このパソコンの登録を外す */
Store.checkPin = function(pin, lock){
  var n = Number(kv("localStorage", K_FAIL)) || 0;
  return pinHash(pin, lock.salt).then(function(h){
    if (h === lock.hash) { Store.markOpen(); return { ok: true }; }
    n++; kv("localStorage", K_FAIL, String(n));
    if (n < PIN_MAX) return { ok: false, left: PIN_MAX - n };
    kv("localStorage", K_FAIL, null);
    return Store.leave().then(function(){ return { ok: false, left: 0 }; });
  });
};
/* このパソコンの登録を外す */
Store.leave = function(){
  var me = uid();
  return fbDb.ref("devices/" + me).remove().catch(function(){}).then(function(){
    kv("sessionStorage", K_OPEN, null); Store.user = null; Store.db = null; loaded = {};
    return fbAuth.signOut();
  });
};
function stamp(){ return firebase.database.ServerValue.TIMESTAMP; }
function read1(path){ return fbDb.ref(path).once("value").then(function(s){ return s.val(); }); }
function denied(e){ return !!e && /permission.denied/i.test(String(e.code || e.message || "")); }
Store.denied = denied;
/* 番号を1回出す。ルールが「回数を1つふやすこと」と「10回まで」を守らせる。ほかのパソコンと同時だった時は、数え直してもう一度。返すもの：何回目か（0＝受付が止まっている） */
function tryPin(h, again){
  return read1("gate/try/n").then(function(n){
    n = Number(n) || 0;
    if (n >= JOIN_MAX) return 0;
    return fbDb.ref("gate/try").set({ n: n + 1, uid: uid(), h: h, at: stamp() }).then(function(){ return n + 1; }, function(e){
      if (denied(e) && again > 0) return tryPin(h, again - 1);
      throw e;
    });
  });
}
function kindOf(){ var u = navigator.userAgent; return /iPhone|iPad/.test(u) ? "iPhone・iPad" : (/Android/.test(u) ? "Android" : (/Windows/.test(u) ? "Windows" : (/Mac/.test(u) ? "Mac" : "ほか"))); }
/* はじめてのパソコン：番号が合えば「使えるパソコン」に登録する。
   返すもの：{ ok } か { ok:false, left } か { ok:false, closed:true }（受付が止まっている）か { ok:false, none:true }（番号がまだ決まっていない） */
Store.join = function(pin){
  var mine = Number(kv("localStorage", K_JOIN)) || 0;
  return (Store.user ? Promise.resolve() : fbAuth.signInAnonymously().then(function(c){ Store.user = c.user; }))
    .then(function(){ return read1("data/lock/salt"); })
    .then(function(salt){
      if (!salt) return { ok: false, none: true };
      return pinHash(pin, salt).then(function(h){ return tryPin(h, 3); }).then(function(n){
        if (!n) return { ok: false, closed: true };
        return fbDb.ref("devices/" + uid()).set({ at: stamp(), last: stamp(), name: "パソコン", kind: kindOf(), fresh: true }).then(function(){
          /* 合っていた。自分のまちがいの分だけ、回数を戻す（ほかの人のまちがいは、残して知らせる） */
          var rest = Math.max(0, n - 1 - mine);
          kv("localStorage", K_JOIN, null);
          Store.markOpen();
          return fbDb.ref("gate/try").set(rest ? { n: rest, uid: "-", h: "-", at: stamp() } : null).catch(function(){}).then(function(){ return { ok: true }; });
        }, function(e){
          if (!denied(e)) throw e;
          kv("localStorage", K_JOIN, String(mine + 1));
          return n >= JOIN_MAX ? { ok: false, closed: true } : { ok: false, left: JOIN_MAX - n };
        });
      });
    });
};
/* 使えるパソコンの一覧と、番号のまちがいの回数。開いた時に読む */
Store.devices = {}; Store.tries = 0;
Store.loadGate = function(){
  if (Store.mode !== "firebase") return Promise.resolve();
  return Promise.all([read1("devices"), read1("gate/try/n")]).then(function(r){ Store.devices = r[0] || {}; Store.tries = Number(r[1]) || 0; });
};
Store.me = uid;
/* 開いた時：このパソコンに名前をつけて、使った日を残す */
Store.enter = function(){
  if (Store.mode !== "firebase") return Promise.resolve();
  return Store.loadGate().then(function(){
    var me = uid(), d = Store.devices[me], up = { last: stamp() };
    if (!d) up = { at: stamp(), last: stamp(), name: "パソコン", kind: kindOf(), adm: true };
    if (!d || d.name === "パソコン") {
      var used = {}, i = 1;
      Object.keys(Store.devices).forEach(function(k){ used[Store.devices[k].name] = 1; });
      while (used["パソコン" + i]) i++;
      up.name = "パソコン" + i;
    }
    Store.devices[me] = Object.assign({}, d, up, { last: Date.now(), at: d ? d.at : Date.now() });
    return fbDb.ref("devices/" + me).update(up);
  });
};
Store.setDevice = function(id, up){
  if (up) Object.assign(Store.devices[id], up); else delete Store.devices[id];
  return up ? fbDb.ref("devices/" + id).update(up) : fbDb.ref("devices/" + id).remove();
};
Store.resetTries = function(){ Store.tries = 0; return fbDb.ref("gate/try").remove(); };
/* このタブを開いているあいだは、読み直しても番号をたずねない */
Store.markOpen = function(){ kv("localStorage", K_FAIL, null); kv("sessionStorage", K_OPEN, uid()); };
Store.isOpen = function(){ return !!uid() && kv("sessionStorage", K_OPEN) === uid(); };
Store.lockNow = function(){ kv("sessionStorage", K_OPEN, null); Store.db = null; loaded = {}; };

/* 番号で開いたあとに、設定と社員を読む。はじめての時は、空のデータを作る */
Store.loadAll = function(){
  if (Store.mode !== "firebase") return Promise.resolve();
  return Promise.all(["meta", "settings", "employees", "bonuses", "nencho"].map(function(k){ return fbRoot.child(k).once("value"); }))
    .then(function(s){
      var db = { meta: s[0].val(), settings: s[1].val(), employees: s[2].val() || {}, bonuses: s[3].val() || {}, nencho: s[4].val() || {}, months: {}, log: [] };
      var first = !db.settings;
      Store.db = fixDb(first ? emptyDb() : db);
      loaded = {};
      if (first) return fbRoot.update({ meta: Store.db.meta, settings: clean(Store.db.settings) });
    });
};

/* ---------- どちらのモードでも同じ使い方 ---------- */
Store.init = function(){ return CFG.firebase ? initFirebase() : initLocal(); };
Store.loadMonth = function(ym){
  if (Store.mode !== "firebase" || loaded[ym]) return Promise.resolve();
  return fbRoot.child("months/" + ym).once("value").then(function(s){
    if (s.val()) Store.db.months[ym] = fixMonth(s.val());
    loaded[ym] = true;
  });
};
/* 自動で書きこむ前に、サーバーの今の中身を読み直す（別のパソコンで締めた・直したあとに、古い中身で上書きしないため） */
Store.reloadMonth = function(ym){
  if (Store.mode !== "firebase") return Promise.resolve();
  return fbRoot.child("months/" + ym).once("value").then(function(s){
    if (s.val()) Store.db.months[ym] = fixMonth(s.val()); else delete Store.db.months[ym];
    loaded[ym] = true;
  });
};
Store.reloadEmployees = function(){
  if (Store.mode !== "firebase") return Promise.resolve();
  return fbRoot.child("employees").once("value").then(function(s){ Store.db.employees = s.val() || {}; fixDb(Store.db); });
};
/* その月を、もう読んであるか（試用モードは、いつも全部ある） */
Store.has = function(ym){ return Store.mode !== "firebase" || !!loaded[ym]; };
Store.loadMonths = function(list){
  var seen = {};
  return Promise.all((list || []).filter(function(ym){ if (seen[ym]) return false; seen[ym] = 1; return true; }).map(Store.loadMonth));
};
/* path＝["months","2027-01","manual","e1"] のような並び。value が null なら消す */
Store.set = function(path, value){
  var o = Store.db, i;
  for (i = 0; i < path.length - 1; i++) { if (o[path[i]] == null || typeof o[path[i]] !== "object") o[path[i]] = {}; o = o[path[i]]; }
  if (value == null) delete o[path[path.length - 1]]; else o[path[path.length - 1]] = value;
  if (path[0] === "settings" && window.KQ_LAW) window.KQ_LAW.apply(Store.db.settings);     /* 表や祝日を直したら、すぐ計算に使う */
  if (Store.mode === "firebase") {
    return fbRoot.child(path.join("/")).set(clean(value)).catch(function(e){
      Store.onError(denied(e) ? "保存できませんでした。このパソコンの登録が外されています。画面をロックして、番号を入れ直してください。" : "保存できませんでした。インターネットを確かめてください。（" + (e && e.code || e) + "）");
      throw e;
    });
  }
  saveLocal();
  return Promise.resolve();
};
Store.who = function(){ return Store.mode === "firebase" ? ((Store.devices[uid()] && Store.devices[uid()].name) || "パソコン") : "試し"; };
/* 会社の決まりファイルを入れる（calc.js の companyPlan で作った、入れかえ後の設定） */
Store.applyCompany = function(p){
  Store.db.settings = fixSettings(p.S); if (window.KQ_LAW) window.KQ_LAW.apply(Store.db.settings);
  p.emps.forEach(function(k){ Store.db.employees[k].payType = "monthly"; });
  if (Store.mode === "firebase") {
    var up = { settings: clean(Store.db.settings) };
    p.emps.forEach(function(k){ up["employees/" + k + "/payType"] = "monthly"; });
    return fbRoot.update(up);
  }
  saveLocal(); return Promise.resolve();
};
Store.log = function(what){
  var rec = { at: Date.now(), who: Store.who(), what: what };
  Store.db.log.push(rec);
  if (Store.db.log.length > 300) Store.db.log = Store.db.log.slice(-300);
  if (Store.mode === "firebase") fbRoot.child("log").push(rec).catch(function(){});
  else saveLocal();
};
/* バックアップ：すべてを1つのファイルにする */
Store.exportAll = function(){
  if (Store.mode !== "firebase") return Promise.resolve(clean(Store.db));
  return fbRoot.once("value").then(function(s){ var o = s.val() || {}; delete o.lock; return o; });   /* 暗証番号は、バックアップに入れない */
};
/* バックアップから戻す：今のデータを、ファイルの内容で置き換える */
Store.importAll = function(obj){
  if (!obj || !obj.settings || !obj.settings.payItems) return Promise.reject(new Error("給与アプリのバックアップではないようです"));
  var db = fixDb(clean(obj));
  if (Store.mode === "firebase") {
    return Store.getLock().then(function(lock){ var o = clean(db); if (lock) o.lock = lock; return fbRoot.set(o); }).then(function(){ Store.db = db; Store.db.months = {}; loaded = {}; });
  }
  Store.db = db; saveLocal();
  return Promise.resolve();
};
/* 試用モードだけ：サンプルを入れ直す／空にする */
Store.resetLocal = function(kind){
  Store.db = fixDb(kind === "empty" ? emptyDb() : KQ_SAMPLE.build());
  saveLocal();
};

/* ---------- 日報アプリから読む（読むだけ）---------- */
function readNippo(path){
  var url = String(CFG.nippoDbUrl || "").replace(/\/$/, "") + "/" + path + ".json";
  return fetch(url, { cache: "no-store" }).then(function(r){
    if (!r.ok) { var e = new Error("日報アプリから読めませんでした（" + r.status + "）"); e.status = r.status; throw e; }
    return r.json();
  });
}
Store.fetchNippo = function(ym){ return readNippo("nippo/" + ym + "/rows").then(function(v){ return arr(v); }); };
/* 日報の名簿。使う項目だけを取り出す（保存はしない。社員に入れた名前だけが、給与のほうに残る） */
Store.fetchWorkers = function(){
  return readNippo("master/workers").then(function(v){
    v = v || {};
    return Object.keys(v).filter(function(k){ return v[k] && v[k].name; }).map(function(k){
      var w = v[k];
      return { key: k, name: String(w.name).trim(), kubun: w.kubun || "", shozoku: w.shozoku || "", joch: w.joch || "", active: w.active !== false };
    });
  });
};
/* 読めなかった時に、画面に出す言葉 */
Store.nippoErrText = function(e){
  var st = e && e.status;
  if (st === 401 || st === 403) return "日報のデータベースに鍵がかかっていて、読めませんでした（" + st + "）。日報側の守りの設定を確かめてください。";
  if (st) return "日報アプリから読めませんでした（" + st + "）。少し待って、もう一度お試しください。";
  return "日報アプリにつながりませんでした。インターネットを確かめるか、「ファイルから取り込む」を使ってください。";
};
/* ファイルから読む：日報の Firebase の「JSON をエクスポート」で出したファイル。
   どの形でも受ける：すべて／nippo だけ／その月だけ／rows だけ */
Store.rowsFromJson = function(obj, ym){
  if (!obj) return [];
  if (obj.nippo && obj.nippo[ym]) return arr(obj.nippo[ym].rows);
  if (obj[ym] && obj[ym].rows) return arr(obj[ym].rows);
  if (obj.rows) return arr(obj.rows).filter(function(r){ return String(r.d || "").slice(0, 7) === ym; });
  var a = arr(obj);
  return a.length && a[0] && a[0].d ? a.filter(function(r){ return String(r.d || "").slice(0, 7) === ym; }) : [];
};

window.KQ_STORE = Store;
})();
