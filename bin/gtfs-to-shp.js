#!/usr/bin/env node
// Command-line interface: gtfs-to-shp <gtfs.zip> [options]
import { openAsBlob, mkdirSync, writeFileSync, existsSync, statSync, readFileSync } from 'node:fs';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { convertGtfs, FORMATS } from '../src/index.js';

const pkg = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'package.json'), 'utf8'));

const HELP = `gtfs-to-shp ${pkg.version}
GTFS ZIP을 Shapefile 또는 GeoJSON으로 변환합니다 (stops → Point, shapes → Polyline).

사용법:
  gtfs-to-shp <gtfs.zip> [옵션]

옵션:
  -f, --format <형식>     shp | geojson | all            (기본값: shp)
  -o, --out <경로>        출력 폴더, 또는 --zip일 때 ZIP 파일 경로
                          (기본값: 입력 파일 옆 <이름>_<형식> 폴더)
  -z, --zip               폴더 대신 ZIP 파일 하나로 저장
  -e, --encoding <값>     auto | utf-8 | euc-kr          (기본값: auto)
      --no-routes         shapes에 trips.txt/routes.txt 노선 정보를 붙이지 않음
      --force             출력 폴더에 같은 이름의 파일이 있어도 덮어씀
  -q, --quiet             진행 상황을 출력하지 않음
  -h, --help              도움말
  -v, --version           버전

예:
  gtfs-to-shp seoul_gtfs.zip
  gtfs-to-shp seoul_gtfs.zip -f geojson -o ./out
  gtfs-to-shp seoul_gtfs.zip -f all --zip -o seoul_layers.zip
`;

function fail(message, code = 1) {
  process.stderr.write(`오류: ${message}\n`);
  process.exit(code);
}

let args;
try {
  args = parseArgs({
    allowPositionals: true,
    options: {
      format: { type: 'string', short: 'f', default: 'shp' },
      out: { type: 'string', short: 'o' },
      zip: { type: 'boolean', short: 'z', default: false },
      encoding: { type: 'string', short: 'e', default: 'auto' },
      'no-routes': { type: 'boolean', default: false },
      force: { type: 'boolean', default: false },
      quiet: { type: 'boolean', short: 'q', default: false },
      help: { type: 'boolean', short: 'h', default: false },
      version: { type: 'boolean', short: 'v', default: false },
    },
  });
} catch (err) {
  fail(`${err.message}\n'gtfs-to-shp --help'로 사용법을 확인하세요.`, 2);
}

const { values: o, positionals } = args;
if (o.help) { process.stdout.write(HELP); process.exit(0); }
if (o.version) { process.stdout.write(`${pkg.version}\n`); process.exit(0); }
if (positionals.length !== 1) fail(`입력 GTFS ZIP 파일을 하나 지정하세요.\n'gtfs-to-shp --help'로 사용법을 확인하세요.`, 2);
if (!FORMATS.includes(o.format)) fail(`--format은 ${FORMATS.join(', ')} 중 하나여야 합니다: ${o.format}`, 2);
if (!['auto', 'utf-8', 'euc-kr'].includes(o.encoding)) fail(`--encoding은 auto, utf-8, euc-kr 중 하나여야 합니다: ${o.encoding}`, 2);

const input = resolve(positionals[0]);
if (!existsSync(input) || !statSync(input).isFile()) fail(`입력 파일을 찾을 수 없습니다: ${input}`, 2);

const stem = basename(input, extname(input));
const suffix = o.format === 'all' ? 'layers' : o.format;
const out = resolve(o.out || join(dirname(input), o.zip ? `${stem}_${suffix}.zip` : `${stem}_${suffix}`));

const log = (s) => { if (!o.quiet) process.stderr.write(s); };
let lastStage = '';
const t0 = Date.now();

try {
  const result = await convertGtfs(await openAsBlob(input), {
    format: o.format,
    encoding: o.encoding,
    includeRoutes: !o['no-routes'],
    zip: o.zip,
    inputName: basename(input),
    onProgress(p) {
      if (p.stage !== lastStage && p.stage !== 'done') {
        lastStage = p.stage;
        log(`  ${((Date.now() - t0) / 1000).toFixed(1).padStart(5)}s  ${p.label}\n`);
      }
    },
  });

  const written = [];
  if (o.zip) {
    mkdirSync(dirname(out), { recursive: true });
    if (existsSync(out) && !o.force) fail(`이미 파일이 있습니다: ${out} (--force로 덮어쓸 수 있습니다)`);
    writeFileSync(out, result.zip);
    written.push(out);
  } else {
    mkdirSync(out, { recursive: true });
    const clash = Object.keys(result.files).filter((f) => existsSync(join(out, f)));
    if (clash.length && !o.force) fail(`출력 폴더에 같은 이름의 파일이 있습니다: ${clash.slice(0, 3).join(', ')}${clash.length > 3 ? ' 외' : ''} (--force로 덮어쓸 수 있습니다)`);
    for (const [name, data] of Object.entries(result.files)) {
      writeFileSync(join(out, name), data);
      written.push(join(out, name));
    }
  }

  const r = result.report;
  const nf = (v) => (v ?? 0).toLocaleString('ko-KR');
  log('\n');
  log(`정류장   ${nf(r.stops.written)}개 변환${r.stops.excluded ? `, ${nf(r.stops.excluded)}개 제외(좌표 오류)` : ''}\n`);
  if (r.shapes && !r.shapes.error) log(`노선 형상 ${nf(r.shapes.written)}개 변환\n`);
  for (const x of r.notices) log(`안내: ${x}\n`);
  for (const x of r.warnings) log(`경고: ${x}\n`);
  if (r.invalidTotal) log(`제외된 행 상세: invalid_rows.csv\n`);
  log(`\n저장: ${o.zip ? out : `${out}${process.platform === 'win32' ? '\\' : '/'} (파일 ${written.length}개)`}\n`);
} catch (err) {
  if (err && (err.name === 'GtfsError' || err.name === 'ZipError' || err.name === 'ShapefileError')) fail(err.message);
  if (err instanceof RangeError) fail('메모리가 부족해 변환하지 못했습니다. node --max-old-space-size=8192 로 메모리 한도를 늘려 다시 실행해 보세요.');
  fail(err?.stack || String(err));
}
