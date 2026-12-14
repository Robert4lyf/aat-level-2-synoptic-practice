#!/usr/bin/env node
/**
 * The Level 3 timed practice paper: what it claims, and moving round it.
 *
 * TWO THINGS CHANGED TOGETHER, and this holds both.
 *
 * THE CLAIMS. The paper is drawn by one shared generator — 8 multi-part tasks,
 * topped up to about 80 marks — whose shape came from a published TPFB
 * practice paper. It was offered on every unit as "Sit a full paper: 8 tasks
 * and 80 marks", which read as AAT's format. The published specification
 * (v5.13, September 2026) gives each unit's assessment time, outcome
 * weightings and the 70% pass mark, and no task or mark count for any unit.
 * So the duration is now given as AAT's and the shape as the app's own.
 *
 * THE NAVIGATOR. The paper was forward-only and graded each question as the
 * reader left it. It now keeps a draft per question, has a question map with
 * answered / partly answered / not answered / flagged states, Previous, Next
 * and jump, and a summary before submitting — and grades NOTHING until the
 * paper is submitted or the clock runs out, then marks it once in its
 * original order.
 *
 *   §1  the practice screen and result screen say what is AAT's and what is
 *       the app's, for FAPS and TPFB
 *   §2  a skipped question is listed at submit, reached from the summary,
 *       answered, and marked right
 *   §3  an answer changed after moving on is counted once, as finally left
 *   §4  flags and answers survive navigation — single and multi-part
 *   §5  a blank box is not a zero: both survive navigation as typed, the map
 *       tells them apart, and the review tells "left blank" from "wrong"
 *   §6  nothing is revealed and nothing is recorded until submit; then every
 *       question is recorded exactly once, in paper order
 *   §7  the clock running out marks the paper as left, open question included
 *   §8  leaving is guarded and records nothing
 *   §9  two seeded draws give different papers and both pass §2–§6
 *   §10 in Chromium at phone widths, through subject switcher → Level 3 →
 *       FAPS → Practise: no sideways scroll, 44px targets, keyboard jump and
 *       flag, inputs kept in the real DOM, the summary and the result screen
 *       (skipped if Playwright is absent)
 *
 * Run: node scripts/check-aat3-mock-navigator.js   (exit 1 on any failure)
 */
'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');
const D = require('./lib/aat3-driver.js');
const GRID = require('../question-grid.js');

const RED = '\x1b[31m', GREEN = '\x1b[32m', DIM = '\x1b[2m', BOLD = '\x1b[1m', RESET = '\x1b[0m';
let failures = 0, checks = 0;
function ok(cond, label) {
  checks++;
  if (!cond) { failures++; console.log(`  ${RED}✗${RESET} ${label}`); }
  else console.log(`  ${DIM}✓ ${label}${RESET}`);
}
function section(t) { console.log(`\n${BOLD}${t}${RESET}`); }

const C = D.loadUI(D.fakeStore());
const BANK = [].concat(C.AAT3_PRACTICE.QUESTIONS || [], C.AAT3_FAPS_PRACTICE.QUESTIONS || []);
const decode = t => String(t).replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const norm = t => decode(String(t)).replace(/<[^>]*>/g, '').replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();
const BY_STEM = new Map();
BANK.forEach(q => { const k = norm(q.q); if (!BY_STEM.has(k)) BY_STEM.set(k, q); });

/* Any verdict on screen: what a timed paper must not show before submit. */
const TELL = /a3-exp-box|a3-try-verdict|class="a3-opt is-right"|class="a3-opt is-wrong"|a3-part is-right|a3-part is-wrong|a3-part-v|a3-tf-row is-right|a3-tf-row is-wrong|a3-pill is-right|a3-pill is-wrong|a3-mis-t/;

function onScreen(el) {
  const m = /<h2 class="a3-q">([\s\S]*?)<\/h2>/.exec(el.innerHTML);
  return m ? (BY_STEM.get(norm(m[1])) || null) : null;
}
function hit(el, act, attrs) {
  const n = D.nodes(el, act).find(x => Object.keys(attrs).every(k => x.getAttribute(k) === String(attrs[k])));
  if (!n) throw new Error(`no ${act} ${JSON.stringify(attrs)}`);
  n.fire('click');
}
function type(el, act, attrs, v) {
  const n = D.nodes(el, act).find(x => Object.keys(attrs).every(k => x.getAttribute(k) === String(attrs[k])));
  if (!n) throw new Error(`no ${act} ${JSON.stringify(attrs)}`);
  n.value = v; n.fire('input');
}
/* The question's key, entered through the real controls. */
function answerRight(el, q) {
  const t = q.type || 'mcq';
  if (t === 'mcq') hit(el, 'ans', { 'data-i': q.ans });
  else if (t === 'truefalse') q.statements.forEach((st, i) => hit(el, 'tf', { 'data-s': i, 'data-v': String(st.answer) }));
  else if (t === 'gapfill') q.gaps.forEach((g, i) => hit(el, 'gap', { 'data-g': i, 'data-o': g.answer }));
  else if (t === 'numeric') type(el, 'numinput', {}, String(q.answer));
  else if (t === 'task') {
    q.parts.forEach((p, pi) => {
      if (p.type === 'choice') hit(el, 'taskpick', { 'data-p': pi, 'data-o': p.answer });
      else if (p.type === 'grid') {
        const cols = GRID.entryCols(p);
        GRID.entryRows(p).forEach((r, ri) => cols.forEach((c, ci) => {
          if (GRID.isGiven(r, ci)) return;
          const k = GRID.cellKey(r, ci);
          type(el, 'egcell', { 'data-c': `${ri}:${ci}` }, k == null ? '' : String(k));
        }));
      } else type(el, 'taskinput', { 'data-p': pi }, String(p.answer));
    });
  } else if (t === 'picklist') {
    D.nodes(el, 'plpick').forEach(n => {
      const row = q.picklist.rows.find(x => decode(x.text) === decode(n.getAttribute('aria-label') || ''));
      if (row) { n.value = String(row.answer); n.fire('change'); }
    });
  } else if (t === 'entrygrid') {
    D.nodes(el, 'egcell').forEach(n => {
      const [ri, ci] = n.getAttribute('data-c').split(':').map(Number);
      const k = GRID.cellKey(q.entrygrid.rows[ri], ci);
      n.value = k == null ? '' : String(k); n.fire('input');
    });
  }
}
const countOf = (h, re) => (h.match(re) || []).length;
const wrongMcq = q => q.opts.map((_, i) => i).find(i => i !== q.ans);

function mapCell(el, i) {
  return D.nodes(el, 'mockgo').find(n => n.getAttribute('data-i') === String(i) && /a3-qmap-b/.test(n.getAttribute('class') || ''));
}
function mapState(el, i) {
  const c = (mapCell(el, i) || { getAttribute: () => '' }).getAttribute('class') || '';
  return {
    answered: /is-answered/.test(c), partial: /is-partial/.test(c), blank: /is-blank/.test(c),
    flagged: /is-flagged/.test(c), current: /is-current/.test(c),
    label: decode((mapCell(el, i) || { getAttribute: () => '' }).getAttribute('aria-label') || ''),
  };
}
function go(el, i) { mapCell(el, i).fire('click'); }
function qNum(el) { const m = /a3-lessonbar-m">Question (\d+) of (\d+)/.exec(el.innerHTML); return m ? +m[1] - 1 : null; }
function inputVal(el, act, attrs) {
  const n = D.nodes(el, act).find(x => Object.keys(attrs || {}).every(k => x.getAttribute(k) === String(attrs[k])));
  return n ? decode(n.getAttribute('value') || '') : null;
}
function store(st, unit) {
  const d = JSON.parse(st.getItem(D.STORE_KEY) || '{}');
  return (((d.practice || {}).units) || {})[unit] || null;
}

function openPaper(unit, seed, opts) {
  const restore = D.seedRandom(seed);
  const st = D.fakeStore();
  const M = D.loadUI(st);
  const el = D.fakeEl();
  M.AAT3_UI.reset('practice', unit);
  M.AAT3_UI.mount(el);
  const panel = el.innerHTML;
  D.click(el, 'startmock');
  /* The paper, in order, read off the screen by jumping to each question in
     turn through the map — which OPENS every question, so a section that
     needs one left unopened asks for no enumeration. */
  const n = D.nodes(el, 'mockgo').filter(x => /a3-qmap-b/.test(x.getAttribute('class') || '')).length;
  const paper = [];
  if (!(opts && opts.peek === false)) {
    for (let i = 0; i < n; i++) { go(el, i); paper.push(onScreen(el)); }
    go(el, 0);
  }
  return { st, M, el, panel, paper, n, restore };
}

/* ── §1 ─────────────────────────────────────────────────────────────────── */
section('1. what is AAT\'s and what is the app\'s');
{
  const f = openPaper('faps', 11);
  const t = decode(f.panel.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ');
  ok(/Timed practice paper · 2 hr 30 min/.test(t), 'FAPS: labelled a timed practice paper with AAT\'s 2 hr 30 min');
  ok(/2 hr 30 min is AAT's time for the FAPS assessment/.test(t), 'FAPS: the duration is attributed to AAT');
  ok(/This app sets the paper/.test(t) && /app practice, not a published AAT format/.test(t),
    'FAPS: the 8 tasks / about 80 marks are attributed to this app, not AAT');
  ok(!/Sit a full paper/.test(t) && !/tasks and 80 marks, drawn to the exam weighting/.test(t),
    'the old "full paper: 8 tasks and 80 marks" claim is gone');
  ok(/a3-lessonbar-t">Timed practice paper</.test(f.el.innerHTML), 'the paper itself is titled a timed practice paper');
  ok(/aria-label="Question map"/.test(f.el.innerHTML), 'and carries a question map');
  D.click(f.el, 'mocksubmit'); D.click(f.el, 'mockconfirm');
  const done = decode(f.el.innerHTML.replace(/<[^>]*>/g, ' '));
  ok(/App practice marks/.test(done) && /set by this app, not by AAT/.test(done) && /70% pass mark is AAT's/.test(done),
    'the result says the marks are app practice marks and the pass mark is AAT\'s');
  f.restore();

  const tp = openPaper('tpfb', 12);
  const tt = decode(tp.panel.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ');
  ok(/Timed practice paper · 1 hr 30 min/.test(tt) && /1 hr 30 min is AAT's time for the TPFB assessment/.test(tt),
    'TPFB: AAT\'s 1 hr 30 min, attributed to AAT');
  D.click(tp.el, 'mocksubmit'); D.click(tp.el, 'mockconfirm');
  tp.restore();
}

/* The navigation scenario, run on more than one draw. Returns the paper's ids. */
function scenario(seed) {
  const P = openPaper('faps', seed);
  const { el, st, paper, n } = P;
  const label = `seed ${seed}`;
  ok(paper.length === n && paper.every(Boolean), `${label}: every question on the ${n}-question paper is identified from the screen`);
  const idx = pred => paper.findIndex(pred);
  const mcqs = paper.map((q, i) => ((q.type || 'mcq') === 'mcq' ? i : -1)).filter(i => i >= 0);
  const iSkip = mcqs[0], iEdit = mcqs[1];
  const iNum = idx(q => q.type === 'numeric');
  const iTask = idx(q => q.type === 'task' && q.parts.filter(p => !p.type || p.type === 'numeric').length >= 2);
  const iBlank = paper.length - 1;
  ok(iSkip >= 0 && iEdit >= 0 && iNum >= 0 && iTask >= 0,
    `${label}: the paper has two multiple choice, a numeric and a multi-part task to work with (${[iSkip, iEdit, iNum, iTask]})`);
  const html = [];
  const snap = () => html.push(el.innerHTML);

  /* §2 — skip */
  go(el, iSkip); snap();
  ok(mapState(el, iSkip).current && mapState(el, iSkip).blank, `${label}: Q${iSkip + 1} opened via the map, current and not answered`);
  D.click(el, 'mocknext'); snap();
  ok(qNum(el) === iSkip + 1, `${label}: Next moves on without answering`);
  ok(mapState(el, iSkip).blank && /not answered/.test(mapState(el, iSkip).label), `${label}: the skipped question reads "not answered" in the map`);

  /* §3 — edit after moving on */
  const qe = paper[iEdit];
  go(el, iEdit);
  hit(el, 'ans', { 'data-i': wrongMcq(qe) }); snap();
  D.click(el, 'mocknext');
  ok(mapState(el, iEdit).answered, `${label}: a wrong pick shows as answered — no verdict`);
  D.click(el, 'mockprev');
  ok(qNum(el) === iEdit, `${label}: Previous returns to it`);
  ok(new RegExp(`class="a3-opt on" data-a3="ans" data-i="${wrongMcq(qe)}"`).test(el.innerHTML),
    `${label}: with the first pick still chosen`);
  hit(el, 'ans', { 'data-i': qe.ans }); snap();
  ok(new RegExp(`class="a3-opt on" data-a3="ans" data-i="${qe.ans}"`).test(el.innerHTML), `${label}: changed to the key`);

  /* §4 — flags and a multi-part task kept through navigation */
  const qt = paper[iTask];
  const typed = qt.parts.map((p, pi) => (!p.type || p.type === 'numeric') ? pi : -1).filter(pi => pi >= 0);
  go(el, iTask);
  D.click(el, 'mockflag');
  ok(D.nodes(el, 'mockflag')[0].getAttribute('aria-pressed') === 'true', `${label}: Flag is pressed`);
  type(el, 'taskinput', { 'data-p': typed[0] }, String(qt.parts[typed[0]].answer));
  /* §5 — a typed zero and a blank in the same task */
  type(el, 'taskinput', { 'data-p': typed[1] }, '0');
  if (typed[2] != null) type(el, 'taskinput', { 'data-p': typed[2] }, '');
  snap();
  go(el, iNum);
  go(el, iTask);
  ok(inputVal(el, 'taskinput', { 'data-p': typed[0] }) === String(qt.parts[typed[0]].answer),
    `${label}: the task's first figure is still there after leaving`);
  ok(inputVal(el, 'taskinput', { 'data-p': typed[1] }) === '0', `${label}: a typed 0 comes back as 0`);
  if (typed[2] != null) ok(inputVal(el, 'taskinput', { 'data-p': typed[2] }) === '', `${label}: and a blank comes back blank, not 0`);
  ok(D.nodes(el, 'mockflag')[0].getAttribute('aria-pressed') === 'true', `${label}: the flag is still on`);
  const ts = mapState(el, iTask);
  ok(ts.flagged && ts.partial && /partly answered, flagged/.test(ts.label),
    `${label}: the map says partly answered and flagged ("${ts.label}")`);

  /* §5 — numeric: blank vs 0 */
  const qn = paper[iNum];
  go(el, iNum);
  ok(inputVal(el, 'numinput') === '', `${label}: an untouched numeric box is blank`);
  ok(mapState(el, iNum).blank, `${label}: and blank in the map`);
  type(el, 'numinput', {}, '0'); snap();
  go(el, iNum === 0 ? 1 : 0);
  ok(mapState(el, iNum).answered, `${label}: a typed 0 counts as answered in the map`);
  go(el, iNum);
  ok(inputVal(el, 'numinput') === '0', `${label}: and comes back as 0`);

  /* §6 — nothing revealed, nothing recorded */
  ok(html.every(h => !TELL.test(h)), `${label}: no verdict on any screen before submit`);
  ok(!store(st, 'faps') || !Object.keys(store(st, 'faps').qs || {}).length,
    `${label}: nothing is in the practice record before submit`);

  /* §2 — the summary lists the skip, and goes to it */
  D.click(el, 'mocksubmit');
  const sum = el.innerHTML;
  ok(/Submit this paper\?/.test(sum) && /no answer/.test(sum), `${label}: submitting with skips opens a summary that says so`);
  const toSkip = D.nodes(el, 'mockgo').find(x => /a3-msum-q/.test(x.getAttribute('class') || '') && x.getAttribute('data-i') === String(iSkip));
  ok(!!toSkip, `${label}: the skipped Q${iSkip + 1} is listed with a way back to it`);
  ok(D.nodes(el, 'mockgo').some(x => /a3-msum-q/.test(x.getAttribute('class') || '') && x.getAttribute('data-i') === String(iTask)) &&
    /Flagged for review/.test(sum), `${label}: and the flagged task is listed under Flagged`);
  toSkip.fire('click');
  ok(qNum(el) === iSkip && onScreen(el) === paper[iSkip], `${label}: the summary's link lands on the skipped question`);
  answerRight(el, paper[iSkip]);
  ok(!TELL.test(el.innerHTML), `${label}: answering it reveals nothing`);

  /* Submit, from the last question's Review and submit. */
  go(el, iBlank === iSkip ? iBlank - 1 : iBlank);
  go(el, paper.length - 1);
  D.click(el, 'mocknext');
  ok(/Submit this paper\?/.test(el.innerHTML), `${label}: Next on the last question opens the summary`);
  D.click(el, 'mockback');
  ok(qNum(el) === paper.length - 1 && !/Submit this paper/.test(el.innerHTML), `${label}: Back to the paper returns to it`);
  D.click(el, 'mocksubmit');
  D.click(el, 'mockconfirm');
  ok(/a3-done/.test(el.innerHTML), `${label}: Submit and mark marks the paper`);

  /* §6 — one pass, every question once, in order */
  const rec = store(st, 'faps');
  const attempted = Object.keys(rec.los || {}).reduce((a, k) => a + rec.los[k].attempted, 0);
  ok(attempted === paper.length, `${label}: exactly ${paper.length} attempts recorded — one per question (${attempted})`);
  const ids = new Set(paper.map(q => q.id));
  ok(Object.keys(rec.qs).length === ids.size, `${label}: one record per question id (${Object.keys(rec.qs).length})`);
  const re = rec.qs[qe.id];
  ok(re && re.r && !re.w && re.sr && re.sr.reps === 1,
    `${label}: the changed answer is recorded once, as right — never as the wrong pick it replaced`);
  const rs = rec.qs[paper[iSkip].id];
  ok(rs && rs.r && !rs.w, `${label}: the skipped-then-answered question is marked right`);
  ok(rec.mocks === 1, `${label}: one paper sat`);

  /* The review, in paper order. */
  D.click(el, 'review');
  const rows = D.nodes(el, 'reviewq');
  ok(rows.length === paper.length && rows.every((r, i) => r.getAttribute('data-i') === String(i)),
    `${label}: the review lists the paper in its original order`);
  const rowMeta = i => decode((new RegExp(`data-i="${i}"[\\s\\S]*?a3-revrow-m">([^<]*)<`).exec(el.innerHTML) || [])[1] || '');
  const rowOk = i => (rows[i].getAttribute('aria-label') || '').endsWith('correct');
  ok(rowOk(iEdit) && rowOk(iSkip), `${label}: Q${iEdit + 1} and Q${iSkip + 1} are marked correct`);
  if (Number(qn.answer) !== 0) {
    ok(!rowOk(iNum) && !/left blank/.test(rowMeta(iNum)), `${label}: a typed 0 is marked as an answer (wrong), not as blank ("${rowMeta(iNum)}")`);
  }
  const untouched = paper.findIndex((q, i) => ![iSkip, iEdit, iNum, iTask].includes(i));
  ok(/left blank/.test(rowMeta(untouched)), `${label}: an opened, untouched question reads "left blank" ("${rowMeta(untouched)}")`);
  ok(/flagged/.test(rowMeta(iTask)), `${label}: the flag is carried into the review ("${rowMeta(iTask)}")`);
  P.restore();
  return paper.map(q => q.id);
}

section('2–6, 9. moving round the paper — first draw');
const A = scenario(101);
section('2–6, 9. moving round the paper — second draw');
const B = scenario(202);
ok(A.join() !== B.join(), `two seeded draws give different papers (${A.slice(0, 3).join(',')}… vs ${B.slice(0, 3).join(',')}…)`);

/* ── §7 ─────────────────────────────────────────────────────────────────── */
section('7. the clock runs out');
{
  const P = openPaper('faps', 303);
  const { el, st, paper } = P;
  const i0 = paper.findIndex(q => (q.type || 'mcq') === 'mcq');
  const i1 = paper.findIndex((q, i) => i > i0 && (q.type || 'mcq') === 'mcq');
  go(el, i0); answerRight(el, paper[i0]);
  go(el, i1); answerRight(el, paper[i1]);       // left OPEN: never navigated away from
  D.click(el, 'mocksubmit');                    // the summary is up when time runs out
  const realNow = Date.now;
  Date.now = () => realNow() + 4 * 60 * 60 * 1000;
  try { D.click(el, 'mockmap'); } finally { Date.now = realNow; }
  const h = el.innerHTML;
  ok(/The clock ran out/.test(h) && /a3-done/.test(h), 'the paper ends when the clock passes, from the summary');
  ok(!/Submit this paper\?/.test(h), 'and the summary does not survive it');
  const rec = store(st, 'faps');
  ok(rec.qs[paper[i0].id] && rec.qs[paper[i0].id].r, 'an answer left earlier is marked');
  ok(rec.qs[paper[i1].id] && rec.qs[paper[i1].id].r, 'the question open when time ran out is marked as left');
  const attempted = Object.keys(rec.los).reduce((a, k) => a + rec.los[k].attempted, 0);
  ok(attempted === paper.length, `every question recorded once (${attempted} of ${paper.length})`);
  P.restore();

  /* A paper where only the first question is ever opened. */
  const Q = openPaper('faps', 304, { peek: false });
  const q0 = onScreen(Q.el);
  answerRight(Q.el, q0);
  const now2 = Date.now;
  Date.now = () => now2() + 4 * 60 * 60 * 1000;
  try { D.click(Q.el, 'mockmap'); } finally { Date.now = now2; }
  D.click(Q.el, 'review');
  const rowsQ = D.nodes(Q.el, 'reviewq');
  ok((rowsQ[0].getAttribute('aria-label') || '').endsWith('correct'), 'the one question answered before time ran out is marked right');
  ok(countOf(Q.el.innerHTML, /not opened/g) === rowsQ.length - 1,
    `every question never opened reads "not opened" (${countOf(Q.el.innerHTML, /not opened/g)} of ${rowsQ.length - 1})`);
  Q.restore();
}

/* ── §8 ─────────────────────────────────────────────────────────────────── */
section('8. leaving');
{
  const P = openPaper('faps', 404);
  const { el, st, paper } = P;
  answerRight(el, paper[0]);
  D.click(el, 'mocknext');
  D.click(el, 'exit');
  const t = decode(el.innerHTML.replace(/<[^>]*>/g, ' '));
  ok(/Leave the timed paper\?/.test(t) && /cannot be resumed/.test(t) && /Nothing on this paper has been marked/.test(t),
    'Back raises the guard, which says nothing has been marked or recorded');
  ok(/a3-mockclock/.test(el.innerHTML), 'the paper is still behind it');
  D.click(el, 'exitcancel');
  ok(qNum(el) === 1, 'Stay keeps the reader on the same question');
  D.click(el, 'exit'); D.click(el, 'exitconfirm');
  const rec = store(st, 'faps');
  ok(!rec || (!rec.mocks && !Object.keys(rec.qs || {}).length), 'leaving records nothing: no paper sat, no answers');
  ok(/data-a3="startmock"/.test(el.innerHTML), 'and lands on the practice screen');
  P.restore();
}

/* ── §10 ────────────────────────────────────────────────────────────────── */
async function browser() {
  section('10. in Chromium, at phone widths');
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
      const panel = await page.textContent('.a3-mockpanel');
      ok(/Timed practice paper · 2 hr 30 min/.test(panel) && /app practice, not a published AAT format/.test(panel),
        `${tag}: the FAPS practice screen labels the paper honestly`);
      await page.click('[data-a3="startmock"]');
      await page.waitForSelector('.a3-qmap');
      /* On a phone the map opens collapsed — counts and Review and submit
         showing — and the toggle opens it from the keyboard. */
      ok(await page.$eval('[data-a3="mockmap"]', b => b.getAttribute('aria-expanded') === 'false') && !(await page.$('.a3-qmap-grid')),
        `${tag}: the map starts collapsed on a phone`);
      ok(/0 of \d+ answered/.test(await page.textContent('.a3-qmap-count')), `${tag}: with the counts still on screen`);
      await page.focus('[data-a3="mockmap"]');
      await page.keyboard.press('Enter');
      await page.waitForSelector('.a3-qmap-grid');
      ok(await page.$eval('[data-a3="mockmap"]', b => b.getAttribute('aria-expanded') === 'true'), `${tag}: Enter on the toggle opens it`);
      const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      ok((await overflow()) <= 1, `${tag}: the paper with its map does not scroll sideways (${await overflow()}px)`);
      const small = await page.$$eval('.a3-qmap-b, .a3-mocknav .a3-btn', bs =>
        /* Layout size, not getBoundingClientRect: the entrance animation runs
           on a transform, and a box measured mid-animation is scaled. */
        bs.filter(b => b.offsetHeight < 44 || b.offsetWidth < 40).length);
      ok(small === 0, `${tag}: every map and nav button is at least 44px tall (${small} smaller)`);
      const offRight = await page.$$eval('.a3-mocknav .a3-btn', bs => bs.filter(b => b.getBoundingClientRect().right > window.innerWidth).length);
      ok(offRight === 0, `${tag}: Previous, Flag and Next all fit across the screen`);

      /* Keyboard: Tab to a map button, Enter jumps. */
      await page.focus('.a3-qmap-b[data-i="2"]');
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => /Question 3 of/.test(document.querySelector('.a3-lessonbar-m').textContent));
      ok(true, `${tag}: Enter on a map button jumps to that question`);
      await page.focus('[data-a3="mockflag"]');
      await page.keyboard.press('Space');
      await page.waitForSelector('[data-a3="mockflag"][aria-pressed="true"]');
      ok(await page.$eval('.a3-qmap-b[data-i="2"]', b => b.classList.contains('is-flagged') && /flagged/.test(b.getAttribute('aria-label'))),
        `${tag}: Space on Flag flags it, and the map says so`);

      /* A typed answer kept in the real DOM. Find a question with a box. */
      const n = await page.$$eval('.a3-qmap-b', bs => bs.length);
      let boxAt = -1;
      for (let i = 0; i < n && boxAt < 0; i++) {
        await page.click(`.a3-qmap-b[data-i="${i}"]`);
        if (await page.$('[data-a3="numinput"], [data-a3="taskinput"]')) boxAt = i;
      }
      ok(boxAt >= 0, `${tag}: found a question with a typed box (Q${boxAt + 1})`);
      if (boxAt >= 0) {
        const sel = (await page.$('[data-a3="numinput"]')) ? '[data-a3="numinput"]' : '[data-a3="taskinput"]';
        await page.fill(sel, '0');
        const live = await page.$eval(`.a3-qmap-b[data-i="${boxAt}"]`, b => b.className);
        const cur = await page.textContent('.a3-lessonbar-m');
        ok(/is-(answered|partial)/.test(live), `${tag}: typing updates the map without a repaint (${live}; Q${boxAt + 1} via ${sel}; bar "${cur}")`);
        await page.click(`.a3-qmap-b[data-i="${boxAt === 0 ? 1 : 0}"]`);
        await page.click(`.a3-qmap-b[data-i="${boxAt}"]`);
        ok((await page.inputValue(sel)) === '0', `${tag}: a typed 0 is still 0 after leaving and coming back`);
      }
      if (shots) await page.waitForTimeout(900), await page.screenshot({ path: path.join(shots, `navigator-${tag}.png`), fullPage: false });

      /* Leave guard, then stay. */
      await page.click('.a3-lessonbar [data-a3="exit"]');
      await page.waitForSelector('.a3-guard');
      ok(/Nothing on this paper has been marked/.test(await page.textContent('.a3-guard')), `${tag}: the leave guard tells the truth`);
      await page.keyboard.press('Escape');
      await page.waitForSelector('.a3-guard', { state: 'detached' });

      /* Submit with skips. */
      await page.click('[data-a3="mocksubmit"]');
      await page.waitForSelector('.a3-msum');
      ok((await overflow()) <= 1, `${tag}: the submit summary does not scroll sideways`);
      ok(/no answer/.test(await page.textContent('.a3-msum')), `${tag}: the summary names the skipped questions`);
      if (shots) await page.waitForTimeout(900), await page.screenshot({ path: path.join(shots, `summary-${tag}.png`), fullPage: true });
      await page.click('[data-a3="mockconfirm"]');
      await page.waitForSelector('.a3-done');
      ok(/App practice marks/.test(await page.textContent('.a3-done')), `${tag}: the result says these are app practice marks`);
      if (shots) await page.waitForTimeout(900), await page.screenshot({ path: path.join(shots, `result-${tag}.png`), fullPage: true });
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
  console.log(`${GREEN}${BOLD}── The timed practice paper says what it is and can be moved round: ${checks} checks ✓${RESET}`);
  process.exit(0);
}).catch(e => { console.error(e); process.exit(1); });
