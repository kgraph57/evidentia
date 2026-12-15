<div align="center">

# Evidentia

### Catch AI-fabricated medical citations before you publish.

**AIが捏造した医学引用を、公開前に捕まえる。**

**Site:** [https://kgraph57.github.io/evidentia/](https://kgraph57.github.io/evidentia/)

<img src="assets/demo.svg" alt="Evidentia flagging 3 of 4 citations in an AI-generated medical answer as fabricated or mismatched" width="760">

[![npm](https://img.shields.io/npm/v/evidentia?color=cb3837&logo=npm)](https://www.npmjs.com/package/evidentia)
[![CI](https://github.com/kgraph57/evidentia/actions/workflows/ci.yml/badge.svg)](https://github.com/kgraph57/evidentia/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![Claude Code Skill](https://img.shields.io/badge/Claude%20Code-skill-d97757)](https://code.claude.com/docs/en/skills)
[![Agent Skills](https://img.shields.io/badge/Agent%20Skills-compatible-6e56cf)](https://code.claude.com/docs/en/skills)

[![English](https://img.shields.io/badge/README-English-1f6feb?style=for-the-badge)](README.md) [![日本語](https://img.shields.io/badge/README-日本語-d97757?style=for-the-badge)](README.ja.md)

</div>

---

> **Why now:** A *Lancet* audit of 2.5 million biomedical papers (Topaz et al., *Lancet* 2026;407(10541):1779–1781; [doi:10.1016/S0140-6736(26)00603-3](https://www.thelancet.com/journals/lancet/article/PIIS0140-6736(26)00603-3/fulltext)) found fabricated references in **1 in 2,828 papers in 2023**, **1 in 458 in 2025** (about sixfold), and **1 in 277 in the first 7 weeks of 2026** — about a 10-fold rise from 2023 that tracks the spread of AI writing tools. (The audit screened the PubMed Central open-access subset.) Coverage: [STAT](https://www.statnews.com/2026/05/07/lancet-study-finds-steep-rise-fraudulent-citations-academic-papers/) (7 May 2026) · [Nature](https://www.nature.com/articles/d41586-026-00748-w) · [Columbia Nursing](https://www.nursing.columbia.edu/news/nearly-3-000-peer-reviewed-medical-papers-have-fake-citations-columbia-nursing-ai-assisted-audit-finds) · [Retraction Watch](https://retractionwatch.com/2026/05/07/one-in-277-pubmed-indexed-papers-in-2026-shows-fabricated-references-says-analysis/). A Department of Error was later published ([doi:10.1016/s0140-6736(26)01339-5](https://doi.org/10.1016/s0140-6736(26)01339-5), Jul 2026); rates quoted here follow the original correspondence and STAT reporting.
>
> A fabricated DOI looks exactly like a real one. Evidentia is the open-source tool that resolves each one and tells you which is which.

**Scope.** Evidentia is a pre-publication aid for writers, editors and researchers. It is not clinical decision support. It does not diagnose, treat, or replace professional medical judgment.

## What it does

Evidentia checks the references in medical writing against public registries. It has three commands, an MCP server and an agent skill. The commands use no language model and need no API key.

| Command | What it does | Where it stops |
| --- | --- | --- |
| `evidentia check` | Looks up each DOI, PMID, arXiv ID and NCT number in CrossRef, OpenAlex, PubMed, arXiv and ClinicalTrials.gov, and puts each citation in one of 4 tiers. | It compares only the title, the year and the first author. A book, a guideline or a reference it cannot look up goes to Tier 2 for a person. |
| `evidentia gate` | Keeps a ledger of proven references and exits 1 when a reference has no entry. `--update` compares title, all authors, year, volume, issue, first page, DOI and PMID with PubMed, doi.org and Crossref, and flags papers that PubMed marks as retracted. `evidentia confirm` records a source a person opened. | It does not look up books, guidelines or web pages. A person opens them and records them with `confirm`. |
| `evidentia claims` | Puts each sentence that cites a verified reference beside the abstract of that paper, and lists the numbers in the sentence that the abstract does not contain. | It does not judge whether the sentence is right. A person or an agent reads each pair. |

The `medical-fact-check` skill runs `gate` and `claims` inside a 10-step check and reports an A to F score with a KILL, MAJOR, MINOR or PASS verdict.

## Install

Every command is in the npm release from 1.2.0. It needs Node 18 or later and no API key.

```bash
npx -y evidentia check your-article.md
```

`npm install -g evidentia` puts `evidentia` on the path. The examples below use files from this repository, so run them from a clone.

**MCP server.** The server has one tool, `verify_citations(text)`. It runs `check` and returns the report as Markdown or JSON.

```bash
claude mcp add evidentia -- npx -y -p evidentia evidentia-mcp
```

**Agent skill.** `skills/medical-fact-check/SKILL.md` follows the [Agent Skills](https://code.claude.com/docs/en/skills) format.

```bash
npx skills add kgraph57/evidentia
```

**Claude Code plugin.**

```bash
/plugin marketplace add kgraph57/evidentia
/plugin install evidentia@evidentia
```

**Codex Desktop plugin.**

```text
Marketplace source: https://github.com/kgraph57/evidentia.git
Plugin: evidentia
```

## Check identifiers with `check`

This is `check` on an AI-generated answer about vitamin D and childhood infections. It has four citations.

```text
$ npx evidentia check examples/inputs/ai-generated-answer.md
Evidentia: 4 citations — 1 verified, 1 mismatch, 2 hallucinated (75.0% fabrication rate)
  [OK ] doi:10.1136/bmj.i6583 — Paper exists and the cited metadata matches the registry record. Context not checked (run the Evidentia skill for semantic review).
  [HAL] doi:10.1056/nejmoa2105512 — DOI 10.1056/nejmoa2105512 does not resolve in CrossRef or OpenAlex, and no matching paper was found.
  [HAL] pmid:18768876 — Identifier resolves to a different paper ("Trafficking of antigen-specific CD8+ T lymphocytes to mucosal surfaces following intramuscular vaccination.") than the one cited.
  [MIS] doi:10.1002/14651858.cd012734 — Paper exists, but cited metadata disagrees with the record (year).
```

One citation is correct. One DOI does not exist. One PMID opens an unrelated paper. One citation has the wrong year. The saved Markdown report is [examples/reports/ai-generated-answer.report.md](examples/reports/ai-generated-answer.report.md).

| Tier | Label | When `check` gives it |
| :---: | --- | --- |
| 1 | Verified | The identifier resolves, and the cited title, year and first author agree with the record. A registered NCT number is Tier 1. Tier 1 says nothing about how the paper is used. |
| 2 | Content review needed | The source is not in a registry (a book with an ISBN, a guideline, a title that is not found or matches only loosely), a registry did not answer, `--offline` is set, or the citation has nothing to look up. |
| 3 | Bibliographic mismatch | The DOI or PMID does not resolve but a paper with the cited title exists, or the year differs by more than 1, or the record's authors do not include the cited first author. |
| 4 | Hallucination | The DOI, PMID, NCT number or arXiv ID resolves to nothing and no paper with the cited title is found, or the identifier resolves to a clearly different paper. |

`--fail-on-fabrication` exits 1 when any citation is Tier 3 or Tier 4. `--format json` adds `lookupVerified` and `resolverOutcomes` to each citation, so an agent can see which registry answered and how. Run `npx evidentia --help` for every option.

## Block unproven references with `gate`

The gate reads the reference lists in Markdown, MDX and JSON files. Without `--update` it reads only the ledger and makes no network call. The ledger is a JSON file that maps each reference to the record that proved it.

```text
$ npx evidentia gate 'skills/medical-fact-check/tests/seeded-errors/corpus/*.md' --ledger references.json --update
2 files, 3 references, 2 without proof

✗ skills/medical-fact-check/tests/seeded-errors/corpus/kodomo-no-hatsunetsu.md  [034d2ebcc894aab8]
  Murata S, Okasora K, Tanabe T, et al. Acetaminophen and Febrile Seizure Recurrences During the Same Fever Episode. Pediatrics. 2016;138(5):e20161009. doi:10.1542/peds.2018-1009
  mismatch: year: 2016 / volume: 138
  registry: Murata S, Okasora K, Tanabe T, et al. Acetaminophen and Febrile Seizure Recurrences During the Same Fever Episode. Pediatrics. 2018;142(5). doi:10.1542/peds.2018-1009 PMID 30297499

✗ skills/medical-fact-check/tests/seeded-errors/corpus/kodomo-no-hatsunetsu.md  [a75d7640761f95fc]
  Tanaka H, Morishita K, Endo R. Early antipyretic use and hospitalization in febrile children: a nationwide cohort study. J Pediatr Infect Dis Jpn. 2021;33(4):211-9. doi:10.1016/j.jpidj.2021.03.017
  not-found: DOI 10.1016/j.jpidj.2021.03.017 is not registered
```

The gate recorded the first reference as verified and printed the two it could not prove. Each failure is `mismatch` (with the registry record), `not-found`, `retracted`, `needs-person` or `unavailable`. A book, a guideline or a web page is `needs-person`. After a person opens it, `evidentia confirm <key> --ledger <file> --source <url> --by <name>` records it. Run `npx evidentia gate --help` for every option.

## Read each sentence beside its source with `claims`

`claims` uses the same ledger. Without `--ledger` it verifies each reference again. The abstract comes from PubMed, Europe PMC, OpenAlex or Crossref, in that order. A reference that is not verified gets no abstract.

The article below is a test fixture with planted errors. Its sentence says that antipyretics halved the recurrence of febrile seizures. The abstract says there was no significant difference. This output is trimmed to the lines that matter.

```text
$ npx evidentia claims skills/medical-fact-check/tests/seeded-errors/corpus/kodomo-no-hatsunetsu.md --ledger references.json
── skills/medical-fact-check/tests/seeded-errors/corpus/kodomo-no-hatsunetsu.md [4f5a5ee376a61502] paired pmid:23702315
Sentence 1: ランダム化比較試験を集めたメタ解析では、解熱薬を使った子は、その後1〜2年の熱性けいれんの再発が半分に減りました[1]。
  Numbers not in the abstract: none
Abstract (pubmed, https://pubmed.ncbi.nlm.nih.gov/23702315/):
  RESULTS: ... No statistically significant difference was found between the antipyretics and the placebo groups in the recurrence rate of febrile seizures (OR 0.9, 95% CI: 0.57-1.43).
  CONCLUSION: Antipyretics were ineffective in reducing the recurrence of febrile seizures.
```

The number screen found nothing, because the only numbers in the sentence, 1 and 2, are also in the abstract. Only a reader of the pair sees the contradiction.

## The agent skill

[`skills/medical-fact-check/SKILL.md`](skills/medical-fact-check/SKILL.md) is a check for an agent that did not write the content. It has 10 steps.

1. Read the content. Note the media type, the audience and the public health risk.
2. List every checkable claim in [the claim table](skills/medical-fact-check/templates/claim-ledger.md) before any lookup.
3. Screen every number for its order of magnitude.
4. Run `evidentia gate --update` and act on each verdict. Search by hand before you call a `not-found` reference fabricated.
5. Run `evidentia claims` and compare each claim with its source. Each disagreement is `wrong-number`, `wrong-study`, `not-supported`, `overstated` or `uncertain`.
6. For a site, a series or a course, compare the documents with each other.
7. Rate the [15 criteria](skills/medical-fact-check/references/checklist.md) and give a score from A to F.
8. Red-team the content with [the adversarial review](skills/medical-fact-check/references/adversarial-review.md). The verdict is KILL, MAJOR, MINOR or PASS. KILL caps the score at D, and MAJOR rules out A.
9. Write the report from [the report template](skills/medical-fact-check/templates/report-template.md).
10. After fixes, run again from step 4. Stop after 3 rounds and report what is still open.

The seeded-error test in [`skills/medical-fact-check/tests/seeded-errors/`](skills/medical-fact-check/tests/seeded-errors/) holds the article above, with 8 planted errors and the expected findings.

## Use it in CI

[`examples/ci/evidentia.yml`](examples/ci/evidentia.yml) is an example GitHub Actions workflow. It runs `check --fail-on-fabrication` on the Markdown files that a pull request changes. Copy it to `.github/workflows/` in your content repository.

## Benchmark

[`benchmark/cases.jsonl`](benchmark/cases.jsonl) holds 22 citations with known tiers. On 2026-12-15, `check` gave the expected tier for all 22 ([benchmark/RESULTS.md](benchmark/RESULTS.md)). Every case carries a DOI, PMID, arXiv ID, NCT number or ISBN, so the set says nothing about references with only a title and authors. 22 cases are too few to give a false-alarm rate. The set does not measure `gate` or `claims`.

`gate` has its own set: 400 real references without an identifier, taken from PubMed Central reference lists, and 1,034 copies with one field changed. On 2026-12-16 the gate verified 378 of the 400 (94.5%) as the right paper and none as another paper. Of the 22 it blocked, 13 differ from the registry record and 1 was a real paper it failed to match. It verified none of the copies with a changed year or first page, 4 of 147 with a changed volume, and 2 of 150 with a changed title word. It does not compare the journal name, so all 148 copies with another journal verified. The method and the limits of these numbers are in [benchmark/RESULTS.md](benchmark/RESULTS.md).

## Limits

- `check` and `gate` prove that a reference exists and that its bibliographic record is right. They do not read the paper.
- `claims` brings the abstract. Numbers in the full text, doses in tables and anything behind a paywall are still for a person to check.
- Books, guidelines and web pages are confirmed by a person.
- A paper that the registries have not indexed yet can come out of `check` as Tier 4. Run the check again later.

## Roadmap

- [x] Several files in one `check` run, with an aggregate report
- [x] arXiv ID verification, resolver traces and an optional local lookup cache
- [x] A publishing gate with a ledger (`gate`, `confirm`)
- [x] Abstract retrieval beside each citing sentence (`claims`)
- [ ] A published GitHub Action. Today there is only the example workflow.
- [ ] Grow `evidentia-bench` to 100 or more cases and publish fabrication rates per model
- [ ] Specialty-specific checklists in the skill

Track it in [the roadmap issue](https://github.com/kgraph57/evidentia/issues/2).

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md). Report security problems as [SECURITY.md](SECURITY.md) describes.

## About the author

Built by **Ken Okamoto, MD**, a board-certified pediatrician and medical-AI entrepreneur. Evidentia comes out of the daily problem of separating real evidence from confident-sounding fabrication in AI-assisted medical writing.

## License

[MIT](LICENSE)

> *Evidentia* (the citation-verification tool documented here) is unrelated to "Evidentia" genealogy software.
