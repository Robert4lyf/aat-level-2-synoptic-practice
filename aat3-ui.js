/* AAT Level 3 — self-contained UI.
 *
 * This module owns the entire Level 3 experience: its own path, its own lesson
 * player, its own state and its own persistence. app.js delegates to it and
 * otherwise does not participate.
 *
 * WHY SEPARATE
 *
 * The Level 2 journey and lesson player are shared by five shipped subjects and
 * are guarded by no behavioural tests at all. Extending them to carry a second,
 * richer design would put four working products at risk for no benefit — and
 * Level 3 is meant to look and feel like a step up, not like Level 2 recoloured.
 * A separate renderer gets both: a free hand on the design, and no blast radius.
 *
 * Progress lives under its own storage key, so nothing here can disturb Level 2.
 */
(function (root) {
  'use strict';

  var STORE_KEY = 'prep_v2_aat3';

  /* ── State ───────────────────────────────────────────────────────────────── */
  var S = {
    screen: 'units',     // 'units' | 'path' | 'lesson' | 'practice' | 'quiz' | 'done'
    unit: null,          // which unit's path, practice and progress are on screen
    mode: 'lesson',      // 'lesson' | 'practice' | 'mock' — which set the question handlers read
    practiceLo: null,    // an outcome number, an array of them, or 'mix', 'missed' or 'endless'
    /* ── Endless practice ──────────────────────────────────────────────────
       A run with no last question. `practiceQs` is topped up as the reader
       approaches the end of it, so nothing about the question screen has to
       know the run is unbounded. What DOES change is what progress means: a
       run with no end cannot have a percentage-through, so the bar is
       replaced by a streak, which is the only measure of position an endless
       run can honestly offer. */
    endlessSeen: null,   // ids already served this run, so a top-up cannot repeat one
    streak: 0,           // consecutive right answers, now
    bestStreak: 0,       // the longest run of them this session
    practiceUnit: null,  // the unit a run was started in, pinned for its duration
    practiceQs: [],
    practiceMissed: [],
    lessonId: null,
    cardIdx: 0,
    phase: 'teach',      // 'teach' | 'check'
    qIdx: 0,
    answered: null,
    picked: null,
    tfPicks: {},
    gapPicks: {},
    numInput: '',
    plPicks: {},          // picklist: row index -> chosen option
    _plOrder: null,       // picklist: the shuffled row order the reader is shown
    egCells: {},          // entrygrid: 'row:col' -> what the reader typed
    calcCell: null,       // entrygrid: which cell "Use this value" fills
    taskInputs: {},      // multi-part task: part index -> what was typed
    taskPicks: {},       // multi-part task: part index -> chosen option
    taskResults: null,   // multi-part task: per-part verdicts, once graded
    taskNudge: false,    // a submit was attempted with parts still blank
    /* ── Written response ──────────────────────────────────────────────────
       The one question type this module grades by asking the reader to grade
       themselves. See the block above writtenHtml for why it exists and which
       units it is exam rehearsal for. */
    wrText: '',          // written: what the reader has typed
    wrShown: false,      // written: has the model answer been revealed?
    wrTicks: {},         // written: rubric index -> did the reader claim it?
    mockEndsAt: 0,       // timed mock: when the clock runs out
    mockMarks: 0,        // timed mock: marks earned so far, which is what the verdict is read from
    mockMax: 0,          // timed mock: marks available on the questions graded so far
    mockResults: [],     // timed mock: one record per question answered, for the report and the review
    mockOver: false,     // timed mock: the clock ran out rather than the reader finishing
    /* ── The question map ──────────────────────────────────────────────────
       A timed paper is no longer forward-only. Each question keeps its own
       draft answer, the reader can go back, jump and flag, and NOTHING is
       graded until the paper is submitted or the clock runs out — at which
       point the whole paper is marked once, in its original order. */
    mockDrafts: [],      // timed mock: per question, the answer as last left (snapshotAnswer), or undefined
    mockFlags: {},       // timed mock: question index -> flagged for review
    mockVisited: {},     // timed mock: question index -> opened at least once
    mockSpent: [],       // timed mock: per question, visible milliseconds spent on it
    mockSpentBad: {},    // timed mock: question index -> a visit was hidden, so its time is not honest
    mockSummary: false,  // timed mock: the submit summary is showing instead of a question
    mockMapOpen: true,   // timed mock: the question map is expanded
    mockMarked: false,   // timed mock: the paper has been through its one marking pass
    /* The FAPS applied case (aat3-faps-case.js): which mode, which step, the
       reader's answers per step and each step's marks. Held in memory only —
       nothing about the case is written to the practice record. */
    case: null,
    caseFocus: null,     // after a repaint, the case element to move focus to
    /* A lesson opened from the case's result: { lesson, prevLesson }. Gives
       that lesson, and only while it is open, a way back to the same result.
       startLesson() clears it, so every other way into a lesson is unchanged. */
    caseLink: null,
    /* A mock's exit is guarded, because walking out of a timed paper cannot be
       undone: the clock stops, the paper is never graded and there is no
       result and no review. Held in state rather than opened as a native
       confirm() so it can be styled, read by a screen reader and — the part a
       native dialog cannot do — survive the repaint the clock fires every
       second underneath it. */
    confirmExit: false,
    /* Reading the card aloud. Held in state rather than read off the button,
       because every click repaints the whole screen and a class on a node that
       no longer exists is not a source of truth. */
    speaking: false,
    /* Reviewing the paper just sat. `reviewIdx` is which question is open, or
       null for the list of them; `reviewLast` is the one to scroll back to on
       returning to that list. */
    reviewIdx: null,
    reviewLast: null,
    reviewWrongOnly: false,
    /* ── The glossary and its flashcards ────────────────────────────────────
       `glossQuery` is what has been typed into the search box. Session-only,
       like the folded sections below and for the same reason: a search is a
       momentary act, and a reader coming back weeks later to a glossary
       filtered to one word they no longer remember typing would think the
       glossary had emptied.

       `flash` is one run of cards: which terms, where in them, whether the
       current one is turned over, and how many were claimed known. Held here
       rather than persisted — what a run is worth is the SCHEDULE it writes,
       and that lives in the same per-question store every other answer does. */
    glossQuery: '',
    flash: null,
    /* Which outcome sections are folded shut on the path. Session-only on
       purpose: folding a section is a momentary act of tidying, not progress,
       and storing it would mean a reader who collapsed everything once came
       back weeks later to a unit that looked empty. */
    shut: {},
    score: 0,
    revealed: 0,         // worked-example steps shown
    tryShown: false,
    tryInput: '',
    tryResult: null,
    /* ── The question stopwatch ────────────────────────────────────────────
       `qShownAt` is set by resetQState, which runs once per question on every
       path into one. `qHidden` latches true the moment the page goes to the
       background and is never cleared until the next question, because a
       reading interrupted halfway is not rescued by coming back. */
    qShownAt: 0,
    qHidden: false,
    /* ── Cover-the-options ─────────────────────────────────────────────────
       `qRevealed` is whether the options for THIS question have been asked
       for, and `qRevealAt` is when. Both are cleared with the rest of the
       per-question state; the reveal is one-way while a question is on screen,
       so nothing between here and the next question sets them back. */
    qRevealed: false,
    qRevealAt: 0,
    /* ── How sure the reader is, before they find out ──────────────────────
       `qConf` is what they said about the question on screen: null until they
       say anything, then 'sure', 'think' or 'guess'.

       TWO WAYS IN, DELIBERATELY DIFFERENT IN COST. In an ordinary run there is
       one button — "Guessing" — off by default, and the cost of being confident
       is nothing at all. That bias is the right way round: the state worth
       catching is CONFIDENT AND WRONG, and this records confidence by
       inaction, which is exactly how a confident wrong answer is actually
       given. In a calibration run the question cannot be answered until one of
       three is chosen, which is slower and is the only unbiased data there is.

       Cleared with the rest of the per-question state, for the reason
       `taskNudge` is: a flag that survived into the next question would mark
       every answer after the first guess as a guess. */
    qConf: null,
    /* A submit was attempted in a calibration run before saying how sure. The
       twin of `taskNudge`, and cleared in the same place. */
    confNudge: false,
    scrollToNext: false,  // the next repaint should bring the advance button into view
    /* ── The on-screen calculator ──────────────────────────────────────────
       Shown on the screens that have a numeric answer box and nowhere else —
       see calcOffered(). Open by default there, because a reader on a
       question that wants a figure typed in wants the thing that produces
       the figure; the toggle is for putting it away, not for summoning it.

       SESSION-SCOPED ON PURPOSE. Putting the flag in the persisted store
       would push a boolean through progress-backup's merge-by-max, which is
       written for the (attempted, correct) pairs and has no meaning for a
       preference — and the cost of it being session-scoped is one tap. */
    calcOpen: false,
    calcPart: null,      // multi-part task: which box "Use this value" fills
  };

  /* `practice` is the lifetime record of practice runs, kept per unit and then
     per outcome within it.
     WHY PER OUTCOME AND NOT A TOTAL. Progress backup merges two devices by
     taking the larger of each number (see progress-backup.js), so a stored
     grand total would be wrong the moment the two devices practised different
     outcomes: max(10, 8) is 10 where the truth is 18. Per-outcome counters
     merge correctly under that rule, and the totals are derived from them, so
     there is only ever one source of truth. `correct` rather than `wrong` is
     stored for the same reason — both rise, but only the pair (attempted,
     correct) survives a max-merge without ever implying a negative count.
     WHY PER UNIT. Outcome numbers restart at 1 in every unit, so one flat map
     would add FAPS outcome 1 to TPFB outcome 1 and report a weakest outcome
     that belongs to neither. */
  /* `lessonQs` is the mistake memory for LESSON check questions, and it sits
     OUTSIDE `practice` on purpose: check-aat3-practice-summary asserts a
     lesson run leaves the practice record byte-identical, and the summary's
     counts must stay an answer to "what did I practise". Keyed flat — the
     synthetic id begins with the lesson's globally-unique id, so units cannot
     collide — and it merges between devices exactly as `qs` does: two
     timestamps per question under MAX. */
  /* `lessonMisc` is the misconception tally for LESSON check questions, and it
     sits outside `practice` for exactly the reason `lessonQs` does:
     check-aat3-practice-summary.js asserts that a whole lesson leaves the
     practice record byte-identical, so a lesson check must not write inside
     `practice.units[k]` at all. */
  var data = { lessons: {}, xp: 0, lessonQs: {}, lessonMisc: {}, practice: { units: {} }, srSpreadAt: 0 };

  function n0(v) { return typeof v === 'number' && isFinite(v) && v > 0 ? v : 0; }

  /* Reads any shape this record has ever had, and returns the current one.

     Level 3 was a single unit when the practice record was designed, so a store
     written before FAPS existed keeps `runs` and `los` at the top level. Those
     counters can only be TPFB's. They are folded in by MAX rather than by
     assignment, which makes the migration idempotent: re-importing an old
     backup over a migrated store can neither double-count nor overwrite the
     newer figure with the older one. */
  function normalisePractice(p) {
    var out = { units: {} };
    if (p && p.units && typeof p.units === 'object') {
      Object.keys(p.units).forEach(function (k) {
        var u = p.units[k] || {};
        /* EVERY FIELD IS NAMED HERE, and that is the trap in this function: it
           REBUILDS the record rather than copying it, so a field added anywhere
           else and not added here is written on the way out and silently gone
           on the way back in. `mocks` and `mockBest` were, and a reader's best
           mock score survived until the page was reloaded. */
        out.units[k] = {
          runs: n0(u.runs),
          mocks: n0(u.mocks),
          mockBest: n0(u.mockBest),
          los: (u.los && typeof u.los === 'object') ? u.los : {},
          qs: (u.qs && typeof u.qs === 'object') ? u.qs : {},
          hist: (u.hist && typeof u.hist === 'object') ? u.hist : {},
          /* HOW SURE THE READER WAS, and how often they were right to be. Three
             pairs of monotonic counters, which is the one shape that survives
             the MAX-merge — see the note above about `correct` rather than
             `wrong`. A single "overconfidence score" would be a derived number
             stored, and two devices would merge it into a figure neither of
             them measured. */
          conf: (u.conf && typeof u.conf === 'object') ? u.conf : {},
          /* WHICH NAMED ERRORS THIS READER KEEPS MAKING. One monotonic count
             per misconception id, which is the shape that survives the
             MAX-merge for the reason `runs` does: two devices that each caught
             the same error four times merge to four rather than eight, and
             that is the right answer to "is this still catching me" even
             though it is the wrong answer to "how many times in total". A
             count that could be wrong in the other direction would be worse:
             it would tell a reader they have a problem they have fixed. */
          misc: (u.misc && typeof u.misc === 'object') ? u.misc : {},
        };
      });
    }
    var legacyLos = (p && p.los && typeof p.los === 'object') ? p.los : {};
    var legacyRuns = n0(p && p.runs);
    if (legacyRuns || Object.keys(legacyLos).length) {
      /* The COMPLETE record shape, matching practiceRec() — `{ runs, los }`
         alone is exactly the partial-record trap the comment above names. */
      var t = out.units.tpfb || (out.units.tpfb = { runs: 0, mocks: 0, mockBest: 0, los: {}, qs: {}, hist: {}, conf: {}, misc: {} });
      t.runs = Math.max(t.runs, legacyRuns);
      Object.keys(legacyLos).forEach(function (lo) {
        var was = legacyLos[lo] || {}, now = t.los[lo] || { attempted: 0, correct: 0 };
        t.los[lo] = {
          attempted: Math.max(n0(now.attempted), n0(was.attempted)),
          correct: Math.max(n0(now.correct), n0(was.correct)),
        };
      });
    }
    return out;
  }

  function load() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        var p = JSON.parse(raw);
        data.lessons = p.lessons || {};
        data.xp = p.xp || 0;
        data.lessonQs = (p.lessonQs && typeof p.lessonQs === 'object') ? p.lessonQs : {};
        data.lessonMisc = (p.lessonMisc && typeof p.lessonMisc === 'object') ? p.lessonMisc : {};
        data.practice = normalisePractice(p.practice);
        data.srSpreadAt = n0(p.srSpreadAt);
      }
    } catch (e) { /* corrupt storage: start clean rather than fail to render */ }
    spreadBacklogOnce();
  }

  /* ── Fanning out a backlog banked under the old schedule ──────────────────
     Longer intervals and the spread only shape questions graded from now on. A
     reader who has been using the app already holds a cohort banked under the
     old constants, every one of them falling due on the same day — the 81 that
     started this. Nothing in the schedule reaches them; they would simply
     arrive together again tomorrow.

     So once, and once only, the backlog is fanned out: a day's worth stays due
     now and the rest move back a day at a time, most overdue first. It defers,
     it never drops, and `srSpreadAt` records that it has run. That field is a
     number, so the backup merge takes the LARGER of two devices — meaning it
     runs on the first device to load and nowhere else, rather than once per
     device and compounding. */
  function srMaps() {
    var maps = [data.lessonQs];
    var units = (data.practice && data.practice.units) || {};
    Object.keys(units).forEach(function (k) {
      if (units[k] && units[k].qs) maps.push(units[k].qs);
    });
    return maps;
  }
  function spreadBacklogOnce() {
    if (data.srSpreadAt || !root.AATSpaced || !root.AATSpaced.deferBacklog) return;
    var entries = [];
    srMaps().forEach(function (map, i) {
      Object.keys(map || {}).forEach(function (id) {
        var rec = map[id];
        if (rec && rec.sr) entries.push({ key: i + '/' + id, rec: rec.sr, map: map, id: id });
      });
    });
    var now = Date.now();
    var moved = root.AATSpaced.deferBacklog(entries, now, root.AATSpaced.BACKLOG_PER_DAY);
    entries.forEach(function (e) {
      if (moved[e.key]) e.map[e.id].sr.dueAt = moved[e.key];
    });
    data.srSpreadAt = now;
    save();
  }

  /* The practice record for one unit, created on demand.

     A falsy key gets a detached record that is never stored. Without that, a
     call made before the content files have loaded — when there is no active
     unit to name — would create and then persist a bucket under the key
     "null", which merges across devices and shows up in the backup summary as
     a unit nobody studied. */
  /* THE FIELD LIST LIVES HERE TOO, and in normalisePractice above, and in the
     repairs below. Three places, and all three have to know about a new field:
     miss the blank and a brand-new unit gets `undefined` on the reader's very
     first run in it; miss the repair and every store written before the field
     existed stays without it. normalisePractice's own comment records what it
     cost the last time one of them was forgotten. */
  function practiceRec(unitKey) {
    var blank = { runs: 0, mocks: 0, mockBest: 0, los: {}, qs: {}, hist: {}, conf: {}, misc: {} };
    if (!unitKey) return blank;
    var u = data.practice.units[unitKey];
    if (!u) u = data.practice.units[unitKey] = blank;
    if (!u.qs) u.qs = {};
    /* A record written before the history existed has no `hist`. */
    if (!u.hist) u.hist = {};
    /* Nor a `conf`, for the same reason. */
    if (!u.conf) u.conf = {};
    /* Nor a `misc`. Three places, every time — see normalisePractice. */
    if (!u.misc) u.misc = {};
    return u;
  }

  /* ── Per-question memory ──────────────────────────────────────────────────
     The outcome counters above can say WHICH OUTCOME went badly and nothing
     more, so the app could never offer a reader the questions they actually got
     wrong. This records two timestamps per question — when it was last answered
     wrongly, and when it was last answered correctly — and a question counts as
     outstanding while the wrong one is the more recent.

     TWO TIMESTAMPS RATHER THAN A FLAG, AND THAT IS FORCED BY THE MERGE.
     progress-backup.js merges two devices field by field: numbers by MAX,
     booleans by OR. An "outstanding" boolean would therefore be sticky — fix a
     question on the phone, and the laptop's stale `true` resurrects it at the
     next merge, for ever. Under MAX, the later of two timestamps wins, which is
     exactly the semantics wanted: whichever device answered it most recently is
     the one that knows how it went. Order-independent and idempotent, like the
     rest of the record.

     Clock skew between devices can misorder two attempts made close together.
     The cost is a question offered again that did not need to be, which is the
     harmless direction to fail in. */
  /* Lesson-check questions carry no ids of their own, so they get synthetic,
     stable ones — "<lessonId>~<index>" — and are wrapped with the outcome and
     unit of the lesson that owns them, so a miss inside a lesson can come back
     through the same backlog as a miss in practice. Before this, the formative
     half of the module — 250 questions — was invisible to every analytic. */
  var LESSON_Q_SEP = '~';
  function isLessonQId(qId) { return typeof qId === 'string' && qId.indexOf(LESSON_Q_SEP) !== -1; }
  var _answerable = {};
  function answerableById(unitKey) {
    if (_answerable[unitKey]) return _answerable[unitKey];
    var byId = {};
    practiceBank(unitKey).forEach(function (q) { if (q.id) byId[q.id] = q; });
    var built = 0;
    allGroups().forEach(function (g) {
      if (g.unit !== unitKey) return;
      (g.lessons || []).forEach(function (l) {
        (l.check || []).forEach(function (q, i) {
          var id = l.id + LESSON_Q_SEP + i;
          var w = {};
          for (var k in q) if (Object.prototype.hasOwnProperty.call(q, k)) w[k] = q[k];
          w.id = id; w.lo = g.outcome; w.unitKey = unitKey;
          byId[id] = w;
          built++;
        });
      });
    });
    /* Cache only once the content files are in — an index built before them
       would answer "no such question" forever. */
    if (built || practiceBank(unitKey).length) _answerable[unitKey] = byId;
    return byId;
  }
  function recordQuestion(unitKey, qId, correct, conf) {
    if (!qId) return;
    var map;
    if (isLessonQId(qId)) map = data.lessonQs;
    else if (unitKey) map = practiceRec(unitKey).qs;
    else return;
    var rec = map[qId] || (map[qId] = {});
    if (correct) rec.r = Date.now(); else rec.w = Date.now();
    /* The two timestamps stay: the mistakes backlog is built from them, and a
       record written before schedules existed still has to work. `sr` is the
       spaced-repetition schedule on top — see spaced.js, shared with Levels 1
       and 2 so a reader meets one algorithm rather than three.

       Guarded, not assumed: answering a question is the one thing this player
       must never fail to do, and an unguarded call would take a whole run down
       if the file were ever missing. §7 of check-spaced.js is what makes sure
       it is actually shipped. */
    /* The id is the spread key: it is what gives this question its own place
       in the review window instead of the same day as everything else graded
       in the same sitting. See spaced.js. */
    /* The confidence goes to the SCHEDULER but not into this record. What is
       worth remembering per question is when it was last right and last wrong;
       how sure the reader felt on one particular sighting is an input to the
       next interval, not a property of the question. */
    if (root.AATSpaced) rec.sr = root.AATSpaced.schedule(rec.sr, correct, undefined, qId, conf);
  }
  function isOutstanding(rec) {
    return !!(rec && n0(rec.w) > n0(rec.r));
  }

  /* ── Retiring a question you already know ─────────────────────────────────
     A bank this size has a long tail a reader has genuinely finished with, and
     until now there was nothing to be done about it: every run drew from the
     whole pool, so the twentieth sighting of a definition you have known for a
     month cost the same as a question you keep getting wrong. Level 2 has had
     this control since it shipped. This is the same idea, in the record shape
     Levels 1 and 3 already use.

     TWO TIMESTAMPS, NOT A FLAG, for exactly the reason `w` and `r` are two
     timestamps: progress-backup merges numbers by MAX and booleans by OR, so a
     `retired: true` would be sticky — bring a question back on the phone, and
     the laptop's stale `true` retires it again at the next merge, for ever.
     Retired while the retiring stamp is the later of the two, which is
     order-independent, idempotent, and settles a disagreement between two
     devices in favour of whichever one the reader touched last.

     `k` for known, `ku` for known-undone. Short because there is one of these
     per question and the store is JSON in localStorage. */
  function isRetired(rec) {
    return !!(rec && n0(rec.k) > n0(rec.ku));
  }
  /* The record for one question, whichever of the two maps it lives in, created
     on demand. Lesson-check questions carry a synthetic id and live in
     `lessonQs`; everything else is per unit. */
  function qRec(unitKey, qId, make) {
    if (!qId) return null;
    var map;
    if (isLessonQId(qId)) map = data.lessonQs;
    else if (unitKey) map = practiceRec(unitKey).qs;
    else return null;
    if (!map[qId] && !make) return null;
    return map[qId] || (map[qId] = {});
  }
  function retired(unitKey, qId) { return isRetired(qRec(unitKey, qId, false)); }
  function toggleRetire(unitKey, qId) {
    var rec = qRec(unitKey, qId, true);
    if (!rec) return false;
    var now = Date.now();
    /* Written rather than deleted. A record whose stamps were removed would be
       indistinguishable from one that had never been retired, and the merge
       would then resurrect the retirement from the other device. */
    if (isRetired(rec)) rec.ku = now; else rec.k = now;
    save();
    return isRetired(rec);
  }
  /* How many of this unit's questions are put away, counted over the ids that
     are still answerable rather than over the store: a question retired and
     then rewritten out of the bank is not one the reader can bring back, and
     counting it would leave a number on the practice screen that no button can
     move. */
  function retiredQuestions(unitKey) {
    var byId = answerableById(unitKey);
    var out = [];
    [practiceRec(unitKey).qs, data.lessonQs].forEach(function (map) {
      Object.keys(map || {}).forEach(function (id) {
        if (byId[id] && isRetired(map[id])) out.push(byId[id]);
      });
    });
    return out;
  }
  /* Bring every one of them back, in one act. Retiring is reversible one
     question at a time only while the question is still being served — and it
     is not, that being the point — so without this the control would be a
     one-way door. */
  function restoreRetired(unitKey) {
    var byId = answerableById(unitKey);
    var now = Date.now(), n = 0;
    [practiceRec(unitKey).qs, data.lessonQs].forEach(function (map) {
      Object.keys(map || {}).forEach(function (id) {
        if (byId[id] && isRetired(map[id])) { map[id].ku = now; n++; }
      });
    });
    if (n) save();
    return n;
  }
  /* The bank minus what the reader has put away. Every draw that is not a mock
     goes through this; see drawWeighted for why a mock does not. */
  function livePool(unitKey) {
    return practiceBank(unitKey).filter(function (q) { return !retired(unitKey, q.id); });
  }
  /* The questions still outstanding, most recently missed first, and only those
     still answerable — a question that has been rewritten or removed since it
     was missed is not a question anyone can be asked again. Reads both mistake
     maps: practice misses (per unit) and lesson-check misses (filtered to this
     unit by the pool they resolve against). */
  function missedQuestions(unitKey) {
    var byId = answerableById(unitKey);
    var out = [];
    [practiceRec(unitKey).qs, data.lessonQs].forEach(function (map) {
      Object.keys(map || {}).forEach(function (id) {
        /* A retired question is out of every draw, the backlog included: the
           reader said they know it, and serving it back because they once got
           it wrong would make the control mean nothing. */
        if (byId[id] && isOutstanding(map[id]) && !isRetired(map[id])) {
          out.push({ id: id, w: n0(map[id].w) });
        }
      });
    });
    return out.sort(function (a, b) { return b.w - a.w; })
      .map(function (e) { return byId[e.id]; });
  }
  /* Spaced review. Every answered question carries a schedule (see spaced.js):
     get it right and the gap to the next sight of it widens, get it wrong and
     it comes back tomorrow. Answered right once is not the same as known, so
     first-time correct answers are scheduled too — the material most likely to
     slip is what a reader got right once and has not seen since.

     Records written before schedules existed have only the two timestamps, and
     keep the rule they were written under: a mistake fixed a week ago comes
     back. They pick up a schedule the next time they are answered. */
  var REVIEW_AFTER_MS = 7 * 24 * 60 * 60 * 1000;
  /* The moment this record fell due, or null if it has not. Both branches
     return a due time rather than a last-seen time, so schedules and legacy
     records sort against each other on the same scale. */
  function dueSince(rec, now) {
    if (!rec) return null;
    var sr = rec.sr;
    if (sr && typeof sr.dueAt === 'number') return sr.dueAt <= now ? sr.dueAt : null;
    if (n0(rec.w) > 0 && n0(rec.r) >= n0(rec.w) && now - n0(rec.r) > REVIEW_AFTER_MS) {
      return n0(rec.r) + REVIEW_AFTER_MS;
    }
    return null;
  }
  function dueQuestions(unitKey) {
    var byId = answerableById(unitKey);
    var now = Date.now();
    var out = [];
    [practiceRec(unitKey).qs, data.lessonQs].forEach(function (map) {
      Object.keys(map || {}).forEach(function (id) {
        var rec = map[id];
        /* A question still outstanding belongs to the mistakes backlog, which
           serves it sooner and more insistently. Offering it in both places
           would double-count it on the practice screen. */
        if (!byId[id] || isOutstanding(rec) || isRetired(rec)) return;
        var at = dueSince(rec, now);
        if (at !== null) out.push({ id: id, r: at });
      });
    });
    return out.sort(function (a, b) { return a.r - b.r; })
      .map(function (e) { return byId[e.id]; });
  }
  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(data)); } catch (e) {}
    /* Level 3 persists on its own, so it has to announce its own writes. Without
       this a lesson finished here would sit unsynced until something on the
       Level 2 side happened to save. */
    if (root.ProgressSync) root.ProgressSync.noteLocalChange();
  }

  /* ── Reading position ─────────────────────────────────────────────────────
     Which card of which lesson the reader was on, and in which unit. Its own
     localStorage key, deliberately outside the progress record: position is
     device-local — two devices legitimately sit on different cards, and a
     MAX-merge of "card 4" and "card 2" answers a question nobody asked. Only
     the TEACH phase is saved: a half-answered question run is not restorable
     honestly, so a reader who left mid-questions resumes on the last card of
     the reading. */
  var POS_KEY = STORE_KEY + '_pos';
  function savePos() {
    if (S.mode !== 'lesson' || S.screen !== 'lesson' || !S.lessonId || S.phase !== 'teach') return;
    /* Consulting a cheat sheet mid-lesson must not destroy the position in the
       lesson the reader was actually inside. */
    var cur = lessonById(S.lessonId);
    if (cur && cur.isSheet) return;
    try {
      /* The lesson's OWN unit, not whichever unit happens to be active: the
         two disagreed whenever a lesson was opened from another unit's
         screen, and a position stamped with the wrong unit is how one unit's
         Continue came to resume another unit's card. */
      localStorage.setItem(POS_KEY, JSON.stringify({ unit: unitOfLesson(S.lessonId) || activeUnit(), lessonId: S.lessonId, cardIdx: S.cardIdx }));
    } catch (e) {}
  }
  function readPos() {
    try { return JSON.parse(localStorage.getItem(POS_KEY) || 'null'); } catch (e) { return null; }
  }
  function clearPos() {
    try { localStorage.removeItem(POS_KEY); } catch (e) {}
  }

  /* ── How long a question takes ────────────────────────────────────────────
     The assessment is 80 marks in 150 minutes, and until now this module
     recorded not one millisecond of how long anything took. Accuracy alone
     cannot tell a question the reader KNOWS from one they reconstructed in
     ninety seconds under pressure — and only the first of those survives an
     exam room.

     ITS OWN KEY, OUTSIDE THE PROGRESS RECORD, and device-local for two
     reasons. The first is mechanical: a mean cannot survive progress-backup's
     merge-by-MAX, which takes the larger of each number independently and
     would divide one device's total by the other's count. The second is the
     real one — PACE IS GENUINELY DEVICE-SPECIFIC. Typing a figure into a phone
     is slower than typing it into a laptop, so a merged pace figure would
     describe nobody. A reader who switches device starts this record again,
     which is the honest outcome rather than a lost one.

     Totals rather than a mean: `n` and `ms` are both monotonic, so the mean is
     computed on the way out and there is only ever one source of truth. */
  var PACE_KEY = STORE_KEY + '_pace';
  /* WHY THESE THREE BOUNDS. A stopwatch that records whatever it is given is
     not a stopwatch, it is a record of how often the reader was interrupted.

     HIDDEN — the page-visibility flag is the one that matters. A reader who
     puts the phone down mid-question comes back to a reading of eleven
     minutes, and eleven minutes is not how long they thought about it.
     Discarded rather than clamped: there is no honest reading to salvage.

     TOO LONG — ten minutes catches a walk-away the visibility flag missed,
     such as a second monitor the browser never reports as hidden. The longest
     legitimate question in this bank is a multi-part task or a twelve-cell
     entry grid, and ten minutes is generous for both.

     TOO SHORT — 400ms is a double tap or a stale repaint, not an answer. */
  var PACE_MAX_MS = 10 * 60 * 1000;
  var PACE_MIN_MS = 400;
  function paceAll() {
    var all;
    try { all = JSON.parse(localStorage.getItem(PACE_KEY) || '{}'); } catch (e) { all = {}; }
    return (all && typeof all === 'object' && !Array.isArray(all)) ? all : {};
  }
  /* One bucket, repaired on read. Every number that comes back out of here has
     been through n0(), so a hand-edited store cannot put a string or a negative
     into an average. */
  function paceCell(bucket, key) {
    var b = bucket[key];
    if (!b || typeof b !== 'object') b = bucket[key] = {};
    return { n: n0(b.n), ms: n0(b.ms) };
  }
  function paceRec(unitKey) {
    var all = paceAll();
    var u = all[unitKey];
    if (!u || typeof u !== 'object') u = all[unitKey] = {};
    if (!u.byLo || typeof u.byLo !== 'object') u.byLo = {};
    if (!u.byType || typeof u.byType !== 'object') u.byType = {};
    if (!u.byMode || typeof u.byMode !== 'object') u.byMode = {};
    /* A FOURTH BUCKET, AND IT HOLDS A DIFFERENT QUANTITY FROM THE OTHER THREE.
       byLo, byType and byMode all hold how long a whole answer took; byGap
       holds how long the reader thought before ASKING for the options on a
       covered question, which is a part of that. Mixing the two in one bucket
       would be the arithmetic error this record exists to avoid — it is why
       the gap is not filed as a mode, where paceOverall() would sum it in
       beside whole answers and report a pace nobody ever took. */
    if (!u.byGap || typeof u.byGap !== 'object') u.byGap = {};
    return { all: all, unit: u };
  }
  /* THE ONE PLACE A READING IS BANKED. Called from settle() and from the mock's
     two banking sites — never from gradeAnswer(), which the mock REVIEW also
     calls, once for every time the reader opens a banked question. A counter
     hooked into grading climbs every time the paper is browsed, for a reason
     nobody would think to look for. */
  function recordPace(unitKey, q, mode, ms) {
    if (!unitKey || !q) return false;
    if (!(ms >= PACE_MIN_MS) || ms > PACE_MAX_MS) return false;
    var r = paceRec(unitKey);
    var lo = String(q.lo);
    var type = (q.type || 'mcq');
    /* THREE BUCKETS, AND `byMode` IS THE ONE THAT EARNS ITS KEEP. A lesson
       check, a practice question and a mock question are answered under three
       different pressures, and averaging them together produces a pace figure
       that describes no situation the reader is ever actually in. Keeping the
       lesson readings apart is also what lets this record exist at all without
       disturbing the practice record — see check-aat3-practice-summary.js,
       which asserts a whole lesson leaves that record byte-identical. */
    [[r.unit.byLo, lo], [r.unit.byType, type], [r.unit.byMode, mode]].forEach(function (pair) {
      var cell = paceCell(pair[0], pair[1]);
      pair[0][pair[1]] = { n: cell.n + 1, ms: cell.ms + Math.round(ms) };
    });
    try { localStorage.setItem(PACE_KEY, JSON.stringify(r.all)); } catch (e) {}
    return true;
  }
  /* HOW LONG BEFORE THE OPTIONS WERE ASKED FOR, on a covered question. Filed
     by outcome, and by outcome only: it is a measure of retrieval from one
     body of material, and there is no second question type it could be
     compared across while `mcq` is the only type that can be covered.

     Same floor and ceiling as a whole reading, and for the same reasons: under
     400ms is a double tap landing on the reveal button rather than a reader
     who knew it instantly, and over ten minutes is a phone left on a table. */
  function recordGap(unitKey, q, ms) {
    if (!unitKey || !q) return false;
    if (!(ms >= PACE_MIN_MS) || ms > PACE_MAX_MS) return false;
    var r = paceRec(unitKey);
    var cell = paceCell(r.unit.byGap, String(q.lo));
    r.unit.byGap[String(q.lo)] = { n: cell.n + 1, ms: cell.ms + Math.round(ms) };
    try { localStorage.setItem(PACE_KEY, JSON.stringify(r.all)); } catch (e) {}
    return true;
  }
  /* ── What the wrong answer actually was ─────────────────────────────
     Until now every wrong answer got the same response: the explanation of the
     RIGHT one. That is worth saying and it is not a diagnosis — a reader who
     divided by five instead of six and a reader with no idea were told the same
     thing, and only one of them needed it.

     A tagged wrong answer names the error instead. Two shapes carry the tags:
     `why`, an array parallel to an MCQ's options, and `nearMiss`, a list of
     predicted wrong VALUES on a numeric question. The second is the more
     valuable of the two, because it catches the reader's own arithmetic rather
     than a choice among four things someone else wrote.

     THE REGISTRY IS A SEPARATE FILE and the tags are ids into it. Tags written
     inline, one per question as it was authored, become fifty near synonyms
     that diagnose nothing: two readers making the same error are never told the
     same thing, and the app can never say "this is the fourth time". */
  function miscList() {
    var m = root.AAT3_MISCONCEPTIONS;
    return Object.prototype.toString.call(m) === '[object Array]' ? m : [];
  }
  function miscById(id) {
    if (!id) return null;
    var all = miscList();
    for (var i = 0; i < all.length; i++) if (all[i] && all[i].id === id) return all[i];
    return null;
  }
  /* WHICH NAMED ERROR THIS ANSWER WAS, or null. Returns the registry entry
     rather than the id, so every caller either has something to show or has
     nothing at all — an id that is not in the registry is the same as no tag,
     which is what keeps a stale tag from rendering an empty box. */
  function miscOf(q) {
    if (!q || S.answered !== false) return null;
    var t = q.type || 'mcq';
    if (t === 'mcq') {
      /* INDEXED AGAINST THE UNSHUFFLED OPTIONS. `S.picked` is the option's
         ORIGINAL index — the renderer shuffles the order it draws them in and
         writes the original index into data-i — so `why` lines up with `opts`
         directly and must never be indexed by screen position. Getting this
         wrong attaches every diagnosis to a different option on every run,
         which is worse than having none. */
      return (q.why && S.picked !== null) ? miscById(q.why[S.picked]) : null;
    }
    if (t === 'numeric') {
      var g = num(S.numInput);
      if (g === null || !q.nearMiss) return null;
      for (var i = 0; i < q.nearMiss.length; i++) {
        var nm = q.nearMiss[i];
        /* THE SAME TOLERANCE GRADING USES. A near miss matched on a looser one
           could sit inside the range that counts as right, and a reader would
           be told their correct answer was a named mistake. */
        if (nm && typeof nm.value === 'number' && Math.abs(g - nm.value) < 0.005) return miscById(nm.why);
      }
    }
    return null;
  }
  /* Banked where the rest of this reader's record is banked, and split the same
     way: a practice question writes inside its unit, a lesson check writes to a
     flat map outside `practice` entirely. check-aat3-practice-summary.js
     asserts a whole lesson leaves the practice record byte-identical, so a
     lesson check that wrote into `practice.units[k].misc` would fail it — and
     rightly, because the practice summary is an answer to "what did I
     practise". */
  function recordMisconception(unitKey, id, isLesson) {
    if (!id || !miscById(id)) return false;
    var map = isLesson ? data.lessonMisc : (unitKey ? practiceRec(unitKey).misc : null);
    if (!map) return false;
    map[id] = n0(map[id]) + 1;
    return true;
  }
  /* Called from the two places every other per-answer tally is written from,
     and on the same condition, so a count that claims to describe attempts
     cannot drift away from the attempts. A right answer, an untagged wrong
     answer and a wrong answer whose tag is not in the registry all bank
     nothing — miscOf() has already decided which. */
  function bankMisconception(q, isLesson) {
    var m = miscOf(q);
    if (!m) return false;
    return recordMisconception(S.practiceUnit || activeUnit(), m.id, !!isLesson);
  }
  /* How often each named error has caught this reader, for the screens that
     want to say so. Registry order rather than store order, so the list reads
     the same way twice running. */
  function miscRead(unitKey) {
    var u = (data.practice.units[unitKey] || {}).misc || {};
    return miscList().filter(function (m) { return n0(u[m.id]) > 0; })
      .map(function (m) { return { id: m.id, label: m.label, n: n0(u[m.id]) }; });
  }

  /* Read back as a mean, never stored as one. `null` rather than 0 below a
     floor of readings: a pace claimed from three questions is noise wearing a
     number, and the screens that show it must be able to tell "not enough yet"
     from "fast". */
  var PACE_MIN_N = 8;
  function paceMean(unitKey, kind, key) {
    var u = paceAll()[unitKey];
    var bucket = u && u[kind];
    var b = bucket && bucket[key];
    var n = n0(b && b.n), ms = n0(b && b.ms);
    return n >= PACE_MIN_N ? Math.round(ms / n) : null;
  }
  /* Everything answered in this unit, however it was answered. The done screen
     wants one number, not three. */
  /* "38s" under a minute, "2m 10s" over it. Whole seconds throughout: a pace
     figure quoted to the millisecond claims a precision a stopwatch that
     discards a third of its readings has not got. */
  function paceText(ms) {
    var sec = Math.round(n0(ms) / 1000);
    if (sec < 60) return sec + 's';
    var m = Math.floor(sec / 60);
    return m + 'm ' + (sec - m * 60) + 's';
  }
  function paceOverall(unitKey) {
    var u = paceAll()[unitKey] || {};
    var n = 0, ms = 0;
    Object.keys(u.byMode || {}).forEach(function (k) {
      var c = paceCell(u.byMode, k);
      n += c.n; ms += c.ms;
    });
    return n >= PACE_MIN_N ? { n: n, ms: Math.round(ms / n) } : null;
  }
  /* ── Which outcomes the reader wants questions from ───────────────────────
     A reader partway through a unit has finished some outcomes and not started
     others, and neither of the two runs on offer fits that: "all outcomes"
     draws from material they have not read yet, and one outcome at a time
     cannot mix the two or three they HAVE read. So a set of outcomes is a
     third thing a run can be drawn from.

     STORED PER UNIT, under its own key outside the progress record, for the
     reason the reading position and the trend lines have their own: it is a
     study choice, device-local, and merging one device's set with another's
     answers a question nobody asked.

     NUMBERS, AND ONLY ONES THE UNIT HAS. A stale outcome number from a unit
     that has since been rewritten would otherwise sit in the set for ever,
     silently narrowing every draw; the read filters against the live outcome
     list rather than trusting what was written. */
  var LOSEL_KEY = STORE_KEY + '_losel';
  function loSelRaw() {
    var all;
    try { all = JSON.parse(localStorage.getItem(LOSEL_KEY) || '{}'); } catch (e) { all = {}; }
    var mine = all && all[activeUnit()];
    if (!Array.isArray(mine)) return [];
    /* WHY THIS COERCES RATHER THAN TRUSTING WHAT IT READS. Everything in here
       arrives as JSON out of a store the reader can edit, and JSON has no idea
       that an outcome number is a number: "1" survives a round trip through a
       hand-edited store, or a merge with one written by anything else, looking
       exactly like 1. A string would pass the liveness filter below, because an
       object key lookup coerces — and then fail the strict comparison in the
       draw, because that one does not. The run would come back empty with no
       error anywhere, which is the worst shape a bug can take. So the numbers
       become numbers here, at the boundary, and nothing downstream has to
       wonder. */
    return mine.map(Number).filter(function (n) { return isFinite(n); });
  }
  /* LIVE MEANS "HAS QUESTIONS LEFT IN IT", not merely "is in the syllabus".
     The chips are only drawn for outcomes with something still to ask, so an
     outcome whose questions have all been put away with "I know this"
     disappears from the row — but it would stay in the stored set, which is
     read straight into the run button's label and into the draw. The reader
     would see a button offering outcomes with no chip ticked for them, and
     pressing it would start a run of nothing at all. Filtering here keeps the
     chips, the label and the draw looking at the same set. */
  function loSel() {
    var live = {};
    livePool(activeUnit()).forEach(function (q) { live[q.lo] = 1; });
    return loSelRaw().filter(function (n) { return live[n]; })
      .sort(function (a, b) { return a - b; });
  }
  function setLoSel(n, on) {
    var all;
    try { all = JSON.parse(localStorage.getItem(LOSEL_KEY) || '{}'); } catch (e) { all = {}; }
    if (!all || typeof all !== 'object') all = {};
    var cur = loSelRaw().filter(function (x) { return x !== n; });
    if (on) cur.push(n);
    all[activeUnit()] = cur.sort(function (a, b) { return a - b; });
    try { localStorage.setItem(LOSEL_KEY, JSON.stringify(all)); } catch (e) {}
  }
  /* "1", "1 and 2", "1, 2 and 5" — read out rather than punctuated, because
     this ends up in a button label and on the done screen. */
  /* WHAT THE RUN BUTTON SAYS, in one place. The summary writes this label when
     it renders and the chip handler rewrites it on every tap without a
     rerender, so two copies of the same sentence would sit in two files-worth
     of code apart — and the only symptom of their drifting would be a label
     that changes wording the first time it is touched, which nobody would
     report as a bug. */
  function pickGoLabel(sel) {
    if (!sel.length) return 'Choose an outcome above';
    return 'Practise Outcome' + (sel.length > 1 ? 's ' : ' ') + loList(sel);
  }
  function loList(ns) {
    var a = (ns || []).slice();
    if (!a.length) return '';
    if (a.length === 1) return String(a[0]);
    return a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
  }

  /* ── Which trend lines the reader wants to see ────────────────────────────
     Six lines on a phone is more than anyone reads at once, so every legend
     entry is a toggle and the choice is remembered.

     ITS OWN KEY, OUTSIDE THE PROGRESS RECORD, for the same reason the reading
     position has one: this is a view preference, device-local, and merging one
     device's "Outcome 4 hidden" with another's answers a question nobody
     asked. Losing it costs a reader one tap.

     KEYED BY OUTCOME NUMBER, NEVER BY COLOUR SLOT. The five slots are handed
     out by how much each outcome has been answered in the window, so slot 3 is
     Outcome 4 today and Outcome 2 next week. Storing the slot would hide
     whichever line happened to inherit it, which is the kind of bug that looks
     like the toggle is broken rather than mis-keyed. */
  var TREND_KEY = STORE_KEY + '_trendoff';
  function trendOff() {
    var all;
    try { all = JSON.parse(localStorage.getItem(TREND_KEY) || '{}'); } catch (e) { all = {}; }
    var mine = all && all[activeUnit()];
    return (mine && typeof mine === 'object') ? mine : {};
  }
  function setTrendOff(key, off) {
    var all;
    try { all = JSON.parse(localStorage.getItem(TREND_KEY) || '{}'); } catch (e) { all = {}; }
    if (!all || typeof all !== 'object') all = {};
    var u = activeUnit();
    if (!all[u] || typeof all[u] !== 'object') all[u] = {};
    if (off) all[u][key] = 1; else delete all[u][key];
    try { localStorage.setItem(TREND_KEY, JSON.stringify(all)); } catch (e) {}
  }

  /* What the hero card should open: the lesson the reader was inside, at the
     card they left — provided it belongs to the unit asked about — and only
     then the first lesson not yet passed. `unitKey` defaults to the unit on
     screen; the units-screen suggestion asks about each unit by name.

     THE LESSON'S OWN UNIT IS CHECKED, not just the unit stamped on the saved
     position. Before the dashboard fix a reader could be inside a TPFB lesson
     while the active unit said FAPS, and savePos() stamped what activeUnit()
     said — so a stored position can name FAPS and point at a TPFB lesson.
     Trusting the stamp would have FAPS's Continue resume TPFB's card. */
  function continueTarget(unitKey) {
    var u = unitKey || activeUnit();
    var pos = readPos();
    if (pos && pos.lessonId && pos.unit === u) {
      var l = lessonById(pos.lessonId);
      if (l && !l.isSheet && !isDone(l.id) && unitOfLesson(l.id) === u) {
        /* Clamped against the deck HERE, so the hero label and startLesson()
           cannot disagree — a content release that shortens a lesson must not
           leave the hero promising "back to card 9 of 6". */
        var ci = n0(pos.cardIdx);
        if (ci >= ((l.cards || []).length)) ci = 0;
        return { lesson: l, cardIdx: ci };
      }
    }
    var nx = nextLessonIn(u);
    return nx ? { lesson: nx, cardIdx: 0 } : null;
  }

  /* ── Data access ─────────────────────────────────────────────────────────── */

  /* Every authored outcome-group, across every unit. Each unit ships its own
     content file — see scripts/lib/aat3-content.js, which carries the same list
     for the build checks. */
  function allGroups() {
    return (root.AAT3_LEARN_PATH || []).concat(root.AAT3_FAPS_PATH || [], root.AAT3_MATS_PATH || [],
      root.AAT3_BUAW_PATH || []);
  }

  /* The groups belonging to the unit on screen. Each group in the content files
     already declares its `unit`, so this is a filter rather than a new index. */
  function path() {
    var u = activeUnit();
    return allGroups().filter(function (g) { return g.unit === u; });
  }

  /* Unit keys in the order the syllabus lists them, restricted to those that
     have some teaching material. A unit encoded but not yet written is real
     work in progress and belongs on the picker; a unit with nothing at all
     would be an empty room. */
  function unitKeys() {
    var syl = syllabus();
    var known = (syl && syl.units) ? Object.keys(syl.units) : [];
    var written = {};
    allGroups().forEach(function (g) { written[g.unit] = true; });
    return known.filter(function (k) { return written[k]; });
  }

  /* The unit whose screens are showing. Falls back to the first unit that has
     content, so a stored key for a unit that has since been removed cannot
     strand the reader on an empty path. */
  function activeUnit() {
    var keys = unitKeys();
    if (S.unit && keys.indexOf(S.unit) !== -1) return S.unit;
    /* Prefer the complete unit as the fallback — the syllabus object lists
       FAPS first, and a reader stranded without a stored unit should land on
       the finished course, not the one still being written. */
    if (keys.indexOf('tpfb') !== -1) return 'tpfb';
    return keys[0] || null;
  }

  function unitMeta(key) {
    var syl = syllabus();
    return (syl && syl.units && syl.units[key]) || null;
  }

  /* Every unit's bank, concatenated and then filtered by unit. One list per
     data file rather than a loop over names, so a unit added and not wired in
     here is a unit whose practice screen is empty — visibly, on the first run,
     rather than silently. */
  function practiceBank(unitKey) {
    var a = root.AAT3_PRACTICE, b = root.AAT3_FAPS_PRACTICE,
        c = root.AAT3_MATS_PRACTICE, d = root.AAT3_BUAW_PRACTICE;
    var all = ((a && a.QUESTIONS) || [])
      .concat((b && b.QUESTIONS) || [], (c && c.QUESTIONS) || [], (d && d.QUESTIONS) || []);
    var u = unitKey || activeUnit();
    /* `unitKey`, not `unit`: on a numeric question `unit` is the £ or % the
       answer is measured in. See the note at the top of aat3-practice-data.js. */
    return all.filter(function (q) { return q.unitKey === u; });
  }

  /* The single place that decides which question set the answer handlers act
     on. Everything downstream — scoring, next-question, the explanation box —
     is identical for a lesson check and a practice question, so this accessor
     is all that separates the two modes. */
  function currentQuestions() {
    /* A mock reads the same list. This said `=== 'practice'` and fell through
       to the lesson branch for any other mode, so the first mock ever started
       found no questions and bounced straight back to the picker. */
    if (S.mode === 'practice' || S.mode === 'mock' || S.mode === 'review') return S.practiceQs;
    var l = lessonById(S.lessonId);
    return (l && l.check) || [];
  }
  function syllabus() { return root.AAT3_SYLLABUS || null; }
  function lessons() {
    var out = [];
    path().forEach(function (u) { (u.lessons || []).forEach(function (l) { out.push(l); }); });
    return out;
  }
  /* Searches EVERY unit, not the active one. A lesson id is globally unique and
     the reader can only be inside a lesson they opened, so scoping this to the
     active unit would turn a mid-lesson unit switch into a blank screen. */
  /* A cheat sheet is NOT a lesson. It claims no syllabus criteria, carries no
     questions, and teaches nothing the outcome has not already taught — so
     holding it in `g.lessons` would inflate the lesson count on the picker,
     demand check questions it should not have, and offer a node the reader can
     never tick off. It lives on the group instead, and is normalised here into
     the shape the lesson screen already knows how to paint.

     `card` is singular by design. A cheat sheet that could grow a second card
     is a lesson with the questions left off. */
  function sheetOf(g) {
    if (!g || !g.cheatsheet || !g.cheatsheet.card) return null;
    var cs = g.cheatsheet;
    return {
      id: cs.id,
      title: cs.title || 'Cheat sheet',
      icon: cs.icon || '🗂️',
      criteria: [],
      cards: [cs.card],
      check: [],
      isSheet: true,
    };
  }

  /* Indexed once: handle() resolves the current lesson on every single click,
     including calculator keys and folds, and walking 12 groups × 83 lessons
     (allocating a throwaway sheet object per group) per keypress is work with
     one correct answer that never changes. The content files are static after
     load, so the index is built on first use and kept. */
  var _lessonIndex = null;
  function lessonById(id) {
    if (id == null) return null;
    if (!_lessonIndex) {
      var idx = {};
      allGroups().forEach(function (g) {
        (g.lessons || []).forEach(function (l) { idx[l.id] = l; });
        var sh = sheetOf(g);
        if (sh) idx[sh.id] = sh;
      });
      /* Only keep an index built from loaded content — before the data files
         arrive an empty index would answer "no such lesson" forever. */
      if (Object.keys(idx).length) _lessonIndex = idx;
      else return null;
    }
    return _lessonIndex[id] || null;
  }
  /* ── Which unit, and what next in it ──────────────────────────────────────
     TWO QUESTIONS THAT USED TO SHARE ONE NAME. There were two `function
     nextLesson` declarations in this closure: one took a unit key, the other
     ignored its arguments and read the unit on screen. Function declarations
     hoist and the later one wins, so the units-screen suggestion asked "next
     lesson in FAPS?" and was answered "next lesson in whatever unit is active"
     — a fresh reader pressed Start FAPS and was handed TPFB's introduction,
     and Back then dropped them on the FAPS path. Both lessons are titled
     "Where this unit fits", which is why it went unnoticed.

     So the scoped lookup has its own name and REQUIRES its key, and the
     active-unit one (nextActiveLesson) delegates to it rather than repeating
     the walk. check-dashboard-shortcut.js asserts no function in this module
     is declared twice at the top of the closure. */
  function nextLessonIn(unitKey) {
    if (!unitKey) return null;
    var found = null;
    allGroups().forEach(function (g) {
      if (g.unit !== unitKey || found) return;
      (g.lessons || []).forEach(function (l) {
        if (!found && !isDone(l.id)) found = l;
      });
    });
    return found;
  }
  /* The unit a lesson (or cheat sheet) id belongs to, or null. Ids are
     globally unique, so this is a lookup rather than a judgement. */
  var _lessonUnit = null;
  function unitOfLesson(id) {
    if (id == null) return null;
    if (!_lessonUnit) {
      var m = {};
      allGroups().forEach(function (g) {
        (g.lessons || []).forEach(function (l) { m[l.id] = g.unit; });
        var sh = sheetOf(g);
        if (sh) m[sh.id] = g.unit;
      });
      if (!Object.keys(m).length) return null;
      _lessonUnit = m;
    }
    return _lessonUnit[id] || null;
  }

  function rec(id) { return data.lessons[id] || null; }
  function isDone(id) { var r = rec(id); return !!(r && r.best >= 60); }
  function stars(id) {
    var r = rec(id); if (!r) return 0;
    if (r.best >= 100) return 3; if (r.best >= 80) return 2; if (r.best >= 60) return 1; return 0;
  }

  /* A node's type drives its art and its label. */
  function nodeType(l) {
    var w = (l.cards || []).filter(function (c) { return c.worked; }).length;
    if (w >= 2) return 'workshop';
    if (w === 1) return 'applied';
    return 'concept';
  }
  var TYPE_META = {
    concept:  { label: 'Concept',  glyph: '◆' },
    applied:  { label: 'Applied',  glyph: '▲' },
    workshop: { label: 'Workshop', glyph: '★' },
    sheet:    { label: 'Cheat sheet', glyph: '🗂️' },
  };

  /* ── The practice record ─────────────────────────────────────────────────── */

  function outcomes(unitKey) {
    var u = unitMeta(unitKey || activeUnit());
    return (u && u.outcomes) || [];
  }

  /* One answered practice question. Called from the single place that advances
     a practice run, so a question type added later is counted without anyone
     remembering to count it. */
  /* What a finished run is called on the done screen. `practiceLo` is not
     always an outcome number, and printing it unguarded produced "Outcome
     missed" the moment a second kind of run existed. */
  function practiceLabel() {
    if (S.practiceLo === 'mix') return 'all outcomes';
    if (S.practiceLo === 'missed') return 'questions you had got wrong';
    if (S.practiceLo === 'refresh') return 'spaced review';
    if (S.practiceLo === 'mock') return 'a timed paper';
    /* Without this the label falls through and an endless run is described as
       "Outcome endless" on its own result screen. */
    if (S.practiceLo === 'endless') return 'endless practice';
    if (S.practiceLo === 'calib') return 'a calibration run';
    if (S.practiceLo === 'covered') return 'covered options';
    if (Array.isArray(S.practiceLo)) {
      return (S.practiceLo.length === 1 ? 'Outcome ' : 'Outcomes ') + loList(S.practiceLo);
    }
    return 'Outcome ' + S.practiceLo;
  }

  /* ── The history behind the trend chart ───────────────────────────────────
     The counters above are LIFETIME SUMS, and a sum cannot be un-summed. Two
     hundred attempts at 85% says nothing about whether the last twenty went
     well, which is exactly the question a reader asks after a good session —
     and the number barely moves, because each new answer is one part in two
     hundred. So each answer is also counted into the day it happened on.

     WHY DAYS AND NOT SESSIONS. A day is a boundary both devices agree on
     without coordinating, which matters because this record merges. A session
     id would need to be unique across devices and would still split a single
     evening into three lines if the reader put the phone down twice.

     WHY {a, c} OBJECTS AND NOT [a, c] ARRAYS. progress-backup.js merges two
     devices field by field, numbers by MAX — and its array rule is `return
     local`, so a pair stored as an array would silently discard whichever
     device synced second. Stored as an object of numbers, the generic merge
     already does the right thing per day, per outcome, with no change needed
     there: MAX never double-counts a day that both devices saw.

     WHY MAX AND NOT SUM IS RIGHT HERE. Summing would double-count every
     re-sync of the same day. MAX under-counts the case where two devices were
     genuinely used on the same day, which is the safe direction to be wrong
     in: it can only understate practice, never invent it. That is also the
     rule the lifetime counters already merge under, so the two agree. */
  var HIST_DAYS = 120;

  /* LOCAL date, not UTC. A session at 23:30 in British Summer Time is a
     Tuesday to the reader and a Wednesday to toISOString(), which would split
     one evening across two points on the chart. */
  function dayKey(ts) {
    var d = (typeof ts === 'number') ? new Date(ts) : new Date();
    var m = d.getMonth() + 1, day = d.getDate();
    return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (day < 10 ? '0' : '') + day;
  }

  /* Keyed by an ISO-style date so a plain string sort is a chronological sort:
     the oldest key is always the one to drop. */
  function pruneHist(hist) {
    var days = Object.keys(hist).sort();
    while (days.length > HIST_DAYS) delete hist[days.shift()];
  }

  function recordPractice(unitKey, lo, wasCorrect) {
    var rec = practiceRec(unitKey);
    var los = rec.los;
    var key = String(lo);
    if (!los[key]) los[key] = { attempted: 0, correct: 0 };
    los[key].attempted++;
    if (wasCorrect) los[key].correct++;

    if (!rec.hist) rec.hist = {};
    var today = dayKey();
    var day = rec.hist[today] || (rec.hist[today] = {});
    var cell = day[key] || (day[key] = { a: 0, c: 0 });
    cell.a++;
    if (wasCorrect) cell.c++;
    pruneHist(rec.hist);
  }

  /* ── How sure the reader was ───────────────────────────────────────────────
     Three buckets, each a pair: how many answers were given at that confidence
     and how many of them were right. The pair is what makes the claim
     assertable in both directions — "when you said sure you were right 71% of
     the time" needs both halves, and both rise, so the pair survives a merge
     where a stored percentage would not.

     PRACTICE ONLY. A lesson check is teaching, not a test, and the calibration
     claim is about what the reader knows when nobody is showing them. It is
     also what keeps this out of the practice record during a lesson, which
     check-aat3-practice-summary.js asserts is byte-identical afterwards. */
  var CONF_KINDS = { sure: 1, think: 1, guess: 1 };
  function recordConfidence(unitKey, conf, wasCorrect) {
    if (!unitKey || !CONF_KINDS[conf]) return false;
    var c = practiceRec(unitKey).conf;
    var cell = c[conf] || (c[conf] = { n: 0, right: 0 });
    cell.n = n0(cell.n) + 1;
    if (wasCorrect) cell.right = n0(cell.right) + 1;
    return true;
  }
  /* Read back clamped, because a merged backup takes the larger `n` and the
     larger `right` independently and can arrive claiming more right than given
     — the same arithmetic practiceTrend already guards against. */
  function confidenceRead(unitKey) {
    var c = (practiceRec(unitKey) || {}).conf || {};
    var out = { total: 0 };
    Object.keys(CONF_KINDS).forEach(function (k) {
      var n = n0(c[k] && c[k].n);
      var right = Math.min(n, n0(c[k] && c[k].right));
      out[k] = { n: n, right: right, pct: n ? Math.round((right / n) * 100) : null };
      out.total += n;
    });
    return out;
  }

  /* WHAT THE READER IS TOLD ABOUT THEIR OWN JUDGEMENT.

     ONE SENTENCE, AND ONLY ABOVE A FLOOR. Thirty answers is not many, and it is
     the point at which "you were right 71% of the time when you said sure"
     stops being a statement about four questions. Below it the panel says how
     many more are needed rather than drawing a figure nobody should act on —
     the same rule the trend chart follows at two points and the pace line at
     eight readings.

     THE GAP IS THE FINDING, not the percentage. A reader who is right 95% of
     the time when sure is calibrated; one who is right 60% of the time when
     sure is walking into the exam believing things that are not so, and that is
     the single most useful thing this app can tell them. */
  var CONF_MIN_N = 30;
  function confPanel() {
    var c = confidenceRead(activeUnit());
    if (!c.total) return '';
    if (c.total < CONF_MIN_N) {
      return '<div class="a3-cal"><div class="a3-cal-k">How well you know what you know</div>' +
        '<p class="a3-cal-m">' + c.total + ' of ' + CONF_MIN_N + ' answers so far. A calibration ' +
        'run is ten of them.</p></div>';
    }
    var rows = ['sure', 'think', 'guess'].filter(function (k) { return c[k].n > 0; })
      .map(function (k) {
        return '<li class="a3-cal-row"><span class="a3-cal-l">' + CONF_LABEL[k] + '</span>' +
          '<span class="a3-cal-bar"><span class="a3-cal-fill ' + bandClass(c[k].pct) +
            '" style="width:' + c[k].pct + '%"></span></span>' +
          '<span class="a3-cal-v">' + c[k].pct + '%<span> of ' + c[k].n + '</span></span></li>';
      }).join('');
    /* Named only where it is real. Overconfidence is the gap between believing
       and being right, and calling a reader overconfident on a five-point gap
       would be the checker that is sometimes wrong about arithmetic. */
    var gap = c.sure.pct === null ? null : 100 - c.sure.pct;
    var verdict = gap === null ? ''
      : gap >= 15
        ? '<p class="a3-cal-m">When you said <b>sure</b> you were wrong ' + gap +
          '% of the time. That gap is what costs marks in an exam: you would not ' +
          'look those up, because you did not know they were wrong.</p>'
        : '<p class="a3-cal-m">When you said <b>sure</b> you were right ' + c.sure.pct +
          '% of the time, so your own judgement is worth trusting.</p>';
    return '<div class="a3-cal"><div class="a3-cal-k">How well you know what you know</div>' +
      '<ul class="a3-cal-rows">' + rows + '</ul>' + verdict + '</div>';
  }

  /* The lifetime practice picture as one object.
   *
   * Pure — everything it reports is derived from its two arguments — which is
   * what lets the build check assert the ranking without standing up a browser.
   *
   * WHICH OUTCOME "HAS THE MOST MISTAKES" needs a total order, or the answer
   * can change between two renders of identical data. Most wrong answers wins —
   * that is the question being asked, so it outranks a small outcome answered
   * badly. Ties break on the lower accuracy, so eight wrong out of nine beats
   * eight out of twenty. Then the larger sample, which only ever fires on a
   * rounding collision (one wrong in twelve and one in thirteen both read 92%)
   * because equal mistakes at equal accuracy otherwise pins the sample size.
   * Then the outcome number, which is arbitrary but fixed.
   *
   * Rows are built from the syllabus so an outcome never practised still shows
   * as a gap rather than vanishing — but any outcome number found in the record
   * and NOT in the syllabus is appended rather than dropped, so the totals
   * always account for every question the reader actually answered.
   */
  /* Last resort in the ranking, so it must return a number for every pair it
     can be handed — including a numeric outcome against a junk key, where
     subtraction would give NaN and leave the sort order undefined. */
  function cmpOutcome(a, b) {
    var an = typeof a === 'number', bn = typeof b === 'number';
    if (an && bn) return a - b;
    if (an !== bn) return an ? -1 : 1;
    return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0;
  }

  function practiceSummary(record, outcomeList) {
    var p = (record && typeof record === 'object') ? record : practiceRec(activeUnit());
    var byLo = (p && p.los && typeof p.los === 'object') ? p.los : {};
    var list = (outcomeList || outcomes()).map(function (o) { return { n: o.n, title: o.title, weighting: o.weighting }; });
    var known = {};
    list.forEach(function (o) { known[String(o.n)] = true; });
    Object.keys(byLo).forEach(function (k) {
      if (known[k]) return;
      /* A key that is not a number can only come from a corrupted or edited
         store, but it still stands for questions somebody answered, so it is
         carried through as itself rather than coerced into NaN — which would
         both render as "Outcome NaN" and poison the comparator below. */
      var n = Number(k);
      list.push({ n: (k !== '' && isFinite(n)) ? n : k, title: 'Outcome ' + k, weighting: null });
    });

    var rows = list.map(function (o) {
      var r = byLo[String(o.n)] || {};
      var att = Math.max(0, r.attempted || 0);
      /* Clamped because a merged backup takes the larger of each counter
         independently, and a hand-edited file need not be coherent at all. */
      var cor = Math.min(att, Math.max(0, r.correct || 0));
      return {
        n: o.n, title: o.title, weighting: o.weighting,
        attempted: att, correct: cor, wrong: att - cor,
        accuracy: att ? Math.round((cor / att) * 100) : null,
      };
    });

    var attempted = 0, correct = 0;
    rows.forEach(function (r) { attempted += r.attempted; correct += r.correct; });

    var worst = rows.filter(function (r) { return r.wrong > 0; }).sort(function (a, b) {
      return (b.wrong - a.wrong) || (a.accuracy - b.accuracy) ||
             (b.attempted - a.attempted) || cmpOutcome(a.n, b.n);
    })[0] || null;

    return {
      runs: Math.max(0, (p && p.runs) || 0),
      attempted: attempted,
      correct: correct,
      wrong: attempted - correct,
      accuracy: attempted ? Math.round((correct / attempted) * 100) : null,
      rows: rows,
      worst: worst,
    };
  }

  /* ── Accuracy over time ───────────────────────────────────────────────────
     Turns the day buckets into plottable series. Pure, for the same reason
     practiceSummary is: the build check asserts the shape of the trend without
     standing up a browser.

     A DAY WITH TWO ANSWERS IS NOISE, NOT A DATA POINT. One question answered
     in an outcome is 0% or 100%, and plotting it draws a line that swings the
     full height of the chart on a sample nobody would act on. Points below
     MIN_POINT attempts are therefore not plotted for that outcome — the line
     joins the days either side of them rather than diving to zero. Their
     answers still count: they are in the lifetime figures, and in the unit
     total for that day, which pools every outcome and so clears the floor on
     days no single outcome does.

     WHERE THE FLOOR COMES FROM. At eight answers the 95% interval around 85%
     is still about twenty-five points wide, so eight is not a comfortable
     sample — it is the point below which the arithmetic stops resembling a
     measurement at all. Four, the first value tried, admits quarter-steps: a
     four-question day can only read 0, 25, 50, 75 or 100, and a run of them
     drew a chart that swung between the floor and the ceiling on days the
     reader had barely practised. The unit total is the line to trust; the
     outcome lines are the texture underneath it.

     THE X AXIS IS TIME, NOT SESSION NUMBER. Evenly spacing the days you
     practised would compress a fortnight's break into the same gap as an
     overnight one, and the shape of a break is part of what the reader is
     looking at. */
  var MIN_POINT = 8;

  /* Written out rather than composed, for two reasons: check-subject-styles
     greps the source for every class a stylesheet defines, and a name built
     as 'a3-tr-s' + n is invisible to it — dead CSS could then accumulate here
     unnoticed. And the length of this list IS the number of categorical slots,
     which is what stops a sixth outcome quietly reusing the first one's hue. */
  var SERIES_CLASS = ['a3-tr-s1', 'a3-tr-s2', 'a3-tr-s3', 'a3-tr-s4', 'a3-tr-s5'];

  function dayToMs(key) {
    var p = String(key).split('-');
    /* Local midnight, matching how the key was written. Date.parse on a bare
       YYYY-MM-DD is UTC by spec, which would drift the x axis by a timezone. */
    var t = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])).getTime();
    return isFinite(t) ? t : null;
  }

  function practiceTrend(hist, outcomeList) {
    var days = Object.keys(hist && typeof hist === 'object' ? hist : {})
      .filter(function (k) { return dayToMs(k) !== null; })
      .sort();

    var list = (outcomeList || outcomes()).map(function (o) { return { n: o.n, title: o.title }; });

    var pt = function (day, a, c) {
      /* Clamped: a merged backup takes the larger of `a` and `c` separately,
         so a record can arrive claiming more correct than attempted. */
      var att = Math.max(0, a || 0), cor = Math.min(att, Math.max(0, c || 0));
      return { day: day, ms: dayToMs(day), a: att, c: cor,
               pct: att ? Math.round((cor / att) * 100) : null };
    };

    var series = list.map(function (o) {
      var key = String(o.n), points = [];
      days.forEach(function (d) {
        var cell = (hist[d] || {})[key];
        if (!cell) return;
        var p = pt(d, cell.a, cell.c);
        if (p.a >= MIN_POINT) points.push(p);
      });
      return { n: o.n, title: o.title, points: points };
    });

    var total = [];
    days.forEach(function (d) {
      var cells = hist[d] || {}, a = 0, c = 0;
      Object.keys(cells).forEach(function (k) {
        var cell = cells[k] || {};
        var att = Math.max(0, cell.a || 0);
        a += att; c += Math.min(att, Math.max(0, cell.c || 0));
      });
      if (a >= MIN_POINT) total.push(pt(d, a, c));
    });

    /* AT MOST FIVE LINES, AND NEVER A REUSED HUE. There are five categorical
       slots, and TPFB has exactly five outcomes — but FAPS has nine, and the
       obvious `idx % 5` would have given outcomes 6 to 9 the same colours as
       1 to 4. Two lines the reader cannot tell apart is worse than one line
       missing, and nine lines on a phone is unreadable either way.

       So the slots go to the five outcomes with the most answers in the
       window — the ones actually being worked on — and the rest are carried
       with `slot: null`: absent from the chart, present in the table, and
       still inside the unit total, which is the line that answers the
       question anyway. */
    var ranked = series.filter(function (s) { return s.points.length >= 2; })
      .map(function (s) {
        var n = 0; s.points.forEach(function (p) { n += p.a; });
        return { s: s, n: n };
      })
      .sort(function (a, b) { return (b.n - a.n) || cmpOutcome(a.s.n, b.s.n); });
    series.forEach(function (s) { s.slot = null; });
    ranked.slice(0, SERIES_CLASS.length).forEach(function (r, i) { r.s.slot = i; });

    /* Two points is the least that can be a line. One is a dot, and a dot
       drawn under the heading "accuracy over time" claims a trend it does not
       have — so the screen says how much more is needed instead. */
    return {
      days: days, series: series, total: total,
      from: total.length ? total[0].day : null,
      to: total.length ? total[total.length - 1].day : null,
      enough: total.length >= 2,
      plottedOutcomes: Math.min(ranked.length, SERIES_CLASS.length),
      hiddenOutcomes: Math.max(0, ranked.length - SERIES_CLASS.length),
    };
  }

  /* ── Small helpers ───────────────────────────────────────────────────────── */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  /* **bold** and *italic*, on already-escaped text. */
  function md(s) {
    return esc(s)
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>');
  }
  function shuffle(a) {
    var r = a.slice();
    for (var i = r.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = r[i]; r[i] = r[j]; r[j] = t;
    }
    return r;
  }

  /* THE PICK LIST AS THE READER SEES IT. Its rows are shuffled for the same
     reason a true/false grid's statements are, a few lines into the renderer
     below: a reader sitting the paper twice must not be able to answer row 3
     without reading it. Every row carries its own answer, so reordering them is
     safe — but the RENDERER and the GRADER have to agree on the order, which is
     why both go through here rather than each reaching for `q.picklist`.

     An entry grid is deliberately not shuffled: its rows are one entry read in
     order, and a day book ends with a totals row that would stop being the
     total of the rows above it. */
  function shownPicklist(q) {
    if (!q || q.type !== 'picklist' || !q.picklist) return q;
    var rows = q.picklist.rows || [];
    if (!S._plOrder || S._plOrder.length !== rows.length) {
      S._plOrder = shuffle(rows.map(function (_, i) { return i; }));
    }
    var out = {}, k;
    for (k in q) { if (Object.prototype.hasOwnProperty.call(q, k)) out[k] = q[k]; }
    var pl = {};
    for (k in q.picklist) { if (Object.prototype.hasOwnProperty.call(q.picklist, k)) pl[k] = q.picklist[k]; }
    pl.rows = S._plOrder.map(function (i) { return rows[i]; });
    out.picklist = pl;
    return out;
  }

  /* ── Card rendering ──────────────────────────────────────────────────────── */
  function cardHtml(c) {
    var h = '';
    if (c.h) h += '<h2 class="a3-card-h">' + esc(c.h) + '</h2>';
    if (c.p) {
      var ps = Array.isArray(c.p) ? c.p : [c.p];
      h += ps.map(function (t) { return '<p class="a3-p">' + md(t) + '</p>'; }).join('');
    }
    if (c.formula) {
      h += '<div class="a3-formula">' + String(c.formula).split('·').map(function (f) {
        return '<span>' + md(f.trim()) + '</span>';
      }).join('') + '</div>';
    }
    if (c.split) {
      h += '<div class="a3-split">' +
        ['left', 'right'].map(function (side) {
          var s = c.split[side]; if (!s) return '';
          return '<div class="a3-split-col"><h4>' + esc(s.title || '') + '</h4><ul>' +
            (s.items || []).map(function (i) { return '<li>' + md(i) + '</li>'; }).join('') +
            '</ul></div>';
        }).join('') + '</div>';
    }
    if (c.table) {
      /* Each cell carries its column heading. Nothing shows it on a wide screen
         — the header row is right there — but on a narrow one the table stops
         being a grid and becomes a list of labelled facts, and then the label
         has to come from somewhere. See .a3-cheat .a3-table in the stylesheet.

         WHY THAT IS NEEDED AT ALL. Three columns of accounting vocabulary do
         not fit across a phone. Measured across the eleven cheat sheets: at
         312px, thirty-one words — "Deregistration", "irrecoverable",
         "appropriation", "£1,350,000" — are individually wider than the column
         they sit in, so they break mid-word however the widths are shared out.
         Two rounds of tuning proportions moved which words broke and never
         stopped them breaking. */
      var heads = c.table.headers || [];
      h += '<div class="a3-tablewrap"><table class="a3-table">';
      if (heads.length) {
        h += '<thead><tr>' + heads.map(function (x) { return '<th>' + md(x) + '</th>'; }).join('') + '</tr></thead>';
      }
      h += '<tbody>' + (c.table.rows || []).map(function (r) {
        return '<tr>' + r.map(function (x, ci) {
          var head = heads[ci] ? ' data-h="' + esc(String(heads[ci]).replace(/\*\*/g, '')) + '"' : '';
          return '<td' + head + '>' + md(x) + '</td>';
        }).join('') + '</tr>';
      }).join('') + '</tbody></table></div>';
    }
    if (c.example) {
      h += '<div class="a3-example">';
      if (c.example.title) h += '<div class="a3-example-t">' + md(c.example.title) + '</div>';
      h += '<div class="a3-tablewrap"><table class="a3-table a3-table-plain"><tbody>' +
        (c.example.rows || []).map(function (r, i) {
          var tag = i === 0 ? 'th' : 'td';
          return '<tr>' + r.map(function (x) { return '<' + tag + '>' + md(x) + '</' + tag + '>'; }).join('') + '</tr>';
        }).join('') + '</tbody></table></div></div>';
    }
    /* A source document, drawn from data by doc-figure.js — shared with
       Levels 1 and 2. Level 3 assessments hand the candidate a supplier
       statement and ask which items reconcile; a course that only describes
       one is not preparing them for that. Uses the shared .doc-* styling in
       styles.css rather than a third copy under an a3- prefix. */
    if (c.doc && root.DocFigure) h += root.DocFigure.html(c.doc);
    if (c.flow) {
      h += '<div class="a3-flow">' + c.flow.map(function (f, i) {
        return '<span class="a3-flow-step">' + esc(f) + '</span>' +
          (i < c.flow.length - 1 ? '<span class="a3-flow-arrow" aria-hidden="true">→</span>' : '');
      }).join('') + '</div>';
    }
    if (c.callout) {
      h += '<div class="a3-callout a3-callout-' + esc(c.callout.kind || 'tip') + '">' +
        '<span class="a3-callout-i" aria-hidden="true">' + (c.callout.kind === 'warning' ? '!' : '✦') + '</span>' +
        '<span>' + md(c.callout.text) + '</span></div>';
    }
    if (c.examtrap) {
      /* Canonically a string. Tolerate { text } too: an examtrap authored in the
         callout's shape once shipped as a literal "[object Object]" on the card,
         and a renderer that degrades to nothing visible is better than one that
         degrades to that. scripts/check-aat3-quality.js enforces the string. */
      h += '<div class="a3-trap"><span class="a3-trap-l">Exam trap</span><span>' +
        md(typeof c.examtrap === 'string' ? c.examtrap : (c.examtrap.text || '')) + '</span></div>';
    }
    if (c.worked) h += workedHtml(c.worked);
    return h;
  }

  function workedHtml(w) {
    var h = '<div class="a3-worked"><div class="a3-worked-head">' +
      '<span class="a3-worked-tag">Worked example</span>' +
      '<span class="a3-worked-title">' + esc(w.title || '') + '</span></div>';
    h += '<p class="a3-worked-problem">' + md(w.problem) + '</p>';
    var steps = w.steps || [];
    h += '<ol class="a3-steps">';
    for (var i = 0; i < steps.length; i++) {
      var shown = i < S.revealed;
      h += '<li class="a3-step' + (shown ? ' is-shown' : ' is-hidden') + '">' +
        '<span class="a3-step-n">' + (i + 1) + '</span><div>' +
        (shown ? '<div class="a3-step-do">' + md(steps[i].do) + '</div>' +
                 (steps[i].why ? '<div class="a3-step-why">' + md(steps[i].why) + '</div>' : '')
               : '<div class="a3-step-do a3-blur">Hidden until revealed</div>') +
        '</div></li>';
    }
    h += '</ol>';
    if (S.revealed < steps.length) {
      h += '<div class="a3-worked-actions">' +
        '<button class="a3-btn a3-btn-primary" data-a3="step">Reveal next step</button>' +
        '<button class="a3-btn a3-btn-ghost" data-a3="stepall">Show all</button></div>';
    } else {
      h += '<div class="a3-answer"><span>Answer</span><strong>' + md(w.answer) + '</strong></div>';
      if (w.tryIt) h += tryItHtml(w.tryIt);
    }
    return h + '</div>';
  }

  function tryItHtml(t) {
    var h = '<div class="a3-try"><div class="a3-try-head">Now you try</div>' +
      '<p class="a3-p">' + md(t.q) + '</p>';
    if (S.tryResult === null) {
      h += '<div class="a3-try-row">' +
        '<input class="a3-input" inputmode="decimal" data-a3="tryinput" value="' + esc(S.tryInput) + '" placeholder="' + esc(t.unit || '') + '" aria-label="Your answer">' +
        '<button class="a3-btn a3-btn-primary" data-a3="trycheck"' +
          (num(S.tryInput) === null ? ' disabled' : '') + '>Check</button></div>';
      if (t.hint) h += '<div class="a3-hint">Hint — ' + md(t.hint) + '</div>';
    } else {
      h += '<div class="a3-try-verdict ' + (S.tryResult ? 'is-right' : 'is-wrong') + '">' +
        (S.tryResult ? 'Correct' : 'Not quite — the answer is ' + esc(t.unit === '£' ? '£' + t.answer : t.answer)) + '</div>';
      if (t.exp) h += '<p class="a3-exp">' + md(t.exp) + '</p>';
    }
    return h + '</div>';
  }

  /* ── Unit picker ─────────────────────────────────────────────────────────── */

  /* How much of a unit is written, measured against the syllabus rather than
     against itself. A unit that has authored two of its nine outcomes should
     say so on the card the reader chooses it from, not after they have opened
     it and scrolled. */
  function unitProgress(key) {
    var u = unitMeta(key);
    var groups = allGroups().filter(function (g) { return g.unit === key; });
    var ls = [];
    groups.forEach(function (g) { (g.lessons || []).forEach(function (l) { ls.push(l); }); });
    var written = {};
    groups.forEach(function (g) { written[g.outcome] = true; });
    var total = u ? u.outcomes.length : 0;
    var authored = u ? u.outcomes.filter(function (o) { return written[o.n]; }).length : 0;
    /* Share of the ASSESSMENT that is written, which is the number a reader
       planning revision actually needs — two 20% outcomes are not the same
       amount of exam as two 5% ones. */
    var pctOfExam = u ? u.outcomes.reduce(function (a, o) { return a + (written[o.n] ? o.weighting : 0); }, 0) : 0;
    return {
      lessons: ls.length,
      done: ls.filter(function (l) { return isDone(l.id); }).length,
      outcomes: total,
      authored: authored,
      pctOfExam: pctOfExam,
      complete: total > 0 && authored === total,
    };
  }

  /* ── What should I do now? ────────────────────────────────────────────────
     THE PROBLEM THIS SOLVES IS A CHOICE, NOT A MISSING FEATURE. Level 3 is
     three units, each with a path, a practice bank, a mistakes backlog, a
     spaced-review queue and a mock. That is fifteen ways in from a screen that
     offered three, and the reader with twenty minutes has to work out which
     one is worth having. Every number they would need to make that judgement
     is already recorded; nothing put them together.

     ONE ANSWER, NOT A DASHBOARD. A second grid of statistics would be the same
     problem restated more precisely. This names a single action, says why, and
     goes there in one tap. It is a suggestion sitting above the units, not a
     gate in front of them — the grid below is untouched, because a reader who
     knows what they want should never have to argue with a recommendation.

     THE ORDER IS THE OPINION, and it is worth stating plainly:

       1. Questions you got wrong and have not fixed. Repair before anything
          else: this is material you have already been shown to be shaky on,
          and it is the cheapest to put right.
       2. Questions the schedule says are due. Second because forgetting is the
          loss spaced repetition exists to prevent, and a card left past its
          due date is the one thing here that gets worse on its own. Held to a
          higher threshold than the backlog so it does not headline over three
          cards.
       3. The next lesson you have not read. New material comes after upkeep,
          not before it — and the unit chosen is one already started, because
          finishing beats starting.
       4. An outcome you keep getting wrong, weighted by its share of the exam.
          Below the backlog because it names a topic rather than a question,
          which is a coarser thing to act on.
       5. A mock, once a unit's lessons are done and it has never been sat.
       6. Mixed practice, when there is nothing more specific to say.

     THRESHOLDS ARE DELIBERATELY NOT ZERO. "1 question due for review" is true
     and is not advice; a recommendation that fires on a single card teaches
     the reader to ignore the recommendation. */
  var NUDGE_MISSED = 3;      // fewer than this is not worth a headline
  var NUDGE_DUE = 5;
  var NUDGE_WEAK_ATTEMPTS = 8;   // below this an accuracy figure is noise
  var NUDGE_WEAK_PCT = 70;       // the pass mark every Level 3 assessment uses

  function nextStep() {
    var keys = unitKeys().filter(function (k) { return practiceBank(k).length || nextLessonIn(k); });
    if (!keys.length) return null;

    var by = keys.map(function (k) {
      var u = unitMeta(k);
      var p = unitProgress(k);
      return {
        key: k,
        code: (u && u.code) || k,
        title: (u && u.title) || k,
        weight: (u && u.qualificationWeighting) || 0,
        rec: practiceRec(k),
        missed: missedQuestions(k).length,
        due: dueQuestions(k).length,
        /* The unit's OWN continue target — the lesson its path's Continue
           button would open — so the suggestion and the path cannot name two
           different lessons for the same unit. Scoped by key: see
           nextLessonIn() for the shadowing defect this replaced. */
        lesson: (continueTarget(k) || {}).lesson || null,
        done: p.done,
        lessons: p.lessons,
        complete: p.complete,
      };
    });
    var most = function (field) {
      return by.slice().sort(function (a, b) { return (b[field] - a[field]) || (b.weight - a.weight); })[0];
    };

    var m = most('missed');
    if (m && m.missed >= NUDGE_MISSED) {
      return { kind: 'missed', unit: m, lo: 'missed',
        title: 'Put right ' + m.missed + ' questions you got wrong',
        why: 'In ' + m.code + '. Served back most recent first, and cleared as you get them right.' };
    }

    var d = most('due');
    if (d && d.due >= NUDGE_DUE) {
      return { kind: 'refresh', unit: d, lo: 'refresh',
        title: d.due + ' questions are due for review',
        why: 'In ' + d.code + '. Answered right once is not the same as known — these are the ones ' +
             'the schedule says are closest to slipping.' };
    }

    /* Finishing beats starting: a unit already under way outranks an untouched
       one, so a reader three lessons into MATS is not sent to open FAPS because
       FAPS is worth more.

       Among units NOT yet started, a fully written one comes before a partly
       written one whatever the weighting, which is the same judgement the grid
       below makes and for the same reason: sending a beginner into a unit that
       stops halfway through is a worse first hour than sending them into a
       smaller one that finishes. Only then does the exam weighting decide. */
    var l = by.filter(function (x) { return x.lesson; }).sort(function (a, b) {
      var sa = a.done > 0 ? 0 : 1, sb = b.done > 0 ? 0 : 1;
      var ca = a.complete ? 0 : 1, cb = b.complete ? 0 : 1;
      return (sa - sb) || (b.done - a.done) || (ca - cb) || (b.weight - a.weight);
    })[0];
    if (l) {
      return { kind: 'lesson', unit: l, lessonId: l.lesson.id,
        title: l.done ? 'Carry on with ' + l.code : 'Start ' + l.code,
        why: l.lesson.title + ' \u00b7 ' +
             (l.done ? l.done + ' of ' + l.lessons + ' lessons done' : l.lessons + ' lessons, none read yet') };
    }

    /* The weakest outcome anywhere, ranked by the marks at stake rather than by
       accuracy alone: 60% on an outcome worth 20% of the paper costs more than
       50% on one worth 5%. */
    var weak = null;
    by.forEach(function (x) {
      practiceSummary(x.rec, (unitMeta(x.key) || {}).outcomes || []).rows.forEach(function (r) {
        if (r.attempted < NUDGE_WEAK_ATTEMPTS || r.accuracy === null || r.accuracy >= NUDGE_WEAK_PCT) return;
        var cost = (100 - r.accuracy) * (r.weighting || 1);
        if (!weak || cost > weak.cost) weak = { unit: x, row: r, cost: cost };
      });
    });
    if (weak) {
      return { kind: 'weak', unit: weak.unit, lo: weak.row.n,
        title: 'Outcome ' + weak.row.n + ' is costing you marks',
        why: weak.unit.code + ' \u00b7 ' + weak.row.title + ' \u00b7 ' + weak.row.accuracy + '% right' +
             (weak.row.weighting ? ', and worth ' + weak.row.weighting + '% of the paper' : '') };
    }

    /* No "and the unit has lessons at all" here, deliberately: unitKeys() only
       returns units that have at least one authored group, so a unit with a
       practice bank and no path never reaches this list. The guard was written
       and then removed, because mutation testing showed nothing could tell it
       from its absence — and a condition no check can defend is one a later
       refactor deletes for the wrong reason. check-nextstep asserts the
       invariant it rests on instead. */
    var never = by.filter(function (x) { return x.done >= x.lessons && !x.rec.mocks; })
      .sort(function (a, b) { return b.weight - a.weight; })[0];
    if (never) {
      return { kind: 'mock', unit: never,
        title: 'Sit your first ' + never.code + ' timed practice paper',
        why: 'Every lesson read. A timed paper drawn to AAT\'s outcome weightings is the only thing left that ' +
             'tells you whether it stuck.' };
    }

    var any = most('weight');
    return { kind: 'mix', unit: any, lo: 'mix',
      title: 'Mixed practice in ' + any.code,
      why: 'Nothing is overdue and nothing is outstanding. Drawn to the exam weighting.' };
  }

  /* The suggestion, rendered. Carries its own action rather than pointing at a
     screen: "go to the practice screen and press the amber one" is a second
     decision, which is the thing this is here to remove. */
  function nudgeHtml() {
    var s2 = nextStep();
    if (!s2) return '';
    var attrs = ' data-unit="' + esc(s2.unit.key) + '" data-kind="' + esc(s2.kind) + '"' +
      (s2.lo != null ? ' data-lo="' + esc(s2.lo) + '"' : '') +
      (s2.lessonId ? ' data-id="' + esc(s2.lessonId) + '"' : '');
    return '<button class="a3-nudge" data-a3="donext"' + attrs + '>' +
      '<span class="a3-nudge-k">Next best thing to do</span>' +
      '<span class="a3-nudge-t">' + esc(s2.title) + '</span>' +
      '<span class="a3-nudge-m">' + esc(s2.why) + '</span>' +
      '<span class="a3-nudge-go" aria-hidden="true">\u2192</span>' +
      '</button>';
  }

  function renderUnits() {
    /* Complete units first. The syllabus object happens to list FAPS before
       TPFB, which led a fresh reader to the unit that is 80% written while the
       registry advertises "TPFB complete" — the finished unit is the sensible
       first offer. */
    var keys = unitKeys().slice().sort(function (a, b) {
      var ca = unitProgress(a).complete ? 0 : 1, cb = unitProgress(b).complete ? 0 : 1;
      return ca - cb;
    });
    if (!keys.length) return '<div class="a3-empty">Level 3 content is still loading.</div>';

    /* THE ONE SCREEN THAT KEEPS A TITLE. Everywhere else the hero was repeating
       what the reader already knew; here, choosing between two units IS the
       screen, so a heading and a sentence of orientation earn their space. It
       is a third of the height the hero used to be, and flat rather than a
       gradient — the shared header above it is already a gradient, and two
       stacked read as a mistake. */
    var h = '<div class="a3-root' + fresh() + '"><div class="a3-page">';
    h += '<header class="a3-head">' +
      '<div class="a3-eyebrow">AAT Level 3 Diploma in Accounting · Q2022</div>' +
      '<h1 class="a3-head-t">Choose a unit</h1>' +
      '<p class="a3-head-s">Each has its own path, its own practice bank and its own progress.</p>' +
      '</header>';

    h += nudgeHtml();

    h += '<div class="a3-ugrid">';
    keys.forEach(function (k) {
      var u = unitMeta(k);
      var p = unitProgress(k);
      if (!u) return;
      var pct = p.lessons ? Math.round((p.done / p.lessons) * 100) : 0;
      h += '<button class="a3-ucard' + (p.complete ? '' : ' is-partial') + '" data-a3="openunit" data-unit="' + esc(k) + '">' +
        '<span class="a3-ucard-top">' +
          '<span class="a3-ucard-k">' + esc(u.code) + '</span>' +
          '<span class="a3-ring' + (pct >= 100 ? ' is-full' : '') + '" style="--p:' + pct + '"' +
            ' role="img" aria-label="' + pct + '% of the lessons done"></span>' +
        '</span>' +
        '<span class="a3-ucard-t">' + esc(u.title) + '</span>' +
        '<span class="a3-ucard-facts">' +
          '<span><b>' + u.qualificationWeighting + '%</b> of the grade</span>' +
          '<span><b>' + u.assessment.durationMinutes + '</b> min exam</span>' +
          '<span><b>' + u.outcomes.length + '</b> outcomes</span>' +
          '<span><b>' + u.glh + '</b> guided hours</span>' +
        '</span>' +
        '<span class="a3-ucard-s">' +
          (p.lessons ? p.done + ' of ' + p.lessons + ' lessons done' : 'nothing studied yet') +
          (p.complete
            ? ''
            : ' · <strong>' + p.authored + ' of ' + p.outcomes + ' outcomes written</strong> (' + p.pctOfExam + '% of the exam)') +
        '</span>' +
        '</button>';
    });
    h += '</div>';
    h += soundRow();
    h += '<footer class="a3-foot">Independent study tool. Not affiliated with, endorsed by, or officially associated with AAT.</footer>';
    return h + '</div></div>';
  }

  /* ── Path screen ─────────────────────────────────────────────────────────── */
  /* ── The context bar ────────────────────────────────────────────────────────
     What the full-bleed hero was for, in a tenth of the height. The hero cost
     about 450px on a phone and repeated the unit title on every screen; between
     it and the shared header, 740px of an 844px display was chrome before a
     word of content.

     Sticky, because on a path this long the two things you always want are to
     know where you are and to be able to leave. */
  function ctxBar(opts) {
    var o = opts || {};
    var h = '<div class="a3-ctx">';
    if (o.back) {
      h += '<button class="a3-ctx-back" data-a3="' + o.back + '" aria-label="' +
        esc(o.backLabel || 'Back') + '"><span aria-hidden="true">←</span></button>';
    }
    h += '<div class="a3-ctx-main">' +
      '<div class="a3-ctx-unit">' + esc(o.title || '') + '</div>' +
      (o.meta ? '<div class="a3-ctx-meta">' + esc(o.meta) + '</div>' : '') +
      '</div>';
    if (typeof o.pct === 'number') {
      h += '<div class="a3-ctx-ring"><div class="a3-ring' + (o.pct >= 100 ? ' is-full' : '') +
        '" style="--p:' + o.pct + '" role="img" aria-label="' + o.pct + '% complete"></div></div>';
    }
    return h + '</div>';
  }

  /* The next thing to do: the first lesson on the path that has not been
     finished. A study tool whose home screen cannot answer "where was I" makes
     the reader answer it themselves, by scrolling. The unit ON SCREEN only —
     for any other unit, ask nextLessonIn(key). */
  function nextActiveLesson() {
    return nextLessonIn(activeUnit());
  }
  function outcomeOf(l) {
    var found = null;
    path().forEach(function (g) {
      (g.lessons || []).forEach(function (x) { if (x.id === l.id) found = g; });
    });
    return found;
  }

  function renderPath() {
    var key = activeUnit();
    var u = unitMeta(key);
    var groups = path();
    if (!u || !groups.length) return '<div class="a3-empty">Level 3 content is still loading.</div>';
    var ls = lessons();
    var doneN = ls.filter(function (l) { return isDone(l.id); }).length;
    var pct = ls.length ? Math.round((doneN / ls.length) * 100) : 0;
    var prog = unitProgress(key);
    var bank = practiceBank();
    var h = '<div class="a3-root' + fresh() + '">';

    h += ctxBar({
      back: unitKeys().length > 1 ? 'tounits' : null,
      backLabel: 'All Level 3 units',
      title: u.title,
      /* Just the lesson count. The exam duration and the grade weighting were
         here too and pushed the line past the width of a phone, so it
         truncated to "90 min exam · …" — a bar that reports a unit's facts by
         eliding them. Both are on the units screen, where choosing between
         units is the job. */
      meta: doneN + ' of ' + ls.length + ' lessons',
      pct: pct,
    });

    h += '<div class="a3-page">';

    /* ── The two things you came here to do ──────────────────────────────────
       Continue, and practise. Both above the fold, both one tap, so the long
       scroll below is for browsing rather than for finding your place. */
    var next = nextActiveLesson();
    h += '<div class="a3-actions">';
    if (next) {
      /* The lesson the reader was INSIDE beats the first lesson not done:
         leaving card 4 of a lesson and being sent somewhere earlier is how
         "Continue" loses a reader's trust. startLesson() reopens the saved
         card. */
      var ct = continueTarget();
      var ctL = (ct && ct.lesson) || next;
      var resumingCard = ct && ct.cardIdx > 0 && ctL.id === (readPos() || {}).lessonId;
      var ng = outcomeOf(ctL);
      h += '<button class="a3-act a3-act-go" data-a3="open" data-id="' + esc(ctL.id) + '">' +
        '<span class="a3-act-k">' + (doneN || resumingCard ? 'Continue' : 'Start here') + '</span>' +
        '<span class="a3-act-t">' + esc(ctL.title) + '</span>' +
        '<span class="a3-act-m">' + (ng ? 'Outcome ' + ng.outcome + ' · ' : '') +
          (resumingCard
            ? 'back to card ' + (ct.cardIdx + 1) + ' of ' + (ctL.cards || []).length
            : (ctL.cards || []).length + ' cards · ' + (ctL.check || []).length + ' questions') +
        '</span>' +
        '<span class="a3-act-go-i" aria-hidden="true">→</span>' +
        '</button>';
    } else {
      h += '<div class="a3-act a3-act-done">' +
        '<span class="a3-act-k">Every lesson finished</span>' +
        '<span class="a3-act-t">The path is complete</span>' +
        '<span class="a3-act-m">Practice and the timed mock are where the work is now.</span>' +
        '</div>';
    }
    if (bank.length) {
      h += '<button class="a3-act a3-act-alt" data-a3="practice">' +
        '<span class="a3-act-k">Practise</span>' +
        '<span class="a3-act-t">Questions and a timed mock</span>' +
        '<span class="a3-act-m">' + bank.length + ' questions · drawn to the exam weighting</span>' +
        '<span class="a3-act-go-i" aria-hidden="true">→</span>' +
        '</button>';
    }
    /* THE THIRD WAY IN, and quieter than the other two on purpose. Reading and
       practising are what a reader came to do; the vocabulary is what they
       reach for when a word in one of them did not land. Offered only where
       there is a glossary, so a unit still being written does not advertise an
       empty screen. */
    if (glossary().length) {
      h += '<button class="a3-act a3-act-alt a3-act-quiet" data-a3="gloss">' +
        '<span class="a3-act-k">Glossary</span>' +
        '<span class="a3-act-t">' + glossary().length + ' terms, and flashcards</span>' +
        '<span class="a3-act-m">Search the vocabulary, or be asked to produce it from memory</span>' +
        '<span class="a3-act-go-i" aria-hidden="true">→</span>' +
        '</button>';
    }
    h += '</div>';

    /* A unit still being written says so, once, here — not above every scroll.
       For a finished unit the standing caveats live in lesson 0A. */
    if (!prog.complete) {
      /* One line, not a paragraph: the essential fact is the coverage number.
         The unwritten outcomes are visible below, each saying so itself, and
         the independence disclaimer already sits in this screen's footer. */
      h += '<div class="a3-notice"><strong>' + prog.authored + ' of ' + u.outcomes.length +
        ' outcomes ' + (prog.authored === 1 ? 'is' : 'are') + ' written</strong> — ' +
        prog.pctOfExam + '% of this unit\'s assessment. The rest appear below, unwritten, in the ' +
        'specification\'s order.</div>';
    }

    /* ── The outcome index ───────────────────────────────────────────────────
       Nine outcomes and fifty-one lessons is a long way to scroll to reach
       Outcome 7. The chips jump straight to it, and each one carries its own
       state so the index doubles as a progress overview. */
    h += '<nav class="a3-index" aria-label="Jump to an outcome">';
    u.outcomes.forEach(function (o) {
      var g = groups.filter(function (x) { return x.outcome === o.n; })[0];
      var gl = g ? (g.lessons || []) : [];
      var gd = gl.filter(function (l) { return isDone(l.id); }).length;
      var state = !g ? ' is-unwritten' : (gl.length && gd === gl.length) ? ' is-done' : gd ? ' is-part' : '';
      h += '<button class="a3-index-c' + state + '" data-a3="jump" data-o="' + o.n + '"' +
        ' aria-label="Outcome ' + o.n + ', ' + esc(o.title) + '">' +
        '<span class="a3-index-n">' + o.n + '</span>' +
        '<span class="a3-index-w">' + o.weighting + '%</span>' +
        '</button>';
    });
    h += '</nav>';

    /* ── The track ───────────────────────────────────────────────────────────
       Driven by the SYLLABUS rather than by what happens to be written:
       iterating the authored groups would make an unwritten outcome vanish, and
       a reader could not tell a unit missing two thirds of its content from one
       whose specification simply has fewer outcomes. */
    u.outcomes.forEach(function (o) {
      var g = groups.filter(function (x) { return x.outcome === o.n; })[0];
      var gl = g ? (g.lessons || []) : [];
      var gd = gl.filter(function (l) { return isDone(l.id); }).length;
      /* Keyed by unit AND outcome number. Outcome numbers restart at 1 in
         every unit, so a bare number meant folding TPFB's Outcome 3 folded
         FAPS's too — the same cross-unit collision the per-unit practice
         record was built to avoid. */
      var shut = !!S.shut[S.unit + ':' + o.n];
      h += '<section class="a3-oc' + (g ? '' : ' is-unwritten') + (shut ? ' is-shut' : '') +
        '" id="a3-oc-' + o.n + '">' +
        '<button class="a3-oc-h" data-a3="fold" data-o="' + o.n + '" aria-expanded="' + (!shut) + '">' +
          '<span class="a3-oc-n">' + o.n + '</span>' +
          '<span class="a3-oc-tx">' +
            '<span class="a3-oc-t">' + esc(o.title) + '</span>' +
            '<span class="a3-oc-m">' + o.weighting + '% of the assessment' +
              (g ? ' · ' + gd + ' of ' + gl.length + ' done' : ' · not written yet') + '</span>' +
          '</span>' +
          '<span class="a3-oc-fold" aria-hidden="true">' + (shut ? '+' : '−') + '</span>' +
        '</button>';
      if (!shut) {
        h += g
          ? renderTrack(g)
          : '<div class="a3-unwritten">Not written yet. ' +
            o.topics.length + ' topic area' + (o.topics.length === 1 ? '' : 's') + ' of the specification ' +
            'sit here, and no lesson claims any of them.</div>';
      }
      h += '</section>';
    });

    h += soundRow();
    h += '<footer class="a3-foot">Independent study tool. Not affiliated with, endorsed by, or officially associated with AAT.</footer>';
    return h + '</div></div>';
  }

  /* THE LEVEL NEEDS ITS OWN SWITCH. Level 2 keeps the sound toggle on its home
     tab, which a reader inside this module can never reach — it renders every
     screen itself. Shipping a noise with no way to stop it is worse than
     shipping no noise, so the control lives on the path and on the unit picker,
     which between them are the screens every reader passes through.

     It writes the SHARED preference, so silencing Level 3 silences the app.
     Three levels making a sound should not need three switches to quieten. */
  function soundRow() {
    if (!root.AATSound) return '';
    var on = root.AATSound.isEnabled();
    return '<button class="a3-soundrow" data-a3="soundtoggle" type="button" ' +
      'role="switch" aria-checked="' + (on ? 'true' : 'false') + '">' +
      '<span class="a3-soundrow-i" aria-hidden="true">' + (on ? '\uD83D\uDD0A' : '\uD83D\uDD07') + '</span>' +
      '<span class="a3-soundrow-l">Sound effects</span>' +
      '<span class="a3-soundrow-s' + (on ? ' is-on' : '') + '" aria-hidden="true"></span>' +
      '</button>';
  }

  /* ── One outcome's lessons ─────────────────────────────────────────────────
     A LIST ON A RAIL, not a zig-zag. The nodes used to alternate left and right
     joined by SVG curves, which looked like a path and behaved like an obstacle:
     each rung's text had about 250px of a 390px screen to live in, so titles
     wrapped to three lines and one outcome ran to fifteen hundred pixels. The
     whole path was ten thousand.

     Linear, the same content is a third of the height and every title fits on
     one or two lines. The rail and the markers are what still make it read as a
     path; the zig-zag was never what did that. */
  function renderTrack(g) {
    var ls = (g.lessons || []).slice();
    var sh = sheetOf(g);
    if (sh) ls.push(sh);
    var nx = nextActiveLesson();
    var h = '<ol class="a3-track">';
    ls.forEach(function (l) {
      var t = l.isSheet ? 'sheet' : nodeType(l);
      var meta = TYPE_META[t];
      var done = !l.isSheet && isDone(l.id);
      var st = l.isSheet ? 0 : stars(l.id);
      var isNext = nx && l.id === nx.id;
      h += '<li class="a3-rung a3-rung-' + t + (done ? ' is-done' : '') + (isNext ? ' is-next' : '') + '">' +
        '<button class="a3-rung-b" data-a3="open" data-id="' + esc(l.id) + '"' +
          ' aria-label="' + esc(l.title) + (done ? ', completed' : isNext ? ', up next' : '') + '">' +
          '<span class="a3-rung-mark" aria-hidden="true">' +
            (done ? '✓' : esc(l.icon || meta.glyph)) + '</span>' +
          '<span class="a3-rung-tx">' +
            '<span class="a3-rung-t">' + esc(l.title) + '</span>' +
            /* A sheet's line does not repeat its own label. "Cheat sheet ·
               everything in this outcome, on one card" ran past the width of
               the row and truncated mid-word; the label is already there. */
            '<span class="a3-rung-m">' + (l.isSheet
              ? 'Everything in this outcome, on one card'
              : esc(meta.label) + ' · ' + (l.cards || []).length + ' cards · ' +
                (l.check || []).length + ' questions') + '</span>' +
          '</span>' +
          (st ? '<span class="a3-rung-st" aria-label="' + st + ' of 3 stars">' +
            [1,2,3].map(function (n) { return '<span class="' + (n <= st ? 'on' : '') + '">★</span>'; }).join('') +
            '</span>' : '') +
        '</button></li>';
    });
    return h + '</ol>';
  }

  /* ── Lesson screen ───────────────────────────────────────────────────────── */
  function renderLesson() {
    var l = lessonById(S.lessonId);
    if (!l) { S.screen = 'path'; return renderPath(); }
    var cards = l.cards || [], checks = l.check || [];
    var total = cards.length + checks.length;
    var pos = S.phase === 'teach' ? S.cardIdx : cards.length + S.qIdx;
    var pct = total ? Math.round((pos / total) * 100) : 0;

    /* The bar says WHICH LESSON, and whether you are reading or being asked.
       It was a back button, a bar and "1 / 6" — three signals none of which
       named the thing on screen or admitted that a lesson has two halves. A
       reader who put the phone down mid-lesson came back to a progress bar. */
    var h = '<div class="a3-root a3-reading' + fresh() + '">';
    h += '<div class="a3-lessonbar">' +
      '<button class="a3-ctx-back" data-a3="exit" aria-label="Back to the path">' +
        '<span aria-hidden="true">←</span></button>' +
      '<div class="a3-lessonbar-tx">' +
        '<div class="a3-lessonbar-t">' + esc(l.title) + '</div>' +
        '<div class="a3-lessonbar-m">' +
          (l.isSheet ? 'Cheat sheet'
            : S.phase === 'teach'
              ? 'Reading · card ' + (S.cardIdx + 1) + ' of ' + cards.length
              : 'Questions · ' + (S.qIdx + 1) + ' of ' + checks.length) +
        '</div>' +
      '</div>' +
      /* THE GLYPH AND THE WORD ARE SEPARATE ELEMENTS, so the narrowest phone can
         drop the word and keep the button. The first attempt set `font-size: 0`
         on the button and tried to restore the glyph with `::first-letter` —
         which does not apply to an inline-flex box, so at 320px the button
         rendered as an empty pill. */
      (speechOffered(cards[S.cardIdx])
        ? '<button class="a3-speak' + (S.speaking ? ' is-on' : '') + '" data-a3="speak"' +
          ' aria-label="' + (S.speaking ? 'Stop reading this card aloud' : 'Read this card aloud') + '">' +
          '<span class="a3-speak-i" aria-hidden="true">' + (S.speaking ? '■' : '▶') + '</span>' +
          '<span class="a3-speak-l">' + (S.speaking ? 'Stop' : 'Listen') + '</span>' +
          '</button>'
        : '') +
      '<div class="a3-lessonbar-n">' + pct + '%</div>' +
      '</div>' +
      '<div class="a3-lessonbar-p"><span style="width:' + pct + '%"></span></div>' +
      caseReturnHtml();

    h += '<article class="a3-sheet' + (l.isSheet ? ' a3-cheat' : '') + fresh() + '">';
    if (S.phase === 'teach') {
      h += cardHtml(cards[S.cardIdx] || {});
      var c = cards[S.cardIdx] || {};
      var blocked = c.worked && S.revealed < (c.worked.steps || []).length;
      h += '<div class="a3-nav">' +
        (S.cardIdx > 0 ? '<button class="a3-btn a3-btn-ghost" data-a3="back">Back</button>' : '<span></span>') +
        (blocked ? '<span class="a3-nav-hint">Reveal the steps to continue</span>'
                 : '<button class="a3-btn a3-btn-primary" data-a3="next">' +
                   (S.cardIdx === cards.length - 1
                     ? (l.isSheet ? 'Back to the path' : 'Start the questions')
                     : 'Continue') + '</button>') +
        '</div>';
    } else {
      h += questionHtml(checks[S.qIdx], checks.length);
    }
    h += '</article></div>';
    return h;
  }

  /* ── The on-screen calculator ───────────────────────────────────────────────
     THE ENGINE IS LEVEL 2'S, not a copy of it: calculator.js holds the
     arithmetic and the keypad layout, and both levels render KEYS into their
     own design system. A second implementation would have been correct on the
     day it was written and would have drifted the first time either half was
     fixed — and the drift would be invisible, because both pads would still
     add up, just differently at the edges.

     WHERE IT APPEARS. On the screens with a box to type a figure into, and
     only while that box is still open: a numeric question, a multi-part task,
     and the "now you try" on a worked example. That is not a stylistic choice
     about which questions look computational — it is the set of screens where
     "Use this value" has somewhere to put the value.

     Everything else was measured rather than assumed. The worry was multiple
     choice: a question that reads "output tax on £48,000 gross" needs
     arithmetic even though there is no box. Across both Level 3 banks exactly
     three of 246 multiple-choice questions have an all-numeric option set —
     one is a penalty-table lookup, one a fraction of a year, one an addition
     of two figures — so a keypad on every multiple-choice screen would be
     chrome on 243 questions to serve three. It is not offered there.

     ONCE GRADED IT GOES. The verdict, the explanation and the next-question
     button all arrive in the space it was using, and there is nothing left to
     compute. `answered` is already the condition the answer box itself is
     gated on, so the two cannot come apart. */
  /* RESOLVED ON FIRST USE, not at load. This module is fetched lazily, long
     after calculator.js in the browser — but nothing in the file guarantees
     that order, and binding at load time meant a null calculator that renders
     no keypad and throws nothing. That is the failure this module has been
     bitten by before: a feature that is simply absent, with every check still
     green. Reaching for it when it is needed makes the order irrelevant. */
  /* ── Sound ─────────────────────────────────────────────────────────────────
     Level 3's voice, from sound.js: a fourth then a fifth on sine waves,
     landing an octave above where it started, over half the span Level 1 takes.
     Crisp and brief, which is the register the rest of this module is written
     in. Resolved on first use for the same reason the calculator is — this file
     is fetched lazily and nothing guarantees it arrives after sound.js. */
  var _snd = null;
  function Snd() {
    if (!_snd && root.AATSound) { _snd = root.AATSound.create('aat3'); }
    return _snd;
  }
  function beep(kind) { var p = Snd(); if (p && p[kind]) p[kind](); }

  var _calc = null;
  function Calc() {
    if (!_calc && root.AATCalc) {
      _calc = root.AATCalc.create({ displayId: 'a3CalcDisplay', panelId: 'a3CalcSheet' });
    }
    return _calc;
  }

  /* A NUMERIC ANSWER BOX IS NOT THE SAME AS ARITHMETIC. The first version of
     this offered the pad wherever a figure had to be typed, which put a keypad
     under "An annual filer is at the late submission points threshold. For how
     many months must it submit every return on time?" — a question with one
     right answer, 24, and nothing whatever to work out. A calculator there is
     not merely useless: it tells the reader there is a sum to do.

     Recall questions are marked in the data rather than guessed at, because the
     giveaway a guess would use — no figure anywhere in the stem — is only
     reliable in one direction. Across all 190 numeric questions in the module
     it identifies exactly the seven that are recall, with nothing missed and
     nothing wrongly caught; but a recall question that happens to mention a
     figure ("a business exceeds the threshold at the end of July — how many
     days does it have to notify?") would slip straight through it. The flag
     says what the question IS; check-aat3-quality.js enforces the half a
     machine can see, so a new stem with no figures cannot quietly acquire a
     keypad. */
  function calcOffered(q) {
    if (!Calc() || !q || S.answered !== null) return false;
    if (q.recall) return false;
    /* EVERY TYPE, and the argument above is the reason. Gating this on the
       shape of the ANSWER BOX — numeric, task, entry grid — was reading the
       wrong thing: the pad is for the sum, not for the box. "A supply has a
       gross value of £3,120 including VAT. What is the VAT?" is £3,120 ÷ 6
       whether the reader types 520 or picks it from four options, and a reader
       reported doing that division in their head because the multiple choice
       offered no pad.

       AND THE TELL RUNS BOTH WAYS. The paragraph above hides the pad from a
       recall question because its presence "tells the reader there is a sum to
       do". Its ABSENCE says the opposite just as loudly, and it was saying it
       on 604 multiple-choice questions: no keypad, so do not bother computing.
       The real assessment carries a calculator on every question and therefore
       leaks nothing either way, which is the behaviour to copy. */
    return true;
  }

  /* Whether "Use this value" has anywhere to put the figure. NOT the same
     question as whether the pad is offered, and keeping them apart is the whole
     point: a multiple choice has a sum to do and no box to do it in, so it gets
     the keys and not the paste button. Offering a button that silently drops
     the figure would be worse than the arithmetic it saves.

     THE RENDER IS THE ONLY GUARD, deliberately. A second check inside
     calcUse() reads as prudent and is unreachable: the button it protects
     against is never drawn on those types, so no mutation of it changes
     anything any check can see. One place decides, and it is the one the
     reader can actually see the result of. */
  function calcPastes(q) {
    var t = (q && q.type) || 'mcq';
    return t === 'numeric' || t === 'task' || t === 'entrygrid';
  }

  /* WRITTEN OUT RATHER THAN BUILT from the key's `kind`. `'a3-calc-' + k.kind`
     is shorter and produces the same four class names — and check-subject-styles
     could not see any of them, so all four rules read as styling nothing renders.
     Spelling them makes the stylesheet and the markup checkable against each
     other, which is the only thing standing between a renamed class and a
     silently unstyled keypad. */
  var CALC_KIND_CLASS = { fn: 'a3-calc-fn', op: 'a3-calc-op', eq: 'a3-calc-eq' };

  /* THE CALCULATOR FLOATS, AND THE PAGE DOES NOT MOVE.

     It used to sit in the flow, under the answer row. On a task that hands over
     a table of figures, that put the keypad below everything the reader needed
     to look at: work out a total, scroll up to check the next row, scroll back
     down, key it in, scroll up again. The figures and the tool to use on them
     were never on screen together.

     Fixed to the bottom of the viewport instead, opened from a button in the
     same corner. Nothing about the layout changes when it opens, so the scroll
     position is exactly where the reader left it — which is the whole point.
     There is deliberately NO SCRIM: the page behind stays readable and
     scrollable, because the figures behind it are what the calculator is for.

     WHY NOT IN THE HEADER, beside the reference button. Three reasons. The
     header is already full at 390px — subject, reference, theme, home — and a
     fifth control there means shrinking tap targets below the size a thumb
     reliably hits. The header is also the hardest part of a phone to reach one
     handed, and this is a tool reached for every few seconds inside a single
     question, not a piece of navigation used once. And anchoring the panel to
     the same corner as the button is what makes the two read as one thing.

     CLOSED BY DEFAULT, for the same reason it is fixed: a sheet that opens over
     the question on arrival has taken the screen away from the reader before
     they asked for it. */
  function calcHtml(pastes) {
    var C = Calc();
    if (!C) return '';
    var keys = (root.AATCalc.KEYS || []).map(function (k) {
      return '<button class="a3-calc-key' +
        (CALC_KIND_CLASS[k.kind] ? ' ' + CALC_KIND_CLASS[k.kind] : '') + (k.span === 2 ? ' a3-calc-w2' : '') +
        /* The pending operator is lit at render time as well as patched live,
           because a repaint rebuilds this markup from scratch and would
           otherwise put out a light the arithmetic still has on. */
        root.AATCalc.opClass(k, C.pending) +
        '" type="button" data-a3="calckey" data-k="' + esc(k.k) + '"' +
        (k.val != null ? ' data-v="' + esc(k.val) + '"' : '') +
        root.AATCalc.opAttrs(k, C.pending) +
        (k.aria ? ' aria-label="' + esc(k.aria) + '"' : '') +
        '>' + esc(k.label) + '</button>';
    }).join('');
    var open = !!S.calcOpen;
    return '<button class="a3-calcfab' + (open ? ' is-open' : '') + '" type="button" ' +
        'data-a3="calctoggle" aria-expanded="' + (open ? 'true' : 'false') + '" ' +
        'aria-controls="a3CalcSheet" ' +
        'aria-label="' + (open ? 'Close the calculator' : 'Open the calculator') + '">' +
        '<span class="a3-calcfab-i" aria-hidden="true">' + (open ? '&#10005;' : '&#129518;') + '</span>' +
      '</button>' +
      (open
        ? '<div class="a3-calcsheet" id="a3CalcSheet" role="group" aria-label="On-screen calculator">' +
            '<div class="a3-calc-screen">' +
              '<div class="a3-calc-display' + (C.errored ? ' is-error' : '') + '" ' +
                'id="a3CalcDisplay" role="status" aria-live="polite">' + esc(C.display) + '</div>' +
            '</div>' +
            '<div class="a3-calc-keys">' + keys + '</div>' +
            (pastes
              ? '<button class="a3-calc-use" type="button" data-a3="calcuse">' +
                  '&#8627; Use this value</button>'
              : '') +
          '</div>'
        : '');
  }

  /* Which box "Use this value" fills.

     A task has several. The reader's own attention is the best signal, so the
     box they last touched wins — `calcPart` is set both on focus and on the
     first keystroke, because a phone keyboard can put a caret in a field
     without ever firing focus in the order a desktop would. Untouched, it goes
     to the first box, which is where someone starting the task is.

     THERE WAS A THIRD RULE HERE and it was dead code: "otherwise the first box
     still empty". `calcPart` is null only when no box has been touched, and
     both it and `taskInputs` are cleared together on every question, so in that
     state every box is empty and "first empty" is always just "first". It
     survived mutation testing precisely because nothing could tell the two
     apart. */
  /* Which CELL "Use this value" fills, by the same rule as `taskTarget`: the
     one the reader last touched, and failing that the first one on the grid —
     which is where someone starting the entry is. A grid with no cells at all
     returns null, and the button then does nothing rather than writing the
     figure somewhere the grading cannot see. */
  function entryTarget(q) {
    var G = root.AATGrid;
    if (!G) return null;
    var rows = G.entryRows(q), cols = G.entryCols(q);
    if (!rows.length || !cols.length) return null;
    var keys = [];
    rows.forEach(function (r, ri) {
      cols.forEach(function (c, ci) { keys.push(ri + ':' + ci); });
    });
    if (S.calcCell != null && keys.indexOf(S.calcCell) !== -1) return S.calcCell;
    return keys[0];
  }

  /* Everything on a task that "Use this value" could fill, IN THE ORDER THE
     READER MEETS IT — typed boxes and, since a task can now carry an entry
     grid, that grid's cells too. Two stores, so a target says which it is:
     `{part: i}` or `{cell: "ri:ci"}`. */
  function taskTargets(q) {
    var G = root.AATGrid, out = [];
    ((q && q.parts) || []).forEach(function (p, i) {
      if (p.type === 'choice') return;
      if (p.type === 'grid') {
        if (!G) return;
        gridCells(p).forEach(function (k) { out.push({ cell: k }); });
        return;
      }
      out.push({ part: i });
    });
    return out;
  }

  function taskTarget(q) {
    var all = taskTargets(q), i;
    if (!all.length) return null;
    /* LAST TOUCHED WINS, across both stores, and it takes exactly one clear to
       make that true rather than two. A cell wins while `calcCell` is set;
       touching a typed box clears `calcCell`, so the only way it survives is
       that no box was touched after it. Clearing `calcPart` from the cell
       handler as well was written first and was dead: `calcCell` is read here
       before `calcPart`, so a stale part index can never be reached while a
       cell is current, and removing the line changed nothing any check could
       see. Untouched, the figure goes to the first thing on the task, which is
       where someone starting it is — the first CELL when the task opens with a
       grid, not the first typed box further down. */
    if (S.calcCell != null) {
      for (i = 0; i < all.length; i++) if (all[i].cell === S.calcCell) return all[i];
    }
    if (S.calcPart != null) {
      for (i = 0; i < all.length; i++) if (all[i].part === S.calcPart) return all[i];
    }
    return all[0];
  }

  /* The value goes into STATE, and the screen is repainted from it — rather
     than being written onto the input element and left there. The input's
     value is not the source of truth in this module; `numInput`, `tryInput`
     and `taskInputs` are, and grading reads those. Writing only the element
     would show the reader a figure that submitting would not see. */
  function calcUse() {
    var C = Calc();
    if (!C || C.errored) return;
    var v = C.display;
    if (S.screen === 'case') {
      caseCalcUse(v);
      S.calcOpen = false;
      return rerender();
    }
    if (S.screen === 'lesson' && S.phase === 'teach') {
      if (S.tryResult !== null) return;
      S.tryInput = v;
      S.calcOpen = false;
      return rerender();
    }
    var q = currentQuestions()[S.qIdx];
    if (!calcOffered(q)) return;
    if ((q.type || 'mcq') === 'task') {
      var t = taskTarget(q);
      if (t == null) return;
      if (t.cell != null) { S.egCells[t.cell] = v; S.calcCell = t.cell; S.calcPart = null; }
      else { S.taskInputs[t.part] = v; S.calcPart = t.part; S.calcCell = null; }
    } else if ((q.type || 'mcq') === 'entrygrid') {
      var k = entryTarget(q);
      if (k == null) return;
      S.egCells[k] = v;
      S.calcCell = k;
    } else {
      S.numInput = v;
    }
    /* CLOSE ON USE. The figure has gone into a box the sheet is covering, and
       leaving it open means the reader has to dismiss it to see whether the
       thing they asked for actually happened. */
    S.calcOpen = false;
    return rerender();
  }

  /* ── Written response ────────────────────────────────────────────────────
     WHY THIS TYPE EXISTS, AND FOR WHICH UNITS IT IS EXAM REHEARSAL.

     Read the specification's own test-specification tables before assuming.
     MATS is "partially computer/partially human marked" and so is Business
     Awareness; FAPS and TPFB are "computer marked". So for MATS this shape is
     the assessment — criteria like 4.3.3 ("report on remedial action to address
     adverse variances") and 6.1.4 ("interpret and report on CVP analysis") are
     asking a candidate to write, and examining them by multiple choice tests
     whether a reader can RECOGNISE a good answer, which is a different and
     easier thing than producing one.

     For FAPS and TPFB it is a study technique rather than a format they will
     meet, and the note under the box says exactly that rather than implying an
     exam shape that does not exist. It earns its place there anyway: writing an
     explanation out is the fastest way to discover that you cannot, and a
     reader who can only pick the right sentence from four has not been tested
     on whether they could have written it.

     HOW IT IS MARKED. The reader writes, then reveals the model answer, then
     ticks each rubric point they actually made. Seventy per cent of the marks
     is a pass, matching the assessment's own pass mark. The order is the whole
     design: revealing the model first turns the task into a reading exercise,
     so the reveal is gated on having written something.

     WHY IT IS HONEST ANYWAY. Self-marking is generous and everybody knows it.
     What it is not is useless: the rubric names the points an examiner looks
     for, and reading your own answer against them is the feedback. The screen
     says the mark is self-assessed rather than pretending otherwise. */

  /* Is this unit's assessment partly marked by a person? Read from the syllabus
     rather than listed here, so a unit whose marking type changes says so on
     the screen without anybody remembering to update a second list. */
  function humanMarked(unitKey) {
    var u = unitMeta(unitKey || activeUnit());
    return !!(u && u.assessment && /human/i.test(u.assessment.marking || ''));
  }

  /* What a question is worth. Written tasks carry a rubric whose points sum to
     the marks; everything else is one mark, which is all the score in this
     module has ever counted. */
  function qMarks(q) {
    if (!q) return 1;
    if (Array.isArray(q.rubric) && q.rubric.length) {
      var t = q.rubric.reduce(function (s2, r) { return s2 + (Number(r.marks) || 0); }, 0);
      if (t > 0) return t;
    }
    return (typeof q.marks === 'number' && q.marks > 0) ? q.marks : 1;
  }

  function wrWords(text) {
    var t = String(text == null ? '' : text).trim();
    return t ? t.split(/\s+/).length : 0;
  }

  /* Enough to have tried. The authored minimum is a target for a full answer;
     the gate on revealing the model is deliberately lower, because the point is
     to stop the reader reading the answer cold rather than to police length. */
  function wrEnough(q) {
    return wrWords(S.wrText) >= Math.min(20, q.minWords || 20);
  }

  function wrAwarded(q) {
    return (q.rubric || []).reduce(function (s2, r, i) {
      return s2 + (S.wrTicks[i] ? (Number(r.marks) || 0) : 0);
    }, 0);
  }

  function writtenHtml(q) {
    var marks = qMarks(q);
    var h = '<div class="a3-wr">';
    if (q.setup) {
      h += '<div class="a3-wr-setup"><span class="a3-wr-req">The situation</span>' +
        md(q.setup) + '</div>';
    }

    if (!S.wrShown) {
      var words = wrWords(S.wrText);
      var min = q.minWords || 0;
      h += '<label class="a3-wr-label" for="a3-wr-in">Your answer &middot; ' + marks + ' mark' +
        (marks === 1 ? '' : 's') + (min ? ' &middot; aim for at least ' + min + ' words' : '') + '</label>' +
        '<textarea id="a3-wr-in" class="a3-wr-in" data-a3="wrinput" rows="10" spellcheck="true" ' +
        'placeholder="Write your answer here\u2026">' + esc(S.wrText) + '</textarea>' +
        '<div class="a3-wr-count' + (min && words < min ? ' is-short' : '') + '">' +
        words + ' word' + (words === 1 ? '' : 's') + (min ? ' &middot; minimum ' + min : '') + '</div>' +
        '<p class="a3-wr-note">' +
        (humanMarked(q.unitKey)
          ? 'This unit is partly marked by a person, and this is the shape that half takes. '
          : 'This unit is computer marked, so you will not be asked to write in the assessment. ' +
            'You are asked to here because writing an explanation out is the fastest way to find ' +
            'out whether you can. ') +
        'Write your answer first, then mark it yourself against the rubric.</p>';
      return h + '</div>';
    }

    var graded = S.answered !== null;
    h += '<div class="a3-wr-cmp">' +
      '<div class="a3-wr-side"><div class="a3-wr-h">What you wrote</div>' +
        '<div class="a3-wr-body">' + (esc(S.wrText) || '<em>Nothing</em>') + '</div></div>' +
      '<div class="a3-wr-side is-model"><div class="a3-wr-h">A model answer</div>' +
        '<div class="a3-wr-body">' + esc(q.modelAnswer || '') + '</div></div>' +
      '</div>';
    h += '<div class="a3-wr-rub">' +
      '<div class="a3-wr-rh">Mark your own answer &mdash; tick every point you actually made</div>' +
      (q.rubric || []).map(function (r, i) {
        return '<label class="a3-wr-row' + (S.wrTicks[i] ? ' on' : '') + '">' +
          '<input type="checkbox" class="a3-wr-box" data-a3="wrtick" data-i="' + i + '"' +
          (S.wrTicks[i] ? ' checked' : '') + (graded ? ' disabled' : '') + '>' +
          '<span class="a3-wr-pt">' + md(r.point) + '</span>' +
          '<span class="a3-wr-mk">' + r.marks + '</span></label>';
      }).join('') +
      '<div class="a3-wr-tot">Self-assessed <strong>' + wrAwarded(q) + ' / ' + marks + '</strong>' +
      ' &middot; ' + Math.ceil(marks * 0.7) + ' to pass</div>' +
      '</div>';
    return h + '</div>';
  }

  /* ── "I know this" ────────────────────────────────────────────────────────
     OFFERED AFTER THE ANSWER, NEVER BEFORE IT. Shown alongside the question it
     would be a way of skipping something hard; shown alongside the explanation
     it is a judgement the reader has just earned the right to make, because
     they have seen whether they were right.

     PRACTICE RUNS ONLY. Not in a mock, where nothing is graded until the paper
     is over and there is nothing to judge yet — and where the questions are
     drawn from the full bank anyway. Not in a review, which walks a finished
     paper and has its own navigation. Not inside a lesson: a lesson's check
     questions are part of reading it, there is no pool to take them out of,
     and the lesson still has to be finished either way. A lesson question that
     later surfaces through the backlog IS served in a practice run, and can be
     retired there like any other. */
  function retireOffered(q) {
    return !!(q && q.id) && S.mode === 'practice' && S.answered !== null && !isReview();
  }
  function retireBtn(q) {
    var on = retired(S.practiceUnit || activeUnit(), q.id);
    return '<button class="a3-retire' + (on ? ' is-on' : '') + '" data-a3="retire"' +
      ' aria-pressed="' + (on ? 'true' : 'false') + '"' +
      ' title="' + (on ? 'Put this back into practice' : 'Stop showing me this question') + '">' +
      '<span class="a3-retire-i" aria-hidden="true">' + (on ? '\u21ba' : '\u2713') + '</span>' +
      '<span class="a3-retire-l">' + (on ? 'Bring back' : 'I know this') + '</span>' +
      '</button>';
  }

  function questionHtml(q, n) {
    if (!q) return '';
    var t = q.type || 'mcq';
    /* No counter here. The bar above the card carries "Question 3 of 10" now,
       and printing it twice on one screen was the clearest remaining example of
       the module telling the reader the same thing in two places. */
    /* EVERY TYPE GETS THIS HEADING, the written task included, and it is not a
       cosmetic decision. `<h2 class="a3-q">` is how four harnesses answer both
       "is a question on screen" and "WHICH question is on screen" — the mistakes
       backlog, the mock, the weighting sweep and the exit guard all read the
       stem out of it. A type that renders no stem is a type those checks step
       straight past, reporting a short run as a finished one. So the written
       task's requirement is its stem, printed here like any other, and its
       scenario sits below it inside the block. */
    var h = '<h2 class="a3-q">' + md(q.q) + '</h2>';

    /* THE CALIBRATION ASK COMES FIRST, above every answer control, because it
       is the one thing on this screen that has to be answered before the
       question is: a control that must precede the answer and sits after it is
       one the reader meets once they have already decided, and the nudge that
       fires when they submit without it then appears below the button they
       just pressed. The ordinary run's lone toggle is the opposite case — an
       optional aside about an answer already being given — so it stays below,
       where it cannot come between the question and the way to answer it. */
    if (S.answered === null && !isMock() && confOffered(q) && isCalib()) h += confHtml();

    if (t === 'mcq' && optionsHidden(q)) {
      /* THE OPTIONS ARE NOT IN THE PAGE. Not blurred, not `visibility: hidden`,
         not behind a `display: none` — absent. Hidden text is still text: it
         can be selected, it is read out by a screen reader, and a retrieval
         exercise a reader can defeat by looking harder is not one. This is also
         why the shuffle below has not run yet: the order is decided when the
         options are asked for, so there is nothing to leak in the meantime. */
      h += '<div class="a3-cover">' +
        '<p class="a3-cover-m">Work out your answer first. The options come next.</p>' +
        '<button class="a3-btn a3-btn-primary a3-wide a3-cover-go" data-a3="reveal">' +
        'I have my answer</button></div>';
    } else if (t === 'mcq') {
      if (!S._order) S._order = shuffle(q.opts.map(function (_, i) { return i; }));
      h += '<div class="a3-opts">' + S._order.map(function (oi, di) {
        var cls = '';
        if (S.answered !== null) {
          if (oi === q.ans) cls = ' is-right';
          else if (oi === S.picked) cls = ' is-wrong';
        } else if (oi === S.picked) {
          /* CHOSEN, NOT YET MARKED. Only a mock is ever in this state —
             everywhere else choosing IS answering, so an option went straight
             to is-right or is-wrong and this was the one state the control
             never needed. Under exam conditions nothing is graded until the
             paper is over, so without it a reader tapped an option and the
             screen did not move: the pick was recorded and there was simply
             nothing to see. It was reported as the tap not working — "you have
             to long-press rather than tap" — which is what a control that
             accepts input and shows none looks like from the outside.

             Every other question type already had it: the true/false, gap-fill
             and task pills all carry `on` from their own pick, independently
             of whether anything has been graded. */
          cls = ' on';
        }
        return '<button class="a3-opt' + cls + '" data-a3="ans" data-i="' + oi + '"' +
          (S.answered !== null ? ' disabled' : '') + '>' +
          '<span class="a3-opt-k">' + String.fromCharCode(65 + di) + '</span>' +
          '<span>' + md(q.opts[oi]) + '</span></button>';
      }).join('') + '</div>';
    } else if (t === 'truefalse') {
      if (!S._order) S._order = shuffle(q.statements.map(function (_, i) { return i; }));
      h += '<div class="a3-tf">' + S._order.map(function (si) {
        var st = q.statements[si];
        var picked = S.tfPicks[si];
        var right = S.answered !== null && picked === st.answer;
        return '<div class="a3-tf-row' + (S.answered !== null ? (right ? ' is-right' : ' is-wrong') : '') + '">' +
          '<span class="a3-tf-t">' + md(st.text) + '</span>' +
          '<span class="a3-tf-b">' +
            ['true', 'false'].map(function (v) {
              var on = picked === (v === 'true');
              /* ONCE GRADED, THE KEY IS MARKED — the same way gap-fill and the
                 task pills mark theirs, and the way multiple choice does. True
                 or false was the one type that never showed the right answer:
                 the ROW went red, saying only that the reader had this
                 statement the wrong way round, and left them to work out which
                 way round it should have been. That is survivable when the
                 verdict arrives one question at a time; on a review of a whole
                 paper, where the question is "what should I have put", it is
                 the answer being withheld. */
              var cls = on ? ' on' : '';
              if (S.answered !== null) {
                if ((v === 'true') === st.answer) cls = ' is-right';
                else if (on) cls = ' is-wrong';
                else cls = '';
              }
              return '<button class="a3-pill' + cls + '" data-a3="tf" data-s="' + si + '" data-v="' + v + '"' +
                (S.answered !== null ? ' disabled' : '') + '>' + (v === 'true' ? 'True' : 'False') + '</button>';
            }).join('') +
          '</span></div>';
      }).join('') + '</div>';
      if (S.answered === null && !isMock()) h += '<button class="a3-btn a3-btn-primary a3-wide" data-a3="tfsubmit">Submit</button>';
    } else if (t === 'numeric') {
      if (S.answered === null) {
        h += '<div class="a3-try-row' + (isMock() ? ' a3-try-row-mock' : '') + '">' +
          '<input class="a3-input" inputmode="decimal" data-a3="numinput" value="' + esc(S.numInput) + '" placeholder="' + esc(q.unit || '') + '" aria-label="Your answer">' +
          (isMock() ? '' : '<button class="a3-btn a3-btn-primary" data-a3="numsubmit"' +
            (num(S.numInput) === null ? ' disabled' : '') + '>Check</button>') + '</div>';
      } else {
        h += '<div class="a3-try-verdict ' + (S.answered ? 'is-right' : 'is-wrong') + '">' +
          (S.answered ? 'Correct' : 'The answer is ' + esc((q.unit === '£' ? '£' : '') + q.answer)) + '</div>';
      }
    } else if (t === 'picklist' || t === 'entrygrid') {
      /* Both tables come from question-grid.js, themed with this module's
         prefix. The submit button and the verdict stay here, because when a
         question is submittable and what a wrong answer says are this player's
         business and differ between the three. */
      var G = root.AATGrid;
      if (G) {
        h += t === 'picklist'
          ? G.picklistHtml(shownPicklist(q), { prefix: 'a3', attr: 'data-a3', picks: S.plPicks, showAnswers: S.answered !== null })
          : G.entryHtml(q, { prefix: 'a3', attr: 'data-a3', cells: S.egCells, showAnswers: S.answered !== null });
      }
      if (S.answered === null && !isMock()) {
        h += '<button class="a3-btn a3-btn-primary a3-wide" data-a3="' +
          (t === 'picklist' ? 'plsubmit' : 'egsubmit') + '">Submit</button>';
      } else if (S.answered !== null) {
        h += '<div class="a3-try-verdict ' + (S.answered ? 'is-right' : 'is-wrong') + '">' +
          (S.answered ? 'Correct' : 'Not quite — the right entries are shown above') + '</div>';
      }
    } else if (t === 'gapfill') {
      /* SHUFFLED, like the multiple-choice options and the true/false rows.
         Gap-fill was the one question type rendered in authored order, and the
         authored order had the right answer first in 38 of 40 gaps — so
         "always pick the leftmost pill" scored 95% across the whole module
         without reading a word of the question. Nothing measured it, because
         the cue checks were written for MCQ keys and true/false balance.
         Shuffling makes the position carry no information at all, which is a
         better fix than rebalancing data that would drift back. */
      if (!S._gapOrder) {
        S._gapOrder = (q.gaps || []).map(function (g) {
          return shuffle((g.options || []).map(function (_, i) { return i; }));
        });
      }
      var parts = q.template.split(/(\{\d+\})/);
      h += '<div class="a3-gap">' + parts.map(function (p) {
        var m = /^\{(\d+)\}$/.exec(p);
        if (!m) return esc(p);
        var gi = +m[1], g = q.gaps[gi], sel = S.gapPicks[gi];
        var order = S._gapOrder[gi] || g.options.map(function (_, i) { return i; });
        return '<span class="a3-gapsel">' + order.map(function (oi) {
          var on = sel === oi;
          var cls = on ? ' on' : '';
          if (S.answered !== null && oi === g.answer) cls = ' is-right';
          else if (S.answered !== null && on) cls = ' is-wrong';
          return '<button class="a3-pill' + cls + '" data-a3="gap" data-g="' + gi + '" data-o="' + oi + '"' +
            (S.answered !== null ? ' disabled' : '') + '>' + esc(g.options[oi]) + '</button>';
        }).join('') + '</span>';
      }).join('') + '</div>';
      if (S.answered === null && !isMock()) h += '<button class="a3-btn a3-btn-primary a3-wide" data-a3="gapsubmit">Submit</button>';
    } else if (t === 'task') {
      h += taskHtml(q);
    } else if (t === 'written') {
      h += writtenHtml(q);
      if (S.answered === null && !isMock()) {
        if (!S.wrShown) {
          var ready = wrEnough(q);
          h += '<button class="a3-btn a3-btn-primary a3-wide" data-a3="wrshow"' +
            (ready ? '' : ' disabled') + '>' +
            (ready ? 'Reveal the model answer' : 'Write an answer first') + '</button>';
        } else {
          h += '<button class="a3-btn a3-btn-primary a3-wide" data-a3="wrmark">Record ' +
            wrAwarded(q) + ' / ' + qMarks(q) + '</button>';
        }
      }
    }



    /* NOTHING IS REVEALED IN A MOCK, and it falls out rather than being
       arranged: the block below is gated on the question having been graded,
       and under exam conditions grading does not happen until the reader has
       already moved on. There is no branch here that could be forgotten. */
    if (isMock()) {
      /* Back, flag and forward. Forward on the last question is the way to the
         submit summary, so the paper can never end without one. */
      var fl = !!S.mockFlags[S.qIdx];
      h += '<div class="a3-mocknav">' +
        '<button class="a3-btn a3-btn-ghost" type="button" data-a3="mockprev"' + (S.qIdx <= 0 ? ' disabled' : '') + '>← Previous</button>' +
        '<button class="a3-btn a3-btn-ghost a3-mockflag' + (fl ? ' is-on' : '') + '" type="button" data-a3="mockflag"' +
          ' aria-pressed="' + fl + '">' + (fl ? '⚑ Flagged' : '⚐ Flag') + '</button>' +
        '<button class="a3-btn a3-btn-primary" type="button" data-a3="mocknext">' +
          (S.qIdx === n - 1 ? 'Review and submit' : 'Next →') + '</button>' +
        '</div>';
    } else if (S.answered === null && confOffered(q) && !isCalib()) {
      h += confHtml();
    } else if (S.answered !== null) {
      /* ABOVE THE EXPLANATION, AND IT DOES NOT REPLACE IT. The two answer
         different questions: this says what the reader's own answer WAS, and
         `exp` says why the right one is right. A reader who has just got it
         wrong reads the first line on the screen, so the diagnosis goes there;
         the explanation they need next stays underneath, unchanged. */
      var mis = miscOf(q);
      if (mis) {
        h += '<div class="a3-mis"><p class="a3-mis-t">' + esc(mis.label) + '</p>' +
          '<p class="a3-mis-e">' + md(mis.explain) + '</p></div>';
      }
      h += '<div class="a3-exp-box"><div class="a3-exp-l">Why</div><p class="a3-exp">' + md(q.exp || '') + '</p></div>';
      /* A review is the same graded screen with somewhere else to go: it moves
         through a finished paper rather than through a run, so it brings its
         own navigation and must not offer this one. */
      if (!isReview()) {
        var adv = '<button class="a3-btn a3-btn-primary a3-wide" data-a3="nextq">' +
          (S.qIdx === n - 1 ? 'Finish' : 'Next question') + '</button>';
        h += retireOffered(q)
          ? '<div class="a3-qfoot">' + adv + retireBtn(q) + '</div>'
          : adv;
      }
    }
    return h;
  }

  /* ── Saying how sure you are, before you find out ─────────────────────────
     One row, above the answer controls, and it reads two ways depending on the
     run.

     ORDINARY RUN: a single "Guessing" toggle, off, costing a confident reader
     nothing. The label is the honest one — it says what tapping it MEANS, not
     what it measures — and `aria-pressed` carries the state rather than colour,
     so it survives greyscale and a screen reader alike.

     CALIBRATION RUN: three buttons, one of which must be chosen before the
     question can be answered. The answer controls stay on screen but the
     submits refuse, which is the same guard every other type already keeps in
     its handler rather than only on its button — a disabled button is a hint to
     a person and no obstacle to a stale repaint.

     WHERE EACH ONE SITS follows from that difference. The calibration ask goes
     above the answer controls, because it has to be answered first. The lone
     toggle goes below them and hard left, small: right-aligned it landed
     directly underneath the primary button on a narrow screen, the same width
     and the same rounded shape, which is what a second submit looks like. It
     is a note about the answer, not one of the ways to give one, so it is
     quieter and smaller than anything that is. */
  var CONF_LABEL = { sure: 'Sure', think: 'Fairly sure', guess: 'Guessing' };
  function confHtml() {
    if (isCalib()) {
      return '<div class="a3-conf a3-conf-ask' + (S.confNudge ? ' is-nudge' : '') + '"' +
        ' role="group" aria-label="How sure are you?">' +
        '<span class="a3-conf-k">' + (S.confNudge ? 'Say how sure first' : 'How sure are you?') + '</span>' +
        ['sure', 'think', 'guess'].map(function (k) {
          return '<button type="button" class="a3-conf-b" data-a3="conf" data-c="' + k + '"' +
            ' aria-pressed="' + (S.qConf === k ? 'true' : 'false') + '">' + CONF_LABEL[k] + '</button>';
        }).join('') + '</div>';
    }
    return '<div class="a3-conf a3-conf-lone">' +
      '<button type="button" class="a3-conf-b a3-conf-one" data-a3="conf" data-c="guess"' +
      ' aria-pressed="' + (S.qConf === 'guess' ? 'true' : 'false') + '">' +
      '<span class="a3-conf-tick" aria-hidden="true"></span>Guessing</button></div>';
  }
  /* What a question is banked at. An untouched toggle in an ordinary run means
     the reader was sure enough not to say otherwise — which is the whole design:
     the dangerous state is recorded by inaction, because that is how it happens.
     A calibration run never reaches here without a choice, and everywhere the
     control is not offered at all banks nothing. */
  function confOf(q) {
    if (!confOffered(q)) return null;
    return S.qConf || 'sure';
  }

  /* ── Multi-part task ───────────────────────────────────────────────────────
     The exam's spine, and the one shape this module did not have.

     Every other question type hands the reader exactly the figures it wants
     operated on, already classified, in the order they are needed. A task hands
     over a table that includes rows which do NOT belong in the answer, and asks
     for several figures derived from it — with the table still on screen while
     they work. Selecting and classifying the rows is the assessed skill; the
     arithmetic is the easy half, and it was the only half being practised.

     ALL PARTS OR NOTHING, WITH PER-PART FEEDBACK. `score` is a count of
     questions and the progress store keeps (attempted, correct) pairs that
     merge across devices by MAX, so fractional credit has nowhere to live. It
     is also the honest reading: a VAT return with one box wrong is a wrong VAT
     return. What the reader needs is to see WHICH box — that is what the
     per-part verdicts are for, and they are shown whether or not the whole
     task was right.

     WHY A FAILED SUBMIT REPAINTS. The other multi-answer types return silently
     when something is unanswered, which is survivable across three true/false
     rows and confusing across six boxes. Typing does not repaint — that would
     take the caret out of the field mid-number — so a live counter is not
     available; instead the attempt itself marks every blank part. */
  /* A cell that is an amount: digits to two decimal places, with or without
     grouping and with or without the brackets that mark a credit. Deliberately
     narrower than "contains a digit", which would catch "12 Jan" and align a
     whole column of dates to the right. */
  var MONEY_CELL = /^\(?£?\s?\d[\d,]*\.\d{2}\)?$/;

  function taskHtml(q) {
    var parts = q.parts || [];
    var graded = S.answered !== null;

    if (!S._taskOrder) {
      S._taskOrder = parts.map(function (p) {
        return p.type === 'choice'
          ? shuffle((p.options || []).map(function (_, i) { return i; }))
          : null;
      });
    }

    var h = '';
    if (q.brief) h += '<p class="a3-p a3-task-brief">' + md(q.brief) + '</p>';

    (q.datasets || []).forEach(function (d) {
      h += '<div class="a3-dataset">';
      if (d.title) h += '<div class="a3-dataset-t">' + md(d.title) + '</div>';
      /* Which columns hold money, worked out from the rows rather than declared
         in the data. A task's whole job is to be read across and added up, and
         amounts that wrap mid-figure or sit ragged against a left edge are
         harder to total than they need to be. Deriving it means a new dataset
         gets the alignment without anyone remembering to ask for it. */
      var rows = d.rows || [];
      var numCol = (d.headers || rows[0] || []).map(function (_, ci) {
        var vals = rows.map(function (r) { return String(r[ci] == null ? '' : r[ci]); })
                       .filter(function (v) { return v !== ''; });
        return vals.length > 0 && vals.every(function (v) { return MONEY_CELL.test(v); });
      });
      var cell = function (tag, x, ci) {
        return '<' + tag + (numCol[ci] ? ' class="a3-num"' : '') + '>' + md(x) + '</' + tag + '>';
      };
      h += '<div class="a3-tablewrap"><table class="a3-table">';
      if (d.headers) {
        h += '<thead><tr>' + d.headers.map(function (x, ci) {
          return cell('th', x, ci);
        }).join('') + '</tr></thead>';
      }
      h += '<tbody>' + rows.map(function (r) {
        return '<tr>' + r.map(function (x, ci) { return cell('td', x, ci); }).join('') + '</tr>';
      }).join('') + '</tbody></table></div>';
      if (d.note) h += '<div class="a3-dataset-note">' + md(d.note) + '</div>';
      h += '</div>';
    });

    h += '<div class="a3-parts">';
    parts.forEach(function (p, pi) {
      var done = partAnswered(p, pi);
      var right = graded && S.taskResults ? S.taskResults[pi] : false;
      var cls = graded ? (right ? ' is-right' : ' is-wrong')
                       : (S.taskNudge && !done ? ' is-missing' : '');
      h += '<div class="a3-part' + cls + '">' +
        '<div class="a3-part-l">' + md(p.label) + '</div>';

      if (p.type === 'choice') {
        var order = S._taskOrder[pi] || (p.options || []).map(function (_, i) { return i; });
        h += '<div class="a3-part-opts">' + order.map(function (oi) {
          var on = S.taskPicks[pi] === oi;
          var c = on ? ' on' : '';
          if (graded && oi === p.answer) c = ' is-right';
          else if (graded && on) c = ' is-wrong';
          return '<button class="a3-pill' + c + '" data-a3="taskpick" data-p="' + pi + '" data-o="' + oi + '"' +
            (graded ? ' disabled' : '') + '>' + esc(p.options[oi]) + '</button>';
        }).join('') + '</div>';
      } else if (p.type === 'grid') {
        /* THE SAME RENDERER THE STANDALONE ENTRY GRIDS USE, handed the part
           itself: a grid part carries `entrygrid`, which is exactly what
           entryHtml reads. A second copy of that table living here would be a
           second place for the blank-versus-zero rule and the review colouring
           to drift from the grading, which is the whole reason question-grid.js
           exists.

           The cells live in `S.egCells`, shared with the standalone type. A
           question is a task or an entry grid and never both, and resetQState
           clears the store between questions, so the two cannot collide — and
           check-aat3-task.js §7 holds a task to ONE grid part, because two
           would key their cells identically and silently share them. */
        h += root.AATGrid ? root.AATGrid.entryHtml(p, {
          prefix: 'a3', attr: 'data-a3', cells: S.egCells, showAnswers: graded,
        }) : '';
      } else {
        h += '<div class="a3-part-in">' +
          '<input class="a3-input" inputmode="decimal" data-a3="taskinput" data-p="' + pi + '"' +
          ' value="' + esc(S.taskInputs[pi] == null ? '' : S.taskInputs[pi]) + '"' +
          ' placeholder="' + esc(p.unit || '') + '"' +
          ' aria-label="' + esc(p.label) + '"' + (graded ? ' disabled' : '') + '></div>';
      }

      if (graded) {
        /* A grid has no one answer to print. Every cell the reader got wrong
           is already showing its own keyed figure in the table above, so the
           verdict points at that rather than repeating twelve numbers on one
           line where none of them line up with the row they belong to. */
        h += '<div class="a3-part-v">' +
          (right ? 'Correct'
                 : p.type === 'grid' ? 'Answer — the right figure is shown against each row you missed'
                 : 'Answer — ' + esc(partAnswerText(p))) + '</div>';
        if (p.exp) h += '<p class="a3-part-exp">' + md(p.exp) + '</p>';
      }
      h += '</div>';
    });
    h += '</div>';

    /* Under exam conditions there is no submit and no nudge: a reader may leave
       a box blank and move on, exactly as they may in the assessment, and a
       blank marks as wrong when the paper is graded at the end. */
    if (!graded && !isMock()) {
      var missing = parts.filter(function (p, pi) { return !partAnswered(p, pi); }).length;
      if (S.taskNudge && missing) {
        h += '<div class="a3-part-status">' + missing + ' of ' + parts.length +
          (missing === 1 ? ' answer is still blank' : ' answers are still blank') + '</div>';
      }
      h += '<button class="a3-btn a3-btn-primary a3-wide" data-a3="tasksubmit">Submit all ' +
        parts.length + '</button>';
    }
    return h;
  }

  /* Every cell of a grid part that the reader is asked for, as "ri:ci" keys.
     Given cells are printed rather than asked, so they are not the reader's to
     fill and do not count towards a blank part. */
  function gridCells(p) {
    var G = root.AATGrid, out = [];
    if (!G) return out;
    var cols = G.entryCols(p);
    G.entryRows(p).forEach(function (r, ri) {
      cols.forEach(function (c, ci) { if (!G.isGiven(r, ci)) out.push(ri + ':' + ci); });
    });
    return out;
  }

  function partAnswered(p, pi) {
    if (p.type === 'choice') return S.taskPicks[pi] !== undefined;
    /* A GRID IS ANSWERED WHEN EVERY CELL OF IT IS. A running total with a hole
       in it is not a partly-given answer, it is an abandoned one — and the
       blank-part nudge exists to say "you have not finished", which a half-full
       table is exactly a case of. */
    if (p.type === 'grid') {
      var G = root.AATGrid;
      if (!G) return false;
      var cells = gridCells(p);
      return cells.length > 0 && cells.every(function (k) {
        return G.amount(S.egCells[k]) !== null;
      });
    }
    return num(S.taskInputs[pi]) !== null;
  }
  /* Money is printed the way the dataset prints it — grouped, to the penny —
     rather than as the bare number the answer is keyed to. A reader told the
     answer was "£5570" has to translate it back to the "£5,570.00" in the day
     book to see where it came from, and the whole point of the verdict is that
     they can trace it. Typing either form is accepted: num() strips both the
     symbol and the commas before comparing. */
  function partAnswerText(p) {
    if (p.type === 'choice') return (p.options || [])[p.answer];
    if (p.unit === '£') {
      return '£' + Number(p.answer).toLocaleString('en-GB', {
        minimumFractionDigits: 2, maximumFractionDigits: 2,
      });
    }
    return String(p.answer) + (p.unit ? ' ' + p.unit : '');
  }
  function partCorrect(p, pi) {
    if (p.type === 'choice') return S.taskPicks[pi] === p.answer;
    /* Graded by the shared grader, all-or-nothing, and worth the one mark every
       other part is worth. A twelve-cell running total marked per cell would be
       worth twelve marks and would swamp a paper that is exactly eighty; marked
       as one, it costs what any other wrong working costs. The reader still
       sees which cell went wrong — the table says so, cell by cell. */
    if (p.type === 'grid') {
      return !!(root.AATGrid && root.AATGrid.gradeEntry(p, S.egCells).right);
    }
    var g = num(S.taskInputs[pi]);
    return g !== null && Math.abs(g - p.answer) < 0.005;
  }

  /* ── Done screen ─────────────────────────────────────────────────────────── */
  /* The mock's report: how every outcome went, against the share of the paper
     it is worth.

     A percentage on its own is the least useful thing a mock can tell you. What
     a reader needs before sitting the real one is which outcome cost them the
     marks — and weighted, because eight wrong out of eight in a 10% outcome is
     a smaller problem than four wrong out of eight in a 30% one, and the raw
     counts say the opposite. */
  function mockReport() {
    var by = {};
    (S.mockResults || []).forEach(function (r) {
      var k = String(r.lo);
      if (!by[k]) by[k] = { asked: 0, right: 0 };
      by[k].asked++;
      if (r.correct) by[k].right++;
    });
    var os = outcomes(S.practiceUnit || activeUnit());
    var rows = os.filter(function (o) { return by[String(o.n)]; }).map(function (o) {
      var b = by[String(o.n)];
      return {
        n: o.n, title: o.title, weighting: o.weighting,
        asked: b.asked, right: b.right,
        pct: Math.round((b.right / b.asked) * 100),
      };
    });
    if (!rows.length) return '';

    /* Worst first, and worst means most of the paper at stake, not the lowest
       percentage: the outcome to go back to is the one where the marks are. */
    var ranked = rows.slice().sort(function (a, b) {
      return ((100 - b.pct) * b.weighting) - ((100 - a.pct) * a.weighting) || a.n - b.n;
    });
    var focus = ranked[0] && ranked[0].pct < 100 ? ranked[0] : null;

    var h = '<div class="a3-mockreport">' +
      '<div class="a3-mockreport-h">How the paper went, outcome by outcome</div>' +
      '<div class="a3-tablewrap"><table class="a3-table"><thead><tr>' +
      '<th>Outcome</th><th class="a3-num">Weight</th><th class="a3-num">Right</th><th class="a3-num">Score</th>' +
      '</tr></thead><tbody>' +
      rows.map(function (r) {
        return '<tr class="' + (r.pct >= 70 ? 'is-ok' : 'is-low') + '">' +
          '<td>' + r.n + ' · ' + esc(r.title) + '</td>' +
          '<td class="a3-num">' + r.weighting + '%</td>' +
          '<td class="a3-num">' + r.right + ' / ' + r.asked + '</td>' +
          '<td class="a3-num">' + r.pct + '%</td></tr>';
      }).join('') +
      '</tbody></table></div>';
    if (focus) {
      h += '<div class="a3-mockreport-f">Most marks at stake: <strong>Outcome ' + focus.n + ' · ' +
        esc(focus.title) + '</strong> — ' + focus.pct + '% right, and ' + focus.weighting +
        '% of the assessment.' +
        /* The diagnosis used to stop at naming the outcome; the obvious next
           step is a tap, not a hunt back through the practice screen. */
        '<button class="a3-btn a3-btn-primary a3-mockreport-go" data-a3="startpractice" data-lo="' +
          focus.n + '">Practise Outcome ' + focus.n + '</button></div>';
    }
    return h + '</div>';
  }

  /* ── Reviewing the paper just sat ──────────────────────────────────────────
     A mock tells you nothing while you sit it, which is the whole point, and
     then told you nothing afterwards either beyond a score and a table by
     outcome. "Which ones did I get wrong, and why" is the question a paper
     exists to answer, and answering it needs the answers themselves.

     WHAT IS KEPT, AND WHY IT IS MORE THAN A VERDICT. The report already knew
     each question was right or wrong. Replaying one needs what the reader
     actually PUT — and the order they saw it in, because options and pills are
     shuffled per question and "I picked B" means nothing against a different
     shuffle.

     RE-MARKED RATHER THAN REMEMBERED. The review restores the recorded answer
     and then runs it back through gradeAnswer(), the same function that marked
     the paper. So what the review shows cannot drift from what was scored:
     there is one marker, not two.

     IN MEMORY, NOT IN THE STORE. Progress merges between devices field by
     field — numbers by MAX, booleans by OR (see progress-backup.js) — and a
     sat paper is neither. Merging two devices' papers would splice one
     reader's answers into another's questions. The durable half of this
     already exists and merges correctly: every mock question goes through
     recordQuestion(), so the ones missed come back through the mistakes
     backlog on the practice screen. This is the post-mortem, and it lasts as
     long as the result screen it is opened from. */

  function copyMap(o) {
    var out = {};
    Object.keys(o || {}).forEach(function (k) { out[k] = o[k]; });
    return out;
  }

  /* Everything the reader put into the question on screen, and the order they
     saw it in. Taken at the moment they move on, which under exam conditions is
     the moment the answer becomes final. */
  function snapshotAnswer() {
    return {
      picked: S.picked,
      tf: copyMap(S.tfPicks),
      gaps: copyMap(S.gapPicks),
      num: S.numInput,
      taskIn: copyMap(S.taskInputs),
      taskPick: copyMap(S.taskPicks),
      pl: copyMap(S.plPicks),
      plOrder: S._plOrder,
      eg: copyMap(S.egCells),
      order: S._order, gapOrder: S._gapOrder, taskOrder: S._taskOrder,
    };
  }

  function restoreAnswer(a) {
    /* Cleared first, so a question the reader never reached shows as blank
       rather than wearing the previous one's answers. */
    resetQState();
    if (!a) return;
    S.picked = a.picked;
    S.tfPicks = copyMap(a.tf);
    S.gapPicks = copyMap(a.gaps);
    S.numInput = a.num || '';
    S.taskInputs = copyMap(a.taskIn);
    S.taskPicks = copyMap(a.taskPick);
    S.plPicks = copyMap(a.pl);
    S._plOrder = a.plOrder || null;
    S.egCells = copyMap(a.eg);
    S._order = a.order; S._gapOrder = a.gapOrder; S._taskOrder = a.taskOrder;
  }

  /* Did the reader put anything at all?

     A blank has to be named, and multiple choice is why. An unanswered question
     replays with the key marked correct and nothing marked wrong — which is
     exactly how a question answered CORRECTLY replays. Without this the two are
     indistinguishable, and the reader would read a run of blanks as a run of
     right answers. */
  function gaveAnswer(q, a) {
    if (!a) return false;
    var t = (q && q.type) || 'mcq';
    if (t === 'mcq') return a.picked !== null && a.picked !== undefined;
    if (t === 'truefalse') return Object.keys(a.tf || {}).length > 0;
    if (t === 'gapfill') return Object.keys(a.gaps || {}).length > 0;
    if (t === 'numeric') return num(a.num) !== null;
    if (t === 'task') {
      /* THE GRID CELLS COUNT TOO. A task can carry an entry grid, and a reader
         who completed the running total and ran out of clock before the parts
         below it has answered something — reporting that paper as "never
         reached" would throw away the only work they did on it. */
      return Object.keys(a.taskPick || {}).length > 0 ||
        Object.keys(a.taskIn || {}).some(function (k) { return num(a.taskIn[k]) !== null; }) ||
        Object.keys(a.eg || {}).some(function (k) { return num(a.eg[k]) !== null; });
    }
    if (t === 'picklist') return Object.keys(a.pl || {}).length > 0;
    /* A cell holding only spaces is not an answer. `num` returns null for it,
       which is the same test the grader applies, so a paper cannot report as
       attempted something the grading treats as blank. */
    if (t === 'entrygrid') {
      return Object.keys(a.eg || {}).some(function (k) { return num(a.eg[k]) !== null; });
    }
    /* NO BRANCH FOR `written`, deliberately. This function, snapshotAnswer and
       restoreAnswer are the mock-and-review path, and drawWeighted keeps
       written tasks out of a mock — so a written branch here is code no check
       can reach and none of them had one. Mutation testing said so: breaking it
       changed nothing observable.

       If written tasks are ever admitted to a mock, §7 of check-written.js goes
       red, and that is the moment to write these three branches AND the checks
       that hold them up. */
    return false;
  }

  function isReview() { return S.mode === 'review'; }

  /* One row of the paper. `res` runs out before `qs` on a paper the clock
     ended, so a question never reached has no record and is reported as such
     rather than as an answer nobody can account for. */
  function reviewRow(i) {
    var q = (S.practiceQs || [])[i];
    var r = (S.mockResults || [])[i] || null;
    return {
      i: i, q: q,
      /* "Reached" means OPENED now that a paper can be moved round freely:
         every question has a record once the paper is marked, and one never
         opened is told apart from one opened and left blank. */
      reached: !!r && r.visited !== false,
      correct: !!(r && r.correct),
      blank: !r || !gaveAnswer(q, r.given),
      given: r ? r.given : null,
      /* The banked mark for this question. Absent on a question the clock
         never reached, which is why the row reports "not reached" instead. */
      rec: r,
    };
  }
  function reviewRows() {
    return (S.practiceQs || []).map(function (_, i) { return reviewRow(i); });
  }
  /* The questions the arrows step through: the whole paper, or just what went
     wrong when the filter is on — so "next" from a wrong answer reaches the
     next wrong answer rather than the next question. */
  function reviewSeq() {
    return reviewRows()
      .filter(function (r) { return !S.reviewWrongOnly || !r.correct; })
      .map(function (r) { return r.i; });
  }

  function openReviewQ(i) {
    var row = reviewRow(i);
    if (!row.q) return;
    restoreAnswer(row.given);
    /* The same marker that scored the paper, run again on the same input. */
    S.answered = gradeAnswer(row.q);
    S.reviewIdx = i;
    S.reviewLast = i;
  }

  function renderReview() {
    var rows = reviewRows();
    var right = rows.filter(function (r) { return r.correct; }).length;
    var wrong = rows.length - right;
    var shown = rows.filter(function (r) { return !S.reviewWrongOnly || !r.correct; });

    var h = '<div class="a3-root' + fresh() + '">';
    h += ctxBar({
      back: 'reviewback',
      backLabel: 'Back to the result',
      title: 'Review the paper',
      meta: right + ' of ' + rows.length + ' right',
    });
    h += '<div class="a3-page">';

    /* Only offered when there is something to filter TO. On a clean sweep the
       toggle would lead to an empty screen, which is a worse way of saying
       "nothing went wrong" than not offering it. */
    if (wrong) {
      h += '<div class="a3-revfilter" role="group" aria-label="Which questions to show">' +
        '<button class="a3-revfilter-b' + (S.reviewWrongOnly ? '' : ' on') + '" data-a3="reviewall"' +
          ' aria-pressed="' + (!S.reviewWrongOnly) + '">All ' + rows.length + '</button>' +
        '<button class="a3-revfilter-b' + (S.reviewWrongOnly ? ' on' : '') + '" data-a3="reviewwrong"' +
          ' aria-pressed="' + (!!S.reviewWrongOnly) + '">Got wrong ' + wrong + '</button>' +
        '</div>';
    } else {
      h += '<div class="a3-revclean">Every question on this paper was right.</div>';
    }

    h += '<ol class="a3-revlist">';
    shown.forEach(function (r) {
      var g = (r.q && r.q.lo) ? 'Outcome ' + r.q.lo : '';
      var note = !r.reached ? 'not opened' : r.blank ? 'left blank' : '';
      if (r.rec && r.rec.flagged) note = (note ? note + ' · ' : '') + 'flagged';
      /* THE MARK, on anything worth more than one. Without it a six-row grid
         with one slip reads as a bare ✗ beside a missed multiple choice, and
         the reader cannot see that one of them cost a mark and the other cost
         five. Only shown where it says something: on a one-mark question the
         tick already carries it. */
      var rec = r.rec || {};
      if (typeof rec.max === 'number' && rec.max > 1) {
        note = (note ? note + ' · ' : '') + rec.awarded + '/' + rec.max + ' marks';
      }
      h += '<li><button class="a3-revrow ' + (r.correct ? 'is-right' : 'is-wrong') + '"' +
        ' data-a3="reviewq" data-i="' + r.i + '"' +
        ' aria-label="Question ' + (r.i + 1) + ', ' + (r.correct ? 'correct' : 'wrong') + '">' +
        '<span class="a3-revrow-n">' + (r.i + 1) + '</span>' +
        '<span class="a3-revrow-tx">' +
          '<span class="a3-revrow-q">' + esc(String((r.q && r.q.q) || '').replace(/\*\*/g, '')) + '</span>' +
          '<span class="a3-revrow-m">' + esc(g + (note ? (g ? ' · ' : '') + note : '')) + '</span>' +
        '</span>' +
        '<span class="a3-revrow-v" aria-hidden="true">' + (r.correct ? '✓' : '✗') + '</span>' +
        '</button></li>';
    });
    h += '</ol>';
    h += '<footer class="a3-foot">This review lasts as long as the result screen it was opened from. ' +
      'The questions you got wrong are kept, and come back on the practice screen.</footer>';
    return h + '</div></div>';
  }

  function renderReviewQ() {
    var row = reviewRow(S.reviewIdx);
    if (!row || !row.q) { S.reviewIdx = null; return renderReview(); }
    var seq = reviewSeq();
    var at = seq.indexOf(S.reviewIdx);
    var total = (S.practiceQs || []).length;

    var h = '<div class="a3-root a3-reading' + fresh() + '">';
    h += '<div class="a3-lessonbar">' +
      '<button class="a3-ctx-back" data-a3="reviewlist" aria-label="Back to the list of questions">' +
        '<span aria-hidden="true">←</span></button>' +
      '<div class="a3-lessonbar-tx">' +
        '<div class="a3-lessonbar-t">Question ' + (S.reviewIdx + 1) + ' of ' + total + '</div>' +
        /* Which sequence the arrows are moving through, said out loud. With
           the filter on, Next skips the right answers — and a bar that only
           said "Question 1 of 24" made that look like questions going
           missing. */
        '<div class="a3-lessonbar-m">' +
          (S.reviewWrongOnly
            ? 'Wrong answer ' + (at + 1) + ' of ' + seq.length
            : 'Reviewing the paper') +
          (row.q.lo ? ' · Outcome ' + row.q.lo : '') + '</div>' +
      '</div>' +
      '<div class="a3-revverdict ' + (row.correct ? 'is-right' : 'is-wrong') + '">' +
        (row.correct ? '✓' : '✗') + '</div>' +
      '</div>';

    h += '<article class="a3-sheet' + fresh() + '">';
    if (row.blank) {
      h += '<div class="a3-revblank">' +
        (row.reached
          ? 'You left this one blank, so it was marked wrong.'
          : S.mockOver
            ? 'The clock ran out before you opened this one, so it was marked wrong.'
            : 'You submitted without opening this one, so it was marked wrong.') +
        ' The right answer is shown below.</div>';
    }
    h += questionHtml(row.q, total);

    h += '<div class="a3-revnav">' +
      '<button class="a3-btn a3-btn-ghost" data-a3="reviewprev"' + (at <= 0 ? ' disabled' : '') + '>← Previous</button>' +
      '<button class="a3-btn a3-btn-ghost" data-a3="reviewlist">All questions</button>' +
      '<button class="a3-btn a3-btn-primary" data-a3="reviewnext"' +
        (at < 0 || at >= seq.length - 1 ? ' disabled' : '') + '>Next →</button>' +
      '</div>';
    return h + '</article></div>';
  }

  function renderDone() {
    var isM = S.mode === 'mock';
    var isP = S.mode === 'practice' || isM;
    var checks = currentQuestions();
    /* A MOCK IS SCORED IN MARKS; everything else is scored in questions.
       The denominator is the whole paper, not the part that was reached — a
       run the clock ended is marked out of what it was set, exactly as it
       would be on the day. */
    var mockTotal = isM ? paperMarks(checks) : 0;
    var pct = isM
      ? (mockTotal ? Math.round((S.mockMarks / mockTotal) * 100) : 100)
      : (checks.length ? Math.round((S.score / checks.length) * 100) : 100);
    var st = pct >= 100 ? 3 : pct >= 80 ? 2 : pct >= 60 ? 1 : 0;
    var passMark = (unitMeta(S.practiceUnit || activeUnit()) || {}).assessment;
    passMark = (passMark && passMark.passMark) || 70;
    var head = isM
      ? (pct >= passMark ? 'A pass, on this paper' : 'Below the pass mark')
      : isP
        ? (pct >= 70 ? 'Comfortable' : pct >= 50 ? 'Some gaps' : 'Worth going back to the lessons')
        : (pct >= 60 ? 'Lesson complete' : 'Worth another pass');

    /* On a practice run, name the outcomes the missed questions came from —
       a score alone tells the reader nothing about where to go next. */
    var weak = '';
    if (isM) {
      weak = (S.mockOver ? '<div class="a3-done-weak">The clock ran out. The paper was marked as you left it, ' +
                           'and anything unanswered counts as wrong.</div>' : '') +
        mockReport() +
        /* THE MARKS ARE THE APP'S. The 70% pass mark is AAT's; the items and
           the marks on each are this app's own, so a percentage here is a
           practice score, not a prediction of an AAT result. */
        '<p class="a3-done-note">App practice marks: this paper\'s questions and the marks on each are set by this app, ' +
        'not by AAT. The ' + passMark + '% pass mark is AAT\'s.</p>';
    } else if (isP) {
      var missedLos = {};
      (S.practiceMissed || []).forEach(function (q) { missedLos[q.lo] = (missedLos[q.lo] || 0) + 1; });
      var keys = Object.keys(missedLos);
      if (keys.length) {
        weak = '<div class="a3-done-weak">Missed questions came from ' +
          keys.sort().map(function (k) { return 'Outcome ' + k + ' (' + missedLos[k] + ')'; }).join(', ') +
          '</div>';
      }
    }

    /* NAME THE LESSON THAT WAS JUST FINISHED. The heading is a verdict —
       "Lesson complete", "Worth another pass" — and a verdict does not say what
       it is a verdict ON. A reader arriving here after a run of short lessons,
       or returning to a screenshot of one, had a percentage and no subject.
       Practice runs and mocks are not one lesson, so they keep the score line
       they already have. */
    var doneLesson = '';
    if (!isP) {
      var finished = lessonById(S.lessonId);
      if (finished) doneLesson = '<div class="a3-done-lesson">' + esc(finished.title) + '</div>';
    }
    /* ONE NEXT ACTION after "The adjustments columns": the same adjustments
       on a whole trial balance, carried through to the statements. It is the
       primary button whatever the score, because the case marks and explains
       each step; the path and Retry stay, quieter. */
    var caseNextUp = !isP && caseApi() && S.lessonId === caseApi().fromLesson;

    return '<div class="a3-root' + fresh() + '"><div class="a3-done">' +
      '<div class="a3-done-ring" style="--p:' + pct + '"><span>' + pct + '%</span></div>' +
      doneLesson +
      '<h1 class="a3-done-h">' + head + '</h1>' +
      '<div class="a3-done-sub">' +
        (isM ? S.mockMarks + ' of ' + mockTotal + ' marks'
             : S.score + ' of ' + checks.length + ' correct') +
        (isM ? ' · pass mark ' + passMark + '%' : isP ? ' · ' + practiceLabel() : '') + '</div>' +
      /* The streak is what an endless run was FOR, so its result screen leads
         with it rather than with a percentage that depends on how long the
         reader felt like going on. */
      (isP && S.practiceLo === 'endless'
        ? '<div class="a3-done-streak"><span class="a3-inf" aria-hidden="true">∞</span>' +
          'Best streak ' + S.bestStreak + '</div>' : '') +
      (isP ? '' : '<div class="a3-stars a3-stars-big">' + [1,2,3].map(function (n) {
        return '<span class="' + (n <= st ? 'on' : '') + '">★</span>'; }).join('') + '</div>') +
      (S.lastXp > 0 ? '<div class="a3-done-xp">+' + S.lastXp + ' XP · ' + data.xp + ' total</div>' : '') +
      /* HOW LONG, beside how many. The paper is 80 marks in 150 minutes, so
         "right" and "right in time" are two different questions and only one of
         them was ever answered here. Shown only once the record has enough
         readings to mean anything — see PACE_MIN_N — because a pace claimed
         from three questions is noise wearing a number. */
      (function () {
        var pc = paceOverall(S.practiceUnit || activeUnit());
        if (!pc) return '';
        return '<div class="a3-done-pace">About ' + paceText(pc.ms) +
          ' a question in this unit<span> · over ' + pc.n + ' timed</span></div>';
      }()) +
      weak +
      (caseNextUp ? '<p class="a3-done-next">Next: the same adjustments on a whole trial balance. Post them, extend the ' +
        'trial balance and take the figures into the statements, marked step by step.</p>' : '') +
      '<div class="a3-done-actions">' +
        (caseNextUp ? '<button class="a3-btn a3-btn-primary" type="button" data-a3="casestart" data-mode="full" data-from="lesson">' +
          (caseInProgress() ? caseCtaLabel('full') : 'Practise it on a full case') + '</button>' : '') +
        /* THE FIRST THING OFFERED AFTER A PAPER, and ahead of more practice.
           A percentage and a table by outcome say where the marks went; only
           the questions themselves say why, and that is what a reader has just
           spent ninety minutes earning the right to see. */
        (isM && (S.practiceQs || []).length
          ? '<button class="a3-btn a3-btn-primary" data-a3="review">Review the paper</button>' : '') +
        '<button class="a3-btn ' + (isM || caseNextUp ? 'a3-btn-ghost' : 'a3-btn-primary') + '" data-a3="exit">' +
          (isP ? 'More practice' : 'Back to the path') + '</button>' +
        /* A lesson opened from a case result keeps its way back to it. */
        (!isP && caseLinkLive() ? '<button class="a3-btn a3-btn-ghost" type="button" data-a3="casereturn">Back to case result</button>' : '') +
        (isM ? '' : '<button class="a3-btn a3-btn-ghost" data-a3="retry">Retry</button>') +
        (isP ? '<button class="a3-btn a3-btn-ghost" data-a3="topath">Back to the path</button>' : '') +
      '</div></div></div>';
  }

  /* ── Practice summary ────────────────────────────────────────────────────── */

  /* Level 2 answers "how am I doing" on a Progress tab; Level 3 has no tabs, so
     the same question is answered where the answer is actionable — at the top
     of the practice picker, immediately above the outcome the reader would
     choose next.

     The headline is the count of questions attempted, and the callout names the
     outcome with the most mistakes and offers to start a run on it. A score on
     its own tells a reader nothing about where to go next; this makes the next
     click the weakest thing they own. */
  function bandClass(pct) {
    if (pct === null) return 'a3-band-none';
    return pct >= 70 ? 'a3-band-ok' : pct >= 50 ? 'a3-band-mid' : 'a3-band-bad';
  }

  /* ── The trend chart ──────────────────────────────────────────────────────
     WHY THE Y AXIS DOES NOT START AT ZERO. A bar encodes length, so cropping
     its baseline lies about the ratio between bars. A line encodes position,
     and nobody reads the gap to the axis as the quantity — so the honest
     constraint here is different: show the whole of the data, and show the
     reference the reader is actually working towards. The axis is therefore
     pinned to 100 at the top and drops to whichever is lower of 70% — the
     pass mark, which is the only number on this screen with a consequence —
     and the worst day on the chart, rounded down. On a reader sitting between
     85% and 95%, a 0–100 axis would squash every bit of movement they came to
     look at into the top sixth of the box. The floor is labelled, so the range
     is stated rather than implied.

     MARKERS DISAPPEAR ON A LONG RUN. Twelve dots on twelve days is a reading
     aid; ninety dots on ninety days is a solid bar. Past MAX_DOTS the line is
     drawn alone. */
  var CHART_W = 320, CHART_H = 168;
  var PAD_L = 26, PAD_R = 8, PAD_T = 10, PAD_B = 22;
  var PASS_PCT = 70;
  var MAX_DOTS = 12;

  function trendGeometry(trend) {
    var lo = PASS_PCT, i, j, pts;
    var all = trend.series.concat([{ points: trend.total }]);
    for (i = 0; i < all.length; i++) {
      pts = all[i].points;
      for (j = 0; j < pts.length; j++) if (pts[j].pct !== null && pts[j].pct < lo) lo = pts[j].pct;
    }
    lo = Math.max(0, Math.floor(lo / 10) * 10);
    var t0 = trend.total.length ? trend.total[0].ms : 0;
    var t1 = trend.total.length ? trend.total[trend.total.length - 1].ms : 0;
    var span = Math.max(1, t1 - t0);
    return {
      lo: lo, hi: 100, t0: t0, span: span,
      x: function (ms) { return PAD_L + ((ms - t0) / span) * (CHART_W - PAD_L - PAD_R); },
      y: function (pct) {
        return PAD_T + (1 - (pct - lo) / (100 - lo)) * (CHART_H - PAD_T - PAD_B);
      },
    };
  }

  function shortDay(key) {
    var ms = dayToMs(key);
    if (ms === null) return esc(key);
    var d = new Date(ms);
    return d.getDate() + ' ' +
      ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][d.getMonth()];
  }

  function trendPath(g, points) {
    return points.map(function (p) {
      return (Math.round(g.x(p.ms) * 10) / 10) + ',' + (Math.round(g.y(p.pct) * 10) / 10);
    }).join(' ');
  }

  function renderTrend(trend) {
    var h = '<section class="a3-tr" aria-label="Accuracy over time">';
    h += '<div class="a3-tr-k">Accuracy over time</div>';

    if (!trend.enough) {
      /* The counters this chart replaces are lifetime sums that were never
         timestamped, so there is no back-history to draw and none can be
         reconstructed. Saying that plainly beats an empty box. */
      var got = trend.total.length;
      h += '<p class="a3-tr-empty">' + (got
        ? 'One day of practice recorded so far. A second day of practice draws the first line — ' +
          'this chart only counts days from when it started recording, so earlier practice is not in it.'
        : 'Nothing to plot yet. This chart is built from the days you practise on, and it started ' +
          'recording from this version onward — so it fills in as you go rather than showing ' +
          'practice you did before.') + '</p></section>';
      return h;
    }

    var g = trendGeometry(trend);
    var lines = [], dots = [], i;

    /* Gridlines every ten points inside the range, plus the pass mark, which
       is dashed and drawn over them so it reads as a threshold rather than as
       one more gridline. */
    var grid = '';
    for (i = g.lo; i <= 100; i += 10) {
      grid += '<line class="a3-tr-grid" x1="' + PAD_L + '" x2="' + (CHART_W - PAD_R) +
        '" y1="' + g.y(i) + '" y2="' + g.y(i) + '"/>';
    }
    grid += '<line class="a3-tr-pass" x1="' + PAD_L + '" x2="' + (CHART_W - PAD_R) +
      '" y1="' + g.y(PASS_PCT) + '" y2="' + g.y(PASS_PCT) + '"/>';

    var labels = '<text class="a3-tr-ylab" x="' + (PAD_L - 4) + '" y="' + (g.y(100) + 3) + '">100%</text>' +
      '<text class="a3-tr-ylab" x="' + (PAD_L - 4) + '" y="' + (g.y(PASS_PCT) + 3) + '">' + PASS_PCT + '%</text>' +
      (g.lo < PASS_PCT - 5
        ? '<text class="a3-tr-ylab" x="' + (PAD_L - 4) + '" y="' + (g.y(g.lo) + 3) + '">' + g.lo + '%</text>'
        : '') +
      '<text class="a3-tr-xlab a3-tr-xlab-s" x="' + PAD_L + '" y="' + (CHART_H - 6) + '">' + shortDay(trend.from) + '</text>' +
      '<text class="a3-tr-xlab a3-tr-xlab-e" x="' + (CHART_W - PAD_R) + '" y="' + (CHART_H - 6) + '">' + shortDay(trend.to) + '</text>';

    /* THE SCALE DOES NOT MOVE WHEN A LINE IS HIDDEN. Hiding is a view
       preference, and a y-axis that rescaled on every toggle would make two
       readings of the same day disagree depending on what happened to be
       switched on. The gridlines and the pass mark stay where they are, and
       hiding is exactly what it says: this line is not drawn. */
    var off = trendOff(), shown = 0;
    function offCls(key) { return off[key] ? ' is-off' : ''; }

    trend.series.forEach(function (s) {
      if (s.slot === null || s.points.length < 2) return;
      var cls = SERIES_CLASS[s.slot], oc = offCls(String(s.n));
      if (!oc) shown++;
      lines.push('<polyline class="a3-tr-line ' + cls + oc + '" points="' + trendPath(g, s.points) + '"/>');
      if (s.points.length <= MAX_DOTS) {
        s.points.forEach(function (p) {
          dots.push('<circle class="a3-tr-dot ' + cls + oc + '" cx="' + g.x(p.ms) + '" cy="' + g.y(p.pct) + '" r="3"/>');
        });
      }
    });
    /* The unit total is not a sixth outcome, so it does not take a sixth hue.
       It is the aggregate of the other five, drawn heavier, in ink, and last
       so it sits on top of them. */
    var totOff = offCls('total');
    if (!totOff) shown++;
    lines.push('<polyline class="a3-tr-line a3-tr-total' + totOff + '" points="' + trendPath(g, trend.total) + '"/>');
    if (trend.total.length <= MAX_DOTS) {
      trend.total.forEach(function (p) {
        dots.push('<circle class="a3-tr-dot a3-tr-total' + totOff + '" cx="' + g.x(p.ms) + '" cy="' + g.y(p.pct) + '" r="3.4"/>');
      });
    }

    h += '<div class="a3-tr-plot' + (shown ? '' : ' is-empty') + '">';
    h += '<svg class="a3-tr-svg" viewBox="0 0 ' + CHART_W + ' ' + CHART_H + '" role="img" ' +
      'aria-label="Accuracy per day of practice, ' + esc(shortDay(trend.from)) + ' to ' +
      esc(shortDay(trend.to)) + ', by outcome and for the unit as a whole. The figures are in the table below.">' +
      grid + labels + lines.join('') + dots.join('') + '</svg>';
    /* EVERY LINE CAN BE HIDDEN, including the last one — a toggle that refuses
       the sixth press is a toggle that has to explain itself. What an empty
       chart needs is a way back, and the legend below is still sitting there
       with every entry switched off, which is both the explanation and the
       control. */
    h += '<p class="a3-tr-none">Every line is switched off. Turn one back on below.</p>';
    h += '</div>';

    /* A legend, because identity must never be colour alone — and every entry
       in it is the switch for its own line. Six lines at once is more than a
       phone screen reads, and the reader is the only one who knows which two
       they are comparing today.

       A BUTTON WITH aria-pressed, not a checkbox: the thing being toggled is
       whether a line is drawn, not a value being submitted, and `aria-pressed`
       is what tells a screen reader the state it is in rather than leaving the
       name to carry it. The swatch keeps its colour when the line is off, so
       the entry still says which line it turns back on. */
    function keyBtn(key, cls, label) {
      var isOff = !!off[key];
      return '<li><button type="button" class="a3-tr-keyitem" data-a3="trendseries"' +
        ' data-key="' + esc(key) + '" data-cls="' + esc(cls) + '"' +
        ' aria-pressed="' + (isOff ? 'false' : 'true') + '">' +
        '<span class="a3-tr-sw ' + cls + '"></span>' +
        '<span class="a3-tr-keytx">' + label + '</span></button></li>';
    }
    h += '<ul class="a3-tr-key">';
    h += keyBtn('total', 'a3-tr-total', 'Whole unit');
    trend.series.forEach(function (s) {
      if (s.slot === null || s.points.length < 2) return;
      h += keyBtn(String(s.n), SERIES_CLASS[s.slot], 'Outcome ' + esc(s.n));
    });
    /* THE OUTCOMES THAT GET NO COLOUR ARE NAMED HERE RATHER THAN EXPLAINED
       UNDERNEATH. There are five hues and FAPS has nine outcomes, so some are
       carried in the table and in the unit total but never drawn. That used to
       be a sentence in a footnote below the chart; it is better attached to
       the legend, where a reader looking for Outcome 7 actually looks, and it
       only appears on the units where it is true. */
    trend.series.forEach(function (s) {
      if (s.slot !== null || s.points.length < 2) return;
      h += '<li><span class="a3-tr-keyitem is-unplotted" title="Five outcomes are drawn at a time — ' +
        'the ones you have answered most. This one is in the table and in the whole-unit line.">' +
        '<span class="a3-tr-sw a3-tr-sw-none"></span>' +
        '<span class="a3-tr-keytx">Outcome ' + esc(s.n) + ' \u2014 not drawn</span></span></li>';
    });
    h += '</ul>';

    /* The table view. Required anyway for anyone who cannot read the lines,
       and the fastest way for anybody to read an exact figure off a day. */
    h += '<details class="a3-tr-tbl"><summary>Show these figures as a table</summary>' +
      '<div class="a3-tr-tblwrap"><table class="a3-table"><thead><tr><th scope="col">Day</th>' +
      '<th scope="col" class="a3-tr-col' + totOff + '" data-key="total">Whole unit</th>';
    trend.series.forEach(function (s) {
      if (s.slot === null || s.points.length < 2) return;
      h += '<th scope="col" class="a3-tr-col' + offCls(String(s.n)) + '" data-key="' + esc(s.n) + '">O' + esc(s.n) + '</th>';
    });
    h += '</tr></thead><tbody>';
    trend.total.forEach(function (p) {
      h += '<tr><th scope="row">' + shortDay(p.day) + '</th>' +
        '<td class="a3-tr-col' + totOff + '" data-key="total">' + p.pct +
        '% <span class="a3-tr-n">(' + p.c + '/' + p.a + ')</span></td>';
      trend.series.forEach(function (s) {
        if (s.slot === null || s.points.length < 2) return;
        var hit = null;
        s.points.forEach(function (q) { if (q.day === p.day) hit = q; });
        h += '<td class="a3-tr-col' + offCls(String(s.n)) + '" data-key="' + esc(s.n) + '">' +
          (hit ? hit.pct + '% <span class="a3-tr-n">(' + hit.c + '/' + hit.a + ')</span>' : '—') + '</td>';
      });
      h += '</tr>';
    });
    h += '</tbody></table></div></details>';

    return h + '</section>';
  }

  function renderPracticeSummary() {
    var s = practiceSummary();
    var bankCounts = {};
    practiceBank().forEach(function (q) { bankCounts[q.lo] = (bankCounts[q.lo] || 0) + 1; });

    /* THE ROWS RENDER WHETHER OR NOT THERE IS ANY HISTORY, and that is not a
       cosmetic choice. The empty state used to be a single paragraph and
       nothing else, which was fine while a separate grid below offered the
       outcomes — and became a dead end the moment that grid was merged into
       these rows. A reader on their first visit could sit a mock or take mixed
       practice, and had no way to choose an outcome at all.

       So the empty state now changes what is SAID, not what is offered: no
       statistics to report yet, but the same five ways in. */
    var empty = !s.attempted;

    var stat = function (n, label) {
      return '<div class="a3-sum-stat"><span class="a3-sum-n">' + n + '</span>' +
        '<span class="a3-sum-l">' + label + '</span></div>';
    };

    var h = '<section class="a3-sum' + (empty ? ' a3-sum-empty' : '') + '" aria-label="Your practice so far">';
    h += '<div class="a3-sum-eyebrow">Your practice so far</div>';
    if (empty) {
      h += '<p class="a3-sum-emptytx">No practice questions answered yet. Answer a few and this will ' +
        'show how many you have attempted and which outcome is costing you the most marks. ' +
        'In the meantime, every outcome is below.</p>';
    } else {
      h += '<div class="a3-sum-stats">' +
        stat(s.attempted, 'Questions attempted') +
        stat(s.accuracy + '%', 'Answered correctly') +
        stat(s.wrong, s.wrong === 1 ? 'Mistake' : 'Mistakes') +
        stat(s.runs, s.runs === 1 ? 'Run finished' : 'Runs finished') +
        '</div>';
    }

    if (empty) {
      /* nothing to focus on yet — the rows below are the whole offer */
    } else if (s.worst) {
      h += '<div class="a3-sum-focus">' +
        '<div class="a3-sum-focus-tx">' +
          '<div class="a3-sum-focus-k">Most mistakes</div>' +
          '<div class="a3-sum-focus-t">Outcome ' + esc(s.worst.n) + ' · ' + esc(s.worst.title) + '</div>' +
          '<div class="a3-sum-focus-m">' + s.worst.wrong + ' wrong out of ' + s.worst.attempted +
            ' attempted · ' + s.worst.accuracy + '% correct' +
            (s.worst.weighting ? ' · worth ' + s.worst.weighting + '% of the assessment' : '') +
          '</div>' +
        '</div>' +
        /* A quiet link, not a full-width primary button. Every row below is
           now a way into its own outcome, so this is a shortcut to the most
           useful one rather than the only way through — and a solid purple
           slab was claiming to be the latter. */
        '<button class="a3-sum-focus-go" data-a3="startpractice" data-lo="' + esc(s.worst.n) + '">' +
          'Practise Outcome ' + esc(s.worst.n) + ' <span aria-hidden="true">→</span></button>' +
        '</div>';
    } else {
      h += '<div class="a3-sum-focus a3-sum-focus-clean">' +
        '<div class="a3-sum-focus-tx">' +
          '<div class="a3-sum-focus-k">No mistakes yet</div>' +
          '<div class="a3-sum-focus-m">Nothing has gone wrong so far, so there is no weakest ' +
            'outcome to name. Keep going and this will point at one.</div>' +
        '</div></div>';
    }

    /* Between the callout and the rows: the callout says which outcome is
       worst right now, the rows say where each one stands overall, and this
       says which way any of it is moving — which none of the lifetime figures
       above can, because they are sums. */
    if (!empty) h += renderTrend(practiceTrend(practiceRec(activeUnit()).hist));

    /* HOW LONG THIS OUTCOME TAKES, where there are enough readings to say.
       Appended to the row's own line rather than given a column of its own: it
       is a second fact about the same outcome, and a column that is blank for
       most rows most of the time is a column that reads as missing data. */
    var paceUnit = activeUnit();
    function paceSuffix(n) {
      var ms = paceMean(paceUnit, 'byLo', String(n));
      return ms === null ? '' : ' · ' + paceText(ms) + ' each';
    }

    h += '<div class="a3-sum-rows">';
    s.rows.forEach(function (r) {
      var isWorst = !!(s.worst && s.worst.n === r.n);
      var pct = r.accuracy === null ? 0 : r.accuracy;
      /* An empty bar is decorative, not a reading of nought per cent. Announced
         as a progressbar it would say "0%" over a row whose own text says the
         outcome has not been practised — two different claims about the same
         thing, and the wrong one is the one a screen reader reaches first. */
      var bar = r.accuracy === null
        ? '<span class="a3-sum-bar" aria-hidden="true">'
        : '<span class="a3-sum-bar" role="progressbar" aria-valuenow="' + pct + '" aria-valuemin="0" aria-valuemax="100"' +
          ' aria-label="Outcome ' + esc(r.n) + ' accuracy">';
      /* A row is a button only where there is something behind it. An outcome
         with nothing in the bank — a unit still being written — would otherwise
         start a run of no questions, which bounces straight back to this
         screen and reads as a broken tap. */
      var live = !!bankCounts[r.n];
      var inner = '<span class="a3-sum-row-n">' + esc(r.n) + '</span>' +
        '<span class="a3-sum-row-t">' + esc(r.title) +
          (isWorst ? '<span class="a3-sum-tag">most mistakes</span>' : '') + '</span>' +
        bar + '<span class="a3-sum-bar-fill ' + bandClass(r.accuracy) + '" style="width:' + pct + '%"></span></span>' +
        '<span class="a3-sum-row-m">' + (r.attempted
          ? r.wrong + ' wrong / ' + r.attempted + paceSuffix(r.n)
          : 'not practised') + '</span>';
      h += live
        ? '<button class="a3-sum-row is-live' + (isWorst ? ' is-worst' : '') + '"' +
            ' data-a3="startpractice" data-lo="' + esc(r.n) + '"' +
            ' aria-label="Practise outcome ' + esc(r.n) + ', ' + esc(r.title) + '">' +
            inner + '<span class="a3-sum-row-go" aria-hidden="true">→</span></button>'
        : '<div class="a3-sum-row' + (isWorst ? ' is-worst' : '') + '">' + inner + '</div>';
    });
    h += '</div>';

    /* ── PRACTISE A FEW OUTCOMES TOGETHER ──────────────────────────────────
       The rows above start one outcome, and "mixed practice" draws from all of
       them. Neither fits a reader partway through a unit: they have read
       Outcomes 1 and 2 and nothing else, and want questions from exactly
       those. FAPS has nine outcomes, so "all of them" is mostly material they
       have not met.

       CHIPS RATHER THAN A SECOND SET OF ROWS. The choice is a handful of
       numbers, the rows are already the place a reader reads about an outcome,
       and repeating all nine as checkboxes would double the length of the
       screen to add one button. The chips sit under the rows, where a reader
       who has just looked down the list is standing.

       The set is remembered, because it is a fact about how far through the
       unit the reader is — not a thing to re-tick every visit. */
    /* Counted over the LIVE pool, not the whole bank. `bankCounts` includes
       questions put away with "I know this", and a chip for an outcome with
       nothing left to ask is one loSel() will drop the moment it is ticked — a
       chip that goes dark and changes nothing else. */
    var liveCounts = {};
    livePool(activeUnit()).forEach(function (q) { liveCounts[q.lo] = (liveCounts[q.lo] || 0) + 1; });
    var pickable = s.rows.filter(function (r) { return !!liveCounts[r.n]; });
    if (pickable.length > 1) {
      var sel = loSel(), selSet = {};
      sel.forEach(function (x) { selSet[x] = 1; });
      h += '<div class="a3-sum-pick">';
      h += '<div class="a3-sum-pick-k" id="a3-pick-k">Or practise several together</div>';
      h += '<ul class="a3-sum-chips" aria-labelledby="a3-pick-k">';
      pickable.forEach(function (r) {
        h += '<li><button type="button" class="a3-sum-chip" data-a3="picklo" data-lo="' + esc(r.n) + '"' +
          ' aria-pressed="' + (selSet[r.n] ? 'true' : 'false') + '"' +
          ' aria-label="Outcome ' + esc(r.n) + ', ' + esc(r.title) + '">' + esc(r.n) + '</button></li>';
      });
      h += '</ul>';
      /* ONE BUTTON, ALWAYS PRESENT, DISABLED UNTIL THERE IS A SET. A button
         that appears and disappears as chips are tapped moves everything below
         it on every tap; a disabled one that says what it is waiting for does
         not, and reads as part of the control rather than as a surprise. */
      h += '<button class="a3-sum-pick-go" data-a3="startpractice" data-lo="sel"' +
        (sel.length ? '' : ' disabled') + '>' +
        '<span class="a3-sum-pick-lbl">' + esc(pickGoLabel(sel)) + '</span>' +
        '<span aria-hidden="true">\u2192</span></button>';
      h += '</div>';
    }

    h += '<div class="a3-sum-foot">Practice questions only — the questions inside lessons are ' +
      'recorded on the path, not here.</div>';
    return h + '</section>';
  }

  /* ── The glossary, and being drilled on it ────────────────────────────────
     TWO USES, ONE LIST. Looking a word up, and being asked what it means. They
     want the same data and completely different screens, so both live here: a
     searchable list, and a flashcard run drawn from it.

     WHY FLASHCARDS AT ALL, when the practice bank already asks about these
     ideas. A practice question gives you four options and asks you to pick;
     a card gives you a word and asks you to produce the meaning. Recognition
     is not recall, and the assessment asks for the second — an exam question
     that hinges on the difference between zero-rated and exempt is not
     answerable by someone who can only tell them apart when both are on the
     screen at once.

     THE SCHEDULE IS THE SAME ONE. A card graded here writes through
     recordQuestion into the same per-question store as every practice answer,
     with the same spaced-repetition schedule from spaced.js. The alternative —
     a second store with its own algorithm — is how a reader ends up with two
     different apps' opinions about what they know. The synthetic id is
     "gloss~<term>", which puts it in the lesson-question map (see
     isLessonQId): it is a term rather than a bank question, so it must not
     land in the unit's `qs` map and be counted as practice the reader never
     did.

     SELF-GRADED, LIKE THE WRITTEN TASK. There is no way to mark free recall
     mechanically, and offering four options would turn it back into the
     recognition exercise this exists to escape. */
  function glossary(unitKey) {
    var G = root.AAT3_GLOSSARY;
    var byUnit = (G && G.UNITS) || {};
    return byUnit[unitKey || activeUnit()] || [];
  }
  var GLOSS_PREFIX = 'gloss' + LESSON_Q_SEP;
  function glossId(term) { return GLOSS_PREFIX + term; }

  /* The terms matching what has been typed, searched over BOTH the term and
     its definition. Definition text is included on purpose: a reader who has
     forgotten the word but remembers "the one where input tax cannot be
     recovered" is exactly the reader a glossary is for, and a term-only search
     would fail them. */
  function glossMatches(unitKey) {
    var q = String(S.glossQuery || '').trim().toLowerCase();
    var all = glossary(unitKey);
    if (!q) return all;
    return all.filter(function (t) {
      return (t.t + ' ' + t.d).toLowerCase().indexOf(q) !== -1;
    });
  }

  function renderGlossary() {
    var u = unitMeta(activeUnit());
    var all = glossary();
    var rows = glossMatches();
    var q = String(S.glossQuery || '');

    var h = '<div class="a3-root' + fresh() + '">';
    h += ctxBar({
      back: 'topath',
      backLabel: 'Back to the path',
      title: 'Glossary',
      meta: (u ? u.code + ' · ' : '') + all.length + ' terms',
    });
    h += '<div class="a3-page">';

    if (!all.length) {
      h += '<div class="a3-empty">No glossary for this unit yet.</div>';
      return h + '</div></div>';
    }

    h += '<button class="a3-flashstart" data-a3="startflash">' +
      '<span class="a3-flashstart-i" aria-hidden="true">◆</span>' +
      '<span class="a3-flashstart-tx">' +
        '<span class="a3-flashstart-t">Test yourself on ' + FLASH_LEN + ' of them</span>' +
        '<span class="a3-flashstart-m">The word, then the meaning from memory. Drawn to the exam ' +
          'weighting, and scheduled like everything else you answer.</span>' +
      '</span>' +
      '<span class="a3-flashstart-go" aria-hidden="true">→</span>' +
      '</button>';

    /* Not a form, and no submit. The list narrows as you type, because the
       thing being looked for is on the screen already and a round trip through
       a button is a round trip too many. */
    h += '<div class="a3-glosssearch">' +
      '<input class="a3-glossin" type="search" data-a3="glossin" value="' + esc(q) + '"' +
      ' placeholder="Search the terms and the definitions…" aria-label="Search the glossary">' +
      (q ? '<button class="a3-glossclear" data-a3="glossclear" aria-label="Clear the search">×</button>' : '') +
      '</div>';

    if (!rows.length) {
      h += '<div class="a3-empty">Nothing matches “' + esc(q) + '”.</div>';
      return h + '</div></div>';
    }

    /* GROUPED BY OUTCOME RATHER THAN ALPHABETICALLY, and that is the whole
       reason `lo` is on every term. A reader revising outcome 4 wants outcome
       4's vocabulary together; a reader looking one word up types it. An
       alphabet serves the second and abandons the first, and the search box
       already serves the second better than an alphabet would. */
    var los = outcomes();
    var seen = {};
    los.forEach(function (o) {
      var mine = rows.filter(function (t) { return t.lo === o.n; });
      if (!mine.length) return;
      mine.forEach(function (t) { seen[t.t] = 1; });
      h += '<section class="a3-glossgroup">' +
        '<h2 class="a3-glossgroup-h"><span class="a3-glossgroup-n">' + esc(o.n) + '</span>' +
        esc(o.title) + '</h2><dl class="a3-glosslist">';
      mine.forEach(function (t) {
        h += '<div class="a3-glossrow"><dt>' + esc(t.t) + '</dt><dd>' + md(t.d) + '</dd></div>';
      });
      h += '</dl></section>';
    });
    /* A term whose `lo` matches no outcome would otherwise vanish silently.
       Shown rather than dropped: a definition nobody can find is the one bug a
       glossary can have that looks like no bug at all. */
    var orphans = rows.filter(function (t) { return !seen[t.t]; });
    if (orphans.length) {
      h += '<section class="a3-glossgroup"><h2 class="a3-glossgroup-h">Other terms</h2><dl class="a3-glosslist">';
      orphans.forEach(function (t) {
        h += '<div class="a3-glossrow"><dt>' + esc(t.t) + '</dt><dd>' + md(t.d) + '</dd></div>';
      });
      h += '</dl></section>';
    }

    h += '<footer class="a3-foot">Independent study tool. Not affiliated with, endorsed by, or officially associated with AAT.</footer>';
    return h + '</div></div>';
  }

  /* ── A flashcard run ──────────────────────────────────────────────────────
     Twelve cards. Long enough to be worth starting and short enough to finish
     on a bus, which is the whole case for flashcards over a practice run. */
  var FLASH_LEN = 12;

  function startFlash() {
    var pool = glossary();
    if (!pool.length) return;
    /* DUE FIRST, THEN UNSEEN, THEN THE REST. The same priority the practice
       screen uses, for the same reason: a card the schedule says is slipping
       is worth more than one drawn at random, and a term never met is worth
       more than one answered correctly yesterday. */
    var now = Date.now();
    var due = [], fresh2 = [], rest = [];
    pool.forEach(function (t) {
      var rec = data.lessonQs[glossId(t.t)];
      if (!rec) fresh2.push(t);
      else if (isOutstanding(rec) || dueSince(rec, now) !== null) due.push(t);
      else rest.push(t);
    });
    var deck = shuffle(due).concat(shuffle(fresh2)).concat(shuffle(rest)).slice(0, FLASH_LEN);
    S.flash = { cards: deck, idx: 0, shown: false, got: 0 };
    S.screen = 'flash';
  }

  function renderFlash() {
    var F = S.flash;
    if (!F || !F.cards.length) { S.screen = 'gloss'; return renderGlossary(); }
    if (F.idx >= F.cards.length) return renderFlashDone();
    var card = F.cards[F.idx];
    var pct = Math.round((F.idx / F.cards.length) * 100);

    var h = '<div class="a3-root a3-reading' + fresh() + '">';
    h += '<div class="a3-lessonbar">' +
      '<button class="a3-ctx-back" data-a3="gloss" aria-label="Back to the glossary">' +
        '<span aria-hidden="true">←</span></button>' +
      '<div class="a3-lessonbar-tx">' +
        '<div class="a3-lessonbar-t">Flashcards</div>' +
        '<div class="a3-lessonbar-m">Card ' + (F.idx + 1) + ' of ' + F.cards.length +
          ' · ' + F.got + ' known</div>' +
      '</div>' +
      '<div class="a3-lessonbar-n">' + pct + '%</div>' +
      '</div>' +
      '<div class="a3-lessonbar-p"><span style="width:' + pct + '%"></span></div>';

    h += '<article class="a3-sheet' + fresh() + '">';
    /* The term is an h2 with the same class every question stem uses, so the
       harnesses that identify a screen by its stem can see this one too. */
    h += '<h2 class="a3-q">' + esc(card.t) + '</h2>';
    if (!F.shown) {
      h += '<p class="a3-flash-ask">Say what it means, then turn the card over.</p>' +
        '<button class="a3-btn a3-btn-primary a3-wide" data-a3="flashflip">Turn it over</button>';
    } else {
      h += '<div class="a3-flash-def">' + md(card.d) + '</div>' +
        '<p class="a3-flash-ask">Did you have it?</p>' +
        '<div class="a3-flash-grade">' +
          '<button class="a3-btn a3-btn-ghost" data-a3="flashno">Not yet</button>' +
          '<button class="a3-btn a3-btn-primary" data-a3="flashyes">I had it</button>' +
        '</div>';
    }
    h += '</article></div>';
    return h;
  }

  function renderFlashDone() {
    var F = S.flash;
    var n = F.cards.length;
    var pct = n ? Math.round((F.got / n) * 100) : 0;
    var h = '<div class="a3-root' + fresh() + '"><div class="a3-page">';
    /* THE RESULT SCREEN EVERY OTHER RUN USES. A flashcard run ending in its own
       bespoke panel would be a second visual language for the same event, and
       the classes here already carry the ring, the heading and the button row. */
    h += '<section class="a3-done">' +
      '<div class="a3-done-ring" style="--p:' + pct + '"><span>' + pct + '%</span></div>' +
      '<div class="a3-done-lesson">Flashcards</div>' +
      '<h2 class="a3-done-h">' + F.got + ' of ' + n + ' recalled</h2>' +
      '<p class="a3-done-sub">The ones you did not have come back sooner; the ones you did ' +
        'come back later.</p>' +
      '<div class="a3-done-actions">' +
        '<button class="a3-btn a3-btn-primary" data-a3="startflash">Another ' + FLASH_LEN + '</button>' +
        '<button class="a3-btn a3-btn-ghost" data-a3="gloss">Back to the glossary</button>' +
      '</div></section>';
    h += '</div></div>';
    return h;
  }

  /* ── Practice picker ─────────────────────────────────────────────────────── */
  /* WHERE THE STREAK BADGE CHANGES STATE.

     It used to turn gold at three, which is two answers into a run — often
     enough that the gold said almost nothing, and a reader saw the badge lit
     for most of a session. It then sat at ten for a while. Twenty is where it
     is now: far enough in that reaching it is an achievement rather than a
     formality.

     Sparkle followed it up to thirty-five, which puts fifteen questions
     between the two tiers — the spacing gold had when it sat at ten, rather
     than the five it briefly had when gold moved and sparkle had not. Gold is
     a look a reader spends real time in before the next thing happens.

     Named rather than written into the markup because the numbers are a
     scale: a threshold changed here and not in the stylesheet's comment about
     it is how the two drift apart, and the same pair is used on Level 1. */
  var STREAK_GOLD = 20;
  var STREAK_SPARKLE = 35;
  /* AND THE TWO MILESTONES THE RUN CELEBRATES. The overlay at fifty and a
     hundred lasts four seconds and then the badge went back to looking exactly
     as it had at twenty-five — so the reader had nothing to show for the
     milestone a minute later. These two tiers are what the badge KEEPS. They
     are the same numbers AATCelebrate fires on, and asserted to be. */
  var STREAK_BLAZE = 50;
  var STREAK_LEGEND = 100;

  /* The badge's classes and its label, in one place because they move together:
     the label is part of what makes the top tiers read as different rather than
     as the same badge in a brighter colour. */
  function streakClass(n) {
    return (n >= STREAK_GOLD ? ' is-hot' : '') +
      (n >= STREAK_SPARKLE ? ' is-sparkling' : '') +
      (n >= STREAK_BLAZE ? ' is-blazing' : '') +
      (n >= STREAK_LEGEND ? ' is-legendary' : '');
  }
  function streakWord(n) {
    if (n >= STREAK_LEGEND) return 'legend';
    if (n >= STREAK_BLAZE) return 'on fire';
    return 'streak';
  }

  function renderPractice() {
    var bank = practiceBank();
    var los = outcomes();
    var u = unitMeta(activeUnit());
    var counts = {};
    bank.forEach(function (q) { counts[q.lo] = (counts[q.lo] || 0) + 1; });
    var mrec = practiceRec(activeUnit());
    var missed = missedQuestions(activeUnit());
    var due = dueQuestions(activeUnit());
    var put = retiredQuestions(activeUnit());

    var h = '<div class="a3-root' + fresh() + '">';
    h += ctxBar({
      back: 'topath',
      backLabel: 'Back to the path',
      /* The unit's full name plus the bank size does not fit a phone, so it
         truncated to "Tax Processes for Businesses · 112 que…". The unit is
         named on the row above in the shared header and again on the path; the
         useful fact here is how big the bank is. */
      title: 'Practice',
      /* The live figure once anything is put away, because that is the number
         a run will actually draw from, and "338 questions" over a pool of 298
         is the app disagreeing with itself. */
      meta: put.length
        ? (bank.length - put.length) + ' in practice · ' + put.length + ' put away'
        : bank.length + ' questions in this unit',
    });
    h += '<div class="a3-page">';

    /* ── THE THREE THINGS ARE NOT PEERS, AND NO LONGER LOOK IT ────────────────
       This was eight cards of identical weight in one grid: the mock, mixed
       practice, the mistakes backlog and five outcomes, all the same size, all
       the same shape, differing only in colour. A reader scanning it had to
       read every card to find the one that mattered.

       Three tiers now. The mock is a panel, because sitting a timed paper is
       the thing this screen is for. The backlog is an alert, and only when
       there is one. The outcomes are a quiet grid you go to when you already
       know which one you want. */
    h += '<button class="a3-mockpanel" data-a3="startmock">' +
      '<span class="a3-mockpanel-tx">' +
        '<span class="a3-mockpanel-k">Timed practice paper · ' + durationText(mockMinutes(activeUnit())) + '</span>' +
        '<span class="a3-mockpanel-t">Sit a timed practice paper</span>' +
        '<span class="a3-mockpanel-m">' + mockPanelFacts(activeUnit()) + '</span>' +
      '</span>' +
      (mrec.mocks
        ? '<span class="a3-mockpanel-best"><b>' + mrec.mockBest + '%</b>' +
          '<span>best of ' + mrec.mocks + '</span></span>'
        : '<span class="a3-mockpanel-go" aria-hidden="true">→</span>') +
      '</button>';

    /* The applied case, for the unit it belongs to. Two ways in: the whole
       case, or its first two steps as a quick diagnostic that ends with what
       to study next. */
    var CA = caseApi();
    if (CA && activeUnit() === CA.unit) {
      h += '<section class="a3-casepanel" aria-labelledby="a3-casepanel-t">' +
        '<div class="a3-casepanel-k">Applied case · practice</div>' +
        '<h2 class="a3-casepanel-t" id="a3-casepanel-t">' + esc(CA.title) + '</h2>' +
        '<p class="a3-casepanel-m">Work out and post the year-end adjustments, extend the trial balance and take the ' +
          'figures into the statements: four steps, each marked when you finish it. The quick diagnostic is the ' +
          'first two steps, and ends with what to study next.</p>' +
        '<div class="a3-casepanel-a">' +
          '<button class="a3-btn a3-btn-primary" type="button" data-a3="casestart" data-mode="full" data-from="practice">' +
            esc(caseCtaLabel('full')) + '</button>' +
          /* Not while the whole case is part-done: starting the diagnostic
             would begin a new case over it. */
          (caseInProgress() && S.case.mode === 'full' ? '' :
          '<button class="a3-btn a3-btn-ghost" type="button" data-a3="casestart" data-mode="diag" data-from="practice">' +
            esc(caseCtaLabel('diag')) + '</button>') +
        '</div></section>';
    }

    if (missed.length) {
      h += '<button class="a3-alert" data-a3="startpractice" data-lo="missed">' +
        '<span class="a3-alert-i" aria-hidden="true">!</span>' +
        '<span class="a3-alert-tx">' +
          '<span class="a3-alert-t">' + missed.length +
            (missed.length === 1 ? ' question you got wrong' : ' questions you got wrong') + '</span>' +
          '<span class="a3-alert-m">Served back most recent first, and cleared as you get them right.</span>' +
        '</span>' +
        '<span class="a3-alert-go" aria-hidden="true">→</span>' +
        '</button>';
    }
    /* Spaced review — questions whose schedule says they are due. Quieter than
       the backlog: these went right last time, so this is upkeep rather than
       repair. */
    if (due.length) {
      h += '<button class="a3-alert a3-alert-due" data-a3="startpractice" data-lo="refresh">' +
        '<span class="a3-alert-i" aria-hidden="true">↻</span>' +
        '<span class="a3-alert-tx">' +
          '<span class="a3-alert-t">' + due.length +
            (due.length === 1 ? ' question due for review' : ' questions due for review') + '</span>' +
          '<span class="a3-alert-m">Spaced out further each time you get one right. Right once is not the same as known.</span>' +
        '</span>' +
        '<span class="a3-alert-go" aria-hidden="true">→</span>' +
        '</button>';
    }

    /* Endless and mixed share one card language and sit side by side from
       tablet width — five stacked full-width offers was the clutter this
       screen was known for. */
    h += '<div class="a3-pduo">' +
      '<button class="a3-endless" data-a3="startpractice" data-lo="endless">' +
        '<span class="a3-endless-glow" aria-hidden="true"></span>' +
        '<span class="a3-endless-i" aria-hidden="true">∞</span>' +
        '<span class="a3-endless-tx">' +
          '<span class="a3-endless-t">Endless practice</span>' +
          '<span class="a3-endless-m">Questions keep coming until you stop. No clock — just a streak.</span>' +
        '</span>' +
        '<span class="a3-endless-go" aria-hidden="true">→</span>' +
      '</button>' +
      '<button class="a3-mixed" data-a3="startpractice" data-lo="mix">' +
        '<span class="a3-mixed-tx">' +
          '<span class="a3-mixed-t">Mixed practice</span>' +
          '<span class="a3-mixed-m">' + PRACTICE_LEN + ' questions from all outcomes, drawn to the exam weighting</span>' +
        '</span>' +
        '<span class="a3-mixed-go" aria-hidden="true">→</span>' +
      '</button>' +
    '</div>';

    /* ── THE CALIBRATION RUN, and why it is offered separately ──────────────
       The "Guessing" toggle on an ordinary question is cheap and biased: a
       reader who never taps it produces data saying they were always sure. That
       is useful for catching confident-wrong answers and useless for measuring
       how well the reader judges themselves, because the denominator is a
       fiction.

       This is the unbiased half. Ten questions, each of which has to be called
       before it can be answered, which is slower and is the only thing the
       figure below can honestly be computed from. */
    h += '<button class="a3-calib" data-a3="startpractice" data-lo="calib">' +
      '<span class="a3-calib-i" aria-hidden="true">?</span>' +
      '<span class="a3-calib-tx">' +
        '<span class="a3-calib-t">Calibration run</span>' +
        '<span class="a3-calib-m">' + PRACTICE_LEN + ' questions, each one called before you answer it. ' +
          'Finds out how well you know what you know.</span>' +
      '</span>' +
      '<span class="a3-calib-go" aria-hidden="true">→</span>' +
      '</button>';

    /* ── THE COVERED RUN ──────────────────────────────────────────────────
       Offered only where there is enough to draw one from. A reader who has
       retired most of a unit's multiple choices would otherwise be handed a
       "run" of two questions calling itself a drill, and the honest answer to
       that is not to offer it — the same rule the mistakes and review runs
       already follow, which are rendered only when they have something in
       them. The count is of LIVE questions, so retirement is respected here
       exactly as it is in the draw. */
    var coverN = livePool(activeUnit()).filter(coverable).length;
    if (coverN >= COVER_MIN_N) {
      h += '<button class="a3-covered" data-a3="startpractice" data-lo="covered">' +
        '<span class="a3-covered-i" aria-hidden="true">…</span>' +
        '<span class="a3-covered-tx">' +
          '<span class="a3-covered-t">Covered options</span>' +
          '<span class="a3-covered-m">Multiple choices with the options held back until you say ' +
            'you have the answer. Recall rather than recognition.</span>' +
        '</span>' +
        '<span class="a3-covered-go" aria-hidden="true">→</span>' +
        '</button>';
    }
    h += confPanel();

    /* The way back from "I know this". Retiring is reversible one question at a
       time only while that question is still being served, and it is not — so
       without a control here the button on the question screen would be a
       one-way door. Rendered only when there is something behind it. */
    if (put.length) {
      h += '<button class="a3-restore" data-a3="restore">' +
        '<span class="a3-restore-i" aria-hidden="true">\u21ba</span>' +
        '<span class="a3-restore-tx">' +
          '<span class="a3-restore-t">' + put.length +
            (put.length === 1 ? ' question put away' : ' questions put away') + '</span>' +
          '<span class="a3-restore-m">Marked \u201cI know this\u201d, so practice runs skip ' +
            (put.length === 1 ? 'it' : 'them') + '. A timed mock still asks ' +
            (put.length === 1 ? 'it' : 'them') + '. Tap to bring ' +
            (put.length === 1 ? 'it' : 'them') + ' back.</span>' +
        '</span>' +
        '</button>';
    }

    h += renderPracticeSummary();

    /* NO SEPARATE LIST OF OUTCOMES. There was one — a grid of five cards under
       "Practise one outcome" — sitting directly beneath a summary that already
       listed the same five outcomes with the reader's record against each. Two
       lists of the same thing, one telling you how you are doing and the other
       letting you act on it.

       The summary's rows are the way in now. A row carries the record and the
       invitation together, which is what a reader wants from it anyway: the
       outcome you are worst at is the one you want to open. */

    h += '<footer class="a3-foot">Independent study tool. Not affiliated with, endorsed by, or officially associated with AAT.</footer>';
    return h + '</div></div>';
  }

  /* ── Practice quiz — same question renderer as a lesson check ────────────── */
  function renderQuiz() {
    var qs = currentQuestions();
    if (!qs.length) { S.screen = 'practice'; return renderPractice(); }
    var pct = Math.round((S.qIdx / qs.length) * 100);
    var h = '<div class="a3-root a3-reading' + fresh() + '">';
    var left = isMock() ? mockLeft() : 0;
    /* ── Endless looks like a different mode, because it is one ──────────────
       Not a recolour. A run with no last question cannot honestly show
       "question 3 of 10" or a bar filling towards an end, so both are replaced
       by the two things that DO mean something without one: how many have been
       answered, and the current streak. The bar underneath becomes a streak
       meter that fills towards the best streak of the run and resets with it,
       so it moves for a reason rather than creeping towards a finish line that
       does not exist. */
    if (isEndless()) {
      var done = S.qIdx + (S.answered !== null ? 1 : 0);
      var best = Math.max(S.bestStreak, S.streak, 1);
      var meter = Math.round((S.streak / best) * 100);
      h += '<div class="a3-lessonbar a3-lessonbar-endless">' +
        '<button class="a3-ctx-back" data-a3="exit" aria-label="Stop and see how you did">' +
          '<span aria-hidden="true">←</span></button>' +
        '<div class="a3-lessonbar-tx">' +
          '<div class="a3-lessonbar-t"><span class="a3-inf" aria-hidden="true">∞</span>Endless</div>' +
          '<div class="a3-lessonbar-m">' + done + (done === 1 ? ' answered' : ' answered') +
            ' · ' + S.score + ' right</div>' +
        '</div>' +
        /* The aria-label still says "Current streak N" at every tier: the
           word under the number is decoration, and a reader who cannot see it
           needs the number and what it counts, not the adjective. */
        '<div class="a3-streak' + streakClass(S.streak) + '" ' +
          'aria-label="Current streak ' + S.streak + '">' +
          '<span class="a3-streak-n">' + S.streak + '</span>' +
          '<span class="a3-streak-l">' + streakWord(S.streak) + '</span>' +
        '</div>' +
        '</div>' +
        '<div class="a3-lessonbar-p a3-lessonbar-p-endless"><span style="width:' + meter + '%"></span></div>';
    } else {
    h += '<div class="a3-lessonbar' + (isMock() ? ' a3-lessonbar-mock' : '') + '">' +
      '<button class="a3-ctx-back" data-a3="exit" aria-label="Leave">' +
        '<span aria-hidden="true">←</span></button>' +
      '<div class="a3-lessonbar-tx">' +
        '<div class="a3-lessonbar-t">' + (isMock() ? 'Timed practice paper' : 'Practice') + '</div>' +
        '<div class="a3-lessonbar-m">' + (isMock() && S.mockSummary ? 'Before you submit' : 'Question ' + (S.qIdx + 1) + ' of ' + qs.length) +
          (isMock() ? '' : ' · ' + practiceLabel()) + '</div>' +
      '</div>' +
      (isMock()
        ? '<div class="a3-mockclock' + (left < 5 * 60000 ? ' is-low' : '') + '" role="timer" aria-live="off">' +
            clock(left) + '</div>'
        : '<div class="a3-lessonbar-n">' + pct + '%</div>') +
      '</div>' +
      '<div class="a3-lessonbar-p"><span style="width:' + pct + '%"></span></div>';
    }
    if (isMock()) {
      h += mockMapHtml();
      if (S.mockSummary) return h + '<article class="a3-sheet' + fresh() + '">' + mockSummaryHtml() + '</article></div>';
    }
    h += '<article class="a3-sheet' + (isEndless() ? ' a3-sheet-endless' : '') + fresh() + '">' +
      questionHtml(qs[S.qIdx], qs.length) + '</article></div>';
    return h;
  }

  /* ── The FAPS applied case ──────────────────────────────────────────────────
     One original case in four steps — calculate, post, extend, report — drawn
     from aat3-faps-case.js, which holds the figures, the key and the marking.
     This half only draws it and keeps the reader's answers.

     REUSED INPUTS, NOT NEW ONES. The boxes are the task boxes (`taskinput`,
     `taskpick`) and the grids are question-grid.js's (`egcell`), so typing,
     the blank-versus-zero rule and the calculator's "Use this value" behave as
     they do everywhere else. The live stores are the task stores; each step's
     answers are copied out of them into `S.case.ans` when the step is marked
     or left, and back in when it is opened.

     NOTHING IS RECORDED. The case is practice with its own app marks; it does
     not touch the practice record, the mistakes backlog, XP or any lesson's
     completion, and its suggestions lock nothing. */
  function caseApi() { return root.AAT3_FAPS_CASE || null; }
  function caseStepIds() {
    var C = caseApi();
    if (!C || !S.case) return [];
    return S.case.mode === 'diag' ? C.diagSteps.slice() : C.steps.map(function (s) { return s.id; });
  }
  function caseStep() {
    var C = caseApi();
    var id = caseStepIds()[S.case ? S.case.step : -1];
    if (!C || !id) return null;
    for (var i = 0; i < C.steps.length; i++) if (C.steps[i].id === id) return C.steps[i];
    return null;
  }
  function caseInProgress() { return !!(S.case && !S.case.finished); }
  function caseLoadStep() {
    var st = caseStep();
    var a = (st && S.case.ans[st.id]) || {};
    S.taskInputs = copyMap(a.inputs);
    S.taskPicks = copyMap(a.picks);
    S.egCells = copyMap(a.cells);
    S.calcPart = null; S.calcCell = null; S.calcOpen = false;
    S.taskNudge = false;
  }
  function caseSaveStep() {
    var st = caseStep();
    if (!st || (S.case.res[st.id])) return;
    S.case.ans[st.id] = { inputs: copyMap(S.taskInputs), picks: copyMap(S.taskPicks), cells: copyMap(S.egCells) };
  }
  function startCase(mode, from) {
    var C = caseApi();
    if (!C) return false;
    stopSpeaking();
    var cur = S.case;
    if (cur && !cur.finished && cur.mode === mode) {
      /* Carry on where the reader left it. */
    } else if (cur && cur.mode === 'diag' && mode === 'full') {
      /* The diagnostic is the first two steps of the case, so asking for the
         whole case after it, or part-way through it, carries on with the
         steps already marked rather than starting again. */
      cur.mode = 'full';
      if (cur.finished) { cur.finished = false; cur.step = C.diagSteps.length; }
    } else {
      /* The source data starts open where there is room for it beside the
         work, and shut on a phone, where it would push the step a screen
         down. Either way it is one tap, and the choice is kept. */
      S.case = { mode: mode, step: 0, ans: {}, res: {}, finished: false, srcOpen: !narrowScreen() };
    }
    S.case.from = from === 'lesson' ? 'lesson' : 'practice';
    S.unit = C.unit;
    S.screen = 'case';
    caseLoadStep();
    S.caseFocus = '#a3-case-step-h';
    return true;
  }
  function markCaseStep() {
    var C = caseApi();
    var st = caseStep();
    if (!C || !st || S.case.res[st.id]) return;
    caseSaveStep();
    var a = S.case.ans[st.id];
    var res;
    if (st.id === 'calc') res = C.markCalc(a);
    else if (st.id === 'post') res = C.markPost(a.cells, S.case.ans.calc);
    else if (st.id === 'extend') res = C.markExtend(a.cells);
    else res = C.markReport(a.inputs, (S.case.ans.extend || {}).cells);
    S.case.res[st.id] = res;
    S.calcOpen = false;
    S.caseFocus = '.a3-case-score';
  }
  function caseNext() {
    if (!S.case) return;
    var st = caseStep();
    if (st && !S.case.res[st.id]) return;
    S.case.step++;
    if (S.case.step >= caseStepIds().length) {
      S.case.finished = true;
      S.caseFocus = '#a3-case-sum-h';
      return;
    }
    caseLoadStep();
    S.caseFocus = '#a3-case-step-h';
  }
  function caseLeave() {
    if (S.case && !S.case.finished) caseSaveStep();
    S.calcOpen = false;
    if (S.case && S.case.from === 'lesson') { S.mode = 'lesson'; S.screen = 'path'; }
    else { S.mode = 'practice'; S.screen = 'practice'; }
  }
  /* Is there a box for the calculator to fill? Only while a step is open and
     not yet marked. */
  function caseCalcOffered() {
    var st = caseStep();
    return !!(st && S.case && !S.case.res[st.id] && Calc());
  }
  function caseCalcUse(v) {
    var C = caseApi(), st = caseStep();
    if (!C || !st || S.case.res[st.id]) return;
    if (st.id === 'post' || st.id === 'extend') {
      var k = S.calcCell;
      if (k == null) {
        var g = st.id === 'post' ? C.postGrid() : C.extendGrid();
        var G = root.AATGrid;
        if (G) {
          var cols = g.columns;
          for (var ri = 0; ri < g.rows.length && k == null; ri++) {
            for (var ci = 0; ci < cols.length && k == null; ci++) if (!G.isGiven(g.rows[ri], ci)) k = ri + ':' + ci;
          }
        }
      }
      if (k == null) return;
      S.egCells[k] = v; S.calcCell = k;
      return;
    }
    var parts = st.id === 'calc' ? C.calcParts : C.reportParts;
    var pi = S.calcPart;
    if (pi == null || !parts[pi] || parts[pi].type === 'choice') {
      pi = null;
      for (var i = 0; i < parts.length && pi == null; i++) if (parts[i].type !== 'choice') pi = i;
    }
    if (pi == null) return;
    S.taskInputs[pi] = v; S.calcPart = pi;
  }

  /* The label for the button that opens the case, wherever it is offered. */
  function caseCtaLabel(mode) {
    if (mode === 'full' && S.case && S.case.mode === 'diag') {
      return 'Continue the case: step ' + ((S.case.finished ? caseApi().diagSteps.length : S.case.step) + 1);
    }
    if (caseInProgress() && (S.case.mode === mode || (mode === 'full' && S.case.mode === 'diag'))) {
      return 'Continue the case: step ' + (S.case.step + 1);
    }
    return mode === 'diag' ? 'Quick diagnostic' : 'Work the case';
  }

  function caseMoney(v) { var C = caseApi(); return C ? C.money(v) : String(v); }
  /* In a table the £ is in the column heading, as it is on a trial balance,
     which keeps three columns inside a phone's width. */
  function caseFig(v) { return Number(v).toLocaleString('en-GB', { maximumFractionDigits: 2 }); }

  function caseSourceHtml() {
    var C = caseApi();
    var drT = 0, crT = 0;
    var rows = C.accounts.filter(function (a) { return a.dr != null || a.cr != null; }).map(function (a) {
      drT += a.dr || 0; crT += a.cr || 0;
      return '<tr><th scope="row">' + esc(a.label) + '</th>' +
        '<td class="a3-num">' + (a.dr != null ? esc(caseFig(a.dr)) : '') + '</td>' +
        '<td class="a3-num">' + (a.cr != null ? esc(caseFig(a.cr)) : '') + '</td></tr>';
    }).join('');
    var open = S.case.srcOpen;
    return '<details class="a3-case-src"' + (open ? ' open' : '') + '>' +
      '<summary class="a3-case-src-s" data-a3="casesrc">Trial balance and year-end notes</summary>' +
      '<div class="a3-case-src-b">' +
        '<p class="a3-p">' + esc(C.intro) + '</p>' +
        '<div class="a3-tablewrap"><table class="a3-table a3-case-tb">' +
          '<caption class="a3-case-cap">Trial balance at ' + esc(C.yearEnd) + '</caption>' +
          '<thead><tr><th scope="col">Account</th><th scope="col" class="a3-num">Dr £</th><th scope="col" class="a3-num">Cr £</th></tr></thead>' +
          '<tbody>' + rows + '</tbody>' +
          '<tfoot><tr><th scope="row">Total</th><td class="a3-num">' + esc(caseFig(drT)) + '</td>' +
            '<td class="a3-num">' + esc(caseFig(crT)) + '</td></tr></tfoot>' +
        '</table></div>' +
        '<h3 class="a3-case-h3">Year-end notes</h3>' +
        '<ol class="a3-case-notes">' + C.notes.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ol>' +
      '</div></details>';
  }

  function caseTrackHtml() {
    var C = caseApi();
    var ids = caseStepIds();
    return '<ol class="a3-case-track" aria-label="Steps">' + ids.map(function (id, i) {
      var st = C.steps.filter(function (s) { return s.id === id; })[0];
      var done = !!S.case.res[id];
      var cur = i === S.case.step;
      return '<li class="a3-case-track-i' + (done ? ' is-done' : '') + (cur ? ' is-current' : '') + '"' +
        (cur ? ' aria-current="step"' : '') + '>' +
        '<span class="a3-case-track-n" aria-hidden="true">' + (done ? '✓' : st.n) + '</span>' +
        '<span class="a3-case-track-t">' + esc(st.short) + (done ? '<span class="a3-vh">, marked</span>' : '') + '</span></li>';
    }).join('') + '</ol>';
  }

  function caseScoreHtml(st, res) {
    return '<div class="a3-case-score" role="status" tabindex="-1">Step ' + st.n + ': ' + res.marks + ' of ' + res.max +
      ' app practice marks' + (res.ft ? ' (' + res.ft + ' follow-through)' : '') + '</div>';
  }

  function caseMiscHtml(res) {
    var C = caseApi();
    return Object.keys(res.misc || {}).map(function (m) {
      var M = C.misconceptions[m];
      var l = lessonById(M.lesson);
      return '<div class="a3-case-misc">' +
        '<h3 class="a3-case-misc-t">' + esc(M.title) + '</h3>' +
        '<p class="a3-case-misc-w">Where it showed: ' + esc(res.misc[m].join('; ')) + '</p>' +
        '<p class="a3-case-misc-p">' + esc(M.text) + '</p>' +
        (l ? '<p class="a3-case-misc-l">Lesson to revisit: ' + esc(l.title) + '</p>' : '') +
      '</div>';
    }).join('');
  }

  /* Typed boxes and choices, in the task's own markup. */
  function casePartsHtml(parts, res) {
    return '<div class="a3-parts">' + parts.map(function (p, pi) {
      var it = res ? res.items[pi] : null;
      var cls = it ? (it.ft ? ' is-ft' : it.mark ? ' is-right' : ' is-wrong') : '';
      var lid = 'a3-case-p' + pi;
      var h = '<div class="a3-part' + cls + '"><div class="a3-part-l" id="' + lid + '">' + md(p.label) + '</div>';
      if (p.type === 'choice') {
        h += '<div class="a3-part-opts" role="group" aria-labelledby="' + lid + '">' + p.options.map(function (o, oi) {
          var on = S.taskPicks[pi] === oi;
          var c = on ? ' on' : '';
          if (it && oi === caseApi().key.calc[p.id]) c = ' is-right';
          else if (it && on) c = ' is-wrong';
          return '<button class="a3-pill' + c + '" type="button" data-a3="taskpick" data-p="' + pi + '" data-o="' + oi + '"' +
            ' aria-pressed="' + (on ? 'true' : 'false') + '"' + (it ? ' disabled' : '') + '>' + esc(o) + '</button>';
        }).join('') + '</div>';
      } else {
        h += '<div class="a3-part-in"><input class="a3-input" inputmode="decimal" data-a3="taskinput" data-p="' + pi + '"' +
          ' value="' + esc(S.taskInputs[pi] == null ? '' : S.taskInputs[pi]) + '" placeholder="£"' +
          ' aria-labelledby="' + lid + '"' + (it ? ' disabled' : '') + '></div>';
      }
      if (it) {
        h += '<div class="a3-part-v">' + (it.ft ? 'Follow-through mark'
          : it.mark ? 'Correct'
          : 'Answer: ' + esc(p.type === 'choice' ? it.expected : caseMoney(it.expected))) + '</div>';
        if (it.note) h += '<p class="a3-part-exp">' + esc(it.note) + '</p>';
      }
      return h + '</div>';
    }).join('') + '</div>';
  }

  /* A grid step's marks, one line each, under the marked grid. */
  function caseItemsHtml(res) {
    return '<ul class="a3-case-items">' + res.items.map(function (it) {
      var cls = it.ft ? ' is-ft' : it.mark ? ' is-right' : ' is-wrong';
      var word = it.ft ? 'Follow-through mark' : it.mark ? 'Correct' : 'No mark';
      return '<li class="a3-case-item' + cls + '">' +
        '<span class="a3-case-item-l">' + esc(it.label) + '</span>' +
        '<span class="a3-case-item-v">' + word + '</span>' +
        (it.note ? '<span class="a3-case-item-n">' + esc(it.note) + '</span>' : '') + '</li>';
    }).join('') + '</ul>';
  }

  /* Step 4 works from the reader's own step 3, so it is printed for them:
     the lines that reach a statement, with the reader's figures where they
     extended them. */
  function caseOwnEtbHtml() {
    var C = caseApi();
    var g = C.extendGrid();
    var cells = (S.case.ans.extend || {}).cells || {};
    var body = g.rows.map(function (r, ri) {
      return '<tr><th scope="row">' + esc(r.label) + '</th>' + [4, 5, 6, 7].map(function (ci) {
        var v = r.given.indexOf(ci) !== -1 ? r.cells[ci] : C.amount(cells[ri + ':' + ci]);
        return '<td class="a3-num">' + (v == null ? '' : esc(isNaN(v) ? String(cells[ri + ':' + ci]) : caseFig(v))) + '</td>';
      }).join('') + '</tr>';
    }).join('');
    return '<div class="a3-tablewrap"><table class="a3-table a3-case-own">' +
      '<caption class="a3-case-cap">Your extended trial balance (step 3)</caption>' +
      '<thead><tr><th scope="col">Account</th>' + g.columns.slice(4).map(function (c) {
        return '<th scope="col" class="a3-num">' + esc(c) + '</th>'; }).join('') + '</tr></thead>' +
      '<tbody>' + body + '</tbody></table></div>';
  }

  function caseStepHtml() {
    var C = caseApi();
    var st = caseStep();
    var res = S.case.res[st.id] || null;
    var total = caseStepIds().length;
    var h = '<section class="a3-case-step" aria-labelledby="a3-case-step-h">' +
      '<h2 class="a3-case-step-h" id="a3-case-step-h" tabindex="-1">Step ' + st.n + ' of ' + total + ': ' + esc(st.title) + '</h2>' +
      '<p class="a3-p">' + esc(st.intro) + '</p>';
    if (st.id === 'calc') h += casePartsHtml(C.calcParts, res);
    else if (st.id === 'report') h += caseOwnEtbHtml() + casePartsHtml(C.reportParts, res);
    else {
      var grid = { entrygrid: st.id === 'post' ? C.postGrid() : C.extendGrid() };
      h += root.AATGrid ? root.AATGrid.entryHtml(grid, {
        prefix: 'a3', attr: 'data-a3', cells: S.egCells, showAnswers: !!res,
      }) : '';
    }
    if (res) {
      h += caseScoreHtml(st, res);
      if (st.id === 'post' || st.id === 'extend') h += caseItemsHtml(res);
      h += caseMiscHtml(res);
      var last = S.case.step >= total - 1;
      var nxt = last ? null : C.steps.filter(function (s) { return s.id === caseStepIds()[S.case.step + 1]; })[0];
      h += '<button class="a3-btn a3-btn-primary a3-wide" type="button" data-a3="casenext">' +
        (nxt ? 'Next: step ' + nxt.n + ', ' + esc(nxt.title.charAt(0).toLowerCase() + nxt.title.slice(1)) : 'See what to study next') + '</button>';
    } else {
      h += '<button class="a3-btn a3-btn-primary a3-wide" type="button" data-a3="casesubmit">Mark step ' + st.n + '</button>';
    }
    return h + '</section>';
  }

  /* The marks so far, over the steps this run of the case covers. */
  function caseTotals() {
    var t = { got: 0, max: 0, ft: 0 };
    caseStepIds().forEach(function (id) {
      var r = S.case.res[id];
      if (r) { t.got += r.marks; t.max += r.max; t.ft += r.ft; }
    });
    return t;
  }

  /* AFTER A FULL CASE WITH NOTHING TO GO BACK TO, a next step rather than a
     dead end: the next lesson on the FAPS path after the one the case is built
     on, passing over any the learner has completed — the path's own order and
     the same "done" the path shows, so it can never disagree with the path.
     Worked out each time the result is drawn: finish that lesson, come back,
     and the result names the one after it. When every later lesson is done
     there is no lesson to name, and the case says so and offers practice on
     the outcomes its steps are taught in instead. */
  function caseNextStep() {
    var C = caseApi();
    var order = [];
    allGroups().forEach(function (g) {
      if (g.unit === C.unit) (g.lessons || []).forEach(function (l) { order.push(l.id); });
    });
    return C.nextAfter(order, isDone);
  }
  function caseOutcomes() {
    var C = caseApi(), los = [], taught = C.taughtIn();
    allGroups().forEach(function (g) {
      if (g.unit !== C.unit || los.indexOf(g.outcome) !== -1) return;
      if ((g.lessons || []).some(function (l) { return taught.indexOf(l.id) !== -1; })) los.push(g.outcome);
    });
    return los.sort(function (a, b) { return a - b; });
  }
  function caseNextHtml(nx) {
    var C = caseApi();
    var src = lessonById(C.fromLesson);
    var after = 'after “' + esc(src ? src.title : C.fromLesson) + '”, the lesson this case is built on';
    var l = nx && nx.lesson ? lessonById(nx.lesson) : null;
    if (l) {
      return '<ol class="a3-case-recs"><li class="a3-case-rec a3-case-next">' +
        '<span class="a3-case-rec-t" id="a3-case-next-t">' + esc(l.title) + '</span>' +
        '<span class="a3-case-rec-w">Why this next: it is the next lesson in the FAPS path ' + after +
          (nx.skipped.length ? ', that you have not completed yet' : '') + '.' +
          (nx.step ? ' It teaches the work behind step ' + nx.step.n + ' of the case, “' + esc(nx.step.title) + '”.' : '') +
        '</span>' +
        '<button class="a3-btn a3-btn-primary" type="button" data-a3="caselesson" data-id="' + esc(l.id) + '"' +
          ' aria-describedby="a3-case-next-t">Open the next lesson</button></li></ol>';
    }
    var los = caseOutcomes();
    if (!nx || !los.length) return '';
    return '<ol class="a3-case-recs"><li class="a3-case-rec a3-case-next">' +
      '<span class="a3-case-rec-t" id="a3-case-next-t">Practice questions: Outcomes ' + esc(loList(los)) + '</span>' +
      '<span class="a3-case-rec-w">Why this next: you have completed every FAPS lesson ' + after +
        ', so there is no new lesson to open. These are the outcomes the case’s steps are taught in.</span>' +
      '<button class="a3-btn a3-btn-primary" type="button" data-a3="casepractice"' +
        ' aria-describedby="a3-case-next-t">Practise these outcomes</button></li></ol>';
  }

  function caseSummaryHtml() {
    var C = caseApi();
    var ids = caseStepIds();
    var diag = S.case.mode === 'diag';
    var t = caseTotals();
    var got = t.got, max = t.max, ft = t.ft;
    var rows = ids.map(function (id) {
      var st = C.steps.filter(function (s) { return s.id === id; })[0];
      var r = S.case.res[id];
      return '<tr><th scope="row">Step ' + st.n + ': ' + esc(st.title) + '</th>' +
        '<td class="a3-num">' + r.marks + ' of ' + r.max + (r.ft ? ' (' + r.ft + ' follow-through)' : '') + '</td></tr>';
    }).join('');
    var recs = C.recommend(ids.map(function (id) { return S.case.res[id]; }), S.case.mode);
    /* ONE PRIMARY ACTION. With a mark missed it is the first lesson the
       mistakes point to; on a clean diagnostic it is carrying on with the
       case; on a clean full case it is the next step below. Back and the
       rest stay, quieter. */
    var recFirst = recs.length && (!diag || got < max);
    var nextHtml = !diag && !recs.length ? caseNextHtml(caseNextStep()) : '';
    var recHtml = recs.length
      ? '<ol class="a3-case-recs">' + recs.map(function (r, i) {
          var l = lessonById(r.lesson);
          if (!l) return '';
          return '<li class="a3-case-rec"><span class="a3-case-rec-t">' + esc(l.title) + '</span>' +
            '<span class="a3-case-rec-w">Because of: ' + esc(r.why) + '</span>' +
            '<button class="a3-btn ' + (recFirst && i === 0 ? 'a3-btn-primary' : 'a3-btn-ghost') + '" type="button"' +
              ' data-a3="caselesson" data-id="' + esc(r.lesson) + '">Open the lesson</button></li>';
        }).join('') + '</ol>'
      : '<p class="a3-p">Nothing in this case points you back to a lesson.</p>' + nextHtml;
    var back = S.case.from === 'lesson' ? 'Back to the path' : 'Back to practice';
    var backPrimary = !recFirst && !nextHtml && !diag;
    return '<section class="a3-case-sum" aria-labelledby="a3-case-sum-h">' +
      '<h2 class="a3-case-step-h" id="a3-case-sum-h" tabindex="-1">' +
        (diag ? 'Quick diagnostic: what to study next' : 'Case finished: what to study next') + '</h2>' +
      '<div class="a3-tablewrap"><table class="a3-table a3-case-marks">' +
        '<caption class="a3-case-cap">Marks by step</caption>' +
        '<tbody>' + rows + '</tbody>' +
        '<tfoot><tr><th scope="row">Total</th><td class="a3-num">' + got + ' of ' + max + (ft ? ' (' + ft + ' follow-through)' : '') + '</td></tr></tfoot>' +
      '</table></div>' +
      '<p class="a3-done-note">These are this app\'s practice marks for one practice case, not AAT marks, and they do not predict an assessment result.' +
        (ft ? ' A follow-through mark is an app practice mark for carrying your own earlier figure forward correctly; it is not official marking.' : '') + '</p>' +
      '<h3 class="a3-case-h3">Suggested next</h3>' + recHtml +
      '<p class="a3-case-free">Suggestions only. Nothing is locked, and no lesson has been marked complete. ' +
        'This result is not saved: a lesson opened from here can bring you back to it, but closing or reloading the app clears it.</p>' +
      '<div class="a3-done-actions">' +
        (diag ? '<button class="a3-btn ' + (recFirst ? 'a3-btn-ghost' : 'a3-btn-primary') + '" type="button" data-a3="casecontinue">Carry on with steps 3 and 4</button>' : '') +
        '<button class="a3-btn ' + (backPrimary ? 'a3-btn-primary' : 'a3-btn-ghost') + '" type="button" data-a3="caseexit">' + back + '</button>' +
        (diag ? '' : '<button class="a3-btn a3-btn-ghost" type="button" data-a3="caserestart">Work the case again</button>') +
      '</div></section>';
  }

  /* ── Back to the result, from a lesson opened there ─────────────────────────
     Only in that lesson, and only while the result it came from is still the
     one in memory. Not a global button: any other way into a lesson clears the
     link (startLesson), so normal lesson navigation is untouched. */
  function caseLinkLive() {
    return !!(S.caseLink && S.caseLink.lesson === S.lessonId && S.case && S.case.finished && caseApi());
  }
  function caseReturnHtml() {
    if (!caseLinkLive()) return '';
    var t = caseTotals();
    return '<div class="a3-casereturn">' +
      '<button class="a3-btn a3-btn-ghost" type="button" data-a3="casereturn">' +
        '<span aria-hidden="true">← </span>Back to case result</button>' +
      '<span class="a3-casereturn-m">' + esc(caseApi().business) + ': ' + t.got + ' of ' + t.max +
        ' app practice marks. Not saved.</span>' +
    '</div>';
  }

  function renderCase() {
    var C = caseApi();
    if (!C || !S.case) { S.screen = 'path'; return renderPath(); }
    var diag = S.case.mode === 'diag';
    var ids = caseStepIds();
    var pct = Math.round((Object.keys(S.case.res).filter(function (id) { return ids.indexOf(id) !== -1; }).length / ids.length) * 100);
    var h = '<div class="a3-root a3-reading' + fresh() + '">' +
      '<div class="a3-lessonbar">' +
        '<button class="a3-ctx-back" type="button" data-a3="caseexit" aria-label="Leave the case">' +
          '<span aria-hidden="true">←</span></button>' +
        '<div class="a3-lessonbar-tx">' +
          '<div class="a3-lessonbar-t">' + (diag ? 'Quick diagnostic' : 'Applied case') + '</div>' +
          '<div class="a3-lessonbar-m">' + esc(C.business) + ' · practice case</div>' +
        '</div>' +
        '<div class="a3-lessonbar-n">' + pct + '%</div>' +
      '</div>' +
      '<div class="a3-lessonbar-p"><span style="width:' + pct + '%"></span></div>' +
      '<article class="a3-sheet a3-case' + fresh() + '">' +
        caseTrackHtml() + caseSourceHtml() +
        (S.case.step >= ids.length ? caseSummaryHtml() : caseStepHtml()) +
      '</article></div>';
    return h;
  }

  /* ── Mount and events ────────────────────────────────────────────────────── */
  function html() {
    /* The guard is drawn OVER whatever screen is underneath rather than
       replacing it, so the paper — the question, the clock, how far through it
       is — is still there behind the dialog. A reader deciding whether to walk
       out of a mock is deciding about what is on the screen, and replacing it
       with a full-screen question takes away the thing they are weighing. */
    return screenHtml() + calcSurface() + (S.confirmExit ? exitGuard() : '');
  }

  /* THE CALCULATOR IS A SIBLING OF THE SCREEN, NOT A CHILD OF IT.

     It is position:fixed, and a fixed element is positioned against the
     VIEWPORT only while no ancestor carries a transform — an ancestor that does
     becomes the containing block instead. Both entrance animations here end on
     a transform and run with `fill-mode: both`, which keeps that value after
     they finish, so a calculator rendered inside the question card was pinned
     to the CARD's bottom-right corner: on top of the Check button, halfway up
     the screen, every time a new question was painted. It only looked right
     after the first tap, because toggling it does not change posKey and so does
     not re-run the animation.

     Rendering it out here, beside the exit guard, is the fix that cannot come
     back: nothing between it and the page root is ever transformed. */
  function calcSurface() {
    if (S.screen === 'case') return caseCalcOffered() ? calcHtml(true) : '';
    if (S.screen === 'quiz' || (S.screen === 'lesson' && S.phase === 'check')) {
      var q = currentQuestions()[S.qIdx];
      return calcOffered(q) ? calcHtml(calcPastes(q)) : '';
    }
    if (S.screen === 'lesson' && S.phase === 'teach') {
      var l = lessonById(S.lessonId);
      var c = ((l && l.cards) || [])[S.cardIdx] || {};
      var w = c.worked;
      /* The try-it appears only once every step has been revealed, and goes
         once it has been marked. */
      /* The try-it has a box, so it keeps the paste button. */
      if (w && w.tryIt && S.revealed >= (w.steps || []).length && S.tryResult === null) return calcHtml(true);
    }
    return '';
  }

  function screenHtml() {
    if (S.screen === 'gloss') return renderGlossary();
    if (S.screen === 'flash') return renderFlash();
    if (S.screen === 'lesson') return renderLesson();
    if (S.screen === 'practice') return renderPractice();
    if (S.screen === 'quiz') return renderQuiz();
    if (S.screen === 'done') return renderDone();
    if (S.screen === 'case') return renderCase();
    if (S.screen === 'review') return S.reviewIdx === null ? renderReview() : renderReviewQ();
    if (S.screen === 'units') return unitKeys().length > 1 ? renderUnits() : renderPath();
    return renderPath();
  }

  /* ── Leaving a timed paper ──────────────────────────────────────────────────
     Precise about what actually goes, because a warning that overstates the
     loss is one readers learn to click through. The paper goes: it is never
     graded, so there is no percentage, no outcome-by-outcome report and no
     review, and it does not count towards the best-of. The questions already
     answered do NOT go — mocknext records each one as it passes, so they are
     already in the practice record and in the mistakes backlog. */
  function exitGuard() {
    return '<div class="a3-guard" role="presentation">' +
      '<div class="a3-guard-box" role="alertdialog" aria-modal="true" ' +
        'aria-labelledby="a3-guard-t" aria-describedby="a3-guard-d">' +
        '<h2 class="a3-guard-h" id="a3-guard-t">Leave the timed paper?</h2>' +
        '<p class="a3-guard-p" id="a3-guard-d">Your answers on this paper will be lost. ' +
          'A timed paper cannot be resumed, so it will not be marked and there will be no result and no review.</p>' +
        '<p class="a3-guard-note">Nothing on this paper has been marked or added to your practice record yet — ' +
          'that only happens when you submit it.</p>' +
        '<div class="a3-guard-actions">' +
          '<button class="a3-btn a3-btn-primary" data-a3="exitcancel" type="button">Stay in the paper</button>' +
          '<button class="a3-btn a3-btn-quiet" data-a3="exitconfirm" type="button">Leave and lose it</button>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  /* Where the reader is, as a single comparable string. Cards are long enough
     to scroll now, so advancing to the next one has to put them back at the
     top — otherwise a new card opens halfway down its own text.

     Keyed on POSITION, not on every render. Revealing a worked-example step,
     picking an option or submitting an answer all re-render, and none of them
     should yank the page to the top while the reader is mid-card. */
  function posKey() {
    return [S.screen, S.unit, S.lessonId, S.phase, S.cardIdx, S.qIdx, S.reviewIdx, S.mockSummary ? 's' : '',
      S.screen === 'case' && S.case ? S.case.mode + S.case.step : ''].join('|');
  }
  var _lastPos = null;

  function restoreScroll(el) {
    if (typeof window === 'undefined' || !window.scrollTo) return;
    /* Returning to the path: put the lesson just left back under the reader's
       eye rather than sending them to the top of a 21-node track. */
    /* Back to the list of questions: put the one just read under the reader's
       eye. Working down a paper of twenty-four means returning to this list
       twenty-four times, and each return to the top costs the place. */
    if (S.screen === 'review' && S.reviewIdx === null && S.reviewLast !== null) {
      var row = el.querySelector('[data-a3="reviewq"][data-i="' + S.reviewLast + '"]');
      if (row && row.scrollIntoView) { row.scrollIntoView({ behavior: 'instant', block: 'center' }); return; }
    }
    if (S.screen === 'path' && S.lessonId) {
      var node = el.querySelector('[data-a3="open"][data-id="' + S.lessonId + '"]');
      if (node && node.scrollIntoView) {
        node.scrollIntoView({ behavior: 'instant', block: 'center' });
        return;
      }
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  /* ── Animate on MOVEMENT, not on every repaint ─────────────────────────────
     The screen and the card each carried an entrance animation — a 320ms fade
     and rise — applied unconditionally. Every render replaces the whole DOM, and
     a render happens on every click: picking an option, choosing a pill,
     revealing a step, typing into a task and then choosing a pill again. So the
     page re-performed its entrance each time the reader touched anything, which
     is the single loudest way an interface can feel cheap.

     `posKey()` already knew the difference — it is what decides whether to
     restore the scroll position — so the same answer now decides whether
     anything animates. Computed BEFORE the paint, because the class has to be
     in the markup that is about to be written. */
  var _fresh = true;
  function mount(el) {
    /* A mock's clock is an interval, and suspend() stops it when the reader
       switches subject — otherwise it goes on ticking towards a finish() that
       would paint a Level 3 result over whatever subject is on screen.
       Coming back has to pick it up again, and has to notice that the paper
       may have run out while it was away: mockEndsAt is an absolute time, so
       the clock does not pause just because nothing was watching it. */
    if (isMock() && S.screen === 'quiz') {
      if (mockLeft() <= 0) { stopMockClock(); S.mockOver = true; finish(); }
      else if (!_mockTimer) startMockClock();
    }
    var k = posKey();
    _fresh = k !== _lastPos;
    savePos();
    el.innerHTML = html();
    wire(el);
    if (_fresh) {
      _lastPos = k;
      restoreScroll(el);
    }
    /* Consumed, not read: the flag has to survive exactly one repaint. Leaving
       it set would drag the page down again on every subsequent click — the
       calculator keys, a pill, anything — which is the same defect as animating
       on every repaint, in a different medium. */
    if (S.scrollToNext) { S.scrollToNext = false; scrollNextIntoView(el); }
    /* This module repaints itself without going back through app.js's
       render(), so the platform back button is kept in step from here too. */
    if (root.AATNav) root.AATNav.sync();
    ensureGuardKeys();
    /* Focus moves to the SAFE choice, not the destructive one. A reader who
       taps back and then hits Enter out of habit should stay in the paper.
       This also puts focus inside the dialog, which is what a screen reader
       needs to announce it. */
    /* THE CASE MOVES FOCUS TO WHAT JUST CHANGED. Marking a step replaces the
       button that was pressed with the marks, and moving on replaces the whole
       step, so without this a keyboard or screen-reader user is left on the
       document body. Consumed, like scrollToNext, so it acts once. */
    if (S.caseFocus && (S.screen === 'case' || S.screen === 'lesson') && el.querySelector) {
      var cf = el.querySelector(S.caseFocus);
      S.caseFocus = null;
      if (cf && cf.focus) { try { cf.focus(); } catch (e) {} }
    }
    if (S.confirmExit && el.querySelector) {
      var stay = el.querySelector('[data-a3="exitcancel"]');
      if (stay && stay.focus) { try { stay.focus(); } catch (e) {} }
    }
    /* THE SEARCH BOX GETS ITS CARET BACK. Typing into the glossary filters the
       list, which means a repaint, which means the input the reader is typing
       into is replaced by a new one — and a new input is not focused and holds
       no caret. Without this the box takes exactly one character and then
       silently stops accepting them, which reads as the keyboard breaking.

       Only while there is something in it: focusing an empty box on arrival
       would open the keyboard over the glossary on every phone, on a screen
       whose point is to be read. */
    if (S.screen === 'gloss' && S.glossQuery && el.querySelector) {
      var box = el.querySelector('.a3-glossin');
      if (box && box.focus) {
        try {
          box.focus();
          /* To the end, not to the start — which is where a fresh input puts
             it, and which would type the next character in front of the last. */
          if (box.setSelectionRange) box.setSelectionRange(box.value.length, box.value.length);
        } catch (e) {}
      }
    }
  }
  function fresh() { return _fresh ? ' is-fresh' : ''; }
  var _host = null;
  function rerender() { if (_host) mount(_host); }

  /* ── The platform back button ───────────────────────────────────────────────
     Same contract as Level 1: `atRoot` says whether there is anywhere left to
     go back to inside this module, and `back` takes the step the on-screen
     back button takes — the mock's guard included. */
  /* LEVEL 3 HAS ONE MORE SCREEN THAN LEVEL 1: the unit picker sits above the
     path, and the path's own back button carries `tounits` — but only when
     there is more than one unit to choose between. With a single unit the
     path IS the root and renders no back control at all, so the gesture must
     not invent one. Both cases are read from the same source the button
     reads. */
  function pathHasBack() { return unitKeys().length > 1; }
  function atRoot() {
    if (S.confirmExit) return false;
    if (S.screen === 'units') return true;
    if (S.screen === 'path') return !pathHasBack();
    return false;
  }
  /* THE ACTION EACH SCREEN'S OWN BACK BUTTON CARRIES, screen by screen.

     The first version delegated everything to `exit`, which is written for
     leaving a RUN and recomputes the same screen when it is already on the
     picker — so back from the practice picker did nothing at all and the
     reader pressed it twice to leave the app. Mapping the screens is what
     makes the gesture and the button provably the same thing: each entry here
     is the `data-a3` value on that screen's back control. */
  var BACK_ACTION = {
    lesson:   'exit',
    practice: 'topath',
    quiz:     'exit',
    done:     'topath',
    gloss:    'topath',
    case:     'caseexit',
    /* A flashcard run backs out to the glossary it was started from, not to
       the path: leaving a run is not leaving the vocabulary. */
    flash:    'gloss',
  };
  function back() {
    if (S.confirmExit) { S.confirmExit = false; return rerender(); }
    if (S.screen === 'units') return;
    if (S.screen === 'path') {
      if (!pathHasBack()) return;
      return handle('tounits', null, null);
    }
    /* Review is two screens behind one name: the list, and one question out of
       it. */
    if (S.screen === 'review') {
      return handle(S.reviewIdx === null ? 'reviewback' : 'reviewlist', null, null);
    }
    var a = BACK_ACTION[S.screen];
    if (!a) { S.screen = 'path'; return rerender(); }
    return handle(a, null, null);
  }

  /* A practice run is a shuffled slice of the bank. Ten is enough to be
     informative and short enough to actually finish; a mixed run draws across
     every outcome so it cannot be answered from one lesson's vocabulary. */
  var PRACTICE_LEN = 10;

  /* ── Drawing a mixed run to the exam's own weighting ───────────────────────
     A mixed run used to be a uniform sample of the pool, which quietly made the
     pool's composition the syllabus. It was not the same shape: Outcome 5 is
     10% of the assessment and was 15% of the pool, Outcome 2 is 30% and was
     26%. A reader working through mixed runs was over-practising the smallest
     outcome and under-practising the largest, and neither of those numbers is
     visible from inside a run.

     Weighting the DRAW rather than the pool is the fix that keeps working.
     Question counts drift every time anything is written; the weightings come
     from the syllabus and change only when AAT changes them. Balancing the pool
     would be a one-off correction that starts going stale immediately.

     SYSTEMATIC SAMPLING, not largest remainder. Ten questions cannot be split
     25/30/20/15/10 exactly, and how the leftover seats are handed out decides
     whether the weighting is honoured on average or only on paper. Largest
     remainder is deterministic: with these weightings it awards the spare seat
     to Outcome 1 in EVERY run, so Outcome 1 is permanently 30% of practice
     against 25% of the exam and Outcome 4 permanently 10% against 15%. Fixing
     one bias by installing another, quietly.

     One uniform draw, carried across the cumulative shares, has neither
     problem. Each outcome's seat count is the difference between two floors of
     its running total offset by that draw, which makes the expected count
     exactly its share, and makes the seats always sum to n because the last
     floor is n and the first is zero. A ten-question run comes out 2/3/2/2/1 or
     3/3/2/1/1 depending on the draw, and averages to 2.5/3/2/1.5/1.

     A shortfall in one outcome is redistributed rather than left as a gap: a
     run that asked for three and found two must still be ten questions long, or
     the score at the end is out of a different number than the reader thinks. */
  function drawWeighted(unitKey, n, tasksFirst, noWritten, keepRetired, onlyLos, onlyTypes) {
    /* WHY A MOCK STILL DRAWS FROM RETIRED QUESTIONS, and nothing else does.
       Everywhere else, "I know this" means stop asking me. A mock is the one
       place where honouring that would work against the reader: it is a
       rehearsal of a real paper at the real weighting, and the real paper has
       never heard of anything you put away. Drawing a mock from the shrunken
       pool would hand back a score against an easier exam than the one being
       sat — and, at the far end, an outcome with every question retired could
       not fill its seats at all, so the weighting itself would quietly stop
       holding. Keeping them in also means retirement can never hide a weakness
       from the one measure that is supposed to find it. */
    var bank = keepRetired ? practiceBank(unitKey) : livePool(unitKey);
    /* WHY A MOCK HAS NO WRITTEN TASKS IN IT. A written task is marked by the
       reader against a rubric they can only see once the model answer is on
       screen — and a mock reveals nothing until the paper is over. Include one
       and there are two ways out, both wrong: show the model under exam
       conditions, or bank a task that scored nothing because there was no way
       to mark it. So the timed paper stays objectively marked, and written work
       lives in the practice runs, where the feedback loop it needs exists. */
    if (noWritten) bank = bank.filter(function (q) { return q.type !== 'written'; });
    /* NARROWING THE BANK IS THE WHOLE CHANGE. The seat allocation below
       re-normalises over the outcomes still represented in it, so a run over
       Outcomes 1 and 2 is weighted between those two in the same proportion
       the exam weights them against each other — rather than by how many
       questions each happens to have in the bank, which is an accident of how
       much has been written. */
    if (onlyLos && onlyLos.length) {
      /* Numbers, whatever the caller handed over: this is a public entry point
         as well as an internal one, and a set of strings filtering a bank of
         numbers matches nothing at all. */
      var want = {};
      onlyLos.forEach(function (x) { want[Number(x)] = 1; });
      bank = bank.filter(function (q) { return want[q.lo] === 1; });
    }
    /* NARROWING BY FORMAT, and it re-normalises exactly as narrowing by outcome
       does: the seat allocation below runs over the outcomes still represented
       in the bank, so a run of multiple choices alone is still weighted between
       the outcomes the way the exam weights them — rather than by how many
       multiple choices each outcome happens to have been written. */
    if (onlyTypes && onlyTypes.length) {
      var kind = {};
      onlyTypes.forEach(function (t) { kind[String(t)] = 1; });
      bank = bank.filter(function (q) { return kind[q.type || 'mcq'] === 1; });
    }
    var os = outcomes(unitKey).filter(function (o) {
      return bank.some(function (q) { return q.lo === o.n; });
    });
    if (!os.length) return shuffle(bank).slice(0, n);

    var total = os.reduce(function (a, o) { return a + (o.weighting || 0); }, 0);
    if (!total) return shuffle(bank).slice(0, n);

    var u = Math.random();
    var cum = 0, prev = Math.floor(u);
    var seats = os.map(function (o) {
      cum += n * (o.weighting || 0) / total;
      var upto = Math.floor(cum + u);
      var got = upto - prev;
      prev = upto;
      return { n: o.n, whole: got };
    });

    var pools = {};
    seats.forEach(function (s) {
      var p = shuffle(bank.filter(function (q) { return q.lo === s.n; }));
      /* A stable partition rather than a sort: the two halves stay shuffled
         within themselves, so a mock does not serve the same tasks in the same
         order every time it is sat. */
      if (tasksFirst) {
        p = p.filter(function (q) { return q.type === 'task'; })
             .concat(p.filter(function (q) { return q.type !== 'task'; }));
      }
      pools[s.n] = p;
    });

    var out = [];
    seats.forEach(function (s) { out = out.concat(pools[s.n].splice(0, s.whole)); });

    /* Anything the weighting could not fill, taken from whatever is left over,
       so the run is always the length it says it is. */
    if (out.length < n) {
      var rest = [];
      Object.keys(pools).forEach(function (k) { rest = rest.concat(pools[k]); });
      out = out.concat(shuffle(rest).slice(0, n - out.length));
    }
    return shuffle(out);
  }

  /* Draws the mock: the assessment's tasks first, then whatever else the
     weighting asks for until the paper is worth its marks.

     WHY THE FILL IS WEIGHTED TOO. Taking the tasks to weighting and then
     topping up at random would let the top-up undo the weighting it was
     drawn to — Outcome 5 is a tenth of the paper, and eight tasks cannot
     express a tenth on their own. The fill is drawn the same way, minus the
     questions already on the paper. */
  function drawMockPaper(unitKey) {
    var chosen = drawWeighted(unitKey, TASKS_PER_MOCK, true, true, true)
      .filter(function (q) { return q.type === 'task'; });
    var seen = {};
    chosen.forEach(function (q) { seen[q.id] = true; });

    /* TOPPING UP THE TASKS, and why the weighting has to give way here. Eight
       seats shared out at 25/30/20/15/10 asks Outcome 3 for 1.6 tasks and
       Outcome 5 for 0.8 — and an outcome cannot hand over a task it does not
       have. Weighting the tasks alone would then quietly deliver a seven-task
       paper whenever the thinner outcomes ran dry. The paper's SHAPE is the
       promise being kept; the fill below restores the weighting across the
       paper as a whole. Once every outcome carries enough tasks this loop
       stops finding anything to do. */
    if (chosen.length < TASKS_PER_MOCK) {
      var spare = shuffle(practiceBank(unitKey).filter(function (q) {
        return q.type === 'task' && !seen[q.id];
      }));
      for (var t = 0; t < spare.length && chosen.length < TASKS_PER_MOCK; t++) {
        seen[spare[t].id] = true;
        chosen.push(spare[t]);
      }
    }

    /* THE FILL CORRECTS THE WEIGHTING, it does not just extend the paper.
       Topping up the tasks above had to ignore the weighting to keep the paper
       at eight, which leaves the thin outcomes short — Outcome 3 came out at
       16.7% against an exam share of 20%. So the fill is greedy on the DEFICIT:
       each question goes to whichever outcome is furthest below its share right
       now. Drawing the fill to the weighting instead would preserve the skew
       the top-up introduced, because a proportional draw cannot undo one. */
    var outs = outcomes(unitKey).filter(function (o) { return o.weighting; });
    var wTotal = outs.reduce(function (a, o) { return a + o.weighting; }, 0);
    var byLo = {};
    outs.forEach(function (o) {
      byLo[o.n] = shuffle(practiceBank(unitKey).filter(function (q) {
        return q.lo === o.n && q.type !== 'task' && q.type !== 'written' && !seen[q.id];
      }));
    });

    /* GUARDED AGAINST AN EMPTY PAPER. A bank with no tasks in it — a stubbed
       one in a check, or a unit whose tasks have yet to be written — leaves
       `chosen` empty here, and c / 0 is NaN. Every comparison against NaN is
       false, so no outcome is ever picked, the loop breaks on its first pass
       and the reader is handed a paper of nothing. */
    function shareOf(n) {
      if (!chosen.length) return 0;
      var c = 0;
      chosen.forEach(function (q) { if (q.lo === n) c++; });
      return c / chosen.length;
    }

    var marks = chosen.reduce(function (a, q) { return a + maxMarks(q); }, 0);
    var guard = 0;
    while (marks < MOCK_MARKS && chosen.length < MOCK_MAX_QS && guard++ < MOCK_MAX_QS * 2) {
      var pick = null, worst = Infinity;
      outs.forEach(function (o) {
        if (!byLo[o.n].length) return;
        var gap = shareOf(o.n) - (o.weighting / wTotal);
        if (gap < worst) { worst = gap; pick = o.n; }
      });
      if (pick === null) break;
      /* NEAR THE TARGET, FIT RATHER THAN TAKE. Everywhere else the front of a
         shuffled queue is exactly right — it is what keeps two papers from
         being the same paper. But the last question decided the total, and
         taking whatever happened to be in front overshot by however much it was
         worth: 80, 81, 82, 83 marks against a panel that promises 80. So only
         when the front of the queue would overshoot does this look through the
         rest for the one that lands closest. It reorders at most the final pick
         or two, and leaves the shuffle doing its job for all the rest. */
      var pool = byLo[pick];
      var idx = 0;
      var need = MOCK_MARKS - marks;
      if (maxMarks(pool[0]) > need) {
        var bestGap = Math.abs(maxMarks(pool[0]) - need);
        for (var i = 1; i < pool.length && bestGap > 0; i++) {
          var gap2 = Math.abs(maxMarks(pool[i]) - need);
          if (gap2 < bestGap) { bestGap = gap2; idx = i; }
        }
      }
      var q = pool.splice(idx, 1)[0];
      seen[q.id] = true;
      chosen.push(q);
      marks += maxMarks(q);
    }

    return shuffle(chosen);
  }

  /* ── The timed mock ────────────────────────────────────────────────────────
     Everything a practice run is not. It runs to the clock the assessment
     actually allows, draws to the assessment's own weighting, reveals nothing
     until it is over, and reports by outcome at the end.

     WHY NO FEEDBACK UNTIL THE END. A practice run tells you immediately, which
     is right for learning and useless for rehearsal: knowing after every
     question how you are doing is exactly what the exam withholds, and it is
     the part readers find hardest. Answers can still be changed until the
     reader moves on — a pick is a pick, not a commitment — which is how the
     real computer-based assessment behaves.

     TASKS FIRST WITHIN EACH OUTCOME. Multi-part tasks are the shape the
     assessment is built from, and drawn at random they would be a twentieth of
     the paper. Taking them first inside each outcome's allocation gets every
     one of them onto a mock without disturbing the weighting by a single seat.

     LENGTH. The assessment's own duration, and enough questions that a reader
     has to pace themselves; a mock that can be finished in twenty minutes
     rehearses nothing about the ninety. */
  /* THE PAPER'S SHAPE — this app's, not AAT's. The specification gives each
     unit's duration and outcome weightings and no task or mark count (see
     mockPanelFacts). 8 tasks and 80 marks came from a published TPFB practice
     paper and are applied to every unit as app metadata; the reader is told
     so on the practice screen.

     WHY BOTH NUMBERS, AND NOT JUST A QUESTION COUNT. A count cannot describe
     this paper. When the bank held six tasks, "24 questions, tasks first" gave
     six of them and about 66 marks; the moment the bank grew to twelve, the
     same rule handed over twelve tasks and 85 marks, because tasks-first has
     no ceiling in it. The composition of the mock was quietly a function of how
     much content had been written, which is the one thing it must not be.

     So the paper is drawn to the assessment's own two numbers: TASKS_PER_MOCK
     tasks, then non-task questions until the paper is worth MOCK_MARKS. Adding
     content now changes WHICH tasks are drawn and never how many. */
  var TASKS_PER_MOCK = 8;
  var MOCK_MARKS = 80;
  /* A ceiling on the fill loop, not a target: without one, a bank that ran out
     of unused questions would spin. */
  var MOCK_MAX_QS = 60;

  function mockMinutes(unitKey) {
    var u = unitMeta(unitKey);
    return (u && u.assessment && u.assessment.durationMinutes) || 90;
  }
  /* "2 hr 30 min", not "150 min": the specification says "2 hours 30
     minutes", and a reader matching the two should not need arithmetic. */
  function durationText(mins) {
    var h = Math.floor(mins / 60), m = mins % 60;
    return (h ? h + ' hr' : '') + (h && m ? ' ' : '') + (m ? m + ' min' : '');
  }

  /* WHAT THE PRACTICE PAPER IS, SAID WITHOUT BORROWING AAT'S AUTHORITY.
     Verified against the published Level 3 Diploma specification (v5.13,
     September 2026, each unit's test specification table): the assessment
     time, the outcome weightings and the 70% pass mark. Not stated there for
     ANY unit: how many tasks the assessment has, or how many marks. So the
     duration is given as AAT's, and the 8 tasks / 80 marks this module sets
     are given as what they are — this app's own choice, first modelled on a
     published TPFB practice paper and applied to every unit. The syllabus
     records the same thing in `assessment.taskCountSource`. */
  function mockPanelFacts(unitKey) {
    var u = unitMeta(unitKey) || {};
    var a = u.assessment || {};
    return (a.durationMinutes ? durationText(a.durationMinutes) + ' is AAT\'s time for the ' + (u.code || '') + ' assessment. ' : '') +
      'This app sets the paper: ' + TASKS_PER_MOCK + ' multi-part tasks topped up with shorter questions to about ' +
      MOCK_MARKS + ' marks, drawn to AAT\'s outcome weightings. That shape is app practice, not a published AAT format. ' +
      'Nothing is marked until you submit.';
  }

  function startMock() {
    S.practiceUnit = activeUnit();
    S.practiceLo = 'mock';
    S.practiceQs = drawMockPaper(S.practiceUnit);
    S.practiceMissed = [];
    S.mockResults = [];
    S.mockMarks = 0;
    S.mockMax = 0;
    S.mockOver = false;
    S.mockDrafts = []; S.mockFlags = {}; S.mockVisited = { 0: true };
    /* Collapsed on a phone: thirty 44px buttons are five rows, and every
       question opens at the top of the page, so an open map would push each
       question half a screen down. The counts and "Review and submit" stay
       visible either way; one tap opens the grid and it stays open. */
    S.mockSpent = []; S.mockSpentBad = {}; S.mockSummary = false; S.mockMapOpen = !narrowScreen();
    S.mockMarked = false;
    S.mockEndsAt = Date.now() + mockMinutes(S.practiceUnit) * 60000;
    S.mode = 'mock';
    S.screen = 'quiz';
    S.qIdx = 0; S.score = 0;
    resetQState();
    startMockClock();
  }

  function narrowScreen() {
    try { return !!(root.matchMedia && root.matchMedia('(max-width: 600px)').matches); } catch (e) { return false; }
  }

  /* ── Moving round a timed paper ────────────────────────────────────────────
     Leaving a question SAVES it and grades nothing. The draft is the same
     snapshot the review replays (snapshotAnswer), including the shuffled
     option order, so a question returned to looks exactly as it was left —
     the same option in the same place, the same blank cell still blank and the
     same typed zero still zero. */
  function mockSaveCurrent() {
    if (!isMock() || S.screen !== 'quiz' || S.mockMarked) return;
    var i = S.qIdx;
    S.mockDrafts[i] = snapshotAnswer();
    if (S.qHidden) S.mockSpentBad[i] = true;
    /* Time on the submit summary is not time on the question behind it. */
    else if (S.qShownAt && !S.mockSummary) S.mockSpent[i] = (S.mockSpent[i] || 0) + Math.max(0, Date.now() - S.qShownAt);
    S.qShownAt = Date.now(); S.qHidden = false;
  }
  function mockGo(i) {
    var qs = currentQuestions();
    if (!isMock() || S.mockMarked || !(i >= 0 && i < qs.length)) return;
    mockSaveCurrent();
    S.qIdx = i;
    /* restoreAnswer() clears first, so a question never opened arrives blank
       rather than wearing the previous one's answers. */
    restoreAnswer(S.mockDrafts[i]);
    S.mockVisited[i] = true;
    S.mockSummary = false;
  }

  /* WHAT THE MAP SAYS ABOUT ONE QUESTION, from its draft alone — never from a
     grade, because there is none until the paper is submitted.

     'answered' — every part has something in it
     'partial'  — some parts do and some do not (multi-part types only)
     'blank'    — nothing at all

     A typed 0 is an answer and an empty box is not: `num` and AATGrid.amount
     both return null for an empty string and 0 for "0", which is the same
     distinction the marker draws. An entry grid is answered once any cell
     holds a figure, because a cell left empty is often the right answer
     there and the map cannot know which. */
  function mockState(q, a) {
    if (!q || !a) return 'blank';
    var t = q.type || 'mcq';
    if (!gaveAnswer(q, a)) return 'blank';
    var full = true;
    if (t === 'truefalse') full = Object.keys(a.tf || {}).length >= (q.statements || []).length;
    else if (t === 'gapfill') full = Object.keys(a.gaps || {}).length >= (q.gaps || []).length;
    else if (t === 'picklist') full = Object.keys(a.pl || {}).length >= (((q.picklist || {}).rows) || []).length;
    else if (t === 'task') {
      var G = root.AATGrid;
      full = (q.parts || []).every(function (p, pi) {
        if (p.type === 'choice') return a.taskPick && a.taskPick[pi] !== undefined;
        if (p.type === 'grid') {
          var cells = gridCells(p);
          return !!G && cells.length > 0 && cells.every(function (k) { return G.amount((a.eg || {})[k]) !== null; });
        }
        return num((a.taskIn || {})[pi]) !== null;
      });
    }
    return full ? 'answered' : 'partial';
  }
  /* The current question is read live from S, every other from its draft, so
     the map can never lag behind what is on screen once it is repainted. */
  function mockStates() {
    return currentQuestions().map(function (q, i) {
      return mockState(q, i === S.qIdx && !S.mockMarked ? snapshotAnswer() : S.mockDrafts[i]);
    });
  }
  var MOCK_STATE_WORD = { answered: 'answered', partial: 'partly answered', blank: 'not answered' };
  var MOCK_STATE_GLYPH = { answered: '●', partial: '◐', blank: '○' };
  function mockCellLabel(i, st) {
    return 'Question ' + (i + 1) + ', ' + MOCK_STATE_WORD[st] + (S.mockFlags[i] ? ', flagged' : '') +
      (i === S.qIdx && !S.mockSummary ? ', on screen' : '');
  }
  function mockCounts(states) {
    var c = { answered: 0, partial: 0, blank: 0, flagged: 0 };
    states.forEach(function (st, i) { c[st]++; if (S.mockFlags[i]) c.flagged++; });
    return c;
  }
  function mockCountsText(c, n) {
    return c.answered + ' of ' + n + ' answered' +
      (c.partial ? ' · ' + c.partial + ' partly' : '') +
      ' · ' + c.blank + ' not answered' +
      ' · ' + c.flagged + ' flagged';
  }

  /* THE QUESTION MAP. A row of numbered buttons, one per question, each saying
     its state THREE ways — a glyph, a class and the accessible name — so it
     survives greyscale, a screen reader and a reader who never learns the
     colours. Jumping is a button press, not a drag; every button is a real
     <button> and so takes Tab, Enter and Space with nothing added. */
  function mockMapHtml() {
    var qs = currentQuestions();
    var states = mockStates();
    var c = mockCounts(states);
    var h = '<nav class="a3-qmap" aria-label="Question map">' +
      '<div class="a3-qmap-head">' +
        '<button class="a3-qmap-toggle" type="button" data-a3="mockmap" aria-expanded="' + (!!S.mockMapOpen) + '"' +
          ' aria-controls="a3-qmap-grid">' +
          '<span class="a3-qmap-toggle-t">Question map</span>' +
          '<span class="a3-qmap-count">' + mockCountsText(c, qs.length) + '</span>' +
        '</button>' +
        '<button class="a3-btn a3-btn-ghost a3-qmap-submit" type="button" data-a3="mocksubmit">Review and submit</button>' +
      '</div>';
    if (S.mockMapOpen) {
      h += '<ol class="a3-qmap-grid" id="a3-qmap-grid">';
      states.forEach(function (st, i) {
        var cur = i === S.qIdx && !S.mockSummary;
        h += '<li><button class="a3-qmap-b is-' + st + (S.mockFlags[i] ? ' is-flagged' : '') + (cur ? ' is-current' : '') + '"' +
          ' type="button" data-a3="mockgo" data-i="' + i + '"' +
          (cur ? ' aria-current="step"' : '') +
          ' aria-label="' + esc(mockCellLabel(i, st)) + '">' +
          '<span class="a3-qmap-n">' + (i + 1) + '</span>' +
          '<span class="a3-qmap-g" aria-hidden="true">' + MOCK_STATE_GLYPH[st] + (S.mockFlags[i] ? '⚑' : '') + '</span>' +
          '</button></li>';
      });
      h += '</ol>' +
        '<p class="a3-qmap-key" aria-hidden="true">● answered · ◐ partly · ○ not answered · ⚑ flagged</p>';
    }
    return h + '</nav>';
  }

  /* The map patched in place while the reader types, for the reason the clock
     is: a repaint per keystroke would take the caret out of the box. Only the
     current question's button and the counts can have changed. */
  function paintMockMap() {
    if (!isMock() || S.mockMarked || !_host || !_host.querySelector) return;
    var states = mockStates();
    var st = states[S.qIdx];
    var b = _host.querySelector('.a3-qmap-b[data-i="' + S.qIdx + '"]');
    if (b) {
      b.className = 'a3-qmap-b is-' + st + (S.mockFlags[S.qIdx] ? ' is-flagged' : '') + ' is-current';
      b.setAttribute('aria-label', mockCellLabel(S.qIdx, st));
      var g = b.querySelector && b.querySelector('.a3-qmap-g');
      if (g) g.textContent = MOCK_STATE_GLYPH[st] + (S.mockFlags[S.qIdx] ? '⚑' : '');
    }
    var cnt = _host.querySelector('.a3-qmap-count');
    if (cnt) cnt.textContent = mockCountsText(mockCounts(states), states.length);
  }

  /* THE SUMMARY BEFORE SUBMITTING. Shown in place of the question, not over
     it, so the clock keeps running visibly above it and nothing behind it can
     be typed into by accident. Every question that is not fully answered, and
     every flagged one, is a button straight back to it. */
  function mockSummaryHtml() {
    var qs = currentQuestions();
    var states = mockStates();
    var c = mockCounts(states);
    var notFull = [], flagged = [];
    states.forEach(function (st, i) {
      if (st !== 'answered') notFull.push(i);
      if (S.mockFlags[i]) flagged.push(i);
    });
    var jump = function (i) {
      return '<li><button class="a3-msum-q" type="button" data-a3="mockgo" data-i="' + i + '"' +
        ' aria-label="' + esc(mockCellLabel(i, states[i])) + ' — go to it">' +
        (i + 1) + '<span aria-hidden="true"> ' + MOCK_STATE_GLYPH[states[i]] + (S.mockFlags[i] ? '⚑' : '') + '</span></button></li>';
    };
    var h = '<section class="a3-msum" aria-labelledby="a3-msum-t">' +
      '<h2 class="a3-msum-h" id="a3-msum-t">Submit this paper?</h2>' +
      '<p class="a3-msum-p">' + mockCountsText(c, qs.length) + '.</p>';
    if (notFull.length) {
      h += '<p class="a3-msum-warn" role="note">' +
        (c.blank ? c.blank + (c.blank === 1 ? ' question has' : ' questions have') + ' no answer' : '') +
        (c.blank && c.partial ? ' and ' : '') +
        (c.partial ? c.partial + (c.partial === 1 ? ' is' : ' are') + ' only partly answered' : '') +
        '. Anything left blank is marked wrong when the paper is marked.</p>' +
        '<h3 class="a3-msum-sh">Not fully answered</h3><ol class="a3-msum-list">' + notFull.map(jump).join('') + '</ol>';
    } else {
      h += '<p class="a3-msum-p">Every question has an answer.</p>';
    }
    if (flagged.length) {
      h += '<h3 class="a3-msum-sh">Flagged for review</h3><ol class="a3-msum-list">' + flagged.map(jump).join('') + '</ol>';
    }
    h += '<p class="a3-msum-note">Submitting marks the whole paper once, in question order. ' +
      'Until then nothing is marked or saved to your practice record, and every answer can still be changed.</p>' +
      '<div class="a3-msum-actions">' +
        '<button class="a3-btn a3-btn-ghost" type="button" data-a3="mockback">Back to the paper</button>' +
        '<button class="a3-btn a3-btn-primary" type="button" data-a3="mockconfirm">Submit and mark</button>' +
      '</div></section>';
    return h;
  }

  /* THE ONE MARKING PASS. Every question, in the order the paper was drawn,
     graded once from its last saved draft by the same marker practice uses.
     An answer changed five times is counted once, as it was finally left; a
     question never opened is marked from an empty answer, which is wrong. */
  function markPaper() {
    if (S.mockMarked) return;
    var qs = currentQuestions();
    var unit = S.practiceUnit || activeUnit();
    S.mockResults = []; S.mockMarks = 0; S.mockMax = 0; S.score = 0; S.practiceMissed = [];
    qs.forEach(function (q, i) {
      restoreAnswer(S.mockDrafts[i] || null);
      var given = snapshotAnswer();
      var ok = gradeAnswer(q);
      var mk = awardMarks(q);
      S.mockMarks += mk.awarded; S.mockMax += mk.max;
      if (ok) S.score++; else S.practiceMissed.push(q);
      S.mockResults.push({ id: q.id, lo: q.lo, correct: ok, given: given, awarded: mk.awarded, max: mk.max,
        visited: !!S.mockVisited[i], flagged: !!S.mockFlags[i] });
      recordPractice(unit, q.lo, ok);
      recordQuestion(unit, q.id, ok);
      if (!S.mockSpentBad[i] && S.mockSpent[i]) recordPace(unit, q, 'mock', S.mockSpent[i]);
    });
    resetQState();
    S.mockMarked = true;
    S.mockSummary = false;
  }

  function isMock() { return S.mode === 'mock'; }

  /* THE CLOCK WRITES TO ONE TEXT NODE, and does not repaint.
     A once-a-second rerender would rebuild every input on the screen, which
     takes the caret out of whatever figure the reader is halfway through
     typing — and a task has six boxes to type into. So the tick reaches for the
     clock element and sets its text; the only repaint is the one at the end,
     when time runs out and there is nothing left to type into anyway.

     `querySelector` is guarded because the build checks drive the player
     through a stand-in element that has none: there the clock simply does not
     tick, which is correct — those runs are not against a wall clock. */
  /* ── Reading a card aloud ──────────────────────────────────────────────────
     ON EVERY CARD THAT HAS SOMETHING TO SAY. This began as a trial on one
     lesson, gated by a constant, because the question — is it worth having? —
     is a judgement about how it SOUNDS, which no amount of code review
     settles. It sounded right, so the constant is gone.

     WHAT REPLACED IT IS NOT "always on". The button is offered where there is
     prose to read and withheld where there is not, asked of the CARD rather
     than of the lesson: a card whose whole substance is a table produces no
     speech (see cardSpeech), and a Listen button that plays silence is worse
     than no button, because the reader cannot tell it from a fault. So the
     offer and the content are decided by the same function, and cannot
     disagree.

     WHY NOT REUSE app.js's. It has ninety lines of Web Speech API code already,
     and none of it is reachable: it lives inside that file's closure with
     nothing on `window`, and every utterance it builds is hard-wired to French
     — `getFrenchVoice()` filters on `fr`, and each one sets `lang = 'fr-FR'`.
     Level 3 needs English and its own module boundary, so it gets its own.

     EVERYTHING GOES THROUGH `root`, not `window`. In the browser `root` IS
     window, so this is the same object; in Node it is the module's exports,
     which is what lets the build check hand it a stub speech engine and assert
     what was said and when it was cancelled. The alternative — reaching for
     `window` directly — would make every one of those assertions impossible. */
  function speechEngine() { return root.speechSynthesis || null; }
  function canSpeak() { return !!(speechEngine() && root.SpeechSynthesisUtterance); }
  /* Asked in one place so the button, the handler and the cleanup cannot
     disagree about where this is switched on. Takes the CARD, not the lesson:
     what there is to say changes from one card to the next. */
  function speechOffered(card) {
    return canSpeak() && S.phase === 'teach' && cardSpeech(card).length > 0;
  }

  /* An English voice, preferring the British one this material is written in.
     Voices load asynchronously on most browsers, so this is asked for at speak
     time rather than cached at load — a cached null from the first paint would
     never recover. */
  function englishVoice() {
    var e = speechEngine();
    var voices = (e && e.getVoices) ? e.getVoices() : [];
    if (!voices.length) return null;
    return voices.find(function (v) { return v.lang === 'en-GB'; })
      || voices.find(function (v) { return String(v.lang).indexOf('en') === 0; })
      || null;
  }

  /* What a card SAYS, as opposed to what it shows.

     Only the prose is spoken: the heading, the paragraphs, the callout and the
     exam trap. The structural elements are not, and that is a decision rather
     than an omission — a four-column table read out row by row is worse than
     silence, and a formula becomes "gross equals net times one point two zero".
     Where one is present it is ANNOUNCED instead, so a listener knows to look
     rather than assuming they have heard the whole card.

     Built from the card data, never from the rendered HTML. Scraping the DOM
     would pick up the markup, the column headings repeated on every cell for
     the narrow layout, and the button itself. */
  function cardSpeech(c) {
    if (!c) return [];
    var out = [];
    var say = function (t) {
      var clean = String(t == null ? '' : t)
        .replace(/\*\*([^*]+)\*\*/g, '$1')      // bold markers are for the eye
        .replace(/(^|[^*])\*([^*]+)\*/g, '$1$2')  // and so is emphasis
        .replace(/\s+/g, ' ')
        .trim();
      if (clean) out.push(clean);
    };

    if (c.h) say(c.h);
    if (c.p) (Array.isArray(c.p) ? c.p : [c.p]).forEach(say);

    /* Announced, in the order they appear on the card, so "there is more here"
       arrives at the point the eye would reach it. */
    if (c.formula) say('There is a formula on screen.');
    /* Announced but not read out — a document is a grid of figures and reading
       one aloud has the same problem a table does. Named rather than called
       "a document", and worded exactly as Level 1 words it, because a listener
       moving between the two levels should not have to learn two phrasings for
       the same thing. scripts/check-speech.js holds both to it. */
    if (c.doc) {
      say('There is a ' + String(c.doc.title || c.doc.tag || 'document').toLowerCase() +
        ' on screen to look at.');
    }
    if (c.split) say('There are two lists on screen to compare.');
    /* TABLES ARE PASSED OVER IN SILENCE, not announced. Reading one aloud is
       worse than useless — a four-column grid becomes a stream of unanchored
       words — and announcing it turned out to be little better: on a card whose
       table IS the substance, "there is a table on screen" is an interruption
       that tells a listener nothing they did not already know from the prose
       around it. The prose on these cards introduces its own table; the table
       is there to be looked at. */
    if (c.example) say('There is a worked figure on screen.');
    if (c.flow) say('There is a sequence of steps on screen.');
    if (c.callout) say(c.callout.text);
    if (c.examtrap) say('Exam trap. ' + c.examtrap);
    if (c.worked) say('There is a worked example on screen to step through.');
    return out;
  }

  /* SPOKEN AS SENTENCES, NOT AS ONE UTTERANCE, and that is not a stylistic
     preference. iOS Safari cuts speech off after roughly fifteen seconds of a
     single utterance; the median card here is about eighty seconds of speech
     and the longest over three minutes, so one utterance per card would be
     truncated on every iPhone in the middle of the second paragraph. Queued
     sentences also give the pauses a reader expects, and let the stop button
     take effect within a sentence rather than at the end of the card. */
  function sentences(text) {
    /* No lookbehind — a regex literal with one is a parse error on Safari
       before 16.4, and because it is a literal the whole file dies at load,
       taking the entire Level 3 module with it. Mark each boundary, then
       split on the marker. */
    return String(text).replace(/([.!?])\s+/g, '$1\u0001').split('\u0001')
      .filter(function (x) { return x.trim(); });
  }

  function stopSpeaking() {
    var e = speechEngine();
    if (e && e.cancel) e.cancel();
    S.speaking = false;
    paintSpeakButton();
  }

  /* The button is repainted in place rather than by re-rendering, for the same
     reason the mock clock is: a repaint rebuilds the whole screen, and doing
     that from an utterance callback would fight whatever the reader is doing.
     Guarded because the build check drives this through an element that has no
     querySelector. */
  function paintSpeakButton() {
    if (!_host || !_host.querySelector) return;
    var el = _host.querySelector('.a3-speak');
    if (!el) return;
    /* The two spans are updated rather than the button's textContent, which
       would replace them with a bare string and take the narrow-screen layout
       with it. */
    var icon = el.querySelector && el.querySelector('.a3-speak-i');
    var label = el.querySelector && el.querySelector('.a3-speak-l');
    if (icon) icon.textContent = S.speaking ? '■' : '▶';
    if (label) label.textContent = S.speaking ? 'Stop' : 'Listen';
    if (el.classList) {
      if (S.speaking) el.classList.add('is-on'); else el.classList.remove('is-on');
    }
    el.setAttribute('aria-label', S.speaking ? 'Stop reading this card aloud' : 'Read this card aloud');
  }

  function speakCard(c) {
    var e = speechEngine();
    if (!e || !root.SpeechSynthesisUtterance) return;
    e.cancel();
    var lines = [];
    cardSpeech(c).forEach(function (t) { lines = lines.concat(sentences(t)); });
    if (!lines.length) return;

    var voice = englishVoice();
    var utterances = lines.map(function (line) {
      var u = new root.SpeechSynthesisUtterance(line);
      u.lang = 'en-GB';
      u.rate = 0.95;
      if (voice) u.voice = voice;
      return u;
    });
    /* Only the last one clears the flag. Attaching it to every utterance would
       end the run at the first full stop. */
    var last = utterances[utterances.length - 1];
    last.onend = last.onerror = function () { S.speaking = false; paintSpeakButton(); };
    S.speaking = true;
    paintSpeakButton();
    utterances.forEach(function (u) { e.speak(u); });
  }

  var _mockTimer = null;
  function stopMockClock() {
    if (_mockTimer && typeof clearInterval === 'function') clearInterval(_mockTimer);
    _mockTimer = null;
  }
  function startMockClock() {
    stopMockClock();
    if (typeof setInterval !== 'function') return;
    _mockTimer = setInterval(function () {
      if (!isMock() || S.screen !== 'quiz') { stopMockClock(); return; }
      if (mockLeft() <= 0) {
        stopMockClock();
        S.mockOver = true;
        finish();
        return rerender();
      }
      var el = _host && _host.querySelector && _host.querySelector('.a3-mockclock');
      if (!el) return;
      el.textContent = clock(mockLeft());
      if (mockLeft() < 5 * 60000 && el.classList) el.classList.add('is-low');
    }, 1000);
  }
  function mockLeft() { return Math.max(0, S.mockEndsAt - Date.now()); }
  /* Hours once there is more than one. A ninety-minute paper opening at "89:59"
     is readable but wrong-looking — nobody thinks of an exam as eighty-nine
     minutes — and "1:29:59" says what the reader is being given. */
  function clock(ms) {
    var t = Math.floor(ms / 1000);
    var h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, sec = t % 60;
    var mm = h ? (m < 10 ? '0' + m : String(m)) : String(Math.floor(t / 60));
    return (h ? h + ':' : '') + mm + ':' + (sec < 10 ? '0' : '') + sec;
  }

  /* Endless draws in batches rather than all at once: the bank is 440 questions
     and shuffling the lot to serve six of them is work nobody asked for. The
     top-up fires with one question left, so the reader never waits at a
     boundary they cannot see. */
  var ENDLESS_BATCH = 12;
  /* Mode-gated, not just practiceLo: `practiceLo` survives a finished endless
     run, so a LESSON opened afterwards answered isEndless() true — its nextq
     took the endless branch, qIdx ran past the checks, and finish() was never
     reached. A lesson could not be completed until something else happened to
     reset practiceLo. */
  function isEndless() { return S.mode === 'practice' && S.practiceLo === 'endless'; }
  /* A calibration run: ten questions that cannot be answered until the reader
     has said how sure they are. Mode-gated the same way isEndless is, and for
     the same reason — `practiceLo` outlives a finished run. */
  function isCalib() { return S.mode === 'practice' && S.practiceLo === 'calib'; }
  /* ── Cover-the-options ─────────────────────────────────────────────────────
     A run where the stem arrives on its own and the options are not in the
     page at all until the reader says they have an answer. Recognition is a
     different and much easier act than recall, and every multiple choice in
     this app has been quietly letting the second stand in for the first: four
     options are four hints, and a reader who could not have produced the
     answer can very often still point at it.

     MCQ ONLY, and that is narrower than this was first sketched as. The
     measurement only exists where the options could have RESCUED the reader,
     and a true/false question offers the same two words every time — covering
     them delays nothing and cues nothing, it just adds a tap. Numeric, entry
     grid and pick list questions are already blank-page by construction. Gap
     fill renders its options inline inside the sentence, so hiding them leaves
     a sentence full of holes: that is cloze recall, a different exercise, and
     bundling it here would make one mode mean two things.

     THE RUN IS DRAWN FROM MCQ ALONE rather than covering whatever multiple
     choices a mixed draw happened to contain. A weighted draw is about a third
     multiple choice, so a mixed covered run would do the thing it is named for
     on three or four questions out of ten — and the gap bucket needs eight
     readings before it will say anything, so the measurement would take three
     runs to arrive. The outcome weighting is kept; it is the format mix that
     narrows, which is what a format drill is. The exam rehearsal is the mock. */
  var COVER_TYPES = ['mcq'];
  /* Below this many live multiple choices the run is not offered at all. Half a
     full run: shorter than that and the thing on offer is not what its label
     says it is. */
  var COVER_MIN_N = 5;
  function isCovered() { return S.mode === 'practice' && S.practiceLo === 'covered'; }
  function coverable(q) { return COVER_TYPES.indexOf((q && q.type) || 'mcq') !== -1; }
  /* The options are absent from the page, not merely out of sight. Hidden text
     is still text: a reader can select it, a screen reader will read it, and a
     retrieval exercise that can be defeated by looking harder is not one. */
  function optionsHidden(q) {
    return isCovered() && coverable(q) && S.answered === null && !S.qRevealed;
  }
  /* WHICH QUESTIONS CARRY THE CONTROL AT ALL.

     Not a mock: nothing is revealed there, so there is no moment of finding
     out to be sure or unsure ahead of, and a paper is slow enough already.

     Not a lesson: a check inside a lesson is teaching, and the calibration
     claim is about practice.

     NOT A WRITTEN TASK, which is the one worth naming. It is submitted through
     `wrmark`, and `wrmark` is only reachable once the model answer has been
     revealed — so asking "how sure were you?" there asks a reader who is
     looking at the answer. There is no honest reading to take. */
  function confOffered(q) {
    if (isMock() || S.mode === 'lesson') return false;
    return ((q && q.type) || 'mcq') !== 'written';
  }

  /* More questions, excluding everything already served this run. When the
     unit's whole bank has been seen the set is allowed to start again — an
     endless run that quietly stopped being endless would be a worse answer than
     repetition. */
  function topUpEndless() {
    var pool = livePool(S.practiceUnit || activeUnit());
    var fresh = pool.filter(function (q) { return !S.endlessSeen[q.id]; });
    if (!fresh.length) { S.endlessSeen = {}; fresh = pool; }
    var add = shuffle(fresh).slice(0, ENDLESS_BATCH);
    add.forEach(function (q) { S.endlessSeen[q.id] = 1; });
    S.practiceQs = S.practiceQs.concat(add);
  }

  /* Ending an endless run. The done screen works out a percentage from the
     length of `practiceQs`, which for an endless run is however far the top-up
     happened to reach — so the set is trimmed to what was actually attempted
     before the result is drawn. A run left before anything was answered has no
     result worth showing and goes quietly back to the practice screen. */
  function endEndless() {
    var attempted = S.qIdx + (S.answered !== null ? 1 : 0);
    if (!attempted) { S.screen = 'practice'; return; }
    S.practiceQs = S.practiceQs.slice(0, attempted);
    finish();
  }

  function startPractice(lo) {
    /* Pinned at the start of the run. Everything downstream files its answers
       against this rather than against whatever unit happens to be active when
       the question is graded. */
    S.practiceUnit = activeUnit();
    /* RESOLVED HERE, NOT CARRIED AS A NAME. "sel" is what the button says; the
       run needs the numbers, and needs them fixed at the moment it starts —
       otherwise a reader who changes the set afterwards changes what a finished
       run says it was, and "retry" replays a different set from the one they
       just sat. */
    if (lo === 'sel') lo = loSel();
    if (Array.isArray(lo) && !lo.length) lo = 'mix';
    S.practiceLo = lo;
    /* The mistakes run is drawn in order, oldest miss last, rather than
       shuffled: a reader with thirty outstanding questions wants the ten they
       got wrong most recently, not ten at random from the whole backlog. */
    if (lo === 'missed') {
      S.practiceQs = missedQuestions(S.practiceUnit).slice(0, PRACTICE_LEN);
      S.practiceMissed = [];
      /* The early return skipped the streak reset below, so a mistakes run
         inherited — and kept incrementing — the previous run's streak. */
      S.streak = 0; S.bestStreak = 0;
      S.mode = 'practice';
      S.screen = 'quiz';
      S.qIdx = 0; S.score = 0;
      resetQState();
      return;
    }
    if (lo === 'refresh') {
      S.practiceQs = dueQuestions(S.practiceUnit).slice(0, PRACTICE_LEN);
    } else if (lo === 'endless') {
      S.endlessSeen = {};
      S.practiceQs = [];
      topUpEndless();
    } else if (lo === 'mix') {
      S.practiceQs = drawWeighted(S.practiceUnit, PRACTICE_LEN);
    } else if (lo === 'covered') {
      /* Weighted across the outcomes exactly as a mixed run is, over the
         multiple choices alone — see COVER_TYPES for why the format narrows
         and the weighting does not. */
      S.practiceQs = drawWeighted(S.practiceUnit, PRACTICE_LEN, false, false, false, null, COVER_TYPES);
    } else if (lo === 'calib') {
      /* Drawn exactly as a mixed run is. A calibration run is not a different
         set of questions, it is the same questions with a different thing asked
         first — and drawing it from anywhere narrower would measure how well
         the reader judges one corner of the unit. */
      S.practiceQs = drawWeighted(S.practiceUnit, PRACTICE_LEN);
    } else if (Array.isArray(lo)) {
      /* Drawn the way "all outcomes" is drawn, over the chosen few: the seats
         go by exam weighting rather than by bank size, so a reader who has
         read Outcomes 1 and 2 gets them in the proportion the paper will. */
      S.practiceQs = drawWeighted(S.practiceUnit, PRACTICE_LEN, false, false, false, lo);
    } else {
      var pool = livePool(S.practiceUnit).filter(function (q) { return q.lo === lo; });
      S.practiceQs = shuffle(pool).slice(0, PRACTICE_LEN);
    }
    S.practiceMissed = [];
    S.streak = 0; S.bestStreak = 0;
    S.mode = 'practice';
    S.screen = 'quiz';
    S.qIdx = 0; S.score = 0;
    resetQState();
  }

  function startLesson(id) {
    S.caseLink = null;
    S.mode = 'lesson';
    S.lessonId = id; S.screen = 'lesson'; S.cardIdx = 0; S.phase = 'teach';
    /* Resume the reading position if this is the lesson the reader left. */
    var pos = readPos();
    if (pos && pos.lessonId === id) {
      var pl = lessonById(id);
      var nCards = ((pl && pl.cards) || []).length;
      if (n0(pos.cardIdx) > 0 && pos.cardIdx < nCards) S.cardIdx = pos.cardIdx;
    }
    S.qIdx = 0; S.score = 0;
    /* Delegated rather than repeated. This function listed every per-question
       field by hand, which meant a new question type had to be remembered in
       two places, and the one that was forgotten would leak the previous
       lesson's answers into the first question of the next. */
    resetQState();
    S.revealed = 0; S.tryShown = false; S.tryInput = ''; S.tryResult = null;
  }
  function resetCardState() {
    S.revealed = 0; S.tryInput = ''; S.tryResult = null;
    if (_calc) _calc.reset();
  }
  function resetQState() {
    /* The stopwatch starts where every other per-question field is cleared, so
       a question type added later is timed without anyone remembering to time
       it. openReviewQ() reaches here too, through restoreAnswer() — which is
       harmless only because nothing on the review path reads the clock. */
    S.qShownAt = Date.now(); S.qHidden = false; S.qConf = null; S.confNudge = false;
    /* Cleared here rather than at the reveal, for the reason every other
       per-question flag is: a `qRevealed` that survived would uncover the whole
       rest of the run from the first question the reader asked about. */
    S.qRevealed = false; S.qRevealAt = 0;
    S.answered = null; S.picked = null; S.tfPicks = {}; S.gapPicks = {}; S.numInput = '';
    S._order = null; S._gapOrder = null;
    S.plPicks = {}; S.egCells = {}; S.calcCell = null; S._plOrder = null;
    /* S.calcOpen is deliberately NOT cleared: check-calculator.js §6 codifies
       that the pad stays available across questions the way a desk calculator
       stays on the desk — only its DISPLAY resets (below). */
    /* Three of these four are load-bearing and proved so: remove the reset of
       taskInputs, taskPicks or taskNudge and check-aat3-task.js §6 fails, with
       the next task arriving pre-filled, pre-selected, or already scolding the
       reader about blanks. `taskResults` is the exception — it is only ever
       read once a task is graded, and `answered` is set to null on the line
       above, so a stale value cannot reach the screen. It is cleared anyway
       rather than left lying about for whoever next changes that condition. */
    S.taskInputs = {}; S.taskPicks = {}; S.taskResults = null; S.taskNudge = false;
    S._taskOrder = null;
    S.wrText = ''; S.wrShown = false; S.wrTicks = {};
    /* The working goes with the question, the way it does on Level 2. A figure
       left on the display belongs to a sum the reader has finished with, and
       reading it as the start of the next one is how a wrong answer gets
       typed. MEMORY SURVIVES, deliberately: M+ is how a reader parks a subtotal
       across the parts of a task, and clearing it would make the memory keys
       useless for the only thing they are for. */
    S.calcPart = null;
    if (_calc) _calc.reset();
  }
  /* Marking one answer, for every question type, in one place.

     Each of the five grading handlers used to carry its own comparison. That
     was survivable while grading happened in exactly one situation; the timed
     mock grades in a second one — silently, when the reader moves on — and two
     copies of "is this right" drift apart the first time a type is added or a
     tolerance is changed. The handlers keep their own guards about WHEN to
     grade, which differ; what is right is decided here. */
  /* Grading, scoring and the sound that goes with it, in one place.

     There are five handlers that settle an answer — multiple choice, true or
     false, gap-fill, numeric and the multi-part task — and they were five
     identical copies of the same three lines. Adding a sixth thing to do to all
     of them by hand is how one of them ends up silent, which is a defect a
     reader notices and no check would: the question still grades. */
  /* THE PAGE-VISIBILITY LATCH. Bound once at module scope rather than per
     question: there is one document, the listener outlives every question on
     it, and a listener added per question is a leak with a growing cost. The
     three other files that watch this event — app.js, progress-sync.js and
     guitar-audio.js — bind the same way.

     Guarded because this module is also loaded in Node by the build checks,
     where there is no document at all. */
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') S.qHidden = true;
    });
  }

  /* What the stopwatch says, and whether it is worth believing.

     `mode` is passed rather than read from S because the mock banks its
     questions from a handler where S.mode is still 'mock' but the READING
     belongs to the question being left behind — and because naming it at the
     call site is what made the three call sites auditable at all. */
  function bankPace(q, mode) {
    if (S.qHidden || !S.qShownAt) return false;
    return recordPace(S.practiceUnit || activeUnit(), q, mode, Date.now() - S.qShownAt);
  }

  function settle(q) {
    /* NOTHING IS GRADED WHILE A TIMED PAPER IS BEING SAT. The submit buttons
       are not drawn in a mock, but a stale repaint or an Enter key is not a
       person, and feedback before submission is the one thing a timed paper
       must not give. */
    if (isMock()) return rerender();
    /* A CALIBRATION RUN CANNOT BE ANSWERED UNTIL THE READER HAS COMMITTED. The
       guard is here, in the one funnel every type grades through, rather than
       in each of the eight handlers — which is where it would have to be
       otherwise, and where one of them would eventually be forgotten. */
    if (isCalib() && confOffered(q) && !S.qConf) { S.confNudge = true; return rerender(); }
    S.confNudge = false;
    /* Banked BEFORE grading, not after: gradeAnswer on a multi-part task writes
       S.taskResults, and a reading taken after that is a reading of the
       marker's own work as well as the reader's. The difference is a
       millisecond and the principle is the whole point of a stopwatch. */
    /* A COVERED QUESTION IS ITS OWN PRESSURE, and files under its own mode for
       the reason a mock and a lesson check do: answering without the options in
       front of you is a different act from answering with them, and averaging
       the two produces a pace figure describing neither. What lands here is the
       WHOLE answer — stem to submit — so byLo, byType and byMode stay
       comparable with every other reading in the record. The part of it spent
       before the options were asked for is filed separately, by recordGap. */
    bankPace(q, S.mode === 'lesson' ? 'lesson'
      : (isCovered() && coverable(q)) ? 'covered' : 'practice');
    S.answered = gradeAnswer(q);
    if (S.answered) S.score++;
    beep(S.answered ? 'correct' : 'wrong');
    /* Grading is the one repaint that should move the page. The verdict and the
       explanation appear where the answer controls were, which on a phone puts
       the button that continues the run below the fold — so a reader finishes a
       question and the screen looks finished with them. Flagged here rather
       than done here, because the button does not exist until the repaint that
       follows. Not in a mock: nothing is revealed there, so nothing grows and
       the button never moves. */
    if (!isMock()) S.scrollToNext = true;
    return rerender();
  }

  /* Put the advance button at the bottom of the viewport. `block: 'end'` rather
     than 'center', because the reader's eye is on the explanation above it and
     the button is the destination, not the subject. */
  /* A run with no finish line can only offer the landmarks the reader builds
     themselves, so fifty right in a row and a hundred are marked. Only in
     ENDLESS: a bounded run has an end of its own to arrive at, and a ten
     question set cannot reach fifty anyway.

     Exact equality rather than a threshold, because the streak moves one at a
     time — so each milestone fires on the answer that reaches it and never
     again on the way past. The list of milestones is AATCelebrate's, so the
     three levels cannot come to disagree about which streaks are worth
     marking. */
  function markStreak() {
    if (!isEndless() || !root.AATCelebrate) return;
    if (root.AATCelebrate.AT.indexOf(S.streak) === -1) return;
    root.AATCelebrate.fire('a3', S.streak, S.streak + ' in a row');
  }

  function scrollNextIntoView(el) {
    if (typeof window === 'undefined' || !el || !el.querySelector) return;
    var b = el.querySelector('[data-a3="nextq"]');
    if (!b || !b.scrollIntoView) return;
    var calm = false;
    try { calm = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) {}
    try { b.scrollIntoView({ behavior: calm ? 'instant' : 'smooth', block: 'end' }); }
    catch (e) { try { b.scrollIntoView(false); } catch (e2) {} }
  }

  /* ── What a question is worth, and what this attempt earned ────────────────
   *
   * THE MOCK USED TO COUNT QUESTIONS. Every question scored one point whatever
   * its shape, and the pass mark — the assessment's own 70% — was applied to
   * questions-right over questions-asked. A real assessment marks by MARKS: a
   * six-row journal is not worth the same as one multiple choice, and getting
   * five of its six rows right is not worth nothing.
   *
   * Both halves of that mattered, and the second one made the app HARSHER than
   * the assessment it imitates. All-or-nothing on a six-row entry grid means a
   * reader who made one slip scored zero for the task, so the app could tell
   * somebody they had failed a paper the real marker would have passed. That is
   * the worst direction for a practice tool to be wrong in.
   *
   * WHAT A MARK IS, PER TYPE. One per independently right-or-wrong decision:
   * a statement in a true/false set, a gap, a row of a pick list or an entry
   * grid, a part of a multi-part task, a rubric point in a written answer.
   * Everything with a single answer — multiple choice, numeric, ordering, and
   * matching, which is graded as one arrangement — is one mark.
   *
   * THE ROW IS THE UNIT ON A GRID, not the cell, and that is deliberate: a
   * journal line with the right figure on the wrong side is one error, and
   * question-grid.js already grades a row as right only when every cell in it
   * matches. Both graders hand back `per`, so this needs nothing from them.
   *
   * S.score IS LEFT ALONE. It counts questions answered fully correctly, and
   * the streak, the outcome accuracy, the "most mistakes" ranking and the
   * accuracy-over-time chart are all built on it — "have I learned this" is a
   * yes-or-no question about a whole question. Marks are a second, parallel
   * total that only the mock reads. Mixing them would have quietly changed the
   * meaning of every practice figure in the app.
   */
  /* PURE, and separate from the marking, because the paper's total has to
     include questions the clock never reached. Those score nothing and were
     never graded — there is no answer state to read — but their marks are in
     the denominator, exactly as they would be on the day. A `max` derived
     inside the marking function could only ever total the questions that were
     answered, which would quietly rescale the paper to whatever the reader got
     through and hand a timed-out attempt a flattering percentage. */
  function maxMarks(q) {
    var t = (q && q.type) || 'mcq';
    if (t === 'truefalse') return (q.statements || []).length || 1;
    if (t === 'gapfill') return (q.gaps || []).length || 1;
    if (t === 'task') return (q.parts || []).length || 1;
    /* Row counts, not the shuffled view: shownPicklist reorders the rows and
       never adds or drops one, so the question itself is the safer source. */
    if (t === 'picklist') return ((q.picklist && q.picklist.rows) || []).length || 1;
    if (t === 'entrygrid') return ((q.entrygrid && q.entrygrid.rows) || []).length || 1;
    if (t === 'written') return qMarks(q);
    return 1;
  }

  function paperMarks(qs) {
    var t = 0;
    (qs || []).forEach(function (q) { t += maxMarks(q); });
    return t;
  }

  function awardMarks(q) {
    var t = (q && q.type) || 'mcq';
    var max = maxMarks(q), per;

    function tally(list) {
      var right = 0;
      (list || []).forEach(function (v) { if (v) right++; });
      /* Capped at the question's own total. A grader handing back more rows
         than the question declares would otherwise inflate the paper. */
      return { awarded: Math.min(right, max), max: max };
    }

    if (t === 'truefalse') {
      return tally((q.statements || []).map(function (st, i) { return S.tfPicks[i] === st.answer; }));
    }
    if (t === 'gapfill') {
      return tally((q.gaps || []).map(function (g, i) { return S.gapPicks[i] === g.answer; }));
    }
    if (t === 'task') {
      /* partCorrect is what gradeAnswer uses; the two must agree part for part
         or a task could be "wrong" while scoring full marks. */
      return tally((q.parts || []).map(partCorrect));
    }
    if (t === 'picklist') {
      per = root.AATGrid ? root.AATGrid.gradePicklist(shownPicklist(q), S.plPicks).per : null;
      return tally(per);
    }
    if (t === 'entrygrid') {
      per = root.AATGrid ? root.AATGrid.gradeEntry(q, S.egCells).per : null;
      return tally(per);
    }
    if (t === 'written') {
      /* Already granular: the reader ticks the rubric points they made, and
         each carries its own marks. */
      return { awarded: Math.min(wrAwarded(q), max), max: max };
    }
    /* One answer, one mark. */
    return { awarded: gradeAnswer(q) ? 1 : 0, max: max };
  }

  function gradeAnswer(q) {
    var t = (q && q.type) || 'mcq';
    if (t === 'mcq') return S.picked === q.ans;
    if (t === 'truefalse') {
      return (q.statements || []).every(function (st, i) { return S.tfPicks[i] === st.answer; });
    }
    if (t === 'gapfill') {
      return (q.gaps || []).every(function (g, i) { return S.gapPicks[i] === g.answer; });
    }
    if (t === 'numeric') {
      var g = num(S.numInput);
      return g !== null && Math.abs(g - q.answer) < 0.005;
    }
    if (t === 'task') {
      S.taskResults = (q.parts || []).map(partCorrect);
      return S.taskResults.length > 0 && S.taskResults.every(Boolean);
    }
    /* Both new types grade in question-grid.js rather than here. Three players
       render these tables and three copies of "is this row right" would drift
       the first time a tolerance or the blank-versus-zero rule changed. */
    /* SELF-ASSESSED, and the pass mark is the assessment's own. A written task
       has no key to compare against, so what "correct" means here is that the
       reader claimed at least 70% of the rubric — the same threshold the real
       paper is passed on. */
    if (t === 'written') return wrAwarded(q) >= qMarks(q) * 0.7;
    if (t === 'picklist') return !!(root.AATGrid && root.AATGrid.gradePicklist(shownPicklist(q), S.plPicks).right);
    if (t === 'entrygrid') return !!(root.AATGrid && root.AATGrid.gradeEntry(q, S.egCells).right);
    return false;
  }

  function finish() {
    var checks = currentQuestions();
    /* A TIMED PAPER IS MARKED HERE, ONCE. Whether the reader submitted or the
       clock ran out, the question on screen is saved first — it may be fully
       answered and never left — and then the whole paper goes through
       markPaper() in its original order. Nothing was graded before this. */
    if (S.mode === 'mock' && !S.mockMarked) {
      mockSaveCurrent();
      markPaper();
    }
    var pct = checks.length ? Math.round((S.score / checks.length) * 100) : 100;
    /* Practice earns XP but records no lesson result. A practice run is not a
       lesson attempt, and letting it write to data.lessons would mark nodes
       complete on the path for teaching the reader has never opened. */
    /* THREE MODES, TESTED BY NAME. This was `mode !== 'practice'`, which meant
       "a lesson" for as long as there were two modes; a mock reaching it would
       have written a lesson result under a null lesson id. A new mode must not
       be able to fall into the lesson branch by default. */
    var xpBefore = data.xp;
    if (S.mode === 'lesson') {
      var prev = rec(S.lessonId);
      data.lessons[S.lessonId] = { best: Math.max(pct, prev ? prev.best : 0) };
      data.xp += S.score * 5 + (pct >= 60 ? 20 : 0);
      /* The lesson is finished, so there is no reading position to come back to. */
      clearPos();
    } else if (S.mode === 'mock') {
      var mrec = practiceRec(S.practiceUnit || activeUnit());
      mrec.mocks = (mrec.mocks || 0) + 1;
      /* Best mock, as a percentage. Monotonic, so it merges between devices by
         the same MAX rule as everything else in this record. */
      mrec.mockBest = Math.max(mrec.mockBest || 0, pct);
      data.xp += S.score * 4;
    } else {
      data.xp += S.score * 3;
      practiceRec(S.practiceUnit || activeUnit()).runs++;
    }
    /* What this run just earned — the reward loop used to accrue invisibly. */
    S.lastXp = data.xp - xpBefore;
    save();
    /* The clock can run out while the guard is open — it keeps ticking, and its
       interval calls finish() directly. Without this the result screen would
       paint with "Leave the mock?" still sitting on top of it, offering to
       abandon a paper that has already been marked. */
    S.confirmExit = false;
    S.screen = 'done';
  }

  /* Out of a paper and back to the practice screen. Stopping the clock is the
     load-bearing half: an interval left running fires a finish() over whatever
     screen the reader has moved on to. */
  /* ── The guard's keyboard ───────────────────────────────────────────────────
     A dialog that says aria-modal="true" has to behave like one, and the first
     version did not: it listened on the backdrop, so Escape worked only while
     focus was still inside. Two presses of Tab put focus on the header's theme
     toggle — the dialog said the page behind it was inert while letting the
     reader walk straight out into it — and from there Escape reached nothing.

     So the listener is on the document, in the CAPTURE phase, and Tab cycles
     inside the box. Escape can only mean the safe choice: no dialog should
     destroy anything on a key pressed to make it go away. Installed once and
     inert whenever the guard is down, rather than added and removed around a
     screen that repaints every second — a listener whose removal depends on a
     later repaint is a listener that outlives its dialog.

     stopPropagation as well as preventDefault, so app.js's own key handling
     never sees a keystroke the dialog has answered. */
  var _guardKeysOn = false;
  function ensureGuardKeys() {
    if (_guardKeysOn || typeof document === 'undefined' || !document.addEventListener) return;
    _guardKeysOn = true;
    document.addEventListener('keydown', function (e) {
      if (!S.confirmExit) return;
      var box = _host && _host.querySelector && _host.querySelector('.a3-guard');
      if (!box) return;
      if (e.key === 'Escape' || e.key === 'Esc') {
        e.preventDefault(); e.stopPropagation();
        handle('exitcancel', box);
        return;
      }
      if (e.key !== 'Tab') return;
      var btns = box.querySelectorAll ? box.querySelectorAll('button') : null;
      if (!btns || btns.length < 2) return;
      e.preventDefault(); e.stopPropagation();
      var at = -1;
      for (var i = 0; i < btns.length; i++) if (btns[i] === document.activeElement) at = i;
      /* Focus outside the box — the reader clicked the header, which sits above
         the backdrop — is pulled back to the safe choice rather than advanced
         from nowhere. */
      var to = at < 0 ? 0 : (at + (e.shiftKey ? -1 : 1) + btns.length) % btns.length;
      if (btns[to] && btns[to].focus) { try { btns[to].focus(); } catch (err) {} }
    }, true);
  }

  function leaveMock() {
    stopMockClock();
    S.mode = 'practice';
    S.screen = 'practice';
    return rerender();
  }

  function wireCalcDrag(el) {
    /* Dragged by its screen — the one surface on the sheet that is not a key.
       Re-run on every mount because the sheet is rebuilt on repaint, and the
       shared helper puts a moved panel back where the reader left it. */
    if (!root.AATCalc || !root.AATCalc.draggable) return;
    root.AATCalc.draggable({
      key: 'aat3',
      panel: el.querySelector('.a3-calcsheet'),
      handle: el.querySelector('.a3-calcsheet .a3-calc-screen')
    });
  }

  function wire(el) {
    _host = el;
    wireCalcDrag(el);
    el.querySelectorAll('[data-a3]').forEach(function (n) {
      var act = n.getAttribute('data-a3');
      /* A <select> announces itself with `change`, not `click`, so it is wired
         here beside the text inputs rather than with the buttons below. */
      if (act === 'plpick') {
        n.addEventListener('change', function () {
          var r = +n.getAttribute('data-r');
          if (n.value === '') delete S.plPicks[r]; else S.plPicks[r] = +n.value;
          paintMockMap();
        });
        return;
      }
      if (act === 'egcell') {
        /* `calcCell` on the keystroke as well as on focus, for the same reason
           `calcPart` is: a soft keyboard can put a caret in a field without the
           focus order a desktop would give. */
        n.addEventListener('input', function () {
          S.egCells[n.getAttribute('data-c')] = n.value;
          S.calcCell = n.getAttribute('data-c');
          paintMockMap();
        });
        n.addEventListener('focus', function () { S.calcCell = n.getAttribute('data-c'); });
        return;
      }
      /* THE SEARCH BOX IS BOUND HERE, LIKE EVERY OTHER INPUT, and not in
         handle(). handle() is only ever reached from the click listener at the
         bottom of this function, so an `input` binding written there is never
         installed — the box takes text and nothing happens, which is a defect
         that looks exactly like a filter with no matches.

         AND IT DOES REPAINT ON THE KEYSTROKE, unlike the written task below:
         the point of typing here is to narrow the list, so the list has to be
         rebuilt. What that costs is the caret, and mount() puts it back — see
         the note at the end of it. */
      if (act === 'glossin') {
        n.addEventListener('input', function () { S.glossQuery = n.value; rerender(); });
        return;
      }
      if (act === 'wrinput') {
        /* No repaint on the keystroke. Every other input in this module is a
           short number; this is ten lines of prose, and rerendering would drop
           the caret to the end of it on every character typed. The word count
           is refreshed by the repaints that already happen — revealing,
           marking, moving on — which is often enough for a target. */
        n.addEventListener('input', function () { S.wrText = n.value; });
        return;
      }
      if (act === 'tryinput' || act === 'numinput' || act === 'taskinput') {
        /* KEPT IN STEP BY HAND, because this listener deliberately does not
           repaint: a rerender on every keystroke would put the caret back to
           the end of the box. So the button that grades this box is enabled
           and disabled here, from the same value the guard reads. */
        function syncCheck() {
          var pair = act === 'tryinput' ? 'trycheck' : act === 'numinput' ? 'numsubmit' : null;
          if (!pair) return;
          var btn = el.querySelector('[data-a3="' + pair + '"]');
          if (btn) btn.disabled = num(n.value) === null;
        }
        n.addEventListener('input', function () {
          if (act === 'tryinput') { S.tryInput = n.value; syncCheck(); }
          else if (act === 'numinput') { S.numInput = n.value; syncCheck(); }
          else {
            var pi = +n.getAttribute('data-p');
            S.taskInputs[pi] = n.value;
            /* Which box the calculator will fill. Recorded on the keystroke as
               well as on focus, because a soft keyboard can put a caret in a
               field without the focus order a desktop would give. */
            S.calcPart = pi;
            S.calcCell = null;
          }
          paintMockMap();
        });
        if (act === 'taskinput') {
          n.addEventListener('focus', function () {
            S.calcPart = +n.getAttribute('data-p');
            S.calcCell = null;
          });
        }
        n.addEventListener('keydown', function (e) {
          if (e.key === 'Enter') {
            e.preventDefault();
            var target = act === 'tryinput' ? 'trycheck' : act === 'numinput' ? 'numsubmit' : 'tasksubmit';
            var b = el.querySelector('[data-a3="' + target + '"]');
            if (b) b.click();
          }
        });
        return;
      }
      n.addEventListener('click', function (e) { handle(act, n, e); });
    });
  }

  /* GHOST-TAP GUARD. Advancing rerenders synchronously, so the second click
     of a double-tap lands on whatever new button now sits at the same
     coordinates — in a mock that grades the next, untouched question as
     blank, with no way back. Level 2 suppresses option clicks for 350ms
     after a transition (app.js), and this is the same rule for this module.
     Only trusted events are suppressed: the check scripts click
     programmatically, back to back, and must not be throttled. */
  var GUARD_MS = 350;
  var lastAdvanceAt = 0;
  var GUARDED_ACTS = { ans: 1, tf: 1, tfsubmit: 1, gap: 1, gapsubmit: 1,
    numsubmit: 1, taskpick: 1, tasksubmit: 1, trycheck: 1,
    /* The two table submits belong here for the same reason every other submit
       does: advancing repaints synchronously, so the second tap of a
       double-tap lands on whatever button has taken the same coordinates on
       the next question. */
    plsubmit: 1, egsubmit: 1, wrshow: 1, wrmark: 1, retire: 1,
    /* The reveal sits where the previous question's "Next question" button was
       a moment ago, so without this the second tap of a double-tap uncovers the
       next question's options before its stem has been read — which is the one
       thing this mode exists to prevent. */
    reveal: 1,
    /* The grade buttons sit where the flip button was a moment ago, which is
       the double-tap this guard exists for. */
    flashflip: 1, flashyes: 1, flashno: 1,
    mocknext: 1, nextq: 1, next: 1,
    /* "Submit and mark" sits under the finger that pressed "Review and
       submit" a moment ago; a double tap must not mark the paper. The map's
       own buttons (mockgo) are NOT guarded: the map does not move when a
       question changes, so a second tap lands on the same button, and a
       reader stepping along the map quickly must not have taps dropped. A
       jump still starts the guard, so it protects the options below it. */
    mockprev: 1, mockconfirm: 1,
    /* The case's "Next step" button takes the place of "Mark step" under the
       same finger, so a double tap must not skip the feedback it just drew. */
    casesubmit: 1, casenext: 1 };

  function num(v) {
    var s = String(v == null ? '' : v).replace(/[£,\s]/g, '');
    if (s === '' || isNaN(Number(s))) return null;
    return Number(s);
  }

  /* Written out rather than derived. A list of what makes a noise is a thing to
     read and argue with; a rule like "anything not ending in submit" is a thing
     to be surprised by. */
  var NAV_SOUNDS = {
    open: 1, openunit: 1, next: 1, back: 1, nextq: 1, mocknext: 1, mockprev: 1, mockgo: 1,
    startpractice: 1, startmock: 1, practice: 1, retry: 1, donext: 1,
    /* Turning a card over is a move to the next step of the same card, so it
       sounds like one. Grading is not here: it makes the right-or-wrong noise
       itself, the way settle() does. */
    gloss: 1, startflash: 1, flashflip: 1,
    topath: 1, tounits: 1, jump: 1, step: 1, stepall: 1,
    review: 1, reviewall: 1, reviewwrong: 1, reviewq: 1,
    reviewnext: 1, reviewprev: 1, reviewback: 1, reviewlist: 1,
    /* Revealing the model is a move to the next step of the same question, so
       it sounds like one. Recording the mark is not here: it goes through
       settle(), which makes the right-or-wrong noise instead. */
    wrshow: 1,
    /* Asking for the options is a move to the next step of the same question,
       exactly as revealing a model answer is. */
    reveal: 1,
    /* Retiring is a decision about the pool, not a move through it, so it gets
       the flat click rather than the advance noise. */
    retire: 1, restore: 1,
    casestart: 1, casenext: 1, caseexit: 1, casecontinue: 1, caserestart: 1, caselesson: 1,
  };

  function handle(act, n, evt) {
    if (GUARDED_ACTS[act] && evt && evt.isTrusted && Date.now() - lastAdvanceAt < GUARD_MS) return;
    if (act === 'mocknext' || act === 'nextq' || act === 'next' || act === 'mockprev' ||
        act === 'mockgo' || act === 'mocksubmit' || act === 'casesubmit' || act === 'casenext') lastAdvanceAt = Date.now();
    var l = lessonById(S.lessonId);
    var cards = (l && l.cards) || [], checks = currentQuestions();
    var card = cards[S.cardIdx] || {};
    var q = checks[S.qIdx];

    /* THE KEYPAD DOES NOT REPAINT THE SCREEN. Every other handler here ends in
       rerender(), which rebuilds the whole card; doing that on each keypress
       would take the caret out of the answer box the reader is typing into,
       which is the one thing a calculator sitting next to it must not do.
       Calc patches its own two nodes instead — see _refresh() — so this branch
       returns without asking for a repaint, and must stay above the ones that
       do. */
    /* TICKING AN OUTCOME DOES NOT REPAINT THE SCREEN either, and for the same
       reason as the trend toggles below: rerender() rebuilds the practice
       summary, and a reader picking three outcomes off a list near the foot of
       it would be thrown back to the top twice on the way. Only two things
       change — the chip's own state and the run button — so only those two are
       patched. */
    if (act === 'picklo') {
      var pl = Number(n.getAttribute('data-lo'));
      var wrap = n.closest && n.closest('.a3-sum-pick');
      if (!wrap || !isFinite(pl)) return;
      var turnOn = n.getAttribute('aria-pressed') !== 'true';
      n.setAttribute('aria-pressed', turnOn ? 'true' : 'false');
      setLoSel(pl, turnOn);
      var picked = loSel();
      var go = wrap.querySelector('.a3-sum-pick-go');
      var lbl = wrap.querySelector('.a3-sum-pick-lbl');
      if (go) {
        if (picked.length) go.removeAttribute('disabled');
        else go.setAttribute('disabled', '');
      }
      if (lbl) {
        lbl.textContent = pickGoLabel(picked);
      }
      return;
    }

    /* HIDING A TREND LINE DOES NOT REPAINT THE SCREEN, for the same reason the
       keypad above does not: rerender() rebuilds the whole practice summary,
       and a reader who has scrolled down to the chart would be thrown back to
       the top of it on every tap — on a control whose entire purpose is to be
       tapped several times in a row while comparing lines. So this patches its
       own nodes and returns above every branch that repaints.

       The marks and the table column carry the same `is-off` class, because
       hiding a line and leaving its column in the table says the reader asked
       to stop looking at something and was half obeyed. */
    if (act === 'trendseries') {
      var tsKey = n.getAttribute('data-key') || '';
      var tsCls = n.getAttribute('data-cls') || '';
      var sec = n.closest && n.closest('.a3-tr');
      if (!sec || !tsKey) return;
      var nowOff = n.getAttribute('aria-pressed') !== 'false';
      n.setAttribute('aria-pressed', nowOff ? 'false' : 'true');
      setTrendOff(tsKey, nowOff);
      sec.querySelectorAll('.a3-tr-line.' + tsCls + ', .a3-tr-dot.' + tsCls).forEach(function (m) {
        m.classList.toggle('is-off', nowOff);
      });
      sec.querySelectorAll('.a3-tr-col[data-key="' + tsKey + '"]').forEach(function (c) {
        c.classList.toggle('is-off', nowOff);
      });
      /* An empty chart needs to say so, or it reads as a chart that broke. */
      var plot = sec.querySelector('.a3-tr-plot');
      if (plot) {
        var live = sec.querySelectorAll('.a3-tr-line:not(.is-off)').length;
        plot.classList.toggle('is-empty', live === 0);
      }
      return;
    }

    /* Turning sound OFF must not make a sound, and turning it on should — which
       is why this sits above the navigation click rather than in its list. */
    if (act === 'soundtoggle') {
      if (root.AATSound) {
        /* THE ORDER IS THE WHOLE TRICK. Flip the preference first, then beep:
           beep() already respects the preference, so switching ON is audible
           and switching OFF is silent, with no condition to write. Beeping
           before the flip would play a click at the exact moment a reader
           asked for quiet. */
        root.AATSound.setEnabled(!root.AATSound.isEnabled());
        beep('click');
      }
      return rerender();
    }

    /* A click on the actions that MOVE the reader, and on nothing else. Firing
       on every data-a3 would put a tick under each calculator key and under
       each pill of a half-finished true/false grid — noise rather than
       feedback. Grading has its own two sounds and is deliberately absent from
       this list, so a right answer is never a click and a chime at once. */
    if (NAV_SOUNDS[act]) beep('click');

    if (act === 'calckey') {
      var C = Calc();
      if (C) C.press(n.getAttribute('data-k'), n.getAttribute('data-v'));
      return;
    }
    if (act === 'calctoggle') { S.calcOpen = !S.calcOpen; return rerender(); }
    if (act === 'calcuse') { return calcUse(); }

    if (act === 'open') { startLesson(n.getAttribute('data-id')); return rerender(); }
    if (act === 'exit') {
      stopSpeaking();
      /* A mock is the only run worth guarding. A lesson can be reopened from
         the path and a practice run banks each answer as it goes, so backing
         out of either costs the reader nothing they cannot get back in a tap;
         a timed paper is ninety minutes that cannot be resumed.

         Only while the paper is being SAT, though. The result screen is reached
         with the mode still 'mock' — that is what tells renderDone() to
         withhold the verdict until the reader asks for the review — and by then
         the paper is marked and banked. Guarding there would ask the reader to
         confirm losing something they cannot lose, which is how a warning
         becomes furniture.

         The clock goes on running underneath the dialog, which is the honest
         thing for it to do: hesitating in an exam costs time. */
      if (isMock()) {
        if (S.screen === 'quiz') { S.confirmExit = true; return rerender(); }
        return leaveMock();
      }
      /* The answer on screen is banked before anything else happens — the
         twin of Level 1's fix: settle() scored it and endEndless() counts it
         as attempted, but only nextq recorded it, so leaving right after
         answering dropped that question from the per-outcome tally and the
         mistakes backlog. */
      if (S.mode === 'practice' && S.screen === 'quiz' && q && S.answered !== null) {
        if (S.answered === false) S.practiceMissed.push(q);
        recordPractice(S.practiceUnit || activeUnit(), q.lo, S.answered === true);
        recordConfidence(S.practiceUnit || activeUnit(), confOf(q), S.answered === true);
        recordQuestion(S.practiceUnit || activeUnit(), q.id, S.answered === true, confOf(q));
        bankMisconception(q, false);
        save();
      }
      /* An endless run has no last question, so leaving IS finishing it — and a
         reader who has answered twenty deserves to see how they did rather than
         being dropped back on the picker with nothing. */
      if (isEndless() && S.screen === 'quiz') { endEndless(); return rerender(); }
      S.caseLink = null;
      S.screen = S.mode === 'practice' ? 'practice' : 'path';
      return rerender();
    }
    if (act === 'exitcancel') { S.confirmExit = false; return rerender(); }
    if (act === 'exitconfirm') { S.confirmExit = false; return leaveMock(); }
    if (act === 'retry') {
      /* Named modes again. `else startLesson(S.lessonId)` meant "a lesson" only
         while there were two modes; a mock falling into it would have reopened
         a null lesson. The mock's done screen offers no Retry — sitting another
         is starting a new paper, not repeating this one — but the handler must
         still be safe if one is ever reached. */
      if (S.mode === 'mock') startMock();
      else if (S.mode === 'practice') startPractice(S.practiceLo);
      else {
        /* Retrying a lesson opened from a case result keeps its way back. */
        var keepLink = S.caseLink;
        startLesson(S.lessonId);
        if (keepLink && keepLink.lesson === S.lessonId) S.caseLink = keepLink;
      }
      return rerender();
    }
    if (act === 'practice') { S.mode = 'practice'; S.screen = 'practice'; return rerender(); }
    if (act === 'gloss') { S.screen = 'gloss'; S.flash = null; return rerender(); }
    if (act === 'glossclear') { S.glossQuery = ''; return rerender(); }
    if (act === 'startflash') { startFlash(); return rerender(); }
    if (act === 'flashflip') {
      if (!S.flash || S.flash.shown) return;
      S.flash.shown = true;
      return rerender();
    }
    if (act === 'flashyes' || act === 'flashno') {
      var F = S.flash;
      /* Guarded rather than assumed: the buttons only render once the card is
         turned over, but a tap from the previous paint is still live while the
         finger is travelling — and grading a card the reader has not seen the
         back of is exactly the thing this must not do. */
      if (!F || !F.shown || F.idx >= F.cards.length) return;
      var got = act === 'flashyes';
      /* Written through the same recorder every graded answer goes through, so
         a term picks up the same spaced-repetition schedule as a question. */
      recordQuestion(activeUnit(), glossId(F.cards[F.idx].t), got);
      save();
      if (got) F.got++;
      beep(got ? 'correct' : 'wrong');
      F.idx++; F.shown = false;
      return rerender();
    }
    if (act === 'topath') {
      /* Arriving from Practice, not from a lesson: restoreScroll() scrolls the
         path to S.lessonId, and a lesson left an hour ago is not where a
         reader leaving the practice screen expects to land. */
      if (S.screen === 'practice') S.lessonId = null;
      S.mode = 'lesson'; S.screen = 'path'; return rerender();
    }
    /* One tap, one action. Sets the unit the suggestion was about and then
       does the thing, rather than dropping the reader on a screen with the
       thing on it — which is the second decision this exists to remove. */
    if (act === 'donext') {
      S.unit = n.getAttribute('data-unit');
      var nk = n.getAttribute('data-kind');
      if (nk === 'lesson') {
        /* THE LESSON MUST BELONG TO THE UNIT THE BUTTON NAMED. If it does not
           — a stale paint, or a future regression in nextStep() — open that
           unit's own continue target instead, and if it has none, its path.
           Opening another unit's lesson under this unit's name is the defect
           this guards, and it is worse than going nowhere. */
        var nid = n.getAttribute('data-id');
        if (!lessonById(nid) || unitOfLesson(nid) !== S.unit) {
          var own = continueTarget(S.unit);
          nid = own && own.lesson ? own.lesson.id : null;
        }
        if (nid) startLesson(nid);
        else { S.mode = 'lesson'; S.screen = 'path'; S.lessonId = null; }
        return rerender();
      }
      if (nk === 'mock') { startMock(); return rerender(); }
      var nlo = n.getAttribute('data-lo');
      startPractice(nlo === 'missed' || nlo === 'refresh' || nlo === 'mix' ? nlo : +nlo);
      return rerender();
    }
    if (act === 'openunit') {
      S.unit = n.getAttribute('data-unit');
      S.mode = 'lesson'; S.screen = 'path'; S.lessonId = null;
      return rerender();
    }
    if (act === 'tounits') { S.mode = 'lesson'; S.screen = 'units'; S.lessonId = null; return rerender(); }
    if (act === 'fold') {
      var fo = S.unit + ':' + n.getAttribute('data-o');
      S.shut[fo] = !S.shut[fo];
      return rerender();
    }
    /* Jumping to an outcome unfolds it first: scrolling to a section that is
       shut lands the reader on a header with nothing under it. */
    if (act === 'jump') {
      var jo = n.getAttribute('data-o');
      var jk = S.unit + ':' + jo;
      if (S.shut[jk]) { S.shut[jk] = false; rerender(); }
      var target = _host && _host.querySelector && _host.querySelector('#a3-oc-' + jo);
      if (target && target.scrollIntoView) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    if (act === 'startmock') { startMock(); return rerender(); }

    /* ── The FAPS applied case ─────────────────────────────────────────────── */
    if (act === 'casestart') {
      if (!startCase(n.getAttribute('data-mode') === 'diag' ? 'diag' : 'full', n.getAttribute('data-from'))) return;
      return rerender();
    }
    if (act === 'casesubmit') {
      if (S.screen !== 'case' || !S.case) return;
      markCaseStep();
      return rerender();
    }
    if (act === 'casenext') {
      if (S.screen !== 'case' || !S.case) return;
      caseNext();
      return rerender();
    }
    /* The summary of the source data is a native <details>, which opens and
       shuts itself. This only remembers which, so a repaint keeps it. The
       click arrives before the element toggles, so `open` is the old state. */
    if (act === 'casesrc') {
      if (S.case && n.parentNode) S.case.srcOpen = !n.parentNode.open;
      return;
    }
    if (act === 'caseexit') { caseLeave(); return rerender(); }
    if (act === 'casecontinue') {
      /* From the diagnostic's summary into steps 3 and 4 of the same case,
         keeping the two steps already marked. */
      if (!S.case || S.case.mode !== 'diag') return;
      S.case.mode = 'full';
      S.case.finished = false;
      S.case.step = caseApi().diagSteps.length;
      caseLoadStep();
      S.caseFocus = '#a3-case-step-h';
      return rerender();
    }
    if (act === 'caserestart') {
      var from = S.case ? S.case.from : 'practice';
      S.case = null;
      startCase('full', from);
      return rerender();
    }
    if (act === 'caselesson') {
      var cl = n.getAttribute('data-id');
      if (!lessonById(cl) || unitOfLesson(cl) !== (caseApi() || {}).unit) return;
      if (S.case && !S.case.finished) caseSaveStep();
      var prevLesson = S.lessonId;
      S.unit = caseApi().unit;
      startLesson(cl);
      if (S.case && S.case.finished) {
        S.caseLink = { lesson: cl, prevLesson: prevLesson };
        S.caseFocus = '[data-a3="casereturn"]';
      }
      return rerender();
    }
    /* Back to the same result, as it was left: the marks, the marked steps,
       the suggestions and where the case was opened from are all still in
       S.case, untouched by the lesson. */
    if (act === 'casereturn') {
      if (!caseLinkLive()) return;
      stopSpeaking();
      S.calcOpen = false;
      S.lessonId = S.caseLink.prevLesson;
      S.caseLink = null;
      S.unit = caseApi().unit;
      S.mode = S.case.from === 'lesson' ? 'lesson' : 'practice';
      S.screen = 'case';
      S.caseFocus = '#a3-case-sum-h';
      return rerender();
    }
    /* The fallback after a clean case once every later lesson is done. */
    if (act === 'casepractice') {
      if (!S.case || !S.case.finished || S.case.mode !== 'full') return;
      S.unit = caseApi().unit;
      startPractice(caseOutcomes());
      return rerender();
    }

    /* One button, two jobs, decided by what is happening rather than by what
       the button last said — the screen repaints constantly and the label is
       rebuilt from `S` every time. */
    if (act === 'speak') {
      /* Guarded here as well as on the button, because a tap from the previous
         paint is still live while the finger is travelling — and the card
         index does not move when the lesson turns to its questions, so a stale
         tap would read a card aloud over a question. */
      if (S.speaking) stopSpeaking();
      else if (speechOffered(cards[S.cardIdx])) speakCard(cards[S.cardIdx]);
      return;
    }

    /* ── The review of a finished paper ─────────────────────────────────────
       `mode` moves to 'review' rather than staying 'mock', because the graded
       screen is drawn by asking isMock() whether to withhold the verdict — and
       a review is nothing but the verdict. Returning to the result puts it
       back, so that screen still reads as the mock's. */
    if (act === 'review') {
      S.mode = 'review'; S.screen = 'review';
      S.reviewIdx = null; S.reviewLast = null; S.reviewWrongOnly = false;
      return rerender();
    }
    if (act === 'reviewback') { S.mode = 'mock'; S.screen = 'done'; S.reviewIdx = null; return rerender(); }
    if (act === 'reviewlist') { S.reviewIdx = null; return rerender(); }
    if (act === 'reviewq') { openReviewQ(+n.getAttribute('data-i')); return rerender(); }
    if (act === 'reviewall' || act === 'reviewwrong') {
      S.reviewWrongOnly = act === 'reviewwrong';
      S.reviewIdx = null;
      return rerender();
    }
    if (act === 'reviewprev' || act === 'reviewnext') {
      var seq = reviewSeq();
      var at = seq.indexOf(S.reviewIdx) + (act === 'reviewnext' ? 1 : -1);
      if (at >= 0 && at < seq.length) openReviewQ(seq[at]);
      return rerender();
    }
    if (act === 'startpractice') {
      var lo = n.getAttribute('data-lo');
      /* Only an OUTCOME is converted to a number; every named mode passes
         through untouched. This read `lo === 'mix' || lo === 'missed' ? lo :
         Number(lo)`, which turned any name not on that list into NaN — and
         'endless' duly became NaN, starting a run of no questions with nothing
         raised. Testing for the numeric case instead means the list of names is
         one that never has to be maintained again. */
      startPractice(/^\d+$/.test(lo) ? Number(lo) : lo);
      return rerender();
    }

    if (act === 'step') { S.revealed++; return rerender(); }
    if (act === 'stepall') { S.revealed = (card.worked.steps || []).length; return rerender(); }
    if (act === 'trycheck') {
      if (num(S.tryInput) === null) return;
      var want = card.worked.tryIt.answer;
      var got = num(S.tryInput);
      S.tryResult = got !== null && Math.abs(got - want) < 0.005;
      if (S.tryResult) { data.xp += 5; save(); }
      beep(S.tryResult ? 'correct' : 'wrong');
      return rerender();
    }

    if (act === 'back') { stopSpeaking(); S.cardIdx = Math.max(0, S.cardIdx - 1); resetCardState(); return rerender(); }
    if (act === 'next') {
      /* The card on screen is about to change, so what is being read no longer
         matches what is being shown. */
      stopSpeaking();
      if (S.cardIdx === cards.length - 1) {
        /* A sheet has no check phase to move into, and no score to record —
           there is nothing to answer, so nothing to be right about. */
        if (l && l.isSheet) { S.screen = 'path'; S.lessonId = null; }
        else { S.phase = 'check'; S.qIdx = 0; resetQState(); }
      } else { S.cardIdx++; resetCardState(); }
      return rerender();
    }

    if (act === 'conf') {
      if (S.answered !== null) return;
      var ck = n.getAttribute('data-c');
      if (!CONF_KINDS[ck]) return;
      /* The single toggle turns off again; the three-way ask does not, because
         there is no "unsaid" state a calibration run can be answered from. */
      S.qConf = (S.qConf === ck && !isCalib()) ? null : ck;
      return rerender();
    }

    if (act === 'reveal') {
      /* ONE WAY, AND ONLY WHILE THIS QUESTION IS ON SCREEN. There is no path
         back to covered: a reader who has seen the options cannot un-see them,
         so offering to hide them again would record a second, longer gap for a
         question whose retrieval moment has already passed. resetQState clears
         both fields on the way to the next question.

         BANKED HERE RATHER THAN AT GRADING, because this is the moment the
         measurement is complete — and because a reader who gives up on the
         question after revealing still thought for as long as they thought. */
      if (!optionsHidden(q)) return;
      S.qRevealed = true;
      S.qRevealAt = Date.now();
      if (!S.qHidden && S.qShownAt) {
        recordGap(S.practiceUnit || activeUnit(), q, S.qRevealAt - S.qShownAt);
      }
      return rerender();
    }
    if (act === 'ans') {
      if (S.answered !== null) return;
      /* THE GUARD IS IN THE HANDLER, not only in the absence of the buttons.
         The options are not rendered while a question is covered, so there is
         nothing to tap — but a stale repaint is not a person, and every other
         rule this module enforces about what may be answered when lives where
         the answer arrives rather than where the button is drawn. */
      if (optionsHidden(q)) return;
      S.picked = +n.getAttribute('data-i');
      /* Under exam conditions a pick is a pick, not a commitment: it can be
         changed until the reader moves on, and nothing is revealed. Everywhere
         else, choosing IS answering. */
      if (isMock()) return rerender();
      return settle(q);
    }
    if (act === 'tf') {
      S.tfPicks[+n.getAttribute('data-s')] = n.getAttribute('data-v') === 'true';
      return rerender();
    }
    if (act === 'tfsubmit') {
      if (Object.keys(S.tfPicks).length < q.statements.length) return;
      return settle(q);
    }
    if (act === 'gap') {
      S.gapPicks[+n.getAttribute('data-g')] = +n.getAttribute('data-o');
      return rerender();
    }
    if (act === 'gapsubmit') {
      if (Object.keys(S.gapPicks).length < q.gaps.length) return;
      return settle(q);
    }
    if (act === 'numsubmit') {
      /* THE GUARD IS HERE AS WELL AS ON THE BUTTON. Disabling a button is a
         hint to a person and no obstacle to a stale repaint, a soft keyboard
         firing Enter, or a harness. Submitting an empty box used to grade it
         WRONG — the streak broken, the question logged as a mistake and the
         answer revealed, for a question nobody had attempted. */
      if (num(S.numInput) === null) return;
      return settle(q);
    }
    if (act === 'wrshow') {
      /* The guard is in the handler as well as on the button. Disabling a
         button is a hint to a person and no obstacle at all to a harness or a
         stale repaint, and reading the model without writing first is the one
         thing this type has to prevent. */
      if (!wrEnough(q)) return;
      S.wrShown = true;
      return rerender();
    }
    if (act === 'wrtick') {
      if (S.answered !== null) return;
      var wi = +n.getAttribute('data-i');
      S.wrTicks[wi] = !S.wrTicks[wi];
      return rerender();
    }
    if (act === 'wrmark') {
      if (!S.wrShown) return;
      return settle(q);
    }
    /* NO "answer every row first" GUARD. A gap-fill has one, because a blank
       pill is indistinguishable from one the reader has not reached; here every
       row is visible at once and a blank row is a considered answer as often as
       an oversight. Submitting with a row empty marks that row wrong, which is
       what the assessment does. */
    if (act === 'plsubmit' || act === 'egsubmit') { return settle(q); }
    if (act === 'taskpick') {
      S.taskPicks[+n.getAttribute('data-p')] = +n.getAttribute('data-o');
      /* The repaint replaces the button that was pressed; on the case, put
         keyboard focus back on it so the reader does not start again from the
         top of the page. */
      if (S.screen === 'case') {
        S.caseFocus = '[data-a3="taskpick"][data-p="' + n.getAttribute('data-p') + '"][data-o="' + n.getAttribute('data-o') + '"]';
      }
      return rerender();
    }
    if (act === 'tasksubmit') {
      var tparts = (q && q.parts) || [];
      if (!tparts.length) return;
      if (!tparts.every(partAnswered)) { S.taskNudge = true; return rerender(); }
      return settle(q);
    }
    /* ── The timed paper's navigation ───────────────────────────────────────
       Moving on is NOT answering any more. Each of these saves the question on
       screen as a draft and grades nothing; the paper is marked once, by
       markPaper(), when it is submitted or the clock runs out. */
    if (act === 'mocknext') {
      if (!isMock() || S.mockMarked) return;
      if (S.qIdx >= checks.length - 1) { mockSaveCurrent(); S.mockSummary = true; return rerender(); }
      mockGo(S.qIdx + 1);
      return rerender();
    }
    if (act === 'mockprev') {
      if (!isMock() || S.mockMarked || S.qIdx <= 0) return;
      mockGo(S.qIdx - 1);
      return rerender();
    }
    if (act === 'mockgo') {
      var gi = +n.getAttribute('data-i');
      if (!isMock() || S.mockMarked || !(gi >= 0 && gi < checks.length)) return;
      if (gi === S.qIdx) { S.mockSummary = false; return rerender(); }
      mockGo(gi);
      return rerender();
    }
    if (act === 'mockflag') {
      if (!isMock() || S.mockMarked) return;
      S.mockFlags[S.qIdx] = !S.mockFlags[S.qIdx];
      if (!S.mockFlags[S.qIdx]) delete S.mockFlags[S.qIdx];
      return rerender();
    }
    if (act === 'mockmap') { S.mockMapOpen = !S.mockMapOpen; return rerender(); }
    if (act === 'mocksubmit') {
      if (!isMock() || S.mockMarked) return;
      mockSaveCurrent();
      S.mockSummary = true;
      return rerender();
    }
    if (act === 'mockback') {
      if (!isMock() || S.mockMarked) return;
      S.mockSummary = false;
      /* Back to the question that was open, as it was left. */
      restoreAnswer(S.mockDrafts[S.qIdx]);
      return rerender();
    }
    if (act === 'mockconfirm') {
      if (!isMock() || S.mockMarked || !S.mockSummary) return;
      stopMockClock();
      finish();
      return rerender();
    }
    /* Toggling the retirement does not advance and does not grade — it repaints
       so the button can say what it now means. Guarded the same way the graded
       submits are: it sits next to the advance button, and a stray second tap
       of a double-tap must not land on it. */
    if (act === 'restore') {
      restoreRetired(activeUnit());
      return rerender();
    }
    if (act === 'retire') {
      if (!retireOffered(q)) return;
      toggleRetire(S.practiceUnit || activeUnit(), q.id);
      return rerender();
    }
    if (act === 'nextq') {
      /* Recorded here rather than in each of the four grading paths, so a new
         question type cannot be added without its misses being counted. */
      /* `answered !== null` because a graded answer is what makes this an
         attempt. The button only renders once the question has been graded, so
         today this cannot be reached ungraded — but the count is only honest
         while that stays true, so it is a condition here rather than a
         property of the renderer. */
      if (S.mode === 'practice' && q && S.answered !== null) {
        if (S.answered === false) S.practiceMissed.push(q);
        recordPractice(S.practiceUnit || activeUnit(), q.lo, S.answered === true);
        /* HOW SURE, banked beside the result and on the same condition — a
           tally kept on any other condition than "this counted as an attempt"
           would drift away from the attempts it claims to describe. */
        recordConfidence(S.practiceUnit || activeUnit(), confOf(q), S.answered === true);
        /* Only practice questions have ids. A lesson check has no identity of
           its own to remember, and the lesson it belongs to is already tracked
           by its own progress record. */
        recordQuestion(S.practiceUnit || activeUnit(), q.id, S.answered === true, confOf(q));
        /* WHAT THE WRONG ANSWER WAS, where it has a name. Banked beside the
           result and on the same condition as everything else here. */
        bankMisconception(q, false);
        /* Written now rather than at the end of the run. A reader who answers
           six questions and then leaves has attempted six questions, and the
           summary that claims to count what they attempted has to agree. The
           save is debounced downstream, so per-question is not per-request. */
        save();
      }
      /* A lesson miss is remembered too — under its synthetic id, in the map
         kept apart from the practice record (see `data.lessonQs`). This is
         what lets the mistakes backlog offer back a concept failed inside a
         lesson, which used to vanish without trace. */
      if (S.mode === 'lesson' && q && S.answered !== null && l && !l.isSheet) {
        recordQuestion(activeUnit(), l.id + LESSON_Q_SEP + S.qIdx, S.answered === true);
        /* Into data.lessonMisc, NOT into the unit's practice record — see the
           note on that field, and check-aat3-practice-summary.js, which asserts
           a whole lesson leaves the practice record byte-identical. */
        bankMisconception(q, true);
        save();
      }
      /* The streak is the endless run's only sense of position, so it is kept
         for every practice run and merely displayed by that one. */
      if (S.mode === 'practice' && S.answered !== null) {
        if (S.answered === true) { S.streak++; if (S.streak > S.bestStreak) S.bestStreak = S.streak; }
        else S.streak = 0;
        markStreak();
      }
      if (isEndless()) {
        if (S.qIdx >= checks.length - 2) topUpEndless();
        S.qIdx++; resetQState();
        return rerender();
      }
      if (S.qIdx === checks.length - 1) finish();
      else { S.qIdx++; resetQState(); }
      return rerender();
    }
  }

  load();

  root.AAT3_UI = {
    mount: mount,
    atRoot: atRoot,
    back: back,
    /* `screen` is optional and defaults to the path, which is the only thing
       the app itself ever wants. It is settable so the build check can mount
       the practice picker and assert the summary that renders there, rather
       than asserting a regex against this file and calling that a test. */
    reset: function (screen, unitKey) {
      stopMockClock();
      stopSpeaking();
      S.confirmExit = false;
      S.screen = screen || 'units';
      if (unitKey) S.unit = unitKey;
    },
    /* ── The two lifecycle hooks the shared chrome calls ──────────────────────
       app.js owns the header and knows nothing about `S`; these are how it
       asks. Both are no-ops on any subject that does not define them, so the
       chrome does not need to know which subjects render themselves.

       `home` is the header's 🏠 button. Without it that button sets a screen
       this module does not read and render() remounts whatever was already
       there — so it did nothing at all from inside a lesson, a practice run or
       a mock.

       `suspend` is "you are being switched away from". The mock's clock is an
       interval that outlives the screen: it stops itself when the mode or the
       screen changes, and switching subject changes neither, so it kept
       ticking under French and would have painted a Level 3 result over it
       ninety minutes later. */
    home: function () {
      stopMockClock();
      stopSpeaking();
      /* A part-done case keeps what has been typed into the step on screen, so
         the practice screen can offer to continue it. */
      if (S.screen === 'case' && caseInProgress()) caseSaveStep();
      /* The header's Home button leaves a mock outright, so the guard must not
         survive it: left set, it would reappear over the path the next time
         anything repainted, asking about a paper that no longer exists. */
      S.confirmExit = false;
      S.mode = 'lesson';
      S.lessonId = null;
      /* The top of this subject: the unit picker where there is a choice to
         make, and the path where there is only one unit to pick. */
      S.screen = unitKeys().length > 1 ? 'units' : 'path';
    },
    /* Speech is cancelled here for exactly the reason the clock is: it outlives
       the screen that started it. Switch subject mid-card without this and a
       voice goes on reading VAT legislation over Français. */
    suspend: function () {
      stopMockClock(); stopSpeaking(); S.confirmExit = false;
      if (S.screen === 'case' && caseInProgress()) caseSaveStep();
    },
    /* ── The header's Home button, asked before it acts ───────────────────────
       app.js owns the header and cannot know whether leaving costs anything —
       only this module knows a timed paper is on screen. Returns true when it
       has raised its own guard and app.js should stand down; false to be taken
       home as before. Without this the in-screen back button warned and the
       🏠 beside it discarded the paper silently, which is a worse trap than no
       warning at all: it teaches the reader that leaving is guarded. */
    guardExit: function () {
      if (!isMock() || S.screen !== 'quiz') return false;
      S.confirmExit = true;
      return true;
    },
    /* Exposed so scripts/check-aat3-practice-summary.js can assert the totals
       and the most-mistakes ranking directly, rather than reading them back out
       of rendered HTML. */
    practiceSummary: practiceSummary,
    /* Exposed for scripts/check-speech.js, which asserts what a card would
       SAY against the card's own data. Reading it back out of the rendered HTML
       would test the renderer instead, and could not see the difference between
       a table skipped and a table that failed to render. */
    cardSpeech: cardSpeech,
    /* Exposed for scripts/check-aat3-trend.js. `practiceTrend` is pure, so the
       noise floor, the ordering and the two-points rule are assertable without
       a browser; `dayKey` is exposed with it because the one thing that cannot
       be checked from the outside is whether a late-evening answer lands on
       the reader's own date or on UTC's. */
    practiceTrend: practiceTrend,
    dayKey: dayKey,
    /* Exported for the same reason practiceSummary and practiceTrend are: the
       claim worth asserting about a run over a chosen set of outcomes — that
       it contains those outcomes and nothing else, in the proportion the exam
       weights them — is a property of the draw, and the draw is pure. Reaching
       it through the screen would test the navigation instead. */
    /* Exposed for scripts/check-aat3-pace.js. The stopwatch is the one thing
       in this module with no visible output until a threshold is crossed, so a
       check confined to the screen could only assert that nothing appeared —
       which is what a broken stopwatch also looks like. `paceRead` returns the
       raw totals; `paceMeanOf` is the same rounding the screens use, so the
       check cannot pass on a mean the reader never sees. */
    /* Exposed for scripts/check-aat3-confidence.js, for the same reason the pace
       reads are: the counters have no visible output below their floor, so a
       check confined to the screen could only assert that nothing appeared —
       which is what a broken counter also looks like. */
    confidenceRead: function (unitKey) { return confidenceRead(unitKey); },
    paceRead: function (unitKey) { return paceAll()[unitKey] || null; },
    paceMeanOf: function (unitKey, kind, key) { return paceMean(unitKey, kind, key); },
    drawPractice: function (unitKey, n, onlyLos) {
      return drawWeighted(unitKey, n, false, false, false, onlyLos);
    },
    loSelection: loSel,
  };
}(typeof self !== 'undefined' ? self : this));
