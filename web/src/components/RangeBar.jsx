import { fmtDayLabel, todayKey } from '../days.js';

/**
 * Range presets and the "ending on a day" picker. It scopes every chart and
 * sheet, so it appears wherever one is on screen rather than once at the top
 * of a page that is mostly current values.
 */
export default function RangeBar({ ranges, range, setRange, day, setDay }) {
  return (
    <div className="filters" role="group" aria-label="Time range">
      {ranges.map((r) => (
        <button
          key={r.key}
          type="button"
          className="range-btn"
          aria-pressed={range === r.key}
          onClick={() => setRange(r.key)}
        >
          {r.label}
        </button>
      ))}
      <label className={`range-btn date-pick${day ? ' is-set' : ''}`}>
        <span>{day ? `To ${fmtDayLabel(day)}` : 'Pick a day'}</span>
        <input
          type="date"
          aria-label="Show the range ending on this day"
          value={day ?? ''}
          max={todayKey()}
          onChange={(e) => setDay(e.target.value && e.target.value < todayKey() ? e.target.value : null)}
        />
      </label>
      {day && (
        <button type="button" className="range-btn" onClick={() => setDay(null)}>
          Back to now
        </button>
      )}
    </div>
  );
}
