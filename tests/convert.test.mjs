import test from 'node:test';
import assert from 'node:assert/strict';
import { openAsBlob, mkdtempSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { convertGtfs, inspectGtfs, coordProblem } from '../src/index.js';
import { readShp, readShx, readDbf, unzip, makeZip } from './helpers.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const SAMPLE = join(here, '..', 'samples', 'sample-gtfs.zip');
const SAMPLE_NO_SHAPES = join(here, '..', 'samples', 'sample-gtfs-no-shapes.zip');

const STOPS_MIN = 'stop_id,stop_name,stop_lat,stop_lon\nA,가,37.5,127.0\nB,나,37.6,127.1\n';

async function run(blob, opts) {
  const res = await convertGtfs(blob, opts);
  return { ...res, out: res.files };
}

async function rejectsCode(promise, code) {
  await assert.rejects(promise, (e) => { assert.equal(e.code, code, e.message); return true; });
}

test('full sample: stops Point SHP with every sidecar file', async () => {
  const { out, report } = await run(await openAsBlob(SAMPLE));
  for (const ext of ['shp', 'shx', 'dbf', 'prj', 'cpg']) {
    assert.ok(out[`stops.${ext}`], `stops.${ext}`);
    assert.ok(out[`shapes.${ext}`], `shapes.${ext}`);
  }
  assert.equal(new TextDecoder().decode(out['stops.cpg']), 'UTF-8');
  assert.match(new TextDecoder().decode(out['stops.prj']), /GCS_WGS_1984/);

  const shp = readShp(out['stops.shp']);
  const dbf = readDbf(out['stops.dbf']);
  assert.equal(shp.header.shapeType, 1);
  assert.equal(shp.records.length, 11);
  assert.equal(dbf.n, 11);
  assert.equal(readShx(out['stops.shx']).entries.length, 11);
  // X = lon, Y = lat; DBF row i matches SHP record i
  const i = dbf.rows.findIndex((r) => r.stop_id === 'S0202');
  assert.equal(dbf.rows[i].stop_name, '광화문, 세종대로');
  assert.deepEqual([shp.records[i].x, shp.records[i].y], [126.9768, 37.5716]);
  assert.equal(dbf.rows.find((r) => r.stop_id === 'S0302').stop_name, '동대문 "DDP" 앞');
  // IDs/codes stay text so leading zeros survive
  assert.equal(dbf.rows.find((r) => r.stop_id === 'S0101').stop_code, '00101');
  // 10-char field names
  const names = dbf.fields.map((f) => f.name);
  assert.ok(names.every((n) => n.length <= 10));
  assert.ok(names.includes('loc_type') && names.includes('parent_sta') && names.includes('wheelchair'));
  assert.deepEqual(dbf.fields.find((f) => f.name === 'stop_lat'), { name: 'stop_lat', type: 'N', length: 19, decimals: 9 });

  assert.equal(report.stops.excluded, 3);
  assert.deepEqual(report.stops.reasons, { '좌표 없음': 1, '위도/경도가 뒤바뀐 것으로 보임': 1, '(0, 0) 좌표': 1 });
  const invalid = new TextDecoder().decode(out['invalid_rows.csv']);
  assert.match(invalid, /E9001/);
  assert.match(invalid, /SH_LONE/);
});

test('full sample: shapes are grouped by shape_id and ordered by shape_pt_sequence', async () => {
  const { out, report } = await run(await openAsBlob(SAMPLE));
  const shp = readShp(out['shapes.shp']);
  const dbf = readDbf(out['shapes.dbf']);
  assert.equal(shp.header.shapeType, 3);
  assert.equal(dbf.n, 3); // SH_LONE (1 point) excluded
  const byId = Object.fromEntries(dbf.rows.map((r, k) => [r.shape_id, { attr: r, geom: shp.records[k] }]));

  const a = byId.SH_101_A;
  assert.equal(a.geom.points.length, 7);
  assert.deepEqual(a.geom.points[0], [126.9718, 37.5552]); // seq 1
  assert.deepEqual(a.geom.points[1], [126.9745, 37.558]); // seq 2 (appears after seq 3 in the file)
  assert.deepEqual(a.geom.points[6], [126.9768, 37.5759]); // seq 7
  assert.equal(a.attr.pt_count, 7);
  assert.equal(a.attr.route_ids, 'R10');
  assert.equal(a.attr.trip_cnt, 2);
  assert.equal(a.attr.rt_short, '101');
  assert.equal(a.attr.rt_long, '중앙역-경복궁 간선');
  assert.equal(a.attr.dist_max, 2.58);
  assert.ok(a.attr.length_km > 2 && a.attr.length_km < 3.5, String(a.attr.length_km));

  const b = byId.SH_101_B; // sequence 10,20,...60 (non-consecutive)
  assert.equal(b.geom.points.length, 6);
  assert.deepEqual(b.geom.points[0], [126.9768, 37.5759]);
  assert.deepEqual(b.geom.points[5], [126.9721, 37.555]);

  const n = byId.SH_N26; // one point with lat=abc dropped
  assert.equal(n.geom.points.length, 6);
  assert.equal(n.attr.rt_short, 'N26');
  assert.equal(report.shapes.reordered, true);
  assert.equal(report.shapes.badPoints, 1);
});

test('no shapes.txt: only stops are produced and a notice is reported (no fake lines)', async () => {
  const { out, report } = await run(await openAsBlob(SAMPLE_NO_SHAPES));
  assert.ok(out['stops.shp']);
  assert.ok(!Object.keys(out).some((k) => k.startsWith('shapes.')));
  assert.equal(report.shapes, null);
  assert.ok(report.notices.some((n) => n.includes('shapes.txt가 없어')));
  assert.match(new TextDecoder().decode(out['conversion_report.txt']), /정류장을 순서대로 이어 임의의 노선을 만들지 않습니다/);
});

test('inspect finds GTFS files inside a sub-folder', async () => {
  const info = await inspectGtfs(await openAsBlob(SAMPLE_NO_SHAPES));
  assert.equal(info.files.stops.path, 'sample_GTFS_DataSet/stops.txt');
  assert.equal(info.files.shapes, undefined);
});

test('CP949 (EUC-KR) input is auto-detected and written as UTF-8', async () => {
  const head = new TextEncoder().encode('stop_id,stop_name,stop_lat,stop_lon\nS1,');
  const name = new Uint8Array([0xc1, 0xa4, 0xb7, 0xf9, 0xc0, 0xe5]); // 정류장
  const tail = new TextEncoder().encode(',37.5,127.0\n');
  const stops = new Uint8Array([...head, ...name, ...tail]);
  const { out, report } = await run(makeZip({ 'stops.txt': stops }));
  assert.equal(report.encodings['stops.txt'], 'euc-kr');
  assert.equal(readDbf(out['stops.dbf']).rows[0].stop_name, '정류장');
});

test('forced UTF-8 on CP949 input warns about replacement characters', async () => {
  const stops = new Uint8Array([...new TextEncoder().encode('stop_id,stop_name,stop_lat,stop_lon\nS1,'), 0xc1, 0xa4, ...new TextEncoder().encode(',37.5,127.0\n')]);
  const { report } = await run(makeZip({ 'stops.txt': stops }), { encoding: 'utf-8' });
  assert.ok(report.warnings.some((w) => w.includes('인코딩')));
});

test('errors: not a zip, no stops.txt, missing columns, no valid coordinates, truncated zip', async () => {
  await rejectsCode(convertGtfs(new Blob(['hello, this is not a zip file at all ..........'])), 'NOT_ZIP');
  await rejectsCode(convertGtfs(makeZip({ 'routes.txt': 'route_id\nR1\n' })), 'NO_STOPS');
  await rejectsCode(convertGtfs(makeZip({ 'stops.txt': 'stop_id,stop_name,lat,lon\nA,x,37,127\n' })), 'STOPS_COLUMNS');
  await rejectsCode(convertGtfs(makeZip({ 'stops.txt': 'stop_id,stop_lat,stop_lon\nA,,\nB,abc,def\n' })), 'STOPS_NO_VALID');
  await rejectsCode(convertGtfs(makeZip({ 'stops.txt': 'stop_id,stop_lat,stop_lon\n' })), 'STOPS_EMPTY');
  const good = new Uint8Array(await makeZip({ 'stops.txt': STOPS_MIN }).arrayBuffer());
  await rejectsCode(convertGtfs(new Blob([good.subarray(0, good.length - 30)])), 'ZIP_CORRUPT');
});

test('nested zip gets a helpful hint', async () => {
  const inner = new Uint8Array(await makeZip({ 'stops.txt': STOPS_MIN }).arrayBuffer());
  await assert.rejects(convertGtfs(makeZip({ 'gtfs_inner.zip': inner }, { level: 0 })), /안쪽 ZIP/);
});

test('shapes.txt with missing columns: stops still converted, shapes skipped with warning', async () => {
  const { out, report } = await run(makeZip({ 'stops.txt': STOPS_MIN, 'shapes.txt': 'shape_id,lat,lon\nX,1,2\n' }));
  assert.ok(out['stops.shp']);
  assert.ok(!out['shapes.shp']);
  assert.ok(report.warnings.some((w) => w.includes('shape_pt_sequence')));
});

test('zip option packs every output file into one ZIP', async () => {
  const res = await convertGtfs(await openAsBlob(SAMPLE), { zip: true });
  assert.deepEqual(Object.keys(unzip(res.zip)).sort(), Object.keys(res.files).sort());
});

test('STORE (uncompressed) entries are supported', async () => {
  const { out } = await run(makeZip({ 'stops.txt': STOPS_MIN }, { level: 0 }));
  assert.equal(readDbf(out['stops.dbf']).n, 2);
});

test('large unrelated files (stop_times.txt) are never read', async () => {
  const line = 'TRIP_000001,08:00:00,08:00:00,STOP_00001,1\n';
  const stopTimes = 'trip_id,arrival_time,departure_time,stop_id,stop_sequence\n' + line.repeat(150_000);
  const blob = makeZip({ 'stop_times.txt': stopTimes, 'stops.txt': STOPS_MIN }, { level: 0 });
  let bytesRead = 0;
  const spy = { size: blob.size, slice(a, b) { bytesRead += (b ?? blob.size) - a; return blob.slice(a, b); } };
  await convertGtfs(spy);
  assert.ok(blob.size > 6_000_000);
  assert.ok(bytesRead < 200_000, `read ${bytesRead} bytes of ${blob.size}`);
});

test('ZIP64 archives (zip -fz) are readable', { skip: !existsSync('/usr/bin/zip') && 'zip command not available' }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'gtfs-z64-'));
  writeFileSync(join(dir, 'stops.txt'), STOPS_MIN);
  execFileSync('zip', ['-q', '-fz', join(dir, 'z64.zip'), 'stops.txt'], { cwd: dir });
  const { out } = await run(await openAsBlob(join(dir, 'z64.zip')));
  assert.equal(readDbf(out['stops.dbf']).rows[1].stop_name, '나');
});

test('coordinate validation rules', () => {
  assert.equal(coordProblem('37.5', '127'), null);
  assert.equal(coordProblem('', '127'), '좌표 없음');
  assert.equal(coordProblem('37,5', '127'), '숫자가 아닌 좌표');
  assert.equal(coordProblem('127', '37.5'), '위도/경도가 뒤바뀐 것으로 보임');
  assert.equal(coordProblem('95', '200'), '위도 범위 초과(-90~90)');
  assert.equal(coordProblem('37', '181'), '경도 범위 초과(-180~180)');
  assert.equal(coordProblem('0', '0'), '(0, 0) 좌표');
  assert.equal(coordProblem(' 37.5 ', ' 1.27e2 '), null);
});
