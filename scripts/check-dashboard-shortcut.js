#!/usr/bin/env node
/**
 * The units-screen shortcut opens the lesson it names, in the unit it names.
 *
 * THE DEFECT. aat3-ui.js declared `function nextLesson` twice in one closure:
 * a scoped one taking a unit key, and an active-unit one ignoring its
 * arguments. The later declaration wins, so the suggestion asked "next lesson
 * in FAPS?" and got "next lesson in the unit on screen". A fresh reader pressed
 * "Start FAPS", was handed TPFB's introduction, and Back then dropped them on
 * the FAPS path. Both introductions are titled "Where this unit fits", and the
 * old check only asserted that SOME lesson bar appeared — so nothing noticed.
 *
 * EVERY ASSERTION HERE FIRES THE BUTTON AND READS THE RENDERED LESSON: the
 * lesson bar's title AND the card's own heading are matched against the
 * content files to identify exactly which lesson, in which unit, at which card
 * is on screen. Recommendation fields alone are what let the defect through.
 *
 *   §1  no function is declared twice at the top of the module's closure
 *   §2  fresh state: the shortcut names a unit and opens that unit's first
 *       lesson at card 1; Back reaches the same unit's path
 *   §3  TPFB finished (the persona: TPFB studied, now on FAPS) → Start FAPS
 *       opens FAPS's first lesson
 *   §4  partial progress in another unit: the shortcut follows it, opens that
 *       unit's lesson, and resumes its saved card — never another unit's
 *   §5  a position saved under the old defect (stamped FAPS, pointing at a
 *       TPFB lesson) is not resumed by FAPS's Continue or by the shortcut
 *   §6  within-unit Continue is unchanged: first unread, or the saved card
 *   §7  a mislabelled button (lesson from another unit) falls back to the
 *       named unit's own lesson rather than opening the wrong one
 *   §8  real progress and due reviews are untouched by any of it, and a due
 *       review queue still outranks a lesson
 *   §9  the same, in a real browser, through the subject switcher → Level 3,
 *       in an isolated profile with sync off (skipped if Playwright is absent)
 *
 * Run: node scripts/check-dashboard-shortcut.js   (exit 1 on any failure)
 */
'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');
const D = require('./lib/aat3-driver.js');

const RED = '\x1b[31m', GREEN = '\x1b[32m', DIM = '\x1b[2m', BOLD = '\x1b[1m', RESET = '\x1b[0m';
let failures = 0, checks = 0;
function ok(cond, label) {
  checks++;
  if (!cond) { failures++; console.log(`  ${RED}✗${RESET} ${label}`); }
  else console.log(`  ${DIM}✓ ${label}${RESET}`);
}
function section(t) { console.log(`\n${BOLD}${t}${RESET}`); }

const POS_KEY = D.STORE_KEY + '_pos';
const DAY = 24 * 3600 * 1000;

/* Content, read once, as the module sees it. */
const C = D.loadUI(D.fakeStore());
const PATHS = [C.AAT3_LEARN_PATH, C.AAT3_FAPS_PATH, C.AAT3_MATS_PATH, C.AAT3_BUAW_PATH];
const LESSONS = {};   // unit -> [lesson]
const UNIT_OF = {};
PATHS.forEach(p => (p || []).forEach(g => {
  (g.lessons || []).forEach(l => {
    (LESSONS[g.unit] || (LESSONS[g.unit] = [])).push(l);
    UNIT_OF[l.id] = g.unit;
  });
}));
const CODE = {};
Object.keys(C.AAT3_SYLLABUS.units).forEach(k => { CODE[k] = C.AAT3_SYLLABUS.units[k].code; });

function unesc(s) {
  return String(s).replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'");
}

/* Which lesson is on screen, at which card — identified from the RENDERED
   page: the lesson bar title, the "card N of M" meta and the card heading must
   all match exactly one lesson in the content files. */
function lessonOnScreen(html) {
  const t = /a3-lessonbar-t">([^<]*)</.exec(html);
  const m = /a3-lessonbar-m">[^<]*card (\d+) of (\d+)/.exec(html);
  const h = /<h2 class="a3-card-h">([^<]*)<\/h2>/.exec(html);
  if (!t || !m) return null;
  const title = unesc(t[1]), card = +m[1] - 1, of = +m[2], head = h ? unesc(h[1]) : null;
  const hits = [];
  Object.keys(LESSONS).forEach(u => LESSONS[u].forEach(l => {
    if (l.title !== title || (l.cards || []).length !== of) return;
    const c = l.cards[card] || {};
    if ((c.h || null) !== head) return;
    hits.push({ unit: u, id: l.id, card });
  }));
  return hits.length === 1 ? hits[0] : { ambiguous: hits };
}

/* A store. `done` is { unit: n } lessons read in path order; `due` is
   { unit: n } practice questions answered right and due again. */
function store(spec) {
  const s = spec || {};
  const lessons = {};
  Object.keys(s.done || {}).forEach(u => {
    (LESSONS[u] || []).slice(0, s.done[u]).forEach(l => { lessons[l.id] = { best: 100 }; });
  });
  const units = {};
  Object.keys(s.due || {}).forEach(u => {
    const bank = []
      .concat((C.AAT3_PRACTICE.QUESTIONS || []), (C.AAT3_FAPS_PRACTICE.QUESTIONS || []),
        (C.AAT3_MATS_PRACTICE.QUESTIONS || []), (C.AAT3_BUAW_PRACTICE.QUESTIONS || []))
      .filter(q => q.unitKey === u);
    const qs = {};
    bank.slice(0, s.due[u]).forEach(q => {
      qs[q.id] = { w: 0, r: Date.now() - 30 * DAY, sr: { dueAt: Date.now() - DAY, reps: 1, ease: 2.5, interval: 1 } };
    });
    units[u] = { runs: 1, mocks: 0, mockBest: 0, los: {}, qs };
  });
  const init = { [D.STORE_KEY]: JSON.stringify({ lessons, practice: { units } }) };
  if (s.pos) init[POS_KEY] = JSON.stringify(s.pos);
  return D.fakeStore(init);
}

function units(st, unitKey) {
  const M = D.loadUI(st);
  const el = D.fakeEl();
  M.AAT3_UI.reset('units', unitKey || 'tpfb');
  M.AAT3_UI.mount(el);
  const node = D.nodes(el, 'donext')[0];
  const title = unesc((/a3-nudge-t">([^<]*)</.exec(el.innerHTML) || [])[1] || '');
  const why = unesc((/a3-nudge-m">([^<]*)</.exec(el.innerHTML) || [])[1] || '');
  return { M, el, node, title, why };
}
function namedUnit(title) {
  const m = /^(?:Start|Carry on with) (\w+)$/.exec(title);
  if (!m) return null;
  return Object.keys(CODE).find(k => CODE[k] === m[1]) || null;
}
function pathUnitOnScreen(html) {
  /* The path's context bar names the unit by title. */
  const t = /a3-ctx-unit">([^<]*)</.exec(html);
  if (!t) return null;
  const title = unesc(t[1]);
  return Object.keys(C.AAT3_SYLLABUS.units).find(k => C.AAT3_SYLLABUS.units[k].title === title) || null;
}

/* ── §1 ─────────────────────────────────────────────────────────────────────── */
section('1. one name, one function');
{
  const src = fs.readFileSync(path.join(D.ROOT, 'aat3-ui.js'), 'utf8');
  const names = (src.match(/^ {2}function [A-Za-z0-9_$]+/gm) || []).map(x => x.trim().split(/\s+/)[1]);
  const seen = {}, dup = [];
  names.forEach(n => { if (seen[n]) dup.push(n); seen[n] = true; });
  ok(names.length > 100, `read the module's top-level functions (${names.length})`);
  ok(dup.length === 0, `no function declared twice at the top of the closure${dup.length ? ' — ' + dup.join(', ') : ''}`);
  ok(/function nextLessonIn\(unitKey\)/.test(src) && /function nextActiveLesson\(\)/.test(src),
    'the scoped and active-unit lookups have separate names');
}

/* Fires the shortcut and asserts it opened the lesson it named. Returns what
   was opened. */
function fireAndCheck(label, r, opts) {
  const o = opts || {};
  ok(!!r.node, `${label}: there is a shortcut`);
  if (!r.node) return null;
  const named = namedUnit(r.title);
  ok(!!named, `${label}: it names a unit to study ("${r.title}")`);
  const shownLessonTitle = r.why.split(' · ')[0];
  r.node.fire('click');
  const on = lessonOnScreen(r.el.innerHTML);
  ok(on && on.id, `${label}: one tap opens a lesson that can be identified from the screen` +
    (on && on.ambiguous ? ` (ambiguous: ${on.ambiguous.map(x => x.id).join(', ')})` : ''));
  if (!on || !on.id) return null;
  ok(on.unit === named, `${label}: the lesson opened is ${CODE[named]}'s, not another unit's (opened ${on.id})`);
  const l = (LESSONS[on.unit] || []).find(x => x.id === on.id);
  ok(l && l.title === shownLessonTitle,
    `${label}: and it is the lesson the shortcut displayed ("${shownLessonTitle}" → "${l && l.title}")`);
  if (o.lessonId) ok(on.id === o.lessonId, `${label}: it is ${o.lessonId} (opened ${on.id})`);
  if (typeof o.card === 'number') ok(on.card === o.card, `${label}: at card ${o.card + 1} (opened card ${on.card + 1})`);
  return on;
}

/* ── §2 ─────────────────────────────────────────────────────────────────────── */
section('2. a fresh learner');
{
  const st = store({});
  const r = units(st, 'tpfb');
  const named = namedUnit(r.title);
  const first = named && LESSONS[named][0];
  const on = fireAndCheck('fresh', r, { lessonId: first && first.id, card: 0 });
  /* The two introductions share a title; the CARD is what tells them apart,
     so prove the rendered card is not the other unit's. */
  if (named === 'faps') {
    const tpfbHead = LESSONS.tpfb[0].cards[0].h, fapsHead = LESSONS.faps[0].cards[0].h;
    ok(tpfbHead !== fapsHead, 'the two introductions are distinguishable by their first card');
    ok(r.el.innerHTML.indexOf(unesc(fapsHead)) !== -1 || r.el.innerHTML.indexOf(fapsHead.replace(/'/g, '&#39;')) !== -1,
      `the FAPS introduction's card is on screen ("${fapsHead}")`);
  }
  if (on) {
    D.click(r.el, 'exit');
    ok(pathUnitOnScreen(r.el.innerHTML) === named, `Back reaches ${CODE[named]}'s own path (reached ${pathUnitOnScreen(r.el.innerHTML)})`);
  }
}

/* ── §3 ─────────────────────────────────────────────────────────────────────── */
section('3. TPFB finished, now on FAPS');
{
  const st = store({ done: { tpfb: 9999 } });
  const r = units(st, 'tpfb');
  ok(r.title === 'Start FAPS', `the shortcut sends a TPFB finisher to FAPS (said "${r.title}")`);
  fireAndCheck('TPFB done', r, { lessonId: LESSONS.faps[0].id, card: 0 });
  /* And with the units screen reached from TPFB as the active unit — the
     exact state that triggered the defect. */
  const r2 = units(store({ done: { tpfb: 9999 } }), 'tpfb');
  r2.node.fire('click');
  const on2 = lessonOnScreen(r2.el.innerHTML);
  ok(on2 && on2.unit === 'faps', `with TPFB the active unit, the FAPS shortcut still opens FAPS (opened ${on2 && on2.id})`);
}

/* ── §4 ─────────────────────────────────────────────────────────────────────── */
section('4. partial progress in another unit');
{
  /* Three MATS lessons read, two FAPS lessons read, the screen on TPFB. MATS is
     furthest along so finishing-beats-starting picks it. */
  const st = store({ done: { mats: 3, faps: 2 } });
  const r = units(st, 'tpfb');
  ok(r.title === 'Carry on with MATS', `the unit furthest along is followed (said "${r.title}")`);
  fireAndCheck('MATS partial', r, { lessonId: LESSONS.mats[3].id, card: 0 });

  /* A saved card inside MATS's fourth lesson is resumed by the shortcut,
     exactly as MATS's own Continue would. */
  const l4 = LESSONS.mats[3];
  const st2 = store({ done: { mats: 3, faps: 2 }, pos: { unit: 'mats', lessonId: l4.id, cardIdx: 2 } });
  const r2 = units(st2, 'faps');
  fireAndCheck('MATS saved card', r2, { lessonId: l4.id, card: 2 });

  /* A saved card in FAPS does not leak into the MATS shortcut. */
  const f3 = LESSONS.faps[2];
  const st3 = store({ done: { mats: 3, faps: 2 }, pos: { unit: 'faps', lessonId: f3.id, cardIdx: 1 } });
  const r3 = units(st3, 'faps');
  ok(r3.title === 'Carry on with MATS', `still MATS (said "${r3.title}")`);
  fireAndCheck('FAPS position, MATS shortcut', r3, { lessonId: LESSONS.mats[3].id, card: 0 });
}

/* ── §5 ─────────────────────────────────────────────────────────────────────── */
section('5. a position saved under the old defect');
{
  const bad = { unit: 'faps', lessonId: LESSONS.tpfb[0].id, cardIdx: 2 };
  const st = store({ pos: bad });
  const r = units(st, 'tpfb');
  fireAndCheck('stamped FAPS, points at TPFB', r, { lessonId: LESSONS.faps[0].id, card: 0 });

  const M = D.loadUI(store({ pos: bad }));
  const el = D.fakeEl();
  M.AAT3_UI.reset('path', 'faps');
  M.AAT3_UI.mount(el);
  const go = D.nodes(el, 'open').find(n => /a3-act-go/.test(n.getAttribute('class') || ''));
  ok(go && go.getAttribute('data-id') === LESSONS.faps[0].id,
    `FAPS's Continue ignores it and offers FAPS's first lesson (offers ${go && go.getAttribute('data-id')})`);
  ok(!/back to card/.test(el.innerHTML), 'and promises no card from another unit');
}

/* ── §6 ─────────────────────────────────────────────────────────────────────── */
section('6. within-unit Continue is unchanged');
{
  /* First unread. */
  const M = D.loadUI(store({ done: { faps: 4 } }));
  const el = D.fakeEl();
  M.AAT3_UI.reset('units', 'tpfb');
  M.AAT3_UI.mount(el);
  D.click(el, 'openunit', n => n.getAttribute('data-unit') === 'faps');
  const go = D.nodes(el, 'open').find(n => /a3-act-go/.test(n.getAttribute('class') || ''));
  ok(go && go.getAttribute('data-id') === LESSONS.faps[4].id, `unit card → Continue offers the fifth FAPS lesson (${go && go.getAttribute('data-id')})`);
  ok(/a3-act-k">Continue</.test(el.innerHTML), 'labelled Continue');
  go.fire('click');
  const on = lessonOnScreen(el.innerHTML);
  ok(on && on.id === LESSONS.faps[4].id && on.card === 0, `and opens it at card 1 (${on && on.id} card ${on && on.card + 1})`);

  /* Fresh: unit card → Start here → FAPS's first lesson. */
  const M0 = D.loadUI(store({}));
  const el0 = D.fakeEl();
  M0.AAT3_UI.reset('units', 'tpfb');
  M0.AAT3_UI.mount(el0);
  D.click(el0, 'openunit', n => n.getAttribute('data-unit') === 'faps');
  ok(/a3-act-k">Start here</.test(el0.innerHTML), 'a fresh FAPS path says Start here');
  D.nodes(el0, 'open').find(n => /a3-act-go/.test(n.getAttribute('class') || '')).fire('click');
  const on0 = lessonOnScreen(el0.innerHTML);
  ok(on0 && on0.id === LESSONS.faps[0].id, `and Start here opens FAPS's first lesson (${on0 && on0.id})`);

  /* Saved card in the unit's own lesson — one past the first unread, and
     long enough to have a fourth card to come back to. */
  const l7 = LESSONS.faps.slice(5).find(l => (l.cards || []).length >= 4);
  const M2 = D.loadUI(store({ done: { faps: 4 }, pos: { unit: 'faps', lessonId: l7.id, cardIdx: 3 } }));
  const el2 = D.fakeEl();
  M2.AAT3_UI.reset('path', 'faps');
  M2.AAT3_UI.mount(el2);
  const go2 = D.nodes(el2, 'open').find(n => /a3-act-go/.test(n.getAttribute('class') || ''));
  ok(go2 && go2.getAttribute('data-id') === l7.id, 'the lesson the reader was inside beats the first unread');
  ok(new RegExp('back to card 4 of ' + l7.cards.length).test(el2.innerHTML), 'and says which card');
  go2.fire('click');
  const on2 = lessonOnScreen(el2.innerHTML);
  ok(on2 && on2.id === l7.id && on2.card === 3, `and reopens that card (${on2 && on2.id} card ${on2 && on2.card + 1})`);

  /* Reading a card now stamps the lesson's OWN unit, whatever is active. */
  D.click(el2, 'next');
  const saved = JSON.parse(M2.AAT3_UI && global.localStorage.getItem(POS_KEY) || 'null');
  ok(saved && saved.unit === 'faps' && saved.lessonId === l7.id, `the saved position names the lesson's own unit (${JSON.stringify(saved)})`);
}

/* ── §7 ─────────────────────────────────────────────────────────────────────── */
section('7. a mislabelled button cannot open another unit');
{
  const r = units(store({}), 'tpfb');
  /* Forge the stale paint: same button, another unit's lesson id. */
  r.node.attrs['data-unit'] = 'faps';
  r.node.attrs['data-id'] = LESSONS.tpfb[0].id;
  r.node.fire('click');
  const on = lessonOnScreen(r.el.innerHTML);
  ok(on && on.unit === 'faps' && on.id === LESSONS.faps[0].id,
    `a FAPS button carrying a TPFB id opens FAPS's own lesson (${on && on.id})`);
}

/* ── §8 ─────────────────────────────────────────────────────────────────────── */
section('8. progress and due reviews preserved');
{
  const st = store({ done: { tpfb: 9999, faps: 3 }, due: { tpfb: 3 } });
  const before = JSON.parse(st.getItem(D.STORE_KEY));
  const r = units(st, 'tpfb');
  fireAndCheck('with due reviews below the headline', r);
  D.click(r.el, 'exit');
  const after = JSON.parse(st.getItem(D.STORE_KEY));
  const lessonsKept = Object.keys(before.lessons).every(k => after.lessons[k] && after.lessons[k].best === before.lessons[k].best);
  ok(lessonsKept, `every lesson record survives (${Object.keys(before.lessons).length})`);
  const qb = before.practice.units.tpfb.qs, qa = ((after.practice || {}).units || {}).tpfb ? after.practice.units.tpfb.qs : {};
  ok(Object.keys(qb).length === 3 && Object.keys(qb).every(k => qa[k] && JSON.stringify(qa[k].sr) === JSON.stringify(qb[k].sr)),
    'every due-review schedule survives untouched');

  const due = units(store({ done: { faps: 3 }, due: { faps: 6 } }), 'tpfb');
  ok(/due for review/.test(due.title), `five or more due still outranks a lesson (said "${due.title}")`);
}

/* ── §9 ─────────────────────────────────────────────────────────────────────── */
async function browser() {
  section('9. in a browser, through the subject switcher');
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
  try {
    async function open(seed, viewport) {
      /* A fresh context is a fresh, isolated profile: its own localStorage,
         no service worker carried over, and nothing shared with any other
         run. Every request that is not to this local server is refused and
         recorded, so a sync endpoint configured by accident cannot be
         reached from a test. */
      const ctx = await br.newContext({ viewport: viewport || { width: 390, height: 844 }, serviceWorkers: 'block' });
      await ctx.route('**/*', route => {
        const u = route.request().url();
        if (u.startsWith(`http://127.0.0.1:${port}/`)) return route.continue();
        external.push(u); return route.abort();
      });
      const page = await ctx.newPage();
      page.on('pageerror', e => ok(false, 'page error: ' + e.message));
      await page.addInitScript(s => {
        if (sessionStorage.getItem('__seeded')) return;
        sessionStorage.setItem('__seeded', '1');
        localStorage.clear();
        localStorage.setItem('aatPrep_v2', JSON.stringify({ settings: { seenSplash: true } }));
        Object.keys(s).forEach(k => localStorage.setItem(k, s[k]));
      }, seed);
      await page.goto(`http://127.0.0.1:${port}/index.html`, { waitUntil: 'load' });
      return { ctx, page };
    }
    async function toLevel3(page) {
      await page.click('#subjectSwitcherBtn');
      await page.click('[data-switch-subject="aat3"]');
      await page.waitForSelector('[data-a3="donext"]', { timeout: 15000 });
    }
    async function onScreen(page) {
      const html = await page.$eval('#aat3-root, [data-subject] main, body', n => n.innerHTML).catch(() => '');
      return lessonOnScreen(html);
    }

    /* Fresh learner. */
    {
      const { ctx, page } = await open({});
      const sync = await page.evaluate(() => window.SYNC_ENDPOINT);
      ok(!sync, `sync is off in this profile (SYNC_ENDPOINT="${sync}")`);
      await toLevel3(page);
      const title = (await page.textContent('.a3-nudge-t')).trim();
      const named = namedUnit(title);
      await page.click('[data-a3="donext"]');
      await page.waitForSelector('.a3-lessonbar-t');
      const on = await onScreen(page);
      ok(on && on.unit === named && on.id === LESSONS[named][0].id && on.card === 0,
        `browser, fresh: "${title}" opens ${named && LESSONS[named][0].id} at card 1 (opened ${on && on.id})`);
      await page.click('.a3-lessonbar [data-a3="exit"]');
      await page.waitForSelector('.a3-ctx-unit');
      const pu = pathUnitOnScreen(await page.content());
      ok(pu === named, `browser, fresh: Back reaches ${CODE[named]}'s path (reached ${pu})`);
      await ctx.close();
    }
    /* TPFB finished → FAPS, at a phone width. */
    {
      const lessons = {};
      LESSONS.tpfb.forEach(l => { lessons[l.id] = { best: 100 }; });
      const { ctx, page } = await open({ [D.STORE_KEY]: JSON.stringify({ lessons }) }, { width: 360, height: 740 });
      await toLevel3(page);
      const title = (await page.textContent('.a3-nudge-t')).trim();
      ok(title === 'Start FAPS', `browser, TPFB done: the shortcut says Start FAPS (said "${title}")`);
      await page.click('[data-a3="donext"]');
      await page.waitForSelector('.a3-lessonbar-t');
      const on = await onScreen(page);
      ok(on && on.id === LESSONS.faps[0].id, `browser, TPFB done: opens FAPS's first lesson (opened ${on && on.id})`);
      const stored = JSON.parse(await page.evaluate(k => localStorage.getItem(k), D.STORE_KEY));
      ok(Object.keys(stored.lessons || {}).filter(k => stored.lessons[k].best === 100).length === LESSONS.tpfb.length,
        'browser, TPFB done: every TPFB lesson record is still there');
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
  console.log(`${GREEN}${BOLD}── The shortcut opens the lesson it names: ${checks} checks ✓${RESET}`);
}).catch(e => { console.error(e); process.exit(1); });
