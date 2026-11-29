// Model -> Shapefile layers (stops Point, shapes Polyline) with .prj/.cpg.
import { makeFieldNames } from './fields.js';
import {
  writePointShapefile, writePolylineShapefile, writeDbf, utf8Length, charWidth,
  PRJ_WGS84, CPG_UTF8, MAX_CHAR_WIDTH,
} from './shapefile.js';

const enc = new TextEncoder();
const n = (v) => (v ?? 0).toLocaleString('ko-KR');

function maxBytes(values) {
  let max = 1;
  for (const v of values) {
    if (v && v.length * 3 > max) { const b = utf8Length(v); if (b > max) max = b; }
  }
  return max;
}

/**
 * @param {object} model from readGtfs
 * @returns {{files: Record<string, Uint8Array>, fieldMap: object[], warnings: string[]}}
 */
export function writeShapefiles(model) {
  const files = {};
  const fieldMap = [];
  const warnings = [];

  // ------------------------------------------------ stops
  const st = model.stops;
  const names = makeFieldNames(st.columns);
  const fields = st.columns.map((c, k) => {
    if (k === st.iLat || k === st.iLon) return { name: names[k].name, type: 'N', length: 19, decimals: 9, source: c };
    const max = maxBytes(st.values.map((r) => r[k]));
    return { name: names[k].name, type: 'C', length: charWidth(max), source: c, overflow: max > MAX_CHAR_WIDTH };
  });
  const pts = writePointShapefile(st.lon, st.lat);
  const dbf = writeDbf(fields, st.values.length, (r, f) => {
    if (f === st.iLat) return st.lat[r];
    if (f === st.iLon) return st.lon[r];
    return st.values[r][f];
  });
  Object.assign(files, {
    'stops.shp': pts.shp, 'stops.shx': pts.shx, 'stops.dbf': dbf.bytes,
    'stops.prj': enc.encode(PRJ_WGS84), 'stops.cpg': enc.encode(CPG_UTF8),
  });
  fields.forEach((f, k) => fieldMap.push({
    layer: 'stops', source: f.source, name: f.name, type: f.type, length: f.length, decimals: f.decimals || 0,
    note: [names[k].reason, f.overflow ? '254바이트 초과 값은 잘림' : ''].filter(Boolean).join('; '),
  }));
  if (dbf.truncated) warnings.push(`정류장 속성 값 ${n(dbf.truncated)}개가 DBF 문자 필드 한도(254바이트)를 넘어 잘렸습니다.`);

  // ------------------------------------------------ shapes
  const sh = model.shapes;
  if (sh) {
    const defs = [
      { source: 'shape_id', name: 'shape_id', type: 'C', get: (l) => l.id },
      { source: '(점 개수)', name: 'pt_count', type: 'N', length: 10, decimals: 0, get: (l) => l.np },
      { source: '(측지 길이 km, 계산값)', name: 'length_km', type: 'N', length: 18, decimals: 6, get: (l) => l.lengthKm },
    ];
    if (sh.hasDist) defs.push({ source: 'shape_dist_traveled (최댓값)', name: 'dist_max', type: 'N', length: 18, decimals: 6, get: (l) => (Number.isNaN(l.maxDist) ? null : l.maxDist) });
    if (sh.hasRoutes) {
      defs.push(
        { source: 'route_id (trips.txt, ;로 구분)', name: 'route_ids', type: 'C', get: (l) => l.routeIds.join(';') },
        { source: '(연결된 노선 수)', name: 'route_cnt', type: 'N', length: 10, decimals: 0, get: (l) => l.routeIds.length },
        { source: '(연결된 운행 수)', name: 'trip_cnt', type: 'N', length: 10, decimals: 0, get: (l) => l.tripCount },
      );
    }
    if (sh.hasRouteNames) {
      defs.push(
        { source: 'route_short_name (첫 노선)', name: 'rt_short', type: 'C', get: (l) => l.routeShortName },
        { source: 'route_long_name (첫 노선)', name: 'rt_long', type: 'C', get: (l) => l.routeLongName },
        { source: 'route_type (첫 노선)', name: 'rt_type', type: 'C', get: (l) => l.routeType },
      );
    }
    const sfields = defs.map((d) => {
      if (d.type === 'N') return { name: d.name, type: 'N', length: d.length, decimals: d.decimals };
      const max = maxBytes(sh.lines.map((l) => String(d.get(l) ?? '')));
      d.overflow = max > MAX_CHAR_WIDTH;
      return { name: d.name, type: 'C', length: charWidth(max) };
    });
    const lines = writePolylineShapefile(sh.lines);
    const sdbf = writeDbf(sfields, sh.lines.length, (r, f) => defs[f].get(sh.lines[r]));
    Object.assign(files, {
      'shapes.shp': lines.shp, 'shapes.shx': lines.shx, 'shapes.dbf': sdbf.bytes,
      'shapes.prj': enc.encode(PRJ_WGS84), 'shapes.cpg': enc.encode(CPG_UTF8),
    });
    sfields.forEach((f, k) => fieldMap.push({
      layer: 'shapes', source: defs[k].source, name: f.name, type: f.type, length: f.length, decimals: f.decimals || 0,
      note: defs[k].overflow ? '254바이트 초과 값은 잘림' : '',
    }));
    if (sdbf.truncated) warnings.push(`노선 형상 속성 값 ${n(sdbf.truncated)}개가 254바이트를 넘어 잘렸습니다(주로 route_ids).`);
  }
  return { files, fieldMap, warnings };
}
