import { useMemo, useState } from 'react';
import TimeChart from './TimeChart.jsx';
import TableView from './TableView.jsx';
import { seriesColor, seriesDash } from '../palette.js';
import { bridgeGaps } from '../format.js';
import { heatedRooms } from '../rooms.js';

/**
 * All rooms on one temperature scale.
 *
 * Eight rooms take the eight fixed categorical slots; each later one shares a hue
 * and is dashed, so no hue is ever generated. Hot Water is excluded — a tank sitting near 47°C on
 * a shared axis flattens every room curve into a straight line, and an unheated
 * loft would do the same from below.
 *
 * Ten lines converge too much for direct end-labels, so identity comes from
 * the legend and the tooltip, with the table view as the non-visual equivalent.
 */
export default function CompareChart({ t, series, bucketSec, range, rangeLabel }) {
  const [showTable, setShowTable] = useState(false);

  const rooms = useMemo(() => {
    const styles = getComputedStyle(document.documentElement);
    return heatedRooms(series).map((s) => ({
      label: s.label,
      color: seriesColor(s.id, styles),
      dash: seriesDash(s.id),
      values: bridgeGaps(s.temp, bucketSec, s.bridgeSec),
      raw: s.temp,
    }));
  }, [series, bucketSec]);

  if (!rooms.length) return null;

  return (
    <section className="panel">
      <h3 className="panel-title">Rooms compared</h3>
      <p className="panel-sub">Temperature across every room over {rangeLabel}.</p>

      <TimeChart
        t={t}
        range={range}
        unit="°C"
        height={230}
        series={rooms}
        ariaLabel={`Temperature for all rooms over ${rangeLabel}`}
      />

      {/* Legend is always present for two or more series — identity is never
          carried by colour alone. */}
      <ul className="legend">
        {rooms.map((r) => (
          <li className="legend-item" key={r.label}>
            <span
              className={`legend-key${r.dash ? ' is-dashed' : ''}`}
              style={r.dash ? { color: r.color } : { background: r.color }}
              aria-hidden="true"
            />
            {r.label}
          </li>
        ))}
      </ul>

      <button
        type="button"
        className="link-btn"
        onClick={() => setShowTable((v) => !v)}
        aria-expanded={showTable}
      >
        {showTable ? 'Hide table' : 'View as table'}
      </button>
      {/* The table lists the raw series, never the bridged copy — no
          interpolated value is ever presented as a reading. */}
      {showTable && (
        <TableView
          t={t}
          range={range}
          caption={`Room temperatures over ${rangeLabel}`}
          columns={rooms.map((r) => ({ label: r.label, values: r.raw }))}
        />
      )}
    </section>
  );
}
