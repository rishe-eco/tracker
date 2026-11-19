# SR9: MS2's fixes: hit areas and the rows due

*The stage record for session rhythm's SR9: what was built and decided, what is owed, what the canon must catch up on, and how it was verified.*

**Version 0.1 · Status: verified; ready to fast-forward local `main`, not pushed · 2026-11-20 · Owner: founder** · branch `sr9-ms2-fixes` from `main` @ `7f86a93` (`main` hadn't moved at the review, so nothing was merged in) · gate: `GATE OK` · card `tracker/modules/05-session-rhythm/briefs/SR9.md` in root-sot · reviewed by `verify SR9`, Opus 5.5, forked.

---

## Built

No schema change, no resolver, no new route, no new dependency. The strings are item 6's.

- **The strict hit-area helper** (`6c5c0e7`, a no-ff merge of `ms2/strict-hit-areas` @ `92cd028`, `client/e2e/helpers/hitArea.ts` only, unedited since). Before any fix, its four specs: 5 failed, 48 passed (53).
- **Items 1–3, 44 px hit areas** (`9191a09`). `CrossOutControl`'s `::before` is `-inset-[15px]` on its 14 px padding box (44 px exactly). Today's Reorder handle gets `relative` and `before:-inset-2` (28 + 16 = 44). The look-back's "Don't ask" button, whose label is narrower than 44 px in `fa`, gets a 44 px wide `::before` centred on it (`start-1/2` with a translate that flips under `rtl:`). No visible box moves.
- **Item 4, the `gatherKey` read** (`025a34f`): before the read, `runActionGatheringInner` computes every key the run can generate (each window date × occurring template × time block, by `gatheredActionKey`, the create's own formula) and reads gathered rows of the user's templates where `gatherKey in` those keys or `gatherKey` is null. Two integration tests.
- **Item 5, 180 px** (`879da70`): six reflow cases in `crossing.spec.ts` (the actions list, Focus, the project page; `en` and `fa`). The overflows they found are fixed: Focus's card grid is `grid-cols-1` (a bare grid let a card grow to its content, 300+ px), the Focus card is `p-3` under a 360 px viewport, and the Focus action row and `ActionPreview`'s row are `flex-wrap` with a basis on the title side, so the trailing controls drop under the title only when the row can't hold them.
- **Item 6, drag instructions** (`327aa10`): `useDndAccessibility` gives Today's and the look-ahead's `DndContext` the locale's instructions and announcements (`rhythm.dnd.*`, six keys in each locale). Today's says Enter on the handle opens Move up and Move down; the look-ahead's says where they live (the row's More panel). Announcements name the dragged item's title only.
- **Item 7, the calendar at 360 × 800** (`c0f3154`): `CalendarPage`'s `main` is `flex-1 min-h-0` (was `h-full`) and the week list `min-h-0` (was `min-h-[60vh]`), so the list takes the height left and scrolls inside. `layout360.spec.ts` asserts no page scroll in `en` and `fa`.
- **Item 8** (`11188a2`): `IntervalFormReviewSetting.test.tsx`, eight tests: routine and interval, a new one's default and its saved setting, an edit reading the stored setting back and sending a change.
- **Item 9, "Later…"** (`6af7c01`): in Gregorian mode the field keeps a draft and commits on Enter or blur, only a full key ≥ `laterMinKey` that differs from `pending`; in Jalali mode a change commits at once. `DateField` is unchanged. `LookAheadRowLater.test.tsx` (4 tests); `session.spec.ts` W24 fills, presses ArrowUp, sees the row stay, fills again and presses Enter.
- **The review's fixes:**
  - `09b970e`: the look-ahead's instruction (`rhythm.dnd.instructionsMenu`) told the reader to "choose Order", which is the panel's heading, not a button. Both locales now name Move up and Move down under Order. One test added, seen failing first.
  - `09fded9`: item 7's `min-h-0` let the calendar's day list shrink to **8 px** on a 640 × 360 screen (a phone on its side; `main` gave it 216 px and scrolled the page). The list is `min-h-48` (192 px), under what 360 × 800 (380 px) and 360 × 640 (220 px) leave it, so those sizes are unchanged; a shorter screen scrolls the page instead. Two `layout360` tests added; `en` seen failing first (8 px), `fa` measured 8 px by the review's probe.

## Decided

**The card's *Decided here*:**

| # | Decision | Review |
|---|---|---|
| 1 | Bound the read to the run's keys, plus rows with a null `gatherKey` whatever their `forDate` | Held. Correct by construction: `seen` is only ever asked about keys the run generates, so a keyed row outside that set never changed a result; legacy rows are keyed from their columns as before, and `crossing.ts`, `lookAhead.ts` and `session.ts` key a legacy row from its original columns when they move it. Seen failing first with the bound removed (32 rows read where 0 were expected), and probed (below) |
| 2 | `DndContext`'s `accessibility` from `rhythm.dnd.*`; no positions or counts; informal Persian with the glossary's words | Held, with the review's fix to the look-ahead string |
| 3 | "Later…" keeps a draft in Gregorian mode; Enter or blur commits a full key ≥ `laterMinKey` that differs from what's saved; Jalali commits on its click; `DateField` untouched | Held. `DateField` forwards `onBlur` and `onKeyDown` to the native input in Gregorian mode and reads the calendar from the same `useAppDate` |
| 4 | Branch `sr9-ms2-fixes`; e2e on slot A | Held |

**The lane's calls** (report part 4):

| # | Lane's call | Review |
|---|---|---|
| 1 | Keys are computed for every window date, skipped ones too: a superset | Accepted: a superset only reads more, never dedupes less |
| 2 | Item 5 wraps the Focus action row and `ActionPreview`'s row | Accepted as an overflow fix, with two side effects for the founder. Measured against `main`'s versions of the same files: at 360 px `main` overflowed sideways on Focus (the card ran to 520 px; 160 px of page scroll in `en`, 178 in `fa`) and on `/activities` in `fa` (23 px), and the branch fits both; the actions list and the project form are unchanged at every width from 240 to 1280 (row heights equal); at 1280 nothing changes anywhere. But (a) on `/activities` at 360 the action panel now fits its column (on `main` it ran 16 px past it), which leaves the title about 54 px and clips long words ("quarter", "numbe"); (b) at 768 px (two columns beside the side bar) the Focus row and `/activities`' rows now wrap, where `main` squeezed the title (a row 316 px tall becomes 224). Neither is an overflow; both are the cramped-row call |
| 3 | A second key, `rhythm.dnd.instructionsMenu`, for the look-ahead, whose handle opens no menu | Accepted; its wording corrected in review (`09b970e`) |
| 4 | Item 7: the time map measured 0 before and after, so no change; the routine form's remainder has another cause, reported | Accepted; the routine form goes to *Owed* |
| 5 | Item 9 compares the draft with `pending`, not the displayed value | Accepted: what's saved is `pending`; with nothing planned, Enter on `laterMinKey` itself plans it, which is what the person asked for |
| 6 | `session.spec.ts` W24 fills again after ArrowUp, because ArrowUp stepped the month to 01 (before the minimum) | Accepted, with a note: the ArrowUp line on its own would also pass against the old code (the stepped day is under the minimum, so the old code sent nothing either). The test still fails against the old code, at the first `fill`, which the old code sent at once |

**The lane report's part 5**, answered:
1. `-inset-[15px]` is 44 px: confirmed (1 px border, 14 px padding box).
2. The sixth look-back button and the Reorder handle missed for width, not for clipping at the row's edge: accepted; the plan's wording ("21 px to the left") describes the probe, not the cause. Not a plan correction worth a revise.
3. The plan's "legacy rows with no `forDate`" read as "rows with a null `gatherKey`": accepted (card decision 1). A correction-only edit to the plan's item 4 is in the return for the founder.
4. 180 px findings (the project page cramped, Focus's `fa` title clipped by `truncate`, seen at 360 too: an English title shows its end): added to the cramped-row founder call in open-work, with the review's two from lane call 2.
5. The routine form at 360 × 800 in `fa`: 9 px of page overflow from a Radix hidden `<input>` that escapes `InternalPageLayout`'s scroll box. *Owed*.
6. Playwright screenshots land in `client/.tmp/`: a proposal for `brief-common.md`, in the return.

## Owed

- **The routine form's 9 px page overflow in `fa` at 360 × 800** (a Radix Switch or checkbox's hidden `<input>`, absolutely positioned, whose containing block isn't the layout's scroll box). A candidate fix is `relative` on `InternalPageLayout`'s scroll div; it touches every form page, so it is a lane's, with every form spec rerun. → open-work.
- **A Persian reader's pass and a real screen reader** on `rhythm.dnd.*` (the drag instructions and announcements on Today and the look-ahead, `en` and `fa`): the client test checks only the strings. → open-work, founder.
- **The cramped-row call, widened** (the founder's, open-work's SR2 row): `/activities` at 360 px clips words in an action title, and the Focus and `/activities` rows wrap at 768 px (lane call 2).
- **The push** is not done in this run (PD-10). *Owed to the founder.*

## Flagged for close-out

- **`04-roadmap/01-known-issues-and-debt.md`**: nothing to strike or add that isn't an open-work row.
- **`02-architecture/03-frontend.md`**: if it describes the cross-out control's hit area as `-inset-[14px]`, or the drag handle's screen-reader text as dnd-kit's defaults, both changed. The new shared hook `components/rhythm/useDndAccessibility.ts` is the place a later sortable list takes its instructions from.
- **`03-engineering/01-testing.md`**: the e2e hit-area helper is strict (an ancestor hit is a miss) and scrolls each control into view; `layout360.spec.ts` is a new spec.
- **`07-build-plan.md` §5 SR9 item 4** says "legacy rows with no `forDate`"; built as rows with a null `gatherKey` (the return carries the correction).
- No data model, API, glossary or migration change.

## Verification

Checklist grades. §1's dead session and content packs, §2's list fields, scope rules, word boundaries and wizard/confirm/`date-fns` items, and §5 don't apply: no session code, pack, resolver, regex or migration.

| Item | Grade | How |
|---|---|---|
| §1 The daily flow | by test and probe | `gathering.integration.test.ts` 22 passed. With the bound removed, the lane's bound test fails on its assertion (32 rows read, 0 expected). A throwaway probe, not committed: a routine with two time blocks, a keyed row moved and retimed, a legacy row keyed at its move as `crossing.ts` does, an unmoved row with its key nulled, then the template retimed with `skipCompletedDates` on: 0, 0, then 3 created, then 0, 9 rows in all; and a run with no templates (an empty key list): 2 passed |
| §1 The fences | by test | `rhythmFences.unit.test.ts` passes; the announcements carry no digit (`useDndAccessibility.test.ts`) |
| §2.6 Network | by reading | no new call; `useApi` mocked in the new client tests |
| §2.7 Strings | by test and reading | six `rhythm.dnd.*` keys in both files; both `i18n:check-*` clean after the review's string fix. The Persian is informal and uses the glossary's words; a Persian reader's pass is owed |
| §2.7d Digits | by reading | no digit in any new string; no `Intl` |
| §2.7e Dates | by reading | "Later…" reads the calendar from `useAppDate`, as `DateField` does; no `date-fns-jalali` import; the wire value stays Gregorian `yyyy-MM-dd` |
| §3 Scope | by reading | inside §5 SR9 and its *Not here*, except lane call 2's side effects (founder) |
| §3 Dependencies | by reading | none added |
| §3 Tests | by reading | the bound in an API integration test; thin component tests with `useApi` mocked; the integration test's dates are fixed |
| §3 Lane report item 5 | by reading | answered under *Decided* |
| §3 Probes | by probe | above (gathering); in a throwaway Playwright spec on slot A, not committed, run against the branch and against `main`'s versions of the five layout files: row heights and wrapping on the actions list, `/activities`, the project form and Focus at 240, 300, 360, 414, 768 and 1280 px in `en` and `fa`; the calendar's list height and page scroll at 360 × 800, 360 × 640, 640 × 360, 1280 × 800 and 1280 × 600 (found the 8 px list) |
| §3 A test the review adds | done | the instruction test failed on the lane's strings ("expected … to contain 'Move up'"); the 640 × 360 test failed at 8 px (`en`) |
| §3 Flakes | none | one failure in the first e2e run (`session.spec.ts:532`, the Move down button detached until the 180 s timeout) had its cause found: the review wrote the locale files 18 s into that test and Vite's dev server reloaded the page under it. Rerun alone with nothing being edited: 1 passed |
| §3 Shared rules | by test | `CrossOutControl` and `ActionPreview` are shared: `crossing`, `today`, `actions`, `projects` and `action-form` specs rerun; `TrackerCalendar` has one spec (`layout360`) |
| §3 Known issues | none | |
| §4 Driven in a browser | screenshots, not a window | scripted Edge on slot A, screenshots looked at: Focus at 360 in `fa` and on `main` in `en` (the 520 px card), `/activities` at 360 on both, the calendar at 1280 × 800 and at 640 × 360 before and after the fix (in `fa` the Jalali date shows); the lane's 180 px and 360 × 800 screenshots |
| §4 The reflow rule | by test | six 180 px cases in `crossing.spec.ts`; Today's already exist |
| §4 Both calendars | by test and reading | "Later…": Gregorian by the e2e and the client test, Jalali by the client test with the field stubbed and by reading `date-field.tsx`; Jalali not driven in a browser (open-work's SR7 by-hand row holds it) |
| §4 Labels, keyboard | by test | the strict hit-area helper (an ancestor hit is a miss) passes on every control of the four specs: the cross-out control, the Reorder handle and "Don't ask" in `fa` hold 44 px; the drag instructions by the client test; a real screen reader is owed |
| §6 Acceptance | by test | AC-17 and AC-74 through the four strict specs; the open-work rows SR0, SR1, SR2, SR3 (two), SR6 and SR7 settled |
| §6 State of the build | done | `tracker/canon/04-roadmap/00-state-of-the-build.md` in root-sot |
| §7 The e2e suite on Linux | owed | the existing open-work row |
| §7 Persian copy | owed, founder | `rhythm.dnd.*` |
| §7 The live site | owed, founder | after MS2's deploy |

**Test counts at the review** (Windows build machine, slot A, Edge):

- API: `gathering.integration.test.ts` **22 passed** (22). `npx tsc --noEmit` in `api/` clean.
- Client, at land: 12 files (`ActionPreview`, `ClaritySession`, `CrossOutControl`, `DecompositionSession`, `FocusLookback`, `FocusPage`, `IntervalFormReviewSetting`, `LookAheadRowLater`, `rhythmFences.unit`, `SessionPage`, `TodayPage`, `useDndAccessibility`): **136 passed** (136). After the fixes: `useDndAccessibility`, `TodayPage`, `SessionPage`, `rhythmFences.unit`: **69 passed** (69). `npx tsc --noEmit` in `client/` clean; `i18n:check-missing` and `i18n:check-hardcoded` clean.
- e2e, at land: `capture`, `crossing`, `session`, `today`, `layout360`, `actions`, `projects`, `action-form`: 71 tests, **70 passed, 1 failed** (the reload above), the failed test rerun alone **1 passed**. After the calendar fix: `layout360.spec.ts` **4 passed** (4).
- No full suites (not a milestone; MS2's rerun follows).

**Cleaned up:** the throwaway probe spec was removed; its screenshots are under `client/.tmp/` (git-ignored).

---

## Changelog

- **0.1 · 2026-11-20** — Written by `verify SR9` (Opus 5.5, forked), from the lane report, the diff, the review's probes and runs, and its fix commit.
