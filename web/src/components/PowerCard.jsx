import { useMemo } from 'react';
import Sparkline from './Sparkline.jsx';
import { seriesVar } from '../palette.js';
import { bridgeGaps, energyUsed, fmtAge, fmtEnergy, fmtPower } from '../format.js';

/**
 * Compact tile for a power meter: what is being drawn right now, how much
 * energy went through it over the selected range, and the shape of the load.
 */
export default function PowerCard({ reading, history, bucketSec, rangeLabel, onOpen }) {
  const { id, label, watts, stale, ageSec } = reading;
  const now = fmtPower(watts);
  // Consumption reads the raw series, never the bridged copy.
  const used = useMemo(() => energyUsed(history, bucketSec), [history, bucketSec]);

  const sparkValues = useMemo(
    () => (history ? bridgeGaps(history.watts, bucketSec, history.bridgeSec) : null),
    [history, bucketSec],
  );

  const usedText = used ? `${used.estimated ? '≈ ' : ''}${fmtEnergy(used.kwh)} kWh` : null;

  return (
    <button
      type="button"
      className={`card tile${stale ? ' is-stale' : ''}`}
      onClick={() => onOpen(id)}
      aria-label={`${label}, using ${now.value} ${now.unit === 'kW' ? 'kilowatts' : 'watts'}${
        usedText ? `, ${usedText} over ${rangeLabel}` : ''
      }. Open detail.`}
    >
      <div className="card-top">
        <p className="card-label">{label}</p>
        {stale && (
          <span className="card-note">
            <span className="dot bad" aria-hidden="true" />
            {fmtAge(ageSec)}
          </span>
        )}
      </div>

      <div className="tile-values">
        <span className="tile-main">
          {now.value}
          <span className="tile-unit">{now.unit}</span>
        </span>
        {usedText && <span className="tile-side">{usedText}</span>}
      </div>

      <div className="tile-spark">
        {sparkValues && <Sparkline values={sparkValues} color={seriesVar(id)} height={22} />}
      </div>
    </button>
  );
}
