import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { extractReferences, readable, unproven, verifyReference, type Ledger, type Reference, type Verdict } from './gate.ts';
import { createLookup } from './lookup.ts';
import { RegistryUnavailableError } from './registries.ts';

export const GATE_HELP = `evidentia gate: block publishing when a reference has no proof

  evidentia gate <files or globs> --ledger <file>            Check only. Offline. Exit 1 if any reference has no entry
  evidentia gate <files or globs> --ledger <file> --update   Look up new references and record the ones that match
  evidentia confirm <key> --ledger <file> --source <url> --by <name>
                                                             Record a source a person opened (book, guideline, web page)
Options
  --report <file>   Write every failure with the correct reference as JSON
  --adopt-legacy    Record today's non-article references as "legacy", for the first run only
`;

const today = (): string => new Date().toISOString().slice(0, 10);
const readLedger = (path: string): Ledger => (existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as Ledger) : {});
function writeLedger(path: string, ledger: Ledger): void {
  const lines = Object.keys(ledger).sort().map((k) => `${JSON.stringify(k)}: ${JSON.stringify(ledger[k])}`);
  writeFileSync(path, `{\n${lines.join(',\n')}\n}\n`);
}
const option = (argv: string[], name: string): string | undefined => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};

export function expandGlob(pattern: string): string[] {
  const parts = pattern.replace(/^\.\//, '').split('/');
  const first = parts.findIndex((part) => /[*?]/.test(part));
  if (first < 0) return [];
  const root = parts.slice(0, first).join('/') || (pattern.startsWith('/') ? '/' : '.');
  const source = parts
    .join('/')
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*\/|\*\*|\*|\?/g, (m) => (m === '**/' ? '(?:.*/)?' : m === '**' ? '.*' : m === '*' ? '[^/]*' : '[^/]'));
  const matches = new RegExp(`^${source}$`);
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const path = dir === '.' ? entry.name : `${dir.replace(/\/$/, '')}/${entry.name}`;
      return entry.isDirectory() ? walk(path) : matches.test(path) ? [path] : [];
    });
  return existsSync(root) ? walk(root) : [];
}

export function runConfirm(argv: string[]): number {
  const path = option(argv, '--ledger');
  const source = option(argv, '--source');
  const by = option(argv, '--by');
  const key = argv[0];
  if (!key || !/^[0-9a-f]{16}$/.test(key) || !path || !by || !source || !/^https?:\/\//.test(source)) {
    process.stderr.write(GATE_HELP);
    return 2;
  }
  const ledger = readLedger(path);
  ledger[key] = { status: 'confirmed', source, date: today(), by };
  writeLedger(path, ledger);
  return 0;
}

export async function runGate(argv: string[]): Promise<number> {
  const path = option(argv, '--ledger');
  const report = option(argv, '--report');
  const update = argv.includes('--update');
  const valued = new Set(['--ledger', '--report']);
  const inputs = argv.filter((a, i) => !a.startsWith('--') && !valued.has(argv[i - 1] ?? ''));
  if (!path || !inputs.length) {
    process.stderr.write(GATE_HELP);
    return 2;
  }
  const names = [...new Set(inputs.flatMap((p) => (existsSync(p) ? [p] : expandGlob(p))))].sort();
  if (!names.length) {
    process.stderr.write(`No files match: ${inputs.join(' ')}\n`);
    return 2;
  }
  const files = names.map((file) => ({ file, text: readable(file, readFileSync(file, 'utf8')) }));
  const ledger = readLedger(path);
  const total = files.reduce((n, f) => n + extractReferences(f.text).length, 0);
  let failures: Array<{ file: string; ref: Reference; verdict?: Verdict }> = unproven(files, ledger);

  if (update) {
    const lookup = createLookup();
    const unique = [...new Map(failures.map((f) => [f.ref.key, f.ref])).values()];
    const verdicts = new Map<string, Verdict>();
    let next = 0;
    const worker = async (): Promise<void> => {
      while (next < unique.length) {
        const n = next++;
        const ref = unique[n]!;
        let v: Verdict;
        try {
          v = await verifyReference(ref, lookup);
        } catch (err) {
          if (!(err instanceof RegistryUnavailableError)) throw err;
          v = { status: 'unavailable', problems: [err.message] };
        }
        verdicts.set(ref.key, v);
        if (v.status === 'verified') ledger[ref.key] = { status: 'verified', source: v.id, date: today() };
        if (v.status === 'needs-person' && argv.includes('--adopt-legacy')) ledger[ref.key] = { status: 'legacy', source: '', date: today() };
        if (n % 50 === 49) {
          writeLedger(path, ledger);
          process.stderr.write(`${n + 1}/${unique.length}\n`);
        }
      }
    };
    await Promise.all(Array.from({ length: 12 }, worker));
    writeLedger(path, ledger);
    failures = unproven(files, ledger).map((f) => ({ ...f, verdict: verdicts.get(f.ref.key) }));
  }

  if (report) writeFileSync(report, JSON.stringify(failures, null, 1));
  const legacy = Object.values(ledger).filter((e) => e.status === 'legacy').length;
  process.stdout.write(`${files.length} files, ${total} references, ${failures.length} without proof${legacy ? `, ${legacy} legacy entries never opened` : ''}\n`);
  for (const f of failures.slice(0, report ? 10 : 200)) {
    const v = f.verdict;
    process.stdout.write(`\n✗ ${f.file}  [${f.ref.key}]\n  ${f.ref.raw.slice(0, 220)}\n`);
    if (v && 'problems' in v) process.stdout.write(`  ${v.status}: ${v.problems.join(' / ')}\n`);
    if (v && 'correct' in v) process.stdout.write(`  registry: ${v.correct}\n`);
  }
  if (failures.length && !update) process.stdout.write(`\nRun the same command with --update, then fix what is left.\n`);
  return failures.length ? 1 : 0;
}
