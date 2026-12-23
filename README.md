# Home Climate dashboard

[![CI](https://github.com/stuartb55/matterSensorDashboard/actions/workflows/ci.yml/badge.svg)](https://github.com/stuartb55/matterSensorDashboard/actions/workflows/ci.yml)

Mobile-first temperature, humidity and power dashboard for the house, reading from InfluxDB 3

## Running it

CI publishes the image to GitHub Packages, so the host pulls rather than builds:

```bash
docker compose pull && docker compose up -d
```

`docker compose up -d --build` still builds from the checkout when a change has
not been pushed yet. The package is
[`ghcr.io/stuartb55/mattersensordashboard`](https://github.com/stuartb55/matterSensorDashboard/pkgs/container/mattersensordashboard),
tagged `latest` plus `sha-<commit>` for every build — pin a sha tag in
`docker-compose.yml` to roll back. A private package needs
`echo $TOKEN | docker login ghcr.io -u stuartb55 --password-stdin` on the host
first, with a PAT carrying `read:packages`; making the package public removes
that step.

The container joins the existing `docker_influxdb-network`. `.env` supplies
`influxdb_token` and `INFLUX_URL` (see `.env.example`) and is never baked into
the image; `docker compose` refuses to start without `INFLUX_URL`.

Local development without Docker:

```bash
npm install
npm run dev:server     # API on :8090, serves web/dist if built
npm run dev:web        # Vite dev server on :5174, proxies /api to :8090
```

## Layout

Four sections, on a bar at the bottom of a phone and along the top elsewhere:

- **Now**: every current value on one phone screen. Rooms, hot water and the
  power meter as small tiles with a sparkline, then doors, leak sensors and
  lights. While a leak sensor is wet, every section opens with a warning. Tap any
  of them for its history.
- **Plan**: the floor plan, a whole floor fitted to the screen.
- **Trends**: the room comparison and inside against outside.
- **Energy**: the power meter and heating gas.

The time range buttons sit in Trends and in every detail sheet. The section is
kept in the address (`/#trends`), so it can be bookmarked.

## Floor plan

The Plan section draws each floor of the house and pins every sensor's
live reading where it is. Tap a sensor to open its detail sheet.

The plan is drawn in the browser as SVG from a JSON layout of rooms, doors,
windows and stairs, so changing a colour or adding a room is an edit to that
file, not a new image. Colours come from the theme (`--plan-room`,
`--plan-wall`, `--plan-window` and friends in `web/src/theme.css`), so the plan
follows light and dark mode, and any room can take its own `fill`.

A layout of the house identifies it, so the real one never goes in this
repository. The server reads `floorplan.json` from a `floorplan/` folder next to
`docker-compose.yml` (gitignored, mounted read-only at `/app/floorplan`; set
`FLOORPLAN_DIR` to read it from elsewhere when running without Docker). Until
that file exists, the generic example in `server/floorplan-example/` is shown,
which is also the best starting point for your own.

```json
{
  "floors": [
    {
      "id": "ground",
      "label": "Ground floor",
      "width": 800,
      "height": 500,
      "rooms": [
        { "name": "Kitchen", "rect": [400, 20, 380, 280] },
        { "name": "Garage", "rect": [440, 300, 340, 180], "fill": "var(--plan-outbuilding)" },
        { "name": "Bay room", "points": [[20, 60], [60, 20], [360, 20], [400, 60], [400, 300], [20, 300]] }
      ],
      "doors": [{ "from": [780, 40], "to": [780, 100] }],
      "windows": [{ "from": [480, 20], "to": [700, 20] }],
      "stairs": [{ "rect": [180, 400, 110, 70], "steps": 8, "along": "x" }],
      "markers": { "kitchen": { "x": 580, "y": 150 } }
    }
  ]
}
```

- Units are whatever you like (pixels, centimetres): `width` and `height` set
  the drawing's size and everything else is in the same units, with `0, 0` at
  the top left. Leave a margin round the outside walls.
- A room is a `rect` (`[x, y, width, height]`) or a polygon of `points`. Its
  `name` is centred unless `label: [x, y]` places it; `labelSize` scales it for
  small rooms. Rooms are drawn in order, so a cupboard listed after the landing
  sits on top of it. `fill` takes a hex colour, a colour name or `var(--token)`.
- Doors are gaps cut into a wall and windows are panes drawn over it, each a
  segment from `from` to `to` along the wall. `barriers` are low walls,
  banisters and other half-height partitions, drawn thinner than a wall, in the
  same `from`/`to` form.
- `markers` maps sensor ids from `server/sensors.js` to where they sit; unknown
  ids are ignored. The easiest way to set them is **Edit positions** in the
  dashboard: drag each sensor into place (tap one in the list, then the plan, to
  add one that isn't placed), then **Copy floorplan.json** or **Download** and
  replace the file. Unsaved edits stay in the browser until exported or
  discarded; the server never writes the file itself.

The file is re-read on every page load, so no restart is needed.

**Shade** colours each room by the live temperature, humidity or CO₂ of the
sensors placed inside it (averaged when there are several), on fixed bands so
the same reading is always the same shade. Rooms are matched to sensors by
marker position, so no extra configuration is needed; a room with no live
sensor stays plain.

## Sensor list

The built-in sensor list lives in `server/sensors.js`. To change it without a
rebuild, put a `sensors.json` in a `config/` folder next to
`docker-compose.yml` (gitignored, mounted read-only at `/app/config`; set
`CONFIG_DIR` when running without Docker) and restart the container. It
replaces the built-in list entirely:

```json
{
  "sensors": [
    { "id": "living_room", "label": "Living Room", "kind": "room", "source": "ruuvi", "key": "LivingRoom" },
    { "id": "loft", "label": "Loft", "kind": "room", "source": "matter", "key": "Loft", "unheated": true },
    { "id": "hot_water", "label": "Hot Water", "kind": "equipment", "source": "ruuvi", "key": "HotWater",
      "heating": { "minRiseC": 2, "hotC": 45 } }
  ]
}
```

- `unheated: true` on a `room`, for a loft or an outbuilding, keeps its tile and
  history but leaves it out of the rooms' average, the room comparison and the
  gas figures. It is marked Damp only when it is at 70% humidity or more *and*
  its air holds at least 1 g/m³ more water than the air outside, because an
  unheated space sits above 70% for much of the winter whatever its condition.
  With no outside reading, 70% alone decides.
- `kind` is `room`, `equipment`, `door`, `power`, `switch` or `leak`; `source` is
  `ruuvi` or `matter` (doors, switches and leak sensors must be `matter`); `key` is the
  sensor's tag value upstream (`name` for Ruuvi, `node` for Matter). A `switch`
  is an on/off relay such as a Shelly 1 Gen4 driving a light: it reads the
  `switch_on` column, shows in the Lights section and on the floor plan, and
  opens an on/off history like a door's. A `leak` is a water leak sensor such as
  the IKEA KLIPPBOK: it reads the `leak_detected` column, shows Dry or Water next
  to the doors and on the floor plan, and opens a history of when it was wet. It
  shows Offline once the Matter server can't reach it, from the `thread` table
  that matter-influx's `thread-diag` writes every ten minutes.
- Optional: `noBattery`, `hasCo2` (Ruuvi only), `staleAfterSec`, `heating`, and
  `slot` (1–8), the colour slot for a sensor the built-in palette doesn't know.
- A file that fails validation stops the server with every problem listed in
  the log, rather than showing the wrong house. `/api/sensors` reports
  `sensorsFrom: "file"` or `"builtin"`.

## Hue lights

Philips Hue lights are read live from the Hue Bridge's local API and shown
view-only: one tile per room set up in the Hue app, which opens a list of each
bulb's on/off state and brightness. Nothing is written to the bridge, so there is no light
control.

Set two values in `.env` (see `.env.example`):

- `HUE_BRIDGE`: the bridge's LAN address.
- `HUE_APP_KEY`: press the round link button on the bridge, then within 30
  seconds run
  `curl -k -X POST https://<bridge-address>/api -d '{"devicetype":"sensordashboard#server","generateclientkey":true}'`
  and use the `username` it returns.

Without them the Lights section is hidden. A bulb switched off at the wall shows
as unreachable rather than off. Each Hue room can also go on the floor plan:
it appears in **Edit positions** as "<room> lights" and is stored in
`floorplan.json` under the id `lights:<room_name>` (lowercase, underscores).

### Light history

The bridge only knows what is on now. To look back, the server can record each
Hue room's state into InfluxDB once a minute: how many lights are on, how many
there are, how many are unreachable and the average brightness, one row per
room in table `hue_rooms`. Each room's sheet then adds a chart of how much of each
interval the room had a light on, with total time on over the selected range.

This is the only thing the dashboard writes to InfluxDB, so it uses its own
token and its own database, leaving the main token read-only:

- `HUE_HISTORY_TOKEN`: a token that can write and read the history database.
- `HUE_HISTORY_DB` (optional): the database name, `hue` by default.

Create both with the InfluxDB 3 CLI, for example
`influxdb3 create database hue` and then a token with read and write
permission on that database (or an admin token on InfluxDB 3 Core, which has
no per-database tokens). Without `HUE_HISTORY_TOKEN` nothing is recorded and
the sheet lists only what is on now. History starts when recording starts; a gap in
recording shows as a gap, never as "off".

## Wall display

**Wall display** at the bottom of the page (or `/?wall` in the address, which a
tablet can bookmark) turns the page into a display for a wall-mounted tablet:
a large clock in place of the title, larger type, every current value and then
the plan on one page, no section bar or plan editing, and the screen kept awake where the browser allows it. It
reloads itself twice a day so it picks up new builds.

## Hot water

A sensor with `heating` in the registry (Hot Water) gets a **Heating** panel:
each time the tank was heated over the selected range (a climb of at least
`minRiseC`), how far and how fast it rose, how long it sat at or above `hotC`,
and its coolest point. It is read from the tank's own temperature, so it needs
nothing from the boiler.

## Energy

The power meter's detail sheet shows **Daily use**: kWh per local calendar
day for the last 30 days, today's, the week's and the month's totals, and the
always-on draw (the quietest hours of the last week) with what it adds up to
over a year. Daily figures come from the meter's lifetime counter, so nothing
is lost between buckets; where the counter is missing they are estimated from
average power and marked ≈. Set `ENERGY_PRICE` (per kWh) and optionally
`ENERGY_CURRENCY` in `.env` to see costs.

## Outdoor weather

With `WEATHER_LAT` and `WEATHER_LON` set in `.env`, the server reads outdoor
temperature and humidity from [Open-Meteo](https://open-meteo.com/) (free, no
key) every 15 minutes. The header shows the current outdoor reading, and Trends
adds an **Inside and outside** chart: the average of the rooms against the
outdoor temperature, on its own scale so the room comparison isn't
flattened. Up to 92 days of Open-Meteo history is available. Two decimal places
of latitude and longitude (about 1 km) are plenty; the coordinates are sent
only to Open-Meteo, never to the browser.

A sensor registered with `kind: "outdoor"` takes over from Open-Meteo in the
header (tap it for the sensor's history), the chart and the gas figures.
Open-Meteo still covers the time before the sensor's first reading and any spell
when it is out of reach; the header marks that with "(Open-Meteo)". Set
`since` (a UTC time, `2026-01-31T12:00:00Z`) on a sensor that was paired
somewhere else first, so its earlier readings are left out.

## Heating gas

With `OCTOPUS_API_KEY` and `OCTOPUS_ACCOUNT` set in `.env`, the Energy section
adds a **Heating gas** panel: gas per local day for the last 30 days from the
smart meter's half-hourly readings, the latest full day and the last 7 days
with their cost and the change on the week before, and **Gas per degree**,
each day's gas divided by how much warmer the rooms were than outside. That
last figure takes most of the weather out, so it is the one to watch after
changing the thermostat, the radiator valves or the boiler's flow temperature.

Readings reach Octopus about a day late, so the server asks at most once an
hour. SMETS2 meters report cubic metres, converted at the standard factor with
`GAS_CALORIFIC_VALUE` (MJ/m³, 39.5 unless your bill says otherwise); set
`GAS_UNITS=kwh` for a SMETS1 meter. Prices come from the account's current
gas tariff, or from `GAS_PRICE` and `GAS_STANDING` if set. The key, account
number, meter point and serial stay on the server.

## CI and dependencies

`.github/workflows/ci.yml` runs on every push to `main` and every pull request:
it builds the frontend, boots the server against a closed port to check that the
registry renders, the build is served, and an unreachable InfluxDB degrades to a
503 rather than killing the process, then builds the Docker image. Pushes to
`main` publish that image to GitHub Packages with `GITHUB_TOKEN`; pull requests
build it and stop, so an unreviewed branch never becomes `:latest`. The image
job runs after the smoke test, so nothing untested is published. It is a
multi-platform image (`linux/amd64` and `linux/arm64`), because a manifest
missing the host's architecture fails `docker compose pull` outright; the arm64
leg is emulated, but only for the runtime stage, since the frontend build stage
is pinned to the builder's architecture.

Renovate opens the dependency PRs. Anything below a major bump merges itself
once both CI jobs pass, after a three-day soak so a yanked release never lands
unattended; majors and Node runtime bumps wait for a human. `main` requires both
checks, with a bypass for the repo admin so direct pushes still work.

## API

| Endpoint | Returns |
|---|---|
| `GET /health` | Process status and InfluxDB reachability |
| `GET /api/sensors` | Sensor registry |
| `GET /api/readings/latest` | Current reading per sensor plus per-feed health, 10s server-side cache |
| `GET /api/history?range=24h&sensors=a,b&end=…` | Bucketed series on a shared time axis; `end` (epoch seconds, optional) ends the window in the past |
| `GET /api/doors/events?range=24h&end=…` | Each door's state at the start of the range and every change in it |
| `GET /api/switches/events?range=24h&end=…` | The same for switched lights: on/off at the start of the range and every change |
| `GET /api/leaks/events?range=24h&end=…` | The same for leak sensors: wet/dry at the start of the range and every change |
| `GET /api/floorplan` | Floor layouts and sensor positions |
| `GET /api/weather` | Outdoor temperature and humidity from Open-Meteo, 15 min cache |
| `GET /api/daily` | 31 days of hourly buckets for calendar-day views, plus the energy tariff, 10 min cache |
| `GET /api/lights` | Hue lights grouped by room, 10s server-side cache |
| `GET /api/gas` | Half-hourly heating gas in kWh and the gas tariff, from Octopus Energy, 1 hour cache |

Ranges are allowlisted: `1h`, `6h`, `24h`, `7d`, `30d`, `90d`, `1y`. The two
long ones use 12-hour and daily buckets and a longer query timeout; how far
back they reach depends on the database's retention. Anything over a week is
read from InfluxDB a week at a time and joined, because one query over a month
or more of Ruuvi rows runs InfluxDB out of memory. Those long answers are cached for ten
minutes, since a 1Y read takes tens of seconds. No SQL reaches the
backend from the browser.

## Things worth knowing before changing the queries

These are the non-obvious behaviours of the upstream data, each confirmed by
querying the live database. `server/queries.js` depends on all of them.

- **Matter writes temperature and humidity as separate rows**, about 2 ms apart.
  "The most recent row per node" therefore returns one field populated and the
  other null. The latest-value query ranks each field independently with
  `row_number()` instead. This is the most likely thing to break.
- **Ruuvi columns are camelCase and must be double-quoted** (`"batteryVoltage"`),
  or DataFusion lowercases them and the query fails.
- **The two databases cannot be joined.** Both are queried in parallel and merged
  in the backend.
- **Matter history is much shorter than Ruuvi's.** On 7d/30d ranges those series
  legitimately start partway along the axis; they are padded with nulls, not
  zeros, so they draw as a short line.
- **Ruuvi Air reports no battery voltage** (mains-powered).
- **InfluxDB returns naive UTC timestamps** with no zone suffix. `Date.parse`
  would read them as local time, so `parseInfluxTime` appends `Z`.

## Charts

- One measure per plot — temperature and humidity get separate charts rather
  than sharing two y-scales.
- Eight rooms map onto the eight fixed categorical palette slots, validated for
  colour-blind separation in both light and dark mode. The 4th Bedroom
  shares the Bedroom's colour and the Ensuite the Bathroom's, both drawn
  dashed. Colour follows the room, so filtering never repaints the survivors.
- Every chart has a table view, and tooltips never gate a value.
- Series are drawn with short gaps bridged (up to each source's expected
  reporting interval) so a sensor slower than the bucket width doesn't render as
  a dashed line. Genuine outages stay visible as gaps, and **statistics and
  table views always use the raw series** — no interpolated value is ever shown
  as a reading.
