// Colour follows the entity, never its rank: a room keeps the same hue
// everywhere it appears, and filtering the chart never repaints the survivors.
//
// The eight categorical slots are assigned in the fixed validated order. A ninth
// hue could not be told apart from these, so none is ever generated: each later
// room shares the hue of the room most like it (4th Bedroom with Bedroom,
// Ensuite with Bathroom) and is drawn dashed instead (see DASHED_IDS), which
// makes hue and line style together its identity. Hot Water is
// equipment on its own scale and never shares a plot with the rooms, so it
// takes slot 1 without any risk of collision. The power meter is the same: its
// own watt scale, never on a plot with anything else. So is the outdoor sensor,
// which draws in neutral ink on the one chart it shares with the rooms' average,
// and the unheated loft, which is left out of the room comparison.
const SLOT_BY_ID = {
  living_room: 1,
  bedroom: 2,
  office: 3,
  ruuvi_air: 4,
  bathroom: 5,
  kitchen: 6,
  hallway: 7,
  closet: 8,
  bedroom_4: 2,
  ensuite: 5,
  hot_water: 1,
  network_power: 1,
  outside: 1,
  loft: 1,
};

/** Rooms that share a hue with another room and are told apart by a dashed line. */
const DASHED_IDS = new Set(['bedroom_4', 'ensuite']);

/** The line dash for a sensor on a plot with other rooms, or undefined for solid. */
export const seriesDash = (id) => (DASHED_IDS.has(id) ? [6, 4] : undefined);

/**
 * Slots set in the server's sensors.json (`slot: 1-8`) for sensors the
 * built-in table doesn't know. Called once the registry has loaded.
 */
export function registerSlots(sensors) {
  for (const s of sensors ?? []) {
    if (s.slot) SLOT_BY_ID[s.id] = s.slot;
  }
}

/** Resolve a sensor's series colour to a concrete hex for canvas drawing. */
export function seriesColor(id, styles) {
  const slot = SLOT_BY_ID[id] ?? 1;
  return styles.getPropertyValue(`--series-${slot}`).trim() || '#2a78d6';
}

export const seriesVar = (id) => `var(--series-${SLOT_BY_ID[id] ?? 1})`;

/**
 * Canvas `fillStyle` parsing is narrower than CSS — `color-mix()` and friends
 * are not dependable there — so band fills are built as explicit rgba.
 */
export function withAlpha(color, alpha) {
  const hex = color.trim();
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const h = m[1].length === 3 ? m[1].replace(/./g, (c) => c + c) : m[1];
  const n = parseInt(h, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

export function readTheme() {
  const s = getComputedStyle(document.documentElement);
  const v = (name, fallback) => s.getPropertyValue(name).trim() || fallback;
  return {
    styles: s,
    surface: v('--surface-1', '#fcfcfb'),
    grid: v('--gridline', '#e1e0d9'),
    axis: v('--axis', '#c3c2b7'),
    muted: v('--text-muted', '#898781'),
    text: v('--text-primary', '#0b0b0b'),
  };
}
