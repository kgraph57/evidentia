import { test } from 'node:test';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { expandGlob, runConfirm } from '../src/gate-cli.ts';
import assert from 'node:assert/strict';
import { compare, extractReferences, namesJournal, readable, unproven, verifyReference, type Lookup, type PaperRecord } from '../src/gate.ts';

const montelukast: PaperRecord = { id: 'pmid:15542792', pmid: '15542792', title: 'Montelukast reduces asthma exacerbations in 2- to 5-year-old children with intermittent asthma.', authors: ['Bisgaard H', 'Zielen S', 'Garcia-Garcia ML', 'Johnston SL'], years: [2005, 2004], volume: '171', issue: '4', firstPage: '315' };
const hematuriaInAdults: PaperRecord = { id: 'pmid:34233097', pmid: '34233097', title: 'Hematuria in Adults.', authors: ['Ingelfinger JR'], years: [2021], volume: '385', issue: '2', firstPage: '153' };
const testicular: PaperRecord = { id: 'pmid:34916342', pmid: '34916342', title: 'Neonatal testicular torsion.', authors: ['Kylat RI', 'Ahmed MN'], years: [2022], volume: '19', issue: '1', firstPage: '1' };
const febrile: PaperRecord = { id: 'pmid:30776077', title: 'A Clinical Prediction Rule to Identify Febrile Infants 60 Days and Younger at Low Risk for Serious Bacterial Infections.', authors: ['Kuppermann N', 'Dayan PS', 'Levine DA', 'Mahajan P'], years: [2019], volume: '173', issue: '4', firstPage: '342' };
const estrogen: PaperRecord = { id: 'pmid:10954759', doi: '10.1056/nejm200008243430801', title: 'Effects of estrogen replacement on the progression of coronary-artery atherosclerosis.', authors: ['Herrington DM'], years: [2000], volume: '343', issue: '8', firstPage: '522' };
const dayCare: PaperRecord = { id: 'pmid:10954761', doi: '10.1056/nejm200008243430803', title: 'Siblings, day-care attendance, and the risk of asthma and wheezing during childhood.', authors: ['Ball TM', 'Castro-Rodriguez JA'], years: [2000], volume: '343', issue: '8', firstPage: '538' };
const daviesPubmed: PaperRecord = { id: 'pmid:30002074', pmid: '30002074', doi: '10.1136/bmj.k601', title: 'Reading Mendelian randomisation studies: a guide, glossary, and checklist for clinicians.', authors: ['Davies NM', 'Holmes MV', 'Davey Smith G'], years: [2018], volume: '362', firstPage: 'k601' };
const friston: PaperRecord = { id: 'pmid:10988040', pmid: '10988040', title: 'Nonlinear responses in fMRI: the Balloon model, Volterra kernels, and other hemodynamics.', authors: ['Friston KJ', 'Mechelli A', 'Turner R', 'Price CJ'], years: [2000], volume: '12', issue: '4', firstPage: '466' };
const parvovirus: PaperRecord = { id: 'pmid:x', title: 'Human parvovirus B19: a review of clinical and epidemiological aspects in Brazil.', authors: ['Garcia RCNC', 'Leon LAA'], years: [2021], volume: '16', issue: '1', firstPage: '37' };
const amunts: PaperRecord = { id: 'pmid:34822267', pmid: '34822267', title: 'Brain research challenges supercomputing.', authors: ['Amunts K', 'Lippert T'], years: [2021], volume: '374', issue: '6571', firstPage: '1054' };
const daviesCrossref: PaperRecord = { id: 'doi:10.1136/bmj.k601', doi: '10.1136/bmj.k601', title: 'Reading Mendelian randomisation studies: a guide, glossary, and checklist for clinicians', authors: ['Davies', 'Holmes', 'Davey Smith'], years: [2018], firstPage: 'k601' };

const lookup = (...records: PaperRecord[]): Lookup => ({
  byPmid: async (p) => records.find((r) => r.pmid === p) ?? null,
  byDoi: async (d) => records.find((r) => r.doi === d) ?? null,
  search: async () => records,
});
const verify = async (line: string, ...records: PaperRecord[]) => verifyReference(extractReferences(line)[0]!, lookup(...records));

test('a correct reference is verified', async () => {
  const v = await verify('1. Bisgaard H, Zielen S, Garcia-Garcia ML, et al. Montelukast reduces asthma exacerbations in 2- to 5-year-old children with intermittent asthma. Am J Respir Crit Care Med. 2005;171(4):315-322.（解説）', montelukast);
  assert.deepEqual(v, { status: 'verified', id: 'pmid:15542792' });
});

test('invented co-authors behind a real first author are caught', async () => {
  const v = await verify('Bisgaard H, Skadhauge LR, Bønnelykke K, Seguret-Mace S. Montelukast reduces asthma exacerbations in 2- to 5-year-old children with intermittent asthma. Am J Respir Crit Care Med. 2005;171(4):315-322.', montelukast);
  assert.equal(v.status, 'mismatch');
  assert.match((v as { problems: string[] }).problems.join(), /Skadhauge, Bønnelykke, Seguret-Mace/);
});

test('co-authors in the wrong order are caught', async () => {
  const v = await verify('Kuppermann N, Mahajan P, Dayan PS, et al. A clinical prediction rule to identify febrile infants 60 days and younger at low risk for serious bacterial infections. JAMA Pediatr. 2019;173(4):342-351.', febrile);
  assert.equal(v.status, 'mismatch');
});

test('a common title by someone else does not pass', async () => {
  const v = await verify('Srinivasan A, Freund Y, Engel T. Neonatal testicular torsion. NeoReviews. 2020;21(7):e445-e451.', testicular);
  assert.notEqual(v.status, 'verified');
});

test('a title with one changed word does not pass', async () => {
  const v = await verify('Ingelfinger JR, et al. Hematuria in children. N Engl J Med. 2021;385(25):2368-2375.', hematuriaInAdults);
  assert.notEqual(v.status, 'verified');
});

test('a registered DOI that opens another paper is caught', async () => {
  const v = await verify('Ball TM, et al. Siblings, day-care attendance, and the risk of asthma and wheezing during childhood. N Engl J Med. 2000;343(8):538-543. doi:10.1056/NEJM200008243430801', estrogen, dayCare);
  assert.equal(v.status, 'mismatch');
  assert.match((v as { correct: string }).correct, /243430803/);
});

test('an unregistered DOI never passes, even beside a real paper', async () => {
  const v = await verify('Ball TM, et al. Siblings, day-care attendance, and the risk of asthma and wheezing during childhood. N Engl J Med. 2000;343(8):538-543. doi:10.1056/nejm999', dayCare);
  assert.equal(v.status, 'mismatch');
});

test('a retracted paper is blocked', async () => {
  const v = await verify('Ball TM, et al. Siblings, day-care attendance, and the risk of asthma and wheezing during childhood. N Engl J Med. 2000;343(8):538-543.', { ...dayCare, retracted: true });
  assert.equal(v.status, 'retracted');
});

test('supplement volumes match however they are written', () => {
  assert.deepEqual(compare('Rawlings AV, Harding CR. Moisturization and skin barrier function. Dermatol Ther. 2004;17(Suppl 1):43-48.', { id: 'x', title: 'Moisturization and skin barrier function.', authors: ['Rawlings AV', 'Harding CR'], years: [2004], volume: '17 Suppl 1', firstPage: '43' }), []);
});

test('a guideline in the reference list waits for a person', async () => {
  const v = await verify('## 参考文献\n\n1. 日本小児科学会. 日本小児科学会が推奨する予防接種スケジュール. 2026.');
  assert.equal(v.status, 'needs-person');
});

test('the offline gate fails on any changed or new reference', () => {
  const text = '## 参考文献\n\n1. Bisgaard H, et al. Montelukast reduces asthma exacerbations. Am J Respir Crit Care Med. 2005;171(4):315-322.';
  const key = extractReferences(text)[0]!.key;
  const ledger = { [key]: { status: 'verified' as const, source: 'pmid:15542792', date: '2026-12-13' } };
  assert.equal(unproven([{ file: 'a.md', text }], ledger).length, 0);
  assert.equal(unproven([{ file: 'a.md', text: text.replace('2005', '2006') }], ledger).length, 1);
});

test('several references packed into one line are read one by one', () => {
  const refs = extractReferences('## 7. 参考文献📚 【1】Warburton DE, Nicol CW, Bredin SS. Health benefits of physical activity: the evidence. CMAJ. 2006;174(6):801-809.【2】World Health Organization. Guidelines on physical activity and sedentary behaviour. 2020.【3】Lopez-Otin C, et al. The hallmarks of aging. Cell. 2013;153(6):1194-1217.');
  assert.deepEqual(refs.map((r) => r.kind), ['article', 'other', 'article']);
});

test('references inside a JSON content pack are read', () => {
  const pack = JSON.stringify({ id: 'q1', question: '2005;171(4):315', references: ['PubMed PMID 35978726 — Piotto L, et al. Ultrasound diagnosis of hypertrophic pyloric stenosis. 2022.'] });
  const refs = extractReferences(readable('q1.json', pack));
  assert.deepEqual(refs.map((r) => r.pmid), ['35978726']);
});

test('a bare identifier in prose waits for a person and shows what it opens', async () => {
  const v = await verify('| 16 | 中間期がん 1.55 対 1.76 | Lancet 2000 https://doi.org/10.1056/NEJM200008243430803 |', dayCare);
  assert.equal(v.status, 'needs-person');
  assert.match((v as { problems: string[] }).problems[0]!, /day-care/);
});

test('author, volume and page without a title are enough when they all match', async () => {
  const v = await verify('Ball TM, et al. N Engl J Med. 2000;343(8):538-543. doi:10.1056/NEJM200008243430803', dayCare);
  assert.equal(v.status, 'verified');
});

test('a record without a volume does not clear a volume that another record of the same paper contradicts', async () => {
  const v = await verify('Davies NM, Holmes MV, Davey Smith G. Reading Mendelian randomisation studies: A guide, glossary, and checklist for clinicians. BMJ. 2018;363:k601.', daviesPubmed, daviesCrossref);
  assert.equal(v.status, 'mismatch');
  assert.match((v as { problems: string[] }).problems.join(), /volume: 363/);
});

test('records of the same paper that agree verify, and a correction with its own DOI does not count against the paper', async () => {
  const line = 'Davies NM, Holmes MV, Davey Smith G. Reading Mendelian randomisation studies: A guide, glossary, and checklist for clinicians. BMJ. 2018;362:k601.';
  assert.equal((await verify(line, daviesPubmed, daviesCrossref)).status, 'verified');
  const correction: PaperRecord = { id: 'doi:10.1136/bmj-correction', doi: '10.1136/bmj-correction', title: 'Correction: Reading Mendelian randomisation studies: a guide, glossary, and checklist for clinicians', authors: [], years: [2018], volume: '362', firstPage: 'k3021' };
  assert.equal((await verify(line, correction, daviesCrossref)).status, 'verified');
});

test('a record that carries the year vouches for it when an ahead-of-print record of the same paper still says the year before', async () => {
  const aheadOfPrint: PaperRecord = { id: 'pmid:28967505', pmid: '28967505', doi: '10.1016/j.clgc.2017.09.002', title: 'Characterization of Glomus Tumors of the Kidney.', authors: ['Li R', 'Petros FG', 'Davis CJ Jr', 'Ward JF'], years: [2017] };
  const final: PaperRecord = { id: 'doi:10.1016/j.clgc.2017.09.002', doi: '10.1016/j.clgc.2017.09.002', title: 'Characterization of Glomus Tumors of the Kidney', authors: ['Li', 'Petros', 'Davis', 'Ward'], years: [2018], volume: '16', issue: '1', firstPage: 'e253' };
  const v = await verify('Li R, Petros FG, Davis Jr CJ, Ward JF. Characterization of glomus tumors of the kidney. Clin Genitourin Cancer. 2018;16(1):e253–56.', aheadOfPrint, final);
  assert.equal(v.status, 'verified');
});

test('a word changed late in the subtitle is caught', async () => {
  for (const [line, record] of [
    ['Davies NM, Holmes MV, Davey Smith G. Reading Mendelian randomisation studies: A guide, glossary, and nonlinear for clinicians. BMJ. 2018;362:k601.', daviesPubmed],
    ['Friston KJ, Mechelli A, Turner R et al. Nonlinear responses in fMRI: the Balloon model, Reading kernels, and other hemodynamics. Neuroimage 2000; 12: 466–77.', friston],
  ] as const) assert.notEqual((await verify(line, record)).status, 'verified', line);
});

test('a subtitle cut short, or a title cut short before the journal, still verifies', async () => {
  assert.equal((await verify('Friston KJ, Mechelli A, Turner R et al. Nonlinear responses in fMRI: the Balloon model, Volterra kernels. Neuroimage 2000; 12: 466–77.', friston)).status, 'verified');
  assert.equal((await verify('Friston KJ, Mechelli A, Turner R et al. Nonlinear responses in fMRI: the Balloon model, Neuroimage 2000; 12: 466–77.', friston)).status, 'verified');
  assert.equal((await verify('Garcia RCNC, Leon LAA. Human parvovirus B19: a review of clinical and epidemiological aspects. Future Microbiol. 2021;16(1):37-50.', parvovirus)).status, 'verified');
});

test('a title cut short at a full stop verifies even when the journal shares a word with the rest of the title', async () => {
  const aspirin: PaperRecord = { id: 'pmid:y', title: 'Effect of aspirin on cardiovascular events and bleeding in the healthy elderly patients with diabetes mellitus.', authors: ['Zhang C', 'Sun A'], years: [2010], volume: '87', issue: '2', firstPage: '211' };
  assert.equal((await verify('Zhang C, Sun A. Effect of aspirin on cardiovascular events and bleeding in the healthy elderly. Diabetes Care. 2010;87(2):211-218.', aspirin)).status, 'verified');
  assert.notEqual((await verify('Zhang C, Sun A. Effect of aspirin on cardiovascular events and bleeding in the healthy elderly, adults with diabetes insipidus. Diabetes Care. 2010;87(2):211-218.', aspirin)).status, 'verified');
});

test('a short title with a changed word is caught', async () => {
  const v = await verify('Amunts K, Lippert T. Brain prevalence challenges supercomputing. Science 2021; 374: 1054–5.', amunts);
  assert.notEqual(v.status, 'verified');
});

test('author, year and page still verify a reference that writes no title', async () => {
  assert.deepEqual(await verify('Amunts K, et al. Science 2021;374:1054.', amunts), { status: 'verified', id: 'pmid:34822267' });
});

test('a record that shares only an author name does not verify', async () => {
  const thesis: PaperRecord = { id: 'doi:10.70675/95aa5361zb69ez4251z8f52zdb68cf9af526', doi: '10.70675/95aa5361zb69ez4251z8f52zdb68cf9af526', title: 'Development of a computational and neuroinformatics framework for large-scale brain modelling', authors: ['Sanz Leon'], years: [] };
  const v = await verify('Sanz Leon K, Lippert T. Brain research challenges supercomputing. Science 2021; 374: 1054–5.', amunts, thesis);
  assert.notEqual(v.status, 'verified');
});

test('a sparse record verifies on a matching title alone, and an author with the identifier of the paper still verifies', async () => {
  const sparse: PaperRecord = { id: 'doi:10.1126/science.abl8519', doi: '10.1126/science.abl8519', title: 'Brain research challenges supercomputing', authors: ['Amunts', 'Lippert'], years: [] };
  assert.deepEqual(await verify('Amunts K, Lippert T. Brain research challenges supercomputing. Science 2021; 374: 1054–5.', sparse), { status: 'verified', id: 'doi:10.1126/science.abl8519' });
  assert.equal((await verify('Ball TM, et al. N Engl J Med. 2000. doi:10.1056/NEJM200008243430803', dayCare)).status, 'verified');
});

test('a committee as author is not taken for an invented person', () => {
  const rec: PaperRecord = { id: 'x', title: 'Febrile seizures: clinical practice guideline for the long-term management of the child with simple febrile seizures.', authors: ['Steering Committee on Quality Improvement and Management, Subcommittee on Febrile Seizures American Academy of Pediatrics'], years: [2008], volume: '121', issue: '6', firstPage: '1281' };
  assert.deepEqual(compare('Steering Committee on Quality Improvement and Management, Subcommittee on Febrile Seizures. Febrile seizures: clinical practice guideline for the long-term management of the child with simple febrile seizures. Pediatrics. 2008;121(6):1281-1286.', rec), []);
});

test('a long title written up to a natural stop passes, a title with other words after it does not', () => {
  const rec: PaperRecord = { id: 'x', title: 'Human parvovirus B19: a review of clinical and epidemiological aspects in Brazil.', authors: ['Garcia RCNC', 'Leon LAA'], years: [2021], volume: '16', issue: '1', firstPage: '37' };
  assert.deepEqual(compare('Garcia RCNC, Leon LAA. Human parvovirus B19: a review of clinical and epidemiological aspects. Future Microbiol. 2021;16(1):37-50.', rec), []);
  assert.deepEqual(compare('Garcia RCNC, Leon LAA. Human parvovirus B19: a review of clinical and epidemiological aspects in Japanese children. Future Microbiol. 2021;16(1):37-50.', rec), ['title']);
});

test('a Japanese article outside the registries waits for a person', async () => {
  const v = await verify('1. 村上睦美. 学校検尿の歴史と成果. 日本小児腎臓病学会雑誌. 2003; 16(1): 1-7.');
  assert.equal(v.status, 'needs-person');
});

test('references joined with hyphens in one line are split', () => {
  const refs = extractReferences('## 8. 関連論文🔍- Personalized nutrition by prediction of glycemic responses. Cell (2015) https://pubmed.ncbi.nlm.nih.gov/26590418/- Effects of a personalized nutrition program on cardiometabolic health. Nature Medicine (2024) https://pubmed.ncbi.nlm.nih.gov/38714898/');
  assert.deepEqual(refs.map((r) => r.pmid), ['26590418', '38714898']);
});

test('British spelling and hyphens do not count as a different title', () => {
  const rec: PaperRecord = { id: 'x', title: 'Repeated testing improves long-term retention relative to repeated study: a randomised controlled trial.', authors: ['Larsen DP'], years: [2009], volume: '43', firstPage: '1174' };
  assert.deepEqual(compare('Larsen DP, et al. Repeated testing improves long term retention relative to repeated study: a randomized controlled trial. Med Educ. 2009;43(12):1174-1181.', rec), []);
});

test('real references that used to be stopped by mistake pass', () => {
  const frontiers: PaperRecord = { id: 'x', title: "Symptomatic Meckel's Diverticulum in Pediatric Patients-Case Reports and Systematic Review of the Literature.", authors: ['Keese D', 'Rolle U'], years: [2019], doi: '10.3389/fped.2019.00267', volume: '7', firstPage: '267' };
  assert.deepEqual(compare("Symptomatic Meckel's Diverticulum in Pediatric Patients—Case Reports and Systematic Review of the Literature https://www.frontiersin.org/journals/pediatrics/articles/10.3389/fped.2019.00267/full", frontiers), []);
  const aap: PaperRecord = { id: 'x', title: 'Abusive head trauma in infants and children.', authors: ['Christian CW', 'Block R', 'Committee on Child Abuse and Neglect', 'American Academy of Pediatrics'], years: [2009], volume: '123', issue: '5', firstPage: '1409' };
  assert.deepEqual(compare('Christian CW, Block R, Committee on Child Abuse and Neglect. Abusive head trauma in infants and children. Pediatrics. 2009;123(5):1409-1411.', aap), []);
  const cochrane: PaperRecord = { id: 'x', title: 'Topical treatments for cutaneous warts.', authors: ['Kwok CS', 'Gibbs S'], years: [2012], volume: '2012', issue: '9', firstPage: 'CD001781' };
  assert.deepEqual(compare('Kwok CS, et al. Topical treatments for cutaneous warts. Cochrane Database Syst Rev. 2012;9:CD001781.', cochrane), []);
  const supplement: PaperRecord = { id: 'x', title: 'Activity of serotonergic neurons in behaving animals.', authors: ['Jacobs BL', 'Fornal CA'], years: [1999], volume: '21', issue: '2 Suppl', firstPage: '9S' };
  assert.deepEqual(compare('Jacobs BL, Fornal CA. Activity of serotonergic neurons in behaving animals. Neuropsychopharmacology. 1999;21(2 Suppl):9S-15S.', supplement), []);
  const listed: PaperRecord = { id: 'x', title: 'Brain-gut-microbiota interactions in sleep disorders.', authors: ['Wang Z', 'Wu Y', 'Lu L'], years: [2025] };
  assert.deepEqual(compare('論文タイトル：Brain-gut-microbiota interactions in sleep disorders- 著者：Zhe Wang（第一）, Lin Lu（最終）- 雑誌：Brain Medicine, 2025', listed), []);
});

test('an invented coauthor beside a committee is still caught', () => {
  const aap: PaperRecord = { id: 'x', title: 'Abusive head trauma in infants and children.', authors: ['Christian CW', 'Block R', 'Committee on Child Abuse and Neglect'], years: [2009], volume: '123', issue: '5', firstPage: '1409' };
  assert.deepEqual(compare('Christian CW, Tanaka K, Committee on Child Abuse and Neglect. Abusive head trauma in infants and children. Pediatrics. 2009;123(5):1409-1411.', aap), ['authors: Tanaka']);
});

test('a hyphen after a short number does not split a title', () => {
  const refs = extractReferences('参考文献\n1. Roskam I, et al. Parental Burnout Around the Globe: a 42-Country Study. Affect Sci. 2021;2(1):58-79.');
  assert.equal(refs.length, 1);
  assert.match(refs[0]!.raw, /^Roskam/);
});

test('an agency as author and an MMWR series number pass', () => {
  const mmwr: PaperRecord = { id: 'x', title: 'Measles Update - United States, January 1-April 17, 2025.', authors: ['Mathis AD', 'Raines K'], years: [2025], volume: '74', issue: '14', firstPage: '232' };
  assert.deepEqual(compare('Centers for Disease Control and Prevention. Measles Update　United States, January 1–April 17, 2025. MMWR Morb Mortal Wkly Rep. 2025;74(14):232-238.', mmwr), []);
  const flu: PaperRecord = { id: 'x', title: 'Prevention and Control of Seasonal Influenza with Vaccines', authors: ['Grohskopf LA'], years: [2023], volume: '72', issue: '2', firstPage: '1' };
  assert.deepEqual(compare('Grohskopf LA, et al. Prevention and Control of Seasonal Influenza with Vaccines. MMWR Recomm Rep. 2023;72(No. RR-2):1-25.', flu), []);
});

test('a date with month and day before the volume is still a journal article', () => {
  const [ref] = extractReferences('- Koşar ŞN, Koz M, Yiğit Z. Effects of Sodium Citrate Ingestion on Repeated Sprint Ability in Male Soccer Players. J Strength Cond Res. 2024 Jan 1;38(1):101-106.');
  assert.equal(ref!.kind, 'article');
});

test('APA, Cochrane without a volume, year-last and unnumbered papers are all articles', () => {
  for (const line of [
    '- Holwerda, H. R., et al. (2018). No differences between soy vs whey protein on gains in muscle mass and strength. Int J Sport Nutr Exerc Metab., 28(4), 386–397.•',
    '- Russell KF, et al. Glucocorticoids for croup. Cochrane Database Syst Rev. 2011;(1):CD001955.',
    '- 出羽彩ほか. 腎移植後パルボウイルスB19感染による赤芽球癆を発症した一例. 移植 55(3):325-330, 2020.',
    '- Tessier A-J, Wang F, et al. Optimal dietary patterns for healthy aging. Nature Medicine. 2025.',
    '- Nori H, King N, McKinney SM, et al. Capabilities of GPT-4 on Medical Challenge Problems. arXiv:2303.13375. 2023.',
  ]) assert.equal(extractReferences(`## References\n${line}`)[0]!.kind, 'article', line);
  assert.equal(extractReferences('## References\n- Palmer LS, Palmer JS. Management of abnormalities of the external genitalia in boys. In: Kliegman RM, et al., eds. Nelson Textbook of Pediatrics. 21st ed. Elsevier; 2020.')[0]!.kind, 'other');
});

test('an APA reference is compared on volume, issue and page', () => {
  const rec: PaperRecord = { id: 'x', title: 'Prospective study of the association between sleep-disordered breathing and hypertension.', authors: ['Peppard PE', 'Young T'], years: [2000], volume: '342', issue: '19', firstPage: '1378' };
  assert.deepEqual(compare('Peppard, P. E., et al. (2000). Prospective study of the association between sleep-disordered breathing and hypertension. New England Journal of Medicine, 342(19), 1378–1384.•', rec), []);
  assert.deepEqual(compare('Peppard, P. E., et al. (2000). Prospective study of the association between sleep-disordered breathing and hypertension. New England Journal of Medicine, 343(19), 1378–1384.•', rec), ['volume: 343']);
});

const kindOf = (line: string) => extractReferences(`## References\n- ${line}`)[0]?.kind;

test('Science and Nature style, volume, pages (year), is an article compared on volume and page', () => {
  const science = 'S. O. Dodonova, F. Zhu, C. Dienemann, J. Taipale, P. Cramer, Nucleosome-bound SOX2 and SOX11 structures elucidate pioneer factor function. Nature 580, 669–672 (2020).';
  const sox: PaperRecord = { id: 'x', title: 'Nucleosome-bound SOX2 and SOX11 structures elucidate pioneer factor function.', authors: ['Dodonova SO', 'Zhu F', 'Dienemann C', 'Taipale J', 'Cramer P'], years: [2020], volume: '580', issue: '7805', firstPage: '669' };
  assert.equal(kindOf(science), 'article');
  assert.deepEqual(compare(science, sox), []);
  assert.deepEqual(compare(science.replace('580,', '581,'), sox), ['volume: 581']);
  assert.deepEqual(compare(science.replace('669–', '696–'), sox), ['page: 696']);
  const withIssue = 'J. Pujols, S. Peña-Díaz, I. Pallarès et al., “ Chemical chaperones as novel drugs for Parkinson\'s disease,” Trends Mol. Med. 26(4), 408–421 (2020).';
  const chaperones: PaperRecord = { id: 'x', title: "Chemical Chaperones as Novel Drugs for Parkinson's Disease.", authors: ['Pujols J', 'Peña-Díaz S', 'Pallarès I', 'Ventura S'], years: [2020], volume: '26', issue: '4', firstPage: '408' };
  assert.deepEqual(compare(withIssue, chaperones), []);
  assert.deepEqual(compare(withIssue.replace('26(4)', '26(5)'), chaperones), ['issue: 5']);
  const glued = 'Ali, S. S., Zagklis, D., Kornaros, M. & Sun, J. Cobalt oxide nanoparticles as a new strategy for enhancing methane production from anaerobic digestion of noxious aquatic weeds. Bioresour. Technol.368, 128308. (2023).';
  const cobalt: PaperRecord = { id: 'x', title: 'Cobalt oxide nanoparticles as a new strategy for enhancing methane production from anaerobic digestion of noxious aquatic weeds.', authors: ['Ali SS', 'Zagklis D', 'Kornaros M', 'Sun J'], years: [2023, 2022], volume: '368', firstPage: '128308' };
  assert.deepEqual(compare(glued, cobalt), []);
  assert.deepEqual(compare(glued.replace('(2023)', '(2021)'), cobalt), ['year: 2021']);
  assert.equal(kindOf('World Health Organization. Measles fact sheet. Updated December 5, 2024 (2024).'), 'other');
  assert.equal(kindOf('National Research Council. Dietary reference intakes, vol. 3, pp. 45–67 (2005).'), 'other');
});

test('the year after the authors, then volume(issue): pages at the end, is an article compared on volume and page', () => {
  const springer = 'Barker ED, Oliver BR, Maughan B (2010) Co-occurring problems of early onset persistent, childhood limited, and adolescent onset conduct problem youth. J Child Psychol Psychiatry 51(11):1217–1226.';
  const barker: PaperRecord = { id: 'x', title: 'Co-occurring problems of early onset persistent, childhood limited, and adolescent onset conduct problem youth.', authors: ['Barker ED', 'Oliver BR', 'Maughan B'], years: [2010], volume: '51', issue: '11', firstPage: '1217' };
  assert.equal(kindOf(springer), 'article');
  assert.deepEqual(compare(springer, barker), []);
  assert.deepEqual(compare(springer.replace('51(11)', '52(11)'), barker), ['volume: 52']);
  assert.deepEqual(compare(springer.replace(':1217', ':1271'), barker), ['page: 1271']);
  const noIssue = 'Mao W et al (2020) Cystatin C in evaluating renal function in ureteral calculi hydronephrosis in adults. Kidney Blood Press Res 45:109–121';
  const cystatin: PaperRecord = { id: 'x', title: 'Cystatin C in Evaluating Renal Function in Ureteral Calculi Hydronephrosis in Adults.', authors: ['Mao W', 'Liu S', 'Wang K'], years: [2020, 2019], volume: '45', issue: '1', firstPage: '109' };
  assert.equal(kindOf(noIssue), 'article');
  assert.deepEqual(compare(noIssue, cystatin), []);
  assert.deepEqual(compare(noIssue.replace('45:109', '45:190'), cystatin), ['page: 190']);
  const asm = 'Lorenzen, I., J. Lokau, Y. Korpys, M. Oldefest, C. M. Flynn, U. Künzel, C. Garbers, M. Freeman, J. Grötzinger, S. Düsterhöft, et al. 2016. Control of ADAM17 activity by regulation of its cellular localisation. Sci. Rep. 6: 35067.';
  const adam17: PaperRecord = { id: 'x', title: 'Control of ADAM17 activity by regulation of its cellular localisation.', authors: ['Lorenzen I', 'Lokau J', 'Korpys Y', 'Oldefest M', 'Flynn CM', 'Künzel U', 'Garbers C', 'Freeman M', 'Grötzinger J', 'Düsterhöft S'], years: [2016], volume: '6', firstPage: '35067' };
  assert.equal(kindOf(asm), 'article');
  assert.deepEqual(compare(asm, adam17), []);
  assert.deepEqual(compare(asm.replace('6: 35067', '7: 35067'), adam17), ['volume: 7']);
  const frontiers = 'WHO: recommended definitions, terminology and format for statistical tables related to the perinatal period and use of a new certificate for cause of perinatal deaths. Modifications recommended by FIGO as amended October 14, 1976. Acta Obstet Gynecol Scand. (1977) 56:247–53.';
  const who: PaperRecord = { id: 'x', title: 'WHO: recommended definitions, terminology and format for statistical tables related to the perinatal period and use of a new certificate for cause of perinatal deaths. Modifications recommended by FIGO as amended October 14, 1976.', authors: [], years: [1977], volume: '56', issue: '3', firstPage: '247' };
  assert.equal(kindOf(frontiers), 'article');
  assert.deepEqual(compare(frontiers, who), []);
  assert.deepEqual(compare(frontiers.replace('(1977)', '(1978)'), who), ['year: 1978']);
  assert.equal(kindOf('Smith J (2010) Pediatric emergency medicine, 2nd edn. Elsevier, Philadelphia, pp 45–67'), 'other');
});

test('the year after the authors, then volume, pages at the end, is an article compared on volume and page', () => {
  const febs = 'Pylayeva‐Gupta Y, Grabocka E and Bar‐Sagi D (2011) RAS oncogenes: weaving a tumorigenic web. Nat Rev Cancer 11, 761–774.';
  const ras: PaperRecord = { id: 'x', title: 'RAS oncogenes: weaving a tumorigenic web.', authors: ['Pylayeva-Gupta Y', 'Grabocka E', 'Bar-Sagi D'], years: [2011], volume: '11', issue: '11', firstPage: '761' };
  assert.equal(kindOf(febs), 'article');
  assert.deepEqual(compare(febs, ras), []);
  assert.deepEqual(compare(febs.replace('11, 761', '12, 761'), ras), ['volume: 12']);
  assert.deepEqual(compare(febs.replace('761–', '716–'), ras), ['page: 716']);
  const articleNumber = 'Chiappa M, Petrella S, Damia G, Broggini M, Guffanti F and Ricci F (2022) Present and future perspective on PLK1 inhibition in cancer treatment. Front Oncol 12, 903016.';
  const plk1: PaperRecord = { id: 'x', title: 'Present and Future Perspective on PLK1 Inhibition in Cancer Treatment.', authors: ['Chiappa M', 'Petrella S', 'Damia G', 'Broggini M', 'Guffanti F', 'Ricci F'], years: [2022], volume: '12', firstPage: '903016' };
  assert.deepEqual(compare(articleNumber, plk1), []);
  assert.deepEqual(compare(articleNumber.replace('903016', '903061'), plk1), ['page: 903061']);
  assert.equal(kindOf('World Health Organization (2021) Measles fact sheet. Accessed March 3, 2021.'), 'other');
});

test('a date with a clock time is not a reference', () => {
  assert.deepEqual(extractReferences('# 題\n\n**公開日:** Fri, 01 Aug 2025 06:00:00 +0900\n\n本文です。\n'), []);
  assert.deepEqual(extractReferences('Published: August 1, 2025, 18:30:05 GMT\n'), []);
  assert.deepEqual(extractReferences('Updated 1 Aug 2025 at 6:00:00 by the editor.\n'), []);
  assert.equal(kindOf("Lagunas-Rangel FA. Deciphering the whale's secrets to have a long life. Exp Gerontol. 2021:151:111425."), 'article');
  assert.equal(kindOf('Smith J, Doe A. Sleep and recovery in athletes. PLoS One. 2016 Jan 5:11(1):e0146000.'), 'article');
  assert.equal(kindOf('Smith J, Doe A. Sleep and recovery in athletes. J Sleep. 2016 Jan 5:18:22.'), 'article');
});

test('Vancouver with a colon after the year is an article compared on year, volume and page', () => {
  const colon = 'Deciphering Developmental Disorders Study. Large-scale discovery of novel genetic causes of developmental disorders. Nature. 2015:519(7542):223–228.';
  const ddd: PaperRecord = { id: 'x', title: 'Large-scale discovery of novel genetic causes of developmental disorders.', authors: ['Deciphering Developmental Disorders Study'], years: [2015, 2014], volume: '519', issue: '7542', firstPage: '223' };
  assert.equal(kindOf(colon), 'article');
  assert.deepEqual(compare(colon, ddd), []);
  assert.deepEqual(compare(colon.replace(':223', ':232'), ddd), ['page: 232']);
  assert.deepEqual(compare(colon.replace('2015:519', '2015:591'), ddd), ['volume: 591']);
  const ratio = 'Ono K, Sato T. Outcomes of surgery in 2020: 1:1 propensity matched cohorts. J Surg Res. 2021;12(3):45-50.';
  const surgery: PaperRecord = { id: 'x', title: 'Outcomes of surgery in 2020: 1:1 propensity matched cohorts.', authors: ['Ono K', 'Sato T'], years: [2021], volume: '12', issue: '3', firstPage: '45' };
  assert.deepEqual(compare(ratio, surgery), []);
});

test('a supplement written between volume and issue is read', () => {
  const suppl = 'Delany‐Moretlwe S, Flexner C, Bauermeister JA. Advancing use of long‐acting and extended delivery HIV prevention and treatment regimens. J Int AIDS Soc. 2023;26 Suppl 2(Suppl 2):e26126.';
  const regimens: PaperRecord = { id: 'x', title: 'Advancing use of long-acting and extended delivery HIV prevention and treatment regimens.', authors: ['Delany-Moretlwe S', 'Flexner C', 'Bauermeister JA'], years: [2023], volume: '26 Suppl 2', issue: 'Suppl 2', firstPage: 'e26126' };
  assert.equal(kindOf(suppl), 'article');
  assert.deepEqual(compare(suppl, regimens), []);
  assert.deepEqual(compare(suppl.replace('2023;26', '2023;27'), regimens), ['volume: 27']);
  assert.deepEqual(compare(suppl.replace('e26126', 'e26162'), regimens), ['page: e26162']);
});

test('author initials and journal words are not read as a publisher', () => {
  assert.equal(kindOf('Barker ED, Oliver BR, Maughan B. Co-occurring problems of early onset persistent, childhood limited, and adolescent onset conduct problem youth. J Child Psychol Psychiatry. 2010.'), 'article');
  assert.equal(kindOf('Mao W, et al. Cystatin C in evaluating renal function in ureteral calculi hydronephrosis in adults. Kidney Blood Press Res. 2020.'), 'article');
  assert.equal(kindOf('Yamashita K, et al. Testicular Leydig cells express Klk21, a tissue kallikrein. Biol Reprod. 2015.'), 'article');
  assert.equal(kindOf('Fleisher GR, Ludwig S, eds. Textbook of Pediatric Emergency Medicine. 6th ed. 2010.'), 'other');
  assert.equal(kindOf('Paller AS, Mancini AJ. Pediatric dermatology. Oxford University Press; 2010.'), 'other');
  assert.equal(kindOf('Smith J, et al. Pediatric dermatology. In press. 2024.'), 'other');
});

test('four initials, initials before the surname, and a typeset hyphen in a surname still name a person', () => {
  assert.equal(kindOf('Holman CDAJ, Bass AJ, Rouse IL, Hobbs MST. Population-based linkage of health records in Western Australia: development of a health services research linked database. Aust N Z J Public Health. 1999.'), 'article');
  assert.equal(kindOf('S. O. Dodonova, F. Zhu, C. Dienemann, J. Taipale, P. Cramer, Nucleosome-bound SOX2 and SOX11 structures elucidate pioneer factor function. Nature (2020).'), 'article');
  assert.equal(kindOf('Pylayeva‐Gupta Y, Grabocka E, Bar‐Sagi D. RAS oncogenes: weaving a tumorigenic web. Nat Rev Cancer. 2011.'), 'article');
  assert.equal(kindOf('U.S. Food and Drug Administration. Pediatric study plans: guidance for industry. 2020.'), 'other');
});

test('hyphenated initials written with a full stop are initials, not authors', () => {
  const apa = 'Lin, J.‐S., Lin, K.‐C., Jiang, W.‐W., & Lee, T.‐T. (2007). An exploration of nursing informatics competency and satisfaction related to network education. Journal of Nursing Research, 15(1), 54–66.';
  const nursing: PaperRecord = { id: 'x', title: 'An exploration of nursing informatics competency and satisfaction related to network education.', authors: ['Lin JS', 'Lin KC', 'Jiang WW', 'Lee TT'], years: [2007], volume: '15', issue: '1', firstPage: '54' };
  assert.deepEqual(compare(apa, nursing), []);
  assert.deepEqual(compare(apa.replace(/‐/g, '-'), nursing), []);
  assert.deepEqual(compare(apa.replace('Jiang', 'Tanaka'), nursing), ['authors: Tanaka']);
});

test('an APA ellipsis stands for the authors left out before the last one', () => {
  const apa = 'Robinson, E. C., Garcia, K., Glasser, M. F., Chen, Z., Coalson, T. S., Makropoulos, A., Bozek, J., Wright, R., Schuh, A., Webster, M., Hutter, J., Price, A., Cordero Grande, L., Hughes, E., Tusor, N., Bayly, P. V., Van Essen, D. C., Smith, S. M., Edwards, A. D., …, Rueckert, D. (2018). Multimodal surface matching with higher-order smoothness constraints. NeuroImage, 167, 453–465.';
  const msm: PaperRecord = { id: 'x', title: 'Multimodal surface matching with higher-order smoothness constraints.', authors: ['Robinson EC', 'Garcia K', 'Glasser MF', 'Chen Z', 'Coalson TS', 'Makropoulos A', 'Bozek J', 'Wright R', 'Schuh A', 'Webster M', 'Hutter J', 'Price A', 'Cordero Grande L', 'Hughes E', 'Tusor N', 'Bayly PV', 'Van Essen DC', 'Smith SM', 'Edwards AD', 'Hajnal J', 'Jenkinson M', 'Glocker B', 'Rueckert D'], years: [2018, 2017], volume: '167', firstPage: '453' };
  assert.deepEqual(compare(apa, msm), []);
  assert.deepEqual(compare(apa.replace('…,', '. . .'), msm), []);
  assert.deepEqual(compare(apa.replace('Rueckert', 'Tanaka'), msm), ['authors: Tanaka']);
  assert.match(compare(apa.replace('Rueckert, D.', 'Glocker, B.'), msm).join(), /^author order: .*Glocker$/);
});

test('a registry or a project written as a group author is not taken for an invented person', () => {
  const registry = 'Todo, K., Sakai, N., Imamura, H., Yamagami, H., Adachi, H., & Kono, T., Investigators, Kcgh‐Csc Registry. (2019). Successful reperfusion with endovascular therapy has beneficial effects on long‐term outcome beyond 90 days. Cerebrovascular Diseases, 47(3–4), 127–134.';
  const reperfusion: PaperRecord = { id: 'x', title: 'Successful Reperfusion with Endovascular Therapy Has Beneficial Effects on Long-Term Outcome Beyond 90 Days.', authors: ['Todo K', 'Sakai N', 'Imamura H', 'Yamagami H', 'Adachi H', 'Kono T', 'Kobayashi J', 'KCGH-CSC Registry Investigators'], years: [2019], volume: '47', issue: '3-4', firstPage: '127' };
  assert.deepEqual(compare(registry, reperfusion), []);
  assert.deepEqual(compare(registry.replace('Sakai', 'Tanaka'), reperfusion), ['authors: Tanaka']);
  const project = 'S. N. Gröbner, B. C. Worst, H. Witt; ICGC PedBrain-Seq Project; ICGC MMML-Seq Project, B. Burkhardt, S. M. Pfister, The landscape of genomic alterations across childhood cancers. Nature 555, 321–327 (2018).';
  const landscape: PaperRecord = { id: 'x', title: 'The landscape of genomic alterations across childhood cancers.', authors: ['Gröbner SN', 'Worst BC', 'Witt H', 'ICGC PedBrain-Seq Project', 'ICGC MMML-Seq Project', 'Burkhardt B', 'Pfister SM'], years: [2018], volume: '555', issue: '7696', firstPage: '321' };
  assert.deepEqual(compare(project, landscape), []);
  assert.deepEqual(compare(project.replace('Burkhardt', 'Tanaka'), landscape), ['authors: Tanaka']);
});

test('a legacy entry never covers a journal article', () => {
  const text = '## References\n- Russell KF, et al. Glucocorticoids for croup. Cochrane Database Syst Rev. 2011;(1):CD001955.';
  const [ref] = extractReferences(text);
  assert.equal(unproven([{ file: 'a.md', text }], { [ref!.key]: { status: 'legacy', source: '', date: '2026-12-13' } }).length, 1);
});

test('an invented paper without volume or page is still an article', () => {
  const kind = (line: string) => extractReferences(`## 参考文献\n- ${line}`)[0]?.kind;
  assert.equal(kind('Roe, L. “Cognitive Biases at the End of Life: A Systematic Review.” Psycho-Oncology Letters, 2019.'), 'article');
  assert.equal(kind('Faigenbaum AD, Myer GD. Resistance training among young athletes: safety, efficacy and injury prevention effects. Br J Sports Med, 2010.'), 'article');
  assert.equal(kind('Corona G, et al. European Urology, 2014.'), 'article');
  assert.equal(kind('Kaufman J. The First 20 Hours: How to Learn Anything… Fast! Penguin; 2013.'), 'other');
  assert.equal(kind('World Health Organization. Measles Fact Sheet. WHO; 2024.'), 'other');
});

test('every way these sites title a reference list is read, and a heading about searching is not', () => {
  const count = (h: string) => extractReferences(`${h}\n\n- 厚生労働省. 保育所における感染症対策ガイドライン（2018年改訂版）. https://www.mhlw.go.jp/x.pdf`).length;
  for (const h of ['## 参考', '## 参考資料', '### 参考リンク（港区公式サイト）', '## 主張ごとの出典', '## 出典と編集注', '## 主張と出典・編集注', '## この原稿の参照資料', '## Sources & Further Reading', '## 11. 参考文献・引用', '## 7. 参考文献📚', '## 参考・出典', '### References']) assert.equal(count(h), 1, h);
  for (const h of ['## 1. 文献検索と整理', '## 5. 出典を開いて確認する', '## 文献レビュー作成支援プロンプト', '## 参考にしたいリポジトリ', '## 情報源の明示', '## ソース登録']) assert.equal(count(h), 0, h);
});

test('a source or a quotation written as an MDX card is a reference, and changing the quoted words needs a new check', () => {
  const card = (quote: string) => extractReferences(`本文\n\n<QuoteCard\n  quote="${quote}"\n  author="Jane Roe"\n  source="Blog"\n  url="https://example.org/a"\n/>`);
  assert.equal(card('We tested it for a week.').length, 1);
  assert.notEqual(card('We tested it for a week.')[0]!.key, card('We tested it for a year.')[0]!.key);
  const [r] = extractReferences('## 参考\n\n<ResourceCard compact\n  type="website"\n  title="データの取り扱い"\n  url="https://example.org/data"\n  description="保持期間。"\n  source="Docs"\n/>');
  assert.equal(r?.raw, 'データの取り扱い. Docs. https://example.org/data');
  const [paper] = extractReferences('<ResourceCard type="paper" authors="Roe J, et al." title="A trial of one thing in many people" source="BMJ" year="2024" url="https://doi.org/10.1136/bmj.1" />');
  assert.equal(paper?.kind, 'article');
  assert.equal(extractReferences('<ResourceCard title="次のレッスンへ進むカードです" url="/learn/next-lesson" />').length, 0);
  assert.equal(extractReferences('```mdx\n<ResourceCard title="見本のカードの書き方です" url="https://example.org/x" />\n```').length, 0);
});

test('a quoted glob finds the files under every folder, and nothing else', () => {
  const root = mkdtempSync(`${tmpdir()}/evidentia-glob-`);
  mkdirSync(`${root}/articles/2026`, { recursive: true });
  for (const name of ['articles/a.md', 'articles/2026/b.md', 'articles/2026/c.mdx', 'articles/notes.txt']) writeFileSync(`${root}/${name}`, '');
  assert.deepEqual(expandGlob(`${root}/articles/**/*.md`).sort(), [`${root}/articles/2026/b.md`, `${root}/articles/a.md`]);
  assert.deepEqual(expandGlob(`${root}/articles/*.md`), [`${root}/articles/a.md`]);
  assert.deepEqual(expandGlob(`${root}/articles/2026/?.mdx`), [`${root}/articles/2026/c.mdx`]);
  assert.deepEqual(expandGlob(`${root}/missing/*.md`), []);
});

test('confirm records into a ledger file that exists but is empty', () => {
  const ledger = `${mkdtempSync(`${tmpdir()}/evidentia-ledger-`)}/ledger.json`;
  writeFileSync(ledger, '');
  assert.equal(runConfirm(['0123456789abcdef', '--ledger', ledger, '--source', 'https://example.org/guideline', '--by', 'editor']), 0);
  assert.equal(JSON.parse(readFileSync(ledger, 'utf8'))['0123456789abcdef'].status, 'confirmed');
});

test('a title that starts with The after et al. does not turn The into an author', async () => {
  const burden: PaperRecord = { id: 'pmid:14635557', pmid: '14635557', title: 'Initial burden of disease estimates for South Africa, 2000.', authors: ['Bradshaw D', 'Groenewald P', 'Laubscher R', 'Nannan N', 'Nojilana B', 'Norman R'], years: [2003], volume: '93', issue: '9', firstPage: '682' };
  assert.deepEqual(await verify('Bradshaw D, Groenewald P, Laubscher R, et al. The initial burden of disease estimates for South Africa. S Afr Med J. 2003;93(9):682–688.', burden), { status: 'verified', id: 'pmid:14635557' });
});

test('a paper found by author, year and volume with one title word off is a mismatch that shows the record, not a paper that does not exist', async () => {
  const nocardiosis: PaperRecord = { id: 'pmid:36526261', pmid: '36526261', title: 'Risk Factors and Outcomes of Nocardiosis in Hematopoietic Stem Cell Transplantation Recipients.', authors: ['Yetmar ZA', 'Thoendel MJ', 'Bosch W', 'Seville MT', 'Hogan WJ', 'Beam E'], years: [2023], volume: '29', issue: '3', firstPage: '206.e1' };
  const v = await verify('Yetmar ZA, Thoendel MJ, Bosch W, Seville MT, Hogan WJ, Beam E. Risk factors and outcomes of nocardiosis in hematopoietic stem cell transplant recipients. Transplant Cell Ther 2023; 29:206.e1–e7.', nocardiosis);
  assert.equal(v.status, 'mismatch');
  assert.deepEqual((v as { problems: string[] }).problems, ['title']);
  assert.match((v as { correct: string }).correct, /Transplantation Recipients/);
  const other: PaperRecord = { ...nocardiosis, id: 'pmid:1', pmid: '1', title: 'Cytomegalovirus after transplantation.', authors: ['Yetmar ZA'], volume: '30' };
  assert.equal((await verify('Yetmar ZA, Thoendel MJ. Risk factors and outcomes of nocardiosis in hematopoietic stem cell transplant recipients. Transplant Cell Ther 2023; 29:206.e1–e7.', other)).status, 'not-found');
});

test('a reference with a very long author list is compared from its first author, not from a window around the pages', async () => {
  const many = Array.from({ length: 80 }, (_, i) => `Coauthor${String.fromCharCode(65 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))}son`);
  const landscape: PaperRecord = { id: 'pmid:29489754', pmid: '29489754', title: 'The landscape of genomic alterations across childhood cancers.', authors: ['Gröbner SN', ...many.map((n) => `${n} X`), 'Pfister SM'], years: [2018], volume: '555', issue: '7696', firstPage: '321' };
  const line = `- S. N. Gröbner, ${many.map((n) => `X. ${n}`).join(', ')}, S. M. Pfister, The landscape of genomic alterations across childhood cancers. Nature 555, 321–327 (2018).`;
  assert.ok(line.length > 900);
  const ref = extractReferences(`## References\n\n${line}`)[0]!;
  assert.deepEqual(await verifyReference(ref, lookup(landscape)), { status: 'verified', id: 'pmid:29489754' });
});

test('a title word written in two parts, or two title words written as one, still matches', async () => {
  const atpd: PaperRecord = { id: 'pmid:33947875', pmid: '33947875', title: 'atpD gene sequencing, multidrug resistance traits, virulence-determinants, and antimicrobial resistance genes of emerging XDR and MDR-Proteus mirabilis.', authors: ['Algammal AM', 'Hashem HR'], years: [2021], volume: '11', issue: '1', firstPage: '9476' };
  assert.equal((await verify('Algammal, A. M., & Hashem, H. R. (2021). atp D gene sequencing, multidrug resistance traits, virulence‐determinants, and antimicrobial resistance genes of emerging XDR and MDR‐Proteus mirabilis. Scientific Reports, 11(1), 9476.', atpd)).status, 'verified');
  const care: PaperRecord = { id: 'pmid:2', pmid: '2', title: 'Barriers to health care access among older adults in rural areas.', authors: ['Smith J', 'Jones L'], years: [2019], volume: '12', issue: '3', firstPage: '45' };
  assert.equal((await verify('Smith J, Jones L. Barriers to healthcare access among older adults in rural areas. J Rural Health. 2019;12(3):45-52.', care)).status, 'verified');
  assert.notEqual((await verify('Smith J, Jones L. Barriers to dental access among older adults in rural areas. J Rural Health. 2019;12(3):45-52.', care)).status, 'verified');
});

test('a record whose title is only the start of the written title is another work', async () => {
  const definition: PaperRecord = { id: 'doi:10.32388/34zlln', doi: '10.32388/34zlln', title: 'Malignant Glomus Tumor', authors: ['National Cancer Institute'], years: [2020] };
  assert.notEqual((await verify('Lu YY, Wang RC, Wang HY. Malignant glomus tumor of the kidney. Am. J. Med. Sci. 2020;353(3):310.', definition)).status, 'verified');
  const hematuria: PaperRecord = { id: 'pmid:3', pmid: '3', title: 'Hematuria in Adults.', authors: ['Ingelfinger JR'], years: [2021], volume: '385', issue: '2', firstPage: '153' };
  assert.notEqual((await verify('Ingelfinger JR. Hematuria in adults and children. N Engl J Med. 2021;385(2):153-163.', hematuria)).status, 'verified');
  assert.equal((await verify('Ingelfinger JR. Hematuria in adults: a clinical review. N Engl J Med. 2021;385(2):153-163.', hematuria)).status, 'verified');
});

test('a record with no person and no page cannot vouch for a reference that names its authors', async () => {
  const bare: PaperRecord = { id: 'doi:10.1/x', doi: '10.1/x', title: 'Pediatric abdominal pain', authors: [], years: [2015] };
  assert.notEqual((await verify('Smith J, Jones K. Pediatric abdominal pain. J Pediatr. 2015;10(2):100-5.', bare)).status, 'verified');
});

test('a second sentence of the title is compared, and a title that stops after its first sentence still verifies', async () => {
  const epidural: PaperRecord = { id: 'pmid:7793661', pmid: '7793661', title: 'Epidural anesthesia and analgesia. Their role in postoperative outcome.', authors: ['Liu S', 'Carpenter RL', 'Neal JM'], years: [1995], volume: '82', issue: '6', firstPage: '1474' };
  assert.equal((await verify('Liu S, Carpenter RL, Neal JM. Epidural anesthesia and analgesia. Their role in postoperative outcome. Anesthesiology. 1995;82(6):1474–506.', epidural)).status, 'verified');
  assert.notEqual((await verify('Liu S, Carpenter RL, Neal JM. Epidural anesthesia and analgesia. Their role in hydrochloride outcome. Anesthesiology. 1995;82(6):1474–506.', epidural)).status, 'verified');
  assert.equal((await verify('Liu S, Carpenter RL, Neal JM. Epidural anesthesia and analgesia. Journal of Clinical Anesthesia Practice. 1995;82(6):1474–506.', epidural)).status, 'verified');
});

test('a group name that the publisher wrote backwards is not read as a person', async () => {
  const edema: PaperRecord = { id: 'pmid:4', pmid: '4', title: 'Cerebral Edema in Patients With Large Hemispheric Infarct Undergoing Reperfusion Treatment: A HERMES Meta-Analysis.', authors: ['Ng FC', 'Yassi N', 'Sharma G', 'Brown SB', 'Goyal M', 'Majoie CBLM', 'HERMES Collaborators'], years: [2021], volume: '52', issue: '11', firstPage: '3450' };
  assert.equal((await verify('Ng, F. C., Yassi, N., Sharma, G., Brown, S. B., Goyal, M., & Majoie, C. B. L. M., Collaborators, Hermes. (2021). Cerebral Edema in patients with large hemispheric infarct undergoing reperfusion treatment: A HERMES meta‐analysis. Stroke, 52(11), 3450–3458.', edema)).status, 'verified');
});

test('people written after a group name are still compared with the record', async () => {
  const tell: PaperRecord = { id: 'pmid:26179648', pmid: '26179648', title: 'Adherence to guidelines on antibiotic treatment for respiratory tract infections in various categories of physicians: a retrospective cross-sectional study of data from electronic patient records.', authors: ['Tell D', 'Engström S', 'Mölstad S'], years: [2015], volume: '5', issue: '7', firstPage: 'e008096' };
  assert.equal((await verify('Tell D, Engstrom S, Molstad S. Adherence to guidelines on antibiotic treatment for respiratory tract infections in various categories of physicians: a retrospective cross-sectional study of data from electronic patient records. BMJ Open. 2015;5(7):e008096.', tell)).status, 'verified');
  assert.notEqual((await verify('GBD 2017 Stomach Cancer Collaborators, Engstrom S, Molstad S. Adherence to guidelines on antibiotic treatment for respiratory tract infections in various categories of physicians: a retrospective cross-sectional study of data from electronic patient records. BMJ Open. 2015;5(7):e008096.', tell)).status, 'verified');
});

test('a written title with a colon is seen as a title even when each half is short', async () => {
  const tau: PaperRecord = { id: 'pmid:21605042', pmid: '21605042', title: "A novel perspective on tau in Alzheimer's disease.", authors: ['Bonda DJ', 'Castellani RJ', 'Zhu X', 'Nunomura A', 'Lee HG', 'Perry G', 'Smith MA'], years: [2011], volume: '8', issue: '6', firstPage: '639' };
  assert.notEqual((await verify('Lee, E. J., P. G. Moon, M. C. Baek, H. S. Kim. 2014. Artificial intelligence in surgery: promises and perils. Nat Rev Clin Oncol. 2011;8:639.', tau)).status, 'verified');
});

test('a journal is named by its abbreviation, its full name, its initials or the name PubMed gives with a place in brackets', () => {
  for (const [written, name] of [
    ['Am J Respir Crit Care Med', 'American journal of respiratory and critical care medicine'],
    ['N. Engl. J. Med.', 'N Engl J Med'],
    ['New England Journal of Medicine', 'The New England journal of medicine'],
    ['Nucl Acids Res', 'Nucleic acids research'],
    ['Proc Natl Acad Sci USA', 'Proc Natl Acad Sci U S A'],
    ['JACC', 'Journal of the American College of Cardiology'],
    ['JIN', 'Journal of integrative neuroscience'],
    ['The Lancet', 'Lancet (London, England)'],
    ['BMJ', 'BMJ (Clinical research ed.)'],
    ['The International Journal of Biochemistry & Cell Biology', 'The international journal of biochemistry & cell biology'],
    ['Computers and Education', 'Computers & Education'],
    ['Clinical Microbiology and Infection', 'Clinical microbiology and infection : the official publication of the European Society of Clinical Microbiology and Infectious Diseases'],
    ['The British journal of psychiatry: the journal of mental science', 'British Journal of Psychiatry'],
    ['NeuroImage', 'Neuroimage'],
    ['Zhonghua Liuxingbingxue Zazhi', 'Zhonghua Liu Xing Bing Xue Za Zhi'],
  ] as const) assert.ok(namesJournal(written, name), `${written} / ${name}`);
});

test('a journal is not named by a sibling journal or by one that shares its words', () => {
  for (const [written, name] of [
    ['J Pediatr', 'Pediatrics'],
    ['Pediatrics', 'The Journal of pediatrics'],
    ['J Pediatr', 'J Pediatr Surg'],
    ['J Pediatr', 'Journal of pediatric surgery'],
    ['J Pediatr Surg', 'J Pediatr'],
    ['Lancet', 'Lancet Neurol'],
    ['Lancet', 'The Lancet. Neurology'],
    ['Lancet Neurol', 'Lancet (London, England)'],
    ['Stroke', 'Circulation'],
    ['Braz J Psychiatry', 'Br J Psychiatry'],
    ['Cancer', 'CA: a cancer journal for clinicians'],
  ] as const) assert.ok(!namesJournal(written, name), `${written} / ${name}`);
});

test('the journal is compared in Vancouver, APA and Science style, and another journal is reported', () => {
  const vancouver = 'Bisgaard H, Zielen S, Garcia-Garcia ML, Johnston SL. Montelukast reduces asthma exacerbations in 2- to 5-year-old children with intermittent asthma. Am J Respir Crit Care Med. 2005;171(4):315-322.';
  const asthma: PaperRecord = { ...montelukast, journals: ['Am J Respir Crit Care Med', 'American journal of respiratory and critical care medicine'] };
  assert.deepEqual(compare(vancouver, asthma), []);
  assert.deepEqual(compare(vancouver.replace('Am J Respir Crit Care Med', 'Eur Respir J'), asthma), ['journal: Eur Respir J']);
  const apa = 'Peppard, P. E., et al. (2000). Prospective study of the association between sleep-disordered breathing and hypertension. New England Journal of Medicine, 342(19), 1378–1384.';
  const sleep: PaperRecord = { id: 'x', title: 'Prospective study of the association between sleep-disordered breathing and hypertension.', authors: ['Peppard PE', 'Young T'], years: [2000], volume: '342', issue: '19', firstPage: '1378', journals: ['N Engl J Med', 'The New England journal of medicine'] };
  assert.deepEqual(compare(apa, sleep), []);
  assert.deepEqual(compare(apa.replace('New England Journal of Medicine', 'Journal of Sleep Research'), sleep), ['journal: Journal of Sleep Research']);
  const science = 'S. O. Dodonova, F. Zhu, C. Dienemann, J. Taipale, P. Cramer, Nucleosome-bound SOX2 and SOX11 structures elucidate pioneer factor function. Nature 580, 669–672 (2020).';
  const sox: PaperRecord = { id: 'x', title: 'Nucleosome-bound SOX2 and SOX11 structures elucidate pioneer factor function.', authors: ['Dodonova SO', 'Zhu F', 'Dienemann C', 'Taipale J', 'Cramer P'], years: [2020], volume: '580', issue: '7805', firstPage: '669', journals: ['Nature'] };
  assert.deepEqual(compare(science, sox), []);
  assert.deepEqual(compare(science.replace('Nature 580', 'Nat Struct Mol Biol 580'), sox), ['journal: Nat Struct Mol Biol']);
});

test('the journal is not compared when no year or volume follows the title, or when the record names no journal', () => {
  const robot: PaperRecord = { id: 'x', title: 'Autonomous robotic laparoscopic surgery for intestinal anastomosis.', authors: ['Saeidi H', 'Opfermann JD', 'Kam M'], years: [2022], journals: ['Sci Robot', 'Science robotics'] };
  assert.deepEqual(compare('Saeidi H, Opfermann JD, Kam M et al (2022) Autonomous robotic laparoscopic surgery for intestinal anastomosis. Nature.', robot), []);
  assert.deepEqual(compare('Bisgaard H, Zielen S, Garcia-Garcia ML, Johnston SL. Montelukast reduces asthma exacerbations in 2- to 5-year-old children with intermittent asthma. Eur Respir J. 2005;171(4):315-322.', montelukast), []);
});

test('a reference that names another journal does not verify', async () => {
  const named: PaperRecord = { ...montelukast, journals: ['Am J Respir Crit Care Med', 'American journal of respiratory and critical care medicine'] };
  const line = '1. Bisgaard H, Zielen S, Garcia-Garcia ML, et al. Montelukast reduces asthma exacerbations in 2- to 5-year-old children with intermittent asthma. Am J Respir Crit Care Med. 2005;171(4):315-322.';
  assert.deepEqual(await verify(line, named), { status: 'verified', id: 'pmid:15542792' });
  const v = await verify(line.replace('Am J Respir Crit Care Med', 'Pediatrics'), named);
  assert.equal(v.status, 'mismatch');
  assert.deepEqual((v as { problems: string[] }).problems, ['journal: Pediatrics']);
  assert.match((v as { correct: string }).correct, /Am J Respir Crit Care Med/);
});
