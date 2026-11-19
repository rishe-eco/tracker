# SR7: Session screens: look-ahead, when and where

*The stage record for session rhythm's SR7: what was built and decided, what is owed, what the canon must catch up on, and how it was verified.*

**Version 0.1 · Status: verified; ready to fast-forward local `main`, not pushed · 2026-11-19 · Owner: founder** · branch `sr7-session-look-ahead` from `main` @ `9bf3e1b` (`main` hadn't moved at the review, so nothing was merged in) · gate: `GATE OK` · card `tracker/modules/05-session-rhythm/briefs/SR7.md` in root-sot · reviewed by `verify SR7`, Opus 5.5, forked.

---

## Built

Client only: no API change, no schema change, no new dependency.

- **The look-ahead** (`7c7e545`): `components/session/LookAheadStep.tsx`, `LookAheadRow.tsx`, `PlaceList.tsx`, `SessionToast.tsx` and the view types in `types.ts`, replacing SR6's placeholder in `SessionPage.tsx`.
  - On each showing: read the view, gather to the day before its next date (`runActionGathering`, as Today does on mount), read again. A failed gathering keeps the first read and puts one line with **Try again** where the days were; the head, "From before" and "No date yet" stay. A failed first read is one line with **Try again**.
  - The next date as six chips, today+2 to today+7, the stored one pressed; "From before" and "From the gap" under it with "Keep on…" day chips and "Let them all go" (collapses to a dimmed line, Undo in the notice); `markShown` once per block per showing; "No date yet" as a closed fold with "Place on…".
  - One column of days, today first: Today's order, timed rows then "Any time" (the subheading only when a day has both), the amber overlap edge, a Time Theme strip per day and a row band from `tagColorClasses(…).band` where the row's time falls in a theme; "Nothing planned."; "+ Add to <day>" opening the capture sheet fixed to that day.
  - A row: a handle (hold-to-drag, within one start time and one day), and "⋯" opening a panel in the row's flow: Move to (the other shown days, "Later…" with a date at or past the next date, "No date yet"), Move up/Move down, a time, Remove with an undo notice. Crossed rows aren't drawn.
  - Each save shows "Not saved." with **Try again** where it failed; a move, a time or a placement is drawn only once the server has it.
- **When and where** (`7c7e545`): `WhenWhereStep.tsx`. It reads the view for the next date, time and place; the prompt, a time, a place that stops at 80 with "That's as long as a place can be."; time and place saved together when a field is left and again at Finish; **Add to my calendar** downloads `tracker-session.ics` with a notice; **Finish** is save, `finishSession`, then `/`.
- **`lib/ics.ts`** (`7c7e545`): `buildIcs`, `escapeIcsText`, `foldIcsLine` (75 octets by UTF-8, never inside a code point), `downloadIcs`. One `VEVENT`, random `UID`, `DTSTAMP` in UTC, a floating `DTSTART` with `DURATION:PT30M` or `VALUE=DATE`, no item data.
- **Shared** (`7c7e545`): `components/today/dayOrder.ts` (`groupKeyOf`, `groupPositions`, `reorderGroup`, moved out of `TodayPage.tsx`); Today now puts a failed `orderDay` back and shows "Not saved." with **Try again**; `CaptureSheet` takes an optional `fixedDateKey`; `queries.ts` gains `GET_RHYTHM_LOOK_AHEAD` and SR5's eight mutations.
- **Outside the card** (`372d189`): `app/index.tsx` mounts `StaleBuildNotice`. The app's entry (`index.html` → `app/index.tsx`) builds its own router and never renders `root.tsx`'s `Layout`, where SR0 mounted it, so "Tracker was updated. Reload" (AC-72) was never drawn. Found by the J5.10 e2e.
- **Keys** `rhythm.session.noDateYet`, `lookAheadStep.*`, `whenWhere.*` in `en` and `fa`; the unused `rhythm.session.placeholder` removed.
- **Tests** (`7c7e545`, `372d189`): `ics.unit.test.ts` (13), `SessionPage.test.tsx` (29 new, placeholder assertions dropped), `TodayPage.test.tsx` and `Capture.test.tsx` (one describe each), `rhythmFences.unit.test.ts` (scans `components/capture` and `lib/ics.ts` too, and the source for a `count` option), `session.spec.ts` part 2 (14).
- **The review's fixes:** the new source fence missed a shorthand `t("…", { count })` and now catches it (`1915226`); `session.spec`'s "capture onto a day" waits for the sheet to close before opening the fold (`e832c3c`).

## Decided

**The card's *Decided here*:**

| # | Decision | Review |
|---|---|---|
| 1 | Gather to the day before the shown next date when the look-ahead opens, then read | Accepted as built in two reads (lane call 1): the next date is only in the view, so the client reads, gathers, and reads again. Closes open-work "SR5: the look-ahead query only reads" |
| 2 | The view fetched fresh on each showing | Accepted: the step is mounted on each showing and reads on mount, also after a return from Look back. Closes open-work "SR6: the gap choice can change from the Look back link" |
| 3 | A failed `orderDay` drawn on the look-ahead and on Today | Accepted: both put the group back and show "Not saved." with Try again (`TodayPage.test`, `today.spec` and `session.spec`). Closes open-work "SR2: a failed `orderDay` isn't drawn" |
| 4 | The look-back foot label stays as SR6 built it | Held: `SessionPage.tsx`'s look-back is unchanged |
| 5 | e2e on a fresh user with `page.clock`, T0 = 2026-12-01, the re-signed token | Held |
| 6 | No new dependency | Held |

**The lane's calls** (report part 4):

| # | Lane's call | Review |
|---|---|---|
| 1 | Two reads on open | Accepted (card 1) |
| 2 | `LookAheadRow` composed, `TodayRow` untouched; the "⋯" panel in the row's flow | Accepted: plate 7's row has a handle and a separate "⋯"; `TodayRow.tsx` is not in the diff. The panel holds at 180 px (probe below) |
| 3 | A move is drawn only once `planItem` lands; on failure the row stays with its own "Not saved." and the chosen chip pressed | Accepted: a correction-free reading of S13 (nothing shown that isn't stored). Plate 7 draws the row already moved; **the founder may refuse it on the diff** |
| 4 | Crossed rows not drawn in the look-ahead | Accepted by reading: W23 is Today's row "without the cross-out control"; a crossed item is today's business. For the founder to refuse on the diff |
| 5 | "Any time" subheading only when a day also has timed rows | Accepted |
| 6 | A row's time saved on Enter or on leaving the field; "Later…" sends a date at or past the next date | Accepted for the time. **"Later…" is a finding** (below, *Owed*): it sends on every change, and a native date field changes on each arrow step |
| 7 | Remove by an undo notice, not `ConfirmDialog` | Accepted: spec §4.6 and W23 give Remove an undo; convention 9's dialog is for what can't be undone |
| 8 | When and where saves time and place together on leaving a field and at Finish; Finish is save, `finishSession`, `/` | Accepted. Probed: leaving a field by clicking Finish sends `setWhenWhere` twice with the same values (the blur's save is still out when Finish checks); the write is idempotent, so harmless |
| 9 | The foot is "Continue": `completeLookAhead`, `refresh()`, then When and where | Accepted |
| 10 | `markShown` once per block per showing, a failure retried silently | Accepted (PD-14: shown is on render, not a choice) |
| 11 | A capture with no date also re-reads the view | Accepted: "No date yet" is on the screen |
| 12 | `useRetryableSave` per save; row, block and order failures keyed by id | Accepted |
| 13 | `dayOrder.ts` extracted from `TodayPage.tsx` | Accepted: a move, not a rewrite; `TodayPage.test` and `today.spec` pass |
| 14 | `SessionToast` new; `DontAskToast` left as SR6 built it | Accepted. Both sit at `bottom-6`; only one step is on screen at a time, so they don't meet |
| 15 | `fa` terms the spec doesn't fix | Accepted as proposals; checked against the spec's §2.2 #17 (it fixes «از قبل»; «بقیه رو رد کن» is Skip the rest, not "Let them all go"). For the founder to refuse on the diff; a Persian reader's pass is owed |
| 16 | Stale canon | Carried to *Flagged for close-out* |

**The lane report's part 5**, answered:
1. `StaleBuildNotice` mounted in `index.tsx`: **accepted** as a defect fix inside the stage (AC-72 is on the card's J5.10 test, and the fix is one element). Checked: `index.html` loads `app/index.tsx`; `StaleBuildNotice` uses no router hook, so it can sit outside `RouterProvider`. `root.tsx`'s `Layout` still mounts a second copy that never renders: left, flagged for close-out.
2, 3 and 5: the card's and plate's readings; calls 2 and 3 above.
4. A time input's Tab moves between its parts: Enter commits too (call 6).
6. `SessionPage`'s `todayKey` is fixed at mount (SR6's pattern), where the card says "at the call". Accepted for a visit; a page left open across midnight keeps yesterday's key until reloaded. → *Owed*, for the founder.
7. `npm ci --legacy-peer-deps`: no problem.
8. `E2E_REUSE=1` for e2e-heavy lanes: proposed for `brief-common.md` (the return of `verify SR7`).

## Owed

- **"Later…" commits on every change** (`LookAheadRow.tsx`, the `DateField`'s `onChange`). In Edge's native date field one ArrowUp on the day sends the next date + 1, and the row leaves the screen before the person reaches the day they meant; typing a whole day and picking from the popup work. Commit on Enter or on leaving the field (the Jalali field emits once, on a click, so it needs its own check), or add a small "Move" button. A behaviour change, so a lane's. → open-work, by MS2.
- **`todayKey` fixed for the visit** on `/session` (report part 5 item 6): keep SR6's pattern, or read the key at each call as the card says. → open-work, founder.
- **The look-ahead's row at 180 px** is as cramped as Today's: nothing overflows, but titles break inside words. A layout call. → open-work, SR2's row amended.
- **By hand:** the look-ahead and When and where with a real screen reader and on a phone, in both languages (the "⋯" panel's expanded state, the five identical "Keep on…"/"Place on…" names whose row title is their only context, the drag handle's instructions); the `.ics` imported into Outlook, Google and Apple calendars (P0-4); "Later…" in Jalali; a Persian reader's pass on `lookAheadStep.*` and `whenWhere.*`. → open-work, *Past the verification ceiling*.
- **The push** is not done in this run (PD-10). *Owed to the founder.*

## Flagged for close-out

- **`tracker/canon/02-architecture/03-frontend.md`:** the session page's look-ahead and When and where steps; `CaptureSheet.fixedDateKey`; `lib/ics.ts`; `components/today/dayOrder.ts`; `StaleBuildNotice` mounted in `app/index.tsx`, and the app's entry being `index.html` → `app/index.tsx` (not `root.tsx`'s `Layout`, which holds a dead second copy).
- **`07-build-plan.md` §5 SR7** (correction-only): the gather on open is "read, gather to the next date − 1, read again"; a move is drawn once saved (call 3); "TodayRow without the cross-out control" became a composed `LookAheadRow`; there is no band component (D-14), the band is a row's classes plus the day's theme strip.
- **`team/open-work.md`:** struck by this review: "SR2: a failed `orderDay` isn't drawn", "SR5: the look-ahead query only reads", "SR6: the gap choice can change from the Look back link", "SR6: `session.spec.ts` has no 180 px reflow run".
- **Known issues** (`04-roadmap/01-known-issues-and-debt.md`): AC-72's line was never drawn in the app from SR0 until this stage; if the file lists the stale-build line as done or as an issue, it should say fixed at SR7.

## Verification

Checklist grades. §1's ownership, daily flow and content packs, §2's 2, 3–4 and word boundaries, and §5 don't apply: a client-only stage with no resolver, list field, text matching or migration.

| Item | Grade | How |
|---|---|---|
| §1 A dead session | by reading | `authSession.ts` and `root.tsx` untouched; `index.tsx` gained only the notice |
| §1 The fences | by test and probe | `rhythmFences.unit` passes. A shorthand `t("…", { count })` slipped the new source scan (the review's fix, `1915226`, its assertion seen failing first); a planted `{ count }` in `components/session/types.ts` then failed "no module file passes a `count` option", and was reverted. The lane planted `text-red-500` in `lib/ics.ts` and a `count` in `capture/events.ts` |
| §2 6 Network | by reading | every call through `useApi()` and `queries.ts`'s new constants |
| §2 7 Strings | by test and reading | `i18n:check-missing` "All translations look good!", `i18n:check-hardcoded` "No hardcoded UI strings found."; the spec's §2.2 #17 terms used as given |
| §2 7d Digits | screenshots, not a window | Western digits in `fa` (chips "جمعه 13", "سه‌شنبه 10 آذر", theme "09:00–12:00"); no `Intl` call in the new files |
| §2 7e Dates | by reading | rendered dates through `useAppDate`'s `fmt`; keys through `addDaysToDateKey`/`parseDateOnly`; `ics.ts` takes Gregorian keys only (a wire value) |
| §2 8–10 | by reading | When and where's fields commit as left; Remove has an undo, not a dialog (call 7) |
| §3 Scope | by reading | inside §5 SR7 and its *Not here*, plus the open-work rows the card named, and `StaleBuildNotice`'s one-line mount (accepted, part 5 item 1) |
| §3 Dependencies | by reading | none added |
| §3 Tests | by test | component tests mock `useApi` and pin the clock to 2026-12-01; `ics.unit` pins `now` and the `UID`; e2e seeds by API with `page.clock` |
| §3 Lane report item 5 | by reading | answered under *Decided* |
| §3 Probes | by probe | `ics.ts`: a blank place dropped; a lone CR escaped; "24:00" and "9:00" fall back to all-day; 4-byte emoji folded within 75 octets, never inside a code point; 75 octets unfolded, 76 folded; a bad key throws. Edge's native date field: typing "31" emits once, but each ArrowUp emits (the "Later…" finding). A held drag on a look-ahead row orders within its group and survives a reload; a drop onto another day does nothing (the lane's part 6, now driven). Leaving a field by clicking Finish sends `setWhenWhere` twice (harmless, call 8). All in throwaway specs, not committed |
| §3 A test the review adds | done | the fence's shorthand assertion, seen failing on the old pattern ("expected false to be true"), then passing |
| §3 Flakes | none left | `session.spec` "capture onto a day…" failed 1 of 1 in the full run on a cause found in the test (it clicked the sheet's "No date yet" chip, not the fold); fixed in the test (`e832c3c`), then 5 of 5 alone |
| §3 Shared rules | by test | `dayOrder.ts` (Today, the look-ahead): `TodayPage.test`, `SessionPage.test`, `today.spec`, `session.spec`; `CaptureSheet` (`fixedDateKey`): `Capture.test`, `capture.spec`; `index.tsx`: `staleBuild.test` and J5.10's e2e |
| §3 Known issues | flagged | AC-72's line was never drawn before this stage (close-out) |
| §4 Driven in a browser | screenshots, not a window | Edge (Playwright), light scheme, `en` and `fa`, 180 and 360 px: the look-ahead (chips, "From before", the "No date yet" fold, the days with the overlap edge, the theme strip and band), an opened row panel with a failed move, When and where. `fa` mirrored: the handle on the right, "⋯" on the left, the fold's chevron flipped, the overlap edge on the start side. At 180 px titles break inside words (open-work, SR2's row amended) |
| §4 Reflow | by test and probe | `expectReflow` on `/session` at 180 and 360 px in `en` and `fa`, look-back and look-ahead with a row open (4 tests); the review's probe measured no horizontal scroll at 180 and 360 px in both languages with the panel open and closed |
| §4 Both calendars | screenshots | Gregorian in `en`, Jalali in `fa` (headings, chips, the prompt's date). "Later…" in Jalali isn't driven (owed by hand) |
| §4 States | by test | loading skeleton, a failed first read, a failed gathering (one line, the head stays), "Nothing planned.", each save's failure |
| §4 Labels, keyboard | by reading and probe | every control is a labelled `button` or input; "⋯" carries `aria-expanded`; chips carry `aria-pressed`. Enter on "⋯" opens the panel and Tab moves into it with the browser's focus outline. The "Later…" date can't be stepped by arrow keys (owed). The identical "Keep on…" names are left to the screen-reader pass |
| Design: contrast | not re-measured | the amber "Not saved." line is open-work's SR3/SR6 row; this stage adds no new colour beyond the kit's and the tag palette's |
| §6 Acceptance | by test | AC-42, AC-45, AC-47, AC-59, AC-61, AC-62, AC-64, AC-69, AC-70, AC-73, AC-74, each named in the lane report's part 3, all passing at the review |
| §6 State of the build | done | `tracker/canon/04-roadmap/00-state-of-the-build.md` 0.50 in root-sot |
| §7 Persian copy | owed, founder | open-work |
| §7 The `.ics` in a real calendar | owed, founder | open-work (P0-4, MS2) |
| §7 The live site | not applicable | no deploy until MS2 (PD-10) |

**Test counts at the review** (Windows build machine, Edge, slot A `E2E_API_PORT=4010 E2E_WEB_PORT=5183`):

- At land (`372d189`): client `ics.unit`, `SessionPage.test`, `rhythmFences.unit`, `TodayPage.test`, `Capture.test`, `staleBuild.test`: 6 files, **102 passed** (13 + 47 + 9 + 8 + 19 + 6). `tsc --noEmit` clean; both i18n checks pass. e2e `session.spec` + `today.spec` + `capture.spec`: **48 passed, 1 failed** of 49 ("capture onto a day…", the race above), 3.3 min.
- After the fixes (`e832c3c`): `rhythmFences.unit` **9 passed**; e2e "capture onto a day…" **5 of 5** alone (`--repeat-each=5`).
- No API run (no API change). No full suites (not a milestone; MS2 follows SR8).

---

## Changelog

- **0.1 · 2026-11-19** — Written by `verify SR7` (Opus 5.5, forked), from the lane report, the diff, the review's probes and runs, and its two fix commits.
