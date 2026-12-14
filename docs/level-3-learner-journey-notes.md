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
