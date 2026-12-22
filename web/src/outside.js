// The outside temperature: the outdoor sensor where there is one, and
// Open-Meteo for the time before it was put up or while it is out of reach.

import { alignHourly, bridgeGaps } from './format.js';

export const outdoorSensor = (list) => list?.find((s) => s.kind === 'outdoor') ?? null;

/**
 * Current outside reading as `{ tempC, humidity, source }`, or null. A stale
 * sensor gives way to Open-Meteo rather than showing an old temperature.
 */
export function outsideNow(reading, weather) {
  if (reading && !reading.stale && reading.tempC != null) {
    return { tempC: reading.tempC, humidity: reading.humidity, source: 'sensor' };
  }
  const cur = weather?.current;
  return cur?.tempC == null ? null : { tempC: cur.tempC, humidity: cur.humidity, source: 'open-meteo' };
}

/**
 * Outside temperature on a history axis. `values` holds readings only;
 * `drawn` has short gaps bridged, for drawing. `sensor` is the outdoor series
 * from the same history response, or null.
 *
 * Open-Meteo fills a bucket only once the sensor has been silent for longer
 * than is normal for it. Filling every empty bucket would switch the line
 * between the two sources several times an hour.
 */
export function outsideSeries(t, sensor, weather, bucketSec) {
  const hourly = weather?.hourly;
  const model = hourly?.t?.length ? alignHourly(t, hourly.t, hourly.temp, bucketSec) : t.map(() => null);
  const quietBuckets = sensor ? Math.max(1, Math.floor(sensor.bridgeSec / bucketSec)) : 0;
  let last = -Infinity;
  let fromSensor = false;
  let fromModel = false;
  const values = t.map((_, i) => {
    const own = sensor?.temp[i] ?? null;
    if (own != null) {
      last = i;
      fromSensor = true;
      return own;
    }
    if (i - last <= quietBuckets) return null;
    if (model[i] != null) fromModel = true;
    return model[i];
  });
  return {
    values,
    drawn: bridgeGaps(values, bucketSec, 3600 + bucketSec),
    fromSensor,
    fromModel,
  };
}
