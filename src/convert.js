// readGtfs -> chosen writers -> files (+ optional ZIP) and a report.
import { zipSync } from 'fflate';
import { readGtfs, formatBytes } from './gtfs.js';
import { writeShapefiles } from './shapefile-output.js';
import { writeGeoJSON } from './geojson.js';

const enc = new TextEncoder();
export const FORMATS = ['shp', 'geojson', 'all'];

function csvCell(v) {
  const s = v == null ? '' : String(v);
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
// BOM so Excel opens the Korean text correctly.
const toCsv = (rows) => '﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';

/**
 * Convert a GTFS ZIP.
 * @param {Blob} blob GTFS ZIP (a File in browsers, fs.openAsBlob() in Node)
 * @param {object} [opts]
 * @param {'shp'|'geojson'|'all'} [opts.format='shp']
 * @param {'auto'|'utf-8'|'euc-kr'} [opts.encoding='auto']
 * @param {boolean} [opts.includeRoutes=true]
 * @param {boolean} [opts.zip=false] also return all files packed in one ZIP
 * @param {string} [opts.inputName]
 * @param {(p:{stage:string,label:string,ratio:number})=>void} [opts.onProgress]
 * @returns {Promise<{files: Record<string, Uint8Array>, report: object, zip?: Uint8Array}>}
 */
export async function convertGtfs(blob, opts = {}) {
  const format = opts.format || 'shp';
  if (!FORMATS.includes(format)) throw new TypeError(`format은 ${FORMATS.join(', ')} 중 하나여야 합니다: ${format}`);
  const started = Date.now();
  const model = await readGtfs(blob, opts);
  const { report } = model;
  const progress = opts.onProgress || (() => {});
  const files = {};
  report.format = format;
  report.fieldMap = [];

  if (format === 'shp' || format === 'all') {
    progress({ stage: 'write-shp', label: 'Shapefile 쓰기', ratio: 0 });
    const out = writeShapefiles(model);
    Object.assign(files, out.files);
    report.fieldMap = out.fieldMap;
    report.warnings.push(...out.warnings);
    const rows = [['layer', 'gtfs_column', 'shp_field', 'type', 'width', 'decimals', 'note']];
    for (const m of out.fieldMap) rows.push([m.layer, m.source, m.name, m.type, m.length, m.decimals, m.note]);
    files['field_mapping.csv'] = enc.encode(toCsv(rows));
  }
  if (format === 'geojson' || format === 'all') {
    progress({ stage: 'write-geojson', label: 'GeoJSON 쓰기', ratio: 0 });
    Object.assign(files, writeGeoJSON(model).files);
  }

  if (report.invalidTotal > 0) {
    files['invalid_rows.csv'] = enc.encode(toCsv([['file', 'data_row', 'id', 'reason', 'value'], ...report.invalid]));
    if (report.invalidTotal > report.invalid.length) {
      report.warnings.push(`제외된 행이 ${report.invalidTotal.toLocaleString('ko-KR')}건이라 invalid_rows.csv에는 앞의 ${report.invalid.length.toLocaleString('ko-KR')}건만 기록했습니다.`);
    }
  }
  report.elapsedMs = Date.now() - started;
  files['conversion_report.txt'] = enc.encode('﻿' + buildReportText(report));

  const result = { files, report };
  if (opts.zip) {
    progress({ stage: 'zip', label: 'ZIP 묶기', ratio: 0 });
    const input = {};
    const mtime = new Date();
    for (const [name, data] of Object.entries(files)) {
      input[name] = [data, { level: name.endsWith('.shp') ? 1 : 6, mtime }];
    }
    result.zip = zipSync(input);
  }
  progress({ stage: 'done', label: '완료', ratio: 1 });
  return result;
}

export function buildReportText(r) {
  const n = (v) => (v ?? 0).toLocaleString('ko-KR');
  const L = [];
  L.push('GTFS 변환 보고서');
  L.push('='.repeat(40));
  L.push(`입력 파일: ${r.input.name} (${formatBytes(r.input.size)})`);
  L.push(`변환 시각: ${new Date().toLocaleString('ko-KR')}`);
  L.push(`출력 형식: ${{ shp: 'Shapefile', geojson: 'GeoJSON', all: 'Shapefile + GeoJSON' }[r.format]}`);
  L.push('좌표계: WGS 84 (EPSG:4326), 경도=X, 위도=Y');
  if (r.format !== 'geojson') L.push('SHP 속성 인코딩: UTF-8 (.cpg 파일 포함)');
  const encs = Object.entries(r.encodings).map(([f, e]) => `${f}=${e}`).join(', ');
  if (encs) L.push(`입력 문자 인코딩: ${encs}`);
  L.push('');
  L.push('[정류장] Point');
  L.push(`  stops.txt 행 수: ${n(r.stops.total)}`);
  L.push(`  변환된 정류장: ${n(r.stops.written)}`);
  L.push(`  제외된 정류장: ${n(r.stops.excluded)}`);
  for (const [k, v] of Object.entries(r.stops.reasons)) L.push(`    - ${k}: ${n(v)}`);
  L.push('');
  if (r.shapes && !r.shapes.error) {
    L.push('[노선 형상] Polyline / LineString');
    L.push(`  shapes.txt 점 수: ${n(r.shapes.totalPoints)} (제외 ${n(r.shapes.badPoints)})`);
    L.push(`  변환된 shape: ${n(r.shapes.written)}`);
    L.push(`  정렬: shape_id별 shape_pt_sequence 오름차순${r.shapes.reordered ? ' (입력 순서가 섞여 있어 다시 정렬함)' : ''}`);
    L.push(`  노선 정보 연결: ${r.routesLinked ? 'trips.txt/routes.txt 사용' : '안 함'}`);
    L.push('');
  }
  if (r.notices.length) { L.push('[안내]'); r.notices.forEach((x) => L.push(`  - ${x}`)); L.push(''); }
  if (r.warnings.length) { L.push('[경고]'); r.warnings.forEach((x) => L.push(`  - ${x}`)); L.push(''); }
  if (r.fieldMap.length) {
    L.push('[SHP 필드 이름] (Shapefile 필드명은 최대 10자)');
    for (const m of r.fieldMap) L.push(`  ${m.layer}.${m.name.padEnd(10)} <- ${m.source} (${m.type}${m.length})${m.note ? ' ' + m.note : ''}`);
    L.push('');
  }
  if (r.invalidTotal) L.push(`제외된 행 상세: invalid_rows.csv (${n(r.invalidTotal)}건)`);
  return L.join('\r\n') + '\r\n';
}
