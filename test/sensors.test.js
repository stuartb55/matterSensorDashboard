import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SENSORS, validateSensors } from '../server/sensors.js';

test('the built-in list passes its own validation', () => {
  assert.equal(validateSensors(DEFAULT_SENSORS).length, DEFAULT_SENSORS.length);
});

test('validateSensors keeps known fields only', () => {
  const [s] = validateSensors([
    { id: 'loft', label: 'Loft', kind: 'room', source: 'matter', key: 'Loft', slot: 3, sql: 'x' },
  ]);
  assert.deepEqual(s, { id: 'loft', label: 'Loft', kind: 'room', source: 'matter', key: 'Loft', slot: 3 });
});

test('unheated is kept on rooms and refused elsewhere', () => {
  const loft = { id: 'loft', label: 'Loft', kind: 'room', source: 'matter', key: 'Loft', unheated: true };
  assert.deepEqual(validateSensors([loft]), [loft]);
  assert.throws(() => validateSensors([{ ...loft, kind: 'outdoor' }]), /unheated only applies to rooms/);
});

test('since must be a UTC time', () => {
  const outside = { id: 'outside', label: 'Outside', kind: 'outdoor', source: 'matter', key: 'Outside' };
  const [s] = validateSensors([{ ...outside, since: '2026-01-31T12:00:00Z' }]);
  assert.equal(s.since, '2026-01-31T12:00:00Z');
  for (const since of ['2026-01-31', '2026-01-31T12:00:00', '2026-13-45T12:00:00Z', 5]) {
    assert.throws(() => validateSensors([{ ...outside, since }]), /since must be a UTC time/);
  }
});

test('validateSensors names every problem', () => {
  assert.throws(
    () =>
      validateSensors([
        { id: 'Bad Id', label: '', kind: 'oven', source: 'zigbee', key: '' },
        { id: 'a', label: 'A', kind: 'room', source: 'matter', key: 'A', hasCo2: true },
        { id: 'a', label: 'A2', kind: 'room', source: 'ruuvi', key: 'A2', slot: 9 },
      ]),
    (err) => {
      for (const bit of ['id must be', 'label is required', 'kind must be', 'source must be', 'key', 'hasCo2', 'used twice', 'slot']) {
        assert.ok(err.message.includes(bit), `missing: ${bit}`);
      }
      return true;
    },
  );
  assert.throws(() => validateSensors({}), /array/);
});

test('doors and switches must come from matter, where their state columns live', () => {
  assert.throws(
    () => validateSensors([{ id: 'lamp', label: 'Lamp', kind: 'switch', source: 'ruuvi', key: 'Lamp' }]),
    /switch sensors must use the matter source/,
  );
  const [s] = validateSensors([{ id: 'lamp', label: 'Lamp', kind: 'switch', source: 'matter', key: 'Lamp', noBattery: true }]);
  assert.equal(s.kind, 'switch');
  assert.throws(
    () => validateSensors([{ id: 'sink', label: 'Sink', kind: 'leak', source: 'ruuvi', key: 'Sink' }]),
    /leak sensors must use the matter source/,
  );
});
