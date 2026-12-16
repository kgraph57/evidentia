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
  /** Every name the registries give the journal: abbreviation, full name, short title. */
  journals?: string[];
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

export const DOI = /\b10\.\d{4,9}\/[-._;()/:a-zA-Z0-9<>]+/;
const PMID = /(?:PMID[:：]?\s*|pubmed\.ncbi\.nlm\.nih\.gov\/)(\d{4,8})(?!\d)/i;
const PAGE = String.raw`(?<page>[A-Za-z]{0,3}\d+(?:\.e\d+)?)`;
const YEAR = String.raw`(?<year>(?:19|20)\d{2})`;
const MONTH = String.raw`\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?`;
const VOLUME = String.raw`(?<!${MONTH}\s)(?<volume>\d{1,4})(?:\s*Suppl\.?\s*\d*)?`;
const ISSUE = String.raw`(?:[(（](?<issue>[^)）]{1,20})[)）])?`;
const LAST_PAGE = String.raw`(?:\s*[-–]\s*\w+)?`;
const CLOCK = String.raw`(?!(?![^;:\d]{0,14}?${MONTH})[^;:\d]{0,14}\d{1,2}:\d{2}:\d{2}(?!\d))`;
const LOCATORS: RegExp[] = [
  new RegExp(String.raw`\b${YEAR}\b${CLOCK}[^;:\d]{0,14}(?:\d{1,2}(?:\s*[-–]\s*\d{1,2})?\s*)?(?:;\s*|:(?=\d))${VOLUME}\s*${ISSUE}\s*[:：]\s*${PAGE}`),
  new RegExp(String.raw`\b${YEAR}\s*;\s*\((?<issue>\d{1,3})\)\s*[:：]\s*${PAGE}`),
  new RegExp(String.raw`\(${YEAR}[a-z]?(?:,[^)]*)?\)[^]*?,\s*${VOLUME}\s*${ISSUE}\s*,\s*(?:pp?\.?\s*)?${PAGE}(?=\s*[-–.•]|\s*$)`),
  new RegExp(String.raw`(?<![\d.:])${VOLUME}\s*${ISSUE}\s*[:：]\s*${PAGE}${LAST_PAGE}\s*[,，、.]?\s*[(（]?${YEAR}(?!\d)`),
  new RegExp(String.raw`(?<!\d)${VOLUME}\s*${ISSUE},\s*${PAGE}${LAST_PAGE}\.?\s*\(${YEAR}\)\.?\s*$`),
  new RegExp(String.raw`(?:\(|(?<=\.\s))${YEAR}[a-z]?[).]\s(?:[^]*?\s)?${VOLUME}\s*${ISSUE}\s*[:：,]\s*${PAGE}${LAST_PAGE}\.?\s*$`),
];

interface Locator { text: string; year: string; volume?: string; issue?: string; page: string }

/** Year, volume, issue and page, in Vancouver, APA, Cochrane, year-last, Science or Springer order. */
function locate(raw: string): Locator | null {
  for (const pattern of LOCATORS) {
    const m = raw.match(pattern);
    if (m?.groups) return { text: m[0], year: m.groups.year!, volume: m.groups.volume, issue: m.groups.issue, page: m.groups.page! };
  }
  return null;
}

const PUBLISHER = /\bIn:|(?<!Blood )\bPress\b|Publish|Elsevier|Springer\b|Penguin|Random House|Routledge|McGraw|Books?\b|Brookes|Pearson|Wiley\b|Freeman\b|arXiv|https?:/i;
const PERSON = /^\s*(?:\p{Lu}[\p{L}'’‐-]+(?:\s\p{Lu}[\p{L}'’‐-]+)?,?\s+(?:[A-Z]{1,4}\b|[A-Z]\.)|(?:[A-Z]\.\s?){1,3}\p{Lu}[\p{L}'’‐-]+,)/u;

/** "Surname AB, et al. Title. Journal. 2015." and 'Roe, L. "Title." Journal, 2019.' name a paper even without volume and page. */
const namesPaper = (raw: string): boolean => (/\bet\s+al\b/.test(raw) || PERSON.test(raw)) && /\b(?:19|20)\d{2}\b/.test(raw) && !PUBLISHER.test(raw) && !/\b[Ee]ds?\b/.test(raw);
const HEADING = /^#{1,6}\s*(?:\d+[.．]\s*)?(?:主な|主張ごとの|主張と|この原稿の)?(?:参考文献|引用文献|参考・出典|参考資料|参照資料|参考リンク|参考情報|参考|出典|文献|情報源|References|Bibliography|Sources|Further Reading)(?:一覧|リスト|と編集注|・編集注|と適用|・引用)?(?![\p{L}\p{N}])/iu;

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
  let d = s.replace(/[.,;:）」』】-]+$/, '').toLowerCase();
  d = d.replace(/\/(?:full|pdf|abstract|epub|data\/.*)$/, '');
  while (d.endsWith(')') && (d.match(/\(/g) ?? []).length < (d.match(/\)/g) ?? []).length) d = d.slice(0, -1).replace(/[.,;:]+$/, '');
  return d;
}

/** Split one physical line that packs several references, as older posts do. */
function pieces(line: string): string[] {
  return line
    .split(/(?=【\d{1,3}】)|(?=\[\^\d{1,3}\]:)|(?=\s\[\d{1,3}\]\s)|(?<=[.。)\]\/]|\d{6})\s*[-・]\s*(?=[A-Z][a-z]+[\s,])|(?<=[^\s-])-\s(?=[\p{Lu}][\p{L}'’-]+[\s,]+[\p{L}])|(?=#{2,6}\s)/u)
    .map((p) => p.trim())
    .filter(Boolean);
}

/** MDX pages name a source, or quote a person, in a component instead of a list. */
const CARD = /<(?:ResourceCard|QuoteCard)\b(?:[^>"'{]|"[^"]*"|'[^']*'|\{[^}]*\})*>/g;
const CARD_MARK = '\u0001';
function cardsAsLines(text: string): string {
  return text.replace(CARD, (card) => {
    const attr = (name: string): string => (card.match(new RegExp(`\\b${name}=(?:"([^"]*)"|'([^']*)'|\\{["'\`]([^}]*)["'\`]\\})`)) ?? []).slice(1).find(Boolean)?.replace(/\s+/g, ' ').trim() ?? '';
    if (/^[/#]/.test(attr('url'))) return '';
    const quote = attr('quote');
    const parts = quote ? [`"${quote}"`, attr('author'), attr('source'), attr('date')] : [attr('authors'), attr('title'), attr('source'), attr('year')];
    const line = [...parts.filter(Boolean).map((p) => p.replace(/[.。]$/, '')), attr('url')].filter(Boolean).join('. ');
    return line ? `\n${CARD_MARK}- ${line}\n` : '';
  });
}

export function extractReferences(text: string): Reference[] {
  const out: Reference[] = [];
  const seen = new Set<string>();
  let section = false;
  let fence = false;
  for (const written of cardsAsLines(text).split('\n')) {
    const card = written.startsWith(CARD_MARK);
    const line = card ? written.slice(1) : written;
    if (/^\s*```/.test(line)) { fence = !fence; continue; }
    if (fence) continue;
    if (/^#{1,6}\s/.test(line.trim())) section = HEADING.test(line.trim());
    for (const piece of card ? [line] : pieces(line)) {
      if (/^#{1,6}\s/.test(piece)) {
        section = HEADING.test(piece);
        if (piece.length < 60) continue;
      }
      const ids = [...piece.matchAll(new RegExp(DOI.source, 'g'))].length;
      const arxiv = piece.match(/arXiv[:：\s]*(\d{4}\.\d{4,5})/i)?.[1];
      const doi = piece.match(DOI)?.[0] ?? (arxiv && `10.48550/arxiv.${arxiv}`);
      const pmid = piece.match(PMID)?.[1];
      const listed = (section || card) && /^\s*(?:[-*]\s|\[?\d{1,3}[\].)]|【\d+】)/.test(piece) && normalize(piece).length > 12;
      const isArticle = Boolean(doi || pmid || locate(piece) || (listed && namesPaper(piece.replace(/^\s*(?:[-*•]\s*|\[?\d{1,3}[\].)]\s*|【\d+】)/, ''))));
      if (!isArticle && !listed) continue;
      const raw = piece.length > 900 && !listed ? windowAround(piece, doi ?? pmid ?? locate(piece)?.text ?? '') : piece;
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

interface Span { start: number; end: number; coverage: number; missing: string[] }

const SMALL = new Set(['a', 'an', 'the', 'of', 'and', 'or', 'in', 'on', 'for', 'to', 'with', 'by', 'from', 'at', 'as', 'is', 'are', 'vs', 'versus']);
/** British and American spelling, and plurals, are the same word. */
const spelling = (w: string): string => w.replace(/ise(d|s|r)?$|yse(d|s)?$/, (m) => m.replace('s', 'z')).replace(/isation/, 'ization').replace(/ising$/, 'izing').replace(/aem/g, 'em').replace(/aed/g, 'ed').replace(/oed/g, 'ed').replace(/our(s|al)?$/, 'or$1').replace(/(?<=[a-z]{3})s$/, '');
const contentWords = (s: string): string[] => normalize(s).split(' ').map(spelling).filter((w) => w && !SMALL.has(w));

/** Find where a record's title sits inside the written reference. A word written in two parts, or two words written as one, counts as written. */
function locateTitle(raw: string, title: string): Span | null {
  const words = [...raw.matchAll(/[\p{L}\p{N}]+(?:['’][\p{L}]+)?/gu)].map((m) => ({ w: spelling(squash(m[0])), at: m.index, end: m.index + m[0].length })).filter((x) => x.w);
  const t = normalize(title).split(' ').filter(Boolean).map(spelling);
  if (!t.length) return null;
  const width = (j: number, k: number): number => (words[j]!.w === t[k] ? 1 : j + 1 < words.length && words[j]!.w + words[j + 1]!.w === t[k] ? 2 : 0);
  const joins = (j: number, k: number): boolean => k + 1 < t.length && words[j]!.w === t[k]! + t[k + 1]!;
  let best: Span | null = null;
  for (let s = 0; s < words.length; s++) {
    if (!width(s, 0) && !joins(s, 0) && words[s]!.w !== t[1]) continue;
    let i = s;
    let hit = 0;
    let last = s;
    const missing: string[] = [];
    for (let k = 0; k < t.length && i < words.length; k++) {
      let j = i;
      while (j < words.length && j < i + 4 && !width(j, k) && !joins(j, k)) j++;
      const n = j < words.length ? width(j, k) : 0;
      if (n) { hit++; last = j + n - 1; i = j + n; } else if (j < words.length && joins(j, k)) { hit += 2; last = j; i = j + 1; k++; } else missing.push(t[k]!);
    }
    const coverage = hit / Math.max(t.length, last - s + 1);
    if (!best || coverage > best.coverage) best = { start: words[s]!.at, end: words[last]!.end, coverage, missing };
  }
  return best;
}

function titleMatches(raw: string, title: string): Span | null {
  const full = locateTitle(raw, title);
  if (full && full.coverage >= 0.8 && full.missing.every((w) => SMALL.has(w)) && inserted(raw, full, title) && !/^\s+(?!https?:|doi\b)[a-z]/.test(raw.slice(full.end))) return full;
  const main = title.split(/[:：?？.]\s/)[0]!;
  if (main !== title && normalize(main).split(' ').length >= 4) {
    const short = locateTitle(raw, main);
    if (short && short.coverage >= 0.99) {
      const after = raw.slice(short.end).match(/^\s*([:：.?？])\s*([^.]{12,})/);
      const rest = contentWords(title.slice(main.length));
      const written = after ? contentWords(after[2]!) : [];
      const journalNext = after && /[.?？]/.test(after[1]!) && !written.some((w) => rest.includes(w));
      if (!after || journalNext || written.slice(0, rest.length).every((w, i) => w === rest[i])) return short;
    }
  }
  return openingOf(raw, title);
}

/** No content word was added inside the title. */
function inserted(raw: string, span: Span, title: string): boolean {
  const own = new Set(normalize(title).split(' ').map(spelling));
  return normalize(raw.slice(span.start, span.end)).split(' ').map(spelling).every((w) => own.has(w) || SMALL.has(w) || [...own].some((o) => o.includes(w) || w.includes(o)));
}

/** A long title written only up to a natural stop. At least six words, exact, and what follows up to the next full stop does not go on with the title's other words. */
function openingOf(raw: string, title: string): Span | null {
  const t = normalize(title).split(' ');
  for (let n = t.length - 1; n >= Math.max(6, Math.ceil(t.length * 0.4)); n--) {
    const part = locateTitle(raw, t.slice(0, n).join(' '));
    if (!part || part.coverage < 0.99) continue;
    const next = raw.slice(part.end);
    const rest = new Set(contentWords(t.slice(n).join(' ')));
    const continued = contentWords(next.split(/[.．。?？!](?:\s|$)/)[0]!).some((w) => rest.has(w));
    return /^\s*(?:[.．。,、:：;?!…)"”」』*_〔[（(]|$|[-—]\s)/.test(next) && !continued ? part : null;
  }
  return null;
}

/** Whether the text names a paper at all. Prose and tables often give only an identifier. */
function writesTitle(raw: string): boolean {
  return raw
    .replace(/https?:\S+/g, ' ')
    .replace(new RegExp(DOI.source, 'g'), ' ')
    .split(/[.?!;|"“”「」『』（）()*_`]|[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}、。]+/u)
    .some((part) => {
      const words = part.trim().split(/\s+/).filter((w) => /[A-Za-z]/.test(w));
      const initials = words.filter((w) => /^[A-Z]{1,3},?$/.test(w)).length;
      return initials < 2 && words.length >= 5 && words.filter((w) => /^[a-z]/.test(w)).length >= 2;
    });
}

/** Whether the text writes most of a title's content words, which marks a short title that writesTitle does not see. */
function writesMostOf(raw: string, title: string): boolean {
  const written = new Set(contentWords(raw));
  const words = contentWords(title);
  const hits = words.filter((w) => written.has(w)).length;
  return hits >= 2 && hits * 2 > words.length;
}

const CORPORATE = /\b(?:Committee|Subcommittee|Group|Society|Academy|Association|Collaborat\w+|Consortium|Initiative|Network|Organi[sz]ation|Council|Institute|College|Section|Centers?|Panel|Investigators|Registry|Project|Foundation|Guidelines?|Report|Statement|Task|Force|Team|Board|Department|Ministry|Federation|League|Union|Nations|Agency)\b|\/|^[A-Z]{2,}(?:[\s-]|$)/;
const CORPORATE_PHRASE = /(?:(?:\p{Lu}[\p{L}-]*|and|of|for|the)\s+)*\b(?:Centers? for|Committee|Subcommittee|Council|Section|Society|Academy|Association|Task Force|Working Group|Study Group|Collaborat\w+|Consortium)\b[^;.,]*(?:,\s*\p{Lu}[\p{L}‐-]*(?:\s\p{Lu}[\p{L}‐-]*)*(?=\s*[.(]))?/gu;

/** Surnames as written before the title, or after an explicit author label. The last `tail` follow an APA ellipsis and end the author list. */
function writtenAuthors(raw: string, title: Span | null): { names: string[]; tail: number; leading: boolean } {
  const label = raw.match(/(?:著者|Authors?)[名]?\s*[:：]\s*([^•\n。]{3,300}?)(?=(?:•|\n|。|所属|掲載|雑誌|出版|DOI|$))/i)?.[1];
  const source = label ?? (title ? raw.slice(0, title.start) : raw.match(/^[^.]{3,300}\./)?.[0] ?? '');
  if (!label && /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u.test(source)) return { names: [], tail: 0, leading: false };
  const read = (list: string): string[] => list
    .replace(/\bet\s+al\b[^]*$/i, ' ')
    .split(/,|;|&|、|／|\band\b/)
    .map((p) => p.replace(/\bet\s+al\b\.?|ほか|他$|\([^)]*\)/gi, ' ').split(/\s+/).filter((w) => w && !/^(?:[A-Z]{1,4}|[A-Z](?:\.?[-‐][A-Z]|\.[A-Z])*\.?|(?:[A-Z]\.)+|Jr\.?|Sr\.?|II+|\d+\w*)[.]?$/.test(w)).join(' ').replace(/[.:\s-]+$/, '').trim())
    .filter((p) => /^\p{Lu}|^(?:de|van|von|der|den|la|le|el|al|di|da|dos|ten|te)\s/iu.test(p) && p.length > 1 && p.split(/\s+/).length < 5 && !CORPORATE.test(p));
  const [head = '', omitted = ''] = source
    .replace(/["“”「『*_]/g, ' ')
    .replace(/PubMed|PMID[:：]?\s*\d+|—/gi, ' ')
    .replace(CORPORATE_PHRASE, ' ')
    .replace(/（[^）]*）/g, ' ')
    .split(/,\s*(?:…|\.\s?\.\s?\.)/);
  const tail = read(omitted);
  return { names: [...read(head), ...tail], tail: tail.length, leading: !/最終|責任/.test(source) };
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

const journalWords = (name: string): string[] => normalize(name.replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')).split(' ').filter((w) => w && (w === 'a' || !SMALL.has(w)));

/** Each written word is the name's word or a shortening of it, the initials of several of its words, or several of its words written as one. */
function aligns(written: string[], name: string[], i = 0, j = 0): boolean {
  if (i === written.length || j === name.length) return i === written.length && j === name.length;
  if (name[j]!.startsWith(written[i]!) && aligns(written, name, i + 1, j + 1)) return true;
  for (let k = 2; j + k <= name.length; k++) {
    const words = name.slice(j, j + k);
    if ((written[i] === words.map((w) => w[0]).join('') || written[i] === words.join('')) && aligns(written, name, i + 1, j + k)) return true;
  }
  return false;
}

const titled = (name: string): string[] => [name, name.split(/\s*:\s+/)[0]!];

/** Whether the text names this journal: its full name, an abbreviation of each word, or its initials. */
export function namesJournal(text: string, name: string): boolean {
  return titled(text).some((t) => titled(name).some((n) => aligns(journalWords(t), journalWords(n))));
}

/** The journal as written: what follows the title up to the first number, the year or the volume in every style. */
function writtenJournal(raw: string, title: Span): string | null {
  const rest = raw.slice(title.end);
  const end = rest.search(/(?<![\p{L}\p{N}])\d/u);
  const text = end < 0 ? '' : rest.slice(0, end).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N})\]]+$/gu, '');
  return /\p{L}/u.test(text) ? text : null;
}

/** Everything that differs between a written reference and the registry record. */
export function compare(raw: string, rec: PaperRecord): string[] {
  const problems: string[] = [];
  const title = titleMatches(raw, rec.title);
  const { names, tail, leading } = writtenAuthors(raw, title);
  const locator = locate(raw);
  const people = rec.authors.filter((a) => !CORPORATE.test(a));
  if (!title) {
    const lead = people[0] ? surname(people[0]) : '';
    const cited = [...raw.matchAll(/(\p{Lu}[\p{L}'’-]+)(?:\s+[A-Z]{1,3})?\s*(?:et al|ら|ほか|&|and\b|,)/gu)].some((m) => squash(m[1]!) === lead);
    const named = cited || names.some((n) => people.some((x) => sameSurname(n, x))) || (lead.length > 3 && normalize(raw).split(' ').includes(lead));
    if (writesTitle(raw) || writesMostOf(raw, rec.title)) problems.push('title');
    else if (!named) problems.push('no title or author written');
  }
  if (title && names.length && people.length) {
    const unknown = names.filter((n) => !people.some((a) => sameSurname(n, a)));
    if (unknown.length) problems.push(`authors: ${unknown.join(', ')}`);
    else if (!sameSurname(names[0]!, people[0]!)) problems.push(`first author: ${names[0]}`);
    else if (leading && names.some((n, i) => { const a = i < names.length - tail ? people[i] : people.at(i - names.length); return a && !sameSurname(n, a); })) problems.push(`author order: ${names.join(', ')}`);
  }
  const journal = title && writtenJournal(raw, title);
  if (journal && rec.journals?.length && !rec.journals.some((name) => namesJournal(journal, name))) problems.push(`journal: ${journal}`);
  const years = [...raw.replace(new RegExp(DOI.source, 'g'), ' ').matchAll(/(?<!\d)((?:19|20)\d{2})(?!\d)/g)].map((m) => Number(m[1]));
  if (locator) {
    const { year: y, volume: vol, page } = locator;
    const issue = locator.issue?.replace(/^No\.?\s*(?:RR-|SS-)?/i, '');
    if (rec.years.length && !rec.years.includes(Number(y))) problems.push(`year: ${y}`);
    const recVolume = rec.volume?.replace(/\s*(?:Suppl|Pt|Spec).*$/i, '');
    const cochrane = /^cd\d/i.test(page!) && vol === rec.issue;
    if (recVolume && vol && vol !== recVolume && !cochrane) problems.push(`volume: ${vol}`);
    if (rec.issue && issue && !/suppl|pt/i.test(issue + rec.issue) && squash(issue) !== squash(rec.issue) && !squash(rec.issue).startsWith(squash(issue)) && !squash(issue).startsWith(squash(rec.issue))) problems.push(`issue: ${issue}`);
    if (rec.firstPage && squash(page!) !== squash(rec.firstPage) && squash(page!) !== squash(rec.firstPage).replace(/(?<=\d)[a-z]$/, '')) problems.push(`page: ${page}`);
  } else if (title && years.length && rec.years.length && !years.some((y) => rec.years.includes(y))) {
    problems.push(`year: ${years.join('/')}`);
  }
  const doi = raw.match(DOI)?.[0];
  const pmid = raw.match(PMID)?.[1];
  if (doi && rec.doi && cleanDoi(doi) !== rec.doi.toLowerCase()) problems.push(`doi: ${cleanDoi(doi)}`);
  if (pmid && rec.pmid && pmid !== rec.pmid) problems.push(`pmid: ${pmid}`);
  const placed = locator && rec.years.length && (rec.firstPage || (rec.volume && locator.volume));
  const identified = (doi && rec.doi) || (pmid && rec.pmid);
  if (!title && !placed && !identified && !problems.length) problems.push('only the author matches');
  if (title && names.length && !people.length && !placed && !identified && !problems.length) problems.push('the record has no author or page to compare');
  return problems;
}

export function formatRecord(r: PaperRecord): string {
  const authors = r.authors.length > 3 ? `${r.authors.slice(0, 3).join(', ')}, et al` : r.authors.join(', ');
  const place = [r.years[0], r.volume && `;${r.volume}`, r.volume && r.issue && `(${r.issue})`, r.volume && r.firstPage && `:${r.firstPage}`].filter(Boolean).join('');
  return `${authors}. ${r.title.replace(/\.$/, '')}. ${r.journals?.[0] ?? ''}. ${place}.${r.doi ? ` doi:${r.doi}` : ''}${r.pmid ? ` PMID ${r.pmid}` : ''}`;
}

export interface Lookup {
  byPmid(pmid: string): Promise<PaperRecord | null>;
  byDoi(doi: string): Promise<PaperRecord | null>;
  search(raw: string, locator: { year: string; volume?: string; page: string } | null): Promise<PaperRecord[]>;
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
  const samePaper = (a: PaperRecord, b: PaperRecord): boolean => Boolean((a.doi && a.doi === b.doi) || (a.pmid && a.pmid === b.pmid));
  const filled = (r: PaperRecord): PaperRecord => found.filter((s) => s !== r && samePaper(r, s)).reduce((m, s) => ({
    ...m,
    authors: m.authors.length ? m.authors : s.authors,
    years: m.years.length ? m.years : s.years,
    volume: m.volume ?? s.volume,
    issue: m.issue ?? s.issue,
    firstPage: m.firstPage ?? s.firstPage,
    doi: m.doi ?? s.doi,
    pmid: m.pmid ?? s.pmid,
    retracted: m.retracted ?? s.retracted,
  }), r);
  const settled = (): Verdict | null => {
    for (const r of found.map(filled)) {
      if (compare(ref.raw, r).length || problems.length) continue;
      return r.retracted ? { status: 'retracted', problems: ['retracted'], correct: formatRecord(r), id: r.id } : { status: 'verified', id: r.id };
    }
    return null;
  };
  const first = settled();
  if (first) return first;
  found.push(...(await lookup.search(ref.raw, locate(ref.raw))));
  const second = settled();
  if (second) return second;
  const near = found
    .map(filled)
    .map((r) => ({ r, d: compare(ref.raw, r), t: titleMatches(ref.raw, r.title) }))
    .filter((x) => x.t)
    .sort((a, b) => a.d.length - b.d.length)[0];
  const place = locate(ref.raw);
  const lead = writtenAuthors(ref.raw, null).names[0];
  const offTitle = !near && place?.volume && lead ? found.map(filled).find((r) => r.volume === place.volume && r.years.includes(Number(place.year)) && r.authors[0] && sameSurname(lead, r.authors[0]) && compare(ref.raw, r).every((d) => d === 'title')) : undefined;
  if (offTitle) return { status: 'mismatch', problems: [...problems, 'title'], correct: formatRecord(offTitle), id: offTitle.id };
  const opened = [byPmid, byDoi].map((x) => x && filled(x)).find((x) => x && !compare(ref.raw, x).some((d) => /^(?:authors|first author|volume|page|year|no title)/.test(d)) && normalize(ref.raw).split(' ').includes(surname(x.authors[0] ?? '-')));
  if (!near && opened) return { status: 'mismatch', problems: [...problems, ...compare(ref.raw, opened)], correct: formatRecord(opened), id: opened.id };
  const sameFirstAuthor = near && !near.d.some((d) => d.startsWith('first author')) && (near.d.length < 2 || !near.d.some((d) => d.startsWith('authors')));
  if (near && (sameFirstAuthor || near.d.length <= 2)) return { status: 'mismatch', problems: [...problems, ...near.d], correct: formatRecord(near.r), id: near.r.id };
  if ((byPmid ?? byDoi) && !problems.length && !writesTitle(ref.raw)) return { status: 'needs-person', problems: [`only an identifier is written. It opens: ${(byPmid ?? byDoi)!.title}`] };
  const japanese = ref.raw.match(/[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/gu)?.length ?? 0;
  if (!ref.doi && !ref.pmid && japanese > ref.raw.length * 0.3 && !writesTitle(ref.raw)) return { status: 'needs-person', problems: ['Japanese literature is often outside PubMed and CrossRef, so a person must open the source'] };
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
  return files.flatMap(({ file, text }) => extractReferences(text).filter((ref) => !ledger[ref.key] || (ledger[ref.key]!.status === 'legacy' && ref.kind === 'article')).map((ref) => ({ file, ref })));
}
