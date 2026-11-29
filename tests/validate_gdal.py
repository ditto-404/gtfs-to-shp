"""Cross-check converted output with GDAL (pyogrio) and pyshp.

Usage: python3 tests/validate_gdal.py <output folder or .zip>
Checks every stops/shapes layer present: Shapefile and/or GeoJSON.
Requires: pip install pyogrio pyshp
"""
import sys
import tempfile
import zipfile
from pathlib import Path

import pyogrio
import pyogrio.raw
import shapefile


def check_layer(folder: Path, name: str, geom: str) -> None:
    shp = folder / f"{name}.shp"
    for ext in ("shp", "shx", "dbf", "prj", "cpg"):
        assert (folder / f"{name}.{ext}").exists(), f"{name}.{ext} missing"
    info = pyogrio.read_info(shp)
    assert info["crs"] == "EPSG:4326", info["crs"]
    assert info["encoding"] == "UTF-8", info["encoding"]
    assert info["geometry_type"] == geom, info["geometry_type"]
    assert all(len(f) <= 10 for f in info["fields"]), info["fields"]
    reader = shapefile.Reader(str(shp), encoding="utf-8")
    assert len(reader) == info["features"]
    minx, miny, maxx, maxy = reader.bbox
    assert -180 <= minx <= maxx <= 180 and -90 <= miny <= maxy <= 90, reader.bbox
    # Every record must decode as UTF-8 and every geometry must be valid.
    for i, sr in enumerate(reader.iterShapeRecords()):
        if geom == "LineString":
            assert len(sr.shape.points) >= 2, i
    print(f"OK {name}: {info['features']} {geom} features, fields={list(info['fields'])}")
    print(f"   first record: {reader.record(0).as_dict()}")


def check_geojson(folder: Path, name: str, geom: str) -> None:
    path = folder / f"{name}.geojson"
    info = pyogrio.read_info(path)
    assert info["crs"] == "EPSG:4326", info["crs"]
    assert info["geometry_type"] == geom, info["geometry_type"]
    meta, _, _, fields = pyogrio.raw.read(path, max_features=1)
    first = {k: v[0] for k, v in zip(meta["fields"], fields)}
    print(f"OK {name}.geojson: {info['features']} {geom} features, first: {first}")


def validate_folder(folder: Path) -> None:
    found = False
    for name, geom in (("stops", "Point"), ("shapes", "LineString")):
        if (folder / f"{name}.shp").exists():
            check_layer(folder, name, geom)
            found = True
        if (folder / f"{name}.geojson").exists():
            check_geojson(folder, name, geom)
            found = True
    assert found, "no stops/shapes layers found"
    if not (folder / "shapes.shp").exists() and not (folder / "shapes.geojson").exists():
        print("-- shapes layer not present (input had no usable shapes.txt)")


def main(path: str) -> None:
    p = Path(path)
    if p.is_dir():
        validate_folder(p)
        return
    with tempfile.TemporaryDirectory() as tmp:
        zipfile.ZipFile(p).extractall(tmp)
        validate_folder(Path(tmp))


if __name__ == "__main__":
    main(sys.argv[1])
