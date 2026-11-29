// DBF field names: max 10 ASCII characters, case-insensitive unique.
// Known long GTFS column names get readable abbreviations; everything else is
// sanitised and truncated, then de-duplicated with a numeric suffix.

export const KNOWN_ABBREVIATIONS = {
  location_type: 'loc_type',
  parent_station: 'parent_sta',
  stop_timezone: 'stop_tz',
  wheelchair_boarding: 'wheelchair',
  platform_code: 'plat_code',
  tts_stop_name: 'tts_name',
  stop_access: 'stop_acces',
  shape_dist_traveled: 'dist_trav',
  route_short_name: 'rt_short',
  route_long_name: 'rt_long',
  route_type: 'rt_type',
};

// Names ArcGIS reserves or that confuse geodatabase import.
const RESERVED = new Set(['fid', 'shape', 'oid', 'objectid', 'shape_leng', 'shape_area', 'shape_len']);

export const MAX_FIELD_NAME = 10;

function sanitize(name, index) {
  let s = (name || '').replace(/[^A-Za-z0-9_]/g, '_').replace(/_+/g, '_');
  s = s.replace(/^_+/, '').replace(/_+$/, '');
  if (!s) s = `field_${index + 1}`;
  if (/^[0-9]/.test(s)) s = 'f' + s;
  return s;
}

/**
 * @param {string[]} sourceNames
 * @param {string[]} [taken] names already used (e.g. fixed fields)
 * @returns {{source:string, name:string, changed:boolean, reason:string}[]}
 */
export function makeFieldNames(sourceNames, taken = []) {
  const used = new Set(taken.map((t) => t.toLowerCase()));
  return sourceNames.map((src, i) => {
    let base;
    let reason = '';
    if (KNOWN_ABBREVIATIONS[src]) {
      base = KNOWN_ABBREVIATIONS[src];
      reason = '10자 제한 약어';
    } else {
      base = sanitize(src, i);
      if (base !== src) reason = '영문/숫자/_ 외 문자 치환';
      if (base.length > MAX_FIELD_NAME) {
        base = base.slice(0, MAX_FIELD_NAME);
        reason = '10자 제한으로 자름';
      }
    }
    if (RESERVED.has(base.toLowerCase())) {
      base = (base.slice(0, MAX_FIELD_NAME - 2) + '_g');
      reason = 'ArcGIS 예약어 회피';
    }
    let name = base;
    let n = 1;
    while (used.has(name.toLowerCase())) {
      n++;
      const suffix = '_' + n;
      name = base.slice(0, MAX_FIELD_NAME - suffix.length) + suffix;
      reason = '중복 이름 회피';
    }
    used.add(name.toLowerCase());
    return { source: src, name, changed: name !== src, reason: name !== src ? reason : '' };
  });
}
