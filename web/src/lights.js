/** What a Hue room's lights add up to, in a few words. */
export function lightsSummary(room) {
  const { total, onCount, unreachable, brightness } = room;
  if (total === 0) return { value: 'No lights', spoken: 'no lights', state: 'off' };
  if (unreachable === total) return { value: 'Unreachable', spoken: 'unreachable', state: 'unknown' };
  if (onCount === 0) return { value: 'Off', spoken: 'all off', state: 'off' };
  const level = brightness != null ? ` · ${brightness}%` : '';
  const spokenLevel = brightness != null ? ` at ${brightness} percent` : '';
  if (onCount === total) {
    return { value: `On${level}`, spoken: `all on${spokenLevel}`, state: 'on' };
  }
  return {
    value: `${onCount}/${total} on${level}`,
    spoken: `${onCount} of ${total} on${spokenLevel}`,
    state: 'on',
  };
}

/** One light's own state, for the list in its room's sheet. */
export function lightState(l) {
  if (!l.reachable) return { text: 'Unreachable', cls: 'is-unknown' };
  if (!l.on) return { text: 'Off', cls: 'is-off' };
  return { text: l.brightness != null ? `${l.brightness}%` : 'On', cls: 'is-on' };
}

/**
 * Totals for one room's recorded light history. `share` is the fraction of
 * each bucket the room had a light on (null where nothing was recorded),
 * `litMax` the most lights on at once in each bucket.
 *
 * Time on is the sum of share × bucket width over recorded buckets, and the
 * share of time is taken over recorded time only, so a recorder outage reads
 * as missing, not as "off".
 */
export function lightTotals(room, bucketSec) {
  let onSec = 0;
  let recordedSec = 0;
  let mostLit = null;
  for (let i = 0; i < (room?.share.length ?? 0); i += 1) {
    const s = room.share[i];
    if (s == null) continue;
    onSec += s * bucketSec;
    recordedSec += bucketSec;
    const m = room.litMax[i];
    if (m != null && (mostLit == null || m > mostLit)) mostLit = m;
  }
  return {
    onSec,
    recordedSec,
    share: recordedSec ? onSec / recordedSec : null,
    mostLit,
  };
}

/** Index of the first bucket with anything recorded, or -1. */
export const firstRecorded = (values) => values.findIndex((v) => v != null);
