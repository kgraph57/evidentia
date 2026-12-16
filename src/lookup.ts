import type { Abstract, SourceLookup } from './claims.ts';
import { compare, normalize, type PaperRecord } from './gate.ts';
import { RegistryUnavailableError } from './registries.ts';
import { USER_AGENT } from './version.ts';

const EUTILS = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils';
const MARKS: Record<string, string> = { uml: '\u0308', acute: '\u0301', grave: '\u0300', circ: '\u0302', tilde: '\u0303', cedil: '\u0327', ring: '\u030a', caron: '\u030c' };
const plain = (s: string): string =>
  s.replace(/<[^>]+>/g, '').replace(/&([A-Za-z])(uml|acute|grave|circ|tilde|cedil|ring|caron);/g, (_, c: string, m: string) => (c + MARKS[m]).normalize('NFC')).replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d))).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const lines = (markup: string): string =>
  markup.replace(/<(?:jats:)?title>\s*Abstract\s*<\/(?:jats:)?title>/i, '').split(/<\/?(?:jats:)?(?:p|sec|title)\b[^>]*>|<\/?h\d\b[^>]*>/).map(plain).filter(Boolean).join('\n');
const yearsIn = (...dates: Array<string | undefined>): number[] => [...new Set(dates.flatMap((d) => d?.match(/\b(?:19|20)\d{2}\b/g) ?? []).map(Number))];
const journalNames = (...names: unknown[]): string[] => [...new Set(names.flat().filter((n): n is string => typeof n === 'string').map(plain).filter(Boolean))];

/** PubMed drops these from a search, and a title query that names one finds nothing. https://pubmed.ncbi.nlm.nih.gov/help/#help-stopwords */
const UNINDEXED = new Set('about again almost also although always among another because been before being between both could does done during each either enough especially found from further have having here however into itself just made mainly make might most mostly must nearly neither obtained often overall perhaps quite rather really regarding seem seen several should show showed shown shows significantly since some such than that their theirs them then there therefore these they this those through thus upon various very were what when which while with within without would'.split(' '));
const YEAR_BREAK = '\u0001';

/** Crossref holds some family names in capitals, which the gate would read as an acronym. */
const personal = (family: string): string => (/^[\p{Lu}\s'’-]{2,}$/u.test(family) ? family.toLowerCase().replace(/(^|[\s'’-])\p{Ll}/gu, (c) => c.toUpperCase()) : family);

type Pace = <T>(fn: () => Promise<T>) => Promise<T>;

/** Space out request starts. NCBI allows 3 per second without a key. */
function paced(ms: number): Pace {
  let next = 0;
  return async (fn) => {
    const at = Math.max(Date.now(), next);
    next = at + ms;
    await new Promise((r) => setTimeout(r, at - Date.now()));
    return fn();
  };
}

interface Ids { pmid?: string; doi?: string }

interface AbstractSource {
  source: Abstract['source'];
  pace: Pace;
  xml?: boolean;
  url(ids: Ids): string | undefined;
  read(body: any, ids: Ids): Omit<Abstract, 'source'> | null;
}

export function createLookup(fetchImpl: typeof fetch = fetch, retryMs = 1500): SourceLookup {
  const ncbi = paced(400);
  const crossref = paced(120);
  const doiOrg = paced(60);
  const memory = new Map<string, Promise<unknown>>();

  async function get(url: string, pace: Pace, accept = 'application/json', parse: (body: string) => any = JSON.parse): Promise<any> {
    const key = `${accept} ${url}`;
    const known = memory.get(key);
    if (known) return known;
    const job = (async () => {
      let last = '';
      for (let attempt = 0; attempt < 6; attempt++) {
        try {
          const res = await pace(() => fetchImpl(url, { signal: AbortSignal.timeout(30_000), headers: { Accept: accept, 'User-Agent': USER_AGENT } }));
          if (res.status === 404) return null;
          const body = res.ok ? parse(await res.text()) : null;
          if (body && !/rate limit/i.test(body.error ?? '')) return body;
          last = String(res.status);
          if (res.status === 406 || res.status === 400) return undefined;
        } catch (err) {
          last = (err as Error).message;
        }
        await new Promise((r) => setTimeout(r, retryMs * (attempt + 1)));
      }
      throw new RegistryUnavailableError(`${new URL(url).host}: ${last}`);
    })();
    memory.set(key, job);
    job.catch(() => memory.delete(key));
    return job;
  }

  function pubmedRecord(uid: string, r: any): PaperRecord | null {
    if (!r || r.error || !r.title) return null;
    const ids: Array<{ idtype: string; value: string }> = r.articleids ?? [];
    return {
      id: `pmid:${uid}`,
      pmid: uid,
      doi: ids.find((a) => a.idtype === 'doi')?.value.toLowerCase(),
      title: plain(r.title).replace(/^\[|\]\.?$/g, ''),
      authors: (r.authors ?? []).map((a: any) => a.name).filter(Boolean),
      years: yearsIn(r.pubdate, r.epubdate),
      volume: r.volume || undefined,
      issue: r.issue || undefined,
      firstPage: (r.pages || r.elocationid?.match(/^e\d+$/)?.[0] || '').split(/[-,;]/)[0] || undefined,
      journals: journalNames(r.source, r.fulljournalname),
      retracted: (r.pubtype ?? []).includes('Retracted Publication'),
    };
  }

  async function summaries(ids: string[]): Promise<PaperRecord[]> {
    if (!ids.length) return [];
    const d = await get(`${EUTILS}/esummary.fcgi?db=pubmed&retmode=json&id=${ids.join(',')}`, ncbi);
    return ids.map((i) => pubmedRecord(i, d?.result?.[i])).filter((r): r is PaperRecord => r !== null);
  }

  async function pubmed(term: string, max = 6): Promise<PaperRecord[]> {
    const d = await get(`${EUTILS}/esearch.fcgi?db=pubmed&retmode=json&retmax=${max}&term=${encodeURIComponent(term)}`, ncbi);
    return summaries(d?.esearchresult?.idlist ?? []);
  }

  function cslRecord(w: any): PaperRecord | null {
    const title = [w.title].flat()[0];
    if (!title) return null;
    const sub = [w.subtitle].flat()[0];
    const years = ['issued', 'published-print', 'published-online', 'published'].map((k) => w[k]?.['date-parts']?.[0]?.[0]).filter(Boolean).map(Number);
    return {
      id: `doi:${String(w.DOI).toLowerCase()}`,
      doi: String(w.DOI).toLowerCase(),
      title: plain(sub && !normalize(title).includes(normalize(sub)) ? `${title}: ${sub}` : title),
      authors: (w.author ?? []).map((a: any) => (a.family ? personal(a.family) : a.name ?? a.literal)).filter(Boolean).map(plain),
      years: [...new Set(years)],
      volume: w.volume || undefined,
      issue: w.issue || undefined,
      firstPage: (w.page ?? w['article-number'] ?? '').split(/[-,;]/)[0] || undefined,
      journals: journalNames(w['container-title'], w['short-container-title'], w['container-title-short']),
    };
  }

  function titleWords(raw: string): string[] {
    const body = raw.replace(/\s*\((?:19|20)\d{2}[a-z]?\)\.?\s*/g, YEAR_BREAK).replace(/\bdoi[:：].*$|https?:\S+|（[^）]*）|\([^)]*\)/gi, ' ');
    const quoted = body.match(/["“「『]([^"”」』]{15,})["”」』]/)?.[1];
    const segment = quoted ?? body.split(/(?<=[a-z0-9)?])[.?]\s+|\bet al\.?[,.]?\s|(?<=[A-Z]{1,3})\.\s+|\u0001/).map((s) => s.trim()).filter((s) => /[a-z]{3}/.test(s) && !/^(?:\p{Lu}[\p{L}'-]+ [A-Z]{1,3},?\s*)+$/u.test(s)).sort((a, b) => b.length - a.length)[0] ?? '';
    return normalize(segment).split(' ').filter((w) => /^[a-z0-9]+$/.test(w) && w.length > 3 && !UNINDEXED.has(w)).slice(0, 9);
  }

  const europepmc = paced(100);
  const openalex = paced(100);
  const sources: AbstractSource[] = [
    {
      source: 'pubmed',
      pace: ncbi,
      xml: true,
      url: ({ pmid }) => pmid && `${EUTILS}/efetch.fcgi?db=pubmed&retmode=xml&id=${pmid}`,
      read: (xml, { pmid }) => {
        const sections = [...(String(xml ?? '').match(/<Abstract>([\s\S]*?)<\/Abstract>/)?.[1] ?? '').matchAll(/<AbstractText\b([^>]*)>([\s\S]*?)<\/AbstractText>/g)]
          .map(([, attrs, inner]) => [attrs!.match(/Label="([^"]*)"/)?.[1], plain(inner!)].filter(Boolean).join(': '));
        return sections.length ? { id: `pmid:${pmid}`, text: sections.join('\n'), url: `https://pubmed.ncbi.nlm.nih.gov/${pmid}/` } : null;
      },
    },
    {
      source: 'europepmc',
      pace: europepmc,
      url: ({ pmid, doi }) => (pmid || doi) && `https://www.ebi.ac.uk/europepmc/webservices/rest/search?format=json&resultType=core&query=${encodeURIComponent(pmid ? `EXT_ID:${pmid} AND SRC:MED` : `DOI:"${doi}"`)}`,
      read: (d, { pmid, doi }) => {
        const r = (d?.resultList?.result ?? []).find((x: any) => (pmid ? x.pmid === pmid : String(x.doi).toLowerCase() === doi));
        return r?.abstractText ? { id: `${r.source}/${r.id}`, text: lines(r.abstractText), url: `https://europepmc.org/article/${r.source}/${r.id}` } : null;
      },
    },
    {
      source: 'openalex',
      pace: openalex,
      url: ({ pmid, doi }) => (pmid || doi) && `https://api.openalex.org/works/${pmid ? `pmid:${pmid}` : `doi:${encodeURI(doi!)}`}?select=id,abstract_inverted_index`,
      read: (w) => {
        const words: string[] = [];
        for (const [word, at] of Object.entries<number[]>(w?.abstract_inverted_index ?? {})) for (const i of at) words[i] = word;
        const text = words.filter(Boolean).join(' ');
        return text ? { id: String(w.id).replace('https://openalex.org/', ''), text, url: String(w.id) } : null;
      },
    },
    {
      source: 'crossref',
      pace: crossref,
      url: ({ doi }) => doi && `https://api.crossref.org/works/${encodeURI(doi)}`,
      read: (d, { doi }) => (d?.message?.abstract ? { id: `doi:${doi}`, text: lines(d.message.abstract), url: `https://doi.org/${doi}` } : null),
    },
  ];

  return {
    async abstract(record) {
      const ids: Ids = { pmid: record.match(/^pmid:(\d+)$/)?.[1], doi: record.match(/^doi:(10\.\S+)$/i)?.[1]?.toLowerCase() };
      let down: RegistryUnavailableError | undefined;
      for (const { source, pace, xml, url, read } of sources) {
        const at = url(ids);
        if (!at) continue;
        try {
          const found = read(await get(at, pace, xml ? 'application/xml' : undefined, xml ? String : undefined), ids);
          if (found) return { ...found, source };
        } catch (err) {
          if (!(err instanceof RegistryUnavailableError)) throw err;
          down ??= err;
        }
      }
      if (down) throw down;
      return null;
    },
    async byPmid(pmid) {
      return (await summaries([pmid]))[0] ?? null;
    },
    async byDoi(doi) {
      const csl = await get(`https://doi.org/${encodeURI(doi)}`, doiOrg, 'application/vnd.citationstyles.csl+json');
      if (csl === null) return null;
      const hits = await pubmed(`"${doi}"[aid]`, 2);
      const hit = hits.find((h) => h.doi === doi);
      return hit ?? (csl ? cslRecord({ ...csl, DOI: csl.DOI ?? doi }) : null);
    },
    async search(raw, locator) {
      const found: PaperRecord[] = [];
      const done = (): boolean => found.some((r) => compare(raw, r).length === 0);
      const first = raw.match(/^\W*(\p{Lu}[\p{L}'’-]+)/u)?.[1];
      if (locator) {
        found.push(...(await pubmed(`${locator.page}[pg]${locator.volume ? ` AND ${locator.volume}[vi]` : ''} AND ${locator.year}[dp]${first ? ` AND ${first}[au]` : ''}`)));
        if (done()) return found;
      }
      const words = titleWords(raw);
      if (words.length >= 2) {
        const tail = first ? ` AND ${first}[au]` : '';
        found.push(...(await pubmed(words.map((w) => `${w}[ti]`).join(' AND ') + (words.length < 4 ? tail : ''))));
        if (done()) return found;
        if (words.length >= 5) found.push(...(await pubmed(words.slice(0, 4).map((w) => `${w}[ti]`).join(' AND ') + tail)));
        if (done()) return found;
      }
      const d = await get(`https://api.crossref.org/works?rows=5&query.bibliographic=${encodeURIComponent(raw.replace(/（[^）]*）|https?:\S+/g, ' ').slice(0, 320))}`, crossref);
      for (const w of d?.message?.items ?? []) {
        const r = cslRecord(w);
        if (r) found.push(r);
      }
      return found;
    },
  };
}
