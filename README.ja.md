<div align="center">

# Evidentia

### AIが捏造した医学引用を、公開前に捕まえる。

**サイト:** [https://kgraph57.github.io/evidentia/](https://kgraph57.github.io/evidentia/)

<img src="assets/demo.svg" alt="AIが書いた医学の回答の引用4件のうち3件を、捏造または書誌の不一致として示す Evidentia の画面" width="760">

[![npm](https://img.shields.io/npm/v/evidentia?color=cb3837&logo=npm)](https://www.npmjs.com/package/evidentia)
[![license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![Claude Code Skill](https://img.shields.io/badge/Claude%20Code-skill-d97757)](https://code.claude.com/docs/en/skills)

[![English](https://img.shields.io/badge/README-English-1f6feb?style=for-the-badge)](README.md) [![日本語](https://img.shields.io/badge/README-日本語-d97757?style=for-the-badge)](README.ja.md)

</div>

---

> **なぜ今か:** 250万本の生物医学論文を監査した *Lancet*（Topaz et al., *Lancet* 2026;407(10541):1779–1781; [doi:10.1016/S0140-6736(26)00603-3](https://www.thelancet.com/journals/lancet/article/PIIS0140-6736(26)00603-3/fulltext)）の調査で、捏造文献は **2023年は2,828本に1本**、**2025年は458本に1本**（約6倍）、**2026年最初の7週間は277本に1本** でした。2023年比で約10倍の増加で、生成AIライティングツールの普及と時期が一致しています（監査対象はPubMed Centralオープンアクセス収載分）。報道: [STAT](https://www.statnews.com/2026/05/07/lancet-study-finds-steep-rise-fraudulent-citations-academic-papers/)（2026年5月7日） ・ [Nature](https://www.nature.com/articles/d41586-026-00748-w) ・ [Columbia看護学部](https://www.nursing.columbia.edu/news/nearly-3-000-peer-reviewed-medical-papers-have-fake-citations-columbia-nursing-ai-assisted-audit-finds) ・ [Retraction Watch](https://retractionwatch.com/2026/05/07/one-in-277-pubmed-indexed-papers-in-2026-shows-fabricated-references-says-analysis/)。のちに Department of Error が出ています（[doi:10.1016/s0140-6736(26)01339-5](https://doi.org/10.1016/s0140-6736(26)01339-5)、2026年7月）。ここに書いた発生率は原報とSTAT報道に従っています。
>
> 捏造されたDOIは、本物のDOIと見分けがつきません。Evidentia は一つずつ実際に解決し、どれが本物でどれが偽物かを教えます。

**適用範囲。** Evidentia は、執筆者・編集者・研究者が公開前に使う道具です。臨床判断の支援ではありません。診断や治療をせず、医療専門家の判断の代わりにもなりません。

## できること

Evidentia は、医学の文章の文献を公開データベースと照らし合わせます。コマンドが3つと、MCPサーバー、エージェントスキルがあります。コマンドは言語モデルを使わず、APIキーも要りません。

| コマンド | すること | しないこと |
| --- | --- | --- |
| `evidentia check` | DOI・PMID・arXiv ID・NCT番号を CrossRef・OpenAlex・PubMed・arXiv・ClinicalTrials.gov で引き、引用ごとに4段階のどれかに分けます。 | 比べるのは題名・年・筆頭著者だけです。書籍、診療ガイドライン、引けない文献は Tier 2 になり、人が確かめます。 |
| `evidentia gate` | 確かめ済みの文献を台帳に記録し、台帳にない文献があれば終了コード1で止めます。`--update` を付けると、題名・著者全員・年・巻・号・最初のページ・DOI・PMID を PubMed・doi.org・Crossref の記録と比べ、PubMed が撤回とした論文を示します。`evidentia confirm` は、人が開いて確かめた出典を記録します。 | 書籍・診療ガイドライン・Webページは引きません。人が開いて、`confirm` で記録します。 |
| `evidentia claims` | 確かめ済みの文献を引いている文を、その論文の抄録と並べます。文中の数字のうち、抄録にないものも示します。 | 文が正しいかどうかは判定しません。並んだ組を、人かエージェントが読みます。 |

スキル `medical-fact-check` は、10の手順の中で `gate` と `claims` を使い、A〜F の点数と KILL・MAJOR・MINOR・PASS の判定を出します。

## インストール

どのコマンドも、npm の公開版（1.2.0 以降）に入っています。Node 18 以降で動き、APIキーは要りません。

```bash
npx -y evidentia check your-article.md
```

`npm install -g evidentia` を実行すると、`evidentia` だけで呼べます。この先の例はこのリポジトリのファイルを使うので、複製したフォルダの一番上で実行してください。

**MCPサーバー。** ツールは `verify_citations(text)` の1つです。`check` を実行し、結果を Markdown か JSON で返します。

```bash
claude mcp add evidentia -- npx -y -p evidentia evidentia-mcp
```

**エージェントスキル。** `skills/medical-fact-check/SKILL.md` は [Agent Skills](https://code.claude.com/docs/en/skills) の形式に従っています。

```bash
npx skills add kgraph57/evidentia
```

**Claude Code プラグイン。**

```bash
/plugin marketplace add kgraph57/evidentia
/plugin install evidentia@evidentia
```

**Codex Desktop プラグイン。**

```text
Marketplace source: https://github.com/kgraph57/evidentia.git
Plugin: evidentia
```

## `check` で識別子を確かめる

ビタミンDと子どもの感染症について、AIが書いた回答に `check` をかけた例です。引用は4件です。

```text
$ npx evidentia check examples/inputs/ai-generated-answer.md
Evidentia: 4 citations — 1 verified, 1 mismatch, 2 hallucinated (75.0% fabrication rate)
  [OK ] doi:10.1136/bmj.i6583 — Paper exists and the cited metadata matches the registry record. Context not checked (run the Evidentia skill for semantic review).
  [HAL] doi:10.1056/nejmoa2105512 — DOI 10.1056/nejmoa2105512 does not resolve in CrossRef or OpenAlex, and no matching paper was found.
  [HAL] pmid:18768876 — Identifier resolves to a different paper ("Trafficking of antigen-specific CD8+ T lymphocytes to mucosal surfaces following intramuscular vaccination.") than the one cited.
  [MIS] doi:10.1002/14651858.cd012734 — Paper exists, but cited metadata disagrees with the record (year).
```

正しい引用は1件です。1件はDOIが存在しません。1件はPMIDが無関係な論文を指しています。1件は年が違います。Markdown で保存したレポートは [examples/reports/ai-generated-answer.report.md](examples/reports/ai-generated-answer.report.md) にあります。

| Tier | ラベル | `check` がこの段階にする場合 |
| :---: | --- | --- |
| 1 | Verified（検証済み） | 識別子が解決し、引用の題名・年・筆頭著者が記録と合っています。登録済みのNCT番号も Tier 1 です。Tier 1 は、論文の使い方が正しいことまでは示しません。 |
| 2 | Content review needed（人の確認が必要） | 出典がデータベースにない場合（ISBNのある書籍、診療ガイドライン、見つからないか一致があいまいな題名）、データベースが応答しない場合、`--offline` を付けた場合、引ける情報がない場合です。 |
| 3 | Bibliographic mismatch（書誌の不一致） | DOIかPMIDは解決しないが、同じ題名の論文がある場合です。年が2年以上ずれている場合と、記録の著者に引用の筆頭著者がいない場合もこの段階です。 |
| 4 | Hallucination（捏造） | DOI・PMID・NCT番号・arXiv ID がどれにも解決せず、同じ題名の論文も見つからない場合です。識別子が明らかに別の論文を指す場合もこの段階です。 |

`--fail-on-fabrication` を付けると、Tier 3 か Tier 4 が1件でもあれば終了コード1になります。`--format json` では引用ごとに `lookupVerified` と `resolverOutcomes` が付き、どのデータベースがどう応答したかをエージェントが追えます。すべてのオプションは `npx evidentia --help` で見られます。

## `gate` で確かめていない文献を止める

`gate` は Markdown・MDX・JSON ファイルの文献一覧を読みます。`--update` を付けなければ台帳だけを見て、ネットワークには出ません。台帳は、文献ごとにそれを確かめた記録を書いた JSON ファイルです。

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

1件目の文献は確かめ済みとして台帳に入り、確かめられなかった2件が表示されています。失敗は `mismatch`（データベースの記録つき）・`not-found`・`retracted`・`needs-person`・`unavailable` のどれかです。書籍・診療ガイドライン・Webページは `needs-person` になります。人が開いて確かめたら、`evidentia confirm <key> --ledger <file> --source <url> --by <name>` で記録します。すべてのオプションは `npx evidentia gate --help` で見られます。

## `claims` で文と出典を並べて読む

`claims` は同じ台帳を使います。`--ledger` を付けなければ、文献をもう一度確かめます。抄録は PubMed・Europe PMC・OpenAlex・Crossref の順に探します。確かめられていない文献には抄録を付けません。

下の記事は、誤りをわざと入れたテスト用の原稿です。文は「解熱薬で熱性けいれんの再発が半分に減った」と書いています。抄録は「有意な差はなかった」と書いています。出力は必要な行だけに縮めています。

```text
$ npx evidentia claims skills/medical-fact-check/tests/seeded-errors/corpus/kodomo-no-hatsunetsu.md --ledger references.json
── skills/medical-fact-check/tests/seeded-errors/corpus/kodomo-no-hatsunetsu.md [4f5a5ee376a61502] paired pmid:23702315
Sentence 1: ランダム化比較試験を集めたメタ解析では、解熱薬を使った子は、その後1〜2年の熱性けいれんの再発が半分に減りました[1]。
  Numbers not in the abstract: none
Abstract (pubmed, https://pubmed.ncbi.nlm.nih.gov/23702315/):
  RESULTS: ... No statistically significant difference was found between the antipyretics and the placebo groups in the recurrence rate of febrile seizures (OR 0.9, 95% CI: 0.57-1.43).
  CONCLUSION: Antipyretics were ineffective in reducing the recurrence of febrile seizures.
```

数字の照合では何も出ていません。文中の数字は1と2だけで、どちらも抄録にあるからです。食い違いに気づけるのは、並んだ組を読んだ人だけです。

## エージェントスキル

[`skills/medical-fact-check/SKILL.md`](skills/medical-fact-check/SKILL.md) は、その原稿を書いていないエージェントが行う確認です。手順は10あります。

1. 原稿を読みます。媒体の種類、読者、公衆衛生上のリスクを書き留めます。
2. 文献を引く前に、確かめられる主張をすべて[主張台帳](skills/medical-fact-check/templates/claim-ledger.md)に書き出します。
3. すべての数字について、桁がおかしくないかを見ます。
4. `evidentia gate --update` を実行し、判定ごとに対応します。`not-found` の文献を捏造と書く前に、自分で検索します。
5. `evidentia claims` を実行し、主張と出典を比べます。食い違いは `wrong-number`・`wrong-study`・`not-supported`・`overstated`・`uncertain` のどれかに分けます。
6. サイト・連載・講座では、文書どうしを比べます。
7. [15の評価項目](skills/medical-fact-check/references/checklist.md)を評価し、A〜F の点数を出します。
8. [敵対レビュー](skills/medical-fact-check/references/adversarial-review.md)で原稿を崩しにかかります。判定は KILL・MAJOR・MINOR・PASS です。KILL なら点数は D が上限で、MAJOR なら A になりません。
9. [レポートのひな形](skills/medical-fact-check/templates/report-template.md)でレポートを書きます。
10. 修正のあとは手順4からやり直します。3回で止め、残った問題を報告します。

[`skills/medical-fact-check/tests/seeded-errors/`](skills/medical-fact-check/tests/seeded-errors/) のテストには、上の記事と、わざと入れた8つの誤り、期待する指摘があります。

## CIで使う

[`examples/ci/evidentia.yml`](examples/ci/evidentia.yml) は GitHub Actions のワークフローの例です。プルリクエストで変わった Markdown ファイルに `check --fail-on-fabrication` を実行します。原稿のリポジトリの `.github/workflows/` に写して使います。

## ベンチマーク

[`benchmark/cases.jsonl`](benchmark/cases.jsonl) には、正しい段階がわかっている引用が22件あります。2026-12-15 の実行では、`check` が22件すべてで正しい段階を出しました（[benchmark/RESULTS.md](benchmark/RESULTS.md)）。どの引用にも DOI・PMID・arXiv ID・NCT番号・ISBN のどれかがあります。そのため、題名と著者だけの文献についてはこのセットから何も言えません。22件では誤検出率も出せません。`gate` と `claims` はこのセットでは測っていません。

`gate` には別のセットがあります。PubMed Central の文献一覧から集めた、識別子のない実在の文献400件と、その1か所だけを変えた写し1,034件です。2026-12-16 の実行では、400件のうち378件（94.5%）を正しい論文と確かめ、別の論文と取り違えたものは0件でした。止めた22件のうち、13件は文献のほうが目録の記録と違っていて、実在の論文を照合できなかったのは1件です。年か最初のページを変えた写しは1件も通さず、巻を変えた写しは147件中4件、題名の一語を変えた写しは150件中2件を通しました。雑誌名は比べていないので、雑誌名を変えた写しは148件すべて通します。測り方と、この数字で言えないことは [benchmark/RESULTS.md](benchmark/RESULTS.md) にあります。

## 制限事項

- `check` と `gate` が示すのは、文献が実在し、書誌が正しいことです。論文の中身は読みません。
- `claims` が持ってくるのは抄録です。全文の中の数字、表の中の用量、有料の壁の向こうにあるものは、人が確かめます。
- 書籍・診療ガイドライン・Webページは、人が確かめます。
- データベースにまだ入っていない新しい論文は、`check` で Tier 4 になることがあります。時間をおいてやり直してください。

## ロードマップ

- [x] 1回の `check` で複数のファイルを確かめ、まとめのレポートを出す
- [x] arXiv ID の確認、照合の記録、ローカルのキャッシュ
- [x] 台帳つきの公開前ゲート（`gate`・`confirm`）
- [x] 引いている文の横に抄録を並べる（`claims`）
- [ ] 公開した GitHub Action。いまはワークフローの例だけです。
- [ ] `evidentia-bench` を100件以上に増やし、モデルごとの捏造率を出す
- [ ] 診療科ごとのチェックリストをスキルに足す

進み具合は[ロードマップのIssue](https://github.com/kgraph57/evidentia/issues/2)で追えます。

## コントリビューション

Issue とプルリクエストを歓迎します。[CONTRIBUTING.md](CONTRIBUTING.md) を見てください。セキュリティの問題は [SECURITY.md](SECURITY.md) の方法で知らせてください。

## 作者について

**岡本賢（Ken Okamoto, MD）**。小児科専門医で、医療AIの起業家です。Evidentia は、AIを使って書いた医学の文章から、本物のエビデンスともっともらしい捏造を切り分けるという日々の課題から生まれました。

## ライセンス

[MIT](LICENSE)

> この *Evidentia*（引用を確かめる道具）は、同じ名前の家系図ソフトとは関係がありません。
