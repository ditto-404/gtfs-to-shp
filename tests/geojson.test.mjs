import test from 'node:test';
import assert from 'node:assert/strict';
import { openAsBlob } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { convertGtfs } from '../src/index.js';
import { readShp, readDbf } from './helpers.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const SAMPLE = join(here, '..', 'samples', 'sample-gtfs.zip');
const SAMPLE_NO_SHAPES = join(here, '..', 'samples', 'sample-gtfs-no-shapes.zip');
const json = (u8) => JSON.parse(new TextDecoder().decode(u8));

test('geojson: valid RFC 7946 FeatureCollections with [lon, lat] and full GTFS property names', async () => {
  const { files } = await convertGtfs(await openAsBlob(SAMPLE), { format: 'geojson' });
  assert.ok(!files['stops.shp'], 'no shapefile in geojson mode');
  assert.ok(!files['field_mapping.csv']);
  const stops = json(files['stops.geojson']);
  assert.equal(stops.type, 'FeatureCollection');
  assert.equal(stops.crs, undefined);
  assert.equal(stops.features.length, 11);
  const s = stops.features.find((f) => f.properties.stop_id === 'S0202');
  assert.deepEqual(s.geometry, { type: 'Point', coordinates: [126.9768, 37.5716] });
  assert.equal(s.properties.stop_name, '광화문, 세종대로');
  assert.equal(s.properties.wheelchair_boarding, '2'); // full name, no 10-char limit
  assert.equal(s.properties.stop_lat, 37.5716);
  assert.equal(stops.features.find((f) => f.properties.stop_id === 'S0101').properties.stop_code, '00101');

  const shapes = json(files['shapes.geojson']);
  assert.equal(shapes.features.length, 3);
  const a = shapes.features.find((f) => f.properties.shape_id === 'SH_101_A');
  assert.equal(a.geometry.type, 'LineString');
  assert.equal(a.geometry.coordinates.length, 7);
  assert.deepEqual(a.geometry.coordinates[1], [126.9745, 37.558]);
  assert.deepEqual(a.properties.route_ids, ['R10']);
  assert.equal(a.properties.route_long_name, '중앙역-경복궁 간선');
  assert.equal(a.properties.trip_count, 2);
});

test('geojson and shp from the same model agree on features and coordinates', async () => {
  const { files } = await convertGtfs(await openAsBlob(SAMPLE), { format: 'all' });
  const gj = json(files['shapes.geojson']);
  const shp = readShp(files['shapes.shp']);
  const dbf = readDbf(files['shapes.dbf']);
  assert.equal(gj.features.length, shp.records.length);
  gj.features.forEach((f, i) => {
    assert.equal(f.properties.shape_id, dbf.rows[i].shape_id);
    assert.deepEqual(f.geometry.coordinates, shp.records[i].points);
  });
  const sgj = json(files['stops.geojson']);
  const sshp = readShp(files['stops.shp']);
  sgj.features.forEach((f, i) => assert.deepEqual(f.geometry.coordinates, [sshp.records[i].x, sshp.records[i].y]));
});

test('geojson without shapes.txt writes only stops.geojson', async () => {
  const { files, report } = await convertGtfs(await openAsBlob(SAMPLE_NO_SHAPES), { format: 'geojson' });
  assert.ok(files['stops.geojson']);
  assert.ok(!files['shapes.geojson']);
  assert.ok(report.notices.some((x) => x.includes('shapes.txt가 없어')));
});

test('includeRoutes=false leaves route properties out', async () => {
  const { files } = await convertGtfs(await openAsBlob(SAMPLE), { format: 'geojson', includeRoutes: false });
  const p = json(files['shapes.geojson']).features[0].properties;
  assert.equal(p.route_ids, undefined);
  assert.equal(p.shape_id, 'SH_101_A');
});

test('unknown format is rejected', async () => {
  await assert.rejects(convertGtfs(await openAsBlob(SAMPLE), { format: 'kml' }), TypeError);
});
