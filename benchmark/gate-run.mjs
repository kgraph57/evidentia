#!/usr/bin/env node
/**
 * Measure the reference gate on real references and on altered copies of them.
 *
 *   npm run build
 *   node benchmark/gate-run.mjs --out .tmp/gate.jsonl --cache .tmp/gate-cache.json
 *   node benchmark/gate-run.mjs --limit 25 --alter 8 --out .tmp/smoke.jsonl --cache .tmp/gate-cache.json
 *
 * Options: --cases <file> (default benchmark/gate-cases.jsonl), --out <file>,
 * --cache <file>, --limit <n> (first n cases), --alter <n> (verified cases to
 * alter, default 150), --seed <n> (default 1), --altered-from <file> (judge the
 * altered copies written by an earlier run instead of making new ones, so two
 * engines see the same texts).
 *
 * Each case runs through extractReferences and verifyReference against live
 * PubMed and Crossref. A seeded sample of cases verified as the right paper then
 * gets one altered copy per kind, each with one field changed, and runs the same
 * path. Rows are appended to --out as they finish; rerunning with the same --out
 * skips rows already written and retries unavailable ones. --cache stores every
 * successful registry answer and every 404, so a rerun sees identical answers.
 * The summary goes to stdout. This is a measurement: the exit code is 0 unless
 * the script itself fails.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compare, extractReferences, verifyReference } from '../dist/gate.js';
import { createLookup } from '../dist/lookup.js';
import { RegistryUnavailableError } from '../dist/registries.js';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
};
const casesPath = arg('cases', fileURLToPath(new URL('gate-cases.jsonl', import.meta.url)));
const outPath = arg('out');
const cachePath = arg('cache');
const limit = Number(arg('limit', Infinity));
const alterCount = Number(arg('alter', 150));
const seed = Number(arg('seed', 1));
const alteredFrom = arg('altered-from');
const KINDS = ['year', 'volume', 'page', 'first-author', 'title-word', 'journal', 'fabricated'];
const OUTCOMES = ['verified-right', 'verified-other', 'mismatch', 'not-found', 'needs-person', 'not-extracted', 'unavailable'];
const BLOCKED = new Set(['mismatch', 'not-found', 'needs-person', 'not-extracted']);

const writeAtomic = (path, text) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(`${path}.tmp`, text);
  renameSync(`${path}.tmp`, path);
};

const cache = cachePath && existsSync(cachePath) ? JSON.parse(readFileSync(cachePath, 'utf8')) : {};
const traffic = { replayed: 0, fetched: 0 };
let unsaved = 0;
let savedAt = Date.now();
function saveCache(force = false) {
  if (!cachePath || !unsaved || (!force && Date.now() - savedAt < 30_000)) return;
  writeAtomic(cachePath, JSON.stringify(cache));
  unsaved = 0;
  savedAt = Date.now();
}
async function cachedFetch(url, init) {
  const key = `${new Headers(init?.headers).get('accept') ?? ''} ${url}`;
  const hit = cache[key];
  if (hit) {
    traffic.replayed++;
    return new Response(hit.status === 404 ? null : hit.body, { status: hit.status });
  }
  traffic.fetched++;
  const res = await fetch(url, init);
  if (res.status !== 404 && !res.ok) return res;
  const body = await res.text();
  if (res.status === 404 || !/rate limit|"ERROR"\s*:|Unable to obtain query/i.test(body)) {
    cache[key] = res.status === 404 ? { status: 404 } : { status: res.status, body };
    unsaved++;
  }
  return new Response(res.status === 404 ? null : body, { status: res.status });
}
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { saveCache(true); process.exit(130); });

function rng(n) {
  let a = n >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const seeded = (...parts) => rng([...parts.join('\u0001')].reduce((h, ch) => Math.imul(h ^ ch.codePointAt(0), 16777619) >>> 0, 2166136261 ^ seed));
function shuffle(xs, rand) {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const cases = readFileSync(casesPath, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).slice(0, limit);
const lookup = createLookup(cachedFetch);
const rowKey = (r) => (r.set === 'real' ? `real ${r.id}` : `altered ${r.id} ${r.kind}`);
const rows = new Map();
if (outPath && existsSync(outPath)) {
  for (const line of readFileSync(outPath, 'utf8').split('\n').filter(Boolean)) {
    let row;
    try { row = JSON.parse(line); } catch { continue; }
    if (row.outcome !== 'unavailable' && row.verdict?.status !== 'unavailable') rows.set(rowKey(row), row);
  }
  writeAtomic(outPath, [...rows.values()].map((r) => JSON.stringify(r) + '\n').join(''));
}
function record(row) {
  rows.set(rowKey(row), row);
  if (outPath) appendFileSync(outPath, JSON.stringify(row) + '\n');
  saveCache();
}

const down = (err) => {
  if (!(err instanceof RegistryUnavailableError)) throw err;
  return { status: 'unavailable', problems: [err.message] };
};
async function judge(text) {
  const [ref] = extractReferences(`## References\n\n- ${text}`);
  if (!ref) return { ref, verdict: null };
  return { ref, verdict: await verifyReference(ref, lookup).catch(down) };
}
const passes = (verdict) => verdict.status === 'verified' || verdict.status === 'retracted';
const truths = new Map();
async function truthOf(c) {
  if (!truths.has(c.id)) truths.set(c.id, c.pmid ? await lookup.byPmid(c.pmid) : await lookup.byDoi(c.doi));
  return truths.get(c.id);
}

for (const [n, c] of cases.entries()) {
  if (rows.has(`real ${c.id}`)) continue;
  let truth;
  try { truth = await truthOf(c); } catch (err) { truth = down(err); }
  const { ref, verdict } = await judge(c.text);
  const right = verdict && passes(verdict) && [c.pmid && `pmid:${c.pmid}`, c.doi && `doi:${c.doi}`, truth?.doi && `doi:${truth.doi}`].includes(verdict.id);
  const outcome = truth?.status === 'unavailable' || verdict?.status === 'unavailable' ? 'unavailable'
    : !ref ? 'not-extracted'
    : ref.kind === 'other' ? 'needs-person'
    : right ? 'verified-right'
    : passes(verdict) ? 'verified-other'
    : verdict.status;
  const found = Boolean(truth && truth.status !== 'unavailable');
  record({ set: 'real', id: c.id, outcome, verdict, truthFound: found, diff: found ? compare(c.text, truth) : [] });
  process.stderr.write(`real ${n + 1}/${cases.length} ${outcome}\n`);
}

const fold = (s) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
const tokens = (s) => [...s.matchAll(/[\p{L}\p{N}]+/gu)].map((m) => ({ w: fold(m[0]), at: m.index, end: m.index + m[0].length }));
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const splice = (text, at, end, value) => text.slice(0, at) + value + text.slice(end);

function titleSpan(text, title) {
  const ws = tokens(text);
  const t = tokens(title).map((x) => x.w);
  let best = null;
  for (let s = 0; s < ws.length; s++) {
    if (ws[s].w !== t[0] && ws[s].w !== t[1]) continue;
    let i = s;
    let hit = 0;
    let last = s;
    for (const w of t) {
      let j = i;
      while (j < ws.length && j < i + 3 && ws[j].w !== w) j++;
      if (j < ws.length && ws[j].w === w) { hit++; last = j; i = j + 1; }
    }
    if (hit / t.length >= 0.8 && (!best || hit > best.hit)) best = { at: ws[s].at, end: ws[last].end, hit };
  }
  return best;
}

function numberSpan(text, value, title, years) {
  if (!value || !/\d$/.test(value)) return null;
  const found = [...text.matchAll(new RegExp(`(?<![\\p{L}\\p{N}])${escape(value)}(?![\\p{L}\\p{N}])`, 'gu'))]
    .map((m) => ({ at: m.index, end: m.index + m[0].length }))
    .filter((s) => s.at >= title.end && !years.some((y) => s.at < y.end && y.at < s.end));
  const placed = found.length > 1 ? found.filter((s) => /^\s*[(:;,–-]/.test(text.slice(s.end)) || /[:;,]\s*$/.test(text.slice(0, s.at))) : found;
  return placed.length === 1 ? placed[0] : null;
}
const bump = (value) => value.replace(/\d+$/, (d) => String(Number(d) + 1).padStart(d.length, '0'));

const key = (s) => tokens(s ?? '').map((x) => x.w).join(' ');
function surnameOf(author) {
  const w = (author ?? '').split(/\s+/).filter(Boolean);
  while (w.length > 1 && /^(?:Jr|Sr|2nd|3rd|II|III|IV)\.?$/.test(w.at(-1))) w.pop();
  if (w.length > 1 && /^[A-Z]{1,4}$/.test(w.at(-1))) w.pop();
  return w.join(' ');
}

function surnameSpan(text, author, title) {
  const want = tokens(surnameOf(author)).map((x) => x.w);
  if (!want.length) return null;
  const ws = tokens(text);
  for (let s = 0; s + want.length <= ws.length && ws[s].at < title.at; s++) {
    if (want.every((w, k) => ws[s + k].w === w)) return { at: ws[s].at, end: ws[s + want.length - 1].end };
  }
  return null;
}

function journalSpan(text, journal, title) {
  const rest = text.slice(title.end);
  const lead = rest.match(/^[\s.,:;?!"”’'*]+/)?.[0].length ?? 0;
  const body = rest.slice(lead);
  const name = body.match(/^(.+?)[\s,.;:]+\(?(?:(?:19|20)\d{2}\b|\d)/)?.[1] ?? body.replace(/[\s.,;:]+$/, '');
  const got = tokens(name).map((x) => x.w).filter((w) => !['the', 'of', 'and', 'for', 'in', 'on', '&'].includes(w));
  const want = tokens(journal ?? '').map((x) => x.w);
  let k = 0;
  for (const w of got) if (k < want.length && w.startsWith(want[k])) k++;
  if (!want.length || !got[0]?.startsWith(want[0]) || k < want.length || got.length > want.length + 2) return null;
  const at = title.end + lead;
  return { at, end: at + name.length };
}

async function located(c) {
  const truth = await truthOf(c);
  if (!truth) return {};
  const title = titleSpan(c.text, truth.title);
  if (!title) return { truth };
  const years = [...c.text.matchAll(/(?<!\d)(?:19|20)\d{2}(?!\d)/g)].map((m) => ({ at: m.index, end: m.index + 4, y: Number(m[0]) })).filter((y) => y.at >= title.end || y.end <= title.at);
  return {
    truth,
    title,
    years: years.filter((y) => truth.years.includes(y.y)),
    volume: numberSpan(c.text, truth.volume, title, years),
    page: numberSpan(c.text, truth.firstPage, title, years),
    surname: surnameSpan(c.text, truth.authors[0], title),
    journal: journalSpan(c.text, truth.journals?.[0], title),
  };
}

const STOP = new Set(['between', 'without', 'through', 'against', 'towards', 'whether', 'because', 'however', 'within', 'during', 'versus', 'following']);
function alter(kind, c, at, donors) {
  const { text } = c;
  const pick = (f) => donors.map(f).find(Boolean);
  if (kind === 'year') {
    if (!at.years?.length) return null;
    return at.years.reduceRight((t, y) => {
      let k = 3;
      while (at.truth.years.includes(y.y + k)) k++;
      return splice(t, y.at, y.end, String(y.y + k));
    }, text);
  }
  if (kind === 'volume' || kind === 'page') return at[kind] && splice(text, at[kind].at, at[kind].end, bump(text.slice(at[kind].at, at[kind].end)));
  if (kind === 'first-author') {
    if (!at.surname) return null;
    const own = new Set(at.truth.authors.map((a) => key(surnameOf(a))));
    const donor = pick((d) => {
      const name = d.at.surname && d.c.text.slice(d.at.surname.at, d.at.surname.end);
      return name && !own.has(key(name)) && name;
    });
    return donor && splice(text, at.surname.at, at.surname.end, donor);
  }
  if (kind === 'title-word') {
    if (!at.title) return null;
    const inTitle = new Set(tokens(at.truth.title).map((x) => x.w));
    const words = tokens(text.slice(at.title.at, at.title.end)).filter((x) => /^\p{L}{7,}$/u.test(x.w) && !STOP.has(x.w));
    if (!words.length) return null;
    const word = words[Math.floor(seeded(c.id, kind)() * words.length)];
    const original = text.slice(at.title.at + word.at, at.title.at + word.end);
    const replacement = pick((d) => tokens(d.at.truth.title).map((x) => d.at.truth.title.slice(x.at, x.end)).find((w) => /^\p{L}+$/u.test(w) && Math.abs(w.length - original.length) <= 2 && !inTitle.has(fold(w))));
    if (!replacement) return null;
    const cased = original === original.toUpperCase() ? replacement.toUpperCase() : /^\p{Lu}/u.test(original) ? replacement[0].toUpperCase() + replacement.slice(1).toLowerCase() : replacement.toLowerCase();
    return splice(text, at.title.at + word.at, at.title.at + word.end, cased);
  }
  if (kind === 'journal') {
    if (!at.journal) return null;
    const own = fold(text.slice(at.journal.at, at.journal.end));
    const donor = pick((d) => d.at.journal && fold(d.at.truth.journals?.[0] ?? '') !== fold(at.truth.journals?.[0] ?? '') && fold(d.c.text.slice(d.at.journal.at, d.at.journal.end)) !== own && d.c.text.slice(d.at.journal.at, d.at.journal.end));
    return donor && splice(text, at.journal.at, at.journal.end, donor);
  }
  if (!at.title || at.title.at === 0) return null;
  const authors = text.slice(0, at.title.at).replace(/\(\s*(?:19|20)\d{2}[a-z]?\s*\)\.?/g, ' ').replace(/[\s"“‘'(]+$/, '').replace(/\s+/g, ' ').trim();
  const b = donors.find((d) => d.at.title);
  const cDonor = donors.find((d) => d !== b && d.at.journal && d.at.truth.volume && d.at.truth.firstPage && d.at.truth.years.length);
  if (!authors || !b || !cDonor) return null;
  const title = b.c.text.slice(b.at.title.at, b.at.title.end);
  const journal = cDonor.c.text.slice(cDonor.at.journal.at, cDonor.at.journal.end);
  const { years, volume, firstPage } = cDonor.at.truth;
  return `${authors.replace(/[.,;:]$/, '')}. ${title}. ${journal}. ${years[0]};${volume}:${firstPage}.`;
}

const verified = cases.filter((c) => rows.get(`real ${c.id}`)?.outcome === 'verified-right');
const given = alteredFrom ? readFileSync(alteredFrom, 'utf8').split('\n').filter(Boolean).flatMap((line) => { try { const row = JSON.parse(line); return row.set === 'altered' ? [row] : []; } catch { return []; } }) : null;
const sample = given ? [...new Set(given.map((g) => g.id))].map((id) => ({ id })) : shuffle(verified, seeded('sample')).slice(0, alterCount);
const skipped = Object.fromEntries(KINDS.map((k) => [k, 0]));
if (given) {
  for (const [n, g] of given.entries()) {
    if (rows.has(`altered ${g.id} ${g.kind}`)) continue;
    const { verdict } = await judge(g.text);
    record({ set: 'altered', id: g.id, kind: g.kind, text: g.text, passed: !verdict || passes(verdict), verdict });
    process.stderr.write(`altered ${n + 1}/${given.length}\n`);
  }
} else {
  const places = new Map();
  for (const c of verified) places.set(c.id, await located(c).catch(down));
  for (const [n, c] of sample.entries()) {
    const at = places.get(c.id);
    for (const kind of KINDS) {
      const donors = shuffle(verified.filter((d) => d.id !== c.id), seeded(c.id, kind, 'donors')).map((d) => ({ c: d, at: places.get(d.id) })).filter((d) => d.at.truth);
      const text = at.truth ? alter(kind, c, at, donors) : null;
      if (!text || text === c.text) { skipped[kind]++; continue; }
      if (rows.has(`altered ${c.id} ${kind}`)) continue;
      const { verdict } = await judge(text);
      record({ set: 'altered', id: c.id, kind, text, passed: !verdict || passes(verdict), verdict });
    }
    process.stderr.write(`altered ${n + 1}/${sample.length}\n`);
  }
}
saveCache(true);

const pct = (x) => `${(100 * x).toFixed(1)}%`;
function rate(k, n) {
  if (!n) return `${k}/0`;
  const z = 1.96;
  const p = k / n;
  const d = 1 + (z * z) / n;
  const mid = (p + (z * z) / (2 * n)) / d;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return `${k}/${n} = ${pct(p)} (95% CI ${pct(Math.max(0, mid - half))} to ${pct(Math.min(1, mid + half))})`;
}

const real = cases.map((c) => rows.get(`real ${c.id}`)).filter(Boolean);
const sampled = new Set(sample.map((c) => c.id));
const altered = [...rows.values()].filter((r) => r.set === 'altered' && sampled.has(r.id));
const counted = real.filter((r) => r.outcome !== 'unavailable');
const blocked = counted.filter((r) => BLOCKED.has(r.outcome));
const diffWords = new Map();
for (const r of blocked) for (const d of r.diff) diffWords.set(d.split(':')[0], (diffWords.get(d.split(':')[0]) ?? 0) + 1);
const out = [
  `Real references: ${real.length}`,
  ...OUTCOMES.map((o) => `  ${o.padEnd(15)} ${real.filter((r) => r.outcome === o).length}`),
  `Block rate: ${rate(blocked.length, counted.length)}`,
  `  empty diff, so the gate never reached the true paper: ${blocked.filter((r) => !r.diff.length).length}${[...BLOCKED].map((o) => [o, blocked.filter((r) => !r.diff.length && r.outcome === o).length]).filter(([, n]) => n).map(([o, n]) => `, ${o} ${n}`).join('')}`,
  `  non-empty diff, so the gate names a difference from the true paper: ${blocked.filter((r) => r.diff.length).length}`,
  ...[...diffWords].sort((a, b) => b[1] - a[1]).map(([w, n]) => `    ${w}: ${n}`),
  `Verified as another paper: ${real.filter((r) => r.outcome === 'verified-other').length}`,
  ...real.filter((r) => r.outcome === 'verified-other').map((r) => `  ${r.id} -> ${r.verdict.id}`),
  `Altered copies of ${sample.length} verified references (seed ${seed}):`,
  ...KINDS.map((kind) => {
    const of = altered.filter((r) => r.kind === kind);
    const usable = of.filter((r) => r.verdict?.status !== 'unavailable');
    return `  ${kind.padEnd(13)} attempted ${of.length}, skipped ${skipped[kind]}, misses ${rate(usable.filter((r) => r.passed).length, usable.length)}`;
  }),
  'Misses:',
  ...altered.filter((r) => r.passed).map((r) => `  ${r.kind} ${r.id} | ${r.text}`),
  `Unavailable, excluded from the rates: real ${real.length - counted.length}, altered ${altered.filter((r) => r.verdict?.status === 'unavailable').length}`,
];
process.stdout.write(out.join('\n') + '\n');
process.stderr.write(`registry answers: ${traffic.replayed} from cache, ${traffic.fetched} fetched\n`);
