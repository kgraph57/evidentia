# evidentia-bench (v0)

An open, labelled set of medical citations for measuring how well a tool — or a person —
distinguishes real references from fabricated ones.

## Why

There is no public benchmark for medical citation fabrication. "We tested it on real
papers" is unfalsifiable without a shared, labelled set. This is the seed of one.

## Format

`cases.jsonl` — one JSON object per line:

```json
{"id": "...", "text": "<the citation as it appears in a document>", "expected_tier": 1, "note": "why"}
```

`expected_tier` uses Evidentia's 4-tier scheme:

| Tier | Meaning |
|:----:|---------|
| 1 | Verified — real paper, correct identifier and metadata |
| 2 | Content review needed — not deterministically falsifiable, such as a book or manual source |
| 3 | Bibliographic mismatch — real paper, wrong DOI/PMID or metadata |
| 4 | Hallucination — identifier resolves to nothing, or to a different paper |

Tier 2 cases such as ISBN books are included so tools do not over-call hallucinations.
Whether a real source is used correctly is outside this set. Results per run are in
[RESULTS.md](RESULTS.md).

## Run it

```bash
npm run build
node benchmark/run.mjs --mailto you@example.com
node benchmark/run.mjs --cache .tmp/evidentia-bench-cache.json
```

This runs the real engine against the live CrossRef/PubMed/OpenAlex/arXiv/ClinicalTrials.gov APIs and prints
per-case and overall accuracy. Pass `--cache <file>` to `evidentia check` in normal use when you want repeat runs to reuse registry responses.

## The gate benchmark

`cases.jsonl` above measures `evidentia check`, and every case in it carries an identifier. `evidentia gate` also has to prove references that carry none. Two more files measure that.

`gate-cases.jsonl` holds 400 real references, one JSON object per line:

```json
{"id": "PMC10851139-doi230069r29", "text": "<the reference as the citing article printed it, identifiers removed>", "pmid": "29203879", "from": "PMC10851139", "license": "CC BY 4.0"}
```

`gate-collect.mjs` built the file from the reference lists of open-access articles in PubMed Central. `text` is what the authors of the citing article wrote, so it carries their style and their mistakes. `pmid` is the paper the reference names. Three cases carry a `note`: the PMID in the citing article was wrong, and the collector corrects it.

`gate-altered.jsonl` holds 1,034 copies of those references with one thing changed: the year, the volume, the first page, the first author's surname, one word of the title, or the journal name. A seventh kind joins the authors, title and journal of three papers. The gate should verify none of them.

```bash
npm run build
npm run bench:gate -- --cache .tmp/gate-cache.json --out .tmp/gate-run.jsonl
```

The run takes about 70 minutes, because PubMed allows three requests a second. `--cache` keeps every registry answer, so a second run with another engine sees the same answers. `--out` keeps one row per reference, and a stopped run resumes from it. The summary prints a rate with its 95% interval for each outcome and lists every altered copy that verified.

Read the blocked real references before you quote the block rate. A blocked reference is often wrong in the citing article. [RESULTS.md](RESULTS.md) shows how the 22 blocked references of the last run divide.

## Contributing cases

The most valuable additions are **hard cases**: a real paper cited with a subtly wrong
DOI, a fabricated citation that looks plausible, a non-English reference, an unusual
citation style. Open a PR adding a line to `cases.jsonl` with a clear `note` and, where
possible, a link establishing the ground truth.

## Roadmap

- Grow to 100+ cases across specialties and languages.
- Publish per-model fabrication rates: run the same prompts through several LLMs and
  measure how often each invents a citation.
