import { test } from 'node:test';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { expandGlob, runConfirm } from '../src/gate-cli.ts';
import assert from 'node:assert/strict';
import { compare, extractReferences, readable, unproven, verifyReference, type Lookup, type PaperRecord } from '../src/gate.ts';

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
