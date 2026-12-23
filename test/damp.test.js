import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isDamp, moistureExcess } from '../web/src/damp.js';

const room = { kind: 'room', unheated: false, tempC: 20, humidity: 50 };
const loft = { kind: 'room', unheated: true, tempC: 10.5, humidity: 83 };
const outside = { tempC: 11.9, humidity: 75 };

test('a heated room is damp on humidity alone', () => {
  assert.equal(isDamp(room, outside), false);
  assert.equal(isDamp({ ...room, humidity: 70 }, outside), true);
  assert.equal(isDamp({ ...room, humidity: 70 }, null), true);
  assert.equal(isDamp({ ...room, humidity: null }, outside), false);
  assert.equal(isDamp({ ...room, kind: 'equipment', humidity: 90 }, outside), false);
});

test('an unheated room is damp only when it holds clearly more water than outside', () => {
  // Real readings from 23 December: humid, but the same air as outside.
  assert.ok(Math.abs(moistureExcess(loft, outside)) < 0.3);
  assert.equal(isDamp(loft, outside), false);
  // The same loft on a cold dry day has moisture of its own.
  assert.ok(moistureExcess(loft, { tempC: 3, humidity: 80 }) > 1);
  assert.equal(isDamp(loft, { tempC: 3, humidity: 80 }), true);
  // More water than outside, but warm enough not to be damp.
  assert.equal(isDamp({ ...loft, tempC: 20, humidity: 55 }, { tempC: 3, humidity: 80 }), false);
});

test('an unheated room falls back to humidity when outside is unknown', () => {
  assert.equal(moistureExcess(loft, null), null);
  assert.equal(isDamp(loft, null), true);
  assert.equal(isDamp(loft, { tempC: 5, humidity: null }), true);
  assert.equal(isDamp({ ...loft, humidity: 60 }, null), false);
});
