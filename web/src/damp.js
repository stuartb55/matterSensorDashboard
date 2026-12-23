// When a room is damp enough to say so.

import { absoluteHumidity, DAMP_RH } from './format.js';

/**
 * How much more water than the outside air, in g/m³, makes an unheated room
 * damp. Two sensors in the same air can disagree by about half of this, and a
 * loft trails the weather by an hour or two, so a smaller gap means nothing.
 */
export const DAMP_EXCESS = 1;

/** Water in a room's air beyond what the outside air holds, in g/m³, or null. */
export function moistureExcess(reading, outside) {
  const inside = absoluteHumidity(reading?.tempC, reading?.humidity);
  const out = absoluteHumidity(outside?.tempC, outside?.humidity);
  return inside == null || out == null ? null : inside - out;
}

/**
 * Whether a room's reading is damp. A heated room is at DAMP_RH. An unheated
 * one follows the weather and sits above that for much of the winter, so it
 * must also hold more water than the outside air: moisture from the house, a
 * leak or poor ventilation. With no outside reading to compare, humidity
 * alone decides, so that a missing sensor can't hide real damp.
 */
export function isDamp(reading, outside) {
  if (reading?.kind !== 'room' || reading.humidity == null || reading.humidity < DAMP_RH) return false;
  if (!reading.unheated) return true;
  const excess = moistureExcess(reading, outside);
  return excess == null || excess >= DAMP_EXCESS;
}
