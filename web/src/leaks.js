/**
 * How a leak sensor reads, wherever it is shown. One that can't be reached is
 * Offline, not Dry, because it couldn't report a leak. If it was wet when it
 * went quiet it stays Water, since that is the last thing known.
 */
export function leakState({ wet, stale }) {
  if (wet) return { text: 'Water', cls: 'is-wet' };
  if (stale) return { text: 'Offline', cls: 'is-unknown' };
  if (wet == null) return { text: 'Unknown', cls: 'is-unknown' };
  return { text: 'Dry', cls: 'is-dry' };
}
