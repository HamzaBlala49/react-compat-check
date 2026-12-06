#!/usr/bin/env node

import { main } from './cli.js';
import { ExitCode } from './types/index.js';

main().catch(error => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = ExitCode.ERROR;
});
