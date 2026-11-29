// Read a GTFS ZIP into a format-neutral model (stops + ordered shape lines).
// Writers in shapefile-output.js and geojson.js turn this model into files.
// Uses only Blob, TextDecoder and typed arrays, so it runs in Node and in
// browsers. Nothing is sent over the network.
import { listZipEntries, streamZipEntry, ZipError } from './zip.js';
import { CsvParser, normalizeHeader } from './csv.js';

export class GtfsError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'GtfsError';
    this.code = code;
  }
}

export const LIMITS = {
  warnTextBytes: 1024 * 1024 * 1024,
  warnShapePoints: 20_000_000,
  maxReportedInvalid: 10_000,
};

const GTFS_FILES = ['stops.txt', 'shapes.txt', 'trips.txt', 'routes.txt', 'agency.txt', 'stop_times.txt'];

const basename = (path) => path.split('/').pop();
const n = (v) => (v ?? 0).toLocaleString('ko-KR');

/** Locate GTFS text files inside the archive (top level or inside a folder). */
export function locateGtfsFiles(entries) {
  const found = {};
  const duplicates = [];
  const nestedZips = [];
  for (const e of entries) {
    if (e.isDir || e.name.includes('__MACOSX/')) continue;
    const base = basename(e.name);
    if (base.startsWith('._')) continue;
    const lower = base.toLowerCase();
    if (lower.endsWith('.zip')) nestedZips.push(e.name);
    if (!GTFS_FILES.includes(lower)) continue;
    const key = lower.replace('.txt', '');
    if (!found[key]) found[key] = e;
    else {
      duplicates.push(e.name);
      if (e.name.split('/').length < found[key].name.split('/').length) found[key] = e;
    }
  }
  return { found, duplicates, nestedZips };
}

export function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  const u = ['KB', 'MB', 'GB', 'TB'];
  let v = bytes / 1024, i = 0;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${v.toFixed(v >= 100 ? 0 : 1)} ${u[i]}`;
}

/** Which GTFS files exist and how big they are, from the ZIP directory only. */
export async function inspectGtfs(blob) {
  const entries = await openZip(blob);
  const { found, duplicates, nestedZips } = locateGtfsFiles(entries);
  const files = {};
  for (const [k, e] of Object.entries(found)) files[k] = { path: e.name, compSize: e.compSize, uncompSize: e.uncompSize };
  const warnings = [];
  if (duplicates.length) warnings.push(`같은 이름의 GTFS 파일이 여러 폴더에 있습니다. 가장 상위 폴더의 파일을 사용합니다: ${duplicates.join(', ')}`);
  if (!files.stops && nestedZips.length) warnings.push(`ZIP 안에 또 다른 ZIP이 있습니다(${nestedZips.slice(0, 3).join(', ')}). 안쪽 ZIP을 꺼내서 사용해 주세요.`);
  for (const k of ['stops', 'shapes']) {
    if (files[k] && files[k].uncompSize > LIMITS.warnTextBytes) {
      warnings.push(`${k}.txt가 매우 큽니다(${formatBytes(files[k].uncompSize)}). 메모리가 부족하면 변환이 실패할 수 있습니다.`);
    }
  }
  return { entryCount: entries.length, files, warnings, fileSize: blob.size };
}

async function openZip(blob) {
  try {
    return await listZipEntries(blob);
  } catch (err) {
    if (err instanceof ZipError) throw new GtfsError(err.code, err.message);
    throw err;
  }
}

// ---------------------------------------------------------------- decoding

const SNIFF_BYTES = 256 * 1024;

/** Bytes -> text. Detects UTF-8 (with or without BOM) vs CP949/EUC-KR. */
function makeDecoder(encodingOption, onText, onDetected) {
  let decoder = null;
  let pending = [];
  let pendingLen = 0;
  let replacementCount = 0;

  function choose(sample) {
    let enc = encodingOption;
    if (enc === 'auto') {
      try {
        new TextDecoder('utf-8', { fatal: true }).decode(sample, { stream: true });
        enc = 'utf-8';
      } catch {
        enc = 'euc-kr';
      }
    }
    decoder = new TextDecoder(enc);
    onDetected(enc);
  }
  function emit(bytes, final) {
    const t = decoder.decode(bytes, { stream: !final });
    if (t) {
      for (let i = t.indexOf('�'); i !== -1; i = t.indexOf('�', i + 1)) replacementCount++;
      onText(t);
    }
  }
  return {
    push(bytes, final) {
      if (!decoder) {
        pending.push(bytes);
        pendingLen += bytes.length;
        if (pendingLen < SNIFF_BYTES && !final) return;
        const sample = new Uint8Array(pendingLen);
        let o = 0;
        for (const p of pending) { sample.set(p, o); o += p.length; }
        pending = null;
        choose(sample);
        emit(sample, final);
        return;
      }
      emit(bytes, final);
    },
    get replacementCount() { return replacementCount; },
  };
}

async function readCsv(blob, entry, { encoding, onHeader, onRow, onProgress }) {
  let header = null;
  let rows = 0;
  let extraFieldRows = 0;
  let detected = 'utf-8';
  const parser = new CsvParser((rec) => {
    if (!header) {
      header = rec.map(normalizeHeader);
      onHeader(header);
      return;
    }
    rows++;
    if (rec.length > header.length) extraFieldRows++;
    onRow(rec, rows);
  });
  const dec = makeDecoder(encoding, (t) => parser.push(t), (e) => { detected = e; });
  await streamZipEntry(blob, entry, (bytes, final) => {
    dec.push(bytes, final);
    if (final) parser.end();
  }, onProgress);
  return {
    header: header || [], rows, encoding: detected, replacementCount: dec.replacementCount,
    unterminatedQuote: parser.unterminatedQuote, extraFieldRows,
  };
}

function noteDecodeIssues(file, meta, report) {
  if (meta.replacementCount > 0) {
    report.warnings.push(`${file}에서 ${meta.encoding}로 해석할 수 없는 문자 ${n(meta.replacementCount)}개가 '�'로 바뀌었습니다. 인코딩 옵션을 바꿔 다시 변환해 보세요.`);
  }
  if (meta.unterminatedQuote) report.warnings.push(`${file}의 마지막 부분에 닫히지 않은 큰따옴표(")가 있습니다. 파일이 잘렸을 수 있습니다.`);
  if (meta.extraFieldRows) report.warnings.push(`${file}에서 열 이름보다 값이 많은 행이 ${n(meta.extraFieldRows)}개 있어 남는 값은 무시했습니다.`);
}

// ---------------------------------------------------------------- helpers

const NUM_RE = /^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/;

export function parseNum(s) {
  if (s == null) return NaN;
  const t = s.trim();
  if (!t || !NUM_RE.test(t)) return NaN;
  return Number(t);
}

/** Returns null if valid, otherwise a Korean reason string. */
export function coordProblem(latStr, lonStr) {
  const la = (latStr ?? '').trim(), lo = (lonStr ?? '').trim();
  if (!la || !lo) return '좌표 없음';
  const lat = parseNum(la), lon = parseNum(lo);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return '숫자가 아닌 좌표';
  if (Math.abs(lat) > 90) {
    if (Math.abs(lon) <= 90 && Math.abs(lat) <= 180) return '위도/경도가 뒤바뀐 것으로 보임';
    return '위도 범위 초과(-90~90)';
  }
  if (Math.abs(lon) > 180) return '경도 범위 초과(-180~180)';
  if (lat === 0 && lon === 0) return '(0, 0) 좌표';
  return null;
}

class GrowF64 {
  constructor(cap = 1 << 16) { this.a = new Float64Array(cap); this.n = 0; }
  push(v) {
    if (this.n === this.a.length) { const b = new Float64Array(this.a.length * 2); b.set(this.a); this.a = b; }
    this.a[this.n++] = v;
  }
  view() { return this.a.subarray(0, this.n); }
}

class GrowU32 {
  constructor(cap = 1 << 16) { this.a = new Uint32Array(cap); this.n = 0; }
  push(v) {
    if (this.n === this.a.length) { const b = new Uint32Array(this.a.length * 2); b.set(this.a); this.a = b; }
    this.a[this.n++] = v;
  }
  view() { return this.a.subarray(0, this.n); }
}

export function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371.0088;
  const r = Math.PI / 180;
  const dLat = (lat2 - lat1) * r;
  const dLon = (lon2 - lon1) * r;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

const yieldToLoop = () => new Promise((resolve) => setTimeout(resolve, 0));

// ---------------------------------------------------------------- main

/**
 * Read a GTFS ZIP into a model.
 * @param {Blob} blob
 * @param {object} [opts]
 * @param {'auto'|'utf-8'|'euc-kr'} [opts.encoding='auto']
 * @param {boolean} [opts.includeRoutes=true] attach route info to shapes via trips.txt/routes.txt
 * @param {(p:{stage:string, label:string, ratio:number})=>void} [opts.onProgress]
 * @param {string} [opts.inputName]
 */
export async function readGtfs(blob, opts = {}) {
  const encoding = opts.encoding || 'auto';
  const includeRoutes = opts.includeRoutes !== false;
  const progress = opts.onProgress || (() => {});

  const report = {
    input: { name: opts.inputName || 'gtfs.zip', size: blob.size },
    stops: null,
    shapes: null,
    routesLinked: false,
    notices: [],
    warnings: [],
    encodings: {},
    invalid: [],
    invalidTotal: 0,
  };
  const addInvalid = (file, row, id, reason, value) => {
    report.invalidTotal++;
    if (report.invalid.length < LIMITS.maxReportedInvalid) report.invalid.push([file, row, id, reason, value]);
  };

  progress({ stage: 'inspect', label: 'ZIP 구조 확인', ratio: 0 });
  const entries = await openZip(blob);
  const { found, duplicates, nestedZips } = locateGtfsFiles(entries);
  if (duplicates.length) report.warnings.push(`같은 이름의 GTFS 파일이 여러 개 있어 가장 상위 폴더의 파일을 사용했습니다: ${duplicates.join(', ')}`);
  if (!found.stops) {
    const hint = nestedZips.length ? ` ZIP 안에 다른 ZIP(${nestedZips[0]})이 있습니다. 안쪽 ZIP을 꺼내서 사용해 주세요.` : '';
    throw new GtfsError('NO_STOPS', `stops.txt를 찾을 수 없습니다. GTFS ZIP이 맞는지 확인해 주세요.${hint}`);
  }

  const ctx = { blob, encoding, progress, addInvalid, report };
  const stops = await readStops(found.stops, ctx);

  let shapes = null;
  if (!found.shapes) {
    report.notices.push('shapes.txt가 없어 노선 형상(Polyline)을 만들 수 없습니다. 정류장(Point)만 변환했습니다. 정류장을 순서대로 이어 임의의 노선을 만들지 않습니다.');
  } else {
    const routeInfo = includeRoutes && found.trips ? await readRouteLinks(found.trips, found.routes, ctx) : null;
    shapes = await readShapes(found.shapes, routeInfo, ctx);
  }
  return { stops, shapes, report };
}

async function readStops(entry, { blob, encoding, progress, addInvalid, report }) {
  let cols = null;
  let iLat = -1, iLon = -1, iId = -1;
  const values = [];
  const lats = new GrowF64();
  const lons = new GrowF64();
  const ids = new Set();
  let duplicateIds = 0, emptyIds = 0, total = 0, excluded = 0;
  const reasons = {};

  progress({ stage: 'stops', label: 'stops.txt 읽기', ratio: 0 });
  const meta = await readCsv(blob, entry, {
    encoding,
    onHeader(h) {
      cols = h;
      iId = h.indexOf('stop_id');
      iLat = h.indexOf('stop_lat');
      iLon = h.indexOf('stop_lon');
      const missing = ['stop_id', 'stop_lat', 'stop_lon'].filter((c) => !h.includes(c));
      if (missing.length) {
        throw new GtfsError('STOPS_COLUMNS', `stops.txt에 필수 열이 없습니다: ${missing.join(', ')}. (첫 줄이 열 이름인지 확인해 주세요. 인식된 열: ${h.join(', ') || '없음'})`);
      }
    },
    onRow(rec, rowNo) {
      total++;
      const id = (rec[iId] ?? '').trim();
      const problem = coordProblem(rec[iLat], rec[iLon]);
      if (problem) {
        excluded++;
        reasons[problem] = (reasons[problem] || 0) + 1;
        addInvalid('stops.txt', rowNo, id, problem, `lat=${rec[iLat] ?? ''}, lon=${rec[iLon] ?? ''}`);
        return;
      }
      if (!id) emptyIds++;
      else if (ids.has(id)) duplicateIds++;
      else ids.add(id);
      const row = new Array(cols.length);
      for (let k = 0; k < cols.length; k++) row[k] = rec[k] ?? '';
      values.push(row);
      lats.push(parseNum(rec[iLat]));
      lons.push(parseNum(rec[iLon]));
    },
    onProgress: (r, t) => progress({ stage: 'stops', label: 'stops.txt 읽기', ratio: t ? r / t : 1 }),
  });
  report.encodings['stops.txt'] = meta.encoding;
  noteDecodeIssues('stops.txt', meta, report);

  if (values.length === 0) {
    if (total === 0) throw new GtfsError('STOPS_EMPTY', 'stops.txt에 정류장 데이터가 없습니다.');
    throw new GtfsError('STOPS_NO_VALID', `stops.txt의 정류장 ${n(total)}개 모두 좌표가 올바르지 않습니다. 위도(stop_lat)와 경도(stop_lon) 값을 확인해 주세요.`);
  }
  if (duplicateIds) report.warnings.push(`중복된 stop_id가 ${n(duplicateIds)}건 있습니다(모두 포함했습니다).`);
  if (emptyIds) report.warnings.push(`stop_id가 비어 있는 정류장이 ${n(emptyIds)}건 있습니다(포함했습니다).`);

  report.stops = { total, written: values.length, excluded, reasons };
  return { columns: cols, iLat, iLon, values, lat: lats.view(), lon: lons.view() };
}

async function readRouteLinks(tripsEntry, routesEntry, { blob, encoding, progress, report }) {
  let iRoute = -1, iShape = -1;
  const byShape = new Map();
  progress({ stage: 'trips', label: 'trips.txt 읽기(노선 연결)', ratio: 0 });
  const meta = await readCsv(blob, tripsEntry, {
    encoding,
    onHeader(h) { iRoute = h.indexOf('route_id'); iShape = h.indexOf('shape_id'); },
    onRow(rec) {
      if (iShape < 0 || iRoute < 0) return;
      const sid = (rec[iShape] ?? '').trim();
      if (!sid) return;
      let o = byShape.get(sid);
      if (!o) { o = { routes: new Set(), trips: 0 }; byShape.set(sid, o); }
      o.routes.add((rec[iRoute] ?? '').trim());
      o.trips++;
    },
    onProgress: (r, t) => progress({ stage: 'trips', label: 'trips.txt 읽기(노선 연결)', ratio: t ? r / t : 1 }),
  });
  report.encodings['trips.txt'] = meta.encoding;
  if (iShape < 0 || iRoute < 0) {
    report.warnings.push('trips.txt에 shape_id 또는 route_id 열이 없어 노선 정보를 연결하지 않았습니다.');
    return null;
  }

  const routes = new Map();
  if (routesEntry) {
    let ri = {};
    progress({ stage: 'routes', label: 'routes.txt 읽기', ratio: 0 });
    const rm = await readCsv(blob, routesEntry, {
      encoding,
      onHeader(h) {
        ri = { id: h.indexOf('route_id'), s: h.indexOf('route_short_name'), l: h.indexOf('route_long_name'), t: h.indexOf('route_type') };
      },
      onRow(rec) {
        if (ri.id < 0) return;
        routes.set((rec[ri.id] ?? '').trim(), {
          short: ri.s >= 0 ? (rec[ri.s] ?? '') : '',
          long: ri.l >= 0 ? (rec[ri.l] ?? '') : '',
          type: ri.t >= 0 ? (rec[ri.t] ?? '') : '',
        });
      },
      onProgress: (r, t) => progress({ stage: 'routes', label: 'routes.txt 읽기', ratio: t ? r / t : 1 }),
    });
    report.encodings['routes.txt'] = rm.encoding;
  }
  report.routesLinked = true;
  return { byShape, routes };
}

async function readShapes(entry, routeInfo, { blob, encoding, progress, addInvalid, report }) {
  let ih = {};
  const shapeIds = [];
  const shapeIndex = new Map();
  const sIdx = new GrowU32();
  const seq = new GrowF64();
  const lat = new GrowF64();
  const lon = new GrowF64();
  const dist = new GrowF64();
  let hasDist = false;
  let total = 0, badPoints = 0;
  let missingCols = null;

  progress({ stage: 'shapes', label: 'shapes.txt 읽기', ratio: 0 });
  const meta = await readCsv(blob, entry, {
    encoding,
    onHeader(h) {
      ih = {
        id: h.indexOf('shape_id'), lat: h.indexOf('shape_pt_lat'), lon: h.indexOf('shape_pt_lon'),
        seq: h.indexOf('shape_pt_sequence'), dist: h.indexOf('shape_dist_traveled'),
      };
      const miss = ['shape_id', 'shape_pt_lat', 'shape_pt_lon', 'shape_pt_sequence'].filter((c) => !h.includes(c));
      if (miss.length) missingCols = miss;
      hasDist = ih.dist >= 0;
    },
    onRow(rec, rowNo) {
      if (missingCols) return;
      total++;
      const id = (rec[ih.id] ?? '').trim();
      if (!id) { badPoints++; addInvalid('shapes.txt', rowNo, '', 'shape_id 없음', ''); return; }
      const problem = coordProblem(rec[ih.lat], rec[ih.lon]);
      if (problem) {
        badPoints++;
        addInvalid('shapes.txt', rowNo, id, problem, `lat=${rec[ih.lat] ?? ''}, lon=${rec[ih.lon] ?? ''}`);
        return;
      }
      const sq = parseNum(rec[ih.seq]);
      if (!Number.isFinite(sq) || sq < 0) {
        badPoints++;
        addInvalid('shapes.txt', rowNo, id, 'shape_pt_sequence가 0 이상의 숫자가 아님', rec[ih.seq] ?? '');
        return;
      }
      let si = shapeIndex.get(id);
      if (si === undefined) { si = shapeIds.length; shapeIds.push(id); shapeIndex.set(id, si); }
      sIdx.push(si);
      seq.push(sq);
      lat.push(parseNum(rec[ih.lat]));
      lon.push(parseNum(rec[ih.lon]));
      dist.push(hasDist ? parseNum(rec[ih.dist]) : NaN);
    },
    onProgress: (r, t) => progress({ stage: 'shapes', label: 'shapes.txt 읽기', ratio: t ? r / t : 1 }),
  });
  report.encodings['shapes.txt'] = meta.encoding;
  noteDecodeIssues('shapes.txt', meta, report);

  if (missingCols) {
    report.warnings.push(`shapes.txt에 필수 열이 없어 노선 형상을 만들지 못했습니다: ${missingCols.join(', ')}`);
    report.shapes = { error: true, totalPoints: 0, written: 0 };
    return null;
  }
  if (total > LIMITS.warnShapePoints) report.warnings.push(`shapes.txt 점이 ${n(total)}개로 매우 많습니다.`);

  progress({ stage: 'shapes-sort', label: 'shape_pt_sequence 순서로 정렬', ratio: 0 });
  await yieldToLoop();

  const N = sIdx.n;
  const S = sIdx.view(), Q = seq.view();
  const order = new Uint32Array(N);
  for (let i = 0; i < N; i++) order[i] = i;
  let sorted = true;
  for (let i = 1; i < N; i++) {
    if (S[i] < S[i - 1] || (S[i] === S[i - 1] && Q[i] < Q[i - 1])) { sorted = false; break; }
  }
  if (!sorted) order.sort((a, b) => (S[a] - S[b]) || (Q[a] - Q[b]) || (a - b));

  const La = lat.view(), Lo = lon.view(), D = dist.view();
  const lines = [];
  let dupSeq = 0, skippedShapes = 0;
  for (let i = 0; i < N;) {
    const s = S[order[i]];
    let j = i;
    while (j < N && S[order[j]] === s) j++;
    const np = j - i;
    if (np < 2) {
      skippedShapes++;
      addInvalid('shapes.txt', '', shapeIds[s], '유효한 점이 2개 미만이라 선을 만들 수 없음', `${np}개`);
      i = j;
      continue;
    }
    const xs = new Float64Array(np), ys = new Float64Array(np);
    let len = 0, maxDist = NaN, prevSeq = NaN;
    for (let k = 0; k < np; k++) {
      const p = order[i + k];
      xs[k] = Lo[p]; ys[k] = La[p];
      if (k > 0) len += haversineKm(ys[k - 1], xs[k - 1], ys[k], xs[k]);
      if (Q[p] === prevSeq) dupSeq++;
      prevSeq = Q[p];
      if (Number.isFinite(D[p]) && !(D[p] <= maxDist)) maxDist = D[p];
    }
    const line = { id: shapeIds[s], xs, ys, np, lengthKm: len, maxDist };
    if (routeInfo) {
      const link = routeInfo.byShape.get(line.id);
      const rids = link ? [...link.routes].filter(Boolean).sort() : [];
      const r0 = rids.length ? routeInfo.routes.get(rids[0]) : null;
      Object.assign(line, {
        routeIds: rids,
        tripCount: link ? link.trips : 0,
        routeShortName: r0 ? r0.short : '',
        routeLongName: r0 ? r0.long : '',
        routeType: r0 ? r0.type : '',
      });
    }
    lines.push(line);
    i = j;
  }

  if (dupSeq) report.warnings.push(`같은 shape 안에서 shape_pt_sequence가 중복된 점이 ${n(dupSeq)}개 있습니다(원래 행 순서대로 연결했습니다).`);
  if (skippedShapes) report.warnings.push(`유효한 점이 2개 미만인 shape ${n(skippedShapes)}개는 제외했습니다.`);
  if (lines.length === 0) {
    report.warnings.push('shapes.txt에서 선으로 만들 수 있는 shape가 없어 노선 형상을 만들지 않았습니다.');
    report.shapes = { error: true, totalPoints: total, written: 0, badPoints };
    return null;
  }

  report.shapes = { totalPoints: total, badPoints, written: lines.length, skippedShapes, reordered: !sorted };
  return {
    lines,
    hasDist,
    hasRoutes: !!routeInfo,
    hasRouteNames: !!routeInfo && routeInfo.routes.size > 0,
  };
}
