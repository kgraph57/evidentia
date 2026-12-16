# Changelog

All notable changes to Evidentia are documented here. This project adheres to
[Semantic Versioning](https://semver.org/) and the
[Keep a Changelog](https://keepachangelog.com/) format.

## [1.3.1] — 2026-12-16

### Fixed

- **A date with a clock time is no longer read as a reference.** 1.3.0 took `Fri, 01 Aug 2025 06:00:00 +0900` in running text for a year, a volume and a page, and blocked the file for a reference that had no proof. A year followed by `hh:mm:ss` is now skipped. `Exp Gerontol. 2021:151:111425.` and `2016 Jan 5:11(1):e0146000.` are still read.

## [1.3.0] — 2026-12-16

### Added

- **The gate compares the journal name.** A reference that names another journal than the record is a `mismatch` with `journal: <written>`. Abbreviations, full names, initials (`BMJ`), a leading `The` and PubMed's bracketed places are read as the same journal. `J Pediatr` and `J Pediatr Surg` are not. The gate says nothing when it cannot tell where the journal is written. `PaperRecord.journal` is replaced by `journals`, the list of every name the registries give.

### Fixed

- **A record without a field no longer clears what another record of the same paper contradicts.** The gate verified a BMJ paper cited with volume 363 because the Crossref record of its DOI has no volume, while the PubMed record says 362. A field that a record lacks is now taken from the other records with the same DOI or PMID, so the mismatch names the volume. A record that has the field still speaks for it, so a final record keeps verifying a year that a stale ahead-of-print record disagrees with.
- **A word changed late in a subtitle is now caught.** The written subtitle was compared on its first three words, and a title that went on past a comma was taken for a title cut short. The whole written subtitle is now compared, and text that continues with the title's other words is no longer read as a cut.
- **A short title with a changed word is now caught.** A title under five words was not seen as a written title, so a wrong one went unreported and the author, year and page verified the reference. A reference that writes most of the record's title words has written a title, and a mismatch is reported. A reference that writes no title still verifies on author, year and page.
- **A record that matches on nothing but an author name no longer verifies.** A reference with a swapped first author was verified as a thesis by that author, with another title and no year, volume or page. Verification now needs the title, the year with the first page or volume, or the DOI or PMID to match. Otherwise the record reports `only the author matches`.
- **A reference without an identifier is found more often.** The title search sent PubMed words it does not index, such as `between` and `with`, and PubMed answered with nothing. It also took the authors for title words when the year stood in parentheses after them (`Shah NS, Yates JD (1978) Placental transfer…`). Both made a real paper come back as `not-found`. The search now leaves those words out and starts the title after the year.
- **The gate reads seven more ways of writing a journal article.** `Nature 580, 669–672 (2020).`, `Barker ED (2010) Title. J Child Psychol Psychiatry 51(11):1217–1226`, `Acta Obstet Gynecol Scand. (1977) 56:247–53.`, `Lorenzen, I., et al. 2016. Title. Sci. Rep. 6: 35067.`, `(2011) Title. Nat Rev Cancer 11, 761–774.`, `Nature. 2015:519(7542):223–228.` and `2023;26 Suppl 2(Suppl 2):e26126` used to be sent to a person as "not a journal article", or passed without any check of volume, issue or page. They are now compared on year, volume, issue and page. In 400 references from PubMed Central reference lists, 14 of the 18 sent to a person are now read as articles, and when a reference is compared with its own paper, a volume raised by one is reported in 362 of 373 instead of 291, and a first page raised by one in 349 of 350 instead of 283. A `legacy` entry no longer covers these references, so run `evidentia gate --update` once. A reference already recorded as `verified` keeps its entry; to compare it on volume and page, delete the entry and run `--update`.
- A reference without volume or page is no longer taken for a book because of the author initials `ED`, the journal words `Blood Press`, or `express` in a title, and the first author `Holman CDAJ`, `S. N. Gröbner,` or `Pylayeva‐Gupta Y` (with the U+2010 hyphen Wiley prints) is read as a person.
- Correct author lists are no longer blocked: hyphenated initials with a full stop (`Lin, J.‐S.`), an APA ellipsis before the last author (`Edwards, A. D., …, Rueckert, D.`), and a registry or a project as a group author (`Kcgh‐Csc Registry`, `ICGC PedBrain-Seq Project`).
- **A real paper with one title word off is a mismatch, not a paper that does not exist.** When a record agrees on first author, year and volume and only the title differs, the gate now reports `title` and shows the record. It said `not-found` before.
- A first page written as `206.e1` is read whole, and `The` at the start of a title after `et al.` is no longer read as an author.
- A title word written in two parts (`atp D` for `atpD`), or two title words written as one (`healthcare` for `health care`), no longer makes the title a mismatch.
- A reference-list entry longer than 900 characters is compared whole. It was cut to a window around its pages, so a long author list lost its first author and was reported as `first author`. The key of such an entry changes, so run `gate --update` once.
- **A record that shares only the start of a title is no longer taken for the paper.** `Malignant glomus tumor of the kidney` was verified by a dictionary entry titled `Malignant Glomus Tumor` with the same year. A written title that runs on past the record's title is now a different title, and a record with no person and no page cannot vouch for a reference that names its authors.
- **The second sentence of a title is compared.** `Epidural anesthesia and analgesia. Their role in postoperative outcome.` verified with a word of the second sentence changed.
- **People written after a group name are compared.** A group name used to swallow the rest of the author list up to the full stop, so the names after it were never checked.
- **A family name that Crossref holds in capitals is read as a person.** `OH` was taken for an acronym, so the Crossref record of a paper vouched for any first author.
- A written title with a colon counts as a title even when each half is short. `Artificial intelligence in surgery: promises and perils` was not seen as a title, so an unrelated paper with the same year, volume, page and one shared surname verified the reference.

## [1.2.0] — 2026-12-15

### Changed

- **Skill rewritten around the gate.** `skills/medical-fact-check/SKILL.md` went from 438 lines to 143. Existence and bibliographic accuracy now come from `evidentia gate` (title, all authors, year, volume, issue, first page, DOI, PMID) instead of `evidentia check`. The claim comparison names each disagreement (`wrong-number`, `wrong-study`, `not-supported`, `overstated`).
- The claim ledger, the report template and the adversarial review use the gate's words (`verified`, `mismatch`, `not-found`, `retracted`, `unchecked`).
- Step 5 of the skill starts from `evidentia claims` instead of opening each abstract by hand.

### Added

- **Claim pairing.** `evidentia claims <files> [--ledger <file>] [--format text|json] [--out <file>]` puts each sentence that cites a verified reference beside the abstract of the paper. The abstract comes from PubMed, Europe PMC, OpenAlex or Crossref, in that order, with no language model. The command reads `[1]`, `[1,2]`, `[1-3]` and `[^1]` markers, and lists the numbers in each sentence that the abstract does not contain. A reference that is not verified keeps its sentences and gets no abstract. The command exits 0 unless its arguments are invalid. `pairClaims` and `renderClaims` are exported for library use.

- **Publishing gate.** `evidentia gate <files> --ledger <file>` reads the reference lists of a site's content and exits 1 when a reference has no entry in the ledger. `--update` looks up new references and records the ones that match. `evidentia confirm` records a source a person opened (a book, a guideline, a web page).
- **Collection step.** For a site, a series or a course, the skill compares the documents with each other.
- **Order-of-magnitude screen** before any lookup, and a rule that an instruction aimed at an AI reader inside the content is a critical finding.
- **Seeded-error test** in `skills/medical-fact-check/tests/seeded-errors/`: an article with 8 planted errors and the expected findings.
- **`LOCAL.md`.** A file beside `SKILL.md` can hold machine-specific commands and paths.

### Removed

- `references/verification-workflow.md`, `references/citadel-confirmation.md` and `references/ship-gate.md`. Their rules moved into `SKILL.md` steps 4, 8 and 10. The loop log and the integrity stamp left the report template.

## [1.1.2] — 2026-12-14

### Fixed

- **An outage is no longer reported as "not found".** When OpenAlex was down or rate-limited, a
  reference without an identifier was reported as "Not found in the indexed literature". It now
  says that the title could not be searched and to re-run. The tier is unchanged.

## [1.1.1] — 2026-12-14

### Fixed

- **Reference lists under a Markdown heading are now read.** Only a bare `References` or
  `参考文献` line used to open the list. Under `## References` or `## 参考文献`, every entry
  without a DOI, PMID, arXiv, NCT or ISBN identifier was skipped without a message.
  `Works cited`, `参考資料`, `文献` and `主な参考文献` also open the list. **If you checked a
  Markdown file with 1.1.0 or earlier, check it again.**
- The list ends at the next heading of the same or a higher level, so the sections after it
  are no longer read as references.
- When no citation is found, the report says that nothing was checked. It used to print a
  0.0% fabrication rate, which reads as a pass.

## [1.1.0] — 2026-06-18

### Added

- **arXiv verification**: arXiv IDs now resolve against the arXiv API instead of
  always falling back to manual review.
- **Agent-readable resolver traces**: JSON results now include `lookupVerified` and
  `resolverOutcomes`, exposing matched / unmatched / unreachable / skipped registry
  outcomes without changing the human-facing 4-tier verdict.
- **Optional local registry cache**: `--cache <file>` for the CLI, `cachePath` for MCP,
  and `VerifyOptions.cachePath` for library callers.
- **Codex Desktop plugin metadata** via `.codex-plugin/plugin.json` and
  `.agents/plugins/marketplace.json`.
- **Benchmark expansion** from 19 to 22 cases, adding arXiv and ISBN manual-review
  coverage.

### Changed

- Hardened TypeScript type resolution with `types: ["node"]` so stray copied
  `node_modules/@types/*` folders do not break local builds.
- Updated README, Japanese README, plugin metadata, and package metadata for arXiv,
  resolver traces, local cache, and Codex plugin installation.

## [1.0.0] — 2026-06-12

First public release. Evidentia becomes a tool, not just a prompt.

### Added

- **Deterministic citation-verification engine** (`evidentia` npm package): extracts
  DOIs/PMIDs/arXiv IDs from any text and resolves them against CrossRef, PubMed, and
  OpenAlex — no API key required.
- **4-tier classification**: Verified / Bibliographic mismatch / Hallucination /
  Content-review-needed, distinguishing *"real paper, wrong DOI"* from *"this paper does
  not exist"* via title fallback search.
- **CLI**: `evidentia check <file|url|->` with `--format md|text|json`, `--out`,
  `--mailto`, `--offline`, and `--fail-on-fabrication` (CI exit code).
- **MCP server** (`evidentia-mcp`): exposes `verify_citations` to any MCP-capable agent;
  install with `claude mcp add evidentia -- npx -y evidentia-mcp`.
- **Claude Code plugin packaging**: `.claude-plugin/plugin.json` and `marketplace.json`,
  installable via `/plugin marketplace add kgraph57/evidentia`.
- **Skill integration**: the 15-criteria appraisal skill now calls the engine for Step 4
  citation verification, using its output as ground truth for citation existence.
- **Clinical-trial verification**: recognizes ClinicalTrials.gov **NCT** IDs and resolves
  them against the registry (real → Verified, unregistered → Hallucination).
- **Book & grey-literature awareness**: an **ISBN**, a clinical guideline, or any source not
  indexed in these registries is marked *"verify manually"* (Tier 2) — never a false
  hallucination. Identifier-less entries in a reference list are surfaced, not skipped.
- **Batch input**: `evidentia check a.md b.md …` verifies multiple files and prints an
  aggregate report; `--fail-on-fabrication` considers all of them (used by the CI example).
- **Worked examples** with real registry output, a GitHub Actions example for medical
  content repos, issue templates, a 17-case live benchmark, and a test suite
  (38 unit + 5 live API tests).

### Changed

- Restructured the repository into a plugin layout (`skills/medical-fact-check/...`).
- Reference-file paths in `SKILL.md` are now relative and plugin-portable.
- README rebuilt around a one-line install, a real demo, and the citation layer.

[1.3.1]: https://github.com/kgraph57/evidentia/releases/tag/v1.3.1
[1.3.0]: https://github.com/kgraph57/evidentia/releases/tag/v1.3.0
[1.2.0]: https://github.com/kgraph57/evidentia/releases/tag/v1.2.0
[1.1.1]: https://github.com/kgraph57/evidentia/releases/tag/v1.1.1
[1.1.0]: https://github.com/kgraph57/evidentia/releases/tag/v1.1.0
[1.0.0]: https://github.com/kgraph57/evidentia/releases/tag/v1.0.0
