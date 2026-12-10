# Alpine Terrain Tiles (`alpine-terrain`)

Erzeugt **SRTM1-kompatible `.hgt.gz`-Höhenkacheln** (3601×3601, ~30 m) für den **CoreScope Repeater Planner & Route-LOS** aus **Copernicus DEM GLO-30** (AWS Open Data) – optional ergänzt durch hochauflösende lokale GeoTIFFs (z. B. **BEV Österreich 1 m / 10 m DGM** oder **ARSO Slowenien LiDAR**).

## Vorteile gegenüber Standard-SRTM (2000)
- Deutlich geringere Radar-Schatten-Fehler an steilen Alpengipfeln und engen Tälern in Kärnten.
- Lückenlose Abdeckung über Staatsgrenzen hinweg (Österreich, Slowenien, Italien).
- Lokale Auslieferung unter `https://map.carinthiamesh.com/terrain` ohne externes Download-Limit.

## Kacheln bauen (einmalig via Docker)

```bash
docker build -t cm-alpine-terrain ./addons/alpine-terrain
mkdir -p ./addons/alpine-terrain/tiles ./addons/alpine-terrain/overrides
docker run --rm \
  -v "$(pwd)/addons/alpine-terrain/tiles:/out" \
  -v "$(pwd)/addons/alpine-terrain/overrides:/overrides:ro" \
  cm-alpine-terrain
```

Optional eigene Kacheln angeben:
```bash
docker run --rm -v "$(pwd)/addons/alpine-terrain/tiles:/out" cm-alpine-terrain --tiles N46E013 N46E014
```

## In CoreScope einbinden
1. Volume in `docker-compose.yml` unter `corescope` mounten:
   ```yaml
   - ./addons/alpine-terrain/tiles:/app/public/terrain:ro
   ```
2. In CoreScopes `config.json` setzen:
   ```json
   "terrain": {
     "tileUrl": "https://map.carinthiamesh.com/terrain",
     "tileCacheTiles": 24
   }
   ```
