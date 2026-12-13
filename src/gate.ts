import { createHash } from 'node:crypto';

/** The registry record a reference line is compared against. */
export interface PaperRecord {
  id: string;
  title: string;
  authors: string[];
  years: number[];
  volume?: string;
  issue?: string;
  firstPage?: string;
  journal?: string;
  doi?: string;
  pmid?: string;
  retracted?: boolean;
}

export interface Reference {
  /** Stable hash of the normalized text. A changed reference gets a new key. */
  key: string;
  raw: string;
  doi?: string;
  pmid?: string;
  /** Journal articles must be verified. Books, guidelines and web pages are confirmed by a person. */
  kind: 'article' | 'other';
}

export type Verdict =
  | { status: 'verified'; id: string }
  | { status: 'mismatch'; problems: string[]; correct: string; id: string }
  | { status: 'not-found'; problems: string[] }
  | { status: 'retracted'; problems: string[]; correct: string; id: string }
  | { status: 'needs-person'; problems: string[] }
  | { status: 'unavailable'; problems: string[] };

const DOI = /\b10\.\d{4,9}\/[-._;()/:a-zA-Z0-9<>]+/;
const PMID = /(?:PMID[:：]?\s*|pubmed\.ncbi\.nlm\.nih\.gov\/)(\d{4,8})(?!\d)/i;
const LOCATOR = /\b((?:19|20)\d{2})\b[^;:\d]{0,14};\s*(\d{1,4})\s*(?:\(([^)]{1,20})\)|（([^）]{1,20})）)?\s*[:：]\s*([A-Za-z]{0,3}\d+)/;
const HEADING = /^#{1,6}\s*(?:\d+[.．]\s*)?(?:主な)?(?:参考文献|引用文献|参考・出典|出典|文献|References|Bibliography)/i;

export function normalize(s: string): string {
  return s
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/α/g, 'alpha').replace(/β/g, 'beta').replace(/γ/g, 'gamma').replace(/[μµ]/g, 'mu')
    .replace(/ß/g, 'ss').replace(/ø/gi, 'o').replace(/æ/gi, 'ae').replace(/ł/gi, 'l').replace(/đ/gi, 'd').replace(/ı/g, 'i')
    .normalize('NFKD').replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/['’‘`´]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

const squash = (s: string): string => normalize(s).replace(/ /g, '');

function cleanDoi(s: string): string {
  let d = s.replace(/[.,;:）」』】]+$/, '').toLowerCase();
  while (d.endsWith(')') && (d.match(/\(/g) ?? []).length < (d.match(/\)/g) ?? []).length) d = d.slice(0, -1).replace(/[.,;:]+$/, '');
  return d;
}

/** Split one physical line that packs several references, as older posts do. */
function pieces(line: string): string[] {
  return line
    .split(/(?=【\d{1,3}】)|(?=\s\[\d{1,3}\]\s)|(?<=[.。)\d])\s*-\s(?=[A-Z][a-z]+,?\s[A-Z])|(?=#{2,6}\s)/)
    .map((p) => p.trim())
    .filter(Boolean);
}

export function extractReferences(text: string): Reference[] {
  const out: Reference[] = [];
  const seen = new Set<string>();
  let section = false;
  let fence = false;
  for (const line of text.split('\n')) {
    if (/^\s*```/.test(line)) { fence = !fence; continue; }
    if (fence) continue;
    if (/^#{1,6}\s/.test(line.trim())) section = HEADING.test(line.trim());
    for (const piece of pieces(line)) {
      if (/^#{1,6}\s/.test(piece)) {
        section = HEADING.test(piece);
        if (piece.length < 60) continue;
      }
      const ids = [...piece.matchAll(new RegExp(DOI.source, 'g'))].length;
      const doi = piece.match(DOI)?.[0];
      const pmid = piece.match(PMID)?.[1];
      const isArticle = Boolean(doi || pmid || LOCATOR.test(piece));
      const listed = section && /^\s*(?:[-*]\s|\[?\d{1,3}[\].)]|【\d+】)/.test(piece) && normalize(piece).length > 12;
      if (!isArticle && !listed) continue;
      const raw = piece.length > 900 ? windowAround(piece, doi ?? pmid ?? piece.match(LOCATOR)?.[0] ?? '') : piece;
      const body = raw.replace(/^\s*(?:[-*]\s+|\[?\d{1,3}[\].)]\s*|【\d+】)/, '');
      const key = createHash('sha256').update(normalize(body)).digest('hex').slice(0, 16);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        key,
        raw: body.trim(),
        ...(doi && ids === 1 ? { doi: cleanDoi(doi) } : doi ? { doi: cleanDoi(doi) } : {}),
        ...(pmid ? { pmid } : {}),
        kind: isArticle ? 'article' : 'other',
      });
    }
  }
  return out;
}

function windowAround(s: string, needle: string): string {
  const at = Math.max(0, s.indexOf(needle));
  return s.slice(Math.max(0, at - 450), at + needle.length + 350);
}

interface Span { start: number; end: number; coverage: number }

/** Find where a record's title sits inside the written reference. */
function locateTitle(raw: string, title: string): Span | null {
  const words = [...raw.matchAll(/[\p{L}\p{N}]+(?:['’][\p{L}]+)?/gu)].map((m) => ({ w: squash(m[0]), at: m.index, end: m.index + m[0].length })).filter((x) => x.w);
  const t = normalize(title).split(' ').filter(Boolean);
  if (!t.length) return null;
  let best: Span | null = null;
  for (let s = 0; s < words.length; s++) {
    if (words[s]!.w !== t[0] && words[s]!.w !== t[1]) continue;
    let i = s;
    let hit = 0;
    let last = s;
    for (let k = 0; k < t.length && i < words.length; k++) {
      let j = i;
      while (j < words.length && j < i + 4 && words[j]!.w !== t[k]) j++;
      if (j < words.length && words[j]!.w === t[k]) { hit++; last = j; i = j + 1; }
    }
    const coverage = hit / Math.max(t.length, last - s + 1);
    if (!best || coverage > best.coverage) best = { start: words[s]!.at, end: words[last]!.end, coverage };
  }
  return best;
}

function titleMatches(raw: string, title: string): Span | null {
  const full = locateTitle(raw, title);
  if (full && full.coverage >= (normalize(title).split(' ').length < 8 ? 0.99 : 0.9)) return full;
  const main = title.split(/[:：?？.]\s/)[0]!;
  if (main !== title && normalize(main).split(' ').length >= 4) {
    const short = locateTitle(raw, main);
    if (short && short.coverage >= 0.99) {
      const after = raw.slice(short.end).match(/^\s*[:：]\s*([^.]{12,})/)?.[1];
      const rest = title.slice(main.length);
      if (!after || normalize(rest).startsWith(normalize(after).split(' ').slice(0, 3).join(' '))) return short;
    }
  }
  return null;
}

/** Whether the text names a paper at all. Prose and tables often give only an identifier. */
function writesTitle(raw: string): boolean {
  return raw
    .replace(/https?:\S+/g, ' ')
    .replace(new RegExp(DOI.source, 'g'), ' ')
    .split(/[.?!:;|"“”「」『』（）()*_`]|[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}、。]+/u)
    .some((part) => {
      const words = part.trim().split(/\s+/).filter((w) => /[A-Za-z]/.test(w));
      const initials = words.filter((w) => /^[A-Z]{1,3},?$/.test(w)).length;
      return initials < 2 && words.length >= 5 && words.filter((w) => /^[a-z]/.test(w)).length >= 2;
    });
}

/** Surnames as written before the title, or after an explicit author label. */
function writtenAuthors(raw: string, title: Span | null): { names: string[]; leading: boolean } {
  const label = raw.match(/(?:著者|Authors?)[名]?\s*[:：]\s*([^•\n。]{3,300}?)(?=(?:•|\n|。|所属|掲載|雑誌|出版|DOI|$))/i)?.[1];
  const source = label ?? (title ? raw.slice(0, title.start) : raw.match(/^[^.]{3,300}\./)?.[0] ?? '');
  if (!label && /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u.test(source)) return { names: [], leading: false };
  const names = source
    .replace(/["“”「『*_]/g, ' ')
    .replace(/PubMed|PMID[:：]?\s*\d+|—/gi, ' ')
    .split(/,|;|&|、|\band\b/)
    .map((p) => p.replace(/\bet\s+al\b\.?|ほか|他$|\([^)]*\)/gi, ' ').split(/\s+/).filter((w) => w && !/^(?:[A-Z]{1,4}|[A-Z](?:[.-][A-Z])*\.?|(?:[A-Z]\.)+|Jr\.?|Sr\.?|II+|\d+\w*)[.]?$/.test(w)).join(' ').replace(/[.:]+$/, '').trim())
    .filter((p) => /^\p{Lu}|^(?:de|van|von|der|den|la|le|el|al|di|da|dos|ten|te)\s/iu.test(p) && p.length > 1);
  return { names, leading: true };
}

function surname(author: string): string {
  const words = author.split(/\s+/);
  const initials = /^[A-Z]{1,4}$/;
  while (words.length > 1 && (initials.test(words.at(-1)!) || /^(?:Jr|Sr|2nd|3rd|II|III)$/.test(words.at(-1)!))) words.pop();
  return squash(words.join(' '));
}

function sameSurname(written: string, author: string): boolean {
  const a = surname(author);
  const w = squash(written);
  if (!a || !w) return false;
  if (a === w) return true;
  const parts = normalize(written).split(' ');
  return parts.includes(a) || (parts.length > 1 && w.endsWith(a)) || (a.length > 4 && (a.startsWith(w) || a.endsWith(w)) && w.length > 3);
}

/** Everything that differs between a written reference and the registry record. */
export function compare(raw: string, rec: PaperRecord): string[] {
  const problems: string[] = [];
  const title = titleMatches(raw, rec.title);
  const { names } = writtenAuthors(raw, title);
  const locator = raw.match(LOCATOR);
  if (!title) {
    const named = names.some((n) => rec.authors.some((x) => sameSurname(n, x))) || rec.authors.slice(0, 1).some((x) => surname(x).length > 3 && normalize(raw).split(' ').includes(surname(x)));
    if (writesTitle(raw)) problems.push('title');
    else if (!named) problems.push('no title or author written');
  }
  if (title && names.length && rec.authors.length) {
    const unknown = names.filter((n) => !rec.authors.some((a) => sameSurname(n, a)));
    if (unknown.length) problems.push(`authors: ${unknown.join(', ')}`);
    else if (!sameSurname(names[0]!, rec.authors[0]!)) problems.push(`first author: ${names[0]}`);
    else if (names.some((n, i) => rec.authors[i] && !sameSurname(n, rec.authors[i]!))) problems.push(`author order: ${names.join(', ')}`);
  }
  const years = [...raw.replace(new RegExp(DOI.source, 'g'), ' ').matchAll(/(?<!\d)((?:19|20)\d{2})(?!\d)/g)].map((m) => Number(m[1]));
  if (locator) {
    const [, y, vol, issueA, issueB, page] = locator;
    const issue = issueA ?? issueB;
    if (rec.years.length && !rec.years.includes(Number(y))) problems.push(`year: ${y}`);
    const recVolume = rec.volume?.replace(/\s*(?:Suppl|Pt|Spec).*$/i, '');
    if (recVolume && vol !== recVolume) problems.push(`volume: ${vol}`);
    if (rec.issue && issue && !/suppl|pt/i.test(issue + rec.issue) && squash(issue) !== squash(rec.issue) && !squash(rec.issue).startsWith(squash(issue)) && !squash(issue).startsWith(squash(rec.issue))) problems.push(`issue: ${issue}`);
    if (rec.firstPage && squash(page!) !== squash(rec.firstPage)) problems.push(`page: ${page}`);
  } else if (title && years.length && rec.years.length && !years.some((y) => rec.years.includes(y))) {
    problems.push(`year: ${years.join('/')}`);
  }
  const doi = raw.match(DOI)?.[0];
  const pmid = raw.match(PMID)?.[1];
  if (doi && rec.doi && cleanDoi(doi) !== rec.doi.toLowerCase()) problems.push(`doi: ${cleanDoi(doi)}`);
  if (pmid && rec.pmid && pmid !== rec.pmid) problems.push(`pmid: ${pmid}`);
  return problems;
}

export function formatRecord(r: PaperRecord): string {
  const authors = r.authors.length > 3 ? `${r.authors.slice(0, 3).join(', ')}, et al` : r.authors.join(', ');
  const place = [r.years[0], r.volume && `;${r.volume}`, r.volume && r.issue && `(${r.issue})`, r.volume && r.firstPage && `:${r.firstPage}`].filter(Boolean).join('');
  return `${authors}. ${r.title.replace(/\.$/, '')}. ${r.journal ?? ''}. ${place}.${r.doi ? ` doi:${r.doi}` : ''}${r.pmid ? ` PMID ${r.pmid}` : ''}`;
}

export interface Lookup {
  byPmid(pmid: string): Promise<PaperRecord | null>;
  byDoi(doi: string): Promise<PaperRecord | null>;
  search(raw: string, locator: { year: string; volume: string; page: string } | null): Promise<PaperRecord[]>;
}

export async function verifyReference(ref: Reference, lookup: Lookup): Promise<Verdict> {
  if (ref.kind === 'other') return { status: 'needs-person', problems: ['not a journal article, so a person must open the source'] };
  const found: PaperRecord[] = [];
  const problems: string[] = [];
  const byPmid = ref.pmid ? await lookup.byPmid(ref.pmid) : null;
  if (ref.pmid && !byPmid) problems.push(`PMID ${ref.pmid} does not exist`);
  if (byPmid) found.push(byPmid);
  const byDoi = ref.doi ? await lookup.byDoi(ref.doi) : null;
  if (ref.doi && !byDoi) problems.push(`DOI ${ref.doi} is not registered`);
  if (byDoi) found.push(byDoi);
  const settled = (): Verdict | null => {
    for (const r of found) {
      if (compare(ref.raw, r).length || problems.length) continue;
      return r.retracted ? { status: 'retracted', problems: ['retracted'], correct: formatRecord(r), id: r.id } : { status: 'verified', id: r.id };
    }
    return null;
  };
  const first = settled();
  if (first) return first;
  const m = ref.raw.match(LOCATOR);
  found.push(...(await lookup.search(ref.raw, m ? { year: m[1]!, volume: m[2]!, page: m[5]! } : null)));
  const second = settled();
  if (second) return second;
  const near = found
    .map((r) => ({ r, d: compare(ref.raw, r), t: titleMatches(ref.raw, r.title) }))
    .filter((x) => x.t)
    .sort((a, b) => a.d.length - b.d.length)[0];
  const sameFirstAuthor = near && !near.d.some((d) => d.startsWith('first author')) && (near.d.length < 2 || !near.d.some((d) => d.startsWith('authors')));
  if (near && (sameFirstAuthor || near.d.length <= 2)) return { status: 'mismatch', problems: [...problems, ...near.d], correct: formatRecord(near.r), id: near.r.id };
  if ((byPmid ?? byDoi) && !problems.length && !writesTitle(ref.raw)) return { status: 'needs-person', problems: [`only an identifier is written. It opens: ${(byPmid ?? byDoi)!.title}`] };
  if (byPmid ?? byDoi) problems.push(`the identifier opens a different paper: ${(byPmid ?? byDoi)!.title}`);
  return { status: 'not-found', problems: problems.length ? problems : ['no paper with this author and title'] };
}

/* ------------------------------- ledger ------------------------------- */

export interface LedgerEntry {
  status: 'verified' | 'confirmed' | 'legacy';
  /** Registry id for verified entries, or the page a person opened. */
  source: string;
  date: string;
  by?: string;
}
export type Ledger = Record<string, LedgerEntry>;

export interface GateFailure { file: string; ref: Reference }

/** Content packs keep references in JSON arrays. Read those as a reference list. */
export function readable(file: string, text: string): string {
  if (!file.endsWith('.json')) return text;
  const lines: string[] = [];
  const walk = (v: unknown, inside: boolean): void => {
    if (typeof v === 'string') inside && lines.push(`- ${v.replace(/\s+/g, ' ')}`);
    else if (Array.isArray(v)) v.forEach((x) => walk(x, inside));
    else if (inside && v && typeof v === 'object' && 'title' in v) lines.push(`- ${['title', 'url', 'doi', 'pmid'].map((k) => (v as Record<string, unknown>)[k]).filter(Boolean).map((x, i) => (i === 3 ? `PMID ${x}` : String(x))).join(' ').replace(/\s+/g, ' ')}`);
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, inside || /^(?:references|citations|bibliography|sources)$/i.test(k));
  };
  walk(JSON.parse(text), false);
  return `## References\n\n${lines.join('\n')}`;
}

/** Offline check: every reference needs an entry. This is what blocks a build. */
export function unproven(files: Array<{ file: string; text: string }>, ledger: Ledger): GateFailure[] {
  return files.flatMap(({ file, text }) => extractReferences(text).filter((ref) => !ledger[ref.key]).map((ref) => ({ file, ref })));
}
