#!/usr/bin/env node
import { GATE_HELP, runConfirm, runGate } from './gate-cli.ts';

const [command, ...rest] = process.argv.slice(2);
if (command === 'gate') process.exitCode = await runGate(rest);
else if (command === 'confirm') process.exitCode = runConfirm(rest);
else process.stdout.write(GATE_HELP);
