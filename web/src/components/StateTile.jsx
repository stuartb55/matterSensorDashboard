import { fmtAge } from '../format.js';
import { leakState } from '../leaks.js';
import { lightsSummary } from '../lights.js';

/** "3h", "2d", "now": the age alone, for tiles too narrow for "ago". */
function shortAge(stateTs) {
  if (stateTs == null) return '';
  const text = fmtAge(Math.max(0, Math.round((Date.now() - stateTs) / 1000)));
  return text === 'just now' ? 'now' : text.replace(' ago', '');
}

/** How a door, a leak sensor, a switched light or a Hue room reads on its tile. */
function describe(item) {
  if (item.kind === 'door') {
    const { closed } = item;
    return {
      cls: closed == null ? 'is-unknown' : closed ? 'is-closed' : 'is-open',
      dot: 'door-indicator',
      text: closed == null ? 'Unknown' : closed ? 'Closed' : 'Open',
      side: shortAge(item.stateTs),
      sideSpoken: 'last changed',
    };
  }
  if (item.kind === 'leak') {
    const { text, cls } = leakState(item);
    return {
      cls,
      dot: 'door-indicator',
      text,
      // Beside Offline, the age of the last change would read as time offline.
      side: text === 'Offline' ? '' : shortAge(item.stateTs),
      sideSpoken: 'last changed',
    };
  }
  if (item.kind === 'switch') {
    const { on } = item;
    return {
      cls: on == null ? 'is-unknown' : on ? 'is-on' : 'is-off',
      dot: 'light-indicator',
      text: on == null ? 'Unknown' : on ? 'On' : 'Off',
      side: shortAge(item.stateTs),
      sideSpoken: 'last changed',
    };
  }
  const summary = lightsSummary(item);
  const lit = summary.state === 'on';
  return {
    cls: `is-${summary.state}`,
    dot: 'light-indicator',
    text: lit
      ? item.onCount === item.total
        ? 'On'
        : `${item.onCount}/${item.total} on`
      : summary.value,
    side: lit && item.brightness != null ? `${item.brightness}%` : '',
    sideSpoken: 'brightness',
  };
}

/**
 * Small tile for anything that is a state rather than a measurement. The name,
 * the state and one short fact; everything else is in the sheet it opens.
 */
export default function StateTile({ item, onOpen }) {
  const { cls, dot, text, side, sideSpoken } = describe(item);
  return (
    <button
      type="button"
      className={`card state-tile ${cls}${item.stale ? ' is-stale' : ''}`}
      onClick={() => onOpen(item.id)}
      aria-label={`${item.label}: ${text}${side ? `, ${sideSpoken} ${side}` : ''}. Open detail.`}
    >
      <span className="state-name">{item.label}</span>
      <span className="state-line">
        <span className={`${dot} ${cls}`} aria-hidden="true" />
        <span className="state-text">{text}</span>
        {side && <span className="state-side">{side}</span>}
      </span>
    </button>
  );
}
