import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, resolve as resolvePath } from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

interface CliResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

function runCli(args: string[], input = ''): Promise<CliResult> {
  return new Promise((resolve, reject) => {
    const testDir = dirname(fileURLToPath(import.meta.url));
    const cliPath = resolvePath(testDir, '../src/cli.js');
    const child = spawn(
      process.execPath,
      [cliPath, ...args],
      { cwd: process.cwd(), stdio: ['pipe', 'pipe', 'pipe'] },
    );
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk: string) => {
      stderr += chunk;
    });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stdout, stderr }));
    child.stdin.end(input);
  });
}

test('CLI rejects an unsupported --format value', async () => {
  const result = await runCli(['check', '-', '--format', 'yaml', '--offline'], 'doi:10.1000/x');
  assert.equal(result.code, 2);
  assert.match(result.stderr, /Invalid --format/);
  assert.equal(result.stdout, '');
});

test('CLI rejects an unknown option before reading targets', async () => {
  const result = await runCli(['check', '--bogus', '-', '--offline'], 'doi:10.1000/x');
  assert.equal(result.code, 2);
  assert.match(result.stderr, /Unknown option: --bogus/);
  assert.doesNotMatch(result.stderr, /Error reading --bogus/);
});

test('CLI rejects an unknown option even without a command', async () => {
  const result = await runCli(['--bogus']);
  assert.equal(result.code, 2);
  assert.match(result.stderr, /Unknown option: --bogus/);
});

test('CLI rejects --out without a file path', async () => {
  const result = await runCli(['check', '-', '--offline', '--out'], 'doi:10.1000/x');
  assert.equal(result.code, 2);
  assert.match(result.stderr, /Missing value for --out/);
  assert.equal(result.stdout, '');
});

test('CLI accepts --cache with an explicit cache file path', async () => {
  const result = await runCli(['check', '-', '--offline', '--cache', '.tmp-test/evidentia-cache.json'], 'doi:10.1000/x');
  assert.equal(result.code, 0);
  assert.match(result.stdout, /Offline mode/);
  assert.equal(result.stderr, '');
});

test('claims exits 2 on invalid arguments', async () => {
  const file = `${mkdtempSync(`${tmpdir()}/evidentia-claims-`)}/a.md`;
  writeFileSync(file, 'text');
  const cases: Array<[string[], RegExp]> = [
    [[], /at least one file/],
    [[file, '--format', 'yaml'], /--format must be text or json/],
    [[file, '--ledger', '/no/such/ledger.json'], /no ledger at/],
    [[file, '--bogus'], /unknown option --bogus/],
    [[file, '--out'], /--out needs a value/],
    [['/no/such/dir/*.md'], /No files match/],
  ];
  for (const [args, message] of cases) {
    const result = await runCli(['claims', ...args]);
    assert.equal(result.code, 2, args.join(' '));
    assert.match(result.stderr, message);
  }
});

test('claims exits 0 and reports a reference the ledger has not verified, without a network call', async () => {
  const dir = mkdtempSync(`${tmpdir()}/evidentia-claims-`);
  writeFileSync(`${dir}/a.md`, '入院が3割少なくなりました[1]。\n\n## 文献\n\n1. Tanaka H, Morishita K, Endo R. Early antipyretic use and hospitalization in febrile children: a nationwide cohort study. J Pediatr Infect Dis Jpn. 2021;33(4):211-9.\n');
  writeFileSync(`${dir}/ledger.json`, '{}\n');
  const result = await runCli(['claims', `${dir}/a.md`, '--ledger', `${dir}/ledger.json`, '--format', 'json']);
  assert.equal(result.code, 0);
  const [pair] = JSON.parse(result.stdout);
  assert.equal(pair.status, 'not-verified');
  assert.deepEqual(pair.sentences, ['入院が3割少なくなりました[1]。']);
});
