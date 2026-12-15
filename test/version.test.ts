import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { VERSION } from '../src/version.ts';

const json = (path: string) => JSON.parse(readFileSync(path, 'utf8'));

test('the package, both plugin manifests and the marketplace entry carry the version the code reports', () => {
  assert.equal(json('package.json').version, VERSION);
  assert.equal(json('.claude-plugin/plugin.json').version, VERSION);
  assert.equal(json('.codex-plugin/plugin.json').version, VERSION);
  assert.equal(json('.claude-plugin/marketplace.json').plugins[0].version, VERSION);
});
