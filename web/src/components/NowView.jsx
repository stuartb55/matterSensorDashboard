import PowerCard from './PowerCard.jsx';
import SensorCard from './SensorCard.jsx';
import StateTile from './StateTile.jsx';

/** Small heading over a group, with an optional note on the right. */
function Head({ title, children }) {
  return (
    <div className="section-head">
      <h2>{title}</h2>
      {children}
    </div>
  );
}

/**
 * Every current value on one screen: rooms first, then equipment and meters,
 * doors and leak sensors, and lights. Charts, lists and explanations live in the sheet each
 * tile opens.
 */
export default function NowView({
  readings,
  outside,
  lights,
  lightsError,
  lightsDown,
  history,
  seriesById,
  rangeLabel,
  onResetRange,
  onOpen,
}) {
  const of = (kind) => (readings ?? []).filter((r) => r.kind === kind);
  const doors = of('door');
  const leaks = of('leak');
  const switches = of('switch');
  const hue = lights ?? [];
  const measured = (Card) => (r) => (
    <Card
      key={r.id}
      reading={r}
      outside={outside}
      history={seriesById.get(r.id)}
      bucketSec={history?.bucketSec}
      rangeLabel={rangeLabel}
      onOpen={onOpen}
    />
  );

  return (
    <>
      <Head title="Rooms">
        {history &&
          (onResetRange ? (
            <button type="button" className="link-btn head-link" onClick={onResetRange}>
              Change over {rangeLabel}. Back to 24h
            </button>
          ) : (
            <span className="card-note">change over {rangeLabel}</span>
          ))}
      </Head>
      <div className="grid tiles">
        {of('room').map(measured(SensorCard))}
        {of('equipment').map(measured(SensorCard))}
        {of('power').map(measured(PowerCard))}
      </div>

      {(doors.length > 0 || leaks.length > 0) && (
        <>
          {/* One heading for both, to keep every value on one phone screen. */}
          <Head title={!leaks.length ? 'Doors' : doors.length ? 'Doors and leaks' : 'Leaks'} />
          <div className="grid state-tiles">
            {[...doors, ...leaks].map((r) => (
              <StateTile key={r.id} item={r} onOpen={onOpen} />
            ))}
          </div>
        </>
      )}

      {(switches.length > 0 || hue.length > 0 || (lightsError && lightsDown)) && (
        <>
          <Head title="Lights">
            {lightsError && (
              <span className="card-note">
                <span className="dot bad" aria-hidden="true" />
                Hue Bridge unreachable
              </span>
            )}
          </Head>
          <div className="grid state-tiles">
            {/* Switched lights come from Matter, not the bridge, so they never
                dim when the bridge is unreachable. */}
            {switches.map((r) => (
              <StateTile key={r.id} item={r} onOpen={onOpen} />
            ))}
            {hue.map((room) => (
              <StateTile key={room.id} item={{ ...room, stale: Boolean(lightsError) }} onOpen={onOpen} />
            ))}
          </div>
        </>
      )}
    </>
  );
}
