import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { answer, influxTime, sent } from './influx-mock.js';
import { leakState } from '../web/src/leaks.js';

// Its own sensor list, so these tests don't depend on which leak sensors the
// house has. The registry is read at import time, hence the late imports.
process.env.CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'leaks-'));
fs.writeFileSync(
  path.join(process.env.CONFIG_DIR, 'sensors.json'),
  JSON.stringify([
    { id: 'kitchen', label: 'Kitchen', kind: 'room', source: 'matter', key: 'Kitchen' },
    { id: 'sink_leak', label: 'Sink', kind: 'leak', source: 'matter', key: 'Sink leak' },
  ]),
);
const { fetchHistory, fetchLatest, fetchLeakEvents, feedHealth } = await import('../server/queries.js');

const leakReads = () => sent.filter(({ sql }) => /leak_detected/.test(sql));
const columns = (...names) => names.map((column_name) => ({ column_name }));

// Runs first: the column list is cached once it has been read.
test('before any leak sensor has reported, its column is never named', async () => {
  answer(({ sql }) => (/information_schema/.test(sql) ? columns('time', 'node', 'contact_closed') : []));
  const latest = (await fetchLatest()).find((r) => r.id === 'sink_leak');
  assert.deepEqual([latest.wet, latest.stateTs, latest.stale], [null, null, false]);
  const out = await fetchLeakEvents('24h');
  assert.deepEqual(out.leaks, [{ id: 'sink_leak', label: 'Sink', initial: null, events: [] }]);
  assert.equal(leakReads().length, 0);
});

test('leak rows become wet/dry changes, and a quiet sensor is not stale', async (t) => {
  // Past the column list's cache time, as on a dashboard already running when
  // the first leak sensor is paired.
  const now = Date.now();
  t.mock.method(Date, 'now', () => now + 11 * 60_000);
  const t0 = Date.UTC(2026, 11, 22, 19);
  const at = (min) => influxTime(t0 + min * 60_000);
  const rows = [
    { wet: 1, time: at(0) }, // repeat of the initial state: not an event
    { wet: 0, time: at(10) },
    { wet: 1, time: at(40) },
  ];
  answer(({ sql }) => {
    if (/information_schema/.test(sql)) return columns('time', 'node', 'leak_detected');
    if (!/leak_detected/.test(sql)) return [];
    if (/DISTINCT ON/.test(sql)) return [{ key: 'Sink leak', wet: 1, time: at(-600) }];
    return rows.map((r) => ({ ...r, key: 'Sink leak' }));
  });

  const latest = await fetchLatest();
  const sink = latest.find((r) => r.id === 'sink_leak');
  assert.deepEqual([sink.kind, sink.wet, sink.stale, sink.closed, sink.on], ['leak', true, false, null, null]);
  assert.equal(sink.stateTs, t0 - 600 * 60_000);
  assert.equal(latest.find((r) => r.id === 'kitchen').wet, null);
  // Only the climate sensor speaks for the feed.
  assert.equal(feedHealth(latest).find((f) => f.id === 'matter').down, true);

  const [leak] = (await fetchLeakEvents('24h')).leaks;
  assert.equal(leak.initial, true);
  assert.deepEqual(leak.events, [
    { ts: t0 + 10 * 60_000, wet: false },
    { ts: t0 + 40 * 60_000, wet: true },
  ]);

  const h = await fetchHistory('1h');
  assert.ok(!h.series.some((s) => s.id === 'sink_leak'), 'leak sensors stay out of the history contract');
});

test('a leak sensor the Matter server cannot reach is stale, whatever it last said', async () => {
  const read = async (reach) => {
    answer(({ sql }) => {
      if (/information_schema/.test(sql)) return columns('time', 'node', 'leak_detected');
      if (/FROM thread/.test(sql)) return reach();
      if (/leak_detected/.test(sql)) return [{ key: 'Sink leak', wet: 0, time: influxTime(Date.now() - 86400_000) }];
      return [];
    });
    return (await fetchLatest()).find((r) => r.id === 'sink_leak');
  };
  const gone = await read(() => [{ key: 'Sink leak', reachable: 0 }]);
  assert.deepEqual([gone.wet, gone.stale], [false, true]);
  assert.equal((await read(() => [{ key: 'Sink leak', reachable: 1 }])).stale, false);
  assert.equal((await read(() => [])).stale, false, 'no recent poll says nothing about the sensor');
  const failed = await read(() => {
    throw new Error('no such table');
  });
  assert.deepEqual([failed.wet, failed.stale], [false, false], 'a failed lookup costs only the offline mark');
});

test('leakState never calls an unreachable sensor dry', () => {
  const text = (wet, stale) => leakState({ wet, stale }).text;
  assert.deepEqual(
    [text(false, false), text(true, false), text(null, false), text(false, true), text(null, true), text(true, true)],
    ['Dry', 'Water', 'Unknown', 'Offline', 'Offline', 'Water'],
  );
});
