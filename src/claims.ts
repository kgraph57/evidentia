import { DOI, extractReferences, verifyReference, type Ledger, type Lookup, type Reference } from './gate.ts';
import { createLookup } from './lookup.ts';
import { RegistryUnavailableError } from './registries.ts';

export interface Abstract { id: string; text: string; source: 'pubmed' | 'europepmc' | 'openalex' | 'crossref'; url: string }

export interface SourceLookup extends Lookup {
  /** The abstract of a registry record such as `pmid:23702315` or `doi:10.1542/peds.2018-1009`, from the first source that has one. Throws RegistryUnavailableError when a source did not answer and no other had one. */
  abstract(record: string): Promise<Abstract | null>;
}

export interface ClaimPair {
  file: string;
  reference: Reference;
  status: 'paired' | 'not-verified' | 'not-indexed' | 'no-abstract' | 'unavailable';
  record?: string;
  sentences: string[];
  abstract?: Abstract;
  numbersNotInAbstract: Array<{ sentence: number; value: string }>;
}

const MARKER = String.raw`(?<![^\d]\])\[(?:\^[\w-]+|\d{1,3}(?:\s*[,，、–-]\s*\d{1,3})*)\](?!:)`;
const SENTENCE = new RegExp(String.raw`(?:[^。！？.!?]|[.!?](?![\s[]|$))+(?:[。！？]+|[.!?]+(?=[\s[]|$))?(?:\s?${MARKER})*`, 'g');
const BLOCK_START = /^\s*(?:#{1,6}\s|[-*+>]\s|\||\d{1,3}[.)]\s|\[\^?[\w-]+\]:?)/;

function citedLabels(marker: string): string[] {
  const inner = marker.slice(1, -1);
  if (inner.startsWith('^')) return [inner];
  return inner.split(/[,，、]/).flatMap((part) => {
    const [from, to] = part.split(/[–-]/).map(Number);
    return to === undefined ? [String(from)] : Array.from({ length: Math.max(0, to - from! + 1) }, (_, i) => String(from! + i));
  });
}

function labelOf(text: string, ref: Reference): string | undefined {
  const footnote = ref.raw.match(/^\[(\^[\w-]+)\]:/)?.[1];
  if (footnote) return footnote;
  const at = text.indexOf(ref.raw);
  if (at < 0) return undefined;
  const before = text.slice(text.lastIndexOf('\n', at) + 1, at);
  return before.match(/(?:^\s*(\d{1,3})[.)]|\[(\d{1,3})\]|【(\d{1,3})】)\s*$/)?.slice(1).find(Boolean);
}

function paragraphs(text: string): string[] {
  const out: string[] = [];
  let fence = false;
  for (const line of text.replace(/^---\n[\s\S]*?\n---\n/, '').split('\n')) {
    if (/^\s*```/.test(line)) {
      fence = !fence;
      out.push('');
    } else if (fence || !line.trim()) out.push('');
    else if (BLOCK_START.test(line) || !out.length) out.push(line.trim());
    else out[out.length - 1] += ` ${line.trim()}`;
  }
  return out.map((p) => p.trim()).filter(Boolean);
}

function citingSentences(text: string, references: Reference[]): string[][] {
  const labels = references.map((r) => labelOf(text, r));
  const out = references.map((): string[] => []);
  for (const paragraph of paragraphs(text)) {
    if (references.some((r) => paragraph.includes(r.raw.slice(0, 40)))) continue;
    for (const [match] of paragraph.matchAll(SENTENCE)) {
      const sentence = match.trim();
      const cited = new Set([...sentence.matchAll(new RegExp(MARKER, 'g'))].flatMap(([m]) => citedLabels(m)));
      labels.forEach((label, i) => label && cited.has(label) && !out[i]!.includes(sentence) && out[i]!.push(sentence));
    }
  }
  return out;
}

function numbers(text: string): Array<{ n: string; value: string }> {
  const plain = text.normalize('NFKC').replace(new RegExp(MARKER, 'g'), ' ').replace(/(\d),(?=\d{3}(?!\d))/g, '$1');
  return [...plain.matchAll(/(?<![\d.])(\d*\.?\d+)(\s*%)?/g)].map(([, digits, percent]) => {
    const n = String(Number(digits));
    return { n, value: percent ? `${n}%` : n };
  });
}

function notInAbstract(sentences: string[], abstract: string, ref: Reference): ClaimPair['numbersNotInAbstract'] {
  const known = new Set(numbers(abstract).map((x) => x.n));
  const ownYears = new Set(ref.raw.replace(new RegExp(DOI.source, 'g'), ' ').match(/(?<!\d)(?:19|20)\d{2}(?!\d)/g));
  return sentences.flatMap((sentence, i) => [...new Set(numbers(sentence).filter((x) => !known.has(x.n) && !ownYears.has(x.n)).map((x) => x.value))].map((value) => ({ sentence: i, value })));
}

type Source = Pick<ClaimPair, 'status' | 'record' | 'abstract'>;

async function sourceOf(ref: Reference, ledger: Ledger | undefined, lookup: SourceLookup): Promise<Source> {
  const entry = ledger?.[ref.key];
  if (ref.kind !== 'article' || entry?.status === 'confirmed') return { status: 'not-indexed', record: entry?.status === 'confirmed' ? entry.source : undefined };
  let record = entry?.status === 'verified' ? entry.source : undefined;
  try {
    if (!ledger) {
      const verdict = await verifyReference(ref, lookup);
      if (verdict.status === 'verified') record = verdict.id;
    }
    if (!record) return { status: 'not-verified' };
    const abstract = await lookup.abstract(record);
    return abstract ? { status: 'paired', record, abstract } : { status: 'no-abstract', record };
  } catch (err) {
    if (!(err instanceof RegistryUnavailableError)) throw err;
    return { status: 'unavailable', record };
  }
}

/**
 * Put each sentence that cites a reference beside the abstract of the reference's verified source, and list the
 * numbers in those sentences that the abstract does not contain. With a ledger, only its verified entries count and
 * nothing is verified live.
 */
export async function pairClaims(files: Array<{ file: string; text: string }>, options: { ledger?: Ledger; lookup?: SourceLookup } = {}): Promise<ClaimPair[]> {
  const lookup = options.lookup ?? createLookup();
  const sources = new Map<string, Promise<Source>>();
  return Promise.all(
    files.flatMap(({ file, text }) => {
      const references = extractReferences(text);
      const cited = citingSentences(text, references);
      return references.map(async (reference, i): Promise<ClaimPair> => {
        if (!sources.has(reference.key)) sources.set(reference.key, sourceOf(reference, options.ledger, lookup));
        const { status, record, abstract } = await sources.get(reference.key)!;
        const sentences = cited[i]!;
        return { file, reference, status, record, sentences, abstract, numbersNotInAbstract: abstract ? notInAbstract(sentences, abstract.text, reference) : [] };
      });
    }),
  );
}

const WITHOUT_ABSTRACT: Record<Exclude<ClaimPair['status'], 'paired'>, string> = {
  'not-verified': 'No abstract, because the reference is not verified. `evidentia gate` says why.',
  'not-indexed': 'No registry record: a book, a guideline, a web page, or a paper a person confirmed by hand. Open the source itself.',
  'no-abstract': 'PubMed, Europe PMC, OpenAlex and Crossref hold no abstract for this record. Open the full text.',
  unavailable: 'A registry did not answer. Run the command again.',
};

export function renderClaims(pairs: ClaimPair[]): string {
  const count = (status: ClaimPair['status']): number => pairs.filter((p) => p.status === status).length;
  const files = new Set(pairs.map((p) => p.file)).size;
  const head = `${pairs.length} references in ${files} ${files === 1 ? 'file' : 'files'}: ${count('paired')} paired with an abstract, ${count('no-abstract')} without an abstract, ${count('unavailable')} unavailable, ${count('not-verified')} not verified, ${count('not-indexed')} with no registry record
A number not in the abstract may still be in the full text.`;
  const blocks = pairs.map((p) => {
    const lines = [`── ${p.file} [${p.reference.key}] ${p.status}${p.record && p.status !== 'not-indexed' ? ` ${p.record}` : ''}`, `Reference: ${p.reference.raw.slice(0, 220)}`];
    if (!p.sentences.length) lines.push('No sentence cites it with a marker.');
    p.sentences.forEach((sentence, i) => {
      lines.push(`Sentence ${i + 1}: ${sentence}`);
      const missing = p.numbersNotInAbstract.filter((x) => x.sentence === i).map((x) => x.value);
      if (p.abstract) lines.push(`  Numbers not in the abstract: ${missing.length ? missing.join(', ') : 'none'}`);
    });
    if (p.status === 'not-indexed' && p.record) lines.push(`Confirmed source: ${p.record}`);
    lines.push(p.status === 'paired' ? `Abstract (${p.abstract!.source}, ${p.abstract!.url}):\n${p.abstract!.text.replace(/^/gm, '  ')}` : WITHOUT_ABSTRACT[p.status]);
    return lines.join('\n');
  });
  return `${[head, ...blocks].join('\n\n')}\n`;
}
