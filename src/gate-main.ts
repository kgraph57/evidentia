#!/usr/bin/env node
import { GATE_HELP, runClaims, runConfirm, runGate } from './gate-cli.ts';

const [command, ...rest] = process.argv.slice(2);
if (command === 'gate') process.exitCode = await runGate(rest);
else if (command === 'confirm') process.exitCode = runConfirm(rest);
else if (command === 'claims') process.exitCode = await runClaims(rest);
else process.stdout.write(GATE_HELP);
