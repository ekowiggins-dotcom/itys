/** Round each share independently so tied candidates always display the same value. */
export function percentages(counts: number[]) {
  const total = counts.reduce((sum, count) => sum + count, 0);
  return counts.map(n => total ? Math.round(n * 1000 / total) / 10 : 0);
}

/** Rank by exact counts before rounding the dashboard headline. */
export function leadingShare(counts: number[]) {
  const total = counts.reduce((sum, n) => sum + n, 0);
  if (!total) return null;
  const top = Math.max(...counts);
  const tied = counts.filter(n => n === top).length;
  return { index: tied === 1 ? counts.indexOf(top) : null, tied, percent: Math.round(100 * top / total) };
}
