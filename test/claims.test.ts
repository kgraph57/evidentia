import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pairClaims, type SourceLookup } from '../src/claims.ts';
import { extractReferences, type Ledger } from '../src/gate.ts';
import { createLookup } from '../src/lookup.ts';
import { RegistryUnavailableError } from '../src/registries.ts';

const HOSTS = { pubmed: 'eutils.ncbi.nlm.nih.gov', europepmc: 'www.ebi.ac.uk', openalex: 'api.openalex.org', crossref: 'api.crossref.org' } as const;
type Host = keyof typeof HOSTS;

function registry(replies: Partial<Record<Host, string | number>>) {
  const asked: string[] = [];
  const fetchImpl = (async (input: string | URL | Request) => {
    const host = new URL(String(input)).host;
    const name = (Object.keys(HOSTS) as Host[]).find((k) => HOSTS[k] === host);
    asked.push(name ?? host);
    const reply = (name && replies[name]) ?? 404;
    return typeof reply === 'number' ? new Response('{}', { status: reply }) : new Response(reply);
  }) as typeof fetch;
  return { lookup: createLookup(fetchImpl, 0), asked };
}

const murata = readFileSync(new URL('../../test/fixtures/pubmed-30297499.xml', import.meta.url), 'utf8');
const noAbstract = '<PubmedArticleSet><PubmedArticle><MedlineCitation><PMID Version="1">23702315</PMID></MedlineCitation></PubmedArticle></PubmedArticleSet>';
const epmc = (abstractText: string) => JSON.stringify({ resultList: { result: [{ id: '23702315', source: 'MED', pmid: '23702315', doi: '10.1016/j.ejpn.2013.04.008', abstractText }] } });

test('PubMed gives the abstract with its section labels, without tags, and with entities decoded', async () => {
  const { lookup, asked } = registry({ pubmed: murata });
  const a = await lookup.abstract('pmid:30297499');
  assert.equal(a?.source, 'pubmed');
  assert.equal(a?.url, 'https://pubmed.ncbi.nlm.nih.gov/30297499/');
  assert.match(a!.text, /^OBJECTIVES: To confirm the safety/);
  assert.match(a!.text, /\nRESULTS: We evaluated 423 patients/);
  assert.match(a!.text, /\(23\.5%; P < \.001\)/);
  assert.match(a!.text, />38\.0°C/);
  assert.doesNotMatch(a!.text, /Copyright/);
  assert.deepEqual(asked, ['pubmed']);
});

test('Europe PMC is asked when PubMed has no abstract', async () => {
  const { lookup, asked } = registry({ pubmed: noAbstract, europepmc: epmc('<h4>Results</h4>Seventy-nine patients (22.7%) had a recurrence.') });
  const a = await lookup.abstract('pmid:23702315');
  assert.deepEqual(a, { id: 'MED/23702315', text: 'Results\nSeventy-nine patients (22.7%) had a recurrence.', url: 'https://europepmc.org/article/MED/23702315', source: 'europepmc' });
  assert.deepEqual(asked, ['pubmed', 'europepmc']);
});

test('OpenAlex comes third, and its inverted index is read back in word order', async () => {
  const index = { were: [1, 4], Antipyretics: [0], ineffective: [2], and: [3], harmless: [5] };
  const { lookup, asked } = registry({ pubmed: noAbstract, europepmc: epmc(''), openalex: JSON.stringify({ id: 'https://openalex.org/W2082475133', abstract_inverted_index: index }) });
  const a = await lookup.abstract('pmid:23702315');
  assert.equal(a?.source, 'openalex');
  assert.equal(a?.text, 'Antipyretics were ineffective and were harmless');
  assert.equal(a?.url, 'https://openalex.org/W2082475133');
  assert.deepEqual(asked, ['pubmed', 'europepmc', 'openalex']);
});

test('Crossref comes last, only for a DOI, and its JATS tags are removed', async () => {
  const jats = '<jats:title>Abstract</jats:title><jats:sec><jats:title>RESULTS:</jats:title><jats:p>Recurrence was <jats:italic>not</jats:italic> reduced.</jats:p></jats:sec>';
  const { lookup, asked } = registry({ openalex: JSON.stringify({ id: 'https://openalex.org/W1', abstract_inverted_index: null }), crossref: JSON.stringify({ message: { DOI: '10.1542/peds.2018-1009', abstract: jats } }) });
  const a = await lookup.abstract('doi:10.1542/peds.2018-1009');
  assert.deepEqual(a, { id: 'doi:10.1542/peds.2018-1009', text: 'RESULTS:\nRecurrence was not reduced.', url: 'https://doi.org/10.1542/peds.2018-1009', source: 'crossref' });
  assert.deepEqual(asked, ['europepmc', 'openalex', 'crossref']);
});

test('a source that is down does not stop a later source, but is reported when no source has the abstract', async () => {
  const later = registry({ europepmc: 503, openalex: JSON.stringify({ id: 'https://openalex.org/W1', abstract_inverted_index: { Found: [0] } }) });
  assert.equal((await later.lookup.abstract('doi:10.1/x'))?.source, 'openalex');

  const none = registry({ europepmc: 503 });
  await assert.rejects(none.lookup.abstract('doi:10.1/x'), RegistryUnavailableError);
  assert.equal(none.asked.filter((h) => h === 'europepmc').length, 6);
  assert.deepEqual(none.asked.slice(-2), ['openalex', 'crossref']);

  const answered = registry({});
  assert.equal(await answered.lookup.abstract('doi:10.1/x'), null);
});

const ROSENBLOOM = 'Rosenbloom E, Finkelstein Y, Adams-Webber T, Kozer E. Do antipyretics prevent the recurrence of febrile seizures in children? A systematic review of randomized controlled trials and meta-analysis. Eur J Paediatr Neurol. 2013;17(6):585-8.';
const MURATA = 'Murata S, Okasora K, Tanabe T, et al. Acetaminophen and Febrile Seizure Recurrences During the Same Fever Episode. Pediatrics. 2018;142(5):e20181009.';
const BISGAARD = 'Bisgaard H, Zielen S, Garcia-Garcia ML, et al. Montelukast reduces asthma exacerbations in 2- to 5-year-old children with intermittent asthma. Am J Respir Crit Care Med. 2005;171(4):315-322.';
const INVENTED = 'Tanaka H, Morishita K, Endo R. Early antipyretic use and hospitalization in febrile children: a nationwide cohort study. J Pediatr Infect Dis Jpn. 2021;33(4):211-9. doi:10.1016/j.jpidj.2021.03.017';

const verifiedAs = (text: string, ...records: string[]): Ledger =>
  Object.fromEntries(extractReferences(text).map((r, i) => [r.key, { status: 'verified' as const, source: records[i]!, date: '2026-12-15' }]));
const withMurata = (text: string) => pairClaims([{ file: 'a.md', text }], { ledger: verifiedAs(text, 'pmid:30297499'), lookup: registry({ pubmed: murata }).lookup });

test('control: 423, 9.1% and 23.5% are all in the real abstract of PMID 30297499', async () => {
  const sentence = '熱性けいれんで受診した子423人のうち、同じ発熱のあいだにもう一度けいれんした子は、坐薬の組で9.1%、使わない組で23.5%でした[1]。';
  const [pair] = await withMurata(`${sentence}\n\n## 文献\n\n1. ${MURATA}`);
  assert.equal(pair!.status, 'paired');
  assert.equal(pair!.record, 'pmid:30297499');
  assert.deepEqual(pair!.sentences, [sentence]);
  assert.deepEqual(pair!.numbersNotInAbstract, []);
});

test('the screen lists numbers the abstract lacks, reads full-width and spaced numbers, and skips the paper\'s own year', async () => {
  const [pair] = await withMurata(`2018年の研究では、2010年から生後3か月以上の子を見ると、坐薬の組で４．５ ％、使わない組で２３．５％でした[1]。\n\n## 文献\n\n1. ${MURATA}`);
  assert.deepEqual(pair!.numbersNotInAbstract, [{ sentence: 0, value: '2010' }, { sentence: 0, value: '3' }, { sentence: 0, value: '4.5%' }]);
});

test('numbered markers [1], [1,2] and [1-3] pair each sentence with every reference it names', async () => {
  const text = `熱は体の防御反応です[1]。解熱薬は再発を減らしませんでした[1,2]。三つの研究が同じ結果でした[1-3]。

Fever is common. Antipyretics did not prevent recurrence.[2] They are given for comfort [3].

## References

1. ${ROSENBLOOM}
2. ${MURATA}
3. ${BISGAARD}`;
  const pairs = await pairClaims([{ file: 'a.md', text }], { ledger: verifiedAs(text, 'pmid:23702315', 'pmid:30297499', 'pmid:15542792'), lookup: registry({ pubmed: murata }).lookup });
  assert.deepEqual(pairs.map((p) => p.sentences), [
    ['熱は体の防御反応です[1]。', '解熱薬は再発を減らしませんでした[1,2]。', '三つの研究が同じ結果でした[1-3]。'],
    ['解熱薬は再発を減らしませんでした[1,2]。', '三つの研究が同じ結果でした[1-3]。', 'Antipyretics did not prevent recurrence.[2]'],
    ['三つの研究が同じ結果でした[1-3]。', 'They are given for comfort [3].'],
  ]);
});

test('Markdown footnotes pair with their definitions', async () => {
  const text = `Antipyretics did not prevent recurrence[^1]. 解熱薬は同じ発熱での再発を減らしました。[^2]\n\n[^1]: ${ROSENBLOOM}\n[^2]: ${MURATA}`;
  const pairs = await pairClaims([{ file: 'a.md', text }], { ledger: verifiedAs(text, 'pmid:23702315', 'pmid:30297499'), lookup: registry({ pubmed: murata }).lookup });
  assert.deepEqual(pairs.map((p) => p.sentences), [['Antipyretics did not prevent recurrence[^1].'], ['解熱薬は同じ発熱での再発を減らしました。[^2]']]);
});

test('a document without markers still gets the abstract, with no sentence guessed', async () => {
  const [pair] = await withMurata(`坐薬の組で9.1%でした。\n\n## 参考文献\n\n- ${MURATA}`);
  assert.equal(pair!.status, 'paired');
  assert.deepEqual(pair!.sentences, []);
  assert.equal(pair!.abstract?.source, 'pubmed');
});

test('a reference that is not verified keeps its sentence but gets no abstract and no request', async () => {
  const text = `入院が3割少なくなりました[1]。\n\n## 文献\n\n1. ${INVENTED}`;
  const offline = registry({ pubmed: murata });
  const [byLedger] = await pairClaims([{ file: 'a.md', text }], { ledger: {}, lookup: offline.lookup });
  assert.deepEqual([byLedger!.status, byLedger!.abstract, byLedger!.sentences], ['not-verified', undefined, ['入院が3割少なくなりました[1]。']]);
  assert.deepEqual(offline.asked, []);

  const nothing: SourceLookup = { byPmid: async () => null, byDoi: async () => null, search: async () => [], abstract: async () => assert.fail('an unverified reference must not be paired') };
  const [live] = await pairClaims([{ file: 'a.md', text }], { lookup: nothing });
  assert.equal(live!.status, 'not-verified');

  const down: SourceLookup = { ...nothing, byDoi: async () => { throw new RegistryUnavailableError('doi.org: 503'); } };
  const [unanswered] = await pairClaims([{ file: 'a.md', text }], { lookup: down });
  assert.equal(unanswered!.status, 'unavailable');
});

test('a book or guideline has no registry record, and carries the source a person confirmed', async () => {
  const text = '3か月未満の発熱は受診します[1]。\n\n## 文献\n\n1. 日本小児科学会. 小児科診療ガイドライン 第2版. 東京: 診断と治療社; 2023.';
  const [reference] = extractReferences(text);
  assert.equal(reference!.kind, 'other');
  const { lookup, asked } = registry({ pubmed: murata });
  const confirmed: Ledger = { [reference!.key]: { status: 'confirmed', source: 'https://example.org/guideline', date: '2026-12-15', by: 'editor' } };
  const [pair] = await pairClaims([{ file: 'a.md', text }], { ledger: confirmed, lookup });
  assert.deepEqual([pair!.status, pair!.record, pair!.sentences], ['not-indexed', 'https://example.org/guideline', ['3か月未満の発熱は受診します[1]。']]);
  const [unconfirmed] = await pairClaims([{ file: 'a.md', text }], { ledger: {}, lookup });
  assert.deepEqual([unconfirmed!.status, unconfirmed!.record], ['not-indexed', undefined]);
  assert.deepEqual(asked, []);
});

test('front matter is not read as sentences', async () => {
  const text = `---\ntitle: 熱\nkeyPoints:\n  - "再発は9.1%でした [1]"\nqaCount: 5\n---\n\n本文です[1]。\n\n## 文献\n\n1. ${INVENTED}`;
  const [pair] = await pairClaims([{ file: 'a.mdx', text }], { ledger: {}, lookup: registry({}).lookup });
  assert.deepEqual(pair!.sentences, ['本文です[1]。']);
});

test('two markers side by side cite both references, and neither is read as a number', async () => {
  const text = `再発は9.1%でした[1][2]。\n\n## 文献\n\n1. ${MURATA}\n2. ${INVENTED}`;
  const pairs = await pairClaims([{ file: 'a.md', text }], { ledger: {}, lookup: registry({}).lookup });
  assert.deepEqual(pairs.map((p) => p.sentences), [['再発は9.1%でした[1][2]。'], ['再発は9.1%でした[1][2]。']]);
});
