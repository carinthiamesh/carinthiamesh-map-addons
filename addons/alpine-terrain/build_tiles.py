#!/usr/bin/env python3
"""Build SRTM1-compatible (.hgt.gz) elevation tiles for CoreScope from Copernicus GLO-30
plus optional higher-resolution local GeoTIFF overrides (e.g. BEV Austria 1m/10m, ARSO Slovenia).

Output layout matches the SRTM Skadi tree expected by CoreScope `terrain.tileUrl`:
    <out>/N46/N46E013.hgt.gz
"""

import argparse
import gzip
import os
import pathlib
import shutil
import subprocess
import sys
import tempfile
import urllib.request
import numpy as np

COPERNICUS_BASE = "https://copernicus-dem-30m.s3.amazonaws.com"
DEFAULT_TILES = [
    # Carinthia + surrounding Alps (East Tyrol, Styria, Salzburg South, Friuli, Slovenia)
    "N45E012", "N45E013", "N45E014", "N45E015", "N45E016",
    "N46E012", "N46E013", "N46E014", "N46E015", "N46E016",
    "N47E012", "N47E013", "N47E014", "N47E015", "N47E016",
]


def parse_tile(tile: str) -> tuple[str, int, str, int]:
    tile = tile.strip().upper()
    ns = tile[0]
    lat = int(tile[1:3])
    ew = tile[3]
    lon = int(tile[4:7])
    lat_val = lat if ns == "N" else -lat
    lon_val = lon if ew == "E" else -lon
    return ns, lat_val, ew, lon_val


def copernicus_url(tile: str) -> str:
    ns, lat_val, ew, lon_val = parse_tile(tile)
    lat_str = f"{ns}{abs(lat_val):02d}_00"
    lon_str = f"{ew}{abs(lon_val):03d}_00"
    name = f"Copernicus_DSM_COG_10_{lat_str}_{lon_str}_DEM"
    return f"{COPERNICUS_BASE}/{name}/{name}.tif"


def build_tile(tile: str, out_dir: pathlib.Path, overrides_dir: pathlib.Path | None, force: bool) -> None:
    ns, lat_val, ew, lon_val = parse_tile(tile)
    ns_dir = out_dir / f"{ns}{abs(lat_val):02d}"
    ns_dir.mkdir(parents=True, exist_ok=True)
    out_gz = ns_dir / f"{tile}.hgt.gz"

    if out_gz.exists() and not force:
        print(f"[SKIP] {tile}: already exists ({out_gz.stat().st_size} B)")
        return

    url = copernicus_url(tile)
    with tempfile.TemporaryDirectory(prefix=f"terrain_{tile}_") as tmp:
        tmp_path = pathlib.Path(tmp)
        cop_tif = tmp_path / f"{tile}_cop30.tif"
        print(f"[DL]   {tile}: {url}")
        try:
            urllib.request.urlretrieve(url, cop_tif)
        except Exception as exc:
            print(f"[WARN] {tile}: download failed ({exc}), skipping", file=sys.stderr)
            return

        inputs = [str(cop_tif)]
        if overrides_dir and overrides_dir.is_dir():
            for ov in sorted(overrides_dir.glob("*.tif")) + sorted(overrides_dir.glob("*.tiff")):
                inputs.append(str(ov))

        # SRTM1 grid: 3601x3601 samples covering [lon, lat] .. [lon+1, lat+1]
        # Pixel centers sit on integer degree boundaries -> half-pixel expansion in gdalwarp -te
        half_px = 0.5 / 3600.0
        xmin = lon_val - half_px
        ymin = lat_val - half_px
        xmax = (lon_val + 1) + half_px
        ymax = (lat_val + 1) + half_px

        raw_bin = tmp_path / f"{tile}.bin"
        cmd = [
            "gdalwarp",
            "-q",
            "-overwrite",
            "-t_srs", "EPSG:4326",
            "-te", f"{xmin:.10f}", f"{ymin:.10f}", f"{xmax:.10f}", f"{ymax:.10f}",
            "-ts", "3601", "3601",
            "-r", "bilinear",
            "-ot", "Float32",
            "-dstnodata", "-32768",
            "-of", "ENVI",
            *inputs,
            str(raw_bin),
        ]
        subprocess.run(cmd, check=True)

        # Convert float32 meters -> big-endian int16 (.hgt format)
        arr = np.fromfile(raw_bin, dtype=np.float32)
        if arr.size != 3601 * 3601:
            raise RuntimeError(f"{tile}: unexpected sample count {arr.size}")

        nodata = np.isnan(arr) | (arr <= -32000.0)
        rounded = np.rint(np.clip(arr, -32767.0, 32767.0)).astype(">i2")
        rounded[nodata] = np.int16(-32768)

        tmp_gz = tmp_path / f"{tile}.hgt.gz"
        with gzip.open(tmp_gz, "wb", compresslevel=6) as gz:
            gz.write(rounded.tobytes())

        shutil.move(str(tmp_gz), str(out_gz))
        print(f"[OK]   {tile} -> {out_gz} ({out_gz.stat().st_size / (1024 * 1024):.2f} MB)")


def main() -> None:
    parser = argparse.ArgumentParser(description="Build SRTM1 .hgt.gz tiles from Copernicus GLO-30 + optional overrides")
    parser.add_argument("--out", default="/out", help="Output directory for SRTM Skadi tile tree")
    parser.add_argument("--overrides", default="/overrides", help="Optional directory with local GeoTIFF overrides (BEV/ARSO)")
    parser.add_argument("--tiles", nargs="*", default=None, help="Tile names like N46E013 N46E014")
    parser.add_argument("--force", action="store_true", help="Rebuild existing tiles")
    args = parser.parse_args()

    out_dir = pathlib.Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)
    overrides_dir = pathlib.Path(args.overrides) if args.overrides else None
    tiles = args.tiles if args.tiles else DEFAULT_TILES

    print(f"[INFO] Building {len(tiles)} terrain tiles into {out_dir}")
    for t in tiles:
        build_tile(t, out_dir, overrides_dir, args.force)
    print("[DONE] Terrain tile build finished.")


if __name__ == "__main__":
    main()
