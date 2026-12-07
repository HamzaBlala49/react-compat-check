#!/usr/bin/env node
// Creates the minimal installed metadata needed to demonstrate that --fix
// skips npm: aliases without running a full npm install.
const { mkdirSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');

const target = join(__dirname, 'node_modules', 'react-select');
mkdirSync(target, { recursive: true });
writeFileSync(
  join(target, 'package.json'),
  `${JSON.stringify(
    {
      name: 'react-select',
      version: '5.8.0',
      peerDependencies: {
        react: '^16.8.0 || ^17.0.0 || ^18.0.0',
        'react-dom': '^16.8.0 || ^17.0.0 || ^18.0.0',
      },
    },
    null,
    2
  )}\n`,
  'utf-8'
);

console.log('Created examples/alias-app/node_modules/react-select/package.json');
