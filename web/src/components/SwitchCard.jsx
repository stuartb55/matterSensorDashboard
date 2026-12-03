import { fmtAge } from '../format.js';

/** Current on/off state of a switched light; opens its history. */
export default function SwitchCard({ reading, onOpen }) {
  const { id, label, on, stateTs } = reading;
  const state = on == null ? 'Unknown' : on ? 'On' : 'Off';
  const cls = on == null ? 'is-unknown' : on ? 'is-on' : 'is-off';
  const changedAge = stateTs == null ? 'no recorded change' : fmtAge(Math.max(0, Math.round((Date.now() - stateTs) / 1000)));

  return (
    <button
      type="button"
      className="door-card"
      onClick={() => onOpen(id)}
      aria-label={`${label}: ${state}. Last changed ${changedAge}. Open history.`}
    >
      <div className="card-top">
        <p className="card-label">{label}</p>
      </div>
      <div className={`door-state ${cls}`}>
        <span className="light-indicator" aria-hidden="true" />
        {state}
      </div>
      <p className="door-sub">Last changed {changedAge}</p>
    </button>
  );
}
