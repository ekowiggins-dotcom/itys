/** Allocate whole percentage points by largest remainder so the displayed total is 100. */
export function percentages(counts: number[]) {
  const total = counts.reduce((sum, count) => sum + count, 0);
  if (!total) return counts.map(() => 0);
  const result = counts.map(n => Math.floor(n * 100 / total));
  const ranked = counts.map((n, i) => ({ i, remainder: n * 100 % total }))
    .sort((a, b) => b.remainder - a.remainder);
  const extra = 100 - result.reduce((sum, n) => sum + n, 0);
  for (const { i } of ranked.slice(0, extra)) result[i]++;
  return result;
}
