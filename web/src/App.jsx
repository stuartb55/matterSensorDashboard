import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { registerSlots } from './palette.js';
import { getFloorplan, getGas, getHistory, getLatest, getLights, getDaily, getSensors, getWeather } from './api.js';
import { dayEnd, fmtDayLabel } from './days.js';
import { fmtAge, fmtDuration, fmtHum, fmtTemp } from './format.js';
import { outdoorSensor, outsideNow } from './outside.js';
import { heatedRooms } from './rooms.js';
import NavBar from './components/NavBar.jsx';
import NowView from './components/NowView.jsx';
import PowerCard from './components/PowerCard.jsx';
import RangeBar from './components/RangeBar.jsx';

// Only the current readings are needed to open the page. Everything that draws
// a chart or the plan is a separate chunk, fetched once the readings are up.
const LAZY = {
  CompareChart: () => import('./components/CompareChart.jsx'),
  OutsideChart: () => import('./components/OutsideChart.jsx'),
  GasPanel: () => import('./components/GasPanel.jsx'),
  FloorPlan: () => import('./components/FloorPlan.jsx'),
  DetailSheet: () => import('./components/DetailSheet.jsx'),
  DoorSheet: () => import('./components/DoorSheet.jsx'),
  LightSheet: () => import('./components/LightSheet.jsx'),
};
const CompareChart = lazy(LAZY.CompareChart);
const OutsideChart = lazy(LAZY.OutsideChart);
const GasPanel = lazy(LAZY.GasPanel);
const FloorPlan = lazy(LAZY.FloorPlan);
const DetailSheet = lazy(LAZY.DetailSheet);
const DoorSheet = lazy(LAZY.DoorSheet);
const LightSheet = lazy(LAZY.LightSheet);

const LATEST_POLL_MS = 30_000;
const HISTORY_POLL_MS = 120_000;
// Smart meter gas readings arrive once a day; the server caches them for an hour.
const GAS_POLL_MS = 30 * 60_000;
const DAILY_TTL_MS = 10 * 60_000;

// Kinds with a history of changes rather than a chart, shown by DoorSheet.
const EVENT_KINDS = new Set(['door', 'switch', 'leak']);

/** Water somewhere, said first on every section until the sensor is dry. */
function LeakNotice({ readings }) {
  const wet = readings?.filter((r) => r.wet) ?? [];
  if (!wet.length) return null;
  return (
    <div className="notice error" role="alert">
      <span className="dot bad" aria-hidden="true" />
      <strong>Water detected: {wet.map((r) => r.label).join(', ')}</strong>
    </div>
  );
}

/**
 * One line per feed that has gone quiet as a whole, so an upstream outage
 * reads as one problem with one place to look, not a page of stale cards.
 */
function FeedNotice({ feeds }) {
  const down = feeds.filter((f) => f.down);
  if (!down.length) return null;
  return (
    <div className="notice error" role="status">
      <span className="dot bad" aria-hidden="true" />
      <span>
        {down.map((f) => (
          <span className="feed-line" key={f.id}>
            {f.lastSeenSec == null
              ? `No ${f.label} readings in the last 24 hours.`
              : `No ${f.label} readings for ${fmtDuration(f.lastSeenSec)}.`}{' '}
            <span className="muted">
              Every {f.label} sensor went quiet together, so check whatever collects their readings
              and writes them to the database, not the sensors.
            </span>
          </span>
        ))}
      </span>
    </div>
  );
}

/**
 * The outside temperature in the header. With an outdoor sensor it opens the
 * sensor's sheet; while that sensor is quiet the figure is Open-Meteo's, and
 * says so.
 */
function OutsideStatus({ sensor, weather, onOpen }) {
  const now = outsideNow(sensor, weather);
  if (!now && !sensor) return null;
  const text = now
    ? `Outside ${fmtTemp(now.tempC)}°${now.humidity != null ? ` · ${fmtHum(now.humidity)}%` : ''}`
    : 'Outside —';
  if (!sensor) return <p className="status outside">{text}</p>;
  const standIn = now?.source === 'open-meteo';
  return (
    <button
      type="button"
      className="status outside"
      onClick={() => onOpen(sensor.id)}
      aria-label={`${text}${standIn ? ', from Open-Meteo, the outside sensor is offline' : ''}. Open detail.`}
    >
      {text}
      {standIn && ' (Open-Meteo)'}
    </button>
  );
}

/** Warmest and coolest heated room right now, among those reporting. */
function RoomsSummary({ rooms }) {
  const live = rooms.filter((r) => !r.stale && r.tempC != null);
  if (live.length < 2) return null;
  const sorted = [...live].sort((a, b) => b.tempC - a.tempC);
  const warm = sorted[0];
  const cool = sorted.at(-1);
  return (
    <p className="rooms-summary">
      Warmest {warm.label} {fmtTemp(warm.tempC)}°, coolest {cool.label} {fmtTemp(cool.tempC)}°, a
      spread of {(warm.tempC - cool.tempC).toFixed(1)}°.
    </p>
  );
}

/** `?wall` in the address turns the page into a wall display, so a tablet can bookmark it. */
const isWallUrl = () => new URLSearchParams(window.location.search).has('wall');

function setWallUrl(on) {
  const url = new URL(window.location.href);
  if (on) url.searchParams.set('wall', '');
  else url.searchParams.delete('wall');
  window.history.replaceState(null, '', url.toString().replace('wall=', 'wall'));
}

/**
 * Keep the screen on while the wall display is showing. The browser drops the
 * lock whenever the page is hidden, so it is asked for again on return.
 */
function useWakeLock(active) {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return undefined;
    let lock = null;
    let cancelled = false;
    const acquire = async () => {
      try {
        lock = await navigator.wakeLock.request('screen');
      } catch {
        /* refused (battery saver, say): the screen just sleeps as usual */
      }
    };
    const onVisibility = () => {
      if (!document.hidden && !cancelled) acquire();
    };
    acquire();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      lock?.release().catch(() => {});
    };
  }, [active]);
}

/** A large clock for the wall display, ticking on the minute. */
function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer;
    const tick = () => {
      setNow(new Date());
      timer = setTimeout(tick, 60_000 - (Date.now() % 60_000) + 50);
    };
    timer = setTimeout(tick, 60_000 - (Date.now() % 60_000) + 50);
    return () => clearTimeout(timer);
  }, []);
  return (
    <p className="wall-clock">
      <time dateTime={now.toISOString()}>
        {now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
      </time>
      <span>{now.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })}</span>
    </p>
  );
}

// A wall display runs for weeks; reloading twice a day picks up new builds.
const WALL_RELOAD_MS = 12 * 3600_000;

const DEFAULT_RANGE = '24h';
const VIEWS = ['now', 'plan', 'trends', 'energy'];

/** The section named in the address, so a reload or bookmark keeps it. */
function viewFromHash() {
  const key = window.location.hash.slice(1);
  return VIEWS.includes(key) ? key : 'now';
}

export default function App() {
  const [wall, setWall] = useState(isWallUrl);
  useWakeLock(wall);
  useEffect(() => {
    setWallUrl(wall);
    document.documentElement.classList.toggle('is-wall', wall);
    if (!wall) return undefined;
    const timer = setTimeout(() => window.location.reload(), WALL_RELOAD_MS);
    return () => clearTimeout(timer);
  }, [wall]);

  // Which section is showing. Each fetches only what it needs, when opened.
  const [view, setView] = useState(viewFromHash);
  const openView = useCallback((next) => {
    setView(next);
    window.history.replaceState(null, '', next === 'now' ? window.location.pathname : `#${next}`);
    window.scrollTo(0, 0);
  }, []);

  const [range, setRange] = useState(DEFAULT_RANGE);
  // Range presets come from the server, the only place they are defined.
  const [ranges, setRanges] = useState([]);
  const [readings, setReadings] = useState(null);
  // Per-source health: which upstream feeds have gone quiet as a whole.
  const [feeds, setFeeds] = useState([]);
  // Thirty-one days of hourly buckets for calendar-day views, fetched when a
  // detail sheet opens and reused for ten minutes.
  const [daily, setDaily] = useState(null);
  const dailyAt = useRef(0);
  // Open-Meteo's outdoor reference, or null when no location is configured.
  const [weather, setWeather] = useState(null);
  // Heating gas from the smart meter, or null when Octopus isn't set up.
  const [gas, setGas] = useState(null);
  const [history, setHistory] = useState(null);
  const [error, setError] = useState(null);
  const [refetching, setRefetching] = useState(false);
  const [selected, setSelected] = useState(null);
  const [plan, setPlan] = useState(null);
  // Hue rooms, or null until the bridge first answers (or when it isn't set up).
  const [lights, setLights] = useState(null);
  const [lightsError, setLightsError] = useState(null);
  // True once the server has said the bridge is configured but not answering.
  // Lets the section appear with a notice even before any lights have loaded.
  const [lightsDown, setLightsDown] = useState(false);
  // Whether the server records light history, so light cards can open it.
  const [lightsHistory, setLightsHistory] = useState(false);

  // Keyed by range so a stale in-flight response can't overwrite a newer one.
  // A past day to look at instead of "now": the window then ends at the close
  // of that local day. Null means live.
  const [day, setDay] = useState(null);
  const end = useMemo(() => dayEnd(day), [day]);

  const historyRange = useRef(range);
  historyRange.current = range;
  const historyEnd = useRef(end);
  historyEnd.current = end;

  // Lights ride along with the latest readings but fail on their own: a bridge
  // that is down must not make the sensor database look unreachable.
  const loadLights = useCallback(async (signal) => {
    try {
      const data = await getLights(signal);
      setLights(data.enabled ? data.rooms : null);
      setLightsHistory(Boolean(data.enabled && data.history));
      setLightsError(null);
      setLightsDown(false);
    } catch (err) {
      if (err.name === 'AbortError') return;
      setLightsError(err.message);
      // Only the server's own "bridge unavailable" answer means Hue is set up.
      // A network failure says nothing about Hue, and the sensor banner
      // already covers it.
      if (err.code === 'hue_unavailable') setLightsDown(true);
    }
  }, []);

  const loadLatest = useCallback(async (signal) => {
    loadLights(signal);
    try {
      const data = await getLatest(signal);
      setReadings(data.readings);
      setFeeds(data.feeds ?? []);
      setError(null);
    } catch (err) {
      if (err.name !== 'AbortError') setError(err.message);
    }
  }, [loadLights]);

  // Weather rides along with history; the server caches it for 15 minutes,
  // and a failure just leaves the outdoor reference out.
  const loadWeather = useCallback(async (signal) => {
    try {
      const data = await getWeather(signal);
      setWeather(data.enabled ? data : null);
    } catch {
      /* outdoor reference is optional */
    }
  }, []);

  const loadHistory = useCallback(async (forRange, signal) => {
    loadWeather(signal);
    try {
      const forEnd = historyEnd.current;
      const data = await getHistory(forRange, null, signal, forEnd);
      // Discard if the user switched range or day while this was in flight.
      if (historyRange.current !== forRange || historyEnd.current !== forEnd) return;
      setHistory(data);
      setError(null);
    } catch (err) {
      if (err.name !== 'AbortError') setError(err.message);
    }
  }, [loadWeather]);

  useEffect(() => {
    const ac = new AbortController();
    getSensors(ac.signal)
      .then((data) => {
        registerSlots(data.sensors);
        setRanges(data.ranges ?? []);
      })
      .catch(() => {});
    return () => ac.abort();
  }, []);

  // The plan only changes when the host's file does, so it is fetched once.
  // Without one the section is simply left out.
  useEffect(() => {
    const ac = new AbortController();
    getFloorplan(ac.signal)
      .then((data) => setPlan(data.floors?.length ? data : null))
      .catch(() => {});
    return () => ac.abort();
  }, []);

  // Initial load and range changes. The previous render is held at reduced
  // opacity while refetching rather than replaced by a skeleton.
  useEffect(() => {
    const ac = new AbortController();
    setRefetching(true);
    Promise.all([loadLatest(ac.signal), loadHistory(range, ac.signal)]).finally(() => {
      if (!ac.signal.aborted) setRefetching(false);
    });
    return () => ac.abort();
  }, [range, end, loadLatest, loadHistory]);

  // Polling, paused while the tab is hidden so a backgrounded phone stops
  // waking its radio every 30 seconds.
  useEffect(() => {
    let latestTimer;
    let historyTimer;
    const ac = new AbortController();

    const start = () => {
      stop();
      latestTimer = setInterval(() => loadLatest(ac.signal), LATEST_POLL_MS);
      // A past window never changes, so only a live one is polled.
      historyTimer = setInterval(() => {
        if (historyEnd.current == null) loadHistory(historyRange.current, ac.signal);
      }, HISTORY_POLL_MS);
    };
    const stop = () => {
      clearInterval(latestTimer);
      clearInterval(historyTimer);
    };

    const onVisibility = () => {
      if (document.hidden) {
        stop();
      } else {
        // Catch up immediately on return, then resume the schedule.
        loadLatest(ac.signal);
        if (historyEnd.current == null) loadHistory(historyRange.current, ac.signal);
        start();
      }
    };

    if (!document.hidden) start();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stop();
      ac.abort();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [loadLatest, loadHistory]);

  const loadDaily = useCallback((signal) => {
    if (Date.now() - dailyAt.current < DAILY_TTL_MS) return;
    getDaily(signal)
      .then((data) => {
        dailyAt.current = Date.now();
        setDaily(data);
      })
      .catch(() => {
        /* calendar-day panels are extras; everything works without them */
      });
  }, []);

  useEffect(() => {
    if (!selected) return undefined;
    const ac = new AbortController();
    loadDaily(ac.signal);
    return () => ac.abort();
  }, [selected, loadDaily]);

  // Gas is fetched when the Energy section is open, then on its own slow
  // schedule. Its per-degree figure needs the rooms' daily means, a month of
  // readings for the database to work through, so neither runs on opening.
  const showEnergy = view === 'energy' && !wall;
  useEffect(() => {
    if (!showEnergy) return undefined;
    const ac = new AbortController();
    const load = () => {
      if (document.hidden) return;
      getGas(ac.signal)
        .then((data) => {
          setGas(data.enabled ? data : null);
          if (data.enabled) loadDaily(ac.signal);
        })
        .catch(() => {
          /* the gas panel is optional; it just stays out */
        });
    };
    load();
    const timer = setInterval(load, GAS_POLL_MS);
    return () => {
      clearInterval(timer);
      ac.abort();
    };
  }, [showEnergy, loadDaily]);

  // With the readings on screen, fetch the other sections' code in idle time
  // so the first tap on any of them is instant.
  const ready = readings != null;
  useEffect(() => {
    if (!ready) return undefined;
    const timer = setTimeout(() => {
      for (const load of Object.values(LAZY)) load().catch(() => {});
    }, 1500);
    return () => clearTimeout(timer);
  }, [ready]);

  const seriesById = useMemo(() => {
    const map = new Map();
    for (const s of history?.series ?? []) map.set(s.id, s);
    return map;
  }, [history]);

  const baseLabel = ranges.find((r) => r.key === range)?.label.toLowerCase() ?? range;
  const rangeLabel = end == null ? baseLabel : `the ${baseLabel} to the end of ${fmtDayLabel(day)}`;
  const rooms = heatedRooms(readings);
  const outside = outsideNow(outdoorSensor(readings), weather);
  const meters = readings?.filter((r) => r.kind === 'power') ?? [];
  const selectedReading = readings?.find((r) => r.id === selected) ?? null;
  // The floor plan places Hue rooms alongside sensors. If the bridge stops
  // answering, its last known state is shown dimmed rather than as current.
  // "lights" is added to the name so a Hue room never reads like the
  // temperature sensor of the same name next to it.
  const lightRooms = (lights ?? []).map((l) => ({
    ...l,
    label: `${l.label} lights`,
    stale: Boolean(lightsError),
  }));
  const selectedLight = lightRooms.find((l) => l.id === selected) ?? null;
  const planItems = readings ? [...readings, ...lightRooms] : readings;

  const freshest = readings?.reduce(
    (acc, r) => (r.ageSec != null && (acc == null || r.ageSec < acc) ? r.ageSec : acc),
    null,
  );
  const offline = readings?.filter((r) => r.stale).length ?? 0;

  const rangeBar = <RangeBar {...{ ranges, range, setRange, day, setDay }} />;
  const closeSheet = useCallback(() => setSelected(null), []);
  const now = (
    <NowView
      readings={readings}
      outside={outside}
      lights={lights}
      lightsError={lightsError}
      lightsDown={lightsDown}
      history={history}
      seriesById={seriesById}
      rangeLabel={rangeLabel}
      onResetRange={
        range !== DEFAULT_RANGE || day
          ? () => {
              setRange(DEFAULT_RANGE);
              setDay(null);
            }
          : null
      }
      onOpen={setSelected}
    />
  );
  const floorPlan = plan && (
    <FloorPlan plan={plan} readings={planItems} onOpen={setSelected} readOnly={wall} />
  );

  return (
    <div className="app">
      <header className="masthead">
        {wall ? <Clock /> : <h1>Home Climate</h1>}
        <div className="masthead-meta">
          <p className="status">
            <span
              className={`dot${error ? ' bad' : offline ? ' warn' : ''}`}
              aria-hidden="true"
            />
            {error ? 'Connection lost' : readings ? `Updated ${fmtAge(freshest)}` : 'Loading…'}
          </p>
          <OutsideStatus sensor={outdoorSensor(readings)} weather={weather} onOpen={setSelected} />
        </div>
      </header>

      {error && (
        <div className="notice error" role="status">
          <span>
            {readings
              ? 'Can’t reach the sensor database — showing the last readings received.'
              : 'Can’t reach the sensor database.'}{' '}
            <span style={{ color: 'var(--text-muted)' }}>{error}</span>
          </span>
        </div>
      )}

      <LeakNotice readings={readings} />

      {!error && <FeedNotice feeds={feeds} />}

      {!wall && <NavBar view={view} onChange={openView} hasPlan={plan != null || view === 'plan'} />}

      {!readings ? (
        <p className="empty">{error ? 'No readings available.' : 'Loading sensors…'}</p>
      ) : (
        <Suspense fallback={<p className="empty">Loading…</p>}>
          {/* The wall display has no navigation: every current value, then
              the plan, on one page. */}
          {wall && (
            <>
              {now}
              {floorPlan && <div className="wall-plan">{floorPlan}</div>}
            </>
          )}

          {!wall && view === 'now' && now}

          {!wall && view === 'plan' && (floorPlan ?? <p className="empty">No floor plan.</p>)}

          {!wall && view === 'trends' && (
            <>
              {rangeBar}
              <RoomsSummary rooms={rooms} />
              {!history ? (
                <p className="empty">Loading…</p>
              ) : (
                <div className={`stack${refetching ? ' is-refetching' : ''}`}>
                  <CompareChart
                    t={history.t}
                    series={history.series}
                    bucketSec={history.bucketSec}
                    range={range}
                    rangeLabel={rangeLabel}
                  />
                  <OutsideChart
                    t={history.t}
                    series={history.series}
                    bucketSec={history.bucketSec}
                    weather={weather}
                    range={range}
                    rangeLabel={rangeLabel}
                  />
                </div>
              )}
            </>
          )}

          {!wall && view === 'energy' && (
            <div className="stack">
              {meters.length > 0 && (
                <div className="grid">
                  {meters.map((r) => (
                    <PowerCard
                      key={r.id}
                      reading={r}
                      history={seriesById.get(r.id)}
                      bucketSec={history?.bucketSec}
                      rangeLabel={rangeLabel}
                      onOpen={setSelected}
                    />
                  ))}
                </div>
              )}
              {gas && <GasPanel gas={gas} daily={daily} weather={weather} />}
            </div>
          )}
        </Suspense>
      )}

      {(wall || view === 'now') && <footer className="app-foot">
        <button
          type="button"
          className="link-btn"
          onClick={() => {
            // The wall display shows the live default range.
            if (!wall) {
              setRange(DEFAULT_RANGE);
              setDay(null);
            }
            setWall(!wall);
          }}
        >
          {wall ? 'Leave wall display' : 'Wall display'}
        </button>
      </footer>}

      <Suspense fallback={null}>
      {selectedReading && EVENT_KINDS.has(selectedReading.kind) && (
        <DoorSheet
          reading={selectedReading}
          range={range}
          end={end}
          rangeLabel={rangeLabel}
          rangeBar={rangeBar}
          onClose={closeSheet}
        />
      )}

      {selectedLight && (
        <LightSheet
          room={selectedLight}
          recorded={lightsHistory}
          range={range}
          end={end}
          rangeLabel={rangeLabel}
          rangeBar={rangeBar}
          onClose={closeSheet}
        />
      )}

      {selectedReading && !EVENT_KINDS.has(selectedReading.kind) && (
        <DetailSheet
          reading={selectedReading}
          outside={outside}
          series={seriesById.get(selectedReading.id)}
          t={history?.t ?? []}
          bucketSec={history?.bucketSec}
          range={range}
          rangeLabel={rangeLabel}
          daily={daily}
          rangeBar={rangeBar}
          onClose={closeSheet}
        />
      )}
      </Suspense>
    </div>
  );
}
