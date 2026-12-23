import { useMemo } from 'react';
import Sparkline from './Sparkline.jsx';
import { seriesVar } from '../palette.js';
import { isDamp, moistureExcess } from '../damp.js';
import {
  bridgeGaps,
  fmtAge,
  fmtBattery,
  fmtCo2,
  fmtHum,
  fmtTemp,
  batteryLow,
  trend,
  DAMP_RH,
} from '../format.js';

/** A problem worth a word on the tile, worst first, or null. */
function noteFor(reading, outside) {
  const { battery, batteryKind, stale, ageSec, unheated } = reading;
  if (stale) return { dot: 'bad', text: fmtAge(ageSec) };
  if (batteryLow(battery, batteryKind)) {
    return { dot: 'warn', text: fmtBattery(battery, batteryKind), title: 'Battery low' };
  }
  if (isDamp(reading, outside)) {
    const excess = unheated ? moistureExcess(reading, outside) : null;
    const than = excess == null ? '' : `, with ${excess.toFixed(1)} g/m³ more water than outside`;
    return { dot: 'warn', text: 'Damp', title: `Humidity at or above ${DAMP_RH}%${than}` };
  }
  return null;
}

/**
 * Compact tile for one sensor: temperature, humidity (and CO2 where the sensor
 * has one), how far it has moved and a sparkline over the selected range. Two
 * fit side by side on a phone, so every room is on the first screen.
 */
export default function SensorCard({ reading, outside, history, bucketSec, rangeLabel, onOpen }) {
  const { id, label, tempC, humidity, co2, hasCo2, stale } = reading;
  // Trend uses the raw series, never the bridged copy.
  const delta = history ? trend(history.temp) : null;
  const note = noteFor(reading, outside);

  const sparkValues = useMemo(
    () => (history ? bridgeGaps(history.temp, bucketSec, history.bridgeSec) : null),
    [history, bucketSec],
  );

  const moved = delta != null && Math.abs(delta) >= 0.1;
  const change = moved ? `${delta > 0 ? '↑' : '↓'} ${Math.abs(delta).toFixed(1)}°` : null;
  const spokenChange = moved
    ? `, ${delta > 0 ? 'up' : 'down'} ${Math.abs(delta).toFixed(1)} degrees over ${rangeLabel}`
    : '';

  return (
    <button
      type="button"
      className={`card tile${stale ? ' is-stale' : ''}`}
      onClick={() => onOpen(id)}
      aria-label={`${label}, ${fmtTemp(tempC)} degrees, ${fmtHum(humidity)} percent humidity${
        hasCo2 ? `, ${fmtCo2(co2)} parts per million CO2` : ''
      }${spokenChange}${note ? `, ${note.title ?? 'last seen'} ${note.text}` : ''}. Open detail.`}
    >
      <div className="card-top">
        <p className="card-label">{label}</p>
        {/* Status never rides on colour alone: a dot plus words. */}
        {note ? (
          <span className="card-note" title={note.title}>
            <span className={`dot ${note.dot}`} aria-hidden="true" />
            {note.text}
          </span>
        ) : (
          change && <span className="delta">{change}</span>
        )}
      </div>

      <div className="tile-values">
        <span className="tile-main">{fmtTemp(tempC)}°</span>
        <span className={`tile-side${hasCo2 ? ' is-pair' : ''}`}>
          {fmtHum(humidity)}%
          {hasCo2 && <span>{fmtCo2(co2)} ppm</span>}
        </span>
      </div>

      {/* Holds its height before history arrives, so nothing jumps. */}
      <div className="tile-spark">
        {sparkValues && <Sparkline values={sparkValues} color={seriesVar(id)} height={22} />}
      </div>
    </button>
  );
}
