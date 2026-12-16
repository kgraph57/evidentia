#!/usr/bin/env node
/**
 * Collect real journal references for the gate benchmark.
 *
 *   node benchmark/gate-collect.mjs
 *
 * Reads PubMed Central open-access articles under CC BY or CC0 through NCBI
 * E-utilities and writes benchmark/gate-cases.jsonl, one reference per line:
 * the reference as the citing article printed it with every identifier removed,
 * and the PMID the citing article's XML gives for it. CORRECTIONS holds the few
 * cases where that PMID is wrong; such a case may carry a DOI in place of, or
 * beside, the PMID. QUERY, DATE and SEED fix the set, so a rerun writes the same
 * file while PMC is unchanged.
 */
import { rename, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const QUERY = '("cc by license"[filter] OR "cc0 license"[filter])';
const DATE = '2024/03/01';
const SEED = 20261215;
const TARGET = 400;
const PER_ARTICLE = 6;
const PER_JOURNAL = 2;
const BATCH = 20;
const EUTILS = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils';
const OUT = fileURLToPath(new URL('gate-cases.jsonl', import.meta.url));
/** Cases where the PMID in the citing article's XML is not the paper the reference names. Found by reading the gate's verdicts. */
const CORRECTIONS = {
  'PMC10940497-nop22130-bib-0030': { pmid: undefined, doi: '10.1016/j.compedu.2021.104184', note: 'The XML gives PMID 34230741, another paper by the same group. The reference names the Computers & Education paper, which PubMed does not hold.' },
  'PMC10977627-ofae122-B25': { pmid: '25269391', note: 'The XML gives PMID 17636808, the 2007 version of this Cochrane review. The reference names the 2014 version.' },
  'PMC11522142-CR52': { doi: '10.1037/0033-295x.100.4.674', note: 'The PubMed record carries no DOI, so the DOI is given here.' },
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let nextStart = 0;
async function eutils(path) {
  for (let attempt = 0; ; attempt++) {
    const at = Math.max(Date.now(), nextStart);
    nextStart = at + 400;
    await sleep(at - Date.now());
    const res = await fetch(`${EUTILS}/${path}`, { headers: { 'User-Agent': 'evidentia-bench' }, signal: AbortSignal.timeout(60_000) }).catch((err) => ({ ok: false, status: err.message }));
    if (res.ok) return res.text();
    if (attempt === 4) throw new Error(`${path.split('?')[0]}: ${res.status}`);
    await sleep(2000 * (attempt + 1));
  }
}

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffle(xs, rand) {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const decode = (s) => s
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');

function licenseOf(article) {
  const block = article.match(/<license\b[\s\S]*?<\/license>/)?.[0] ?? '';
  const m = block.match(/creativecommons\.org\/(licenses\/([a-z-]+)|publicdomain\/zero)\/(\d\.\d)/i);
  if (!m) return null;
  if (!m[2]) return `CC0 ${m[3]}`;
  return m[2].toLowerCase() === 'by' ? `CC BY ${m[3]}` : null;
}

const IDENTIFIER = /\b10\.\d{4,9}\/|\bPMID\b|\bPMC\d{4,}|https?:\/\/|\bwww\./i;
const LINKED = /^\s*(?:https?:|www\.|doi\b|10\.\d{4,9}\/)/i;

const CUT = '\u0000';

function printed(inner) {
  return decode(
    inner
      .replace(/<(pub-id|uri|label|object-id)\b[\s\S]*?<\/\1>/g, CUT)
      .replace(/<ext-link\b[^>]*>([\s\S]*?)<\/ext-link>/g, (_, text) => (LINKED.test(text.replace(/<[^>]+>/g, '')) ? CUT : text))
      .replace(/<etal\s*\/>/g, ' et al. ')
      .replace(/<[^>]+>/g, ''),
  )
    .replace(/(?:https?:\/\/|www\.)\S+/gi, CUT)
    .replace(/\b10\.\d{4,9}\/\S+/g, CUT)
    .replace(/\[(?:PubMed|Google Scholar|Cross[Rr]ef|PMC free article|DOI|Medline|Web of Science|Scopus)\]/gi, CUT)
    .replace(/\bPMCID\s*[:：]?\s*(?:PMC)?\d*|\bPMID\s*[:：]?\s*\d*|\bPMC\d{4,}\b|\bdoi\b\s*[:：]?|\bAvailable (?:from|at|online)\s*[:：]?/gi, CUT)
    .replace(/\s*([.,;:]?)[\s.,;:\u0000]*\u0000[\s.,;:\u0000]*/g, (_, mark) => `${mark} `)
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,;:])/g, '$1')
    .replace(/\bet al\.\./g, 'et al.')
    .replace(/^\s*(?:\[\d{1,4}\]|\(\d{1,4}\)|\d{1,4}[.)])\s+/, '')
    .replace(/[\s,;:]+$/, '')
    .trim();
}

function reasonToSkip(body) {
  const mixed = [...body.matchAll(/<mixed-citation\b([^>]*)>([\s\S]*?)<\/mixed-citation>/g)];
  if (!mixed.length) return { reason: body.includes('<element-citation') ? 'element-citation only' : 'no citation markup' };
  if (mixed.length > 1) return { reason: 'several citations in one ref' };
  const [, attrs, inner] = mixed[0];
  if (attrs.match(/(?:publication|citation)-type="([^"]+)"/)?.[1] !== 'journal') return { reason: 'not a journal article' };
  const pmid = body.match(/<pub-id pub-id-type="pmid"[^>]*>\s*(\d+)\s*</)?.[1];
  if (!pmid) return { reason: 'no PMID in the XML' };
  const shown = inner.replace(/<etal\s*\/>/g, ' et al.').replace(/<(pub-id|uri|label|object-id|ext-link)\b[\s\S]*?<\/\1>/g, ' ');
  const wordsJoined = /[\p{L}\p{N}](?:<\/[^>]+>)+(?:<[^/!][^>]*>)+[\p{L}\p{N}]/u.test(shown);
  const namesRunIn = /<\/(?:name|string-name)>\s*<(?:name|string-name)\b/.test(shown);
  const titleRunsIn = [...shown.matchAll(/<article-title\b[^>]*>([\s\S]*?)<\/article-title>\s*<source\b/g)].some(([, t]) => !/[.?!]\s*$/.test(t.replace(/<[^>]+>/g, '')));
  const authorsRunIn = /[\p{L}\p{N}]$/u.test(shown.slice(0, Math.max(0, shown.indexOf('<article-title'))).replace(/<[^>]+>/g, '').trimEnd());
  if (wordsJoined || namesRunIn || titleRunsIn || authorsRunIn) return { reason: 'markup drops printed punctuation' };
  const text = printed(inner);
  if (IDENTIFIER.test(text)) return { reason: 'identifier left after stripping' };
  if (text.length < 40) return { reason: 'shorter than 40 characters' };
  return { pmid, text };
}

const tally = new Map();
const count = (reason) => tally.set(reason, (tally.get(reason) ?? 0) + 1);

const search = JSON.parse(await eutils(`esearch.fcgi?db=pmc&retmode=json&retmax=10000&datetype=pdat&mindate=${DATE}&maxdate=${DATE}&term=${encodeURIComponent(QUERY)}`)).esearchresult;
if (Number(search.count) > search.idlist.length) throw new Error(`the query matches ${search.count} articles, more than one esearch page`);
const order = shuffle(search.idlist.map(Number).sort((a, b) => a - b), rng(SEED));
process.stderr.write(`${search.count} articles match ${search.querytranslation}\n`);

const cases = [];
const perJournal = new Map();
const cited = new Set();
let articlesRead = 0;
let refsSeen = 0;
let usable = 0;
for (let i = 0; i < order.length && cases.length < TARGET; i += BATCH) {
  const xml = await eutils(`efetch.fcgi?db=pmc&retmode=xml&id=${order.slice(i, i + BATCH).join(',')}`);
  const byId = new Map(xml.split(/<article(?=[\s>])/).slice(1).map((a) => [a.match(/<article-id pub-id-type="pmcid">(PMC\d+)</)?.[1], a]));
  for (const id of order.slice(i, i + BATCH)) {
    if (cases.length >= TARGET) break;
    const article = byId.get(`PMC${id}`);
    if (!article) { count('article: not returned by efetch'); continue; }
    articlesRead++;
    const journal = decode(article.match(/<journal-id journal-id-type="nlm-ta">([^<]+)</)?.[1] ?? article.match(/<journal-title>([^<]+)</)?.[1] ?? '');
    const license = licenseOf(article);
    if (!license) { count('article: license not CC BY or CC0'); continue; }
    if (!journal) { count('article: no journal name'); continue; }
    if ((perJournal.get(journal) ?? 0) >= PER_JOURNAL) { count('article: journal already has 2 articles'); continue; }
    const eligible = [];
    for (const [, refId, body] of article.matchAll(/<ref\s[^>]*?\bid="([^"]+)"[^>]*>([\s\S]*?)<\/ref>/g)) {
      refsSeen++;
      const got = reasonToSkip(body);
      if (got.reason) count(got.reason);
      else if (cited.has(got.pmid) || eligible.some((e) => e.pmid === got.pmid)) count('cites a paper already in the set');
      else eligible.push({ id: `PMC${id}-${refId}`, text: got.text, pmid: got.pmid, from: `PMC${id}`, license });
    }
    usable += eligible.length;
    if (!eligible.length) { count('article: no usable reference'); continue; }
    const picked = shuffle(eligible, rng(SEED ^ id)).slice(0, Math.min(PER_ARTICLE, TARGET - cases.length));
    picked.forEach((c) => cited.add(c.pmid));
    cases.push(...picked);
    perJournal.set(journal, (perJournal.get(journal) ?? 0) + 1);
  }
  process.stderr.write(`read ${articlesRead} articles, ${cases.length} cases\n`);
}

await writeFile(`${OUT}.tmp`, cases.map((c) => JSON.stringify({ ...c, ...CORRECTIONS[c.id] })).join('\n') + '\n');
await rename(`${OUT}.tmp`, OUT);

const articles = new Set(cases.map((c) => c.from)).size;
const lines = [
  `Query: ${QUERY}, published ${DATE}, seed ${SEED}`,
  `Articles read: ${articlesRead}`,
  `References seen: ${refsSeen}, usable ${usable}, of which at most ${PER_ARTICLE} per article are kept`,
  `Cases written: ${cases.length} from ${articles} articles in ${perJournal.size} journals`,
  `Licenses: ${[...cases.reduce((m, c) => m.set(c.license, (m.get(c.license) ?? 0) + 1), new Map())].map(([l, n]) => `${l} ${n}`).join(', ')}`,
  'Rejected:',
  ...[...tally].sort((a, b) => b[1] - a[1]).map(([reason, n]) => `  ${String(n).padStart(6)}  ${reason}`),
];
process.stdout.write(lines.join('\n') + '\n');
