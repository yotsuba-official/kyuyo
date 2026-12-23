#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""別の言葉（Python）・別の書き方（分数の計算）で、給与を計算し直して、アプリ（calc.js）と1円まで同じかを見る。
   使い方： python3 test/crosscheck.py        （node が要る）
   ・税の表は、アプリの中からは読まない。test/fixtures の CSV（国税庁の表の写し）と、下に書き直した数字を使う。
   ・小数の誤差が出ないように、全部を分数（Fraction）で計算する。"""
import csv, json, os, random, subprocess, sys
from fractions import Fraction as F
from math import floor, ceil

HERE = os.path.dirname(os.path.abspath(__file__))
def rows(name):
    with open(os.path.join(HERE, "fixtures", name), encoding="utf-8") as f:
        return [r for r in csv.reader(f)]
GETSU = [[int(x) for x in r] for r in rows("getsu2027.csv")]
BONUS = rows("bonus2027.csv")

# ---- 国税庁「電算機計算の特例」（令和9年分）。アプリとは別に、もう一度書き写した数字 ----
KOJO = [(169444, F(0), 57500), (299999, F(30, 100), 6667), (549999, F(20, 100), 36667), (708330, F(10, 100), 91667), (None, F(0), 162500)]
KISO = [(2120833, 51667), (2162499, 40000), (2204166, 26667), (2245833, 13334), (None, 0)]
RATE = [(162500, F(5105, 100000), 0), (275000, F(10210, 100000), 8296), (579166, F(20420, 100000), 36374), (750000, F(23483, 100000), 54113),
        (1500000, F(33693, 100000), 130688), (3333333, F(40840, 100000), 237893), (None, F(45945, 100000), 408061)]
PER_DEP = 31667
# ---- 月額表の74万円から上（令和9年分） ----
TOP = [(740000, F(2042, 10000), [71000, 64540, 58060, 51600, 45140, 38670, 32200, 25740]),
       (790000, F(23483, 100000), [81210, 74750, 68270, 61810, 55350, 48880, 42410, 35950]),
       (960000, F(33693, 100000), [121130, 114670, 108200, 101730, 95270, 88800, 82330, 75870]),
       (1720000, F(4084, 10000), [377200, 370740, 364270, 357800, 351340, 344870, 338400, 331940]),
       (2130000, F(4084, 10000), [549410, 542950, 536470, 530010, 523550, 517080, 510610, 504150]),
       (2170000, F(4084, 10000), [571190, 564730, 558250, 551790, 545330, 538850, 532390, 525930]),
       (2210000, F(4084, 10000), [592970, 586500, 580030, 573570, 567100, 560630, 554170, 547710]),
       (2250000, F(4084, 10000), [614740, 608280, 601810, 595350, 588880, 582410, 575950, 569480]),
       (3500000, F(45945, 100000), [1125240, 1118780, 1112310, 1105850, 1099380, 1092910, 1086450, 1079980])]
OTSU_TOP = [(740000, 259000, F(4084, 10000)), (1720000, 659300, F(45945, 100000))]

def half_down(x):            # 50銭以下は切り捨て、50銭を超えたら切り上げ
    q = floor(x); return q + 1 if x - q > F(1, 2) else q
def rnd(x, mode="round"):    # 四捨五入（0.5は切り上げ）／切り上げ／切り捨て
    return ceil(x) if mode == "ceil" else (floor(x) if mode == "floor" else floor(x + F(1, 2)))

def tax_formula(a, dep):
    a = int(a)
    if a <= 0: return 0
    kojo = next(ceil(a * r) + add for lim, r, add in KOJO if lim is None or a <= lim)
    kiso = next(v for lim, v in KISO if lim is None or a <= lim)
    b = a - kojo - PER_DEP * dep - kiso
    if b <= 0: return 0
    r, sub = next((r, sub) for lim, r, sub in RATE if lim is None or b <= lim)
    t = b * r - sub
    return 0 if t <= 0 else int(floor(t / 10 + F(1, 2)) * 10)      # 10円未満は四捨五入
def tax_table(a, dep, otsu=False):
    a = int(a)
    if a <= 0: return 0
    d7 = min(dep, 7)
    if a < GETSU[0][0]: return floor(F(a) * F(3063, 100000)) if otsu else 0
    for r in GETSU:
        if r[0] <= a < r[1]:
            return r[10] if otsu else max(0, r[2 + d7] - 1610 * (dep - d7))
    if otsu:
        at, base, rate = [x for x in OTSU_TOP if a >= x[0]][-1]
        return floor(base + (a - at) * rate)
    at, rate, cols = [x for x in TOP if a >= x[0]][-1]
    return max(0, floor(cols[d7] + (a - at) * rate) - 1610 * (dep - d7))
def bonus_rate(prev, dep):   # ％ × 1000
    k = F(prev, 1000)
    for r in BONUS:
        lim = r[2 + dep * 2]
        if lim == "" or k < int(lim): return round(float(r[0]) * 1000)

def age_on(birth, ym):       # その月に、その年れいになっているか（誕生日の前の日に年をとる）
    by, bm, bd = map(int, birth.split("-")); y, m = map(int, ym.split("-"))
    def reach(age):
        import datetime
        d = datetime.date(by + age, bm, bd) - datetime.timedelta(days=1)
        return "%04d-%02d" % (d.year, d.month)
    return lambda age: ym >= reach(age)

def expect(c):
    std_h, mh = 7, F(14875, 100)
    base = c["base"]; t = c["payType"]
    unit = F(base, std_h) if t == "daily" else (F(base) / mh if t == "monthly" else F(base))
    pay = base if t == "monthly" else rnd(unit * F(str(c["wd"])))
    def time_amt(mult, h):
        mult, h = F(str(mult)), F(str(h))
        if c["uAt"] == "unit": return rnd(rnd(unit, c["uMode"]) * mult * h)
        if c["uAt"] == "mult": return rnd(rnd(unit * mult, c["uMode"]) * h)
        return rnd(unit * mult * h)
    ot = F(str(c["ot"]))
    zan = time_amt("1.25", ot) if ot > 0 else 0
    zan60 = time_amt("0.25", ot - 60) if ot > 60 else 0
    gross = pay + zan + zan60
    ym = "2027-02"; has = age_on(c["birth"], ym)
    std = c["std"]; stdk = min(max(std, 88000), 650000)
    kenpo = kaigo = kodomo = kosei = 0
    rk, rg, rc, rn = F(998, 10000), F(162, 10000), F(23, 10000), F(183, 1000)
    if not has(75):
        kenpo = half_down(std * rk / 2)
        kg = has(40) and not has(65)
        if c["kd"] == "each":
            kodomo = half_down(std * rc / 2); kaigo = half_down(std * (rk + rg) / 2) - kenpo if kg else 0
        else:
            hk = half_down(std * (rk + rc) / 2); kodomo = hk - kenpo
            kaigo = half_down(std * (rk + rc + rg) / 2) - hk if kg else 0
    if not has(70): kosei = half_down(stdk * rn / 2)
    koyo = half_down(gross * F(6, 1000))
    shaho = kenpo + kaigo + kodomo + kosei + koyo
    tb = max(0, gross - shaho)
    if c["taxType"] == "otsu": tax = tax_table(tb, 0, True)
    elif c["method"] == "hyo": tax = tax_table(tb, c["dep"])
    else: tax = tax_formula(tb, c["dep"])
    net = gross - shaho - tax - c["jumin"]
    return {"gross": gross, "kenpo": kenpo, "kaigo": kaigo, "kodomo": kodomo, "kosei": kosei, "koyo": koyo, "tax": tax, "net": net}

STD = [58000, 68000, 78000, 88000, 98000, 104000, 110000, 118000, 126000, 134000, 142000, 150000, 160000, 170000, 180000, 190000, 200000, 220000, 240000, 260000,
       280000, 300000, 320000, 340000, 360000, 380000, 410000, 440000, 470000, 500000, 530000, 560000, 590000, 620000, 650000, 680000, 710000, 750000, 790000, 830000,
       880000, 930000, 980000, 1030000, 1090000, 1150000, 1210000, 1270000, 1330000, 1390000]
def cases(n, seed=20270115):
    rg = random.Random(seed); out = []
    for i in range(n):
        t = rg.choice(["daily", "daily", "monthly", "hourly"])
        base = {"daily": rg.randrange(9000, 30001, rg.choice([1, 100, 500])), "monthly": rg.randrange(180000, 900001, rg.choice([1, 1000])), "hourly": rg.randrange(1093, 3001)}[t]
        out.append({"payType": t, "base": base, "wd": rg.randrange(0, 321) / 2, "ot": rg.choice([0, 0, rg.randrange(0, 361) / 4]), "dep": rg.choice([0, 0, 1, 1, 2, 3, 4, 8]),
                    "birth": rg.choice(["1995-06-15", "1985-06-15", "1987-03-01", "1962-02-01", "1960-06-15", "1955-06-15", "1950-06-15"]), "std": rg.choice(STD), "jumin": rg.choice([0, 7300, 12400, 28500]),
                    "method": rg.choice(["denshi", "hyo"]), "kd": rg.choice(["sum", "sum", "each"]), "uAt": rg.choice(["none", "none", "unit", "mult"]), "uMode": rg.choice(["round", "ceil", "floor"]),
                    "taxType": rg.choice(["kou"] * 9 + ["otsu"])})
    return out

NODE = r"""
const DIR = process.argv[process.argv.length - 1]; const KQ = require(DIR + "/calc.js"); require(DIR + "/law.js");
const cs = JSON.parse(require("fs").readFileSync(0, "utf8")), out = [];
for (const c of cs) {
  const S = KQ.defaultSettings(); S.rules.taxMethod = c.method; S.rules.kodomoRound = c.kd; S.rules.unitRoundAt = c.uAt; S.rules.unitRoundMode = c.uMode;
  const e = Object.assign(KQ.newEmployee("x"), { name: "x", payType: c.payType, base: c.base, dep: c.dep, birth: c.birth, jumin: c.jumin, koyo: true, taxType: c.taxType });
  e.shaho = { on: true, kenpoStd: c.std, koseiStd: Math.min(Math.max(c.std, 88000), 650000) };
  const att = KQ.emptyAtt("x"); att.wdNet = c.wd; att.kinds = c.ot ? { "工場残業": c.ot } : {}; att.ot = c.ot;
  const s = KQ.calcPay(e, att, { settings: S, ym: "2027-02", manual: {} }), a = id => { const l = s.ded.find(x => x.id === id); return l ? l.amount : 0; };
  out.push({ gross: s.gross, kenpo: a("s_kenpo"), kaigo: a("s_kaigo"), kodomo: a("s_kodomo"), kosei: a("s_kosei"), koyo: a("s_koyo"), tax: a("s_tax"), net: s.net });
}
const T = [], B = [];
for (let a = 60000; a <= 3700000; a += 487) for (let d = 0; d <= 8; d++) T.push([a, d, KQ.incomeTaxKou(a, d, 2027), KQ.getsuTax(a, d, 2027, false), KQ.getsuTax(a, 0, 2027, true)]);
for (let p = 50000; p <= 3800000; p += 1777) for (let d = 0; d <= 7; d++) B.push([p, d, KQ.bonusRate(p, d, "kou", 2027)]);
console.log(JSON.stringify({ out, T, B }));
"""
def main():
    n = int(sys.argv[1]) if len(sys.argv) > 1 else 4000
    cs = cases(n)
    res = subprocess.run(["node", "-e", NODE, os.path.dirname(HERE)], input=json.dumps(cs), capture_output=True, text=True)
    if res.returncode: print(res.stderr); sys.exit(2)
    got = json.loads(res.stdout); bad = 0; shown = 0
    for c, g in zip(cs, got["out"]):
        e = expect(c)
        if any(int(e[k]) != int(g[k]) for k in e):
            bad += 1
            if shown < 5: shown += 1; print("× ちがう", c, "\n   Python:", {k: int(v) for k, v in e.items()}, "\n   アプリ:", g)
    print(("○" if not bad else "×"), "給与1人分（支給・健保・介護・支援金・厚年・雇用・所得税・差引支給額）：%d通りのうち、ちがい %d" % (len(cs), bad))
    tb = sum(1 for a, d, f, h, o in got["T"] if tax_formula(a, d) != f or tax_table(a, d) != h or tax_table(a, 0, True) != o)
    print(("○" if not tb else "×"), "所得税（計算式・月額表・乙欄）：%d通りのうち、ちがい %d" % (len(got["T"]) * 3, tb))
    bb = sum(1 for p, d, r in got["B"] if bonus_rate(p, d) != r)
    print(("○" if not bb else "×"), "賞与の率：%d通りのうち、ちがい %d" % (len(got["B"]), bb))
    sys.exit(1 if bad or tb or bb else 0)
if __name__ == "__main__":
    main()
