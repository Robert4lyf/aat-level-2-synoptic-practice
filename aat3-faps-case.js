/* AAT Level 3 — FAPS applied case: Larkspur Lighting.
 *
 * ONE ORIGINAL CASE, worked in four steps that follow the order the work is
 * done in: calculate the year-end adjustments from the notes, post them (both
 * sides) in the adjustments columns, extend the trial balance into the profit
 * or loss and financial position columns, then take figures into the
 * statements. It follows the lesson "The adjustments columns" (L3-FAPS-6E),
 * whose completion screen offers it, and the FAPS practice screen offers it
 * too, either whole or as a two-step quick diagnostic.
 *
 * THE BUSINESS, THE FIGURES AND THE MARKS ARE THIS APP'S OWN. The case is not
 * taken from an AAT paper, and its marks are app practice marks: one per
 * adjustment, line or figure, chosen so a reader can see where the marks went.
 * They say nothing about how AAT marks an assessment.
 *
 * THE ANSWER KEY IS WRITTEN OUT BY HAND below, and
 * scripts/check-aat3-faps-case.js works every figure out again from the
 * trial balance and the `facts`, then proves the trial balance, both
 * adjustments columns and the extended trial balance all balance and that net
 * assets equal closing capital. A key that only agreed with itself would prove
 * nothing.
 *
 * Pure data and pure marking: no DOM, no storage. aat3-ui.js draws it.
 */
(function (root) {
  'use strict';

  /* ── The source data ─────────────────────────────────────────────────────── */

  var ACCOUNTS = [
    { id: 'sales',    label: 'Sales',                                          cr: 184000 },
    { id: 'purch',    label: 'Purchases',                                      dr: 102000 },
    { id: 'openinv',  label: 'Inventory at 1 April 20X5',                      dr: 14000 },
    { id: 'wages',    label: 'Wages',                                          dr: 31500 },
    { id: 'rent',     label: 'Rent and rates',                                 dr: 9600 },
    { id: 'elec',     label: 'Electricity',                                    dr: 2900 },
    { id: 'fixcost',  label: 'Fixtures and fittings at cost',                  dr: 40000 },
    { id: 'fixdep',   label: 'Fixtures and fittings: accumulated depreciation', cr: 12000 },
    { id: 'recv',     label: 'Trade receivables',                              dr: 18600 },
    { id: 'allow',    label: 'Allowance for doubtful receivables',             cr: 600 },
    { id: 'bank',     label: 'Bank',                                           dr: 6200 },
    { id: 'pay',      label: 'Trade payables',                                 cr: 11400 },
    { id: 'vat',      label: 'VAT control',                                    cr: 3100 },
    { id: 'capital',  label: 'Capital',                                        cr: 21900 },
    { id: 'drawings', label: 'Drawings',                                       dr: 8200 },
    /* Accounts the year end adds. They carry no ledger balance. */
    { id: 'cinvspl',  label: 'Closing inventory: profit or loss' },
    { id: 'cinvsfp',  label: 'Closing inventory: financial position' },
    { id: 'depexp',   label: 'Depreciation charge' },
    { id: 'accruals', label: 'Accruals' },
    { id: 'prepay',   label: 'Prepayments' },
    { id: 'irrec',    label: 'Irrecoverable debts' },
    { id: 'allowadj', label: 'Allowance for doubtful receivables: adjustment' },
  ];

  /* The year-end facts, as numbers, so the check script can work the key out
     from them rather than reading it back. Each one also appears in `notes`,
     and the check holds the two together. */
  var FACTS = {
    closingInventory: 16500,
    depRate: 0.10,
    wagesOwed: 800,
    rentPaid: 2400, rentMonths: 3, rentMonthsNextYear: 2,
    badDebt: 600,
    allowRate: 0.05,
    elecMarchBill: 420,
  };

  var NOTES = [
    'Inventory was counted at close of business on 31 March 20X6 and valued at its cost of £16,500. Every line’s net realisable value is above its cost.',
    'Fixtures and fittings are depreciated at 10% a year on the straight-line basis, with no residual value. None were bought or sold in the year.',
    'Wages of £800 for the last week of March 20X6 were paid on 4 April 20X6. They are not in the trial balance.',
    'Rent of £2,400 was paid on 1 March 20X6 for the three months to 31 May 20X6. It is included in rent and rates.',
    'A credit customer owing £600 has stopped trading and nothing will be recovered. The debt is to be written off.',
    'The allowance for doubtful receivables is to be 5% of trade receivables after the write-off.',
    'The electricity bill for March 20X6, £420, arrived on 30 March 20X6 and was paid and posted that day.',
  ];

  /* ── The answer key, written out ─────────────────────────────────────────── */

  var KEY = {
    calc: { dep: 4000, prepay: 1600, allow: 300, elec: 1 },
    /* [adjustments Dr, adjustments Cr] */
    adj: {
      wages: [800, null], rent: [null, 1600], fixdep: [null, 4000],
      recv: [null, 600], allow: [null, 300],
      cinvspl: [null, 16500], cinvsfp: [16500, null], depexp: [4000, null],
      accruals: [null, 800], prepay: [1600, null], irrec: [600, null], allowadj: [300, null],
    },
    /* [profit or loss Dr, profit or loss Cr, financial position Dr, financial position Cr] */
    ext: {
      sales: [null, 184000, null, null],
      purch: [102000, null, null, null],
      openinv: [14000, null, null, null],
      wages: [32300, null, null, null],
      rent: [8000, null, null, null],
      elec: [2900, null, null, null],
      fixcost: [null, null, 40000, null],
      fixdep: [null, null, null, 16000],
      recv: [null, null, 18000, null],
      allow: [null, null, null, 900],
      bank: [null, null, 6200, null],
      pay: [null, null, null, 11400],
      vat: [null, null, null, 3100],
      capital: [null, null, null, 21900],
      drawings: [null, null, 8200, null],
      cinvspl: [null, 16500, null, null],
      cinvsfp: [null, null, 16500, null],
      depexp: [4000, null, null, null],
      accruals: [null, null, null, 800],
      prepay: [null, null, 1600, null],
      irrec: [600, null, null, null],
      allowadj: [300, null, null, null],
      profit: [36400, null, null, 36400],
    },
    report: { cos: 99500, profit: 36400, netrecv: 17100, cl: 15300, capital: 50100 },
  };

  /* ── The three misconceptions this case is built to catch ────────────────── */

  var MISCONCEPTIONS = {
    side: {
      title: 'Debit and credit the wrong way round',
      lesson: 'L3-FAPS-6E',
      text: 'Every adjustment is one debit and one credit of the same amount, and a pair posted the wrong way round still balances, so the column totals will not warn you. Before you post, say which account goes up as an expense or an asset (that is the debit) and which goes up as income, a liability or a deduction from an asset (that is the credit). Then check each pair against that, not against the totals.',
    },
    allowance: {
      title: 'The whole allowance and the movement mixed up',
      lesson: 'L3-FAPS-5F',
      text: 'The allowance is a running balance. Profit or loss is charged only with this year’s change in it: £900 needed less the £600 already held is £300. The statement of financial position deducts the whole allowance, £900, from receivables. Do the write-off first, then take 5% of what is left.',
    },
    accrual: {
      title: 'An accrual for a cost already in the books',
      lesson: 'L3-FAPS-5B',
      text: 'An accrual is for a cost of this year that is not yet in the books. The March electricity bill arrived and was posted on 30 March, so it is already inside the £2,900. Accruing it again charges March twice and adds £420 of liability that nobody is owed. Before you accrue, look in the note for “paid”, “posted” or “included”.',
    },
  };

  /* ── The steps ───────────────────────────────────────────────────────────── */

  var COLS_LEDGER = ['Ledger Dr £', 'Ledger Cr £'];
  var COLS_ADJ = ['Adjustments Dr £', 'Adjustments Cr £'];
  var COLS_EXT = ['Profit or loss Dr £', 'Profit or loss Cr £', 'Financial position Dr £', 'Financial position Cr £'];

  var CALC_PARTS = [
    { id: 'dep', type: 'numeric', unit: '£', label: 'Depreciation charge for the year on fixtures and fittings',
      exp: '£40,000 cost × 10% = £4,000. Straight line is charged on cost, the same every year, whatever depreciation has built up.',
      wrongs: { 2800: 'That is 10% of the carrying amount, £40,000 − £12,000. That is how the diminishing balance method works. Straight line is charged on cost: £40,000 × 10% = £4,000.' } },
    { id: 'prepay', type: 'numeric', unit: '£', label: 'Rent prepaid at 31 March 20X6',
      exp: '£2,400 covers March, April and May, so it is £800 a month. April and May belong to next year: £800 × 2 = £1,600 is prepaid.',
      wrongs: {
        2400: 'That is the whole payment. Only the part that belongs to next year is prepaid: April and May, £800 × 2 = £1,600.',
        800: 'That is the part that belongs to this year (March). The prepayment is the part paid for next year: April and May, £1,600.',
      } },
    { id: 'allow', type: 'numeric', unit: '£', label: 'Adjustment to the allowance for doubtful receivables, charged to profit or loss',
      exp: 'Receivables after the write-off are £18,600 − £600 = £18,000, and 5% of that is £900. £600 is already held, so profit or loss is charged with the increase: £900 − £600 = £300.',
      wrongs: {
        900: 'That is the whole allowance needed. £600 of it is already in the trial balance, so only the increase, £300, is charged.',
        930: 'That is 5% of £18,600, before the write-off. Write the debt off first: 5% of £18,000 is £900, and the increase is £300.',
        330: 'That uses £18,600, before the write-off: £930 − £600. Write the debt off first: 5% of £18,000 is £900, so the increase is £300.',
      },
      misc: { 900: 'allowance' } },
    { id: 'elec', type: 'choice', label: 'What year-end adjustment does the March electricity bill need?',
      options: ['Accrue £420 for March', 'None: the £2,900 already includes it', 'Prepay £420'],
      exp: 'The March bill was paid and posted on 30 March, so it is already in the £2,900. Nothing is owed and nothing is paid in advance, so there is no adjustment.',
      wrongs: { 2: 'A prepayment is for something paid now that belongs to next year. The March bill belongs to this year, and it is already posted.' },
      misc: { 0: 'accrual' } },
  ];

  /* Step 2 marks: one per adjustment, both sides, and one for leaving alone
     the rows nothing is posted to. `ft` names the step 1 figure the reader may
     carry across. */
  var POST_ITEMS = [
    { id: 'inv', label: 'Closing inventory', dr: 'cinvsfp', cr: 'cinvspl', amount: 16500,
      exp: 'Debit closing inventory in the financial position (the asset) and credit closing inventory in profit or loss (it reduces cost of sales), £16,500 each.' },
    { id: 'dep', label: 'Depreciation', dr: 'depexp', cr: 'fixdep', amount: 4000, ft: 'dep',
      exp: 'Debit the depreciation charge and credit accumulated depreciation, £4,000 each. The cost account is never touched.' },
    { id: 'wages', label: 'Wages accrual', dr: 'wages', cr: 'accruals', amount: 800,
      exp: 'Debit wages (the expense goes up) and credit accruals (a liability), £800 each.' },
    { id: 'prepay', label: 'Rent prepayment', dr: 'prepay', cr: 'rent', amount: 1600, ft: 'prepay',
      exp: 'Debit prepayments (an asset) and credit rent and rates (the expense goes down), £1,600 each.' },
    { id: 'irrec', label: 'Irrecoverable debt', dr: 'irrec', cr: 'recv', amount: 600,
      exp: 'Debit irrecoverable debts (an expense) and credit trade receivables, £600 each.' },
    { id: 'allow', label: 'Allowance increase', dr: 'allowadj', cr: 'allow', amount: 300, ft: 'allow',
      exp: 'Debit the allowance adjustment (an expense) and credit the allowance, with the increase only: £300.' },
    { id: 'none', label: 'Rows with no adjustment left empty', none: true,
      exp: 'Nothing is posted to sales, purchases, opening inventory, electricity, fixtures at cost, bank, payables, VAT, capital or drawings.' },
  ];

  /* Step 3: the lines a reader extends. Every other line is printed already
     extended, so the profit can be found from the whole column. */
  var EXTEND_ROWS = ['wages', 'rent', 'fixdep', 'recv', 'allow', 'cinvspl', 'cinvsfp', 'depexp',
                     'accruals', 'prepay', 'irrec', 'allowadj'];
  var EXTEND_EXP = {
    wages: '£31,500 + £800 accrued = £32,300, an expense: profit or loss debit.',
    rent: '£9,600 − £1,600 prepaid = £8,000, an expense: profit or loss debit.',
    fixdep: '£12,000 + £4,000 = £16,000, a deduction from the asset: financial position credit.',
    recv: '£18,600 − £600 written off = £18,000, an asset: financial position debit.',
    allow: '£600 + £300 = £900, the whole allowance, deducted from receivables: financial position credit.',
    cinvspl: 'Closing inventory reduces cost of sales: profit or loss credit, £16,500.',
    cinvsfp: 'Closing inventory is an asset: financial position debit, £16,500.',
    depexp: 'The charge for the year is an expense: profit or loss debit, £4,000.',
    accruals: 'Wages owed are a liability: financial position credit, £800.',
    prepay: 'Rent paid in advance is an asset: financial position debit, £1,600.',
    irrec: 'The write-off is an expense: profit or loss debit, £600.',
    allowadj: 'Only the increase is an expense: profit or loss debit, £300.',
    profit: 'Profit or loss credits total £200,500 and debits £164,100, so the profit is £36,400. It goes in the profit or loss debit column to balance it, and in the financial position credit column, where it adds to capital.',
  };

  var REPORT_PARTS = [
    { id: 'cos', label: 'Cost of sales', unit: '£',
      exp: 'Opening inventory £14,000 + purchases £102,000 − closing inventory £16,500 = £99,500.',
      wrongs: {
        116000: 'That leaves out closing inventory. It is deducted: £116,000 − £16,500 = £99,500.',
        132500: 'That adds closing inventory. Unsold goods are deducted from cost of sales: £116,000 − £16,500 = £99,500.',
      } },
    { id: 'profit', label: 'Profit for the year', unit: '£',
      exp: 'Gross profit £184,000 − £99,500 = £84,500, less expenses of £48,100 (wages £32,300, rent and rates £8,000, electricity £2,900, depreciation £4,000, irrecoverable debts £600, allowance £300) = £36,400.' },
    { id: 'netrecv', label: 'Trade receivables, net of the allowance for doubtful receivables', unit: '£',
      exp: '£18,000 after the write-off, less the whole allowance of £900 = £17,100.',
      wrongs: {
        17700: 'That deducts only this year’s increase, £300. The statement of financial position deducts the whole allowance: £18,000 − £900 = £17,100.',
        17400: 'That deducts last year’s allowance, £600. Use the allowance after this year’s adjustment: £18,000 − £900 = £17,100.',
        17670: 'That starts from £18,600, before the write-off. £18,000 − £900 = £17,100.',
      },
      misc: { 17700: 'allowance' } },
    { id: 'cl', label: 'Total current liabilities', unit: '£',
      exp: 'Trade payables £11,400 + VAT £3,100 + accruals £800 = £15,300.',
      wrongs: {
        15720: 'That includes £420 of electricity accrued. The March bill is already posted, so nothing is owed for it: £15,300.',
        14500: 'That leaves out the £800 of wages accrued. It is owed at the year end, so it is a current liability: £15,300.',
      },
      misc: { 15720: 'accrual' } },
    { id: 'capital', label: 'Capital at 31 March 20X6', unit: '£',
      exp: 'Opening capital £21,900 + profit £36,400 − drawings £8,200 = £50,100. Net assets come to the same figure.',
      wrongs: { 58300: 'That leaves out drawings. What the owner took out is deducted: £58,300 − £8,200 = £50,100.' } },
  ];

  var STEPS = [
    { id: 'calc', n: 1, short: 'Work out', title: 'Work out the adjustments',
      intro: 'Use the trial balance and the year-end notes to work out these figures.' },
    { id: 'post', n: 2, short: 'Post', title: 'Post the adjustments',
      intro: 'Enter each year-end adjustment in the adjustments columns, both sides of it. Leave a row empty if nothing is posted to it. If you worked out a figure in step 1, use your own figure.' },
    { id: 'extend', n: 3, short: 'Extend', title: 'Extend the trial balance',
      intro: 'Extend each line that has an adjustment into the profit or loss or the financial position columns. The adjustments shown are the correct ones, so a slip in step 2 does not carry into this step. Lines with no adjustment are already extended. Then enter the profit for the year on the last line, on both sides.' },
    { id: 'report', n: 4, short: 'Report', title: 'Into the financial statements',
      intro: 'Take these figures into the statements. Your own extended trial balance from step 3 is shown below. If you carry one of your own figures across correctly, you get a follow-through mark even if that figure was wrong.' },
  ];

  /* What the quick diagnostic covers: the first two steps. */
  var DIAG_STEPS = ['calc', 'post'];

  /* ── Small helpers ───────────────────────────────────────────────────────── */

  function acct(id) {
    for (var i = 0; i < ACCOUNTS.length; i++) if (ACCOUNTS[i].id === id) return ACCOUNTS[i];
    return null;
  }
  function rowIndex(rows, id) {
    for (var i = 0; i < rows.length; i++) if (rows[i].id === id) return i;
    return -1;
  }
  /* A typed amount. Blank is null; a typed 0 is 0; anything unreadable is NaN,
     which matches nothing and is never treated as blank. */
  function amount(v) {
    if (v == null) return null;
    var s = String(v).replace(/[£,\s]/g, '');
    if (s === '') return null;
    var n = Number(s);
    return isFinite(n) ? n : NaN;
  }
  function same(a, b) { return a != null && b != null && !isNaN(a) && Math.abs(a - b) < 0.005; }
  /* An empty cell. A typed zero says the same thing, as it does in every other
     entry grid in the app. */
  function clear(v) { return v === null || v === 0; }
  function money(v) {
    if (v == null || isNaN(v)) return '—';
    var neg = v < 0;
    var s = Math.abs(v).toLocaleString('en-GB', { maximumFractionDigits: 2 });
    return (neg ? '−' : '') + '£' + s;
  }

  /* ── Grids for the UI, in the shape question-grid.js draws ───────────────── */

  function postGrid() {
    return {
      title: 'Extended trial balance: adjustments',
      rowHeader: 'Account',
      columns: COLS_LEDGER.concat(COLS_ADJ),
      hint: 'Each adjustment is a debit and a credit of the same amount. Leave rows with no adjustment empty.',
      rows: ACCOUNTS.map(function (a) {
        var k = KEY.adj[a.id] || [null, null];
        return { id: a.id, label: a.label, cells: { 0: a.dr == null ? null : a.dr, 1: a.cr == null ? null : a.cr, 2: k[0], 3: k[1] }, given: [0, 1] };
      }),
    };
  }

  function extendGrid() {
    var rows = ACCOUNTS.map(function (a) {
      var adj = KEY.adj[a.id] || [null, null];
      var ext = KEY.ext[a.id];
      var asked = EXTEND_ROWS.indexOf(a.id) !== -1;
      return {
        id: a.id, label: a.label,
        cells: { 0: a.dr == null ? null : a.dr, 1: a.cr == null ? null : a.cr, 2: adj[0], 3: adj[1],
                 4: ext[0], 5: ext[1], 6: ext[2], 7: ext[3] },
        given: asked ? [0, 1, 2, 3] : [0, 1, 2, 3, 4, 5, 6, 7],
      };
    });
    var p = KEY.ext.profit;
    rows.push({ id: 'profit', label: 'Profit for the year',
      cells: { 0: null, 1: null, 2: null, 3: null, 4: p[0], 5: p[1], 6: p[2], 7: p[3] }, given: [0, 1, 2, 3] });
    return {
      title: 'Extended trial balance',
      rowHeader: 'Account',
      columns: COLS_LEDGER.concat(COLS_ADJ, COLS_EXT),
      hint: 'Put each figure in the one column it belongs in and leave the other three empty. The profit goes on both sides.',
      rows: rows,
    };
  }

  /* Where step 3's ASKED cells are, as "ri:ci" keys. */
  function extendAskedRows() { return EXTEND_ROWS.concat(['profit']); }

  /* ── Marking ─────────────────────────────────────────────────────────────── */

  function item(id, label, ok, ft, given, expected, note) {
    return { id: id, label: label, mark: ok || ft ? 1 : 0, ft: !!ft && !ok, given: given, expected: expected, note: note || '' };
  }
  function addMisc(out, id, where) {
    if (!out.misc[id]) out.misc[id] = [];
    if (out.misc[id].indexOf(where) === -1) out.misc[id].push(where);
  }
  function total(out) {
    out.marks = out.items.reduce(function (n, it) { return n + it.mark; }, 0);
    out.ft = out.items.filter(function (it) { return it.ft; }).length;
    out.max = out.items.length;
    return out;
  }

  /* Step 1. `a` = { inputs: {partIndex: text}, picks: {partIndex: optionIndex} } */
  function markCalc(a) {
    a = a || {};
    var inputs = a.inputs || {}, picks = a.picks || {};
    var out = { step: 'calc', items: [], misc: {} };
    CALC_PARTS.forEach(function (p, pi) {
      var where = 'Step 1: ' + p.label.charAt(0).toLowerCase() + p.label.slice(1);
      if (p.type === 'choice') {
        var pick = picks[pi];
        var okc = pick === KEY.calc[p.id];
        var note = okc ? '' : (pick != null && p.wrongs && p.wrongs[pick]) || p.exp;
        if (!okc && pick != null && p.misc && p.misc[pick]) addMisc(out, p.misc[pick], where);
        out.items.push(item('calc.' + p.id, p.label, okc, false,
          pick == null ? null : p.options[pick], p.options[KEY.calc[p.id]], note));
        return;
      }
      var v = amount(inputs[pi]);
      var key = KEY.calc[p.id];
      var ok = same(v, key);
      var wnote = !ok && v != null && p.wrongs && p.wrongs[v];
      if (!ok && v != null && p.misc && p.misc[v]) addMisc(out, p.misc[v], where);
      out.items.push(item('calc.' + p.id, p.label, ok, false, v, key, ok ? '' : (wnote || p.exp)));
    });
    return total(out);
  }

  /* Step 1's own figures, for follow-through. Only a figure that differs from
     the key can earn one: a right figure earns the full mark already. */
  function ownCalc(calcAns) {
    var inputs = (calcAns && calcAns.inputs) || {};
    var own = {};
    CALC_PARTS.forEach(function (p, pi) { if (p.type === 'numeric') own[p.id] = amount(inputs[pi]); });
    return own;
  }

  /* Step 2. `cells` = {"ri:ci": text} on postGrid(); `calcAns` = step 1's answers. */
  function markPost(cells, calcAns) {
    cells = cells || {};
    var g = postGrid();
    var out = { step: 'post', items: [], misc: {} };
    var own = ownCalc(calcAns);
    function cell(id, ci) { return amount(cells[rowIndex(g.rows, id) + ':' + ci]); }
    var used = {};
    POST_ITEMS.forEach(function (it) {
      if (it.none) return;
      used[it.dr] = 1; used[it.cr] = 1;
      var dDr = cell(it.dr, 2), dCr = cell(it.dr, 3), cDr = cell(it.cr, 2), cCr = cell(it.cr, 3);
      function posted(v) { return same(dDr, v) && clear(dCr) && clear(cDr) && same(cCr, v); }
      function swapped(v) { return v != null && (same(dCr, v) || same(cDr, v)); }
      var ok = posted(it.amount);
      var ownV = it.ft ? own[it.ft] : null;
      var ft = !ok && ownV != null && !isNaN(ownV) && !same(ownV, it.amount) && ownV !== 0 && posted(ownV);
      var where = 'Step 2: ' + it.label.toLowerCase();
      if (!ok && !ft && (swapped(it.amount) || (ownV != null && swapped(ownV)))) addMisc(out, 'side', where);
      if (it.id === 'allow' && (same(dDr, 900) || same(cCr, 900))) addMisc(out, 'allowance', where);
      if (it.id === 'wages' && same(cCr, KEY.adj.accruals[1] + FACTS.elecMarchBill)) addMisc(out, 'accrual', 'Step 2: accruals');
      var note = ok ? '' : ft
        ? 'Follow-through: you posted your own step 1 figure, ' + money(ownV) + ', to the right sides. The correct figure is ' + money(it.amount) + '.'
        : it.exp;
      out.items.push(item('post.' + it.id, it.label, ok, ft,
        null, it.amount, note));
    });
    /* Every other row must be left clear — a mark only for a reader who has
       posted something: an empty grid has not chosen to leave anything out. */
    var stray = [], touched = 0;
    g.rows.forEach(function (r, ri) {
      if (!clear(amount(cells[ri + ':2'])) || !clear(amount(cells[ri + ':3']))) touched++;
    });
    g.rows.forEach(function (r, ri) {
      if (used[r.id]) return;
      var dr = amount(cells[ri + ':2']), cr = amount(cells[ri + ':3']);
      if (!clear(dr) || !clear(cr)) stray.push(r);
      if (r.id === 'elec' && (same(dr, FACTS.elecMarchBill) || same(cr, FACTS.elecMarchBill))) addMisc(out, 'accrual', 'Step 2: electricity');
    });
    var noneIt = POST_ITEMS[POST_ITEMS.length - 1];
    out.items.push(item('post.none', noneIt.label, touched > 0 && stray.length === 0, false, null, null,
      stray.length ? 'Something was posted to ' + stray.map(function (r) { return r.label.toLowerCase(); }).join(', ') +
        ', which no adjustment touches. ' + noneIt.exp
        : touched ? '' : 'Nothing was posted, so there is nothing to have left alone. ' + noneIt.exp));
    return total(out);
  }

  /* The profit a reader's own extension implies: profit or loss credits less
     debits, every line but the profit line, printed lines included. */
  function ownProfit(cells) {
    var g = extendGrid();
    var dr = 0, cr = 0;
    g.rows.forEach(function (r, ri) {
      if (r.id === 'profit') return;
      var printed = r.given.indexOf(4) !== -1;
      var d = printed ? r.cells[4] : amount(cells[ri + ':4']);
      var c = printed ? r.cells[5] : amount(cells[ri + ':5']);
      if (d != null && !isNaN(d)) dr += d;
      if (c != null && !isNaN(c)) cr += c;
    });
    return Math.round((cr - dr) * 100) / 100;
  }

  /* Step 3. `cells` = {"ri:ci": text} on extendGrid(). */
  function markExtend(cells) {
    cells = cells || {};
    var g = extendGrid();
    var out = { step: 'extend', items: [], misc: {} };
    extendAskedRows().forEach(function (id) {
      var ri = rowIndex(g.rows, id);
      var r = g.rows[ri];
      var key = [r.cells[4], r.cells[5], r.cells[6], r.cells[7]];
      var got = [4, 5, 6, 7].map(function (ci) { return amount(cells[ri + ':' + ci]); });
      function placed(k) {
        return k.every(function (kv, i) { return kv == null ? clear(got[i]) : same(got[i], kv); });
      }
      var ok = placed(key);
      var ft = false, note = '';
      var label = r.label;
      if (id === 'profit') {
        var own = ownProfit(cells);
        if (!ok && !same(own, KEY.ext.profit[0]) && own !== 0) {
          ft = own > 0 ? placed([own, null, null, own]) : placed([null, -own, -own, null]);
        }
        if (!ok && !ft && same(got[1], KEY.ext.profit[0]) && same(got[2], KEY.ext.profit[0])) addMisc(out, 'side', 'Step 3: profit for the year');
        note = ok ? '' : ft
          ? 'Follow-through: your own profit or loss columns give ' + money(own) + ', and you entered it on both sides correctly. The correct profit is ' + money(KEY.ext.profit[0]) + '.'
          : EXTEND_EXP.profit;
      } else {
        var j = -1;
        key.forEach(function (kv, i) { if (kv != null) j = i; });
        var opposite = j ^ 1;
        if (!ok && j !== -1 && same(got[opposite], key[j])) addMisc(out, 'side', 'Step 3: ' + label.toLowerCase());
        if (id === 'allow' && same(got[3], KEY.adj.allow[1])) addMisc(out, 'allowance', 'Step 3: ' + label.toLowerCase());
        if (id === 'allowadj' && same(got[0], 900)) addMisc(out, 'allowance', 'Step 3: ' + label.toLowerCase());
        if (!ok) {
          var other = j < 2 ? j + 2 : j - 2;
          note = (j !== -1 && same(got[other], key[j])
            ? 'Right figure, wrong statement. '
            : j !== -1 && same(got[opposite], key[j]) ? 'Right figure, wrong side. ' : '') + EXTEND_EXP[id];
        }
      }
      out.items.push(item('extend.' + id, label, ok, ft, null, null, note));
    });
    return total(out);
  }

  /* Step 4. `inputs` = {partIndex: text}; `extendCells` = step 3's cells. */
  function markReport(inputs, extendCells) {
    inputs = inputs || {};
    var ec = extendCells || {};
    var g = extendGrid();
    function ext(id, ci) {
      var ri = rowIndex(g.rows, id);
      var r = g.rows[ri];
      if (r.given.indexOf(ci) !== -1) return r.cells[ci];
      var v = amount(ec[ri + ':' + ci]);
      return v == null || isNaN(v) ? 0 : v;
    }
    var vals = {};
    REPORT_PARTS.forEach(function (p, pi) { vals[p.id] = amount(inputs[pi]); });
    var ownProfitRow = amount(ec[rowIndex(g.rows, 'profit') + ':4']);
    /* What each figure comes to on the reader's OWN step 3 figures. */
    var ownFig = {
      cos: null,
      profit: [ownProfit(ec), ownProfitRow],
      netrecv: [ext('recv', 6) - ext('allow', 7)],
      cl: [ext('pay', 7) + ext('vat', 7) + ext('accruals', 7)],
      capital: vals.profit == null || isNaN(vals.profit) ? null
        : [acct('capital').cr + vals.profit - acct('drawings').dr],
    };
    var out = { step: 'report', items: [], misc: {} };
    REPORT_PARTS.forEach(function (p) {
      var v = vals[p.id], key = KEY.report[p.id];
      var ok = same(v, key);
      var ft = false, ftFrom = null;
      if (!ok && v != null && ownFig[p.id]) {
        ownFig[p.id].forEach(function (o) {
          if (!ft && o != null && !isNaN(o) && !same(o, key) && same(v, o)) { ft = true; ftFrom = o; }
        });
      }
      if (!ok && !ft && v != null && p.misc && p.misc[v]) addMisc(out, p.misc[v], 'Step 4: ' + p.label.toLowerCase());
      var note = ok ? '' : ft
        ? 'Follow-through: ' + money(ftFrom) + ' is right for ' +
          (p.id === 'capital' ? 'your own profit figure above' : 'your own step 3 figures') +
          '. The correct figure is ' + money(key) + '.'
        : (v != null && p.wrongs && p.wrongs[v]) || p.exp;
      out.items.push(item('report.' + p.id, p.label, ok, ft, v, key, note));
    });
    return total(out);
  }

  /* ── What to study next ──────────────────────────────────────────────────── */

  var LESSON_FOR = {
    'calc.dep': 'L3-FAPS-4B', 'calc.prepay': 'L3-FAPS-5B', 'calc.allow': 'L3-FAPS-5F', 'calc.elec': 'L3-FAPS-5B',
    'post.inv': 'L3-FAPS-5H', 'post.dep': 'L3-FAPS-4D', 'post.wages': 'L3-FAPS-6E', 'post.prepay': 'L3-FAPS-6E',
    'post.irrec': 'L3-FAPS-5E', 'post.allow': 'L3-FAPS-5F', 'post.none': 'L3-FAPS-6E',
    'extend.profit': 'L3-FAPS-6G',
    'report.cos': 'L3-FAPS-7C', 'report.profit': 'L3-FAPS-7C', 'report.netrecv': 'L3-FAPS-7D',
    'report.cl': 'L3-FAPS-7D', 'report.capital': 'L3-FAPS-7E',
  };
  function lessonFor(itemId) {
    if (LESSON_FOR[itemId]) return LESSON_FOR[itemId];
    if (itemId.indexOf('extend.') === 0) return 'L3-FAPS-6F';
    return null;
  }
  var MAX_RECS = 3;

  /* A short list of lessons to go back to, from what went wrong: the
     misconceptions first, then anything else missed, in the order of the case.
     A follow-through mark means the method was right, so it sends nobody back.
     Suggestions only: nothing is locked, and nothing is marked complete. */
  function recommend(results, mode) {
    var recs = [], seen = {};
    function add(lesson, why) {
      if (!lesson || seen[lesson] || recs.length >= MAX_RECS) return;
      seen[lesson] = 1;
      recs.push({ lesson: lesson, why: why });
    }
    var all = (results || []).filter(Boolean);
    ['accrual', 'allowance', 'side'].forEach(function (m) {
      if (all.some(function (r) { return r.misc && r.misc[m]; })) add(MISCONCEPTIONS[m].lesson, MISCONCEPTIONS[m].title);
    });
    all.forEach(function (r) {
      r.items.forEach(function (it) { if (!it.mark) add(lessonFor(it.id), it.label); });
    });
    if (!recs.length && mode === 'diag') add('L3-FAPS-6F', 'Next in the case: extending the trial balance');
    return recs;
  }

  /* ── After a full case with nothing to go back to ────────────────────────── */

  var FROM_LESSON = 'L3-FAPS-6E';

  /* The first step of the case whose items are taught in this lesson, read
     off the same map the suggestions use, or null if none are. */
  function stepTaughtIn(lessonId) {
    for (var i = 0; i < STEPS.length; i++) {
      var pre = STEPS[i].id + '.';
      if (lessonFor(pre) === lessonId) return STEPS[i];
      for (var k in LESSON_FOR) if (k.indexOf(pre) === 0 && LESSON_FOR[k] === lessonId) return STEPS[i];
    }
    return null;
  }

  /* The next lesson on the unit's path after the one this case is built on,
     passing over any the learner has already completed. `order` is the unit's
     lesson ids in path order and `isDone(id)` is the learner's own progress.
     `lesson` is null when every later lesson is done: the caller then offers
     something else and says why, rather than naming a lesson already finished.
     A suggestion only: it marks nothing complete. */
  function nextAfter(order, isDone) {
    var ids = order || [];
    var at = ids.indexOf(FROM_LESSON);
    if (at === -1) return null;
    var skipped = [];
    for (var i = at + 1; i < ids.length; i++) {
      if (!isDone(ids[i])) return { lesson: ids[i], step: stepTaughtIn(ids[i]), skipped: skipped };
      skipped.push(ids[i]);
    }
    return { lesson: null, step: null, skipped: skipped };
  }

  /* Every lesson a step of this case is taught in. */
  function taughtIn() {
    var out = [];
    Object.keys(LESSON_FOR).forEach(function (k) { if (out.indexOf(LESSON_FOR[k]) === -1) out.push(LESSON_FOR[k]); });
    var ext = lessonFor('extend.');
    if (out.indexOf(ext) === -1) out.push(ext);
    return out;
  }

  function maxMarks(stepIds) {
    var n = { calc: CALC_PARTS.length, post: POST_ITEMS.length, extend: extendAskedRows().length, report: REPORT_PARTS.length };
    return (stepIds || STEPS.map(function (s) { return s.id; })).reduce(function (t, id) { return t + n[id]; }, 0);
  }

  var CASE = {
    id: 'faps-larkspur',
    unit: 'faps',
    fromLesson: FROM_LESSON,
    business: 'Larkspur Lighting',
    title: 'Larkspur Lighting: from year-end adjustments to the statements',
    intro: 'Larkspur Lighting is a sole trader that sells and fits lighting. The trial balance below was drawn up at the year end, 31 March 20X6, before any year-end adjustments.',
    yearEnd: '31 March 20X6',
    accounts: ACCOUNTS, facts: FACTS, notes: NOTES, key: KEY,
    steps: STEPS, diagSteps: DIAG_STEPS,
    calcParts: CALC_PARTS, postItems: POST_ITEMS, extendRows: EXTEND_ROWS, reportParts: REPORT_PARTS,
    misconceptions: MISCONCEPTIONS, lessonFor: LESSON_FOR,
    postGrid: postGrid, extendGrid: extendGrid, extendAskedRows: extendAskedRows,
    markCalc: markCalc, markPost: markPost, markExtend: markExtend, markReport: markReport,
    ownProfit: ownProfit, recommend: recommend, maxMarks: maxMarks, money: money, amount: amount,
    nextAfter: nextAfter, stepTaughtIn: stepTaughtIn, taughtIn: taughtIn,
  };

  if (typeof module === 'object' && module.exports) module.exports = { AAT3_FAPS_CASE: CASE };
  else root.AAT3_FAPS_CASE = CASE;
}(typeof self !== 'undefined' ? self : this));
