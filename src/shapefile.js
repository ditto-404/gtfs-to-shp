// ESRI Shapefile writer (Point / PolyLine) + dBASE III DBF writer.
// Spec: ESRI Shapefile Technical Description (July 1998).

export const SHP_POINT = 1;
export const SHP_POLYLINE = 3;

// ESRI WKT for WGS 84 (EPSG:4326), as written by ArcGIS itself.
export const PRJ_WGS84 =
  'GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137.0,298.257223563]],' +
  'PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]]';

// ArcGIS Pro reads the .cpg file to choose the DBF code page.
export const CPG_UTF8 = 'UTF-8';

export const MAX_FILE_BYTES = 2 * 1024 * 1024 * 1024 - 1; // 2 GB shapefile/DBF limit
export const MAX_CHAR_WIDTH = 254;

export class ShapefileError extends Error {
  constructor(message) { super(message); this.name = 'ShapefileError'; }
}

function writeHeader(view, fileLengthBytes, shapeType, bbox) {
  view.setInt32(0, 9994, false);
  view.setInt32(24, fileLengthBytes / 2, false);
  view.setInt32(28, 1000, true);
  view.setInt32(32, shapeType, true);
  view.setFloat64(36, bbox[0], true);
  view.setFloat64(44, bbox[1], true);
  view.setFloat64(52, bbox[2], true);
  view.setFloat64(60, bbox[3], true);
  // Z and M ranges stay 0.
}

function checkSize(bytes, what) {
  if (bytes > MAX_FILE_BYTES) {
    throw new ShapefileError(`${what} 크기가 Shapefile 한도(2GB)를 넘습니다. 데이터를 나누어 변환해 주세요.`);
  }
}

/**
 * @param {Float64Array|number[]} xs longitudes
 * @param {Float64Array|number[]} ys latitudes
 */
export function writePointShapefile(xs, ys) {
  const n = xs.length;
  const recLen = 8 + 20;
  const shpLen = 100 + n * recLen;
  const shxLen = 100 + n * 8;
  checkSize(shpLen, '.shp');
  const shp = new ArrayBuffer(shpLen);
  const shx = new ArrayBuffer(shxLen);
  const sv = new DataView(shp);
  const xv = new DataView(shx);
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < n; i++) {
    const x = xs[i], y = ys[i];
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    const off = 100 + i * recLen;
    sv.setInt32(off, i + 1, false);
    sv.setInt32(off + 4, 10, false); // content length in 16-bit words (20 bytes)
    sv.setInt32(off + 8, SHP_POINT, true);
    sv.setFloat64(off + 12, x, true);
    sv.setFloat64(off + 20, y, true);
    xv.setInt32(100 + i * 8, off / 2, false);
    xv.setInt32(100 + i * 8 + 4, 10, false);
  }
  const bbox = n ? [minX, minY, maxX, maxY] : [0, 0, 0, 0];
  writeHeader(sv, shpLen, SHP_POINT, bbox);
  writeHeader(xv, shxLen, SHP_POINT, bbox);
  return { shp: new Uint8Array(shp), shx: new Uint8Array(shx), bbox };
}

/**
 * Single-part polylines.
 * @param {{xs:Float64Array, ys:Float64Array}[]} lines
 */
export function writePolylineShapefile(lines) {
  const n = lines.length;
  let shpLen = 100;
  for (const l of lines) shpLen += 8 + 44 + 4 + 16 * l.xs.length;
  const shxLen = 100 + n * 8;
  checkSize(shpLen, '.shp');
  const shp = new ArrayBuffer(shpLen);
  const shx = new ArrayBuffer(shxLen);
  const sv = new DataView(shp);
  const xv = new DataView(shx);
  let gMinX = Infinity, gMinY = Infinity, gMaxX = -Infinity, gMaxY = -Infinity;
  let off = 100;
  for (let i = 0; i < n; i++) {
    const { xs, ys } = lines[i];
    const np = xs.length;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let k = 0; k < np; k++) {
      const x = xs[k], y = ys[k];
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
    if (minX < gMinX) gMinX = minX; if (maxX > gMaxX) gMaxX = maxX;
    if (minY < gMinY) gMinY = minY; if (maxY > gMaxY) gMaxY = maxY;
    const content = 44 + 4 + 16 * np;
    sv.setInt32(off, i + 1, false);
    sv.setInt32(off + 4, content / 2, false);
    xv.setInt32(100 + i * 8, off / 2, false);
    xv.setInt32(100 + i * 8 + 4, content / 2, false);
    let c = off + 8;
    sv.setInt32(c, SHP_POLYLINE, true);
    sv.setFloat64(c + 4, minX, true);
    sv.setFloat64(c + 12, minY, true);
    sv.setFloat64(c + 20, maxX, true);
    sv.setFloat64(c + 28, maxY, true);
    sv.setInt32(c + 36, 1, true); // numParts
    sv.setInt32(c + 40, np, true); // numPoints
    sv.setInt32(c + 44, 0, true); // parts[0]
    let p = c + 48;
    for (let k = 0; k < np; k++) {
      sv.setFloat64(p, xs[k], true);
      sv.setFloat64(p + 8, ys[k], true);
      p += 16;
    }
    off += 8 + content;
  }
  const bbox = n ? [gMinX, gMinY, gMaxX, gMaxY] : [0, 0, 0, 0];
  writeHeader(sv, shpLen, SHP_POLYLINE, bbox);
  writeHeader(xv, shxLen, SHP_POLYLINE, bbox);
  return { shp: new Uint8Array(shp), shx: new Uint8Array(shx), bbox };
}

const encoder = new TextEncoder();

/** UTF-8 byte length without allocating. */
export function utf8Length(s) {
  let len = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) len += 1;
    else if (c < 0x800) len += 2;
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) { len += 4; i++; }
    else len += 3;
  }
  return len;
}

/**
 * dBASE III DBF writer with UTF-8 text (paired with a .cpg file).
 * Character values longer than the field width are cut on a character
 * boundary (TextEncoder.encodeInto never writes half a character).
 *
 * @param {{name:string, type:'C'|'N', length:number, decimals?:number}[]} fields
 * @param {number} numRecords
 * @param {(record:number, field:number)=>string|number|null} getValue
 * @returns {{bytes:Uint8Array, truncated:number}}
 */
export function writeDbf(fields, numRecords, getValue) {
  if (fields.length > 255) throw new ShapefileError('DBF 필드는 최대 255개까지 지원됩니다.');
  const headerLen = 32 + 32 * fields.length + 1;
  let recordLen = 1;
  for (const f of fields) {
    if (f.type === 'C' && (f.length < 1 || f.length > MAX_CHAR_WIDTH)) {
      throw new ShapefileError(`문자 필드 폭은 1~254 바이트여야 합니다: ${f.name}`);
    }
    recordLen += f.length;
  }
  if (recordLen > 65535) throw new ShapefileError('DBF 레코드 길이가 너무 깁니다(65,535바이트 초과).');
  const total = headerLen + recordLen * numRecords + 1;
  checkSize(total, '.dbf');

  const buf = new Uint8Array(total);
  const dv = new DataView(buf.buffer);
  const now = new Date();
  buf[0] = 0x03;
  buf[1] = now.getFullYear() - 1900;
  buf[2] = now.getMonth() + 1;
  buf[3] = now.getDate();
  dv.setUint32(4, numRecords, true);
  dv.setUint16(8, headerLen, true);
  dv.setUint16(10, recordLen, true);
  buf[29] = 0x00; // language driver: none; the .cpg file declares UTF-8

  fields.forEach((f, i) => {
    const o = 32 + i * 32;
    for (let k = 0; k < f.name.length && k < 10; k++) buf[o + k] = f.name.charCodeAt(k);
    buf[o + 11] = f.type.charCodeAt(0);
    buf[o + 16] = f.length;
    buf[o + 17] = f.decimals || 0;
  });
  buf[headerLen - 1] = 0x0d;

  let truncated = 0;
  let off = headerLen;
  for (let r = 0; r < numRecords; r++) {
    buf[off] = 0x20; // not deleted
    let p = off + 1;
    for (let fi = 0; fi < fields.length; fi++) {
      const f = fields[fi];
      const v = getValue(r, fi);
      const slot = buf.subarray(p, p + f.length);
      if (f.type === 'C') {
        const s = v == null ? '' : String(v);
        const { read, written } = encoder.encodeInto(s, slot);
        if (read < s.length) truncated++;
        slot.fill(0x20, written);
      } else {
        slot.fill(0x20);
        if (v != null && v !== '' && Number.isFinite(v)) {
          let s = v.toFixed(f.decimals || 0);
          if (s.length > f.length) s = v.toPrecision(Math.max(1, f.length - 6));
          if (s.length <= f.length) {
            const start = f.length - s.length;
            for (let k = 0; k < s.length; k++) slot[start + k] = s.charCodeAt(k);
          }
        }
      }
      p += f.length;
    }
    off += recordLen;
  }
  buf[total - 1] = 0x1a;
  return { bytes: buf, truncated };
}

/** Width for a C field: the longest UTF-8 value, clamped to 1..254. */
export function charWidth(maxBytes) {
  return Math.max(1, Math.min(MAX_CHAR_WIDTH, maxBytes));
}
