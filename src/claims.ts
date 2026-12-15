import type { Lookup } from './gate.ts';

export interface Abstract { id: string; text: string; source: 'pubmed' | 'europepmc' | 'openalex' | 'crossref'; url: string }

export interface SourceLookup extends Lookup {
  /** The abstract of a registry record such as `pmid:23702315` or `doi:10.1542/peds.2018-1009`, from the first source that has one. Throws RegistryUnavailableError when a source did not answer and no other had one. */
  abstract(record: string): Promise<Abstract | null>;
}
