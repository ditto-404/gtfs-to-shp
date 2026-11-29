// Independent Shapefile/DBF reader used only by tests (written from the ESRI
// spec, not from the writer code) plus small fixture builders.
import { unzipSync, zipSync, strToU8 } from 'fflate';

export function readShp(u8) {
  const v = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const header = {
    fileCode: v.getInt32(0, false),
    lengthBytes: v.getInt32(24, false) * 2,
    version: v.getInt32(28, true),
    shapeType: v.getInt32(32, true),
    bbox: [v.getFloat64(36, true), v.getFloat64(44, true), v.getFloat64(52, true), v.getFloat64(60, true)],
  };
  const records = [];
  let p = 100;
  while (p < u8.length) {
    const num = v.getInt32(p, false);
    const lenBytes = v.getInt32(p + 4, false) * 2;
    const c = p + 8;
    const type = v.getInt32(c, true);
    if (type === 1) {
      records.push({ num, type, x: v.getFloat64(c + 4, true), y: v.getFloat64(c + 12, true) });
    } else if (type === 3) {
      const numParts = v.getInt32(c + 36, true);
      const numPoints = v.getInt32(c + 40, true);
      const parts = [];
      for (let i = 0; i < numParts; i++) parts.push(v.getInt32(c + 44 + i * 4, true));
      const pts = [];
      let q = c + 44 + numParts * 4;
      for (let i = 0; i < numPoints; i++) { pts.push([v.getFloat64(q, true), v.getFloat64(q + 8, true)]); q += 16; }
      records.push({ num, type, bbox: [v.getFloat64(c + 4, true), v.getFloat64(c + 12, true), v.getFloat64(c + 20, true), v.getFloat64(c + 28, true)], parts, points: pts });
    } else {
      records.push({ num, type });
    }
    p = c + lenBytes;
  }
  return { header, records, endOffset: p };
}

export function readShx(u8) {
  const v = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const out = [];
  for (let p = 100; p < u8.length; p += 8) out.push({ offset: v.getInt32(p, false) * 2, length: v.getInt32(p + 4, false) * 2 });
  return { lengthBytes: v.getInt32(24, false) * 2, entries: out };
}

export function readDbf(u8, encoding = 'utf-8') {
  const v = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const n = v.getUint32(4, true);
  const headerLen = v.getUint16(8, true);
  const recordLen = v.getUint16(10, true);
  const fields = [];
  for (let p = 32; u8[p] !== 0x0d; p += 32) {
    let name = '';
    for (let k = 0; k < 11 && u8[p + k]; k++) name += String.fromCharCode(u8[p + k]);
    fields.push({ name, type: String.fromCharCode(u8[p + 11]), length: u8[p + 16], decimals: u8[p + 17] });
  }
  const dec = new TextDecoder(encoding, { fatal: true });
  const rows = [];
  for (let r = 0; r < n; r++) {
    let p = headerLen + r * recordLen + 1;
    const row = {};
    for (const f of fields) {
      const raw = dec.decode(u8.subarray(p, p + f.length));
      row[f.name] = f.type === 'N' ? (raw.trim() === '' ? null : Number(raw.trim())) : raw.replace(/ +$/, '');
      p += f.length;
    }
    rows.push(row);
  }
  return { version: u8[0], n, headerLen, recordLen, fields, rows, eof: u8[u8.length - 1], size: u8.length };
}

export function unzip(u8) { return unzipSync(u8); }

/** Build a GTFS zip in memory from {path: text|Uint8Array}. */
export function makeZip(files, opts = {}) {
  const input = {};
  for (const [k, v] of Object.entries(files)) input[k] = typeof v === 'string' ? strToU8(v) : v;
  return new Blob([zipSync(input, { level: opts.level ?? 6 })]);
}
