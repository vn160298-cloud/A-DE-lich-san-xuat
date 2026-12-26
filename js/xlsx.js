'use strict';
/* ---- doc file xlsx: zip + XML, khong dung thu vien ---- */
const xmlText = t => t.replace(/&(#x?[0-9a-fA-F]+|lt|gt|amp|quot|apos);/g, (m, e) => e[0] === '#' ? String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)) : { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" }[e]);
const attr = (tag, name) => (tag.match(new RegExp('\\s' + name + '="([^"]*)"')) || [])[1];
async function openXlsx(buf) {
  const u8 = new Uint8Array(buf), dv = new DataView(buf);
  let end = u8.length - 22;
  while (end >= 0 && dv.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('Không phải file Excel .xlsx');
  const files = {};
  let off = dv.getUint32(end + 16, true);
  for (let i = dv.getUint16(end + 10, true); i > 0; i--) {
    const method = dv.getUint16(off + 10, true), size = dv.getUint32(off + 20, true), n = dv.getUint16(off + 28, true), local = dv.getUint32(off + 42, true);
    files[new TextDecoder().decode(u8.subarray(off + 46, off + 46 + n))] = { method, size, local };
    off += 46 + n + dv.getUint16(off + 30, true) + dv.getUint16(off + 32, true);
  }
  const read = async name => {
    const f = files[name]; if (!f) return '';
    const start = f.local + 30 + dv.getUint16(f.local + 26, true) + dv.getUint16(f.local + 28, true);
    const data = u8.subarray(start, start + f.size);
    if (f.method === 0) return new TextDecoder().decode(data);
    return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
  };
  const rels = {};
  for (const [t] of (await read('xl/_rels/workbook.xml.rels')).matchAll(/<Relationship\b[^>]*>/g)) rels[attr(t, 'Id')] = attr(t, 'Target');
  const sheets = {};
  for (const [t] of (await read('xl/workbook.xml')).matchAll(/<sheet\b[^>]*>/g)) sheets[xmlText(attr(t, 'name'))] = 'xl/' + rels[attr(t, 'r:id')].replace(/^\/?(xl\/)?/, '');
  let shared = null;
  const textOf = x => { let out = ''; for (const m of x.matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/g)) out += m[1]; return xmlText(out); };
  const colOf = ref => { let n = 0; for (let i = 0; i < ref.length; i++) { const c = ref.charCodeAt(i) - 64; if (c < 1 || c > 26) break; n = n * 26 + c; } return n - 1; };
  async function rows(sheet) {
    if (!shared) shared = [...(await read('xl/sharedStrings.xml')).matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => textOf(m[1]));
    const xml = await read(sheets[sheet]), out = [];
    for (const row of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      if (!row[2]) continue;
      const cells = [];
      let has = false;
      for (const c of row[2].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        if (!c[2]) continue;
        const type = attr(c[1], 't'), v = (c[2].match(/<v>([^<]*)<\/v>/) || [])[1];
        let val = type === 'inlineStr' ? textOf(c[2]) : v === undefined ? '' : type === 's' ? shared[+v] : type === 'str' || type === 'e' ? xmlText(v) : +v;
        if (val !== '') { cells[colOf(attr(c[1], 'r'))] = val; has = true; }
      }
      if (has) { cells.line = +attr(row[1], 'r'); out.push(cells); }
    }
    return out;
  }
  // ngay lam moi Pivot (cu nhat neu co nhieu pivot), de biet so ton trong file con moi khong
  async function pivotDate() {
    const out = [];
    for (const name of Object.keys(files).filter(n => /^xl\/pivotCache\/pivotCacheDefinition\d+\.xml$/.test(n))) {
      const tag = ((await read(name)).match(/<pivotCacheDefinition\b[^>]*>/) || [''])[0];
      const serial = +attr(tag, 'refreshedDate'), text = attr(tag, 'refreshedDateIso');
      if (serial) out.push(new Date(Date.UTC(1899, 11, 30) + Math.floor(serial) * 864e5).toISOString().slice(0, 10));
      else if (text) out.push(text.slice(0, 10));
    }
    return out.sort()[0] || null;
  }
  return { sheets: Object.keys(sheets), rows, pivotDate };
}

// tep xlsx toi thieu: zip khong nen + 5 phan XML
const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
function zip(files) {
  const enc = new TextEncoder(), parts = [], dir = [];
  let offset = 0;
  const head = (sig, extra) => { const b = new DataView(new ArrayBuffer(sig === 0x04034b50 ? 30 : 46)); b.setUint32(0, sig, true); extra(b); return new Uint8Array(b.buffer); };
  for (const [name, text] of files) {
    const nm = enc.encode(name), data = enc.encode(text);
    let crc = 0xFFFFFFFF; for (const x of data) crc = CRC[(crc ^ x) & 255] ^ (crc >>> 8); crc = (crc ^ 0xFFFFFFFF) >>> 0;
    const local = head(0x04034b50, b => { b.setUint16(4, 20, true); b.setUint16(6, 0x800, true); b.setUint16(12, 33, true); b.setUint32(14, crc, true); b.setUint32(18, data.length, true); b.setUint32(22, data.length, true); b.setUint16(26, nm.length, true); });
    const central = head(0x02014b50, b => { b.setUint16(4, 20, true); b.setUint16(6, 20, true); b.setUint16(8, 0x800, true); b.setUint16(14, 33, true); b.setUint32(16, crc, true); b.setUint32(20, data.length, true); b.setUint32(24, data.length, true); b.setUint16(28, nm.length, true); b.setUint32(42, offset, true); });
    parts.push(local, nm, data); dir.push(central, nm);
    offset += local.length + nm.length + data.length;
  }
  const size = dir.reduce((a, b) => a + b.length, 0), end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, size, true); end.setUint32(16, offset, true);
  return new Blob([...parts, ...dir, new Uint8Array(end.buffer)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
// ghi file Excel nhieu sheet. sheets: [{name, widths:[...], rows:[[gia tri hoac [gia tri, kieu]]]}]; kieu 1 dam, 2 tieu de, 3 so
function writeXlsx(sheets) {
  const colName = i => i < 26 ? String.fromCharCode(65 + i) : colName(Math.floor(i / 26) - 1) + colName(i % 26);
  const bad = /[\x00-\x08\x0B\x0C\x0E-\x1F]/g;
  const cell = (c, ref) => {
    const [val, style] = Array.isArray(c) ? c : [c, 0];
    if (val === null || val === undefined || val === '') return '';
    return typeof val === 'number' ? `<c r="${ref}" s="${style}"><v>${val}</v></c>` : `<c r="${ref}" t="inlineStr" s="${style}"><is><t xml:space="preserve">${esc(String(val).replace(bad, ''))}</t></is></c>`;
  };
  const ns = 'http://schemas.openxmlformats.org', x = '<?xml version="1.0" encoding="UTF-8"?>';
  const xmlSheet = s => `${x}<worksheet xmlns="${ns}/spreadsheetml/2006/main">${s.widths ? '<cols>' + s.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('') + '</cols>' : ''}<sheetData>`
    + s.rows.map((r, y) => `<row r="${y + 1}">${r.map((c, i) => cell(c, colName(i) + (y + 1))).join('')}</row>`).join('') + '</sheetData></worksheet>';
  const main = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
  return zip([
    ['[Content_Types].xml', `${x}<Types xmlns="${ns}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${main}.sheet.main+xml"/>${sheets.map((s, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${main}.worksheet+xml"/>`).join('')}<Override PartName="/xl/styles.xml" ContentType="${main}.styles+xml"/></Types>`],
    ['_rels/.rels', `${x}<Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${x}<workbook xmlns="${ns}/spreadsheetml/2006/main" xmlns:r="${ns}/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${x}<Relationships xmlns="${ns}/package/2006/relationships">${sheets.map((s, i) => `<Relationship Id="rId${i + 1}" Type="${ns}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${ns}/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', `${x}<styleSheet xmlns="${ns}/spreadsheetml/2006/main"><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="4"><xf/><xf fontId="1" applyFont="1"/><xf fontId="2" applyFont="1"/><xf numFmtId="4" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
    ...sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, xmlSheet(s)])
  ]);
}
