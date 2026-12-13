<div align="center">

# Evidentia

### Catch AI-fabricated medical citations before you publish.

**AIが捏造した医学引用を、公開前に捕まえる。**

**Site:** [https://kgraph57.github.io/evidentia/](https://kgraph57.github.io/evidentia/)

The `evidentia` command verifies every citation in a piece of medical writing against **CrossRef, PubMed, OpenAlex, arXiv, and ClinicalTrials.gov** and grades each one in a 4-tier classification. The companion agent skill starts with a **claim ledger**, then runs four named loops (engine, semantic, adversarial, correction) before any A–F score. Built by a board-certified pediatrician.

<img src="assets/demo.svg" alt="Evidentia flagging 3 of 4 citations in an AI-generated medical answer as fabricated or mismatched" width="760">

[![npm](https://img.shields.io/npm/v/evidentia?color=cb3837&logo=npm)](https://www.npmjs.com/package/evidentia)
[![CI](https://github.com/kgraph57/evidentia/actions/workflows/ci.yml/badge.svg)](https://github.com/kgraph57/evidentia/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![Claude Code Skill](https://img.shields.io/badge/Claude%20Code-skill-d97757)](https://code.claude.com/docs/en/skills)
[![Agent Skills](https://img.shields.io/badge/Agent%20Skills-compatible-6e56cf)](https://code.claude.com/docs/en/skills)

[![English](https://img.shields.io/badge/README-English-1f6feb?style=for-the-badge)](README.md) [![日本語](https://img.shields.io/badge/README-日本語-d97757?style=for-the-badge)](README.ja.md)

📖 日本語で読む方は **[日本語版 README → README.ja.md](README.ja.md)** へ

</div>

---

> **Why now:** A *Lancet* audit of 2.5 million biomedical papers (Topaz et al., *Lancet* 2026;407(10541):1779–1781; [doi:10.1016/S0140-6736(26)00603-3](https://www.thelancet.com/journals/lancet/article/PIIS0140-6736(26)00603-3/fulltext)) found fabricated references in **1 in 2,828 papers in 2023**, **1 in 458 in 2025** (about sixfold), and **1 in 277 in the first 7 weeks of 2026** — about a 10-fold rise from 2023 that tracks the spread of AI writing tools. (The audit screened the PubMed Central open-access subset.) Coverage: [STAT](https://www.statnews.com/2026/05/07/lancet-study-finds-steep-rise-fraudulent-citations-academic-papers/) (7 May 2026) · [Nature](https://www.nature.com/articles/d41586-026-00748-w) · [Columbia Nursing](https://www.nursing.columbia.edu/news/nearly-3-000-peer-reviewed-medical-papers-have-fake-citations-columbia-nursing-ai-assisted-audit-finds) · [Retraction Watch](https://retractionwatch.com/2026/05/07/one-in-277-pubmed-indexed-papers-in-2026-shows-fabricated-references-says-analysis/). A Department of Error was later published ([doi:10.1016/s0140-6736(26)01339-5](https://doi.org/10.1016/s0140-6736(26)01339-5), Jul 2026); rates quoted here follow the original correspondence and STAT reporting.
>
> A fabricated DOI looks exactly like a real one. Evidentia is the open-source tool that resolves each one and tells you which is which.

> ⚕️ **Scope:** Evidentia is a pre-publication aid for **writers, editors, and researchers — not clinical decision support.** It does not diagnose, treat, or replace professional medical judgment.

## 30-second start

Homepage: [https://kgraph57.github.io/evidentia/](https://kgraph57.github.io/evidentia/)

**As a command-line tool** (no install, no API key):

```bash
npx evidentia check your-article.md
```

**As an agent skill** (claim ledger + four verification loops; works because `SKILL.md` is at `skills/medical-fact-check/SKILL.md`):

```bash
npx skills add kgraph57/evidentia
```

**As a Claude Code plugin**:

```bash
/plugin marketplace add kgraph57/evidentia
/plugin install evidentia@evidentia
```

Then just say: *"Fact-check this article"* / *「この記事をファクトチェックして」*.

**As a Codex Desktop plugin**:

```text
Marketplace source: https://github.com/kgraph57/evidentia.git
Plugin: evidentia
```

## What it catches

Here is Evidentia run on a real AI-generated answer about vitamin D and childhood infections — four citations, formatted perfectly, all plausible:

```text
$ npx evidentia check examples/inputs/ai-generated-answer.md

Evidentia: 4 citations — 1 verified, 1 mismatch, 2 hallucinated (75.0% fabrication rate)
  [OK ] doi:10.1136/bmj.i6583       — Paper exists and the cited metadata matches the registry record.
  [HAL] doi:10.1056/nejmoa2105512   — DOI does not resolve in CrossRef or OpenAlex, and no matching paper was found.
  [HAL] pmid:18768876               — Identifier resolves to a different paper ("Trafficking of antigen-specific
                                       CD8+ T lymphocytes…") than the one cited.
  [MIS] doi:10.1002/14651858.cd012734 — Paper exists, but cited metadata disagrees with the record (year).
```

One citation was real. One DOI was invented. One PMID pointed to an unrelated paper. One had the wrong year. **A human reviewer would have to check all four by hand.** Evidentia did it in seconds. See the [full engine report](examples/reports/ai-generated-answer.report.md). The skill pipeline on this same file — claim ledger → semantic → adversarial **KILL** — is walked in [examples/case-studies/vitamin-d-adversarial.md](examples/case-studies/vitamin-d-adversarial.md).

> This is a deliberately tough example. Most carefully written articles score far lower — Evidentia's value is catching the handful that slip through, every time, without fatigue.

## The 4-tier classification

Most "citation checkers" stop at *"could not verify."* Evidentia keeps going — it resolves the identifier and tells you **why** a citation is suspect:

| Tier | Verdict | Meaning |
|:----:|---------|---------|
| ✅ **1** | **Verified** | The paper exists and the cited title/authors/year/journal match the registry record. |
| ⚠️ **3** | **Bibliographic mismatch** | A real paper exists, but the DOI/PMID is wrong, or the metadata disagrees (a real source cited carelessly — or a fabricated identifier bolted onto a real title). |
| ❌ **4** | **Hallucination** | The identifier resolves to nothing, or resolves to a *completely different* paper. This is the signature of AI-generated text. |
| 🔍 **2** | **Content review needed** | The paper is real, but whether it's used *in the right context* needs a human or an LLM. Handled by the Evidentia skill, below. |

## Two layers: deterministic engine + LLM appraisal

Evidentia is deliberately split into a part a computer can do perfectly and a part that needs judgment:

**1. The engine (CLI + MCP server)** — pure, deterministic citation verification. No API key, no LLM, no hallucination of its own. It answers one question with certainty: *does this cited paper actually exist, and does the identifier point to it?* Use it in a terminal, in CI, or as an MCP tool inside any agent.

**2. The skill (Claude Code)** — wraps the engine in a **claim ledger** and four named loops: engine, semantic honesty, adversarial red-team, correction (cap 3). The 15-criteria rubric is one pass *inside* that pipeline, not the product. Verdicts are **KILL / MAJOR / MINOR / PASS**. KILL or MAJOR cannot ship as A. This is the "is it used honestly?" layer the engine can't do alone.

You can use either on its own. Together they cover citation *existence* (deterministic) and citation *honesty* (appraisal).

## How the skill verifies

The engine answers existence. The skill answers honesty. It does not start by scoring 15 boxes.

**Claim ledger first.** Extract every testable claim and its attached citation *before* any lookup. Headlines count. See [`templates/claim-ledger.md`](skills/medical-fact-check/templates/claim-ledger.md).

**Four named loops** (each has a stop condition — full rules in [`skills/medical-fact-check/SKILL.md`](skills/medical-fact-check/SKILL.md)):

1. **Engine** — `evidentia gate`. It compares title, all authors, journal, year, volume and pages with the registries. If a registry does not answer, run it once more; then mark the reference `unchecked`, never a guessed fabrication. The gate is ground truth for existence. Never call a `not-found` reference (T4) "probably real."
2. **Semantic** — read the abstract for each verified reference (T1) and put the sentence beside the source. Each disagreement is `wrong-number`, `wrong-study`, `not-supported` or `overstated`. Do **not** use this loop to upgrade a T3 or T4.
3. **Adversarial** — five lenses + a 10-line checklist. Verdict: **KILL / MAJOR / MINOR / PASS**. Max 3 passes. Re-enter from the engine, not from scoring.
4. **Correction** — if the author revises, re-run engine → semantic → adversarial. Cap 3, then stop and report what is still open.

**KILL or MAJOR cannot ship as A.** A **KILL** (any T4 presented as real, or advice that could cause harm if followed) forces overall score ≤ D — **F** if fabrication. That is the system working, not a failure of the tool.

For a collection (a site, a series, a course), the skill also compares the documents with each other, because two articles can each pass alone and contradict each other.

Worked example: [vitamin D — claim ledger → engine → semantic → KILL](examples/case-studies/vitamin-d-adversarial.md) on the committed four-citation demo.

```mermaid
flowchart TD
  A[Acquire content] --> B[Extract claim ledger]
  B --> C[Run evidentia engine]
  C --> D[Semantic honesty check]
  D --> E[15-criteria appraisal]
  E --> F[Adversarial red-team]
  F --> G[Score plus report]
  G --> H{User revises?}
  H -->|yes: max 3| C
  H -->|no or cap| I[Stop]
```

<details>
<summary><b>The 15 criteria</b> (one pass inside the pipeline, not the product)</summary>

1. Evidence level & study design
2. Citation & source accuracy *(powered by the engine above)*
3. Statistical interpretation
4. Causation vs. correlation
5. Bias & conflicts of interest
6. Exaggeration & overclaiming
7. Target population fit
8. Temporal validity
9. Jargon–readability balance
10. Ethical considerations
11. Logical consistency
12. Images & figures
13. Alternative explanations
14. Clinical relevance
15. Information completeness

Each item is rated **Excellent / Good / Fair / Poor**, aggregated into an overall **A–F** score with a **public-health risk level** (LOW / MEDIUM / HIGH) — then gated by the adversarial verdict. See [`skills/medical-fact-check/SKILL.md`](skills/medical-fact-check/SKILL.md).
</details>

## Use it as an MCP tool

Give any agent the ability to verify citations:

```bash
claude mcp add evidentia -- npx -y evidentia-mcp
```

The server exposes one tool, `verify_citations(text)`, returning the tiered report as Markdown or JSON. JSON responses include both the public 4-tier verdict and a machine-readable `lookupVerified` / `resolverOutcomes` trace for agents and CI.

## Use it in CI

Block a pull request that introduces a fabricated citation. Drop [`.github/workflows/evidentia.yml`](examples/ci/evidentia.yml) into any medical-content repo:

```yaml
- run: npx evidentia check content/**/*.md --fail-on-fabrication
```

`--fail-on-fabrication` exits non-zero if any citation is a mismatch or hallucination.

## Works with your agent

The skill follows the open [Agent Skills](https://code.claude.com/docs/en/skills) `SKILL.md` standard, so it loads in Claude Code today and in any agent that adopts the format. The engine is a plain npm package and an MCP server — usable from Claude Code, Codex CLI, Cursor, or your own scripts.

## Install

### CLI

```bash
# one-off, no install
npx evidentia check article.md

# or install globally
npm install -g evidentia
evidentia check article.md --format md --out report.md
```

```text
evidentia check <file|url|->   Verify citations in a file, web page, or stdin
  --format <md|text|json>      Output format (default: text)
  --out <file>                 Write the report to a file
  --mailto <email>             Contact email for the CrossRef/OpenAlex polite pool
  --cache <file>               Reuse registry HTTP responses from a local JSON cache
  --fail-on-fabrication        Exit 1 if any citation is mismatch/hallucination (CI)
  --offline                    Extraction only, no network
```

### Agent skill

```bash
npx skills add kgraph57/evidentia
```

Works because `SKILL.md` is at `skills/medical-fact-check/SKILL.md`.

### Claude Code plugin

```bash
/plugin marketplace add kgraph57/evidentia
/plugin install evidentia@evidentia
```

Or copy the skill manually:

```bash
git clone https://github.com/kgraph57/evidentia.git
cp -r evidentia/skills/medical-fact-check ~/.claude/skills/
```

## How verification works

<div align="center"><img src="assets/flow.svg" alt="Flow: article.md to extract identifiers to resolve against CrossRef, PubMed, OpenAlex, arXiv, and ClinicalTrials.gov, fanning out to the four verdicts — verified, bibliographic mismatch, hallucination, content review" width="900"></div>

For each citation, Evidentia extracts every identifier (DOI, PMID, arXiv, **NCT trial ID, ISBN**) and any nearby title/author/year, then:

1. **Resolves the DOI** against CrossRef, falling back to OpenAlex.
2. **Resolves the PMID** against PubMed E-utilities.
3. **Resolves arXiv IDs** against the arXiv API.
4. **Resolves NCT trial IDs** against ClinicalTrials.gov.
5. If the identifier doesn't resolve, **searches by title** in OpenAlex — this is how it distinguishes *"real paper, wrong DOI"* (Tier 3) from *"this paper does not exist"* (Tier 4).
6. **Compares** the cited title/authors/year against the registry record to catch an identifier that silently points to a different paper.

Each JSON citation also includes `lookupVerified` (`true`, `false`, or `unresolvable`) and `resolverOutcomes` (`matched`, `unmatched`, `unreachable`, or `skipped`, with whether the lookup was keyed by an identifier or a title). This keeps agent workflows auditable without changing the human-facing 4-tier verdict.

It is deliberately careful about **what it does *not* flag**: a book (ISBN), a clinical guideline, or any source that isn't indexed in these registries is marked *"Content review needed"* (Tier 2), never *"hallucination"* — only a failing DOI/PMID/arXiv/NCT identifier (which is *supposed* to resolve) earns a fabrication verdict. Identifier-less entries in a reference list are surfaced for review rather than silently skipped.

All registries are free and keyless. Pass `--mailto` to join the faster "polite pool."

## Examples

| Input | Result |
|-------|--------|
| [AI-generated answer](examples/inputs/ai-generated-answer.md) (real + fabricated mix) | [75% fabrication rate](examples/reports/ai-generated-answer.report.md) |
| [Vitamin D adversarial walkthrough](examples/case-studies/vitamin-d-adversarial.md) (skill pipeline on the same file) | **KILL**, score **F** — two T4 presented as real |
| [Clean reference list](examples/inputs/clean-references.md) (all real) | [0% — all verified](examples/reports/clean-references.report.md) |

## Limitations

- The **engine** verifies citation *existence and bibliographic accuracy* — not whether a real paper is summarized correctly. That semantic check is the skill's job (Tier 2), and even then it relies on what's publicly indexed (abstracts, open-access full text, metadata).
- This is **decision support for writers, editors, and researchers — not clinical decision support.** It does not diagnose, treat, or replace professional medical judgment.
- Very new papers may not yet be indexed, which can surface as a false "unverified." Re-run later, or pass `--mailto` for the freshest index.

## Roadmap

- [x] Batch input — `evidentia check a.md b.md …` with an aggregate report ([benchmark: 22 cases](benchmark/))
- [x] arXiv ID verification, resolver traces, and optional local lookup cache
- [ ] `evidentia-bench` — grow to 100+ cases and publish per-model fabrication rates
- [ ] CrossRef/OpenAlex abstract retrieval to assist Tier-2 context checks
- [ ] More media presets in the skill

Track it on the [pinned roadmap issue](https://github.com/kgraph57/evidentia/issues).

## Contributing

Issues and PRs welcome — see [CONTRIBUTING.md](CONTRIBUTING.md). Security reports: [SECURITY.md](SECURITY.md).

## About the author

Built by **Ken Okamoto, MD** — a board-certified pediatrician and medical-AI entrepreneur. Evidentia comes out of the daily problem of separating real evidence from confident-sounding fabrication in AI-assisted medical writing.

## License

[MIT](LICENSE)

> *Evidentia* (the citation-verification tool documented here) is unrelated to "Evidentia" genealogy software.
