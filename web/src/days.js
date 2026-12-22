// Local calendar days as YYYY-MM-DD, the form a date input uses.

const pad2 = (n) => String(n).padStart(2, '0');

export const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
};

/** Epoch seconds at the end of a local YYYY-MM-DD day (midnight after it). */
export function dayEnd(day) {
  if (!day) return null;
  const [y, m, d] = day.split('-').map(Number);
  return Math.floor(new Date(y, m - 1, d + 1).getTime() / 1000);
}

export function fmtDayLabel(day) {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString([], { day: 'numeric', month: 'short' });
}
