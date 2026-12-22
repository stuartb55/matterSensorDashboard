import { test } from 'node:test';
import assert from 'node:assert/strict';
import { outsideNow, outsideSeries } from '../web/src/outside.js';

const weather = (t, temp) => ({ current: { tempC: 5.6, humidity: 86 }, hourly: { t, temp } });

test('outsideNow prefers the sensor and falls back to Open-Meteo when it is quiet', () => {
  const w = weather([], []);
  const live = { stale: false, tempC: 4.2, humidity: 90 };
  assert.deepEqual(outsideNow(live, w), { tempC: 4.2, humidity: 90, source: 'sensor' });
  const model = { tempC: 5.6, humidity: 86, source: 'open-meteo' };
  assert.deepEqual(outsideNow({ ...live, stale: true }, w), model);
  assert.deepEqual(outsideNow({ stale: true, tempC: null, humidity: null }, w), model);
  assert.deepEqual(outsideNow(null, w), model);
  assert.equal(outsideNow({ ...live, stale: true }, null), null);
  // Freezing point is a reading, not a missing one.
  assert.equal(outsideNow({ ...live, tempC: 0 }, w).tempC, 0);
});

test('outsideSeries uses Open-Meteo until the sensor starts, then only the sensor', () => {
  // Half-hour buckets with a sensor allowed 45 minutes of silence: one bucket.
  const t = [0, 1800, 3600, 5400, 7200, 9000, 10800];
  const sensor = { bridgeSec: 2700, temp: [null, null, null, 4, null, 3, null] };
  const out = outsideSeries(t, sensor, weather([0, 3600, 7200, 10800], [9, 8, 7, 6]), 1800);
  // 7200 and 10800 have Open-Meteo hours, but the sensor is only between reports.
  assert.deepEqual(out.values, [9, null, 8, 4, null, 3, null]);
  assert.deepEqual(out.drawn, [9, 8.5, 8, 4, 3.5, 3, null]);
  assert.equal(out.fromSensor, true);
  assert.equal(out.fromModel, true);
});

test('outsideSeries returns to Open-Meteo once the sensor is out of reach', () => {
  const t = [0, 3600, 7200, 10800];
  const sensor = { bridgeSec: 2700, temp: [4, null, null, null] };
  const out = outsideSeries(t, sensor, weather(t, [9, 8, 7, 6]), 3600);
  assert.deepEqual(out.values, [4, null, 7, 6]);
});

test('outsideSeries works with either source missing', () => {
  const t = [0, 3600];
  const alone = outsideSeries(t, { bridgeSec: 2700, temp: [4, 3] }, null, 3600);
  assert.deepEqual(alone.values, [4, 3]);
  assert.equal(alone.fromModel, false);
  const model = outsideSeries(t, null, weather(t, [9, 8]), 3600);
  assert.deepEqual(model.values, [9, 8]);
  assert.equal(model.fromSensor, false);
  const none = outsideSeries(t, null, null, 3600);
  assert.deepEqual(none.values, [null, null]);
  assert.ok(!none.fromSensor && !none.fromModel);
});
