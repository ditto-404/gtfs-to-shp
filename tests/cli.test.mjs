import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unzip } from './helpers.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const CLI = join(here, '..', 'bin', 'gtfs-to-shp.js');
const SAMPLE = join(here, '..', 'samples', 'sample-gtfs.zip');

const run = (...args) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });
const tmp = () => mkdtempSync(join(tmpdir(), 'gtfs-cli-'));

test('cli: default writes shapefiles into a folder', () => {
  const out = join(tmp(), 'out');
  const r = run(SAMPLE, '-o', out, '-q');
  assert.equal(r.status, 0, r.stderr);
  const files = readdirSync(out).sort();
  for (const f of ['stops.shp', 'stops.shx', 'stops.dbf', 'stops.prj', 'stops.cpg', 'shapes.shp', 'field_mapping.csv', 'conversion_report.txt', 'invalid_rows.csv']) {
    assert.ok(files.includes(f), f);
  }
  assert.ok(!files.some((f) => f.endsWith('.geojson')));
});

test('cli: --format geojson --zip writes one ZIP', () => {
  const zipPath = join(tmp(), 'layers.zip');
  const r = run(SAMPLE, '-f', 'geojson', '--zip', '-o', zipPath);
  assert.equal(r.status, 0, r.stderr);
  const names = Object.keys(unzip(new Uint8Array(readFileSync(zipPath))));
  assert.ok(names.includes('stops.geojson') && names.includes('shapes.geojson'));
  assert.match(r.stderr, /정류장\s+11개 변환/);
});

test('cli: refuses to overwrite without --force', () => {
  const out = join(tmp(), 'o');
  assert.equal(run(SAMPLE, '-o', out, '-q').status, 0);
  const again = run(SAMPLE, '-o', out, '-q');
  assert.equal(again.status, 1);
  assert.match(again.stderr, /--force/);
  assert.equal(run(SAMPLE, '-o', out, '-q', '--force').status, 0);
});

test('cli: usage errors exit with code 2, conversion errors with code 1', () => {
  assert.equal(run().status, 2);
  assert.equal(run(SAMPLE, '-f', 'kml').status, 2);
  assert.equal(run('/no/such/file.zip').status, 2);
  const bad = join(tmp(), 'bad.zip');
  writeFileSync(bad, 'not a zip at all, definitely not .........................');
  const r = run(bad, '-q');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /ZIP 파일이 아닙니다/);
});

test('cli: --help and --version', () => {
  assert.match(run('--help').stdout, /사용법/);
  assert.match(run('--version').stdout, /^\d+\.\d+\.\d+/);
  assert.ok(existsSync(CLI));
});
