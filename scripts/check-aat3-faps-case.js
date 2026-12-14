#!/usr/bin/env node
/**
 * The FAPS applied case (aat3-faps-case.js) and its quick diagnostic.
 *
 * One original case, Larkspur Lighting, in four steps: work out the year-end
 * adjustments, post them both sides, extend the trial balance, take figures
 * into the statements. Offered as the single next action after the lesson
 * "The adjustments columns" and from the FAPS practice screen, whole or as a
 * two-step diagnostic that ends with what to study next.
 *
 *   §1  the answer key, worked out again here from the trial balance and the
 *       year-end facts: TB, adjustments and ETB all balance, and net assets
 *       equal closing capital
 *   §2  marking: the key scores full marks, blanks score nothing, blank and a
 *       typed 0 are the same in a cell that should be empty, and a figure
 *       typed as money ("£4,000") reads as the figure
 *   §3  wrong side: detected in posting and in extending, explained, and sent
 *       to the adjustments lesson
 *   §4  whole allowance against movement: detected both ways round
 *   §5  an accrual for a cost already posted: detected in each step it can
 *       show up in
 *   §6  the three explanations are separate, actionable and point at lessons
 *       that exist
 *   §7  follow-through: only for carrying the reader's own earlier figure
 *       across correctly, and labelled as app practice marks
 *   §8  recommendations: from what went wrong, misconceptions first, at most
 *       three, real lessons only
 *   §9  the screens, through the module: the lesson's completion screen, every
 *       step, leaving and coming back, the summary, the diagnostic, the
 *       calculator — and nothing written to the learner's record
 *   §10 in Chromium at 360px and 390px, through subject switcher → Level 3 →
 *       FAPS → Practise, by keyboard (skipped if Playwright is absent)
 *
 * Run: node scripts/check-aat3-faps-case.js   (exit 1 on any failure)
 */
'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');
const D = require('./lib/aat3-driver.js');
const { AAT3_FAPS_CASE: C } = require('../aat3-faps-case.js');
const FAPS = require('../aat3-faps-data.js').AAT3_FAPS_PATH;

const RED = '\x1b[31m', GREEN = '\x1b[32m', DIM = '\x1b[2m', BOLD = '\x1b[1m', RESET = '\x1b[0m';
let failures = 0, checks = 0;
function ok(cond, label) {
  checks++;
  if (!cond) { failures++; console.log(`  ${RED}✗${RESET} ${label}`); }
  else console.log(`  ${DIM}✓ ${label}${RESET}`);
}
function section(t) { console.log(`\n${BOLD}${t}${RESET}`); }
const near = (a, b) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) < 0.005;
const decode = t => String(t).replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const text = h => decode(String(h).replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ');

const lessonIds = new Set();
(FAPS || []).forEach(g => (g.lessons || []).forEach(l => lessonIds.add(l.id)));

/* ── Answer builders, from the key ─────────────────────────────────────────── */
function rightCalc() {
  const inputs = {}, picks = {};
  C.calcParts.forEach((p, i) => { if (p.type === 'choice') picks[i] = C.key.calc[p.id]; else inputs[i] = String(C.key.calc[p.id]); });
  return { inputs, picks };
}
function rightPostCells() {
  const g = C.postGrid(), cells = {};
  g.rows.forEach((r, ri) => [2, 3].forEach(ci => { cells[`${ri}:${ci}`] = r.cells[ci] == null ? '' : String(r.cells[ci]); }));
  return cells;
}
function rightExtendCells() {
  const g = C.extendGrid(), cells = {};
  g.rows.forEach((r, ri) => [4, 5, 6, 7].forEach(ci => {
    if (r.given.indexOf(ci) !== -1) return;
    cells[`${ri}:${ci}`] = r.cells[ci] == null ? '' : String(r.cells[ci]);
  }));
  return cells;
}
function rightReport() {
  const inputs = {};
  C.reportParts.forEach((p, i) => { inputs[i] = String(C.key.report[p.id]); });
  return inputs;
}
const rowOf = (g, id) => g.rows.findIndex(r => r.id === id);
const itemOf = (res, id) => res.items.find(it => it.id === id);

/* ── §1 ────────────────────────────────────────────────────────────────────── */
section('1. the answer key, reconciled from the source data');
{
  const A = {};
  C.accounts.forEach(a => { A[a.id] = a; });
  const F = C.facts;
  const sum = (k) => C.accounts.reduce((n, a) => n + (a[k] || 0), 0);
  ok(near(sum('dr'), sum('cr')) && sum('dr') > 0, `the trial balance balances: £${sum('dr')} each side`);

  /* Every fact appears in the notes the reader is given, written as money or
     as a percentage. */
  const notes = C.notes.join(' ');
  const gbp = v => '£' + Number(v).toLocaleString('en-GB');
  [F.closingInventory, F.wagesOwed, F.rentPaid, F.badDebt, F.elecMarchBill].forEach(v =>
    ok(notes.indexOf(gbp(v)) !== -1, `the notes state ${gbp(v)}`));
  ok(notes.indexOf(Math.round(F.depRate * 100) + '%') !== -1 && notes.indexOf(Math.round(F.allowRate * 100) + '%') !== -1,
    'the notes state both rates');
  ok(/three months/.test(notes) && /paid and posted/.test(notes), 'the notes state the rent period and that the electricity bill is posted');

  /* Worked again, here, from the facts. */
  const dep = A.fixcost.dr * F.depRate;
  const prepay = F.rentPaid / F.rentMonths * F.rentMonthsNextYear;
  const recvAfter = A.recv.dr - F.badDebt;
  const allowNeeded = recvAfter * F.allowRate;
  const allowMove = allowNeeded - A.allow.cr;
  const journals = [
    ['cinvsfp', 'cinvspl', F.closingInventory],
    ['depexp', 'fixdep', dep],
    ['wages', 'accruals', F.wagesOwed],
    ['prepay', 'rent', prepay],
    ['irrec', 'recv', F.badDebt],
    ['allowadj', 'allow', allowMove],
  ];
  /* No journal for electricity: the March bill is already posted. */
  const adj = {};
  C.accounts.forEach(a => { adj[a.id] = [0, 0]; });
  journals.forEach(([dr, cr, v]) => { adj[dr][0] += v; adj[cr][1] += v; });
  let adjOk = true;
  C.accounts.forEach(a => {
    const k = C.key.adj[a.id] || [null, null];
    const mine = adj[a.id].map(v => (v === 0 ? null : v));
    if (!(mine[0] === k[0] || near(mine[0], k[0])) || !(mine[1] === k[1] || near(mine[1], k[1]))) {
      adjOk = false; console.log(`    adjustments differ on ${a.id}: key ${k}, worked ${mine}`);
    }
  });
  ok(adjOk, 'every adjustment in the key matches the one worked from the notes, electricity included as none');
  const adjDr = Object.values(adj).reduce((n, v) => n + v[0], 0);
  const adjCr = Object.values(adj).reduce((n, v) => n + v[1], 0);
  ok(near(adjDr, adjCr), `the adjustments columns agree: £${adjDr} each side`);
  ok(near(C.key.calc.dep, dep) && near(C.key.calc.prepay, prepay) && near(C.key.calc.allow, allowMove),
    'the step 1 figures match: depreciation, prepayment and the allowance movement');
  ok(/^None/.test(C.calcParts[3].options[C.key.calc.elec]), 'the electricity answer is "no adjustment"');

  /* This check's own classification, not the case file's. */
  const SPL = new Set(['sales', 'purch', 'openinv', 'wages', 'rent', 'elec', 'cinvspl', 'depexp', 'irrec', 'allowadj']);
  let extOk = true;
  const tot = [0, 0, 0, 0];
  C.accounts.forEach(a => {
    const net = (a.dr || 0) - (a.cr || 0) + adj[a.id][0] - adj[a.id][1];
    const mine = [null, null, null, null];
    const base = SPL.has(a.id) ? 0 : 2;
    if (net > 0) mine[base] = net; else if (net < 0) mine[base + 1] = -net;
    mine.forEach((v, i) => { tot[i] += v || 0; });
    const k = C.key.ext[a.id];
    if (!k || !mine.every((v, i) => (v === null && k[i] === null) || near(v, k[i]))) {
      extOk = false; console.log(`    extension differs on ${a.id}: key ${k}, worked ${mine}`);
    }
  });
  ok(extOk, 'every extended line in the key matches the one worked from the balances and adjustments');
  const profit = tot[1] - tot[0];
  ok(near(profit, C.key.ext.profit[0]) && near(profit, C.key.ext.profit[3]) && C.key.ext.profit[1] === null && C.key.ext.profit[2] === null,
    `the profit line is £${profit}, in profit or loss debit and financial position credit`);
  ok(near(tot[0] + profit, tot[1]), 'the profit or loss columns balance with the profit in');
  ok(near(tot[2], tot[3] + profit), 'the financial position columns balance with the profit in');

  const cos = A.openinv.dr + A.purch.dr - F.closingInventory;
  const netrecv = recvAfter - allowNeeded;
  const cl = A.pay.cr + A.vat.cr + F.wagesOwed;
  const capital = A.capital.cr + profit - A.drawings.dr;
  const netAssets = (A.fixcost.dr - A.fixdep.cr - dep) + F.closingInventory + netrecv + prepay + A.bank.dr - cl;
  ok(near(C.key.report.cos, cos), `cost of sales £${cos}`);
  ok(near(C.key.report.profit, profit), `profit for the year £${profit}`);
  ok(near(C.key.report.netrecv, netrecv), `net trade receivables £${netrecv}`);
  ok(near(C.key.report.cl, cl), `current liabilities £${cl}`);
  ok(near(C.key.report.capital, capital), `closing capital £${capital}`);
  ok(near(netAssets, capital), `net assets £${netAssets} equal closing capital`);
  ok(near(A.sales.cr - cos - (C.key.ext.wages[0] + C.key.ext.rent[0] + C.key.ext.elec[0] + dep + F.badDebt + allowMove), profit),
    'gross profit less every expense comes to the same profit');

  ok(C.maxMarks() === 29 && C.maxMarks(C.diagSteps) === 11, `marks by step: 4 + 7 + 13 + 5 = ${C.maxMarks()}; the diagnostic ${C.maxMarks(C.diagSteps)}`);
}

/* ── §2 ────────────────────────────────────────────────────────────────────── */
section('2. marking');
{
  const calc = C.markCalc(rightCalc());
  const post = C.markPost(rightPostCells(), rightCalc());
  const ext = C.markExtend(rightExtendCells());
  const rep = C.markReport(rightReport(), rightExtendCells());
  ok(calc.marks === 4 && post.marks === 7 && ext.marks === 13 && rep.marks === 5, 'the key scores 4, 7, 13 and 5');
  ok([calc, post, ext, rep].every(r => r.ft === 0 && Object.keys(r.misc).length === 0), 'with no follow-through and no misconception');
  const b = [C.markCalc({}), C.markPost({}, {}), C.markExtend({}), C.markReport({}, {})];
  ok(b.every(r => r.marks === 0), 'blank answers score nothing in every step');
  ok(b.every(r => Object.keys(r.misc).length === 0), 'and blank answers are not diagnosed as a misconception');

  /* Blank and typed 0 in a cell that should be empty. */
  const zeros = rightPostCells();
  Object.keys(zeros).forEach(k => { if (zeros[k] === '') zeros[k] = '0'; });
  ok(C.markPost(zeros, rightCalc()).marks === 7, 'step 2: a typed 0 where nothing belongs is the same as leaving it blank');
  const z3 = rightExtendCells();
  Object.keys(z3).forEach(k => { if (z3[k] === '') z3[k] = '0'; });
  ok(C.markExtend(z3).marks === 13, 'step 3: the same');
  const g = C.postGrid();
  const holed = rightPostCells();
  holed[`${rowOf(g, 'accruals')}:3`] = '';
  ok(itemOf(C.markPost(holed, rightCalc()), 'post.wages').mark === 0, 'but a blank where a figure belongs is wrong');
  const zeroFig = rightPostCells();
  zeroFig[`${rowOf(g, 'accruals')}:3`] = '0';
  ok(itemOf(C.markPost(zeroFig, rightCalc()), 'post.wages').mark === 0, 'and so is a 0 where a figure belongs');

  const money = rightCalc();
  money.inputs[0] = '£4,000';
  ok(itemOf(C.markCalc(money), 'calc.dep').mark === 1, '"£4,000" reads as 4000');
  const junk = rightCalc();
  junk.inputs[0] = 'four thousand';
  ok(itemOf(C.markCalc(junk), 'calc.dep').mark === 0, 'text that is not a number is wrong, not blank and not a crash');
  ok(calc.items.length === 4 && post.items.length === 7 && ext.items.length === 13 && rep.items.length === 5,
    'each step reports one line per mark');
}

/* ── §3 ────────────────────────────────────────────────────────────────────── */
section('3. wrong side');
{
  const g = C.postGrid();
  const cells = rightPostCells();
  const w = rowOf(g, 'wages'), a = rowOf(g, 'accruals');
  cells[`${w}:2`] = ''; cells[`${w}:3`] = '800'; cells[`${a}:3`] = ''; cells[`${a}:2`] = '800';
  const r = C.markPost(cells, rightCalc());
  ok(itemOf(r, 'post.wages').mark === 0, 'a swapped accrual earns no mark');
  ok(!!r.misc.side, 'and is diagnosed as debit and credit the wrong way round');
  ok(r.misc.side && /wages accrual/i.test(r.misc.side.join(' ')), 'naming where it showed');
  ok(r.marks === 6, 'only that adjustment loses its mark');
  const one = rightPostCells();
  one[`${rowOf(g, 'cinvsfp')}:2`] = ''; one[`${rowOf(g, 'cinvsfp')}:3`] = '16500';
  const r1 = C.markPost(one, rightCalc());
  ok(itemOf(r1, 'post.inv').mark === 0 && !!r1.misc.side, 'one half on the wrong side is caught too');

  const ge = C.extendGrid();
  const e = rightExtendCells();
  const d = rowOf(ge, 'depexp');
  e[`${d}:4`] = ''; e[`${d}:5`] = '4000';
  const re = C.markExtend(e);
  ok(itemOf(re, 'extend.depexp').mark === 0 && !!re.misc.side, 'step 3: an expense extended as a credit is caught');
  ok(/wrong side/i.test(itemOf(re, 'extend.depexp').note), 'and its note says "wrong side"');
  const e2 = rightExtendCells();
  e2[`${d}:4`] = ''; e2[`${d}:6`] = '4000';
  const re2 = C.markExtend(e2);
  ok(/wrong statement/i.test(itemOf(re2, 'extend.depexp').note) && !re2.misc.side,
    'the right side of the wrong statement is called that, not "wrong side"');
  ok(C.recommend([r], 'diag')[0].lesson === 'L3-FAPS-6E', 'wrong side sends the reader to "The adjustments columns" first');
}

/* ── §4 ────────────────────────────────────────────────────────────────────── */
section('4. whole allowance against movement');
{
  const c = rightCalc(); c.inputs[2] = '900';
  const rc = C.markCalc(c);
  ok(itemOf(rc, 'calc.allow').mark === 0 && !!rc.misc.allowance, 'step 1: £900 for the charge is the whole allowance');
  ok(/whole allowance/.test(itemOf(rc, 'calc.allow').note), 'with a note that says so');
  const g = C.postGrid();
  const p = rightPostCells();
  p[`${rowOf(g, 'allowadj')}:2`] = '900'; p[`${rowOf(g, 'allow')}:3`] = '900';
  const rp = C.markPost(p, rightCalc());
  ok(itemOf(rp, 'post.allow').mark === 0 && !!rp.misc.allowance, 'step 2: posting £900 is caught');
  const ge = C.extendGrid();
  const e = rightExtendCells();
  e[`${rowOf(ge, 'allow')}:7`] = '300';
  ok(!!C.markExtend(e).misc.allowance, 'step 3: carrying only the £300 movement into the financial position is caught');
  const rr = rightReport(); rr[2] = '17700';
  const rrep = C.markReport(rr, rightExtendCells());
  ok(itemOf(rrep, 'report.netrecv').mark === 0 && !!rrep.misc.allowance, 'step 4: deducting only the movement from receivables is caught');
  ok(/whole allowance/.test(itemOf(rrep, 'report.netrecv').note), 'with a note that names the right deduction');
  const c2 = rightCalc(); c2.inputs[2] = '930';
  const rc2 = C.markCalc(c2);
  ok(!rc2.misc.allowance && /before the write-off/.test(itemOf(rc2, 'calc.allow').note),
    'a different slip (5% before the write-off) is explained as itself, not as this');
}

/* ── §5 ────────────────────────────────────────────────────────────────────── */
section('5. an accrual for a cost already posted');
{
  const c = rightCalc(); c.picks[3] = 0;
  const rc = C.markCalc(c);
  ok(itemOf(rc, 'calc.elec').mark === 0 && !!rc.misc.accrual, 'step 1: choosing to accrue the March bill is caught');
  const g = C.postGrid();
  const p = rightPostCells();
  p[`${rowOf(g, 'elec')}:2`] = '420'; p[`${rowOf(g, 'accruals')}:3`] = '1220';
  const rp = C.markPost(p, rightCalc());
  ok(!!rp.misc.accrual, 'step 2: £420 posted to electricity is caught');
  ok(itemOf(rp, 'post.none').mark === 0 && /electricity/.test(itemOf(rp, 'post.none').note),
    'and the "rows left empty" mark is lost, naming electricity');
  ok(itemOf(rp, 'post.wages').mark === 0, 'accruals of £1,220 also cost the wages accrual its mark');
  const p2 = rightPostCells();
  p2[`${rowOf(g, 'elec')}:2`] = '420'; p2[`${rowOf(g, 'accruals')}:3`] = '1220';
  ok(rp.misc.accrual.length >= 2, `both places are named: ${rp.misc.accrual.join('; ')}`);
  const rr = rightReport(); rr[3] = '15720';
  const rrep = C.markReport(rr, rightExtendCells());
  ok(!!rrep.misc.accrual && itemOf(rrep, 'report.cl').mark === 0, 'step 4: current liabilities with the £420 in are caught');
}

/* ── §6 ────────────────────────────────────────────────────────────────────── */
section('6. three separate, actionable explanations');
{
  const M = C.misconceptions;
  const keys = Object.keys(M);
  ok(keys.length === 3 && ['side', 'allowance', 'accrual'].every(k => keys.indexOf(k) !== -1), 'side, allowance and accrual');
  ok(new Set(keys.map(k => M[k].text)).size === 3 && new Set(keys.map(k => M[k].title)).size === 3, 'each with its own title and text');
  ok(/Before you post/.test(M.side.text) && /check each pair/i.test(M.side.text), 'wrong side says what to check before posting');
  ok(/£300/.test(M.allowance.text) && /£900/.test(M.allowance.text) && /write-off first/.test(M.allowance.text),
    'allowance gives both figures and the order to work in');
  ok(/already inside the £2,900/.test(M.accrual.text) && /Before you accrue/.test(M.accrual.text),
    'accrual says why and what to look for in a note');
  ok(keys.every(k => lessonIds.has(M[k].lesson)), 'each points at a FAPS lesson that exists');
}

/* ── §7 ────────────────────────────────────────────────────────────────────── */
section('7. follow-through');
{
  const g = C.postGrid();
  const c = rightCalc(); c.inputs[0] = '2800';
  const p = rightPostCells();
  p[`${rowOf(g, 'depexp')}:2`] = '2800'; p[`${rowOf(g, 'fixdep')}:3`] = '2800';
  const rp = C.markPost(p, c);
  const dep = itemOf(rp, 'post.dep');
  ok(dep.mark === 1 && dep.ft === true, 'posting your own wrong depreciation (£2,800) both sides earns a follow-through mark');
  ok(rp.ft === 1 && rp.marks === 7, 'counted once, and shown as follow-through');
  ok(/Follow-through/.test(dep.note) && /£2,800/.test(dep.note) && /£4,000/.test(dep.note), 'its note gives your figure and the correct one');
  const p2 = rightPostCells();
  p2[`${rowOf(g, 'depexp')}:3`] = '2800'; p2[`${rowOf(g, 'depexp')}:2`] = ''; p2[`${rowOf(g, 'fixdep')}:2`] = '2800'; p2[`${rowOf(g, 'fixdep')}:3`] = '';
  ok(itemOf(C.markPost(p2, c), 'post.dep').mark === 0, 'not when your own figure goes on the wrong sides');
  const p3 = rightPostCells();
  p3[`${rowOf(g, 'depexp')}:2`] = '3100'; p3[`${rowOf(g, 'fixdep')}:3`] = '3100';
  ok(itemOf(C.markPost(p3, c), 'post.dep').mark === 0, 'not for a figure that is neither yours nor right');
  ok(itemOf(C.markPost(p, rightCalc()), 'post.dep').mark === 0, 'not when your step 1 figure was right and you posted another');
  const pi = rightPostCells();
  pi[`${rowOf(g, 'cinvsfp')}:2`] = '15000'; pi[`${rowOf(g, 'cinvspl')}:3`] = '15000';
  ok(itemOf(C.markPost(pi, rightCalc()), 'post.inv').mark === 0, 'not where there was no earlier figure of yours (inventory is given)');

  const ge = C.extendGrid();
  const e = rightExtendCells();
  e[`${rowOf(ge, 'wages')}:4`] = '32000';
  const own = C.ownProfit(e);
  ok(near(own, 36700), 'a wages slip moves your own profit to £36,700');
  const pr = rowOf(ge, 'profit');
  e[`${pr}:4`] = String(own); e[`${pr}:7`] = String(own);
  const re = C.markExtend(e);
  ok(itemOf(re, 'extend.wages').mark === 0 && itemOf(re, 'extend.profit').ft === true,
    'step 3: your own profit, entered both sides, earns follow-through; the wages line does not');
  const rr = rightReport(); rr[1] = String(own); rr[4] = String(21900 + own - 8200);
  const rrep = C.markReport(rr, e);
  ok(itemOf(rrep, 'report.profit').ft && itemOf(rrep, 'report.capital').ft,
    'step 4: profit from your own ETB, and capital from your own profit, are follow-through');
  ok(itemOf(rrep, 'report.cos').mark === 1 && !itemOf(rrep, 'report.cos').ft, 'cost of sales has no follow-through route and is marked on the key');
  const ea = rightExtendCells(); ea[`${rowOf(ge, 'allow')}:7`] = '300';
  const ra = rightReport(); ra[2] = '17700';
  const rra = C.markReport(ra, ea);
  ok(itemOf(rra, 'report.netrecv').ft && !rra.misc.allowance,
    'carrying a wrong step 3 allowance across correctly is follow-through, not a new misconception');
  const rb = rightReport(); rb[0] = '116000';
  ok(itemOf(C.markReport(rb, e), 'report.cos').mark === 0, 'a wrong cost of sales stays wrong whatever step 3 said');

  const src = fs.readFileSync(path.join(D.ROOT, 'aat3-ui.js'), 'utf8');
  ok(/follow-through mark is an app practice mark/.test(src) && /not official marking/.test(src),
    'the summary labels follow-through as app practice marks, not official marking');
}

/* ── §8 ────────────────────────────────────────────────────────────────────── */
section('8. what to study next');
{
  const perfect = [C.markCalc(rightCalc()), C.markPost(rightPostCells(), rightCalc())];
  const pd = C.recommend(perfect, 'diag');
  ok(pd.length === 1 && pd[0].lesson === 'L3-FAPS-6F', 'a clean diagnostic points on to extending the trial balance');
  const full = perfect.concat([C.markExtend(rightExtendCells()), C.markReport(rightReport(), rightExtendCells())]);
  ok(C.recommend(full, 'full').length === 0, 'a clean case sends nobody back');
  const c = rightCalc(); c.inputs[0] = '2800'; c.inputs[1] = '2400'; c.picks[3] = 0;
  const g = C.postGrid();
  const p = rightPostCells();
  p[`${rowOf(g, 'irrec')}:2`] = ''; p[`${rowOf(g, 'recv')}:3`] = '';
  const recs = C.recommend([C.markCalc(c), C.markPost(p, c)], 'diag');
  ok(recs.length === 3, `at most three suggestions (${recs.map(r => r.lesson).join(', ')})`);
  ok(recs[0].lesson === 'L3-FAPS-5B' && /accrual/i.test(recs[0].why), 'the misconception comes first');
  ok(new Set(recs.map(r => r.lesson)).size === recs.length, 'no lesson twice');
  const mapped = Object.values(C.lessonFor).concat(['L3-FAPS-6F']);
  const missing = mapped.filter(id => !lessonIds.has(id));
  ok(missing.length === 0, `every lesson a suggestion can name exists in FAPS${missing.length ? ': ' + missing.join(', ') : ''}`);
  const ft = C.markPost((() => { const x = rightPostCells(); x[`${rowOf(g, 'depexp')}:2`] = '2800'; x[`${rowOf(g, 'fixdep')}:3`] = '2800'; return x; })(),
    (() => { const x = rightCalc(); x.inputs[0] = '2800'; return x; })());
  ok(!C.recommend([ft], 'full').some(r => r.lesson === 'L3-FAPS-4D'), 'a follow-through mark does not send the reader back to that lesson');
}

/* ── §9 ────────────────────────────────────────────────────────────────────── */
section('9. the screens');
function type(el, act, attrs, v) {
  const n = D.nodes(el, act).find(x => Object.keys(attrs).every(k => x.getAttribute(k) === String(attrs[k])));
  if (!n) throw new Error(`no ${act} ${JSON.stringify(attrs)}`);
  n.value = v; n.fire('input');
}
function hit(el, act, attrs) {
  const n = D.nodes(el, act).find(x => Object.keys(attrs || {}).every(k => x.getAttribute(k) === String(attrs[k])));
  if (!n) throw new Error(`no ${act} ${JSON.stringify(attrs)}`);
  n.fire('click');
}
function fillCalc(el, a) {
  Object.keys(a.inputs).forEach(i => type(el, 'taskinput', { 'data-p': i }, a.inputs[i]));
  Object.keys(a.picks).forEach(i => hit(el, 'taskpick', { 'data-p': i, 'data-o': a.picks[i] }));
}
function fillCells(el, cells) {
  Object.keys(cells).forEach(k => { if (cells[k] !== '') type(el, 'egcell', { 'data-c': k }, cells[k]); });
}
function fillReport(el, inputs) { Object.keys(inputs).forEach(i => type(el, 'taskinput', { 'data-p': i }, inputs[i])); }
function snapshot(st) {
  const o = {};
  for (let i = 0; i < st.length; i++) { const k = st.key(i); o[k] = st.getItem(k); }
  return JSON.stringify(o);
}
function finishLesson(el, id) {
  D.click(el, 'open', n => n.getAttribute('data-id') === id);
  for (let i = 0; i < 300; i++) {
    if (el.innerHTML.indexOf('class="a3-done"') !== -1) return true;
    if (D.nodes(el, 'nextq').length) { D.click(el, 'nextq'); continue; }
    if (D.nodes(el, 'tryinput').length && D.nodes(el, 'trycheck').length) {
      type(el, 'tryinput', {}, '22150'); D.click(el, 'trycheck'); continue;
    }
    if (D.nodes(el, 'next').length) { D.click(el, 'next'); continue; }
    if (D.nodes(el, 'stepall').length) { D.click(el, 'stepall'); continue; }
    if (D.nodes(el, 'step').length) { D.click(el, 'step'); continue; }
    D.answerCurrent(el);
  }
  return false;
}
{
  const st = D.fakeStore();
  const M = D.loadUI(st);
  const el = D.fakeEl();
  M.AAT3_UI.mount(el);
  D.click(el, 'openunit', n => n.getAttribute('data-unit') === 'faps');
  ok(finishLesson(el, C.fromLesson), '"The adjustments columns" runs to its completion screen');
  const done = el.innerHTML;
  const prim = (done.match(/class="a3-btn a3-btn-primary"[^>]*>/g) || []);
  ok(prim.length === 1 && /data-a3="casestart"/.test(prim[0]) && /data-mode="full"/.test(prim[0]),
    'its completion screen has a single primary action, and it opens the case');
  ok(/Practise it on a full case/.test(done) && /Next: the same adjustments on a whole trial balance/.test(done),
    'saying what comes next');
  ok(/data-a3="exit"/.test(done) && /data-a3="retry"/.test(done), 'the path and Retry are still there, as quieter buttons');
  const before = snapshot(st);

  D.click(el, 'casestart');
  let h = el.innerHTML;
  ok(/Step 1 of 4: Work out the adjustments/.test(text(h)), 'the button opens step 1 of the case');
  ok(C.notes.every(n => text(h).indexOf(decode(n)) !== -1) && /Trial balance at 31 March 20X6/.test(h),
    'with the trial balance and every year-end note on the screen');
  ok(/data-a3="casesrc"/.test(h) && /<details class="a3-case-src"/.test(h), 'the source data is a native, keyboard-operable <details>');
  ok(D.nodes(el, 'taskinput').length === 3 && D.nodes(el, 'taskpick').length === 3, 'three boxes and one three-way choice');
  ok(D.nodes(el, 'taskinput').every(n => /^a3-case-p\d$/.test(n.getAttribute('aria-labelledby') || '')),
    'each box is labelled by its question');
  ok(D.nodes(el, 'taskpick').every(n => n.getAttribute('aria-pressed') === 'false'), 'each choice reports its pressed state');
  ok(!/a3-part is-right|a3-part is-wrong|a3-part-v/.test(h), 'nothing is marked before "Mark step 1"');

  /* Calculator: the figure goes into the first box. */
  D.click(el, 'calctoggle');
  ok(D.nodes(el, 'calcuse').length === 1, 'the calculator is offered, with "Use this value"');
  ['4', '0', '0', '0'].forEach(k => D.click(el, 'calckey', n => n.getAttribute('data-k') === 'num' && n.getAttribute('data-v') === k));
  D.click(el, 'calcuse');
  ok(D.nodes(el, 'taskinput').find(n => n.getAttribute('data-p') === '0').getAttribute('value') === '4000',
    'and "Use this value" fills the first box');

  /* Leave and come back: inputs kept. */
  type(el, 'taskinput', { 'data-p': 1 }, '1600');
  hit(el, 'taskpick', { 'data-p': 3, 'data-o': 1 });
  ok(D.nodes(el, 'taskpick').find(n => n.getAttribute('data-o') === '1').getAttribute('aria-pressed') === 'true',
    'the chosen option shows as pressed');
  D.click(el, 'caseexit');
  ok(/data-a3="open"/.test(el.innerHTML) && !/a3-case-step/.test(el.innerHTML), 'Back from the case returns to the path it came from');
  D.click(el, 'practice');
  h = el.innerHTML;
  ok(/Continue the case: step 1/.test(h), 'the FAPS practice screen offers to continue it');
  ok(!/data-mode="diag"/.test(h), 'and holds back the diagnostic while the whole case is part-done');
  hit(el, 'casestart', { 'data-mode': 'full' });
  const box = p => decode(D.nodes(el, 'taskinput').find(n => n.getAttribute('data-p') === String(p)).getAttribute('value'));
  ok(box(0) === '4000' && box(1) === '1600' && D.nodes(el, 'taskpick').find(n => n.getAttribute('data-o') === '1').getAttribute('aria-pressed') === 'true',
    'coming back keeps every answer');

  type(el, 'taskinput', { 'data-p': 2 }, '900');
  D.click(el, 'casesubmit');
  h = el.innerHTML;
  ok(/Step 1: 3 of 4 app practice marks/.test(h), 'marking step 1 shows its marks, as app practice marks');
  ok(/The whole allowance and the movement mixed up/.test(h) && /Lesson to revisit: Allowances for doubtful receivables/.test(h),
    'the allowance misconception is explained, with the lesson to revisit');
  ok((h.match(/data-a3="taskinput"[^>]*\sdisabled>/g) || []).length === 3 &&
    (h.match(/data-a3="taskpick"[^>]*\sdisabled>/g) || []).length === 3, 'a marked step cannot be changed');
  ok(/a3-case-score" role="status" tabindex="-1"/.test(h), 'the marks are a status, and focusable for the keyboard');
  ok(D.nodes(el, 'casesubmit').length === 0 && D.nodes(el, 'casenext').length === 1, '"Next" replaces "Mark"');

  D.click(el, 'casenext');
  h = el.innerHTML;
  ok(/Step 2 of 4: Post the adjustments/.test(text(h)), 'step 2 opens');
  const g2 = C.postGrid();
  ok(D.nodes(el, 'egcell').length === g2.rows.length * 2, `${g2.rows.length} rows, two adjustment cells each`);
  ok(D.nodes(el, 'egcell').some(n => n.getAttribute('aria-label') === 'Wages, Adjustments Dr £'),
    'each cell is labelled with its account and column');
  /* Post with the reader's own £900 for the allowance: follow-through. */
  const cells = rightPostCells();
  cells[`${rowOf(g2, 'allowadj')}:2`] = '900'; cells[`${rowOf(g2, 'allow')}:3`] = '900';
  fillCells(el, cells);
  D.click(el, 'casesubmit');
  h = el.innerHTML;
  ok(/Step 2: 7 of 7 app practice marks \(1 follow-through\)/.test(h), 'carrying the £900 across both sides earns 7 of 7, one follow-through');
  ok(/class="a3-case-item is-ft"/.test(h), 'the follow-through line is marked as such');

  D.click(el, 'casenext');
  const g3 = C.extendGrid();
  const asked = C.extendAskedRows().length;
  ok(D.nodes(el, 'egcell').length === asked * 4, `step 3 asks for ${asked} lines, four columns each`);
  ok(/The adjustments shown are the correct ones/.test(el.innerHTML), 'and says it starts from the correct adjustments');
  fillCells(el, rightExtendCells());
  D.click(el, 'casesubmit');
  ok(/Step 3: 13 of 13/.test(el.innerHTML), 'the correct extension scores 13 of 13');

  D.click(el, 'casenext');
  h = el.innerHTML;
  ok(/Your extended trial balance \(step 3\)/.test(h), 'step 4 shows the reader\'s own extended trial balance');
  ok(D.nodes(el, 'taskinput').length === 5, 'and asks for five figures');
  const rr = rightReport(); rr[4] = '58300';
  fillReport(el, rr);
  D.click(el, 'casesubmit');
  ok(/Step 4: 4 of 5/.test(el.innerHTML) && /leaves out drawings/.test(el.innerHTML), 'a missed deduction is explained');
  D.click(el, 'casenext');
  h = el.innerHTML;
  ok(/Case finished: what to study next/.test(h), 'the summary follows the last step');
  ok(/Total<\/th><td class="a3-num">27 of 29 \(1 follow-through\)/.test(h), 'with marks by step and the total');
  ok(/not AAT marks/.test(h) && /not official marking/.test(h), 'saying these are app practice marks');
  ok(/Nothing is locked, and no lesson has been marked complete/.test(h), 'and that nothing is locked or completed');
  const recLessons = D.nodes(el, 'caselesson').map(n => n.getAttribute('data-id'));
  ok(recLessons[0] === 'L3-FAPS-5F' && recLessons.indexOf('L3-FAPS-7E') !== -1, `suggestions: ${recLessons.join(', ')}`);
  ok(snapshot(st) === before, 'the whole case wrote nothing to the learner\'s stored record');

  D.click(el, 'caselesson', n => n.getAttribute('data-id') === 'L3-FAPS-5F');
  h = el.innerHTML;
  ok(/Allowances for doubtful receivables/.test(h) && /data-a3="next"|data-a3="step"/.test(h), 'a suggestion opens its lesson');
  const rec = JSON.parse(st.getItem(D.STORE_KEY) || '{}');
  ok(!((rec.lessons || {})['L3-FAPS-5F']), 'opening it does not mark it complete');
}
{
  /* The diagnostic, from the practice screen. */
  const st = D.fakeStore();
  const M = D.loadUI(st);
  const el = D.fakeEl();
  M.AAT3_UI.reset('practice', 'faps');
  M.AAT3_UI.mount(el);
  const before = snapshot(st);
  ok(/Quick diagnostic/.test(el.innerHTML) && /Work the case/.test(el.innerHTML), 'the FAPS practice screen offers the case and the diagnostic');
  hit(el, 'casestart', { 'data-mode': 'diag' });
  ok(/Step 1 of 2: Work out the adjustments/.test(text(el.innerHTML)), 'the diagnostic is two steps');
  const c = rightCalc(); c.picks[3] = 0;
  fillCalc(el, c);
  D.click(el, 'casesubmit');
  ok(/An accrual for a cost already in the books/.test(el.innerHTML), 'the double-counted accrual is explained');
  D.click(el, 'casenext');
  const g = C.postGrid();
  const p = rightPostCells();
  const w = rowOf(g, 'wages'), a = rowOf(g, 'accruals');
  p[`${w}:2`] = ''; p[`${w}:3`] = '800'; p[`${a}:3`] = ''; p[`${a}:2`] = '800';
  fillCells(el, p);
  D.click(el, 'casesubmit');
  ok(/Debit and credit the wrong way round/.test(el.innerHTML), 'the wrong-side posting is explained');
  D.click(el, 'casenext');
  const h = el.innerHTML;
  ok(/Quick diagnostic: what to study next/.test(h), 'the diagnostic ends with what to study next');
  const recs = D.nodes(el, 'caselesson').map(n => n.getAttribute('data-id'));
  ok(recs.join() === 'L3-FAPS-5B,L3-FAPS-6E', `suggesting the accrual lesson, then the adjustments columns (${recs.join(', ')})`);
  ok(/Total<\/th><td class="a3-num">9 of 11/.test(h), 'scored 9 of 11');
  ok(D.nodes(el, 'casecontinue').length === 1, 'and offers to carry on into steps 3 and 4');
  D.click(el, 'caseexit');
  ok(/Continue the case: step 3/.test(el.innerHTML), 'left there, the practice screen offers step 3 of the same case');
  hit(el, 'casestart', { 'data-mode': 'full' });
  ok(/Step 3 of 4: Extend the trial balance/.test(text(el.innerHTML)), 'and continuing keeps the two marked steps');
  ok(/a3-case-track-i is-done/.test(el.innerHTML) && (el.innerHTML.match(/a3-case-track-i is-done/g) || []).length === 2,
    'the step track shows steps 1 and 2 as marked');
  ok(snapshot(st) === before, 'the diagnostic wrote nothing to the learner\'s stored record');
  ok(M.AAT3_UI.atRoot && !M.AAT3_UI.atRoot(), 'the case is not the module\'s root, so the platform back button stays inside');
}
{
  /* The header's Home button, or a switch of subject, mid-step: what was typed
     survives a lesson opened in between, and the case continues with it. */
  const st = D.fakeStore();
  const M = D.loadUI(st);
  const el = D.fakeEl();
  M.AAT3_UI.reset('practice', 'faps');
  M.AAT3_UI.mount(el);
  hit(el, 'casestart', { 'data-mode': 'full' });
  type(el, 'taskinput', { 'data-p': 0 }, '4000');
  M.AAT3_UI.suspend();
  M.AAT3_UI.home();
  M.AAT3_UI.mount(el);
  D.click(el, 'openunit', n => n.getAttribute('data-unit') === 'faps');
  D.click(el, 'open', n => n.getAttribute('data-id') === 'L3-FAPS-5B');
  M.AAT3_UI.home();
  M.AAT3_UI.reset('practice', 'faps');
  M.AAT3_UI.mount(el);
  hit(el, 'casestart', { 'data-mode': 'full' });
  ok(D.nodes(el, 'taskinput').find(n => n.getAttribute('data-p') === '0').getAttribute('value') === '4000',
    'Home mid-step, then a lesson, then back: the typed figure is still there');
}
{
  const src = fs.readFileSync(path.join(D.ROOT, 'aat3-ui.js'), 'utf8');
  const guard = /var GUARDED_ACTS = \{([\s\S]*?)\};/.exec(src);
  ok(guard && /casesubmit: 1/.test(guard[1]) && /casenext: 1/.test(guard[1]), 'Mark and Next are protected from a double tap');
  ok(/case:\s+'caseexit'/.test(src), 'the platform back button leaves the case the way its own back button does');
  ok(!/drag/i.test(fs.readFileSync(path.join(D.ROOT, 'aat3-faps-case.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')),
    'nothing in the case is drag-only');
  const sw = fs.readFileSync(path.join(D.ROOT, 'sw.js'), 'utf8');
  const app = fs.readFileSync(path.join(D.ROOT, 'app.js'), 'utf8');
  ok(/'\.\/aat3-faps-case\.js'/.test(sw) && /'aat3-faps-case\.js', 'aat3-ui\.js'/.test(app),
    'the case file is precached and loads before the module that draws it');
}

/* ── §10 ───────────────────────────────────────────────────────────────────── */
async function browser() {
  section('10. in Chromium, at phone widths, by keyboard');
  let chromium;
  try { ({ chromium } = require('playwright')); }
  catch (e) {
    if (process.env.REQUIRE_PLAYWRIGHT) { ok(false, 'Playwright is required and not installed'); return; }
    console.log(`  ${DIM}Playwright is not installed — skipping the browser half.${RESET}`);
    return;
  }
  const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
    '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml' };
  const ROOT = D.ROOT;
  const srv = await new Promise(res => {
    const s = http.createServer((q, out) => {
      const u = decodeURIComponent(q.url.split('?')[0]);
      const f = path.join(ROOT, u === '/' ? 'index.html' : u);
      if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { out.writeHead(404); out.end('nf'); return; }
      out.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
      fs.createReadStream(f).pipe(out);
    });
    s.listen(0, '127.0.0.1', () => res(s));
  });
  const port = srv.address().port;
  const br = await chromium.launch();
  const external = [];
  const shots = process.env.SHOT_DIR || null;
  const shot = async (page, name) => {
    if (!shots) return;
    await page.waitForTimeout(900);
    await page.screenshot({ path: path.join(shots, name), fullPage: true });
  };
  try {
    for (const vp of [{ width: 360, height: 740 }, { width: 390, height: 844 }]) {
      const tag = `${vp.width}px`;
      const ctx = await br.newContext({ viewport: vp, serviceWorkers: 'block', hasTouch: true });
      await ctx.route('**/*', route => {
        const u = route.request().url();
        if (u.startsWith(`http://127.0.0.1:${port}/`)) return route.continue();
        external.push(u); return route.abort();
      });
      const page = await ctx.newPage();
      page.on('pageerror', e => ok(false, `${tag}: page error: ${e.message}`));
      await page.addInitScript(() => {
        if (sessionStorage.getItem('__seeded')) return;
        sessionStorage.setItem('__seeded', '1');
        localStorage.clear();
        localStorage.setItem('aatPrep_v2', JSON.stringify({ settings: { seenSplash: true } }));
      });
      await page.goto(`http://127.0.0.1:${port}/index.html`, { waitUntil: 'load' });
      ok(!(await page.evaluate(() => window.SYNC_ENDPOINT)), `${tag}: sync is off in this isolated profile`);
      await page.click('#subjectSwitcherBtn');
      await page.click('[data-switch-subject="aat3"]');
      await page.click('[data-a3="openunit"][data-unit="faps"]');
      await page.click('[data-a3="practice"]');
      await page.waitForSelector('.a3-casepanel');
      const storeBefore = await page.evaluate(() => localStorage.getItem('prep_v2_aat3'));
      const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      ok((await overflow()) <= 1, `${tag}: the practice screen with the case panel does not scroll sideways`);
      await page.focus('[data-a3="casestart"][data-mode="full"]');
      await page.keyboard.press('Enter');
      await page.waitForSelector('.a3-case-step');
      ok(await page.evaluate(() => document.activeElement && document.activeElement.id === 'a3-case-step-h'),
        `${tag}: opening the case puts focus on the step heading`);
      ok(await page.$eval('.a3-case-src', d => !d.open), `${tag}: on a phone the source data starts shut`);
      await page.focus('.a3-case-src-s');
      await page.keyboard.press('Enter');
      ok(await page.$eval('.a3-case-src', d => d.open), `${tag}: Enter on its summary opens it`);
      ok((await overflow()) <= 1, `${tag}: step 1 with the source data open does not scroll sideways`);

      /* Step 1 by keyboard. */
      await page.focus('[data-a3="taskinput"][data-p="0"]');
      await page.keyboard.type('4000');
      await page.keyboard.press('Tab');
      await page.keyboard.type('1600');
      await page.keyboard.press('Tab');
      await page.keyboard.type('300');
      await page.keyboard.press('Tab');
      await page.keyboard.press('Tab');
      ok(await page.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-o') === '1'),
        `${tag}: Tab reaches the choices in order`);
      await page.keyboard.press('Enter');
      ok(await page.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-o') === '1' &&
        document.activeElement.getAttribute('aria-pressed') === 'true'), `${tag}: choosing keeps focus on the choice, pressed`);
      ok(await page.$eval('.a3-case-src', d => d.open), `${tag}: and the source data stays open through the repaint`);
      await page.focus('[data-a3="casesubmit"]');
      await page.keyboard.press('Enter');
      await page.waitForSelector('.a3-case-score');
      ok(await page.evaluate(() => document.activeElement && document.activeElement.classList.contains('a3-case-score')),
        `${tag}: marking moves focus to the marks`);
      ok(/Step 1: 4 of 4/.test(await page.textContent('.a3-case-score')), `${tag}: step 1 scores 4 of 4`);
      await shot(page, `case-step1-${tag}.png`);
      await page.waitForTimeout(400);
      await page.click('[data-a3="casenext"]');
      await page.waitForSelector('[data-a3="egcell"]');

      /* Step 2: the grid scrolls inside itself, not the page. */
      ok((await overflow()) <= 1, `${tag}: the step 2 grid does not make the page scroll sideways`);
      const g2 = C.postGrid();
      for (const [k, v] of Object.entries(rightPostCells())) {
        if (v !== '') await page.fill(`[data-a3="egcell"][data-c="${k}"]`, v);
      }
      ok(await page.$eval('[data-a3="egcell"][data-c="0:2"]', n => n.getAttribute('aria-label') === 'Sales, Adjustments Dr £'),
        `${tag}: grid cells carry their account and column`);
      await page.waitForTimeout(400);
      await page.click('[data-a3="casesubmit"]');
      await page.waitForSelector('.a3-case-score');
      ok(/Step 2: 7 of 7/.test(await page.textContent('.a3-case-score')), `${tag}: step 2 scores 7 of 7`);
      await shot(page, `case-step2-${tag}.png`);
      await page.waitForTimeout(400);
      await page.click('[data-a3="casenext"]');
      await page.waitForSelector('[data-a3="egcell"]');
      for (const [k, v] of Object.entries(rightExtendCells())) {
        if (v !== '') await page.fill(`[data-a3="egcell"][data-c="${k}"]`, v);
      }
      ok((await overflow()) <= 1, `${tag}: the eight-column step 3 grid does not make the page scroll sideways`);
      await page.waitForTimeout(400);
      await page.click('[data-a3="casesubmit"]');
      await page.waitForSelector('.a3-case-score');
      ok(/Step 3: 13 of 13/.test(await page.textContent('.a3-case-score')), `${tag}: step 3 scores 13 of 13`);
      await shot(page, `case-step3-${tag}.png`);
      await page.waitForTimeout(400);
      await page.click('[data-a3="casenext"]');
      await page.waitForSelector('.a3-case-own');
      const rr = rightReport();
      for (const [i, v] of Object.entries(rr)) await page.fill(`[data-a3="taskinput"][data-p="${i}"]`, v);
      await page.waitForTimeout(400);
      await page.click('[data-a3="casesubmit"]');
      await page.waitForSelector('.a3-case-score');
      ok(/Step 4: 5 of 5/.test(await page.textContent('.a3-case-score')), `${tag}: step 4 scores 5 of 5`);
      await page.waitForTimeout(400);
      await page.click('[data-a3="casenext"]');
      await page.waitForSelector('.a3-case-sum');
      ok(/29 of 29/.test(await page.textContent('.a3-case-marks')), `${tag}: the summary totals 29 of 29`);
      ok((await overflow()) <= 1, `${tag}: the summary does not scroll sideways`);
      /* The case's own controls. The back arrow in the bar above is the
         module's shared one, sized for every screen that carries it. */
      const small = await page.$$eval('.a3-case .a3-btn, .a3-case-src-s', bs =>
        bs.filter(b => b.offsetParent !== null && (b.offsetHeight < 44 || b.offsetWidth < 44)).map(b => b.textContent.trim()));
      ok(small.length === 0, `${tag}: every case button is at least 44px${small.length ? ' — ' + small.join(', ') : ''}`);
      await shot(page, `case-summary-${tag}.png`);
      const storeAfter = await page.evaluate(() => localStorage.getItem('prep_v2_aat3'));
      ok(storeAfter === storeBefore, `${tag}: the case wrote nothing to the learner's record`);
      await page.click('[data-a3="caseexit"]');
      await page.waitForSelector('.a3-casepanel');
      ok(/Work the case/.test(await page.textContent('.a3-casepanel')), `${tag}: back on the practice screen, the case can be started again`);
      await ctx.close();
    }
    ok(external.length === 0, `no request left the local server${external.length ? ' — ' + external.slice(0, 3).join(', ') : ''}`);
  } finally {
    await br.close();
    srv.close();
  }
}

browser().then(() => {
  console.log('');
  if (failures) {
    console.log(`${RED}${BOLD}── ${failures} of ${checks} checks failed${RESET}`);
    process.exit(1);
  }
  console.log(`${GREEN}${BOLD}── The FAPS applied case reconciles, marks and explains: ${checks} checks ✓${RESET}`);
  process.exit(0);
}).catch(e => { console.error(e); process.exit(1); });
