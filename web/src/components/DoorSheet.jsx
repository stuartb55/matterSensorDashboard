import { useEffect, useMemo, useState } from 'react';
import Sheet, { CloseButton } from './Sheet.jsx';
import { getDoorEvents, getLeakEvents, getSwitchEvents } from '../api.js';
import { doorSummary, onSpells, openSpells, wetSpells } from '../doors.js';
import { leakState } from '../leaks.js';
import { fmtAge, fmtDuration, fmtTick, fmtTime } from '../format.js';

const LIST_LIMIT = 30;

/**
 * Doors, switched lights and leak sensors are all event-driven, so they share
 * this sheet. Each kind brings its own data, spell maker and words; "active" is
 * a door standing open, a light being on or a sensor being wet.
 */
const KINDS = {
  door: {
    load: getDoorEvents,
    list: (d) => d.doors,
    spells: openSpells,
    isActive: (e) => !e.closed,
    now: (r) => (r.closed == null ? 'Unknown' : r.closed ? 'Closed' : 'Open'),
    noun: 'door',
    activeTitle: 'Open',
    blocks: 'Each block is a time the door stood open.',
    countLabel: 'Opened',
    forLabel: 'Open for',
    started: 'Opened',
    stopped: 'Closed',
    still: 'still open',
    lasted: 'open',
    timeline: 'door-timeline-open',
    marker: (active) => `door-indicator ${active ? 'is-open' : 'is-closed'}`,
  },
  switch: {
    load: getSwitchEvents,
    list: (d) => d.switches,
    spells: onSpells,
    isActive: (e) => e.on,
    now: (r) => (r.on == null ? 'Unknown' : r.on ? 'On' : 'Off'),
    noun: 'light',
    activeTitle: 'On',
    blocks: 'Each block is a time the light was on.',
    countLabel: 'Switched on',
    forLabel: 'On for',
    started: 'On',
    stopped: 'Off',
    still: 'still on',
    lasted: 'on',
    timeline: 'door-timeline-on',
    marker: (active) => `light-indicator ${active ? 'is-on' : 'is-off'}`,
  },
  leak: {
    load: getLeakEvents,
    list: (d) => d.leaks,
    spells: wetSpells,
    isActive: (e) => e.wet,
    now: (r) => leakState(r).text,
    noun: 'leak',
    activeTitle: 'Water detected',
    blocks: 'Each block is a time the sensor was wet.',
    countLabel: 'Leaks',
    forLabel: 'Wet for',
    started: 'Water',
    stopped: 'Dry',
    still: 'still wet',
    lasted: 'wet',
    timeline: 'door-timeline-wet',
    marker: (active) => `door-indicator ${active ? 'is-wet' : 'is-dry'}`,
  },
};

/**
 * Open spells as blocks along the window. Status colour marks the open state
 * (it is state, not a series), and the summary and list below carry the same
 * facts as text.
 */
function Timeline({ spells, startMs, endMs, unknownUntil, range, activeClass }) {
  const span = endMs - startMs;
  const x = (ms) => ((ms - startMs) / span) * 1000;
  const ticks = [0, 0.5, 1].map((f) => startMs + f * span);
  return (
    <div className="door-timeline">
      <svg viewBox="0 0 1000 28" preserveAspectRatio="none" aria-hidden="true">
        <rect x="0" y="0" width="1000" height="28" rx="4" className="door-timeline-closed" />
        {unknownUntil != null && (
          <rect x="0" y="0" width={x(unknownUntil)} height="28" className="door-timeline-unknown" />
        )}
        {spells.map((s) => (
          <rect
            key={s.from}
            x={x(s.from)}
            y="0"
            // A spell of a few seconds still gets a visible sliver.
            width={Math.max(x(s.to) - x(s.from), 2)}
            height="28"
            className={activeClass}
          />
        ))}
      </svg>
      <div className="door-timeline-axis">
        {ticks.map((ms) => (
          <span key={ms}>{fmtTick(ms / 1000, range)}</span>
        ))}
      </div>
    </div>
  );
}

/** When a door opened and closed, a light went on and off or a sensor got wet, over the selected range. */
export default function DoorSheet({ reading, range, end = null, rangeLabel, rangeBar, onClose }) {
  const words = KINDS[reading.kind] ?? KINDS.door;
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    const ac = new AbortController();
    setError(null);
    words.load(range, ac.signal, end)
      .then((d) => setData(d))
      .catch((err) => {
        if (err.name !== 'AbortError') setError(err.message);
      });
    return () => ac.abort();
  }, [range, end, words]);

  const door = data ? words.list(data)?.find((d) => d.id === reading.id) : null;
  const startMs = (data?.start ?? 0) * 1000;
  const endMs = (data?.end ?? 0) * 1000;

  const spells = useMemo(
    () => (door ? words.spells(door.initial, door.events, startMs, endMs) : []),
    [door, startMs, endMs, words],
  );
  const summary = doorSummary(spells);
  const state = words.now(reading);
  // Beside Offline, "changed 3h ago" would read as time spent offline.
  const offline = state === 'Offline';
  const changedSec =
    reading.stateTs == null ? null : Math.max(0, Math.round((Date.now() - reading.stateTs) / 1000));

  // Newest first, each opening paired with how long it lasted.
  const items = useMemo(() => {
    const spellByOpen = new Map(spells.map((s) => [s.from, s]));
    return (door?.events ?? [])
      .map((e) => {
        const active = words.isActive(e);
        return { ts: e.ts, active, spell: active ? spellByOpen.get(e.ts) : null };
      })
      .reverse();
  }, [door, spells, words]);
  const shown = showAll ? items : items.slice(0, LIST_LIMIT);

  return (
    <Sheet label={`${reading.label} history`} onClose={onClose}>
      <div className="sheet-head">
        <div>
          <h2>{reading.label}</h2>
          <div className="sheet-now">
            <span className="hero">{state}</span>
            {!offline && (
              <span>{changedSec == null ? 'no recorded change' : `changed ${fmtAge(changedSec)}`}</span>
            )}
          </div>
          {reading.stale && (
            <p className="sheet-note">
              {offline && reading.wet === false && 'It was dry when last heard from. '}
              The sensor can’t be reached, so it can’t report a change. Check its batteries and signal.
            </p>
          )}
        </div>
        <CloseButton onClose={onClose} />
      </div>
      {rangeBar}

      {error ? (
        <div className="notice error" role="status">
          <span>Can’t load the {words.noun} history. <span className="muted">{error}</span></span>
        </div>
      ) : !door ? (
        <p className="empty">Loading…</p>
      ) : (
        <div className="stack">
          <section className="panel">
            <h3 className="panel-title">{words.activeTitle} over {rangeLabel}</h3>
            <p className="panel-sub">
              {words.blocks}
              {door.initial == null && door.events.length > 0 && ' The state before the first change is unknown.'}
            </p>
            <Timeline
              spells={spells}
              startMs={startMs}
              endMs={endMs}
              range={range}
              activeClass={words.timeline}
              unknownUntil={door.initial == null ? (door.events[0]?.ts ?? endMs) : null}
            />
            <dl className="stats">
              <div className="stat">
                <dt>{words.countLabel}</dt>
                <dd>{summary.opens}×</dd>
              </div>
              <div className="stat">
                <dt>{words.forLabel}</dt>
                <dd>{fmtDuration(summary.openSec)}</dd>
              </div>
              <div className="stat">
                <dt>Longest</dt>
                <dd>{spells.length ? fmtDuration(summary.longestSec) : '—'}</dd>
              </div>
            </dl>
          </section>

          <section className="panel">
            <h3 className="panel-title">Changes</h3>
            {items.length === 0 ? (
              <p className="empty">No changes over {rangeLabel}.</p>
            ) : (
              <ol className="event-list">
                {shown.map((e) => (
                  <li key={`${e.ts}-${e.active}`}>
                    <span className={words.marker(e.active)} aria-hidden="true" />
                    <span className="event-what">{e.active ? words.started : words.stopped}</span>
                    <time className="event-when" dateTime={new Date(e.ts).toISOString()}>
                      {/* Times alone on short ranges; a day as well once it could be ambiguous. */}
                      {fmtTime(e.ts / 1000, range === '1h' || range === '6h' ? range : '7d')}
                    </time>
                    <span className="event-note">
                      {e.spell
                        ? e.spell.ongoing
                          ? words.still
                          : `${words.lasted} ${fmtDuration((e.spell.to - e.spell.from) / 1000)}`
                        : ''}
                    </span>
                  </li>
                ))}
              </ol>
            )}
            {items.length > LIST_LIMIT && (
              <button type="button" className="link-btn" onClick={() => setShowAll((v) => !v)}>
                {showAll ? 'Show fewer' : `Show all ${items.length}`}
              </button>
            )}
          </section>
        </div>
      )}
    </Sheet>
  );
}
