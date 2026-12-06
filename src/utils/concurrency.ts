/**
 * Run an async worker over a list with a bounded number of concurrent tasks.
 * Results keep the same order as the input list.
 */
export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
  onProgress?: (completed: number, total: number, index: number, result: R) => void
): Promise<R[]> {
  const total = items.length;
  if (total === 0) {
    return [];
  }

  const limit = Math.max(1, Math.min(Math.floor(concurrency) || 1, total));
  const results = new Array<R>(total);
  let nextIndex = 0;
  let completed = 0;

  async function runWorker(): Promise<void> {
    while (true) {
      const index = nextIndex;
      nextIndex += 1;

      if (index >= total) {
        return;
      }

      const result = await worker(items[index], index);
      results[index] = result;
      completed += 1;
      onProgress?.(completed, total, index, result);
    }
  }

  await Promise.all(Array.from({ length: limit }, () => runWorker()));

  return results;
}
