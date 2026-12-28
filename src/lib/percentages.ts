/** Round each share independently so tied candidates always display the same value. */
export function percentages(counts: number[]) {
  const total = counts.reduce((sum, count) => sum + count, 0);
  return counts.map(n => total ? Math.round(n * 1000 / total) / 10 : 0);
}
