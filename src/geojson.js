// Model -> GeoJSON (RFC 7946). Coordinates are [longitude, latitude] in
// WGS 84, so no "crs" member is written. Unlike Shapefile, property names
// keep their full GTFS names and values have no length limit.

const enc = new TextEncoder();
const CHUNK_FEATURES = 2000;

/** Encode a FeatureCollection feature by feature to avoid one huge string. */
function collection(count, featureJson) {
  const parts = [enc.encode('{"type":"FeatureCollection","features":[\n')];
  let buf = [];
  for (let i = 0; i < count; i++) {
    buf.push(featureJson(i));
    if (buf.length === CHUNK_FEATURES || i === count - 1) {
      parts.push(enc.encode(buf.join(',\n') + (i === count - 1 ? '\n' : ',\n')));
      buf = [];
    }
  }
  parts.push(enc.encode(']}\n'));
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

const num = (v) => (Number.isFinite(v) ? v : null);

/**
 * @param {object} model from readGtfs
 * @returns {{files: Record<string, Uint8Array>}}
 */
export function writeGeoJSON(model) {
  const files = {};
  const st = model.stops;
  files['stops.geojson'] = collection(st.values.length, (r) => {
    const props = {};
    st.columns.forEach((c, k) => {
      props[c || `field_${k + 1}`] = k === st.iLat ? st.lat[r] : k === st.iLon ? st.lon[r] : st.values[r][k];
    });
    return JSON.stringify({ type: 'Feature', geometry: { type: 'Point', coordinates: [st.lon[r], st.lat[r]] }, properties: props });
  });

  const sh = model.shapes;
  if (sh) {
    files['shapes.geojson'] = collection(sh.lines.length, (i) => {
      const l = sh.lines[i];
      const coords = new Array(l.np);
      for (let k = 0; k < l.np; k++) coords[k] = [l.xs[k], l.ys[k]];
      const props = { shape_id: l.id, pt_count: l.np, length_km: Math.round(l.lengthKm * 1e6) / 1e6 };
      if (sh.hasDist) props.dist_max = num(l.maxDist);
      if (sh.hasRoutes) Object.assign(props, { route_ids: l.routeIds, route_count: l.routeIds.length, trip_count: l.tripCount });
      if (sh.hasRouteNames) Object.assign(props, { route_short_name: l.routeShortName, route_long_name: l.routeLongName, route_type: l.routeType });
      return JSON.stringify({ type: 'Feature', geometry: { type: 'LineString', coordinates: coords }, properties: props });
    });
  }
  return { files };
}
