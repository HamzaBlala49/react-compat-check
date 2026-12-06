import { describe, expect, it } from 'vitest';
import { mapWithConcurrency } from './concurrency.js';

function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

describe('mapWithConcurrency', () => {
  it('returns an empty array for an empty input', async () => {
    await expect(mapWithConcurrency([], 4, async item => item)).resolves.toEqual([]);
  });

  it('preserves input order even when tasks finish out of order', async () => {
    const results = await mapWithConcurrency([1, 2, 3, 4], 2, async item => {
      await delay((5 - item) * 5);
      return item * 2;
    });

    expect(results).toEqual([2, 4, 6, 8]);
  });

  it('never runs more tasks than the concurrency limit', async () => {
    let active = 0;
    let maxActive = 0;
    const items = Array.from({ length: 20 }, (_, index) => index);

    await mapWithConcurrency(items, 4, async () => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await delay(5);
      active -= 1;
    });

    expect(maxActive).toBeLessThanOrEqual(4);
    expect(maxActive).toBeGreaterThan(1);
  });

  it('reports progress as tasks complete', async () => {
    const progress: Array<{ completed: number; total: number }> = [];

    await mapWithConcurrency(
      [1, 2, 3],
      2,
      async item => item,
      (completed, total) => progress.push({ completed, total })
    );

    expect(progress).toHaveLength(3);
    expect(progress[progress.length - 1]).toEqual({ completed: 3, total: 3 });
  });
});
