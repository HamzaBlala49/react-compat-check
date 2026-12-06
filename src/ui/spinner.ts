import ora, { type Ora } from 'ora';

/**
 * Create a terminal spinner for long-running registry work.
 * Ora disables itself automatically when the stream is not a TTY.
 */
export function createSpinner(enabled: boolean): Ora | null {
  if (!enabled) {
    return null;
  }

  return ora({
    color: 'cyan',
    spinner: 'dots',
    stream: process.stderr,
  });
}
