# Benchmark results

Each row is one run of `npm run bench` against the live registries. A run passes only at 100%: every case has one known answer.

| Date | Version | Commit | Cases | Correct | Tier 1 | Tier 2 | Tier 3 | Tier 4 |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 2026-12-15 | 1.1.2 plus the reference gate | 5deb9e9 | 22 | 22 | 11 of 11 | 1 of 1 | 2 of 2 | 8 of 8 |

The weekly CI job runs the benchmark with the live tests and fails below 100%.

## What this number does not show

- Every case carries a DOI, PMID, arXiv ID, NCT number or ISBN. A reference with only a title, authors and a journal goes through `evidentia gate`, which the next section measures.
- 22 cases cannot give a false-alarm rate worth quoting. The set says the engine still agrees with 22 known answers, and no more.
- Whether a sentence matches the paper it cites is outside this set.

## The gate on references without an identifier

`npm run bench:gate` runs `evidentia gate` on 400 real references and on 1,034 altered copies of them, against live PubMed and Crossref. No reference carries a DOI or PMID. [README.md](README.md#the-gate-benchmark) describes the two sets.

### Real references: how often the gate proves a real paper

| Date | Engine | Cases | Verified as the right paper | Verified as another paper | Blocked |
| --- | --- | ---: | ---: | ---: | ---: |
| 2026-12-15 | 1.2.0 | 400 | 359 (89.8%) | 0 | 41 (10.3%) |
| 2026-12-16 | 22ca3ff, not released: 1.3.0 without the journal comparison | 400 | 378 (94.5%) | 0 | 22 (5.5%) |
| 2026-12-16 | 1.3.0, compares the journal | 400 | 378 (94.5%) | 0 | 22 (5.5%) |

A blocked reference is one the gate reports as `mismatch`, `not-found` or `needs-person`. Blocked does not mean the gate was wrong. Reference lists written by people hold errors, so each of the 22 blocked references of the second run was read against the registry record. The third run blocked the same 22, and comparing the journal blocked no reference that the second run verified.

| What the reading found | References |
| --- | ---: |
| The reference differs from the record: a wrong or inverted author name (5), authors left out with no "et al" (2), a wrong year (2), issue (1) or page (2), a title word (1) | 13 |
| The pages are written as `1–18` and the record holds an article number | 4 |
| Not a journal article, or no year is written, so a person has to open it | 4 |
| The gate did not match a real paper. The record's title holds a spelling error that the reference corrects | 1 |

21 references that 1.2.0 blocked now verify: 14 were written in a style it did not read, such as `Nature 580, 669–672 (2020).`, 5 had an author list it misread, and 2 were not found because of the words its title search sent to PubMed. 2 references that 1.2.0 verified are now blocked, each for a first page that differs from the record.

### Altered copies: how often a changed reference still verifies

Each copy changes one thing in a reference that 1.2.0 verified. All three engines read the same 1,034 texts ([gate-altered.jsonl](gate-altered.jsonl)). A miss is a copy that came back `verified`.

| What was changed | Copies | Missed by 1.2.0 | Missed by 22ca3ff | Missed by 1.3.0 |
| --- | ---: | ---: | ---: | ---: |
| Year | 150 | 2 (1.3%) | 0 | 0 |
| Volume | 147 | 36 (24.5%) | 4 (2.7%) | 4 (2.7%) |
| First page | 140 | 29 (20.7%) | 0 | 0 |
| First author's surname | 149 | 6 (4.0%) | 2 (1.3%) | 2 (1.3%) |
| One word of the title | 150 | 16 (10.7%) | 2 (1.3%) | 2 (1.3%) |
| Authors, title and journal from three papers | 150 | 1 (0.7%) | 0 | 0 |
| Journal name | 148 | 148 (100%) | 148 (100%) | 1 (0.7%) |

No later engine missed a copy that an earlier one caught. No registry request failed in any run.

The 9 copies that still verify:

- Volume, 4: the reference writes no page (`Cureus 15(8).`, `PLoS One. 2015;10.`) or an article number the gate does not read (`Europace 2023;25:euad139`, `eNeuro 10:ENEURO.0032-23.2023`), so the volume is not compared.
- Title word, 2: the title has two content words (`Diabetic cardiomyopathy`), and one was changed. The gate does not see a title that short as a written title.
- First author, 2: a group name stands where the author was, or the record names only a group.
- Journal, 1: the same two-word title. The record's title is longer, so the gate reads the reference as one that writes no title, and it looks for the journal only after a title it has found.

### What these numbers do not show

- The journal copies carry the name of an unrelated journal, which is the easy case. A reference that names a sister journal (`Lancet Neurol` for `Lancet`) is a harder one, and the set holds none. Among the 92,335 pairs of different journals written in the set, the matcher took 1 for the same journal (`BMJ` and `Balkan Med J`, by their initials).
- The journal is compared only when the gate finds the title and a number after it. 7 of the 400 real references get no journal comparison.
- All 400 references come from 75 articles published in PubMed Central on one day, 2024-03-01, in 59 journals. They are in English and cite papers that PubMed holds. Japanese references, books and papers outside PubMed are not in the set.
- The collector kept only references whose XML holds the printed punctuation. That left out most references from Frontiers, PLOS and Wolters Kluwer journals, so their house styles are thin in the set.
- The fixes between the two runs were written after reading this set's failures. The second run's numbers are therefore measured on the data the fixes were made for. A fresh set would give a fairer number, and likely a lower one.
- The intervals are wide. 0 misses in 150 copies still allows a true miss rate of up to 2.5% (95% Wilson interval), and 378 of 400 gives 91.8% to 96.3%.
- One run each. PubMed and Crossref change, so a rerun can differ by a few references.
- The rows of each run are not kept in the repository. A rerun takes about 70 minutes and is not part of CI.
