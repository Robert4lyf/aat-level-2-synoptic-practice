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
 *   §11 after the result: a clean full case names the next unfinished FAPS
 *       lesson after L3-FAPS-6E (or practice, once every later lesson is
 *       done); a result with mistakes keeps its suggestion as the primary
 *       action; a lesson opened from the result, and only that lesson, offers
 *       "Back to case result", which restores the same result and origin
 *   §12 the same, in Chromium at 360px and 390px: clean result → next lesson
 *       and back; drawings missed → L3-FAPS-7E and back, from the lesson and
 *       from its completion screen; normal lesson entry; the case from a
 *       lesson and from Practice; the diagnostic carried on; a completed
 *       successor; every lesson complete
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
  return runLesson(el);
}
/* Through the lesson on screen to its completion screen. */
function runLesson(el) {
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

/* ── §11 ───────────────────────────────────────────────────────────────────── */
section('11. after the result: the next step, and the way back');
const fapsOrder = [];
(FAPS || []).forEach(g => (g.lessons || []).forEach(l => fapsOrder.push(l.id)));
const fapsTitle = id => { for (const g of FAPS) for (const l of g.lessons || []) if (l.id === id) return l.title; return null; };
const after6E = fapsOrder.slice(fapsOrder.indexOf(C.fromLesson) + 1);
{
  ok(C.fromLesson === 'L3-FAPS-6E' && after6E[0] === 'L3-FAPS-6F', 'in the path, "Extending to the profit and position columns" follows the case\'s source lesson');
  let nx = C.nextAfter(fapsOrder, () => false);
  ok(nx.lesson === 'L3-FAPS-6F' && nx.skipped.length === 0 && nx.step && nx.step.id === 'extend',
    'nothing done: the next step is L3-FAPS-6F, which teaches step 3');
  nx = C.nextAfter(fapsOrder, id => id === 'L3-FAPS-6F');
  ok(nx.lesson === 'L3-FAPS-6G' && nx.skipped.join() === 'L3-FAPS-6F', 'L3-FAPS-6F done: the next is L3-FAPS-6G, passing over it');
  nx = C.nextAfter(fapsOrder, id => ['L3-FAPS-6F', 'L3-FAPS-6G', 'L3-FAPS-6H'].indexOf(id) !== -1);
  ok(nx.lesson === 'L3-FAPS-7A' && nx.step === null, 'the path\'s own order is followed past what the case touches, with no step claimed');
  nx = C.nextAfter(fapsOrder, id => id !== 'L3-FAPS-0A' && id !== 'L3-FAPS-1A');
  ok(nx.lesson === null && nx.skipped.length === after6E.length,
    'every later lesson done: no lesson is named, and earlier unfinished lessons are not a restart of FAPS');
  ok(C.nextAfter(fapsOrder, id => id === 'L3-FAPS-6G').lesson === 'L3-FAPS-6F', 'a later lesson done does not skip an earlier one');
  ok(C.nextAfter(['L3-FAPS-6F'], () => false) === null, 'a path without the source lesson names nothing');
  ok(C.stepTaughtIn('L3-FAPS-7E').id === 'report' && C.stepTaughtIn('L3-FAPS-6G').id === 'extend' && C.stepTaughtIn('L3-FAPS-8A') === null,
    'the step a lesson teaches comes from the suggestions\' own map');
  const t = C.taughtIn();
  ok(t.indexOf('L3-FAPS-6F') !== -1 && Object.values(C.lessonFor).every(id => t.indexOf(id) !== -1) && t.every(id => lessonIds.has(id)),
    'the lessons the steps are taught in are every mapped lesson, and all exist');
}
function workAll(el, report) {
  fillCalc(el, rightCalc()); D.click(el, 'casesubmit'); D.click(el, 'casenext');
  fillCells(el, rightPostCells()); D.click(el, 'casesubmit'); D.click(el, 'casenext');
  fillCells(el, rightExtendCells()); D.click(el, 'casesubmit'); D.click(el, 'casenext');
  fillReport(el, report || rightReport()); D.click(el, 'casesubmit'); D.click(el, 'casenext');
}
const primaries = h => (h.match(/class="a3-btn a3-btn-primary"[^>]*>[^<]*/g) || []);
const marksTable = h => (/<table class="a3-table a3-case-marks">[\s\S]*?<\/table>/.exec(h) || [''])[0];
const recsList = h => (/<ol class="a3-case-recs">[\s\S]*?<\/ol>/.exec(h) || [''])[0];
const barTitle = h => decode((/class="a3-lessonbar-t">([^<]*)</.exec(h) || [])[1] || '');
const missDrawings = () => { const r = rightReport(); r[4] = '58300'; return r; };
const seeded = lessons => D.fakeStore({ [D.STORE_KEY]: JSON.stringify({ lessons }) });
{
  /* A clean full case, from Practice. */
  const st = D.fakeStore();
  const M = D.loadUI(st);
  const el = D.fakeEl();
  M.AAT3_UI.reset('practice', 'faps');
  M.AAT3_UI.mount(el);
  hit(el, 'casestart', { 'data-mode': 'full' });
  const before = st.getItem(D.STORE_KEY);
  workAll(el);
  let h = el.innerHTML;
  ok(/Total<\/th><td class="a3-num">29 of 29</.test(h), 'a clean case totals 29 of 29');
  const p = primaries(h);
  ok(p.length === 1 && /data-a3="caselesson"/.test(p[0]) && /data-id="L3-FAPS-6F"/.test(p[0]) && /Open the next lesson/.test(p[0]),
    'its one primary action opens the next lesson, L3-FAPS-6F');
  ok(/class="a3-case-rec-t" id="a3-case-next-t">Extending to the profit and position columns</.test(h) && /aria-describedby="a3-case-next-t"/.test(h),
    'which it names, and the button is described by the name');
  ok(/Why this next: it is the next lesson in the FAPS path after “The adjustments columns”, the lesson this case is built on\. It teaches the work behind step 3 of the case, “Extend the trial balance”\./.test(decode(h)),
    'saying why it follows the case');
  ok(/class="a3-btn a3-btn-ghost" type="button" data-a3="caseexit">Back to practice/.test(h) && /data-a3="caserestart">Work the case again/.test(h),
    'Back and "Work the case again" are still there, quieter');
  ok(/no lesson has been marked complete/.test(h) && /This result is not saved/.test(h) && !/ready for (the|your) assessment/i.test(h),
    'nothing is claimed complete, saved or ready');
  const marks = marksTable(h), next = recsList(h);
  D.click(el, 'caselesson');
  h = el.innerHTML;
  ok(barTitle(h) === fapsTitle('L3-FAPS-6F') && /a3-lessonbar-m">Reading · card 1 of/.test(h), 'it opens L3-FAPS-6F at its first card');
  ok(D.nodes(el, 'casereturn').length === 1 && /Larkspur Lighting: 29 of 29 app practice marks\. Not saved\./.test(h),
    'with "Back to case result", and the score it goes back to');
  /* The lesson keeps its reading position, as any lesson does; the record of
     progress is untouched. */
  ok(!(JSON.parse(st.getItem(D.STORE_KEY) || '{}').lessons || {})['L3-FAPS-6F'] && st.getItem(D.STORE_KEY) === before,
    'opening it completes nothing, and the case wrote nothing to the progress record');
  D.click(el, 'next');
  ok(D.nodes(el, 'casereturn').length === 1, 'the way back stays while the lesson is read');
  D.click(el, 'casereturn');
  h = el.innerHTML;
  ok(/Case finished: what to study next/.test(h) && marksTable(h) === marks && recsList(h) === next,
    'Back to case result restores the same marks and the same next step');
  ok(/data-a3="caseexit">Back to practice/.test(h), 'and the same origin');
  D.click(el, 'caseexit');
  ok(/a3-casepanel/.test(el.innerHTML), 'Back from the result still goes to Practice');
  D.click(el, 'topath');
  D.click(el, 'open', n => n.getAttribute('data-id') === 'L3-FAPS-6F');
  ok(barTitle(el.innerHTML) === fapsTitle('L3-FAPS-6F') && D.nodes(el, 'casereturn').length === 0,
    'opened from the path, the same lesson has no "Back to case result"');
}
{
  /* Drawings missed: 28 of 29, the capital lesson, and back — from the lesson
     and from its completion screen. */
  const st = D.fakeStore();
  const M = D.loadUI(st);
  const el = D.fakeEl();
  M.AAT3_UI.reset('practice', 'faps');
  M.AAT3_UI.mount(el);
  hit(el, 'casestart', { 'data-mode': 'full' });
  workAll(el, missDrawings());
  let h = el.innerHTML;
  ok(/Total<\/th><td class="a3-num">28 of 29</.test(h), 'drawings left out of closing capital: 28 of 29');
  const p = primaries(h);
  ok(p.length === 1 && /data-id="L3-FAPS-7E"/.test(p[0]) && /Open the lesson/.test(p[0]),
    'the suggestion, "The capital account of a sole trader", is the one primary action');
  ok(/The capital account of a sole trader<\/span><span class="a3-case-rec-w">Because of: Capital at 31 March 20X6</.test(h),
    'with its reason unchanged');
  ok(!/a3-case-next/.test(h) && /class="a3-btn a3-btn-ghost" type="button" data-a3="caseexit"/.test(h), 'no next-lesson step, and Back is quieter');
  const marks = marksTable(h), recs = recsList(h);
  D.click(el, 'caselesson', n => n.getAttribute('data-id') === 'L3-FAPS-7E');
  ok(barTitle(el.innerHTML) === fapsTitle('L3-FAPS-7E') && D.nodes(el, 'casereturn').length === 1, 'L3-FAPS-7E opens, with the way back');
  ok(runLesson(el), 'the lesson runs to its completion screen as normal');
  h = el.innerHTML;
  ok(D.nodes(el, 'casereturn').length === 1 && /class="a3-btn a3-btn-primary" data-a3="exit">Back to the path/.test(h),
    'its completion screen offers "Back to case result" too, beside the usual actions');
  ok((JSON.parse(st.getItem(D.STORE_KEY)).lessons || {})['L3-FAPS-7E'], 'answering the lesson records it as the lesson always does');
  D.click(el, 'retry');
  ok(D.nodes(el, 'casereturn').length === 1, 'Retry keeps the way back for the same lesson');
  D.click(el, 'casereturn');
  h = el.innerHTML;
  ok(marksTable(h) === marks && recsList(h) === recs && /28 of 29/.test(h), 'back on the same result: same marks, same suggestion and reason');
  ok(/a3-case-track-i is-done/.test(h) && (h.match(/a3-case-track-i is-done/g) || []).length === 4, 'with all four steps shown as marked');
  D.click(el, 'caselesson', n => n.getAttribute('data-id') === 'L3-FAPS-7E');
  D.click(el, 'exit');
  ok(/data-a3="open"/.test(el.innerHTML), 'the lesson\'s own back arrow still goes to the path');
  D.click(el, 'open', n => n.getAttribute('data-id') === 'L3-FAPS-7E');
  ok(D.nodes(el, 'casereturn').length === 0, 'and reopening it there carries no way back');
}
{
  /* From the lesson: the source lesson's completion screen, with the next
     lesson already done. */
  const st = seeded({ 'L3-FAPS-6F': { best: 100 } });
  const M = D.loadUI(st);
  const el = D.fakeEl();
  M.AAT3_UI.mount(el);
  D.click(el, 'openunit', n => n.getAttribute('data-unit') === 'faps');
  finishLesson(el, C.fromLesson);
  D.click(el, 'casestart');
  workAll(el);
  let h = el.innerHTML;
  ok(/data-id="L3-FAPS-6G"/.test(primaries(h)[0] || '') && /that you have not completed yet/.test(h),
    'L3-FAPS-6F already done: the next step is L3-FAPS-6G, saying why');
  D.click(el, 'caselesson');
  ok(barTitle(el.innerHTML) === fapsTitle('L3-FAPS-6G'), 'and opens it');
  D.click(el, 'casereturn');
  ok(/data-a3="caseexit">Back to the path/.test(el.innerHTML), 'back on the result, its origin is still the lesson');
  D.click(el, 'caseexit');
  ok(/data-a3="open"/.test(el.innerHTML) && !/a3-case-sum/.test(el.innerHTML), 'and Back goes to the path');
}
{
  /* Every FAPS lesson done: no lesson to name, so practice on the outcomes. */
  const all = {};
  fapsOrder.forEach(id => { all[id] = { best: 100 }; });
  const st = seeded(all);
  const M = D.loadUI(st);
  const el = D.fakeEl();
  M.AAT3_UI.reset('practice', 'faps');
  M.AAT3_UI.mount(el);
  hit(el, 'casestart', { 'data-mode': 'full' });
  workAll(el);
  const h = el.innerHTML;
  const p = primaries(h);
  ok(p.length === 1 && /data-a3="casepractice"/.test(p[0]) && D.nodes(el, 'caselesson').length === 0,
    'every lesson done: the primary action is practice, and no lesson is named');
  ok(/Practice questions: Outcomes 4, 5, 6 and 7/.test(h) && /you have completed every FAPS lesson after “The adjustments columns”/.test(decode(h)),
    'on the outcomes the steps are taught in, saying why');
  D.click(el, 'casepractice');
  ok(/Question 1 of \d+ · Outcomes 4, 5, 6 and 7/.test(el.innerHTML), 'it starts a practice run on those outcomes');
}
{
  /* The diagnostic: a suggestion first, carrying on still offered, and the
     final result still reachable from a lesson. */
  const st = D.fakeStore();
  const M = D.loadUI(st);
  const el = D.fakeEl();
  M.AAT3_UI.reset('practice', 'faps');
  M.AAT3_UI.mount(el);
  hit(el, 'casestart', { 'data-mode': 'diag' });
  const c = rightCalc(); c.picks[3] = 0;
  fillCalc(el, c); D.click(el, 'casesubmit'); D.click(el, 'casenext');
  fillCells(el, rightPostCells()); D.click(el, 'casesubmit'); D.click(el, 'casenext');
  let h = el.innerHTML;
  ok(primaries(h).length === 1 && /data-id="L3-FAPS-5B"/.test(primaries(h)[0]) &&
    /class="a3-btn a3-btn-ghost" type="button" data-a3="casecontinue"/.test(h),
    'a diagnostic with a mistake: the suggestion is primary, carrying on is still offered');
  D.click(el, 'caselesson');
  D.click(el, 'casereturn');
  ok(/Quick diagnostic: what to study next/.test(el.innerHTML) && /10 of 11/.test(el.innerHTML), 'back on the same diagnostic result');
  D.click(el, 'casecontinue');
  ok(/Step 3 of 4/.test(text(el.innerHTML)), 'and it carries on into step 3');
  fillCells(el, rightExtendCells()); D.click(el, 'casesubmit'); D.click(el, 'casenext');
  fillReport(el, rightReport()); D.click(el, 'casesubmit'); D.click(el, 'casenext');
  h = el.innerHTML;
  ok(/Case finished/.test(h) && /28 of 29/.test(h) && /data-id="L3-FAPS-5B"/.test(primaries(h)[0] || ''), 'to a final result of 28 of 29');
  D.click(el, 'caselesson');
  D.click(el, 'casereturn');
  ok(/Case finished/.test(el.innerHTML) && /28 of 29/.test(el.innerHTML), 'which a lesson opened from it can come back to');
  /* A clean diagnostic still leads with carrying on. */
  const st2 = D.fakeStore();
  const M2 = D.loadUI(st2);
  const el2 = D.fakeEl();
  M2.AAT3_UI.reset('practice', 'faps');
  M2.AAT3_UI.mount(el2);
  hit(el2, 'casestart', { 'data-mode': 'diag' });
  fillCalc(el2, rightCalc()); D.click(el2, 'casesubmit'); D.click(el2, 'casenext');
  fillCells(el2, rightPostCells()); D.click(el2, 'casesubmit'); D.click(el2, 'casenext');
  const p2 = primaries(el2.innerHTML);
  ok(p2.length === 1 && /data-a3="casecontinue"/.test(p2[0]), 'a clean diagnostic keeps "Carry on with steps 3 and 4" as its primary action');
}
{
  const src = fs.readFileSync(path.join(D.ROOT, 'aat3-ui.js'), 'utf8');
  ok(/function startLesson\(id\) \{\s*S\.caseLink = null;/.test(src), 'every way into a lesson clears the link back to a case');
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
    await afterResultInBrowser(br, port, external, shot);
    ok(external.length === 0, `no request left the local server${external.length ? ' — ' + external.slice(0, 3).join(', ') : ''}`);
  } finally {
    await br.close();
    srv.close();
  }
}

/* ── §12 ───────────────────────────────────────────────────────────────────── */
async function afterResultInBrowser(br, port, external, shot) {
  section('12. after the result, in Chromium at 360px and 390px');
  const base = `http://127.0.0.1:${port}`;
  const allDone = {};
  fapsOrder.forEach(id => { allDone[id] = { best: 100 }; });

  async function phone(vp, lessons) {
    const ctx = await br.newContext({ viewport: vp, serviceWorkers: 'block', hasTouch: true });
    await ctx.route('**/*', route => {
      const u = route.request().url();
      if (u.startsWith(base + '/')) return route.continue();
      external.push(u); return route.abort();
    });
    const page = await ctx.newPage();
    page.on('pageerror', e => ok(false, `${vp.width}px: page error: ${e.message}`));
    await page.addInitScript(seed => {
      if (sessionStorage.getItem('__seeded')) return;
      sessionStorage.setItem('__seeded', '1');
      localStorage.clear();
      localStorage.setItem('aatPrep_v2', JSON.stringify({ settings: { seenSplash: true } }));
      if (seed) localStorage.setItem('prep_v2_aat3', JSON.stringify({ lessons: seed }));
    }, lessons || null);
    await page.goto(`${base}/index.html`, { waitUntil: 'load' });
    await page.click('#subjectSwitcherBtn');
    await page.click('[data-switch-subject="aat3"]');
    await page.click('[data-a3="openunit"][data-unit="faps"]');
    await page.waitForSelector('[data-a3="open"]');
    return { ctx, page };
  }
  const pause = page => page.waitForTimeout(400);
  async function markAndNext(page) {
    await pause(page);
    await page.click('[data-a3="casesubmit"]');
    await page.waitForSelector('.a3-case-score');
    await pause(page);
    await page.click('[data-a3="casenext"]');
  }
  async function stepCalc(page, calc) {
    await page.waitForSelector('#a3-case-step-h');
    await pause(page);
    for (const [i, v] of Object.entries(calc.inputs)) await page.fill(`[data-a3="taskinput"][data-p="${i}"]`, v);
    for (const [i, o] of Object.entries(calc.picks)) await page.click(`[data-a3="taskpick"][data-p="${i}"][data-o="${o}"]`);
    await markAndNext(page);
  }
  async function stepCells(page, cells) {
    await page.waitForSelector('[data-a3="egcell"]');
    for (const [k, v] of Object.entries(cells)) if (v !== '') await page.fill(`[data-a3="egcell"][data-c="${k}"]`, v);
    await markAndNext(page);
  }
  async function stepReport(page, report) {
    await page.waitForSelector('.a3-case-own');
    for (const [i, v] of Object.entries(report)) await page.fill(`[data-a3="taskinput"][data-p="${i}"]`, v);
    await markAndNext(page);
    await page.waitForSelector('.a3-case-sum');
  }
  async function workCase(page, report) {
    await stepCalc(page, rightCalc());
    await stepCells(page, rightPostCells());
    await stepCells(page, rightExtendCells());
    await stepReport(page, report || rightReport());
  }
  /* Any lesson, through to its completion screen, the way a reader would. */
  async function runLessonB(page) {
    for (let i = 0; i < 80; i++) {
      await pause(page);
      if (await page.$('.a3-done')) return true;
      const has = sel => page.$(sel);
      if (await has('[data-a3="nextq"]')) { await page.click('[data-a3="nextq"]'); continue; }
      if (await has('[data-a3="trycheck"]')) {
        await page.fill('[data-a3="tryinput"]', '1'); await page.click('[data-a3="trycheck"]'); continue;
      }
      if (await has('[data-a3="next"]')) { await page.click('[data-a3="next"]'); continue; }
      if (await has('[data-a3="stepall"]')) { await page.click('[data-a3="stepall"]'); continue; }
      if (await has('[data-a3="step"]')) { await page.click('[data-a3="step"]'); continue; }
      if (await has('[data-a3="ans"]')) { await page.click('[data-a3="ans"] >> nth=0'); continue; }
      if (await has('[data-a3="tfsubmit"]')) {
        const rows = await page.$$eval('[data-a3="tf"][data-v="true"]', ns => ns.map(n => n.getAttribute('data-s')));
        for (const r of rows) await page.click(`[data-a3="tf"][data-s="${r}"][data-v="true"]`);
        await page.click('[data-a3="tfsubmit"]'); continue;
      }
      if (await has('[data-a3="numsubmit"]')) {
        await page.fill('[data-a3="numinput"]', '0'); await page.click('[data-a3="numsubmit"]'); continue;
      }
      return false;
    }
    return false;
  }
  const overflow = page => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  /* Every visible button in these places is a real, enabled, 44px target. */
  const badButtons = (page, sel) => page.$$eval(sel, bs => bs
    .filter(b => b.offsetParent !== null && (b.disabled || b.offsetHeight < 44 || b.offsetWidth < 44))
    .map(b => b.textContent.trim()));
  const focusIs = (page, sel) => page.evaluate(q => !!document.activeElement && document.activeElement.matches(q), sel);
  const txt = (page, sel) => page.$eval(sel, n => n.textContent.replace(/\s+/g, ' ').trim());
  const record = page => page.evaluate(() => JSON.parse(localStorage.getItem('prep_v2_aat3') || '{}'));
  const firstCard = id => { for (const g of FAPS) for (const l of g.lessons || []) if (l.id === id) return l.cards[0].h; return null; };
  async function inLesson(page, id, tag) {
    await page.waitForSelector('.a3-lessonbar-t');
    const t = await txt(page, '.a3-lessonbar-t');
    const h = await page.textContent('.a3-sheet');
    return t === fapsTitle(id) && h.indexOf(firstCard(id)) !== -1 && unitOfId(id) === 'faps';
  }
  const unitOfId = id => { for (const g of FAPS) for (const l of g.lessons || []) if (l.id === id) return g.unit; return null; };

  for (const vp of [{ width: 360, height: 740 }, { width: 390, height: 844 }]) {
    const tag = `${vp.width}px`;

    /* (1) A clean case from Practice, the next lesson, and back. Then (3)
       normal entry, and (2) drawings missed — in one fresh profile. */
    {
      const { ctx, page } = await phone(vp);
      await page.click('[data-a3="practice"]');
      await page.click('[data-a3="casestart"][data-mode="full"]');
      const recBefore = await page.evaluate(() => localStorage.getItem('prep_v2_aat3'));
      await workCase(page);
      ok(/29 of 29/.test(await txt(page, '.a3-case-marks tfoot')), `${tag}: a clean case totals 29 of 29`);
      const prim = await page.$$eval('.a3-case-sum .a3-btn-primary', bs => bs.map(b => [b.getAttribute('data-a3'), b.getAttribute('data-id'), b.textContent.trim()]));
      ok(prim.length === 1 && prim[0][0] === 'caselesson' && prim[0][1] === 'L3-FAPS-6F' && prim[0][2] === 'Open the next lesson',
        `${tag}: one primary action, "Open the next lesson" (L3-FAPS-6F)`);
      const nextTxt = await txt(page, '.a3-case-next');
      ok(nextTxt.indexOf(fapsTitle('L3-FAPS-6F')) === 0 && /Why this next: it is the next lesson in the FAPS path after “The adjustments columns”/.test(nextTxt) &&
        /step 3 of the case/.test(nextTxt), `${tag}: it names the lesson and says why it follows the case`);
      ok(/Back to practice/.test(await txt(page, '.a3-case-sum [data-a3="caseexit"]')) && !!(await page.$('.a3-case-sum [data-a3="caserestart"]')),
        `${tag}: Back and "Work the case again" are still offered`);
      ok((await overflow(page)) <= 1, `${tag}: the result does not scroll sideways`);
      const bad = await badButtons(page, '.a3-case-sum .a3-btn');
      ok(bad.length === 0, `${tag}: every button on the result is an enabled 44px target${bad.length ? ' — ' + bad.join(', ') : ''}`);
      await shot(page, `next-clean-result-${tag}.png`);
      const marks = await txt(page, '.a3-case-marks');
      await page.focus('.a3-case-next [data-a3="caselesson"]');
      await page.keyboard.press('Enter');
      ok(await inLesson(page, 'L3-FAPS-6F'), `${tag}: Enter opens L3-FAPS-6F, a FAPS lesson, at its first card`);
      ok(await focusIs(page, '[data-a3="casereturn"]'), `${tag}: focus lands on "Back to case result"`);
      ok(/^← ?Back to case result$/.test(await txt(page, '[data-a3="casereturn"]')) && /29 of 29 app practice marks/.test(await txt(page, '.a3-casereturn')),
        `${tag}: the way back names itself and the score`);
      const rec = await record(page);
      ok(!(rec.lessons || {})['L3-FAPS-6F'] && JSON.stringify(rec) === JSON.stringify(JSON.parse(recBefore || '{}')),
        `${tag}: before any answer, no completion is recorded and the record is unchanged`);
      ok((await overflow(page)) <= 1 && (await badButtons(page, '.a3-casereturn .a3-btn')).length === 0,
        `${tag}: the lesson with the way back does not scroll sideways, and its button is a 44px target`);
      await shot(page, `next-lesson-return-${tag}.png`);
      await page.keyboard.press('Enter');
      await page.waitForSelector('.a3-case-sum');
      ok(await focusIs(page, '#a3-case-sum-h'), `${tag}: Enter goes back, with focus on the result heading`);
      ok((await txt(page, '.a3-case-marks')) === marks && (await txt(page, '.a3-case-next')) === nextTxt,
        `${tag}: the same marks and the same next step`);

      /* (3) The origin, then normal lesson entry. */
      await page.click('.a3-case-sum [data-a3="caseexit"]');
      await page.waitForSelector('.a3-casepanel');
      ok(true, `${tag}: Back from the result goes to Practice, where the case came from`);
      await page.click('.a3-ctx-back[data-a3="topath"], [data-a3="topath"] >> nth=0');
      await page.click('[data-a3="open"][data-id="L3-FAPS-6F"]');
      ok(await inLesson(page, 'L3-FAPS-6F') && !(await page.$('[data-a3="casereturn"]')),
        `${tag}: opened from the path, the lesson has no "Back to case result"`);
      await page.click('[data-a3="exit"]');

      /* (2) Drawings missed. */
      await page.click('[data-a3="practice"]');
      await page.click('[data-a3="casestart"][data-mode="full"]');
      const r = rightReport(); r[4] = '58300';
      await workCase(page, r);
      ok(/28 of 29/.test(await txt(page, '.a3-case-marks tfoot')), `${tag}: drawings left out of closing capital: 28 of 29`);
      const prim2 = await page.$$eval('.a3-case-sum .a3-btn-primary', bs => bs.map(b => b.getAttribute('data-id')));
      const recTxt = await txt(page, '.a3-case-recs');
      ok(prim2.join() === 'L3-FAPS-7E' && recTxt.indexOf('The capital account of a sole trader') === 0 &&
        /Because of: Capital at 31 March 20X6/.test(recTxt), `${tag}: L3-FAPS-7E is the one primary action, with its reason`);
      const marks2 = await txt(page, '.a3-case-marks');
      await shot(page, `next-drawings-result-${tag}.png`);
      await page.click('[data-a3="caselesson"][data-id="L3-FAPS-7E"]');
      ok(await inLesson(page, 'L3-FAPS-7E'), `${tag}: it opens L3-FAPS-7E`);
      ok(!((await record(page)).lessons || {})['L3-FAPS-7E'], `${tag}: with no completion recorded before answering`);
      await page.click('[data-a3="casereturn"]');
      await page.waitForSelector('.a3-case-sum');
      ok((await txt(page, '.a3-case-marks')) === marks2 && (await txt(page, '.a3-case-recs')) === recTxt,
        `${tag}: back on the same result — same score, steps and reason`);
      ok((await page.$$('.a3-case-track-i.is-done')).length === 4, `${tag}: with all four steps marked`);
      /* Through the lesson, and back from its completion screen. */
      await page.click('[data-a3="caselesson"][data-id="L3-FAPS-7E"]');
      ok(await runLessonB(page), `${tag}: L3-FAPS-7E runs to its completion screen`);
      const doneBad = await badButtons(page, '.a3-done .a3-btn');
      const doneDims = await page.$$eval('.a3-done .a3-btn', bs => bs.map(b => b.textContent.trim() + ':' + b.offsetWidth + 'x' + b.offsetHeight));
      ok(!!(await page.$('.a3-done [data-a3="casereturn"]')), `${tag}: which offers "Back to case result"`);
      ok(doneBad.length === 0 && (await overflow(page)) <= 1,
        `${tag}: every button there is a 44px target, no sideways scroll${doneBad.length ? ' — ' + doneDims.join(', ') : ''}`);
      await shot(page, `next-lesson-done-return-${tag}.png`);
      await page.click('.a3-done [data-a3="casereturn"]');
      await page.waitForSelector('.a3-case-sum');
      ok((await txt(page, '.a3-case-marks')) === marks2 && (await txt(page, '.a3-case-recs')) === recTxt &&
        (await focusIs(page, '#a3-case-sum-h')), `${tag}: and back to the same result, focus on its heading`);

      /* The diagnostic: a suggestion, the way back, then carrying on. */
      await page.click('.a3-case-sum [data-a3="caseexit"]');
      await page.waitForSelector('.a3-casepanel');
      await page.click('[data-a3="casestart"][data-mode="diag"]');
      const c = rightCalc(); c.picks[3] = 0;
      await stepCalc(page, c);
      await stepCells(page, rightPostCells());
      await page.waitForSelector('.a3-case-sum');
      ok(/10 of 11/.test(await txt(page, '.a3-case-marks tfoot')) &&
        (await page.$$eval('.a3-case-sum .a3-btn-primary', bs => bs.map(b => b.getAttribute('data-id')))).join() === 'L3-FAPS-5B' &&
        !!(await page.$('.a3-case-sum .a3-btn-ghost[data-a3="casecontinue"]')),
        `${tag}: diagnostic 10 of 11: its suggestion is primary, carrying on is still offered`);
      await page.click('[data-a3="caselesson"][data-id="L3-FAPS-5B"]');
      await page.click('[data-a3="casereturn"]');
      await page.waitForSelector('[data-a3="casecontinue"]');
      await page.click('[data-a3="casecontinue"]');
      await page.waitForSelector('#a3-case-step-h');
      ok(/Step 3 of 4/.test(await txt(page, '#a3-case-step-h')), `${tag}: after going back, the diagnostic carries on into step 3`);
      await stepCells(page, rightExtendCells());
      await stepReport(page, rightReport());
      ok(/Case finished/.test(await txt(page, '#a3-case-sum-h')) && /28 of 29/.test(await txt(page, '.a3-case-marks tfoot')),
        `${tag}: to the final result, 28 of 29`);
      await page.click('[data-a3="caselesson"][data-id="L3-FAPS-5B"]');
      await page.click('[data-a3="casereturn"]');
      await page.waitForSelector('.a3-case-sum');
      ok(/Case finished/.test(await txt(page, '#a3-case-sum-h')), `${tag}: and the final result is still there to come back to`);
      await ctx.close();
    }

    /* (4) A completed successor, with the case opened from the lesson. */
    {
      const { ctx, page } = await phone(vp, { 'L3-FAPS-6F': { best: 100 } });
      await page.click(`[data-a3="open"][data-id="${C.fromLesson}"]`);
      ok(await runLessonB(page), `${tag}: "The adjustments columns" runs to its completion screen`);
      await page.click('.a3-done [data-a3="casestart"][data-mode="full"]');
      await workCase(page);
      const nx = await txt(page, '.a3-case-next');
      ok(nx.indexOf(fapsTitle('L3-FAPS-6G')) === 0 && /that you have not completed yet/.test(nx) &&
        (await page.$$eval('.a3-case-sum .a3-btn-primary', bs => bs.map(b => b.getAttribute('data-id')))).join() === 'L3-FAPS-6G',
        `${tag}: L3-FAPS-6F already done: the next step is L3-FAPS-6G, saying why`);
      await page.click('.a3-case-next [data-a3="caselesson"]');
      ok(await inLesson(page, 'L3-FAPS-6G'), `${tag}: and opens it`);
      await page.click('[data-a3="casereturn"]');
      await page.waitForSelector('.a3-case-sum');
      ok(/Back to the path/.test(await txt(page, '.a3-case-sum [data-a3="caseexit"]')), `${tag}: the result still knows it came from the lesson`);
      await page.click('.a3-case-sum [data-a3="caseexit"]');
      await page.waitForSelector('[data-a3="open"]');
      ok(!(await page.$('.a3-case')), `${tag}: and Back goes to the path`);
      await ctx.close();
    }

    /* (4) Every FAPS lesson complete: practice, said plainly. */
    {
      const { ctx, page } = await phone(vp, allDone);
      await page.click('[data-a3="practice"]');
      await page.click('[data-a3="casestart"][data-mode="full"]');
      await workCase(page);
      const nx = await txt(page, '.a3-case-next');
      ok(/^Practice questions: Outcomes 4, 5, 6 and 7/.test(nx) && /you have completed every FAPS lesson after “The adjustments columns”/.test(nx) &&
        !(await page.$('[data-a3="caselesson"]')), `${tag}: every lesson done: practice on Outcomes 4–7, no lesson named, saying why`);
      ok((await overflow(page)) <= 1 && (await badButtons(page, '.a3-case-sum .a3-btn')).length === 0,
        `${tag}: no sideways scroll, every button a 44px target`);
      await shot(page, `next-all-done-${tag}.png`);
      await page.focus('[data-a3="casepractice"]');
      await page.keyboard.press('Enter');
      await page.waitForSelector('.a3-lessonbar-m');
      ok(/Question 1 of \d+ · Outcomes 4, 5, 6 and 7/.test(await txt(page, '.a3-lessonbar-m')), `${tag}: Enter starts that practice run`);
      await ctx.close();
    }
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
