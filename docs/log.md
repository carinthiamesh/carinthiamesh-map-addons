# Log

Changes to the add-on on map.carinthiamesh.com. Times in UTC.

## 2026-12-05

| Time | Change | Version |
|---|---|---|
| 10:42 | Add-on installed: `custom/` copied to the server, three lines added to `docker-compose.yml` (backup taken first), container recreated. Badge in the nodes list, rule by name only (list `OFF`). | v1 |
| 10:48 | Map view: dashed outline on markers, badge in popups. No restart. | v2 |
| 10:54 | Live view: outline on markers, note in tooltip, badge in node panel. No restart. | v3 |
| 13:28 | Rule widened: every fixed node located in Carinthia whose name does not start with `AT-<plate code>`, decided by coordinates. The script now loads the node list once per page load. | v4 |
| after 13:28 | Wording changed to "Nicht im Bezirksschema: bitte Namen anpassen". | v5 |
| 15:05 | Colours follow CoreScope's theme: amber on dark, darker orange (`#b45309`) on light, because amber was hard to see in light mode. | v6 |
| 15:11 | Warning sign ⚠ at the corner of marked markers, short badge "⚠ Name anpassen" in the nodes list (full text stays in popup, tooltip and panel), one line in the live view legend. | v7 |
| | Files moved into this repo. v5 is the first version kept here; older versions exist only as copies on the server. | |

Checked after each step on the live site: nodes list, map and live view in a fresh browser tab,
and `tools/check-rule.js` (18 nodes marked on 2026-12-05).

## Decisions

- **Loaded from outside instead of a fork.** CoreScope changes quickly; a fork touching
  `map.js` and `live.js` would need merge work at every update. The add-on needs none, at the
  price that a markup change upstream can silently switch the marks off.
- **Only Carinthia is checked.** Other regions on the map use other schemes (a federal state
  field, no district field, Vienna's district numbers). A map-wide rule would mark far more
  nodes than intended.
- **Only fixed nodes.** Companions move and are named freely.
- **Case does not matter, and neither does what follows the district code.** Only
  `AT-<district>` at the start counts.
- **Mark, do not hide.** See the README.

## Open

- Propose a configurable name rule upstream in CoreScope, so the add-on is no longer needed.
- Run `tools/check-rule.js` automatically after CoreScope updates.
- Cover the node detail page.
- Refine the outline of Carinthia.

## 2026-12-06: repeater health add-on and Caddy config (local test, not installed)
- Michael asked for the map add-on and the Caddy configuration ("ja, mach das add-on und die caddy-konfig"), after deciding that the repeater health service runs on the target platform, not in our cluster.
- `custom/repeater-health.js`: badge with voltage and MCU temperature in nodes list, map popup, live tooltip and live panel; amber/red ring for low/critical; legend line; grey after 48 h; link to the history page of the service.
- `custom/Caddyfile`: CoreScope's default (`:80` → `localhost:3000`) plus `handle_path /health/*` → `repeater-health:8080`. Must be compared with the server's actual Caddyfile before use.
- `custom/start.sh` now adds one script tag per mounted add-on; `docker-compose.snippet.yml` lists the lines per add-on and the `repeater-health` service.
- Tested in a separate browser tab on the live map with the add-on injected and test values for four real repeater names (ok, low, critical, stale) answered by a stub instead of the service: list badges, map popup and ring, live ring, tooltip, panel and legend all shown. Nothing on the server was changed.
- Found during the test: the name cell in the nodes list is `nowrap` with hidden overflow, so a badge beside the name is cut off on narrow screens. The health badge therefore goes on its own line. The naming-scheme badge has the same limit; not changed.

## 2026-12-16: naming marks off, LV8 display names (live on the server)

Done by hand on the map server (Michael Linder with Claude), copies put into this repo
afterwards. Backup of the changed files on the server: `/root/bak-20261216-2112/`. Times UTC.

| Time | Change |
|---|---|
| 21:12 | Backup of `schema-badge.js`, `docker-compose.yml`, `nginx.conf`, `bridge.js`, `bridge.css`. |
| about 21:14 | Marks off. Map: `schema-badge.js` replaced by an empty stub (written in place, served at once, no restart). 3D map: `isOffSchemaNode` returns `false` (here: `SCHEMA_MARKS_ENABLED = false`). |
| 21:18 | Display names v1: fixed table for the 15 `AT-LV8-…` nodes, rewriting `/api/nodes` responses in the browser. On the server it was added to the stub `schema-badge.js` (map) and put in front of `bridge.js` (3D map). Checked in a fresh tab: nodes list, node detail with original name, 3D map labels. |
| after 21:18 | `AT-LV8-GerlitzenGipfel` shown as `AT-VL-Gerlitzen-Gipfel` (was `AT-VL-Gerlitzen`). |
| later | Display names v2: rule for `AT-LV8-…` nodes outside the table (district from the three nearest scheme nodes). Tested locally against the live node list, then checked on the served files and in a fresh tab. No new `AT-LV8` node existed, so the rule has not yet run on a real new node. |
| | Moved into this repo as the separate add-on `addons/display-names/`, the mount of `schema-badge.js` commented out in `docker-compose.snippet.yml`, `display-names.js` added to the loader. |

**Differences between this repo and the live server.** On the server the display-names code is
inside the file that is mounted as `schema-badge.js` (map) and at the top of `bridge.js`. With
this repo it needs a mount for `display-names.js` and the changed `start.sh`, and `bridge.js`
from here. The live `bridge.js` is version 2026-12-16.22, the one in this repo 2026-12-16.23; the live
file has not been replaced.

### Decisions

- **Display only, not a rename in the database.** Names arrive with every advert, a change in
  the database would be overwritten at the next one.
- **Rewrite the data, not the markup.** The page receives the new name everywhere (list, map,
  live view, 3D map) without hooking into CoreScope's HTML. Live packets that carry a name are
  only rewritten when the node list was loaded first.
- **Fixed table first, rule second.** The rule is wrong at district borders (3 of 15), so the
  known nodes are fixed.
- **Marks off for all nodes**, not only LV8 (decision of the operator).

### Open

- Check the rule on a real new `AT-LV8` node.
- Health add-on (port 3080) not checked for old names.
- Ask the operators for the real district of Gerlitzen / Falkert / Magdalensberg.

