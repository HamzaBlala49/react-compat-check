import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { readCache, writeCache } from './cache.js';

const tempDirectories: string[] = [];

async function createTempDirectory(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'react-compat-check-cache-'));
  tempDirectories.push(directory);
  return directory;
}

afterEach(async () => {
  await Promise.all(
    tempDirectories.splice(0).map(directory => rm(directory, { recursive: true, force: true }))
  );
});

describe('cache', () => {
  it('writes and reads fresh values', async () => {
    const directory = await createTempDirectory();

    await writeCache('key', { value: 42 }, directory);

    await expect(readCache<{ value: number }>('key', 1_000, directory)).resolves.toEqual({
      value: 42,
    });
  });

  it('expires values after the TTL', async () => {
    const directory = await createTempDirectory();

    await writeCache('expired', { value: true }, directory);
    await new Promise(resolve => setTimeout(resolve, 15));

    await expect(readCache('expired', 5, directory)).resolves.toBeNull();
  });

  it('returns null for missing keys', async () => {
    const directory = await createTempDirectory();

    await expect(readCache('missing', 1_000, directory)).resolves.toBeNull();
  });
});
