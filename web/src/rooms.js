/**
 * The rooms the heating is meant to warm, from readings or history series. An
 * unheated one, such as the loft, has its own tile and sheet, but would drag
 * down the rooms' average and flatten the comparison.
 */
export const heatedRooms = (list) => (list ?? []).filter((s) => s.kind === 'room' && !s.unheated);
