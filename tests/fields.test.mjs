import test from 'node:test';
import assert from 'node:assert/strict';
import { makeFieldNames } from '../src/fields.js';

test('known GTFS columns get readable 10-char abbreviations', () => {
  const m = makeFieldNames(['stop_id', 'location_type', 'parent_station', 'wheelchair_boarding', 'stop_timezone', 'platform_code']);
  assert.deepEqual(m.map((x) => x.name), ['stop_id', 'loc_type', 'parent_sta', 'wheelchair', 'stop_tz', 'plat_code']);
});

test('all names are <= 10 ASCII chars and unique case-insensitively', () => {
  const src = ['very_long_column_a', 'very_long_column_b', 'VERY_LONG_COLUMN_C', '정류장명', '', '123abc', 'shape', 'FID', 'a-b c'];
  const m = makeFieldNames(src);
  const names = m.map((x) => x.name);
  for (const n of names) {
    assert.ok(n.length <= 10, n);
    assert.match(n, /^[A-Za-z][A-Za-z0-9_]*$/);
  }
  assert.equal(new Set(names.map((n) => n.toLowerCase())).size, names.length);
  assert.equal(names[0], 'very_long_');
  assert.equal(names[1], 'very_lon_2');
  assert.equal(names[2], 'VERY_LON_3');
  assert.equal(names[5], 'f123abc');
  assert.notEqual(names[6].toLowerCase(), 'shape');
  assert.notEqual(names[7].toLowerCase(), 'fid');
});

test('short valid names pass through unchanged', () => {
  const m = makeFieldNames(['stop_name', 'zone_id']);
  assert.deepEqual(m.map((x) => [x.name, x.changed]), [['stop_name', false], ['zone_id', false]]);
});
