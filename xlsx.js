/* おまかせ給与 — Excel ファイル（.xlsx）を作る小さな部品
   外の部品（ライブラリ）を使わずに、ブラウザの中だけで .xlsx を作る。ネットにつながっていなくても動く。
   使い方： KQ_XLSX.build([{ name:"シートの名前", rows:[[…],[…]], head:1, widths:[12,20,…], freeze:{row:1,col:2} }]) → Uint8Array
   セルは、数字・文字・null のどれか。{ v:値, s:"head"|"yen"|"num1"|"num2"|"bold"|"total"|"title"|"text" } で見た目を決められる。
   何も決めない時：head 行までは見出し、整数は「1,234」、小数は「0.0」になる。 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.KQ_XLSX = factory();
})(typeof self !== "undefined" ? self : this, function () {
"use strict";

var STYLE = { text: 0, head: 1, yen: 2, num1: 3, bold: 4, total: 5, title: 6, num2: 7 };
var STYLES_XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
  '<numFmts count="1"><numFmt numFmtId="164" formatCode="0.0"/></numFmts>' +
  '<fonts count="3"><font><sz val="10"/><name val="Yu Gothic"/></font><font><b/><sz val="10"/><name val="Yu Gothic"/></font><font><b/><sz val="13"/><name val="Yu Gothic"/></font></fonts>' +
  '<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' +
  '<fill><patternFill patternType="solid"><fgColor rgb="FFE6EDE8"/><bgColor indexed="64"/></patternFill></fill>' +
  '<fill><patternFill patternType="solid"><fgColor rgb="FFEAE9E9"/><bgColor indexed="64"/></patternFill></fill></fills>' +
  '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>' +
  '<border><left style="thin"><color rgb="FF9A9797"/></left><right style="thin"><color rgb="FF9A9797"/></right><top style="thin"><color rgb="FF9A9797"/></top><bottom style="thin"><color rgb="FF9A9797"/></bottom><diagonal/></border></borders>' +
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
  '<cellXfs count="8">' +
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"><alignment vertical="center"/></xf>' +
  '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>' +
  '<xf numFmtId="3" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>' +
  '<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>' +
  '<xf numFmtId="0" fontId="1" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1"/>' +
  '<xf numFmtId="3" fontId="1" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>' +
  '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
  '<xf numFmtId="2" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>' +
  '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

function esc(s){
  return String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function colName(i){ var s = ""; i++; while (i > 0) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
/* シートの名前：31字まで。使えない字（: \ / ? * [ ]）は「・」にする。同じ名前は番号を付ける */
function sheetNames(sheets){
  var used = {};
  return sheets.map(function(s, i){
    var n = String(s.name || "Sheet" + (i + 1)).replace(/[:\\\/\?\*\[\]]/g, "・").slice(0, 31) || "Sheet" + (i + 1), base = n, k = 2;
    while (used[n]) { n = base.slice(0, 28) + "(" + k++ + ")"; }
    used[n] = 1;
    return n;
  });
}
function width(v){
  var s = v == null ? "" : String(typeof v === "object" ? (v.v == null ? "" : v.v) : v), w = 0;
  for (var i = 0; i < s.length; i++) w += s.charCodeAt(i) > 255 ? 2 : 1;
  return w;
}
function sheetXml(sh){
  var rows = sh.rows || [], head = sh.head == null ? 1 : sh.head, out = [], maxCol = 0, widths = [];
  rows.forEach(function(r, ri){
    var cells = "";
    (r || []).forEach(function(c, ci){
      if (ci + 1 > maxCol) maxCol = ci + 1;
      var v = c, st = null;
      if (c && typeof c === "object") { v = c.v; st = c.s; }
      var w = Math.min(60, width(v) + 2);
      if (!widths[ci] || widths[ci] < w) widths[ci] = w;
      if (v == null || v === "") { if (st || ri < head) cells += '<c r="' + colName(ci) + (ri + 1) + '" s="' + (st ? STYLE[st] : STYLE.head) + '"/>'; return; }
      var ref = colName(ci) + (ri + 1);
      if (typeof v === "number" && isFinite(v)) {
        var s = st ? STYLE[st] : (ri < head ? STYLE.head : (Math.round(v) === v ? STYLE.yen : STYLE.num1));
        cells += '<c r="' + ref + '" s="' + s + '"><v>' + v + '</v></c>';
      } else {
        var s2 = st ? STYLE[st] : (ri < head ? STYLE.head : STYLE.text);
        cells += '<c r="' + ref + '" s="' + s2 + '" t="inlineStr"><is><t xml:space="preserve">' + esc(v) + '</t></is></c>';
      }
    });
    out.push('<row r="' + (ri + 1) + '">' + cells + '</row>');
  });
  var cols = "";
  for (var i = 0; i < maxCol; i++) {
    var w = (sh.widths && sh.widths[i]) || Math.max(6, widths[i] || 8);
    cols += '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>';
  }
  var fr = sh.freeze || (head ? { row: head, col: 0 } : null), pane = "";
  if (fr && (fr.row || fr.col)) {
    pane = '<pane' + (fr.col ? ' xSplit="' + fr.col + '"' : "") + (fr.row ? ' ySplit="' + fr.row + '"' : "") + ' topLeftCell="' + colName(fr.col || 0) + ((fr.row || 0) + 1) +
      '" activePane="' + (fr.col && fr.row ? "bottomRight" : (fr.row ? "bottomLeft" : "topRight")) + '" state="frozen"/>';
  }
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<sheetViews><sheetView workbookViewId="0">' + pane + '</sheetView></sheetViews>' + (cols ? '<cols>' + cols + '</cols>' : "") +
    '<sheetData>' + out.join("") + '</sheetData><pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>' +
    '<pageSetup paperSize="9" orientation="' + (sh.portrait ? "portrait" : "landscape") + '" fitToHeight="0"/></worksheet>';
}

/* ---------- ZIP（圧縮なし）---------- */
var CRC = (function(){ var t = [], c, n, k; for (n = 0; n < 256; n++) { c = n; for (k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(u8){ var c = 0xFFFFFFFF; for (var i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function utf8(s){
  if (typeof TextEncoder !== "undefined") return new TextEncoder().encode(s);
  var b = unescape(encodeURIComponent(s)), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u;
}
function zip(files){
  var parts = [], central = [], offset = 0;
  var now = new Date(), dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1), dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  function header(sig, extra, name, data, crc){
    var h = new Uint8Array(extra + name.length), dv = new DataView(h.buffer), p = 0;
    dv.setUint32(p, sig, true); p += 4;
    if (sig === 0x02014b50) { dv.setUint16(p, 20, true); p += 2; }
    dv.setUint16(p, 20, true); p += 2; dv.setUint16(p, 0x0800, true); p += 2; dv.setUint16(p, 0, true); p += 2;
    dv.setUint16(p, dosTime, true); p += 2; dv.setUint16(p, dosDate, true); p += 2;
    dv.setUint32(p, crc, true); p += 4; dv.setUint32(p, data.length, true); p += 4; dv.setUint32(p, data.length, true); p += 4;
    dv.setUint16(p, name.length, true); p += 2; dv.setUint16(p, 0, true); p += 2;
    return { h: h, dv: dv, p: p };
  }
  files.forEach(function(f){
    var name = utf8(f.name), data = utf8(f.text), crc = crc32(data);
    var L = header(0x04034b50, 30, name, data, crc); L.h.set(name, 30);
    var C = header(0x02014b50, 46, name, data, crc);
    C.dv.setUint16(C.p, 0, true); C.dv.setUint16(C.p + 2, 0, true); C.dv.setUint16(C.p + 4, 0, true); C.dv.setUint32(C.p + 6, 0, true); C.dv.setUint32(C.p + 10, offset, true);
    C.h.set(name, 46);
    parts.push(L.h, data); central.push(C.h);
    offset += L.h.length + data.length;
  });
  var cdSize = central.reduce(function(a, c){ return a + c.length; }, 0), end = new Uint8Array(22), ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true); ev.setUint32(12, cdSize, true); ev.setUint32(16, offset, true);
  var all = parts.concat(central, [end]), total = all.reduce(function(a, c){ return a + c.length; }, 0), out = new Uint8Array(total), pos = 0;
  all.forEach(function(c){ out.set(c, pos); pos += c.length; });
  return out;
}

function build(sheets){
  sheets = (sheets || []).filter(function(s){ return s && s.rows; });
  if (!sheets.length) sheets = [{ name: "Sheet1", rows: [[""]] }];
  var names = sheetNames(sheets), X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  var files = [
    { name: "[Content_Types].xml", text: X + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      sheets.map(function(s, i){ return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'; }).join("") + '</Types>' },
    { name: "_rels/.rels", text: X + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
    { name: "xl/workbook.xml", text: X + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
      names.map(function(n, i){ return '<sheet name="' + esc(n) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join("") + '</sheets></workbook>' },
    { name: "xl/_rels/workbook.xml.rels", text: X + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      sheets.map(function(s, i){ return '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join("") +
      '<Relationship Id="rId' + (sheets.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' },
    { name: "xl/styles.xml", text: STYLES_XML }
  ];
  sheets.forEach(function(s, i){ files.push({ name: "xl/worksheets/sheet" + (i + 1) + ".xml", text: sheetXml(s) }); });
  return zip(files);
}
return { build: build, colName: colName };
});
