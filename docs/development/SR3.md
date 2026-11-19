# SR3: Quick capture and item settings

*The stage record for session rhythm's SR3: what was built and decided, what is owed, what the canon must catch up on, and how it was verified.*

**Version 0.1 · Status: verified; ready to fast-forward local `main`, not pushed · 2026-11-19 · Owner: founder** · branch `sr3-capture` from `main` @ `051afcc` (`main` hadn't moved at the review, so nothing was merged in) · gate: `GATE OK` · card `tracker/modules/05-session-rhythm/briefs/SR3.md` in root-sot · reviewed by `verify SR3`, Opus 5.5, run unattended by `lifecycle/bin/drive` (`unattended.md`). The run's injected context said the checkout was missing (`fatal: cannot change to '/e/_root/tracker'`); it wasn't, and the review ran on the lane's worktree (see the capture note).

---

## Built

- **The nine re-review items from SR0/SR1** (open-work row "from a second review on Opus 5.5"), one commit each but 4+5, each with a test seen failing first by the lane:
  1. uncross clears any other day's open crossing (`crossedAt` set, no answer), without restoring a date, so a later day's control isn't dead (`74164d1`);
  2. uncross restores `movedFromKey` only while the item is still on the crossing's day (`c9a02ae`);
  3. `setCrossed` runs in one interactive `$transaction`, queued per action by `withUserLock("cross:<id>")`, with P2002 retried twice (`527978a`);
  4. `ActionPreview`'s cross control has an in-flight guard (`ffee5af`);
  5. a failed crossing save stays as the person set it, with "Not saved." and Try again, on `ActionPreview`, Today (kept on the open list), the Focus card, and Focus's Undo, which no longer ignores a null result (`ffee5af`, `b3ff67c`);
  6. `dayList.ts` holds the six-character escape `"\u0000any-time"`, with a source fence for NUL bytes under `services/rhythm` (`e39de34`);
  7. the `actions` query batches `crossedPending` (`0af83ff`);
  8. a crossing writes a legacy gathered row's `gatherKey` before it moves it (`bbcad7b`);
  9. `runActionGathering` checks `todayDate` and `endDate` with `isValidDateKey` (`2494b61`).
- **API** (`3cd9e89`): `captureAction(title, todayKey, dateKey, noDate, startTimeOfDay)` in `services/rhythm/capture.ts`. It trims the title and refuses an empty title or one over 200, a date before `todayKey`, or a date with no-date. It saves a standalone, "ask me" action on the day (today when none is given) or with no date, sets `firstDueKey`, and drops a time sent with no date. `reviewSetting` on `Interval` and `Routine` in the SDL, and as an argument on `addAction`, `updateAction`, `addInterval`, `updateInterval`, `addRoutine` and `updateRoutine`.
- **Client** (`18487d7`, `3f535c3`):
  - `AppTopBar` above `<Outlet />` in `ProtectedAppLayout`, only when signed in and not on `/login` or `/register`: one control, "Add" ("+" on a phone, "+ Add" from `md`). It hosts the capture sheet and the 4 s `role="status"` toast, and dispatches `tracker:captured` (`components/capture/events.ts`); Today listens and re-reads its list.
  - `useCaptureKey`: `event.code === "KeyN"`, no modifier, not composing or repeating, not in a field, not while any `[aria-modal="true"]` exists.
  - `useFocusTrap`: focus to `data-autofocus`, Tab wraps, Escape closes, and focus goes back where it was.
  - `CaptureSheet`: a bottom sheet on a phone and a centred modal from `md`. It holds the title, the day chips (Today, Tomorrow, the day after tomorrow by weekday name, "Pick a date…" with `DateField` from today, "No date yet") and a Time chip. Cancel shows on desktop only. A failed save keeps the text, with `NotSavedLine`. The day sent is the key at save: the Today chip sends no `dateKey`, and a chosen day already past is moved up.
  - `role="dialog" aria-modal="true"` added to eight modals that lacked it (`ActionPreview`'s postpone modal, `ProjectPreview`'s four, `DodClarityWizard`, `NotesModal`, `ModuleIntroOverlay`).
  - `ReviewSettingField` (Ask me / Don't ask / Just to know, with W39's help lines) on `ActionForm` and `IntervalForm` (interval and routine).
  - AC-26: no estimate or start time required on `ActionForm`, `AddActionWidget` (`ProjectPreview`, `ProjectForm`), Focus's `AddActionForm` and `ReschedulePopover`; the 0–1440 range is kept. `actions.errors.estimatedRequiredWithDueDate` and `timeRequiredToday` are removed, and `focus.minutesNeeded` became `focus.minutesOptional`. `ActionForm` stops sending `done` on edit.
- **e2e** (`693f8d0`): `capture.spec.ts`, 12 tests (J2.7–J2.10, J5.1–J5.3, the bar on and off the sign-in pages, hit areas, the 180 px reflow, and SR2's owed "just to know" row on Today).
- **The review's three fixes** (see *Verification*):
  - `9f282a6`: `ActionForm`'s start-time and estimate labels rendered `` `($optional)` `` as literal text on both forms;
  - `dddbb3a`: `actions.maxTimeHelp` still said "Required when a due date is set." in `en` and `fa`, and `fa` had Persian digits;
  - `22fa9a6`: `capture.spec` J2.7's `getByRole("status")` also matched @dnd-kit's live region.

## Decided

The card's six decisions (the weekday chip, the hook-based focus trap, the toast in `AppTopBar`, `reviewSetting` in the SDL, the nine items first, e2e making its own data) are kept as built. The lane's own calls, from its report's part 4:

| # | Lane's call | Review |
|---|---|---|
| 1 | Items 4 and 5 share one `ActionPreview` commit | Accepted: the same function |
| 2 | "Stays crossed" is "stays as set". A failed uncross stays uncrossed. On Today, a failed row stays on the open list | Accepted. The fold is closed, so "Not saved." there would never be seen |
| 3 | Item 3 needs the per-action `withUserLock` around the transaction, because SQLite's deferred transactions answer each other with `SQLITE_BUSY`. The P2002 retry is kept but never hit | Accepted. The lock is in-process, and production runs one API container (`config.md` §7). The retry is defence in depth, untested |
| 4 | Item 1 deletes every other day's open record on any uncross, and keeps a record that holds an answer | Accepted, as item 1 asked ("clear without restoring"). **For SR4:** an earlier day's crossing that the person uncrosses on a later day leaves nothing for that day's look-back to ask about. That is the intent, and SR4 should not expect the record |
| 5 | Item 9 fixes `todayDate` as well | Accepted |
| 6 | The refusal text "Choose a day or no date, not both." and "Time must be HH:mm". A time sent with no date is dropped | Accepted. Flagged for `02-graphql-api.md` |
| 7 | The day chips (the Today chip sends no key; a past choice moves up at save; a typed earlier date snaps to today; a phone shows only the selected chip until it is tapped) | Accepted. The midnight rule is tested in `Capture.test` (two fake-clock tests) |
| 8 | The top bar holds only Add. The dialog is named "New action" and its submit "Add" | Accepted. Existing `/Add action/i` selectors still match once |
| 9 | The toast and `tracker:captured` live in `AppTopBar`, and Today re-reads its list | Accepted. SR7 wires the look-ahead |
| 10 | `aria-modal` added on eight modals | Accepted. None has an accessible name (no `aria-labelledby`); see *Owed* |
| 11 | AC-26 lifted beyond the card's three forms (`AddActionWidget`, `ProjectForm`, `ReschedulePopover`, `timeRequiredToday`) | Accepted. AC-26 says "no form and no resolver", so `ReschedulePopover` is inside it (report part 5 item 2) |
| 12 | Persian copy is the lane's own, informal, with Western digits | Accepted pending the Persian reader (*Owed*) |
| 13 | `updateAction` already ignores `done`; `ActionForm` stops sending it | Accepted |

**The lane report's part 5**, answered:
1. The card's "tests that change on purpose" missed two `FocusPage` tests and one `crossing.integration` test. They were changed on purpose, and the change is accepted.
2. Answered in row 11 above.
3. Accepted (row 3).
4. The extra `isPublic` gate is accepted. The e2e asserts both sign-in pages.
5. Line numbers only; nothing to answer.
6. W9's rule is the card's; accepted.
7. `FocusCard`'s local intent map, cleared when the project prop changes, is accepted.
8. The `brief-common` proposal goes to the main session.

## Owed

- **The calendar scrolls the page by 20 px on a phone with the top bar.** Measured at 360 × 800 in `en` and `fa`: 0 px without the bar, 20 px with it. The cause is `TrackerCalendar.tsx:209`'s `min-h-[60vh]` list: the 48 px bar leaves the column too short for the header, the list and the view switcher. The time map gains 2 px in `en`. The routine form's page overflow grows by 48 px (5 → 53 `en`, 21 → 69 `fa`) and wasn't traced. Today, Focus, the action form and the actions list measure 0. A fix changes the calendar's layout at its designed size, so it isn't the review's. *Owed,* to a lane or SR6's UI pass, needed by MS1. → open-work.
- **Error text contrast.** `text-amber-600` is `#e17100` in Tailwind 4, 3.19:1 on white, under AA's 4.5:1 for 14 px text. It is used by SR1's `NotSavedLine` and now by capture's title error. A colour change is a design call. *Owed,* founder, needed by MS2. → open-work.
- **Focus's toasts share one slot.** The capture toast, Focus's Undo toast and the new failed-undo line all sit at `bottom-20`/`md:bottom-6`, `z-40`, so a capture during Undo's window stacks them. The failed-undo line names no item and has no dismiss until a retry succeeds. *Owed,* to SR6's UI pass or the founder, by MS2. → open-work.
- **"Added to <weekday>" for a picked date** more than a week ahead names only the weekday (W10's wording). *Owed* to the founder: keep it, or add the date. → open-work.
- **The interval form's review setting** isn't driven: the review saved a routine with "Don't ask" through the form, and read `dontAsk` back from `routines`. *Owed,* a small `IntervalForm` client test, by MS1. → open-work.
- **By-hand checks** (ceiling): `N` and the sheet on a real phone in `fa` over the software keyboard; a real screen reader on the sheet, the chips' `aria-pressed`, the review-setting radios and the eight unnamed dialogs; the Jalali `DateField` inside capture. *Owed,* founder, MS2's by-hand list. → open-work.
- **Persian copy** for `rhythm.topBar.*`, `rhythm.capture.*`, `rhythm.reviewSetting.*`, `focus.minutesOptional` and the corrected `actions.maxTimeHelp`. *Owed,* a Persian reader, by MS2. → open-work (ceiling).
- **The push** is not done in this run (PD-10). *Owed to the founder.*

## Flagged for close-out

- **`tracker/canon/02-architecture/02-graphql-api.md`:** `captureAction` and its refusals; `reviewSetting` on `Interval`, `Routine` and the six mutations; `actions` attaches `crossedPending`; `runActionGathering` validates real dates; `setCrossed`'s per-action queue and its other-day clearing (items 1–3).
- **`tracker/canon/02-architecture/03-frontend.md`:** `AppTopBar`, `CaptureSheet`, `capture/events.ts` (`tracker:captured`), `useCaptureKey`, `useFocusTrap` and `ReviewSettingField`. `ProtectedAppLayout` now has a 48 px bar above every page. The estimate and start-time requirements are gone from the five forms.
- **`tracker/canon/02-architecture/04-conventions.md`:**
  - convention 4's "estimate required with `tbd`" is superseded by AC-26;
  - add the rule that every modal sets `role="dialog" aria-modal="true"`, because `N` relies on it.
- **Focus Periods' spec, AC-18 and AC-19** ("a day needs minutes"), superseded by AC-26; their tests changed here.
- **`tracker/canon/04-roadmap/01-known-issues-and-debt.md`:**
  - **B-16** no longer describes a defect, since AC-26 removes the rule it enforced; strike it as superseded;
  - SR2's flagged NUL byte in `dayList.ts` is fixed (item 6);
  - the `crossing.spec.ts` flake's likely cause is fixed (item 3);
  - add Persian digits in `actions.errors.estimatedRange`, `actions.estimatedHelp` and `actions.estimatedPlaceholder` (convention 7d, older than this stage).
- **`tracker/canon/03-engineering/01-testing.md`:** @dnd-kit renders a `role="status"` live region, so e2e finds a toast by its test id as well as its role.

## Verification

Checklist grades. §1's content-pack item, §2's 2 and the word-boundary item, and §5 (schema) don't apply: no list field, no content pack, no text matching, no migration.

| Item | Grade | How |
|---|---|---|
| §1 Ownership | by reading and test | `captureAction` sits behind `requireAuth` and writes `ctx.user.id`; `updateAction`'s `reviewSetting` comes after `ensureOwned`; the interval and routine resolvers keep their checks; `capture.integration` keeps `addAction`'s stranger-project refusal |
| §1 The daily flow | by test | `gathering.integration`, `today.integration`, `dayList.integration`, `rhythm.integration` pass; `actionGathering.ts` untouched (item 8 imports `gatheredActionKey`) |
| §1 A dead session | by reading | `authSession.ts` untouched; capture calls go through `useApi` |
| §1 The fences | by test | `noticingFences`, `reflectFences` (with `recurrence.unit`, caught by the same glob), `sourceText.unit` (the new NUL fence), client `rhythmFences.unit`; the nine content test files pass |
| §2 3–4 Validation | by test and probe | capture refuses bad dates, times, both-day-and-no-date; range 0–1440 kept in every lifted form |
| §2 6 Network | by reading | `CAPTURE_ACTION` and the `reviewSetting` fields in `queries.ts`, through `useApi().call` |
| §2 7 Strings | by test | both i18n checks green after the review's fix; the stale help line fixed (`dddbb3a`) |
| §2 7d Digits | by test and screenshot | new strings use Western digits; `maxTimeHelp` corrected; three older strings flagged |
| §2 7e Dates | by reading | the weekday chip and toast through `useAppDate().fmt`; wire keys from `toLocalDateString`/`addDaysToDateKey` |
| §2 8–10 | by reading | no wizard; no destructive action added |
| §3 Scope | by reading | inside §5 SR3 and the nine items; AC-26's wider reach accepted (Decided, 11) |
| §3 Dependencies | by reading | none added |
| §3 Tests | by test | logic in API integration tests; client tests mock `useApi`; dates computed, not fixed to today |
| §3 Lane report item 5 | by reading | answered under *Decided* |
| §3 Probes | by probe | `captureAction`, in a throwaway file, with inputs its tests don't hold: whitespace and tabs around 200 characters (kept, 200), 100 emoji (kept; 101 refused: the limit counts UTF-16 units on both sides), only `\n\t ` (refused), an empty time (dropped), `noDate: false` with a day (saved), `24:00` and `9:00` (refused), 29 Feb 2028 (kept). `updateAction` with `reviewSetting: null` (unchanged), then `justToKnow` (crossing refused). An uncross on a later day with no records (no-op), and after a cross on an earlier day (record cleared, day kept). All as intended. The NUL fence: no NUL byte under `api/src` or `client/app` (`grep -P '\x00'`). The bar's height on seven pages, with and without the bar (*Owed*) |
| §3 A test the review adds | by test | `ActionFormSettings`: the two label tests failed on the unfixed form (`'actions.timeToDo \`($actions.optional)\`'`); the two locale tests failed on the unfixed strings (`not to match /required/i`, `to contain '1440'`). A page-overflow e2e was written and failed on the calendar, but its fix isn't the review's, so it was withdrawn with the fix attempt and the case is owed |
| §3 Flakes | none open | J2.7's failure had a cause (the selector) and was fixed; 3 of 3 after. `crossing.spec.ts` passed 4 of 4 at the review and 20 of 20 (×5 alone) at the lane, after item 3 |
| §3 Shared rules | by test | `crossing.ts` → `crossing.integration`, `crossing.spec`, `today.spec`; `ActionForm`, `ProjectPreview`/`ProjectForm` → `action-form.spec`, `actions.spec`, `projects.spec`, `ActionFormSettings`, `ActionFormTags`; `root.tsx` and the modal files → `DodClarityWizard`, `NotesModal`, `GoalPreview`, `ManageGoalStatus` tests; the locale files → both i18n checks and `rhythmFences.unit` |
| §3 Known issues | flagged | B-16 superseded; the NUL byte and the flake's cause fixed; older Persian digits added |
| §4 Driven in a browser | screenshots, not a window | a throwaway Playwright pass (Edge, slot A) at 360 px in `en` and `fa` over Today, Calendar, Focus, the time map, the action form, the routine form and the actions list, with the sheet open on Today; at 1280 px `en` the sheet with Cancel and Tab focus, and the calendar. All looked at. `fa` is `dir=rtl` with "+" at the inline end; no sideways scroll on any page. Light scheme only (checklist 0.3) |
| §4 The reflow rule | by e2e | `capture.spec`'s sheet at 180 and 360 px after `document.fonts.ready`; `today.spec`'s four reflow tests with the bar above the column |
| §4 Both calendars | by screenshot, partly | Today's date line and the calendar in Jalali in `fa` (Western digits); the weekday chip names the Gregorian weekday in `en` and the Persian one in `fa`. The Jalali `DateField` inside capture wasn't driven (*Owed*) |
| §4 States | by test | the sheet: refusal (J5.1), failed save with "Not saved." (`Capture.test`), saving (`useSubmitGuard`'s loading); the failed cross on each surface |
| §4 Labels and keyboard | by test and reading | every chip, the Time chip and the bar's Add are named buttons; the radios are labelled with described help; Tab wraps and Escape closes (e2e); focus is visible on chips (screenshot). Gaps: the unnamed dialogs (*Owed*) |
| Design checklist: contrast | by computation | `amber-600` 3.19:1 on white (*Owed*); everything else uses the kit's existing tokens |
| Design checklist: touch targets | by e2e | `expectHitAreas` on the bar's Add and every sheet button (44 px) |
| Design checklist: text scaling | by e2e | sheet at 180 px, no control outside, no sideways scroll |
| §6 Acceptance | by test | AC-23 (bar on protected pages, absent on sign-in; `N` with `KeyN` in `fa`; `n` in a field typed), AC-24 (title only, no date, a day, time optional), AC-25 (spaces and 201 refused, nothing saved), AC-26 (five forms and `updateAction`; labels and help line after the review's fixes), AC-27 (trap, start on title, Escape and outside without saving, focus returned), AC-71 (`min` today, server refuses yesterday) |
| §6 State of the build | done | `tracker/canon/04-roadmap/00-state-of-the-build.md` in root-sot |
| §7 Persian copy quality | owed, founder | the new and corrected strings |
| §7 The live site | not applicable | no deploy until MS2 (PD-10) |

**Test counts at the review** (Windows build machine, slot A, `msedge`, branch at `22fa9a6` and its predecessors):

- API: the lane's 11 files, **144 passed** (`capture.integration`, `actions.integration`, `crossing.integration`, `dayList.integration`, `gathering.integration`, `sourceText.unit`, `today.integration`, `orderDay.integration`, `rhythm.integration`, `schema.unit`, `rhythmSchema.unit`). Fences: `noticingFences`, `reflectFences` and `recurrence.unit`, 3 files, **67 passed**. Content: 9 files, **231 passed**. `tsc --noEmit` clean.
- Client: 14 files, **157 passed** (`ActionFormSettings`, `ActionFormTags`, `ActionPreview`, `Capture`, `DodClarityWizard`, `FocusLookback`, `FocusPage`, `GoalPreview`, `ManageGoalStatus`, `NotesModal`, `TodayPage`, `projectStatus`, `rhythmFences.unit`, `CrossOutControl`), then `ActionFormSettings` again after the locale fix, **8 passed**. `tsc --noEmit` clean. Both i18n checks green.
- e2e, first run: `action-form` 2, `actions` 5, `capture` 11 of 12 (J2.7, the selector), `crossing` 4, `projects` 3, `today` 11: **36 passed, 1 failed**. After `22fa9a6`: `capture.spec` **12 passed**, J2.7 `--repeat-each=3` **3 passed**.
- No full suites (not a milestone).

---

## Changelog

- **0.1 · 2026-11-19** — Written by `verify SR3` (Opus 5.5, unattended), from the lane report, the diff, the review's probes, runs and browser pass, and its three fix commits.
