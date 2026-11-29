import test from 'node:test';
import assert from 'node:assert/strict';
import { writePointShapefile, writePolylineShapefile, writeDbf, utf8Length, PRJ_WGS84 } from '../src/shapefile.js';
import { readShp, readShx, readDbf } from './helpers.mjs';

test('point shapefile header, records and index are consistent', () => {
  const { shp, shx } = writePointShapefile([126.9, 127.1], [37.5, 37.6]);
  const s = readShp(shp);
  assert.equal(s.header.fileCode, 9994);
  assert.equal(s.header.version, 1000);
  assert.equal(s.header.shapeType, 1);
  assert.equal(s.header.lengthBytes, shp.length);
  assert.deepEqual(s.header.bbox, [126.9, 37.5, 127.1, 37.6]);
  assert.deepEqual(s.records.map((r) => [r.num, r.x, r.y]), [[1, 126.9, 37.5], [2, 127.1, 37.6]]);
  const x = readShx(shx);
  assert.equal(x.lengthBytes, shx.length);
  assert.deepEqual(x.entries, [{ offset: 100, length: 20 }, { offset: 128, length: 20 }]);
});

test('polyline shapefile writes single-part lines with per-record bbox', () => {
  const lines = [
    { xs: new Float64Array([1, 2, 3]), ys: new Float64Array([10, 12, 11]) },
    { xs: new Float64Array([5, 6]), ys: new Float64Array([20, 21]) },
  ];
  const { shp, shx } = writePolylineShapefile(lines);
  const s = readShp(shp);
  assert.equal(s.header.shapeType, 3);
  assert.equal(s.endOffset, shp.length);
  assert.deepEqual(s.header.bbox, [1, 10, 6, 21]);
  assert.deepEqual(s.records[0].parts, [0]);
  assert.deepEqual(s.records[0].points, [[1, 10], [2, 12], [3, 11]]);
  assert.deepEqual(s.records[0].bbox, [1, 10, 3, 12]);
  const x = readShx(shx);
  assert.equal(x.entries[1].offset, 100 + 8 + x.entries[0].length);
});

test('DBF stores UTF-8 Korean text and numbers; truncation never splits a character', () => {
  const fields = [
    { name: 'name', type: 'C', length: 7 }, // 7 bytes: two Hangul syllables (6) + 1 spare
    { name: 'lat', type: 'N', length: 19, decimals: 9 },
  ];
  const rows = [['정류장', 37.123456789], ['ab', null], ['한', -0.5]];
  const { bytes, truncated } = writeDbf(fields, rows.length, (r, f) => rows[r][f]);
  assert.equal(truncated, 1);
  const d = readDbf(bytes); // fatal UTF-8 decoder throws on a broken sequence
  assert.equal(d.version, 0x03);
  assert.equal(d.eof, 0x1a);
  assert.equal(d.size, d.headerLen + d.recordLen * d.n + 1);
  assert.deepEqual(d.rows.map((r) => r.name), ['정류', 'ab', '한']);
  assert.deepEqual(d.rows.map((r) => r.lat), [37.123456789, null, -0.5]);
});

test('utf8Length matches TextEncoder', () => {
  for (const s of ['', 'abc', '정류장', 'é', '😀a', '혼합 mixed 😀']) {
    assert.equal(utf8Length(s), new TextEncoder().encode(s).length, s);
  }
});

test('PRJ is the ESRI WGS 84 definition', () => {
  assert.match(PRJ_WGS84, /^GEOGCS\["GCS_WGS_1984",DATUM\["D_WGS_1984"/);
});
