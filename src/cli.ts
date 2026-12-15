#!/usr/bin/env node
import { GATE_HELP, runClaims, runConfirm, runGate } from './gate-cli.ts';
import { readFile } from 'node:fs/promises';
import { writeFile } from 'node:fs/promises';
import { verifyText, aggregateReports } from './index.ts';
import { renderMarkdown, renderText } from './report.ts';
import type { VerifyOptions, VerifyReport } from './types.ts';
import { USER_AGENT, VERSION } from './version.ts';

const HELP = `evidentia — catch AI-fabricated medical citations before you publish

USAGE
  evidentia check <file|url> [more files…]   Verify citations in files or a web page
  evidentia check -                          Verify citations from stdin
  echo "<text>" | evidentia check -
  evidentia claims <files or globs>          Put each cited sentence beside the abstract of its source
  evidentia gate --help                      The reference gate, confirm and claims in full

OPTIONS
  --format <md|text|json>   Output format (default: text)
  --out <file>              Write the report to a file instead of stdout
  --mailto <email>          Contact email for the CrossRef/OpenAlex polite pool
  --cache <file>            Reuse registry HTTP responses from a local JSON cache
  --fail-on-fabrication     Exit 1 if any citation is mismatch/hallucination (for CI)
  --offline                 Skip all network calls (extraction only)
  -h, --help                Show this help
  -v, --version             Show version

EXAMPLES
  evidentia check article.md
  evidentia check content/*.md --fail-on-fabrication
  evidentia check https://example.com/health-post --format md --out report.md
  cat draft.txt | evidentia check - --fail-on-fabrication

Tiers: ✅ Verified · ⚠️ Bibliographic mismatch · ❌ Hallucination · 🔍 Content review needed
`;


interface Args {
  command?: string;
  targets: string[];
  format: 'md' | 'text' | 'json';
  out?: string;
  mailto?: string;
  cachePath?: string;
  failOnFabrication: boolean;
  offline: boolean;
  help: boolean;
  version: boolean;
  errors: string[];
}

function parseArgs(argv: string[]): Args {
  const args: Args = {
    targets: [],
    format: 'text',
    failOnFabrication: false,
    offline: false,
    help: false,
    version: false,
    errors: [],
  };
  const positional: string[] = [];
  const readOptionValue = (name: string, i: number): { value?: string; nextIndex: number } => {
    const value = argv[i + 1];
    if (!value || (value.startsWith('-') && value !== '-')) {
      args.errors.push(`Missing value for ${name}.`);
      return { nextIndex: i };
    }
    return { value, nextIndex: i + 1 };
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    switch (a) {
      case '-h':
      case '--help':
        args.help = true;
        break;
      case '-v':
      case '--version':
        args.version = true;
        break;
      case '--format':
        {
          const next = readOptionValue('--format', i);
          i = next.nextIndex;
          const value = next.value;
          if (!value) break;
          if (value !== 'md' && value !== 'text' && value !== 'json') {
            args.errors.push(`Invalid --format value "${value ?? ''}". Expected md, text, or json.`);
          } else {
            args.format = value;
          }
        }
        break;
      case '--out':
        {
          const next = readOptionValue('--out', i);
          i = next.nextIndex;
          args.out = next.value;
        }
        break;
      case '--mailto':
        {
          const next = readOptionValue('--mailto', i);
          i = next.nextIndex;
          args.mailto = next.value;
        }
        break;
      case '--cache':
        {
          const next = readOptionValue('--cache', i);
          i = next.nextIndex;
          args.cachePath = next.value;
        }
        break;
      case '--fail-on-fabrication':
        args.failOnFabrication = true;
        break;
      case '--offline':
        args.offline = true;
        break;
      default:
        if (a.startsWith('-') && a !== '-') {
          args.errors.push(`Unknown option: ${a}`);
        } else {
          positional.push(a);
        }
    }
  }
  args.command = positional[0];
  args.targets = positional.slice(1);
  return args;
}

const MAX_FETCH_BYTES = 5_000_000; // cap remote bodies to bound memory and CPU
const FETCH_TIMEOUT_MS = 15_000;

/**
 * Strip HTML to text using non-backtracking patterns. The `[^<]*(?:<(?!\/tag)…)*`
 * form avoids the catastrophic backtracking of a lazy `[\s\S]*?` on pages with
 * many unterminated `<script>` / `<style>` tokens.
 */
function htmlToText(html: string): string {
  return html
    .replace(/<script\b[^>]*>[^<]*(?:<(?!\/script>)[^<]*)*<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[^<]*(?:<(?!\/style>)[^<]*)*<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Read a remote URL with a timeout and a hard body-size cap. */
async function fetchUrl(target: string): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(target, {
      signal: controller.signal,
      headers: { 'User-Agent': USER_AGENT },
    });
    if (!res.ok) throw new Error(`Failed to fetch ${target}: HTTP ${res.status}`);

    const declared = Number(res.headers.get('content-length') ?? '0');
    if (declared > MAX_FETCH_BYTES) {
      throw new Error(`Response too large (${declared} bytes; limit ${MAX_FETCH_BYTES}).`);
    }

    // Stream with a running byte cap in case Content-Length is absent or lies.
    const reader = res.body?.getReader();
    if (!reader) return (await res.text()).slice(0, MAX_FETCH_BYTES);
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > MAX_FETCH_BYTES) {
          await reader.cancel();
          throw new Error(`Response exceeded ${MAX_FETCH_BYTES} bytes.`);
        }
        chunks.push(value);
      }
    }
    const body = Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8');
    const ct = res.headers.get('content-type') ?? '';
    return ct.includes('html') ? htmlToText(body) : body;
  } finally {
    clearTimeout(timer);
  }
}

async function readInput(target: string): Promise<string> {
  if (target === '-') {
    const chunks: Buffer[] = [];
    for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
    return Buffer.concat(chunks).toString('utf8');
  }
  if (/^https?:\/\//i.test(target)) {
    return fetchUrl(target);
  }
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(target)) {
    // Reject non-http(s) URL schemes (file:, ftp:, gopher:, …) outright.
    throw new Error(`Unsupported URL scheme in "${target}". Only http(s) URLs and local file paths are allowed.`);
  }
  return readFile(target, 'utf8');
}

async function main(): Promise<void> {
  const [first, ...rest] = process.argv.slice(2);
  if (first === 'gate' && !rest.includes('--help')) {
    process.exitCode = await runGate(rest);
    return;
  }
  if (first === 'claims') {
    process.exitCode = await runClaims(rest);
    return;
  }
  if (first === 'confirm') {
    process.exitCode = runConfirm(rest);
    return;
  }
  if (first === 'gate') {
    process.stdout.write(GATE_HELP);
    return;
  }
  const args = parseArgs(process.argv.slice(2));

  if (args.version) {
    process.stdout.write(`evidentia ${VERSION}\n`);
    return;
  }
  if (args.help) {
    process.stdout.write(HELP);
    return;
  }
  if (args.errors.length > 0) {
    process.stderr.write(args.errors.map((e) => `Error: ${e}`).join('\n') + '\n\n' + HELP);
    process.exitCode = 2;
    return;
  }
  if (!args.command) {
    process.stdout.write(HELP);
    return;
  }
  if (args.command !== 'check') {
    process.stderr.write(`Unknown command: ${args.command}\n\n${HELP}`);
    process.exitCode = 2;
    return;
  }
  if (args.targets.length === 0) {
    process.stderr.write('Error: provide a file, URL, or "-" for stdin.\n\n' + HELP);
    process.exitCode = 2;
    return;
  }

  const opts: VerifyOptions = {
    ...(args.mailto ? { mailto: args.mailto } : {}),
    ...(args.cachePath ? { cachePath: args.cachePath } : {}),
    offline: args.offline,
  };

  // Verify each target; a read failure on one file must not abort the others.
  const perFile: Array<{ target: string; report: VerifyReport }> = [];
  for (const target of args.targets) {
    let text: string;
    try {
      text = await readInput(target);
    } catch (err) {
      process.stderr.write(`Error reading ${target}: ${(err as Error).message}\n`);
      process.exitCode = 1;
      continue;
    }
    perFile.push({ target, report: await verifyText(text, opts) });
  }

  if (perFile.length === 0) {
    process.exitCode = process.exitCode ?? 1;
    return;
  }

  const single = perFile.length === 1;
  const aggregate = single ? perFile[0]!.report : aggregateReports(perFile.map((p) => p.report));

  let output: string;
  if (args.format === 'json') {
    output = single
      ? JSON.stringify(perFile[0]!.report, null, 2)
      : JSON.stringify({ files: perFile, aggregate }, null, 2);
  } else if (args.format === 'md') {
    output = single
      ? renderMarkdown(perFile[0]!.report)
      : perFile.map((p) => `# ${p.target}\n\n${renderMarkdown(p.report)}`).join('\n\n---\n\n');
  } else {
    output = single
      ? renderText(perFile[0]!.report)
      : perFile.map((p) => `${p.target}\n${renderText(p.report)}`).join('\n\n') +
        `\n\n── Aggregate across ${perFile.length} files ──\n${renderText(aggregate)}`;
  }

  if (args.out) {
    await writeFile(args.out, output, 'utf8');
    process.stdout.write(`Report written to ${args.out}\n`);
    process.stdout.write(renderText(aggregate) + '\n');
  } else {
    process.stdout.write(output + '\n');
  }

  if (args.failOnFabrication) {
    const fabricated = aggregate.counts['Bibliographic mismatch'] + aggregate.counts.Hallucination;
    if (fabricated > 0) process.exitCode = 1;
  }
}

main().catch((err) => {
  process.stderr.write(`Fatal: ${(err as Error).stack ?? err}\n`);
  process.exitCode = 1;
});
