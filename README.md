# gtfs-to-shp (GTFS-SHP 변환기)

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)
[![Node.js](https://img.shields.io/badge/node-%3E%3D20-339933?logo=node.js&logoColor=white)](https://nodejs.org)
[![test](https://github.com/ditto-404/gtfs-to-shp/actions/workflows/test.yml/badge.svg)](https://github.com/ditto-404/gtfs-to-shp/actions/workflows/test.yml)
[![ArcGIS Pro](https://img.shields.io/badge/ArcGIS%20Pro-ready-2C7AC3)](#arcgis-pro에서-열기)
[![Output](https://img.shields.io/badge/output-SHP%20%7C%20GeoJSON-2E7D32)](#출력-형식)
[![한국어](https://img.shields.io/badge/lang-한국어-lightgrey?style=social&logo=data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiMwMDAwMDAiIHN0cm9rZS13aWR0aD0iMiIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIiBzdHJva2UtbGluZWpvaW49InJvdW5kIj48cGF0aCBzdHJva2U9Im5vbmUiIGQ9Ik0wIDBoMjR2MjRIMHoiIGZpbGw9Im5vbmUiIC8+PHBhdGggZD0iTTMgMTJhOSA5IDAgMSAwIDE4IDBhOSA5IDAgMCAwIC0xOCAwIiAvPjxwYXRoIGQ9Ik0zLjYgOWgxNi44IiAvPjxwYXRoIGQ9Ik0zLjYgMTVoMTYuOCIgLz48cGF0aCBkPSJNMTEuNSAzYTE3IDE3IDAgMCAwIDAgMTgiIC8+PHBhdGggZD0iTTEyLjUgM2ExNyAxNyAwIDAgMSAwIDE4IiAvPjwvc3ZnPg==)](#gtfs-to-shp-gtfs-shp-변환기)
[![English](https://img.shields.io/badge/lang-English-lightgrey?style=social&logo=data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiMwMDAwMDAiIHN0cm9rZS13aWR0aD0iMiIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIiBzdHJva2UtbGluZWpvaW49InJvdW5kIj48cGF0aCBzdHJva2U9Im5vbmUiIGQ9Ik0wIDBoMjR2MjRIMHoiIGZpbGw9Im5vbmUiIC8+PHBhdGggZD0iTTMgMTJhOSA5IDAgMSAwIDE4IDBhOSA5IDAgMCAwIC0xOCAwIiAvPjxwYXRoIGQ9Ik0zLjYgOWgxNi44IiAvPjxwYXRoIGQ9Ik0zLjYgMTVoMTYuOCIgLz48cGF0aCBkPSJNMTEuNSAzYTE3IDE3IDAgMCAwIDAgMTgiIC8+PHBhdGggZD0iTTEyLjUgM2ExNyAxNyAwIDAgMSAwIDE4IiAvPjwvc3ZnPg==)](#english)

대중교통 **GTFS ZIP**을 **Shapefile** 또는 **GeoJSON**으로 바꾸는 명령줄 도구이자 JavaScript 라이브러리입니다. 정류장은 Point, 노선 형상은 Polyline으로 만들고, **한글 속성이 ArcGIS Pro에서 깨지지 않게** 씁니다.

```bash
gtfs-to-shp seoul_gtfs.zip              # Shapefile
gtfs-to-shp seoul_gtfs.zip -f geojson   # GeoJSON
```

## 주요 기능

- `stops.txt`를 **정류장 Point** 레이어로 변환합니다. 원본의 모든 열을 속성으로 유지합니다.
- `shapes.txt`를 `shape_id`별로 묶고 `shape_pt_sequence` 순서로 이어 **노선 형상 Polyline** 레이어를 만듭니다. 입력 행이 뒤섞여 있어도 다시 정렬합니다.
- `trips.txt`, `routes.txt`가 있으면 각 형상에 노선 ID, 노선 번호, 노선명, 운행 수를 붙입니다.
- 출력은 **Shapefile**(`.shp/.shx/.dbf/.prj/.cpg`), **GeoJSON**(RFC 7946), 또는 둘 다 고를 수 있고, 폴더나 ZIP 하나로 저장합니다.
- 잘못된 좌표, 필수 열 누락, 손상된 ZIP을 감지해 한국어로 알리고, 제외한 행은 `invalid_rows.csv`에 이유와 함께 기록합니다.

## 작동 원리

```mermaid
flowchart TB
    accTitle: GTFS ZIP에서 SHP와 GeoJSON까지의 변환 흐름
    accDescr: ZIP 중앙 디렉터리만 읽고 필요한 텍스트 파일만 스트리밍으로 풀어 정류장과 노선 형상을 공통 모델로 만든 뒤, 선택한 형식에 따라 Shapefile이나 GeoJSON 또는 둘 다를 쓰고 잘못된 행은 별도 CSV에 기록합니다.

    classDef input_style   fill:#e9eeec,stroke:#4c5b60,stroke-width:2px,color:#2c3a3d
    classDef process_style fill:#232522,stroke:#111111,stroke-width:2px,color:#f5f3ec
    classDef output_style  fill:#f6efde,stroke:#8a6f45,stroke-width:2px,color:#4a3b22
    classDef aux_style     fill:none,stroke:#a85e1a,stroke-width:2px,stroke-dasharray:4 3,color:#7a4712

    gtfs_zip[GTFS ZIP 파일]

    subgraph read_gtfs [readGtfs 읽기 단계]
        read_central_dir[ZIP 중앙 디렉터리 읽기]
        stream_needed_txt[필요한 txt만 스트리밍]
        detect_encoding[UTF-8 CP949 자동 감지]
        validate_stops[stops.txt 좌표 검증]
        has_shapes{shapes.txt 있음?}
        sort_shapes[shape_id별 sequence 정렬]
        link_routes[trips routes 노선 연결]
    end

    common_model[정류장과 형상 공통 모델]
    pick_format{출력 형식?}
    write_shp[Shapefile 쓰기]
    write_geojson[GeoJSON 쓰기]
    shp_files[stops shapes SHP]
    geojson_files[stops shapes GeoJSON]
    save_output[폴더 또는 ZIP 저장]

    skip_stop_times[stop_times.txt 읽지 않음]
    stops_only_notice[정류장만 변환 안내]
    invalid_rows_csv[invalid_rows.csv 기록]

    gtfs_zip --> read_central_dir --> stream_needed_txt --> detect_encoding
    stream_needed_txt -.->|건너뜀| skip_stop_times
    detect_encoding --> validate_stops --> common_model
    detect_encoding --> has_shapes
    has_shapes -->|예| sort_shapes --> link_routes --> common_model
    has_shapes -.->|아니요| stops_only_notice
    validate_stops -.->|좌표 오류| invalid_rows_csv
    sort_shapes -.->|점 2개 미만| invalid_rows_csv
    common_model --> pick_format
    pick_format -->|shp 또는 all| write_shp --> shp_files --> save_output
    pick_format -->|geojson 또는 all| write_geojson --> geojson_files --> save_output
    invalid_rows_csv --> save_output

    class gtfs_zip input_style
    class read_central_dir,stream_needed_txt,detect_encoding,validate_stops,has_shapes,sort_shapes,link_routes,common_model,pick_format,write_shp,write_geojson process_style
    class shp_files,geojson_files,save_output output_style
    class skip_stop_times,stops_only_notice,invalid_rows_csv aux_style
```

- ZIP 전체를 풀지 않고 필요한 항목의 바이트 구간만 읽습니다. KTDB 전국 데이터처럼 **1.4GB짜리 `stop_times.txt`가 들어 있어도** 변환에 쓰지 않으므로 아예 읽지 않습니다.
- 읽기와 쓰기를 공통 모델로 나눠 두었으므로, `-f all`로 두 형식을 함께 만들어도 GTFS는 한 번만 읽습니다.

## 요구사항

- Node.js 20 이상 (Windows, macOS, Linux)
- 외부 GIS 소프트웨어(GDAL 등)는 필요하지 않습니다. 압축 라이브러리 `fflate` 하나만 함께 설치됩니다.

## 설치

**방법 A. npm으로 바로 설치**

Windows는 PowerShell, macOS/Linux는 터미널을 열고 아래 명령어를 입력합니다.

```bash
npm install -g github:ditto-404/gtfs-to-shp
gtfs-to-shp --version
```

설치하지 않고 한 번만 쓰려면 `npx github:ditto-404/gtfs-to-shp seoul_gtfs.zip`처럼 실행합니다.

**방법 B. 소스를 받아서 실행**

터미널에서 아래 명령어를 입력합니다.

```bash
git clone https://github.com/ditto-404/gtfs-to-shp.git
cd gtfs-to-shp
npm install
node bin/gtfs-to-shp.js --help
```

`git`이 없으면 GitHub 레포 화면의 **Code → Download ZIP**으로 내려받아 압축을 푼 뒤, 그 폴더에서 터미널을 열고 `npm install`부터 입력합니다. 이 경우 명령어는 `gtfs-to-shp` 대신 `node bin/gtfs-to-shp.js`로 실행합니다.

## 사용법

```
gtfs-to-shp <gtfs.zip> [옵션]
```

| 옵션 | 설명 | 기본값 |
|---|---|---|
| `-f, --format <형식>` | `shp`, `geojson`, `all`(둘 다) | `shp` |
| `-o, --out <경로>` | 출력 폴더. `--zip`과 함께 쓰면 ZIP 파일 경로 | 입력 파일 옆 `<이름>_<형식>` |
| `-z, --zip` | 폴더 대신 ZIP 파일 하나로 저장 | 꺼짐 |
| `-e, --encoding <값>` | 입력 문자 인코딩: `auto`, `utf-8`, `euc-kr` | `auto` |
| `--no-routes` | 형상에 `trips.txt`/`routes.txt` 노선 정보를 붙이지 않음 | |
| `--force` | 같은 이름의 출력 파일이 있어도 덮어씀 | |
| `-q, --quiet` | 진행 상황을 출력하지 않음 | |
| `-h, --help`, `-v, --version` | 도움말, 버전 | |

종료 코드는 성공 `0`, 변환 오류 `1`, 잘못된 옵션이나 없는 입력 파일 `2`입니다. 진행 상황과 결과 요약은 표준 오류(stderr)로 출력합니다.

## 사용 예시

| 명령 | 결과 |
|---|---|
| `gtfs-to-shp samples/sample-gtfs.zip` | `samples/sample-gtfs_shp/` 폴더에 정류장 11개, 노선 형상 3개 Shapefile을 만듭니다. 좌표가 잘못된 정류장 3개는 제외되고 `invalid_rows.csv`에 남습니다. |
| `gtfs-to-shp seoul_gtfs.zip -f geojson -o ./out` | `./out/stops.geojson`, `./out/shapes.geojson`을 만듭니다. 속성 이름이 GTFS 원래 이름 그대로 유지됩니다. |
| `gtfs-to-shp seoul_gtfs.zip -f all --zip -o seoul_layers.zip` | Shapefile과 GeoJSON을 모두 담은 ZIP 하나를 만듭니다. 메일로 보내거나 공유하기 좋습니다. |
| `gtfs-to-shp KTDB_대중교통GTFS_전국_202503.zip` | `shapes.txt`가 없어 정류장 215,409개만 Point로 변환하고 그 사실을 안내합니다. 1.4GB `stop_times.txt`는 읽지 않으며 약 2초 걸립니다. |
| `gtfs-to-shp old_feed.zip -e euc-kr` | 자동 감지가 틀려 결과에 `�`가 보일 때 입력 인코딩을 직접 지정합니다. |

실행하면 아래처럼 단계별 진행과 요약이 표시됩니다.

```
    0.0s  ZIP 구조 확인
    0.0s  stops.txt 읽기
    0.0s  trips.txt 읽기(노선 연결)
    0.0s  routes.txt 읽기
    0.0s  shapes.txt 읽기
    0.0s  shape_pt_sequence 순서로 정렬
    0.0s  Shapefile 쓰기

정류장   11개 변환, 3개 제외(좌표 오류)
노선 형상 3개 변환
경고: 유효한 점이 2개 미만인 shape 1개는 제외했습니다.
제외된 행 상세: invalid_rows.csv

저장: samples/sample-gtfs_shp/ (파일 13개)
```

## 라이브러리로 사용

```js
import { openAsBlob, writeFileSync } from 'node:fs';
import { convertGtfs } from 'gtfs-to-shp';

const { files, report } = await convertGtfs(await openAsBlob('seoul_gtfs.zip'), {
  format: 'all',          // 'shp' | 'geojson' | 'all'
  encoding: 'auto',       // 'auto' | 'utf-8' | 'euc-kr'
  includeRoutes: true,
  zip: false,             // true면 result.zip(Uint8Array)도 함께 반환
  onProgress: (p) => console.log(p.label),
});
for (const [name, bytes] of Object.entries(files)) writeFileSync(name, bytes);
console.log(report.stops.written, report.shapes?.written);
```

| 함수 | 설명 |
|---|---|
| `convertGtfs(blob, opts)` | 읽기부터 파일 생성까지 한 번에 수행합니다. `{ files, report, zip? }`를 반환합니다. |
| `readGtfs(blob, opts)` | GTFS를 형식과 무관한 모델(`stops`, `shapes`, `report`)로 읽습니다. 직접 다른 형식을 쓰고 싶을 때 사용합니다. |
| `writeShapefiles(model)`, `writeGeoJSON(model)` | 모델을 각 형식의 파일로 바꿉니다. |
| `inspectGtfs(blob)` | ZIP 목록만 읽어 어떤 GTFS 파일이 있는지 빠르게 확인합니다. |
| `GtfsError`, `ZipError`, `ShapefileError` | 오류 종류입니다. `code` 속성(`NO_STOPS`, `STOPS_COLUMNS`, `NOT_ZIP` 등)으로 구분할 수 있습니다. |

입력은 표준 `Blob`이면 됩니다. Node에서는 `fs.openAsBlob()`, 브라우저에서는 파일 선택 창의 `File`을 그대로 넘깁니다. 핵심 모듈은 Node 전용 API를 쓰지 않으므로 번들러로 묶어 브라우저나 Web Worker에서도 쓸 수 있습니다(CLI인 `bin/`만 Node 전용입니다).

## 출력 형식

**Shapefile과 GeoJSON 비교**

| 항목 | Shapefile (`-f shp`) | GeoJSON (`-f geojson`) |
|---|---|---|
| 파일 | `stops.*`, `shapes.*` (`.shp/.shx/.dbf/.prj/.cpg`) | `stops.geojson`, `shapes.geojson` |
| 좌표계 | WGS 84, `.prj` 포함 | WGS 84 (RFC 7946 규정, `crs` 항목 없음) |
| 속성 이름 | 최대 10자로 줄임(`location_type` → `loc_type`) | GTFS 원래 이름 그대로 |
| 문자 값 길이 | 최대 254바이트 | 제한 없음 |
| 한글 | UTF-8 DBF + `.cpg` | UTF-8 |
| `route_ids` | `;`로 이은 문자열 | 배열 |
| 적합한 용도 | ArcGIS Pro, QGIS에서 바로 열기 | 웹 지도, QGIS, 다른 프로그램으로 넘기기 |

**정류장 속성**

- `stops.txt`의 모든 열을 원래 순서대로 유지합니다.
- `stop_lat`, `stop_lon`은 숫자이고, 나머지 열은 모두 문자입니다. 그래서 `00101` 같은 **앞자리 0이 사라지지 않습니다**.

**노선 형상 속성**

| SHP 필드 | GeoJSON 속성 | 내용 |
|---|---|---|
| `shape_id` | `shape_id` | GTFS `shape_id` |
| `pt_count` | `pt_count` | 선을 이루는 점 개수 |
| `length_km` | `length_km` | 하버사인 공식으로 계산한 측지 길이(km) |
| `dist_max` | `dist_max` | `shape_dist_traveled` 최댓값(열이 있을 때만) |
| `route_ids` | `route_ids` | 이 형상을 쓰는 `route_id` 목록 |
| `route_cnt`, `trip_cnt` | `route_count`, `trip_count` | 연결된 노선 수, 운행(trip) 수 |
| `rt_short`, `rt_long`, `rt_type` | `route_short_name`, `route_long_name`, `route_type` | ID 순으로 첫 번째 노선의 번호, 이름, 유형 |

**함께 만들어지는 파일**

| 파일 | 내용 |
|---|---|
| `conversion_report.txt` | 변환 건수, 제외 사유, 경고, SHP 필드명 대응을 정리한 보고서 |
| `field_mapping.csv` | GTFS 열과 SHP 필드의 대응표(Shapefile 출력일 때, 엑셀에서 바로 열리도록 BOM 포함) |
| `invalid_rows.csv` | 제외한 행의 번호, ID, 이유, 원래 값(제외한 행이 있을 때만) |

## 데이터 처리 방식

**문자 인코딩**

- 입력은 앞부분 256KB가 올바른 UTF-8인지 검사하고, 아니면 CP949(EUC-KR)로 읽습니다. `-e`로 직접 지정할 수 있습니다.
- Shapefile의 DBF는 UTF-8로 쓰고 `.cpg` 파일에 `UTF-8`을 적습니다. ArcGIS Pro는 `.cpg`를 읽어 코드 페이지를 정하므로 한글이 깨지지 않습니다.
- DBF 문자 필드 폭은 글자 수가 아니라 **UTF-8 바이트 수** 기준입니다(한글 1자 = 3바이트). 폭은 실제 최대 길이에 맞추고, 254바이트를 넘는 값만 글자 경계에서 자릅니다.

**좌표 검증**

다음 정류장과 형상 점은 제외하고 `invalid_rows.csv`에 남깁니다. 값을 임의로 고치지 않습니다.

- 좌표가 비어 있거나 숫자가 아닌 경우
- 위도가 -90~90, 경도가 -180~180을 벗어난 경우(위도·경도가 뒤바뀐 것으로 보이면 그렇게 표시)
- `(0, 0)` 좌표
- `shape_pt_sequence`가 0 이상의 숫자가 아닌 점, 유효한 점이 2개 미만인 형상

**SHP 필드명 10자 제한**

- 알려진 긴 GTFS 열은 읽기 쉬운 약어로 바꿉니다. 예: `location_type` → `loc_type`, `parent_station` → `parent_sta`, `wheelchair_boarding` → `wheelchair`, `stop_timezone` → `stop_tz`, `platform_code` → `plat_code`.
- 그 밖의 열은 영문, 숫자, `_`만 남기고 10자로 자릅니다. 겹치면 `_2`, `_3`을 붙이고, `FID`, `Shape` 같은 ArcGIS 예약어는 피합니다.
- 바뀐 이름은 `field_mapping.csv`와 `conversion_report.txt`에서 확인할 수 있습니다. GeoJSON은 이 제한이 없어 원래 이름을 씁니다.

**shapes.txt가 없을 때**

정류장만 변환하고 노선 형상을 만들 수 없다고 안내합니다. **정류장을 순서대로 이어 임의의 선을 만들지 않습니다**. 정류장 사이를 직선으로 이은 선은 실제 도로 경로와 달라서 거리·버퍼·중첩 분석을 왜곡하기 때문입니다.

**네트워크**

변환은 내 컴퓨터 안에서만 이루어집니다. 이 도구는 어떤 서버에도 데이터를 보내지 않습니다.

## ArcGIS Pro에서 열기

- **Shapefile**: 카탈로그 창의 **폴더 → 폴더 연결 추가**로 출력 폴더를 연결한 뒤 `stops.shp`, `shapes.shp`를 지도에 끌어 놓습니다. 같은 이름의 `.shp`, `.shx`, `.dbf`, `.prj`, `.cpg`는 항상 한 폴더에 두어야 하며, `.cpg`가 빠지면 한글이 깨집니다.
- **GeoJSON**: 지오프로세싱 도구 **JSON To Features**(JSON을 피처로)에 `stops.geojson` 또는 `shapes.geojson`을 넣어 피처 클래스로 가져옵니다.
- 투영 좌표계(예: EPSG:5179)가 필요하면 **투영(Project)** 도구로 바꿉니다.

## 프로젝트 구조

```
gtfs-to-shp/
├── bin/gtfs-to-shp.js          # 명령줄 도구
├── src/
│   ├── index.js                # 공개 API
│   ├── convert.js              # convertGtfs: 읽기 → 쓰기 → 보고서
│   ├── gtfs.js                 # readGtfs: GTFS → 공통 모델
│   ├── shapefile-output.js     # 모델 → Shapefile 레이어
│   ├── geojson.js              # 모델 → GeoJSON
│   ├── shapefile.js            # SHP/SHX/DBF 바이너리 작성기, PRJ, CPG
│   ├── fields.js               # DBF 필드명 10자 변환
│   ├── zip.js                  # Blob 기반 ZIP 리더(ZIP64, 스트리밍 압축 해제)
│   └── csv.js                  # 스트리밍 CSV 파서
├── samples/
│   ├── sample-gtfs.zip         # shapes.txt 포함 가상 샘플
│   ├── sample-gtfs-no-shapes.zip
│   └── src/                    # 샘플 원본 txt
├── scripts/build-samples.mjs   # samples/src → samples/*.zip
├── tests/                      # node:test 테스트, GDAL 교차 검증 스크립트
└── .github/workflows/test.yml  # Windows·Linux, Node 20·22 테스트
```

| 파일 | 역할 |
|---|---|
| `src/gtfs.js` | 인코딩 감지, 좌표 검증, 정렬, 노선 연결을 맡아 형식과 무관한 모델을 만듭니다. 읽기와 쓰기를 나눠 두었기 때문에 새 출력 형식을 추가할 때 이 파일을 건드리지 않습니다. |
| `src/zip.js` | ZIP 끝의 중앙 디렉터리만 읽고, 필요한 항목만 `Blob.slice()` 구간으로 스트리밍해 풉니다. 수 GB 아카이브도 실제로 쓰는 파일만큼의 메모리로 처리합니다. |
| `src/csv.js` | 청크 경계가 따옴표 안이나 CR과 LF 사이에 걸려도 같은 결과를 내는 RFC 4180 파서입니다. 정류장 이름에 쉼표, 따옴표, 줄바꿈이 들어간 실제 데이터를 그대로 읽기 위해 직접 구현했습니다. |
| `src/shapefile.js` | ESRI 명세대로 SHP/SHX를, dBASE III 형식으로 DBF를 씁니다. 문자 값은 `TextEncoder.encodeInto`로 써서 폭을 넘을 때도 한글 글자 중간이 잘리지 않게 합니다. |
| `src/fields.js` | 긴 GTFS 열 이름을 10자 이내의 고유한 ASCII 이름으로 바꿉니다. ArcGIS가 필드명을 대소문자 구분 없이 다루기 때문에 대소문자만 다른 이름도 중복으로 처리합니다. |
| `src/geojson.js` | 피처 2,000개 단위로 나눠 인코딩합니다. 노선 형상이 수백 MB가 되어도 하나의 거대한 문자열을 만들지 않아 JavaScript 문자열 길이 한도에 걸리지 않습니다. |
| `tests/helpers.mjs` | 작성기 코드와 별개로 명세만 보고 짠 SHP/DBF 리더입니다. 작성기가 스스로를 채점하지 않도록 테스트는 이 리더로 결과를 읽습니다. |

## 테스트

레포 폴더에서 터미널을 열고 실행합니다.

```bash
npm install
npm test                                        # 테스트 38개
pip install pyogrio pyshp
python3 tests/validate_gdal.py <출력 폴더 또는 ZIP>   # GDAL 교차 검증
```

- 테스트는 CSV 청크 분할, 필드명 규칙, SHP/DBF 바이트 구조, 샘플 변환 결과, Shapefile과 GeoJSON의 좌표 일치, CP949 감지, 오류 처리(ZIP 아님, `stops.txt` 없음, 열 누락, 좌표 전부 오류, 잘린 ZIP, 중첩 ZIP), ZIP64, `stop_times.txt` 미열람, CLI 옵션과 종료 코드를 확인합니다.
- `validate_gdal.py`는 GDAL이 좌표계를 `EPSG:4326`, Shapefile 인코딩을 `UTF-8`로 인식하는지, 모든 레이어가 열리는지 확인합니다.

**검증된 결과** (2026-11-29, Node 22)

| 데이터 | 형식 | 결과 |
|---|---|---|
| `samples/sample-gtfs.zip` | all | 정류장 11개, 형상 3개, GDAL 검증 통과 |
| KTDB 전국 GTFS 2025-03 (173MB) | all | 정류장 215,409개, 1.7초, GDAL에서 한글 정상 |
| 합성 `shapes.txt` 500만 점(무작위 순서) | all | 형상 5,000개, 14초 |

## 한계

- **Shapefile 형식의 한계**: 파일당 2GB, 필드명 10자, 문자 필드 254바이트, 필드 255개까지입니다. 254바이트를 넘는 값은 잘리고 보고서에 건수가 표시됩니다. 이 제한이 문제라면 GeoJSON을 씁니다.
- **메모리**: 모든 점을 메모리에 올린 뒤 정렬합니다. 점이 수천만 개인 `shapes.txt`는 `node --max-old-space-size=8192 bin/gtfs-to-shp.js ...`처럼 메모리 한도를 늘려 실행합니다.
- **출력 좌표계**: WGS 84(EPSG:4326)만 지원합니다. 투영 변환은 GIS 소프트웨어에서 합니다.
- **변환하지 않는 정보**: `stop_times.txt` 기반의 정류장 순서, 운행 시각, 배차 간격, 정류장별 노선 목록은 만들지 않습니다.
- **노선 속성 단순화**: 한 형상을 여러 노선이 공유하면 `route_ids`에는 모두 적지만 노선 번호·이름·유형은 ID 순으로 첫 노선의 값만 넣습니다.
- **입력 형식**: 정적 GTFS의 ZIP(Store, Deflate 압축)만 지원합니다. 암호가 걸린 ZIP, 7z/RAR, GTFS-Realtime, GTFS-Flex의 `locations.geojson`은 지원하지 않습니다.
- **좌표 보정 없음**: 뒤바뀐 위도·경도도 자동으로 고치지 않고 제외합니다. 원본을 고친 뒤 다시 변환해야 합니다.

## 설계 원칙

- **정류장을 이어 노선을 만들지 않습니다.** `shapes.txt` 없이 정류장 순서로 그린 직선은 그럴듯해 보이지만 실제 경로가 아니므로, 분석 결과를 조용히 왜곡하는 쪽보다 만들 수 없다고 알리는 쪽을 택했습니다.
- **Shapefile 작성기를 직접 구현했습니다.** `.cpg` 작성, UTF-8 바이트 기준 필드 폭, 글자 경계에서 자르기, 10자 필드명 규칙을 모두 이 코드에서 통제합니다. ArcGIS Pro의 한글 표시가 이 네 가지에 달려 있어서, 짧은 작성기를 명세 기반 테스트와 GDAL로 검증하는 편이 확실했습니다.
- **ZIP을 통째로 풀지 않습니다.** KTDB 전국 데이터는 압축을 풀면 1.4GB가 넘습니다. 필요한 항목만 바이트 구간으로 읽어 전국 데이터도 2초 안에 처리합니다.
- **GDAL 같은 네이티브 의존성을 두지 않았습니다.** Windows에서 GDAL 설치는 자주 막히는 단계입니다. 순수 JavaScript로 만들어 `npm install` 한 번으로 끝나게 했습니다.
- **값을 고치지 않고 기록합니다.** 잘못된 좌표는 추측해서 보정하지 않고 제외한 뒤, 행 번호와 원래 값을 `invalid_rows.csv`에 남겨 사용자가 원본을 고칠 수 있게 합니다.

## 트러블슈팅

| 증상 | 해결 |
|---|---|
| ArcGIS Pro에서 한글이 깨집니다 | `.cpg` 파일이 `.shp`와 같은 폴더에 있는지 확인합니다. 일부 파일만 옮기면 이런 문제가 생깁니다. |
| 결과 속성에 `�` 문자가 보입니다 | 입력 인코딩 자동 감지가 틀린 경우입니다. `-e euc-kr` 또는 `-e utf-8`로 직접 지정합니다. |
| `출력 폴더에 같은 이름의 파일이 있습니다` | 이전 결과를 덮어쓰지 않도록 막은 것입니다. `--force`를 붙이거나 `-o`로 다른 폴더를 지정합니다. |
| `메모리가 부족해 변환하지 못했습니다` | `node --max-old-space-size=8192 bin/gtfs-to-shp.js ...`로 메모리 한도를 늘려 실행합니다. |
| `stops.txt를 찾을 수 없습니다` | ZIP 안에 GTFS ZIP이 또 들어 있거나 GTFS가 아닌 파일입니다. 안쪽 ZIP을 꺼내서 사용합니다. |
| `gtfs-to-shp: command not found` | 방법 A로 전역 설치했는지 확인합니다. 방법 B라면 `node bin/gtfs-to-shp.js`로 실행합니다. |

## 라이선스

[MIT](./LICENSE). 샘플 GTFS는 가상의 데이터입니다. 의존성 `fflate`는 MIT 라이선스입니다.

---

<a id="english"></a>

## English

[![한국어](https://img.shields.io/badge/lang-한국어-lightgrey?style=social&logo=data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiMwMDAwMDAiIHN0cm9rZS13aWR0aD0iMiIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIiBzdHJva2UtbGluZWpvaW49InJvdW5kIj48cGF0aCBzdHJva2U9Im5vbmUiIGQ9Ik0wIDBoMjR2MjRIMHoiIGZpbGw9Im5vbmUiIC8+PHBhdGggZD0iTTMgMTJhOSA5IDAgMSAwIDE4IDBhOSA5IDAgMCAwIC0xOCAwIiAvPjxwYXRoIGQ9Ik0zLjYgOWgxNi44IiAvPjxwYXRoIGQ9Ik0zLjYgMTVoMTYuOCIgLz48cGF0aCBkPSJNMTEuNSAzYTE3IDE3IDAgMCAwIDAgMTgiIC8+PHBhdGggZD0iTTEyLjUgM2ExNyAxNyAwIDAgMSAwIDE4IiAvPjwvc3ZnPg==)](#gtfs-to-shp-gtfs-shp-변환기)
[![English](https://img.shields.io/badge/lang-English-lightgrey?style=social&logo=data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiMwMDAwMDAiIHN0cm9rZS13aWR0aD0iMiIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIiBzdHJva2UtbGluZWpvaW49InJvdW5kIj48cGF0aCBzdHJva2U9Im5vbmUiIGQ9Ik0wIDBoMjR2MjRIMHoiIGZpbGw9Im5vbmUiIC8+PHBhdGggZD0iTTMgMTJhOSA5IDAgMSAwIDE4IDBhOSA5IDAgMCAwIC0xOCAwIiAvPjxwYXRoIGQ9Ik0zLjYgOWgxNi44IiAvPjxwYXRoIGQ9Ik0zLjYgMTVoMTYuOCIgLz48cGF0aCBkPSJNMTEuNSAzYTE3IDE3IDAgMCAwIDAgMTgiIC8+PHBhdGggZD0iTTEyLjUgM2ExNyAxNyAwIDAgMSAwIDE4IiAvPjwvc3ZnPg==)](#english)

A command-line tool and JavaScript library that converts a public transit **GTFS ZIP** into **Shapefile** or **GeoJSON**. Stops become Points and route shapes become Polylines, written so that **Korean attributes display correctly in ArcGIS Pro**.

```bash
gtfs-to-shp seoul_gtfs.zip              # Shapefile
gtfs-to-shp seoul_gtfs.zip -f geojson   # GeoJSON
```

### Features

- Converts `stops.txt` into a **stop Point** layer, keeping every original column as an attribute.
- Groups `shapes.txt` by `shape_id` and connects points in `shape_pt_sequence` order to build a **route shape Polyline** layer. Rows are re-sorted even when the input is shuffled.
- When `trips.txt` and `routes.txt` exist, each shape gets its route IDs, route number, route name and trip count.
- Output can be **Shapefile** (`.shp/.shx/.dbf/.prj/.cpg`), **GeoJSON** (RFC 7946) or both, saved to a folder or a single ZIP.
- Bad coordinates, missing columns and corrupt ZIPs are detected and reported in Korean; every excluded row is logged with its reason in `invalid_rows.csv`.

### How it works

```mermaid
flowchart TB
    accTitle: Conversion flow from GTFS ZIP to SHP and GeoJSON
    accDescr: Only the ZIP central directory is read and only the needed text files are streamed, producing a shared model of stops and shapes; depending on the chosen format it writes Shapefile, GeoJSON or both, and bad rows are logged to a separate CSV.

    classDef input_style   fill:#e9eeec,stroke:#4c5b60,stroke-width:2px,color:#2c3a3d
    classDef process_style fill:#232522,stroke:#111111,stroke-width:2px,color:#f5f3ec
    classDef output_style  fill:#f6efde,stroke:#8a6f45,stroke-width:2px,color:#4a3b22
    classDef aux_style     fill:none,stroke:#a85e1a,stroke-width:2px,stroke-dasharray:4 3,color:#7a4712

    gtfs_zip[GTFS ZIP file]

    subgraph read_gtfs [readGtfs read stage]
        read_central_dir[Read ZIP central directory]
        stream_needed_txt[Stream only needed txt]
        detect_encoding[Detect UTF-8 or CP949]
        validate_stops[Validate stops.txt coordinates]
        has_shapes{shapes.txt present?}
        sort_shapes[Sort by sequence per shape]
        link_routes[Link trips and routes]
    end

    common_model[Shared stops and shapes model]
    pick_format{Output format?}
    write_shp[Write Shapefile]
    write_geojson[Write GeoJSON]
    shp_files[stops shapes SHP]
    geojson_files[stops shapes GeoJSON]
    save_output[Save folder or ZIP]

    skip_stop_times[stop_times.txt never read]
    stops_only_notice[Notice: stops only]
    invalid_rows_csv[Log to invalid_rows.csv]

    gtfs_zip --> read_central_dir --> stream_needed_txt --> detect_encoding
    stream_needed_txt -.->|skipped| skip_stop_times
    detect_encoding --> validate_stops --> common_model
    detect_encoding --> has_shapes
    has_shapes -->|yes| sort_shapes --> link_routes --> common_model
    has_shapes -.->|no| stops_only_notice
    validate_stops -.->|bad coordinates| invalid_rows_csv
    sort_shapes -.->|fewer than 2 points| invalid_rows_csv
    common_model --> pick_format
    pick_format -->|shp or all| write_shp --> shp_files --> save_output
    pick_format -->|geojson or all| write_geojson --> geojson_files --> save_output
    invalid_rows_csv --> save_output

    class gtfs_zip input_style
    class read_central_dir,stream_needed_txt,detect_encoding,validate_stops,has_shapes,sort_shapes,link_routes,common_model,pick_format,write_shp,write_geojson process_style
    class shp_files,geojson_files,save_output output_style
    class skip_stop_times,stops_only_notice,invalid_rows_csv aux_style
```

- The ZIP is never fully extracted; only the byte ranges of the needed entries are read. Even when the archive holds **a 1.4 GB `stop_times.txt`**, as the KTDB nationwide dataset does, that file is not needed and is never read.
- Reading and writing are separated by a shared model, so `-f all` produces both formats while reading the GTFS only once.

### Requirements

- Node.js 20 or later (Windows, macOS, Linux)
- No external GIS software (such as GDAL) is needed. The only dependency installed alongside is the compression library `fflate`.

### Installation

**Method A. Install directly with npm**

Open PowerShell on Windows or Terminal on macOS/Linux and enter:

```bash
npm install -g github:ditto-404/gtfs-to-shp
gtfs-to-shp --version
```

To run it once without installing, use `npx github:ditto-404/gtfs-to-shp seoul_gtfs.zip`.

**Method B. Run from source**

Enter the following in a terminal:

```bash
git clone https://github.com/ditto-404/gtfs-to-shp.git
cd gtfs-to-shp
npm install
node bin/gtfs-to-shp.js --help
```

Without `git`, download the repository with **Code → Download ZIP** on GitHub, extract it, open a terminal in that folder and start from `npm install`. In that case run the command as `node bin/gtfs-to-shp.js` instead of `gtfs-to-shp`.

### Usage

```
gtfs-to-shp <gtfs.zip> [options]
```

| Option | Description | Default |
|---|---|---|
| `-f, --format <format>` | `shp`, `geojson`, `all` (both) | `shp` |
| `-o, --out <path>` | Output folder; the ZIP file path when used with `--zip` | `<name>_<format>` next to the input |
| `-z, --zip` | Save a single ZIP file instead of a folder | off |
| `-e, --encoding <value>` | Input text encoding: `auto`, `utf-8`, `euc-kr` | `auto` |
| `--no-routes` | Do not attach `trips.txt`/`routes.txt` route info to shapes | |
| `--force` | Overwrite existing output files with the same names | |
| `-q, --quiet` | Do not print progress | |
| `-h, --help`, `-v, --version` | Help, version | |

Exit codes are `0` for success, `1` for a conversion error and `2` for invalid options or a missing input file. Progress and the result summary go to standard error (stderr).

### Usage examples

| Command | Result |
|---|---|
| `gtfs-to-shp samples/sample-gtfs.zip` | Creates Shapefiles with 11 stops and 3 route shapes in `samples/sample-gtfs_shp/`. The 3 stops with bad coordinates are excluded and listed in `invalid_rows.csv`. |
| `gtfs-to-shp seoul_gtfs.zip -f geojson -o ./out` | Creates `./out/stops.geojson` and `./out/shapes.geojson`, keeping the original GTFS property names. |
| `gtfs-to-shp seoul_gtfs.zip -f all --zip -o seoul_layers.zip` | Creates one ZIP holding both Shapefile and GeoJSON, convenient for email or sharing. |
| `gtfs-to-shp KTDB_대중교통GTFS_전국_202503.zip` | There is no `shapes.txt`, so only 215,409 stops are converted to Points and a notice says so. The 1.4 GB `stop_times.txt` is not read; it takes about 2 seconds. |
| `gtfs-to-shp old_feed.zip -e euc-kr` | Sets the input encoding manually when auto-detection guesses wrong and `�` appears in the output. |

A run prints per-stage progress and a summary like this:

```
    0.0s  ZIP 구조 확인
    0.0s  stops.txt 읽기
    0.0s  trips.txt 읽기(노선 연결)
    0.0s  routes.txt 읽기
    0.0s  shapes.txt 읽기
    0.0s  shape_pt_sequence 순서로 정렬
    0.0s  Shapefile 쓰기

정류장   11개 변환, 3개 제외(좌표 오류)
노선 형상 3개 변환
경고: 유효한 점이 2개 미만인 shape 1개는 제외했습니다.
제외된 행 상세: invalid_rows.csv

저장: samples/sample-gtfs_shp/ (파일 13개)
```

### Using it as a library

```js
import { openAsBlob, writeFileSync } from 'node:fs';
import { convertGtfs } from 'gtfs-to-shp';

const { files, report } = await convertGtfs(await openAsBlob('seoul_gtfs.zip'), {
  format: 'all',          // 'shp' | 'geojson' | 'all'
  encoding: 'auto',       // 'auto' | 'utf-8' | 'euc-kr'
  includeRoutes: true,
  zip: false,             // true also returns result.zip (Uint8Array)
  onProgress: (p) => console.log(p.label),
});
for (const [name, bytes] of Object.entries(files)) writeFileSync(name, bytes);
console.log(report.stops.written, report.shapes?.written);
```

| Function | Description |
|---|---|
| `convertGtfs(blob, opts)` | Does everything from reading to file creation. Returns `{ files, report, zip? }`. |
| `readGtfs(blob, opts)` | Reads the GTFS into a format-neutral model (`stops`, `shapes`, `report`). Use it to write a format of your own. |
| `writeShapefiles(model)`, `writeGeoJSON(model)` | Turn the model into files of each format. |
| `inspectGtfs(blob)` | Reads only the ZIP listing to quickly check which GTFS files are present. |
| `GtfsError`, `ZipError`, `ShapefileError` | Error types. Tell them apart by the `code` property (`NO_STOPS`, `STOPS_COLUMNS`, `NOT_ZIP`, ...). |

Any standard `Blob` works as input: `fs.openAsBlob()` in Node, or a `File` from a file picker in the browser. The core modules use no Node-only APIs, so they can be bundled for browsers or Web Workers (only the CLI in `bin/` is Node-specific).

### Output formats

**Shapefile vs GeoJSON**

| Item | Shapefile (`-f shp`) | GeoJSON (`-f geojson`) |
|---|---|---|
| Files | `stops.*`, `shapes.*` (`.shp/.shx/.dbf/.prj/.cpg`) | `stops.geojson`, `shapes.geojson` |
| Coordinate system | WGS 84, with `.prj` | WGS 84 (mandated by RFC 7946, no `crs` member) |
| Attribute names | Shortened to 10 characters (`location_type` → `loc_type`) | Original GTFS names |
| Text value length | Up to 254 bytes | Unlimited |
| Korean text | UTF-8 DBF + `.cpg` | UTF-8 |
| `route_ids` | String joined with `;` | Array |
| Best for | Opening directly in ArcGIS Pro or QGIS | Web maps, QGIS, handing to other programs |

**Stop attributes**

- Every `stops.txt` column is kept, in its original order.
- `stop_lat` and `stop_lon` are numbers and all other columns are text, so **leading zeros such as `00101` are preserved**.

**Route shape attributes**

| SHP field | GeoJSON property | Content |
|---|---|---|
| `shape_id` | `shape_id` | GTFS `shape_id` |
| `pt_count` | `pt_count` | Number of points in the line |
| `length_km` | `length_km` | Geodesic length in km, computed with the haversine formula |
| `dist_max` | `dist_max` | Maximum `shape_dist_traveled` (only when the column exists) |
| `route_ids` | `route_ids` | `route_id`s using this shape |
| `route_cnt`, `trip_cnt` | `route_count`, `trip_count` | Number of linked routes and trips |
| `rt_short`, `rt_long`, `rt_type` | `route_short_name`, `route_long_name`, `route_type` | Number, name and type of the first route by ID |

**Files created alongside**

| File | Content |
|---|---|
| `conversion_report.txt` | Counts, exclusion reasons, warnings and SHP field name mapping |
| `field_mapping.csv` | GTFS column to SHP field mapping (Shapefile output only; with BOM so Excel opens it correctly) |
| `invalid_rows.csv` | Row number, ID, reason and original value of each excluded row (only when rows were excluded) |

### Data handling

**Character encoding**

- The first 256 KB of each input file is checked for valid UTF-8; otherwise the file is read as CP949 (EUC-KR). Use `-e` to set it manually.
- The Shapefile DBF is written in UTF-8 and the `.cpg` file declares `UTF-8`. ArcGIS Pro reads the `.cpg` to pick the code page, so Korean text is not garbled.
- DBF text field widths are measured in **UTF-8 bytes**, not characters (one Hangul syllable is 3 bytes). Widths fit the actual longest value, and only values over 254 bytes are cut, always on a character boundary.

**Coordinate validation**

The following stops and shape points are excluded and logged in `invalid_rows.csv`. Values are never altered.

- Empty or non-numeric coordinates
- Latitude outside -90 to 90 or longitude outside -180 to 180 (flagged as swapped when latitude and longitude appear reversed)
- `(0, 0)` coordinates
- Points whose `shape_pt_sequence` is not a non-negative number, and shapes with fewer than 2 valid points

**10-character SHP field names**

- Well-known long GTFS columns get readable abbreviations, for example `location_type` → `loc_type`, `parent_station` → `parent_sta`, `wheelchair_boarding` → `wheelchair`, `stop_timezone` → `stop_tz`, `platform_code` → `plat_code`.
- Other columns keep only letters, digits and `_` and are cut to 10 characters. Collisions get `_2`, `_3`, and ArcGIS reserved names such as `FID` and `Shape` are avoided.
- Renamed fields are listed in `field_mapping.csv` and `conversion_report.txt`. GeoJSON has no such limit and keeps the original names.

**When shapes.txt is missing**

Only stops are converted, with a notice that route shapes cannot be built. **Stops are never joined into made-up lines.** Straight lines between stops differ from the real road path and would distort distance, buffer and overlay analysis.

**Network**

Conversion happens entirely on your own machine. The tool sends no data to any server.

### Opening in ArcGIS Pro

- **Shapefile**: Connect the output folder via **Catalog pane → Folders → Add Folder Connection**, then drag `stops.shp` and `shapes.shp` onto the map. Always keep the `.shp`, `.shx`, `.dbf`, `.prj` and `.cpg` files with the same name in one folder; without the `.cpg`, Korean text is garbled.
- **GeoJSON**: Import `stops.geojson` or `shapes.geojson` into a feature class with the **JSON To Features** geoprocessing tool.
- If you need a projected coordinate system (for example EPSG:5179), use the **Project** tool.

### Project structure

```
gtfs-to-shp/
├── bin/gtfs-to-shp.js          # Command-line tool
├── src/
│   ├── index.js                # Public API
│   ├── convert.js              # convertGtfs: read → write → report
│   ├── gtfs.js                 # readGtfs: GTFS → shared model
│   ├── shapefile-output.js     # Model → Shapefile layers
│   ├── geojson.js              # Model → GeoJSON
│   ├── shapefile.js            # SHP/SHX/DBF binary writer, PRJ, CPG
│   ├── fields.js               # 10-character DBF field names
│   ├── zip.js                  # Blob-based ZIP reader (ZIP64, streaming inflate)
│   └── csv.js                  # Streaming CSV parser
├── samples/
│   ├── sample-gtfs.zip         # Fictional sample with shapes.txt
│   ├── sample-gtfs-no-shapes.zip
│   └── src/                    # Sample source txt files
├── scripts/build-samples.mjs   # samples/src → samples/*.zip
├── tests/                      # node:test tests, GDAL cross-check script
└── .github/workflows/test.yml  # Tests on Windows and Linux, Node 20 and 22
```

| File | Role |
|---|---|
| `src/gtfs.js` | Handles encoding detection, coordinate validation, sorting and route linking, producing a format-neutral model. Because reading and writing are separate, adding a new output format does not touch this file. |
| `src/zip.js` | Reads only the central directory at the end of the ZIP and streams just the needed entries from `Blob.slice()` ranges. Multi-GB archives need only as much memory as the files actually used. |
| `src/csv.js` | An RFC 4180 parser that gives identical results even when a chunk boundary falls inside quotes or between CR and LF. Written in-house so real data with commas, quotes and line breaks in stop names is read as-is. |
| `src/shapefile.js` | Writes SHP/SHX per the ESRI specification and DBF in dBASE III format. Text values are written with `TextEncoder.encodeInto`, so a value that exceeds its width is never cut in the middle of a Hangul syllable. |
| `src/fields.js` | Turns long GTFS column names into unique ASCII names of 10 characters or fewer. Names that differ only in case count as duplicates, because ArcGIS treats field names case-insensitively. |
| `src/geojson.js` | Encodes in batches of 2,000 features. Even when route shapes reach hundreds of MB, no single giant string is built, so the JavaScript string length limit is never hit. |
| `tests/helpers.mjs` | A SHP/DBF reader written from the specification, independent of the writer. Tests read results through it so the writer is not grading itself. |

### Testing

Open a terminal in the repository folder and run:

```bash
npm install
npm test                                        # 38 tests
pip install pyogrio pyshp
python3 tests/validate_gdal.py <output folder or ZIP>   # GDAL cross-check
```

- The tests cover CSV chunk splitting, field name rules, SHP/DBF byte layout, sample conversion results, coordinate agreement between Shapefile and GeoJSON, CP949 detection, error handling (not a ZIP, no `stops.txt`, missing columns, all coordinates invalid, truncated ZIP, nested ZIP), ZIP64, that `stop_times.txt` is never read, and CLI options and exit codes.
- `validate_gdal.py` checks that GDAL reads the coordinate system as `EPSG:4326` and the Shapefile encoding as `UTF-8`, and that every layer opens.

**Verified results** (2026-11-29, Node 22)

| Data | Format | Result |
|---|---|---|
| `samples/sample-gtfs.zip` | all | 11 stops, 3 shapes, passes GDAL validation |
| KTDB nationwide GTFS 2025-03 (173 MB) | all | 215,409 stops, 1.7 s, Korean text correct in GDAL |
| Synthetic `shapes.txt` with 5 million points (random order) | all | 5,000 shapes, 14 s |

### Limitations

- **Shapefile format limits**: 2 GB per file, 10-character field names, 254-byte text fields and at most 255 fields. Values over 254 bytes are cut, and the count is shown in the report. Use GeoJSON if these limits are a problem.
- **Memory**: All points are loaded into memory before sorting. For a `shapes.txt` with tens of millions of points, raise the memory limit, for example `node --max-old-space-size=8192 bin/gtfs-to-shp.js ...`.
- **Output coordinate system**: Only WGS 84 (EPSG:4326). Reproject in your GIS software.
- **Not converted**: Stop sequences, timetables, headways and per-stop route lists derived from `stop_times.txt` are not produced.
- **Simplified route attributes**: When several routes share a shape, `route_ids` lists them all, but route number, name and type hold only the first route by ID.
- **Input format**: Static GTFS in ZIP form (Store or Deflate compression) only. Encrypted ZIPs, 7z/RAR, GTFS-Realtime and GTFS-Flex `locations.geojson` are not supported.
- **No coordinate repair**: Swapped latitude and longitude are excluded rather than fixed automatically. Fix the source data and convert again.

### Design principles

- **Stops are never joined into routes.** Straight lines drawn in stop order without `shapes.txt` look plausible but are not the real path, so the tool reports that shapes cannot be built rather than quietly distorting analysis.
- **The Shapefile writer is implemented in-house.** This code controls the `.cpg` file, UTF-8 byte-based field widths, cutting on character boundaries and the 10-character field name rules. Correct Korean display in ArcGIS Pro depends on all four, so a short writer validated with spec-based tests and GDAL was the more reliable choice.
- **The ZIP is never fully extracted.** The KTDB nationwide data expands to over 1.4 GB. Reading only the needed entries by byte range lets the nationwide data convert in under 2 seconds.
- **No native dependencies such as GDAL.** Installing GDAL on Windows is a frequent stumbling block. Pure JavaScript means a single `npm install` is enough.
- **Values are logged, not fixed.** Invalid coordinates are not guessed at; they are excluded, and their row numbers and original values go to `invalid_rows.csv` so the user can correct the source.

### Troubleshooting

| Symptom | Fix |
|---|---|
| Korean text is garbled in ArcGIS Pro | Make sure the `.cpg` file is in the same folder as the `.shp`. This happens when only some files are moved. |
| `�` characters appear in the attributes | Encoding auto-detection guessed wrong. Set it with `-e euc-kr` or `-e utf-8`. |
| `출력 폴더에 같은 이름의 파일이 있습니다` (files with the same names exist) | Overwriting earlier results is blocked on purpose. Add `--force` or choose another folder with `-o`. |
| `메모리가 부족해 변환하지 못했습니다` (out of memory) | Raise the memory limit: `node --max-old-space-size=8192 bin/gtfs-to-shp.js ...`. |
| `stops.txt를 찾을 수 없습니다` (stops.txt not found) | The ZIP contains another GTFS ZIP, or it is not a GTFS file. Extract the inner ZIP and use that. |
| `gtfs-to-shp: command not found` | Check that you installed globally with Method A. With Method B, run `node bin/gtfs-to-shp.js`. |

### License

[MIT](./LICENSE). The sample GTFS is fictional data. The dependency `fflate` is MIT licensed.
