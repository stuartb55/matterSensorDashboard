import { test } from 'node:test';
import assert from 'node:assert/strict';
import { answer } from './influx-mock.js';
import { heatedRooms } from '../web/src/rooms.js';

const { fetchHistory, fetchLatest } = await import('../server/queries.js');

test('the loft reaches the browser as a room, but not as a heated one', async () => {
  answer(() => []);
  const ids = (list) => list.map((s) => s.id);
  for (const list of [await fetchLatest(), (await fetchHistory('1h')).series]) {
    assert.ok(ids(list.filter((s) => s.kind === 'room')).includes('loft'));
    assert.ok(!ids(heatedRooms(list)).includes('loft'));
    assert.ok(ids(heatedRooms(list)).includes('ensuite'));
    assert.ok(!ids(heatedRooms(list)).includes('outside'));
  }
  assert.deepEqual(heatedRooms(null), []);
});
