import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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
