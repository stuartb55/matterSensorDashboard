# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Mobile-first temperature/humidity dashboard for a house, reading from InfluxDB 3
and served over Tailscale behind Caddy. Fastify API + React/uPlot SPA in one
repo, one `package.json`, one origin. See `README.md` for
the deployment topology (Caddy on a separate tailnet node) and the sensor
inventory.

## Commands

```bash
npm install
npm run dev:server   # API on :8090 via `node --env-file=.env`; serves web/dist if built
npm run dev:web      # Vite on :5174, proxies /api and /health to :8090
npm run build        # Vite build -> web/dist
npm test             # node:test unit tests in test/, InfluxDB mocked
npm start            # production entry; expects the token already in the environment

docker compose pull && docker compose up -d   # deploy the published image
docker compose up -d --build                 # build locally instead
```

Typical loop is both dev servers at once — `dev:server` alone is API-only until
something has run `build` (it logs a warning and skips static serving).

`npm test` runs `node:test` files in `test/`. `test/influx-mock.js` replaces
`fetch` for InfluxDB URLs and must be imported before any server module, since
`server/influx.js` reads its settings at import time. The mock proves shaping,
not SQL: a query DataFusion rejects still passes here, so verify new queries
against the live database too. There is no linter or formatter.

CI (`.github/workflows/ci.yml`) runs the unit tests, builds the frontend,
boots the server against a closed port and asserts what holds without InfluxDB
(registry, static build, 503 health, API 404, example floor plan, Hue, weather and gas off), then
builds the image. Reproduce it locally with `npm run build`
plus the smoke block from that file. If you add a job, add its `name` to the
required checks in the `main` ruleset or Renovate will merge past it.

Pushes to `main` publish the image to `ghcr.io/stuartb55/mattersensordashboard`
(`latest` and `sha-<commit>`); pull requests build it without pushing. The
image job `needs: build`, so an image is only published once the smoke test has
passed. It is built for `linux/amd64` and `linux/arm64` — the deployment host
is Apple silicon, and dropping either one makes `docker compose pull` fail with
"no matching manifest" on that architecture.

`.env` supplies `influxdb_token` and `INFLUX_URL` and is gitignored and
dockerignored; `.env.example` shows the shape. Keep hostnames, tailnet IPs and
LAN addresses out of committed files — the repository is public.
`server/influx.js` accepts either `INFLUX_TOKEN` or `influxdb_token` and throws
at startup if neither is set.

## Architecture

**The sensor registry is the spine.** `server/sensors.js` holds `SOURCES` (the
two upstream schemas) and `SENSORS` (nineteen devices). Everything else — SQL
generation, response shaping, staleness, battery units, the public `/api/sensors`
payload — derives from it. Adding a sensor from an existing source is a one-line
change there and nothing else. On the host, `config/sensors.json`
(`CONFIG_DIR`, mounted read-only) replaces `DEFAULT_SENSORS` wholesale at
startup; `validateSensors()` keeps only known fields and refuses the whole file
on any problem, so nothing from it reaches SQL unchecked. `publicRegistry()` is the boundary that keeps
database names and column names off the wire.

**The browser never sends SQL.** `server/queries.js` builds every statement from
registry values and the `RANGES` allowlist (`1h`/`6h`/`24h`/`7d`/`30d`/`90d`/`1y`); the only
client input reaching a query is a range key, a list of sensor ids matched
against the registry, and an optional window end that `parseEnd()` accepts only
as an integer within the last 400 days and writes into SQL as an ISO timestamp
it built itself (`timeWindow()`). `server/influx.js` is the sole holder of the tokens and the
only module that talks to InfluxDB. Keep that split.

**Two databases, merged in the backend.** `ruuvi` and `matter` cannot be joined,
so both are queried in parallel and normalised into one shape. `fetchLatest()`
returns a row for every registered sensor, with nulls and `stale: true` for ones
that have gone quiet — sensors never vanish from the UI. `feedHealth()` rides
along in the same response: a source is `down` when every non-door sensor on
it is stale at once, which the UI reports as one upstream problem. Switches
(on/off relays) and leak sensors are event-driven like doors, so they are left
out the same way.

**The history contract.** `fetchHistory()` returns
`{ range, bucketSec, t[], series[] }`, where `t` is an evenly spaced,
epoch-anchored axis (matching `date_bin`) and every series is padded to its full
length with **nulls, not zeros**. Each climate series also carries `bridgeSec`
— the longest silence that is normal for that sensor. Door contacts are
event-driven state, not climate series, so they are deliberately excluded;
`fetchDoorEvents()` (`/api/doors/events`) gives them their own shape instead:
the state in force when the range opened plus each change, with repeats of
the same state collapsed by `stateTransitions()`. Switched lights
(`kind: "switch"`, the `switch_on` column) share that machinery through
`EVENT_KINDS` in `server/queries.js`: `/api/switches/events` has the same shape
with `on` in place of `closed`, and `DoorSheet.jsx` serves every kind. Leak
sensors (`kind: "leak"`, the `leak_detected` column, `/api/leaks/events`,
`wet`) are the third. Their column is `optional`: InfluxDB creates it when the
first leak sensor reports, and naming it before then would fail the query, so
`hasStateColumn()` checks first. A wet sensor also raises `LeakNotice` above
every section. They are the only event-driven kind that can be `stale`:
`unreachableLeakSensors()` reads the Thread poller's `thread.available`, because
an unreachable leak sensor must not pass for a dry one.
The whole frontend assumes this shared axis; charts, sparklines and tables index
into it directly.

**Calendar days are built in the browser.** `/api/daily` is `fetchHistory`
over the hidden `daily` preset (31 days of hourly buckets; `hidden` keeps it
off the buttons and out of `/api/history`), cached 10 minutes. `web/src/daily.js`
regroups it into local days, because `date_bin` days are UTC. Energy per day
sums per-bucket rises of the lifetime counter (`bucketEnergy`), not per-day
min/max, so the step between buckets isn't lost.

**The floor plan is host data, never repo data.** `server/floorplan.js` reads
`floorplan/floorplan.json` from `FLOORPLAN_DIR` (gitignored, dockerignored,
mounted read-only), falling back to the generic `server/floorplan-example/`.
It is a layout of rooms, doors, windows and stairs that `PlanDrawing.jsx`
renders as SVG in theme colours; marker positions share the layout's units. A
real layout identifies the house: never commit one, nor anything derived from a
property listing. The browser exports edits as JSON and the server never writes.

**Hue lights come from the bridge, not InfluxDB.** `server/hue.js` reads the
Hue Bridge's CLIP v2 API (`HUE_BRIDGE`, `HUE_APP_KEY` from `.env`) and groups
lights by Hue room into `lights:<slug>` entries; it is the only module that
talks to the bridge and it never writes to it. The feature is off when either
value is missing. The bridge keeps no history, so `server/hue-history.js`
records one row per room per minute (`hue_rooms` in `HUE_HISTORY_DB`) with its
own token, `HUE_HISTORY_TOKEN`, and reads it back bucketed onto the shared axis
for `/api/lights/history` and `LightSheet.jsx`. This recorder is the only
thing in the dashboard that writes to InfluxDB; without the token it doesn't
run and light sheets list only what is on now. There is no light control. Floor plan
markers accept `lights:` ids by pattern, since they are not in the registry. A
bridge failure dims the Lights section but never sets the sensor error banner.

**Outdoor weather comes from Open-Meteo, not InfluxDB.** `server/weather.js`
reads it with `WEATHER_LAT`/`WEATHER_LON` from `.env` (off when unset), keeps
only hours already past, and caches for 15 minutes.

**The outdoor sensor comes first, Open-Meteo second.** A sensor of
`kind: "outdoor"` travels the climate path (`isClimate()`) like a room, but
isn't one: no tile, no room comparison (it would flatten it), no part in the
rooms' average. `web/src/outside.js` picks the source for the header, the
Inside and outside chart (neutral ink, dashed) and the gas panel: the sensor's
readings, or Open-Meteo where the sensor has been silent for longer than is
normal for it, which covers all the time before it was fitted. The header says
when the figure is Open-Meteo's. The two are never mixed within the sensor's
normal silence, or the line would jump between them.

**An `unheated` room is a room on its own only.** The loft has a tile, a damp
warning, a dew point and a place on the plan, but `heatedRooms()`
(`web/src/rooms.js`) keeps it out of everything that speaks for the house: the
rooms' average, the room comparison, the warmest and coolest line and the gas
per degree. Use it, not `kind === 'room'`, for any new figure of that sort.
Its damp warning compares grams of water per cubic metre with outside
(`web/src/damp.js`), since relative humidity alone would leave it on all winter.

**`since` is when a sensor reached its place.** Readings before it are dropped
from the latest values and from history, because a node keeps its tag when it
moves: the outside sensor was paired indoors.

**Heating gas comes from Octopus Energy, not InfluxDB.** `server/octopus.js`
reads half-hourly smart meter consumption with `OCTOPUS_API_KEY` and
`OCTOPUS_ACCOUNT` from `.env` (off when either is unset), works out once which
meter on the account returns readings, converts m³ to kWh (`GAS_UNITS`,
`GAS_CALORIFIC_VALUE`), prices it from the account's current tariff unless
`GAS_PRICE`/`GAS_STANDING` override it, and caches for an hour. It is the only
module holding the key, and `/api/gas` carries no account number, meter point
or serial; error messages never include request URLs for the same reason.
`web/src/gas.js` regroups it into local days and divides each day's gas by
the indoor-outdoor gap (rooms from `/api/daily`, outside from Open-Meteo), so
`GasPanel.jsx` can show whether a change to the heating worked.

**The page opens on current values only.** `NowView.jsx` shows every value on
one phone screen; Plan, Trends, Energy and all the sheets are lazy chunks,
fetched in idle time once readings are up. Keep uPlot out of the entry chunk,
and don't fetch `/api/gas` or `/api/daily` on open: `/api/daily` is a month of
Ruuvi rows and starves the queries the first screen is waiting for.
`RangeBar.jsx` appears in Trends and in each sheet, sharing one range.

**Frontend state lives in `App.jsx`.** It owns the selected range and both
polling loops (latest every 30s, history every 120s), pauses them on
`visibilitychange`, and passes slices down. Components are presentational.
The range buttons come from `/api/sensors` (`publicRanges()`), so `RANGES` in
`server/queries.js` is the only list; range keys are a count plus `h`, `d` or
`y`, and `spansDays()` in `format.js` relies on that.

## Invariants that are easy to break

These come from the real behaviour of the upstream data, each confirmed against
the live database.

- **Matter writes temperature and humidity as separate rows**, ~2 ms apart, so
  "most recent row per node" gives one populated field and one null.
  `latestMatter()` ranks each field independently with `row_number()`. This is
  the most likely thing to break when touching the latest-value query.
- **Ruuvi columns are camelCase and must stay double-quoted** (`"batteryVoltage"`)
  or DataFusion lowercases them and the query fails.
- **InfluxDB returns naive UTC timestamps.** Always go through `parseInfluxTime`;
  bare `Date.parse` reads them as local time.
- **Never read a door, switch or leak state without a time limit first.** They write
  only on change, so the newest row can be months old, but an unlimited read
  scans the whole Matter table: about 2 s, on every page open. `latestStates()`
  reads a week, goes further back only for devices missing from it, and
  remembers what it found; `statesBefore()` does the same for a past instant.
- **Staleness thresholds are per-source, not global** — Ruuvi 120s, Matter 2700s
  (measured Matter gaps reach 29 min in normal operation).
- **Matter history is much shorter than Ruuvi's**, so on 7d/30d those series
  legitimately start partway along the axis.
- **Power columns are optional.** `latestPower()` and `historyForPower()` only
  select the `SOURCES.matter.power` columns that `information_schema` says
  exist, and degrade to nulls on failure, like CO2. Energy used over a range is
  the rise in the cumulative counter (resets count as zero), falling back to
  integrated average power, flagged as an estimate.
- **Long history is read a week at a time.** InfluxDB cannot spill a sort to
  disk, so 30 days or more of once-a-second Ruuvi rows in one statement fails
  with "Memory Exhausted while Sorting". `timeChunks()` cuts ranges over a week
  into epoch-aligned, half-open week pieces (a week divides every preset's
  bucket), and `queryChunked()` runs them one after another. New bucketed
  history queries over long ranges should go through it. `/api/history`
  caches those ranges for ten minutes (`server/history-cache.js`), because a
  1Y read takes tens of seconds and the browser polls every two minutes.
- **Hot Water is `kind: "equipment"`** — it sits near 47 °C and must stay off any
  shared room scale, or every room curve flattens.

## Charting and presentation rules

- One measure per plot. Temperature and humidity get separate charts; never two
  y-scales on one plot.
- Colour follows the entity. `palette.js` maps each sensor id to a fixed
  categorical slot (`--series-1`…`--series-8` in `theme.css`, validated for
  colour-blind separation in both themes), so filtering never repaints the
  survivors. Eight hues, no generated ones: `bedroom_4` shares the Bedroom slot
  and `ensuite` the Bathroom slot, both dashed (`seriesDash()`). Status
  colours are reserved for state and never used for a series.
- `bridgeGaps()` output is for **drawing only**. Statistics, tooltips and table
  views always read the raw series, so no interpolated value is ever shown as a
  reading. Every chart has a table view, and identity is never carried by colour
  alone.
- uPlot needs explicit pixel dimensions and only binds mouse events; `TimeChart`
  handles both (ResizeObserver, plus touch forwarding for the crosshair).

## Deployment notes

- The container reaches InfluxDB at `INFLUX_URL` from `.env` (compose refuses to
  start without it); `localhost:8181` would resolve to the dashboard container
  itself.
- `docker-compose.yml` carries both `image:` (the GHCR package, `pull_policy:
  always`) and `build:`. Plain `up -d` deploys what CI published; `--build`
  builds the checkout and tags it with the same name. GHCR image names must be
  lowercase, hence `mattersensordashboard`, not `matterSensorDashboard`.
- `/health` runs `SELECT 1` rather than InfluxDB's `/ping`, which needs a
  system-level token this one doesn't have. Its probe timeout (4s) is
  deliberately under the container healthcheck timeout (5s).
- The service worker caches the app shell only; `/api/*` and `/health` are always
  network-only so stale temperatures are never displayed as current. Opening the
  page waits at most `SHELL_WAIT_MS` for the network before using the cached
  shell, because a phone waking its VPN can take seconds.
- Files under `assets/` have a content hash and are served as immutable;
  everything else is revalidated. A missing one is a 404, never the app shell,
  and the page reloads itself when a chunk has gone (`main.jsx`).
- No authentication of its own — Tailscale plus Caddy is the boundary.
