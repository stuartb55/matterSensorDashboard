/**
 * Active spells for one event-driven device across a window: the times a door
 * stood open, a light was on or a leak sensor was wet. `initial` is whether it was active when the
 * window opened (null if unknown), and `events` are `{ ts, active }` changes
 * inside it. Times are epoch milliseconds. A spell still running at `endMs`
 * is marked `ongoing`; one already running at `startMs` is clipped to it and
 * marked `fromStart`, since its real start is outside the window.
 */
export function activeSpells(initial, events, startMs, endMs) {
  const spells = [];
  let startedAt = initial === true ? startMs : null;
  let fromStart = initial === true;
  for (const e of events) {
    if (e.active && startedAt == null) {
      startedAt = e.ts;
      fromStart = false;
    } else if (!e.active && startedAt != null) {
      spells.push({ from: startedAt, to: e.ts, fromStart, ongoing: false });
      startedAt = null;
    }
  }
  if (startedAt != null) spells.push({ from: startedAt, to: endMs, fromStart, ongoing: true });
  return spells;
}

/** Open spells for one door, from its `{ ts, closed }` changes. */
export function openSpells(initial, events, startMs, endMs) {
  return activeSpells(
    initial == null ? null : !initial,
    events.map((e) => ({ ts: e.ts, active: !e.closed })),
    startMs,
    endMs,
  );
}

/** On spells for one switched light, from its `{ ts, on }` changes. */
export function onSpells(initial, events, startMs, endMs) {
  return activeSpells(initial, events.map((e) => ({ ts: e.ts, active: e.on })), startMs, endMs);
}

/** Wet spells for one leak sensor, from its `{ ts, wet }` changes. */
export function wetSpells(initial, events, startMs, endMs) {
  return activeSpells(initial, events.map((e) => ({ ts: e.ts, active: e.wet })), startMs, endMs);
}

/** Times opened (or switched on, or wetted), total time active and the longest spell, in seconds. */
export function doorSummary(spells) {
  let totalMs = 0;
  let longestMs = 0;
  let opens = 0;
  for (const s of spells) {
    const ms = s.to - s.from;
    totalMs += ms;
    if (ms > longestMs) longestMs = ms;
    if (!s.fromStart) opens += 1;
  }
  return { opens, openSec: totalMs / 1000, longestSec: longestMs / 1000 };
}
