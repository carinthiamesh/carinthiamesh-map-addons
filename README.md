# carinthiamesh-map-addons

Add-ons for the CarinthiaMesh map (https://map.carinthiamesh.com), which runs
[CoreScope](https://github.com/Kpa-clawbot/CoreScope). The add-ons are loaded from outside;
the CoreScope image itself stays unchanged.

## Display names for AT-LV8 nodes (live since 2026-12-16)

Several repeaters of the ÖVSV Landesverband Kärnten advertise names of the form
`AT-LV8-ADL864-Spittal 1`, not the district scheme. Asking the operators to rename them got no
answer, and removing the nodes from the map would leave holes in it. So the map shows them
under a scheme name instead, for example `AT-SP-Spittal-1`. **This changes the display only.**
The devices keep advertising their own name.

`addons/display-names/display-names.js` rewrites the node data the page receives (fetch
responses and WebSocket messages) before CoreScope draws it:

- **Fixed table `MAP`** for the 15 nodes seen on 2026-12-15. The districts were derived from
  the positions and are not agreed with the operators; `AT-VL-Gerlitzen-Gipfel` is the least
  certain. The table wins over the rule.
- **Rule for every other `AT-LV8-…` node:** the district is the majority among the three
  nearest nodes that already follow the scheme (nodes without position, or with no neighbour
  within 30 km, keep their device name). The place comes from the device name: `ADL<number>-` is
  dropped, spaces become hyphens, so `AT-LV8-ADL999-Irgendwo` becomes `AT-<district>-Irgendwo`.
- **Node detail:** the name carries the original, "AT-FE-Falkert (Original: AT-LV8-Falkert,
  entspricht nicht der Namensgebung)", and for rule names "…; Bezirk aus der Lage abgeleitet".
  Lists, maps and the live view show only the new name.

Known limits: the rule is not exact. Run against the 15 fixed nodes it agrees with the table in
10 cases; in 3 the district is the neighbour's (`Falkert`, `Gerlitzen`, `Magdalensberg`, all at
a district border), in 2 only the place spelling differs. Search finds a node under its display
name, not under `LV8`. Analyses that read the device name through the API (wiki, `!netz`) do
not see display names. If an operator renames the device, the table entry simply stops matching.

The 3D map is its own page and does not load the add-on; `addons/3d-map/bridge.js` carries a
copy between two marker lines. After every change to `display-names.js` run
`addons/display-names/sync-bridge.sh` and commit both files. Check the rule with
`node addons/display-names/check-rule.js` (prints rule result against the table for every fixed
node and which `AT-LV8` nodes are outside the table).

## Naming scheme check (live 2026-12-05 to 2026-12-16, switched off)

**Switched off on 2026-12-16.** The mount line in `docker-compose.snippet.yml` is commented
out; the file stays here and can be mounted again. In the 3D map the marks are off through
`SCHEMA_MARKS_ENABLED` in `bridge.js` (the "Namensschema prüfen" toggle was already off by
default). The rest of this section describes the add-on as it works when mounted.

Fixed nodes (repeater, room server) should be named `AT-<Bezirkskennzeichen>-<Name>`,
for example `AT-SP-Goldeck` (scheme: https://meshcore.at/#node-naming).

A node is marked if

- it is a repeater or room server located in Carinthia (coordinates inside the rough outline
  `POLY` in the script) and its name does not start with `AT-<Austrian plate code>`, or
- its name starts with `AT-` followed by one of the values in the list `OFF` at the top of the
  script. These are second name fields that are in use but are not district codes; they are
  matched by name so that nodes without coordinates are covered too.

Names with another country prefix (`SI-`, `IT-`, ...) are never marked. Upper and lower case
does not matter, and neither does what follows the district code.

Where the mark appears:

- Nodes list: short badge "⚠ Name anpassen".
- Map: dashed outline with a small ⚠ at the marker's corner; the popup carries the full badge
  "⚠ Nicht im Bezirksschema: bitte Namen anpassen".
- Live view: the same outline and ⚠ on the marker, the full text in the hover tooltip and in
  the node panel, and one line in the legend ("Gestrichelt — Name nicht im Bezirksschema").

Badges link to https://wiki.carinthiamesh.com/repeater-setup. Colours follow CoreScope's
theme: amber on dark, darker orange on light. Orange and not red on purpose: the mark is a
request, not a fault.

Not covered: the node detail page under Nodes; markers hidden inside a cluster bubble until
zoomed in.

## Repeater health (built 2026-12-06, not installed yet)

Shows battery voltage and MCU temperature of repeaters, collected by the
[repeater check app](https://github.com/carinthiamesh/carinthiamesh-repeater-check)
(contributors' companions ask the repeaters they hear directly). The values come from the
repeater health service, which runs as a second container next to CoreScope and is reached
under `/health/` on the map's own domain through CoreScope's Caddy (`custom/Caddyfile`).

Where it appears:

- Nodes list: badge "⚡ 3,92 V · 12 °C" on its own line under the name.
- Map: the badge in the popup; a solid ring on the marker if the battery is low (amber) or
  critical (red).
- Live view: the same ring, the values in the hover tooltip, the badge in the node panel, and
  one line in the legend ("Ring — Akku niedrig / kritisch").
- The badge's tooltip has temperature, uptime, restart, age and the runtime estimate; a click
  opens the repeater's history at `/health/status.html?node=<key>`.

Levels (from the service): one-cell batteries low below 3.3 V, critical below 3.0 V; 12 V
systems low below 12.0 V, critical below 11.5 V. Values older than 48 h are grey and give no
ring. Two repeaters with the same name get no badge, because markers are matched by name.

The ring uses `box-shadow` and the naming-scheme mark uses `outline`, so both can show on
one marker.

## How it works

CoreScope has no plug-in interface, so the add-on is a single browser script that is loaded
after CoreScope's own scripts and changes nothing on the server side:

1. `start.sh` runs as the container's entrypoint. It appends one `<script>` tag to the
   `index.html` that ships in the image and then starts CoreScope's normal entrypoint. Because
   it patches whatever version is in the image, a CoreScope update does not remove it.
2. The script fetches the node list once (`/api/nodes?limit=5000`) and builds the set of
   off-scheme names: role repeater or room, coordinates inside `POLY`, name not matching
   `AT-<plate code>`, no other country prefix.
3. Nodes list and live node panel: a `MutationObserver` watches the page and adds the badge
   next to matching names.
4. Map and live markers: the script wraps Leaflet's `L.Marker.prototype.bindPopup`,
   `bindTooltip` and `_initIcon`. When CoreScope binds a popup or tooltip for a matching node,
   the badge or note is added and the marker icon gets the class `cm-off-schema`. Markers
   created before the node list has arrived are queued and updated afterwards.

Everything is wrapped in `try`/`catch`: if something does not fit, the mark is missing, but
CoreScope keeps working.

## Changing the rule

- Other second fields to mark by name: edit `OFF`.
- Another region: replace `POLY` (list of `[lon, lat]` points) and, outside Austria, `CODES`
  and the country prefix in `nameOk` and `foreign`.
- Wording and link: `LABEL`, `SHORT`, `LEGEND`, `TIP`, `URL`.

After a change run `node --check addons/schema-badge/schema-badge.js` and `addons/schema-badge/check-rule.js`, then copy
the file to the server.

## Files

| File | Purpose |
|---|---|
| `addons/core/start.sh` | Container entrypoint wrapper: adds one script tag per mounted add-on to the image's own `index.html`, then runs the normal entrypoint. |
| `addons/core/Caddyfile` | CoreScope's Caddy plus optional `/health/` route. |
| `addons/display-names/display-names.js` | Display names for `AT-LV8-…` nodes. Served as `/display-names.js`. |
| `addons/display-names/check-rule.js` | Compares the rule with the fixed table against the public node list. |
| `addons/display-names/sync-bridge.sh` | Copies `display-names.js` into `addons/3d-map/bridge.js`. |
| `addons/schema-badge/schema-badge.js` | Naming-scheme check add-on. Served as `/schema-badge.js`. |
| `addons/schema-badge/check-rule.js` | Runs the rule against the public node list and checks that the page loads the script. |
| `addons/repeater-health/repeater-health.js` | Repeater health display. Served as `/repeater-health.js`. |
| `addons/alpine-terrain/` | Builds SRTM1-compatible `.hgt.gz` tiles from Copernicus GLO-30 (+ optional BEV/ARSO GeoTIFF overrides) for CoreScope's `terrain.tileUrl`. |
| `docker-compose.snippet.yml` | The lines added to the server's compose file, per add-on. |
| `docs/log.md` | What was changed, when, and why. |

## How it is installed

In the directory on the map server that holds CoreScope's `docker-compose.yml`:

1. Copy `custom/` there.
2. Add the lines from `docker-compose.snippet.yml` to the `corescope` service
   (back up `docker-compose.yml` first).
3. `docker compose up -d` (recreates the container, a few seconds of downtime).

Changing only `schema-badge.js` afterwards needs no restart: the file is served from disk
with `no-cache`. Write it in place (`cat new > custom/schema-badge.js`), do not replace the
file, because it is mounted as a single file.

Undo: restore the compose backup and run `docker compose up -d`.

### Repeater health, additionally

1. Check which Caddyfile the running container uses: `docker exec corescope cat /etc/caddy/Caddyfile`
   (container name as in the compose file). Keep its site address in `custom/Caddyfile`: the image
   default is `:80`; if the server has a domain block, use that address instead. Back up the
   output.
2. Clone the service next to the compose file:
   `git clone https://github.com/carinthiamesh/carinthiamesh-repeater-check repeater-check`.
3. Create the data folder for the service's SQLite file, owned by the container user (uid 1000):
   `mkdir repeater-health-data && chown 1000:1000 repeater-health-data`. Include it in the backup.
4. Add the repeater health lines from `docker-compose.snippet.yml` (the two volumes in
   `corescope` and the `repeater-health` service), then `docker compose up -d --build`.
5. Check: `https://map.carinthiamesh.com/health/` shows the app, `/health/api/health` answers
   `{"ok":true}`, `/health/status.html` lists repeaters once there are reports.

Undo for this part only: remove those lines, `docker compose up -d`. CoreScope's own Caddyfile
from the image applies again as soon as the mount is gone.

No secrets belong in this repo. The server's own configuration is not kept here.

## Checking after a change or a CoreScope update

```
node tools/check-rule.js https://map.carinthiamesh.com 18
```

Prints the marked nodes and fails if the count differs from the expected one or the page no
longer loads the script. It does not check that the marks are drawn: the script hooks into
CoreScope's markup (`table.data-table`, Leaflet marker popups, tooltips with class
`live-tooltip`, `#nodeDetailContent`, `#roleLegendList`), so after a CoreScope update also look at the nodes
list, the map and the live view once.

Repeater health: open `/health/api/summary`; for a repeater listed there, the nodes list,
a map popup and the live tooltip must show its badge.

## Known limits

- The outline of Carinthia is rough. A node standing right on the border can fall on either side.
- The script loads `/api/nodes?limit=5000` once per page load (about 1 MB).
- If CoreScope changes its markup, marks silently stop appearing. The map itself is not affected.

## Why a mark and not a block

The scheme only helps if most nodes follow it: the name then tells where a node stands. The
mark does not hide or block anything. It tells the operator what to change and links to the
instructions. Once the node advertises a matching name, the mark is gone.

## Contact

Michael Linder, OE8YML. Wrongly marked node or a question about the rule: open an issue here.

## Licence

MIT, see [LICENSE](LICENSE).
