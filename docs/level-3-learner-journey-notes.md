# Level 3 learner journey — implementation notes

Notes for reviewing three changes to the Level 3 module (`aat3-ui.js`):
the units-screen shortcut, the timed practice paper, and the FAPS applied
practice case. Each is a separate commit on the feature branch.

## 1. The units-screen shortcut

`aat3-ui.js` declared `function nextLesson` twice in one closure. The later,
active-unit version won, so "Start FAPS" opened TPFB's introduction (both are
titled "Where this unit fits"). The scoped lookup is now `nextLessonIn(unitKey)`,
the active-unit one `nextActiveLesson()`, and the shortcut opens the named unit's
own continue target. `scripts/check-dashboard-shortcut.js` fires the button and
identifies the opened lesson from the rendered card.

## 2. The timed practice paper

### What was verified, and where

Source: *AAT Level 3 Diploma in Accounting (603/6337/X) qualification
specification*, **version 5.13, published 23 September 2026**, fetched from
aat.org.uk on 14 December 2026. The repository's extract in `docs/reference/`
is v5.11; the two later versions change TPFB's Finance Act content (FA26) and
review-of-marking text, not the figures below.

| Unit | Method | Marking | Duration | Pass mark |
|---|---|---|---|---|
| FAPS | Computer based assessment | Computer marked | 2 hours 30 minutes | 70% |
| TPFB | Computer based assessment | Computer marked | 1 hour 30 minutes | 70% |

The outcome weightings in `aat3-syllabus.js` match each unit's test
specification table. **The specification states no task count and no total
marks for any Level 3 unit.** The 2-hour figure in AAT's September 2024 FAPS
consultation draft sample assessment was not used.

### What the app now says

- The practice screen labels the paper a **timed practice paper**, gives the
  duration as AAT's, and says the shape — 8 multi-part tasks topped up to about
  80 marks — is set by this app, not a published AAT format.
- The result screen says the marks are **app practice marks**; the 70% pass
  mark is AAT's.
- The generator is unchanged: same weighted selection, same 8-task / 80-mark
  target, same immutable countdown. TPFB keeps its existing draw.

### Navigation

- Each question keeps a draft (the same snapshot the review replays, including
  option order), so back and jump restore exactly what was left — a blank box
  stays blank and a typed 0 stays 0.
- A question map shows answered, partly answered, not answered and flagged —
  as a glyph, a fill and the button's accessible name. On screens 600px wide or
  less it starts collapsed with the counts still visible.
- The last question's Next, or "Review and submit", opens a summary listing
  every question not fully answered and every flagged one, each a button back.
- **Nothing is graded or recorded until submit or expiry.** The paper is then
  marked once, in its original order. The leave guard now says that nothing has
  been recorded, which is true.
- Not in this batch: pause or resume.

`scripts/check-aat3-mock-navigator.js` covers the claims, skip-and-return,
edit-after-moving-on, flags, blank versus zero, expiry, the leave guard, two
seeded draws, and a Chromium run at 360px and 390px reached through the subject
switcher.

## 3. FAPS applied case and quick diagnostic

Written for a learner who passed Level 2 (with Distinction), has finished
studying TPFB and has started FAPS. Nothing assumes a TPFB exam pass.

### Where it is offered

- **Lesson "The adjustments columns" (L3-FAPS-6E)**: its completion screen has
  one primary button, *Practise it on a full case*. Back to the path and Retry
  are still there, as quieter buttons. The worked example in the lesson is
  unchanged.
- **FAPS practice screen**: a panel with *Work the case* and *Quick
  diagnostic*. The diagnostic is the first two steps of the same case, and it
  can carry on into steps 3 and 4 without redoing them.

### The case: Larkspur Lighting (original)

A sole trader, year ended 31 March 20X6. Source data is a 15-line trial
balance (£233,000 each side) and seven year-end notes. Four steps, each marked
when the learner finishes it:

| Step | What the learner does | App practice marks |
| --- | --- | --- |
| 1 Work out | depreciation, rent prepaid, allowance movement, electricity decision | 4 |
| 2 Post | every adjustment, both sides, in the adjustments columns of the full ETB | 7 (one per adjustment, plus one for leaving other rows empty) |
| 3 Extend | the 12 adjusted lines into profit or loss / financial position, plus the profit line | 13 |
| 4 Report | cost of sales, profit, net receivables, current liabilities, closing capital | 5 |

### Answer key

Written out by hand in `aat3-faps-case.js`. `check-aat3-faps-case.js` works
it out again from the trial balance and the year-end facts and checks the
results.

- Adjustments:
  - closing inventory 16,500
  - depreciation 4,000 (10% of 40,000 cost)
  - wages accrued 800
  - rent prepaid 1,600 (2,400 × 2/3)
  - irrecoverable debt 600
  - allowance increase 300 (5% × 18,000 = 900, less 600 brought forward)
  - electricity: none
- Both adjustments columns total 23,800.
- Profit or loss: debits 164,100, credits 200,500, so profit is 36,400.
- Financial position: debits 90,500, credits 54,100 + 36,400.
- Cost of sales 99,500; net receivables 17,100; current liabilities 15,300.
- Closing capital = 21,900 + 36,400 − 8,200 = **50,100**. This equals net
  assets: 24,000 + 41,400 − 15,300.

### Misconceptions caught, each with its own explanation

- **Wrong side.** Any adjustment posted or extended with debit and credit
  swapped. A figure in the right column of the wrong statement is a separate
  slip, and the note says so.
- **Whole allowance against movement.** 900 charged instead of 300 in steps
  1–3. In step 4 it is the reverse: only 300 deducted from receivables.
- **Double-counted accrual.** The March electricity bill is already posted.
  Accruing it shows up as the step 1 choice, as £420 in step 2, or as
  current liabilities of 15,720.

### Follow-through

Follow-through marks are awarded only when the learner correctly carries one
of their own earlier figures forward:

- step 1 figures into step 2 (depreciation, prepayment, allowance)
- their own step 3 columns into step 3's profit line
- their own step 3 figures into step 4's profit, net receivables and current
  liabilities
- their own step 4 profit into closing capital

Step 3 shows the correct adjustments, so a slip in step 2 does not carry into
it, and the screen says so. Every follow-through mark is shown as one and
labelled an app practice mark, not official marking.

### What to study next

The summary suggests up to three lessons: misconceptions first, then other
misses in step order. A follow-through mark sends nobody back. Nothing is
locked and no lesson is marked complete. The case writes nothing to the stored
record: answers live in memory for the session, so leaving and coming back
resumes it.

`scripts/check-aat3-faps-case.js` covers the reconciliation, the marking (key,
blanks, blank against 0, money input), all three misconceptions, the
follow-through rules, the recommendations, the screens through the module (the
lesson's completion screen, leave and resume, the calculator, the diagnostic,
no storage writes), and a keyboard run in Chromium at 360px and 390px reached
through the subject switcher.

### After the result

- **A clean full case** (no mark missed) now has one primary next step: the
  next lesson on the FAPS path after "The adjustments columns" (L3-FAPS-6E)
  that the learner has not completed — L3-FAPS-6F for a learner who has not
  done it. The path's own order and the path's own "done" decide it, so the
  two cannot disagree. The reason names L3-FAPS-6E and, where the case's own
  lesson map says so, the step the lesson teaches. If every later FAPS lesson
  is done, no lesson is named: the case says so and offers a practice run on
  Outcomes 4–7, the outcomes its steps are taught in. Back and "Work the case
  again" stay, as quieter buttons.
- **A result with a mark missed** keeps its suggestions and reasons unchanged;
  the first suggestion is now the primary action. A diagnostic with a mistake
  does the same and still offers "Carry on with steps 3 and 4"; a clean
  diagnostic still leads with carrying on.
- **Back to case result.** A lesson opened from the result — a suggestion or
  the next-lesson button — shows "Back to case result" under its lesson bar
  and on its completion screen. It returns to the same result: score, marked
  steps, suggestions and where the case was opened from. It is held in memory
  only; the result says it is not saved and that reloading clears it. Any
  other way into a lesson clears the link, so the button is never global, and
  the lesson's own back arrow and progress work as before.
- Neither the case nor opening a lesson from it records any completion;
  answering the lesson records it as any lesson does.

`scripts/check-aat3-faps-case.js` §11–§12 cover this through the module and in
Chromium at 360px and 390px.
