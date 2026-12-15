# Benchmark results

Each row is one run of `npm run bench` against the live registries. A run passes only at 100%: every case has one known answer.

| Date | Version | Commit | Cases | Correct | Tier 1 | Tier 2 | Tier 3 | Tier 4 |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 2026-12-15 | 1.1.2 plus the reference gate | 5deb9e9 | 22 | 22 | 11 of 11 | 1 of 1 | 2 of 2 | 8 of 8 |

The weekly CI job runs the benchmark with the live tests and fails below 100%.

## What this number does not show

- Every case carries a DOI, PMID, arXiv ID, NCT number or ISBN. A reference with only a title, authors and a journal goes through `evidentia gate`, which this set does not measure.
- 22 cases cannot give a false-alarm rate worth quoting. The set says the engine still agrees with 22 known answers, and no more.
- Whether a sentence matches the paper it cites is outside this set.
