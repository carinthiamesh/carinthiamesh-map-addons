# CoreScope 3D Terrain Map Addon (`addons/3d-map`)

Optimiertes 3D-Terrain-Addon für CoreScope (`#/map` & `#/live`) auf Basis von [dabeani/corescope-3d-map](https://github.com/dabeani/corescope-3d-map) (MIT-Lizenz).

## Verbesserungen gegenüber Upstream
- **Persistenter Nginx-Disk-Cache (30 Tage / 2 GB)** für AWS-Terrarium-Höhentiles (`/addons/3d/terrain/{z}/{x}/{y}.png`) – wiederholte Zooms/Pans laden in <5 ms statt jedes Mal von AWS S3 (`X-Terrain-Cache: HIT`).
- **Performance:** Debounced DOM-Observer (0 % Leerlauf-CPU außerhalb von `#/map`/`#/live`), 30-fps-Throttling für Live-WebGL-Paket-Arcs, automatische Pause bei inaktivem Tab, `pixelRatio <= 2`, `fadeDuration: 0`, `maxTileCacheSize: 256`.
- **3D-Steuerungs-Dock (einklappbar, CarinthiaMesh Dark-Glass):**
  - **Kartenstil-Wechsel:** `Dark` (OpenFreeMap), `Topo` (OpenTopoMap), `Satellit` (Esri World Imagery)
  - **Überhöhung (Exaggeration):** Live-Slider `1.0×` – `2.5×` (gespeichert in `localStorage`)
  - **3D Paket-Arcs Toggle** (auf `#/live`) & **3D-Ansicht Reset**
- **Interaktive Node-Popups:** Klick auf einen Node zeigt Name, Rolle, Pubkey-Prefix, Koordinaten, geschätzte Geländehöhe (`m`) sowie Direktlinks zu `#/nodes/<pubkey>` und `#/health/<pubkey>`.

## Betrieb (Docker)
```bash
docker compose up -d
```
Standard-Port: `3081` (`PORT` per ENV konfigurierbar).
