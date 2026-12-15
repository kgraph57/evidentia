import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLookup } from '../src/lookup.ts';

async function titleQueries(raw: string): Promise<string[]> {
  const terms: string[] = [];
  const fetchImpl = (async (input: string | URL | Request) => {
    const url = new URL(String(input));
    const term = url.searchParams.get('term');
    if (term) terms.push(term);
    return new Response(JSON.stringify(term ? { esearchresult: { idlist: [] } } : { message: { items: [] } }));
  }) as typeof fetch;
  await createLookup(fetchImpl, 0).search(raw, null);
  return terms;
}

test('a title search leaves out the words PubMed does not index', async () => {
  const [first] = await titleQueries('Valenca AM, De Moraes TM. Relationship between homicide and mental disorders. Braz J Psychiatry. 2006;28(2):62–68.');
  assert.equal(first, 'relationship[ti] AND homicide[ti] AND mental[ti] AND disorders[ti]');
});

test('a title search starts after a year in parentheses, not at the authors', async () => {
  const [first] = await titleQueries('Shah NS, Yates JD (1978) Placental transfer and tissue distribution of dextro-amphetamine in the mouse. Arch Int Pharmacodyn Ther 233(2):200–208');
  assert.equal(first, 'placental[ti] AND transfer[ti] AND tissue[ti] AND distribution[ti] AND dextro[ti] AND amphetamine[ti] AND mouse[ti]');
  const [apa] = await titleQueries('Lakbala, P. (2016). Barriers in implementing E‐learning in Hormozgan University of Medical Sciences. Global Journal of Health Science, 8(7), 83.');
  assert.match(apa!, /^barriers\[ti\] AND implementing\[ti\]/);
});
