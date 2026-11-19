# SR2: Today, with the gate retired

*The stage record for session rhythm's SR2: what was built and decided, what is owed, what the canon must catch up on, and how it was verified.*

**Version 0.1 · Status: verified; ready to fast-forward local `main`, not pushed · 2026-11-19 · Owner: founder** · branch `sr2-today` from `main` @ `35bf320` (`main` hadn't moved at the review, so nothing was merged in) · gate: `GATE OK` · card `tracker/modules/05-session-rhythm/briefs/SR2.md` in root-sot · reviewed by `verify SR2`, Opus, run unattended by `lifecycle/bin/drive` (`unattended.md`).

---

## Built

- **Today, rebuilt** on SR0's server work (`client/app/components/today/`):
  - `TodayPage.tsx` — reads `dayList` and `rhythmStatus` in one load; the date line and the session line under "Today"; timed rows by start time, then "Any time"; the "Crossed out" fold (closed, no count, hidden when empty); "Nothing on today." (AC-68); placeholder rows while loading and while gathering runs in the background (W7, `today.gatheringActions` retired); "Today didn't load." with **Try again** in the list's place on a failed load, the session line hidden with it (W28). Gathering runs to the day before the next session's due date (AC-48). Ordering by Move up/Move down and by a hold-drag on the handle (`@dnd-kit`, `PointerSensor {delay:150, tolerance:5}`), one group at a time (AC-11, AC-74); a drop across groups is never sent and the row slides back (W27).
  - `TodayRow.tsx` (new) — title, time, the amber start-edge mark with the accessible label "Overlaps" (W5), project or source or "just to know" (W4), SR1's `CrossOutControl` (hidden on a fated or "just to know" row), and the handle: a tap opens Move up/Move down (each hidden at its group's edge), a hold drags.
  - `SessionLine.tsx` (new) — the session line's five forms from `rhythmStatus.state` (§4.1), no number (AC-13), its link at the end to `/session` (SR6; the route 404s until then).
  - Deleted: `PreDayWizard.tsx`, `AfterDayWizard.tsx`, `TodayActionWidget.tsx`, and `ActionPreview`'s `showTodayOptions` branch (clearing SR1's carry-over).
- **First visit creates the rhythm state:** `ProtectedAppLayout` (`root.tsx`) calls `ensureRhythm(todayKey)` once per app load when signed in (AC-1). No client guard (the card's trap).
- **Removed from the API** (AC-4): `getPreDayStatus`, the `preDayStatus` query, `completePreDay`, `completeAfterDay`, the `PreDayStatus`/`ActionWithOverlap` SDL types and their client documents. Kept (PD-17): `getTodayActions`/`todayActions` (Tools' Time Map reads it), `overlaps`, `timeToMinutes`, `getNotDoneActionsForDate`.
- **Two server defects from SR0, fixed in this stage by the lane:**
  - `dayList` didn't `include: { project: true }`, so every row's project was silently absent over GraphQL (`Action.project` has no lazy resolver). Fixed, with a regression test in `dayList.integration.test.ts`.
  - `ensureRhythm`'s find-then-create raced: two calls at once (StrictMode's double mount) threw a unique-constraint error on the second create. Now one atomic `upsert` with an empty `update` (never moves the switch date). SR0's test, which hid the throw with `.catch(() => null)`, now asserts neither call throws.
- **Copy** (`en`, `fa`): the today intro without "locked"; the pre-day and after-day intros removed; Concepts' day-state section rewritten (two states, not four); `today.skillsDue_one/_other` → `today.skillsDuePlain` (PD-9); `rhythm.today.*` added; keys only the old page used removed.
- **Review commits** (the reviewer's to fix; each test seen to fail on the unfixed code first):
  - `0408ffd` — at 180 px a row's time and project ran under the handle; both now truncate inside the text column (no pixel change at 360 or 1200 px). A row alone in its group no longer announces a menu it can't open (`aria-haspopup`/`aria-expanded` dropped; W27). `today.spec.ts` gains the plan's reflow pass: a full Today at 180 and 360 px, in `en` and `fa`.
  - `e08f7a5` — **Try again** after a failed first load re-ran only the load, so gathering didn't run until the next page load. Load and gather are now one path.
  - `d336cab` — the `fa` today intro said tapping the square makes an item count as done, contradicting its next sentence and the module's rule (crossed is not done). Corrected.

No new dependency. No migration. No `.env` change. No deploy (PD-10: SR2 switches the founder on first load, so it lands only in the MS2 deploy).

## Decided

The card's *Decided here*:

1. **AC-20/AC-75 ride on `dayList`'s `action { crossedPending reviewSetting }`**, not on patching `GET_TODAY_ACTIONS`. *Accepted;* `GET_DAY_LIST` selects both, `TodayRow` hides the control for `justToKnow`, and `crossed` comes from the day record. Closes SR1's owed row on Today's query.
2. **`showTodayOptions` and `TodayActionWidget` removed.** *Accepted;* `grep` finds no remaining caller. Closes SR1's carry-over.
3. **`ensureRhythm` from `ProtectedAppLayout`, once, no client guard.** *Accepted;* `call` is a stable `useCallback`, so the effect fires on sign-in and on mount only. A `rhythmStatus` read that wins the race on the very first visit reads `first`, which is what the created state reads too.
4. **Drag via the installed `@dnd-kit`.** *Accepted;* no new dependency.

The card's two *Mismatches* (keep `GET_TODAY_ACTIONS` for Tools; keep `overlaps`/`timeToMinutes` in `todayPreDayAfterDay.ts`): both followed, confirmed against the code.

The lane's own calls (report part 4):

1. **`TodayRow` carries no Settings, Notes or postpone/outsource/ignore/pass menu.** *Accepted;* the plan's §5 SR2 *Screens* and W27 ("a row that already has three" controls) list only what's built; those actions stay on the Actions list and the project page. SR3 adds item settings (`reviewSetting`) where the plan puts them.
2. **Tap vs hold by `PointerSensor`'s `delay: 150, tolerance: 5`.** *Accepted;* W27 says "a hold drags", and a click under 150 ms stays a click.
3. **A refused cross-group drop is enforced client-side and never sent.** *Accepted;* W27's "slides back with no message" is met without a round trip, and `orderDay` still refuses a mixed request (it throws; the card's "returns false" was imprecise, and the lane's `queries.ts` comment says so correctly).
4. **A date line under "Today".** *Accepted;* plates 1 and 2 draw it.
5. **A placeholder row while gathering runs.** *Accepted;* W7 says placeholder rows while loading or gathering.
6. **Orphaned locale keys removed.** *Accepted;* `i18n:check-missing` passes and nothing renders them.

The lane report's part 5, answered:

1. **Plan and card disagreed on 180 px.** The plan's *Tests* line wins on what is covered (it is the acceptance), the card on who covers it. The review added the 180 px pass to `today.spec.ts` (in `en` and `fa`), so both now hold. No plan edit needed.
2. **`dayList`'s missing project include** and 3. **`ensureRhythm`'s race** — *accepted* as correct fixes outside SR2's named scope: each is one line, each was needed for this stage's screen to be right, and each has a regression test the review saw fail against SR0's code (`expected undefined to be 'Backend'`; `Unique constraint failed on the fields: (userId)`). Flagged for close-out below.
4. **"Just to know" can't be driven yet** — owed to SR3 (below).
5. **The SDL matched the card.** Nothing to answer.

## Owed

- **"Just to know" on Today, end to end** (AC-16, W4): no mutation sets `reviewSetting` until SR3. `TodayRow`'s hidden control and label are checked by reading only. *Owed to later stages,* needed by SR3's verify (its e2e can set the setting). → open-work.
- **A failed order isn't drawn.** `ORDER_DAY`'s result is ignored: if the save fails, Today keeps the new order on screen and loses it on reload, with no "Not saved." line. Spec §2.3 #27 says every save shows one; AC-69's list doesn't name ordering. Drawing it adds a failure state (a lane's or `revise`'s call, not the review's). *Owed,* needed by SR7 (the look-ahead's ordering reuses the pattern) or `revise` for AC-69. → open-work.
- **Today's row at 180 px is cramped:** after the review's fix nothing overlaps or scrolls, but a title shows about three characters and the time truncates, because the control's slot, the gaps and the handle take most of a 132 px row. A layout change (for example the meta line under the title, a smaller start margin) changes pixels and is a design call. *Owed,* to the founder or SR6's UI pass, by MS2. → open-work.
- **The handle's screen-reader instructions** are `@dnd-kit`'s defaults: English in both languages, and they say "press space or enter to pick up", though no keyboard sensor exists (Enter opens Move up/Move down). Replacing them needs new strings in `en` and `fa`. *Owed,* needed by MS1. → open-work.
- **The `crossing.spec.ts` Actions-list flake** (SR1's test, not SR2's code): 1 of 4 on a full cold run, then **2 of 5** run alone (`--repeat-each=5`). The lane saw 3 of 5 with SR2's `root.tsx` change disabled, so it predates SR2. Likely two near-simultaneous crossings losing one write in `crossing.ts`/`ActionsListPage.tsx`. *Owed,* needed by MS1 (its full e2e run would fail on it). → open-work.
- **SR1's 180 px and both-languages hand pass of the control:** done here on Today (the control is reused there; see *Verification*). The Actions list, Focus and project page at 180 px remain unchecked. *Owed,* by MS1. → open-work (SR1's row, amended).
- **The push** is not done in this run (PD-10). *Owed to the founder.*

## Flagged for close-out

- **`tracker/canon/04-roadmap/01-known-issues-and-debt.md`:** two SR0 defects found and fixed here: `dayList` without the project include, and `ensureRhythm`'s create race. Add both as fixed, with this record as the source.
- **`tracker/canon/02-architecture/02-graphql-api.md`:** `preDayStatus`, `completePreDay`, `completeAfterDay`, `PreDayStatus` and `ActionWithOverlap` removed; `dayList`'s `action` now carries `project`; `ensureRhythm` now called by the client on each app load.
- **`tracker/canon/02-architecture/03-frontend.md`:** Today's new components (`TodayRow`, `SessionLine`), the wizards and `TodayActionWidget` gone, `ActionPreview` without `showTodayOptions`, and `ensureRhythm` in `ProtectedAppLayout`.
- **`tracker/canon/02-architecture/04-conventions.md` 5, and the review checklist §1 "The daily flow":** `todayPreDayAfterDay.ts` no longer holds the pre-day/after-day rules; its name now outlives its contents.
- **`api/src/services/rhythm/dayList.ts`** carries a literal NUL byte as the "Any time" group sentinel (from SR0), so git treats the file as binary and shows no diff. A `"\u0000"` escape would read the same and diff as text. For close-out's debt list.
- **Persian register:** the new `rhythm.today.*` strings are informal, but the Concepts and today-intro copy mix written forms (`می‌کند`, `می‌شود`) with informal ones (`می‌شه`, `بهش`) inside one sentence. For the Persian reader (checklist §7).

## Verification

Checklist grades. §1's content-pack and fence items, §2's 2, 3–4, 7d and the word-boundary item, and §5 (schema) don't apply: SR2 adds no list field, no validation rule, no migration, and touches no content pack, digit formatting or text matching.

| Item | Grade | How |
|---|---|---|
| §1 Ownership | by reading | no new resolver; `dayList`/`ensureRhythm`/`orderDay` keep SR0's `requireAuth`/`ensureOwned`; the removed resolvers took their auth with them |
| §1 The daily flow | by test | `today.integration` (the `getPreDayStatus` describe deleted on purpose), `overlap.unit`, `actions.integration` pass; `actionGathering.ts` untouched |
| §1 A dead session | by reading | `authSession.ts` untouched; `root.tsx`'s new call goes through `useApi`, whose dead-session path is unchanged; `authSession.test` passes |
| §2 6 Network | by reading | the four new documents are in `queries.ts`, called through `useApi().call` |
| §2 7 Strings | by test and reading | `i18n:check-missing` "All translations look good!"; `i18n:check-hardcoded` "No hardcoded UI strings found."; the `fa` concept error fixed (`d336cab`); register mix flagged |
| §2 7e Dates | by reading | the date line and session-line dates through `useAppDate().fmt`; wire keys from `toLocalDateString`/`addDaysToDateKey` |
| §2 8–10 | by reading | the wizards are gone; no destructive action added |
| §3 Scope | by reading | inside §5 SR2 but for the two SR0 fixes, accepted above |
| §3 Dependencies | by reading | none added (`@dnd-kit` was installed) |
| §3 Tests | by test | logic stays in API integration tests; the client tests mock `useApi` thinly; nothing depends on today's date (the e2e computes its keys) |
| §3 Lane report item 5 | by reading | answered under *Decided* |
| §3 Probes | by probe | both lane regression tests run against SR0's `dayList.ts`/`rhythmState.ts`: both fail for the stated reason; the reflow pass at 180 px found the meta-line overlap; the handle's ARIA read against W27 found the lone-row menu; Try again read against W7 found the missing gather |
| §3 A test the review adds | by test | the 180 px meta check failed on the unfixed row (`"10:00"`, `"Backend"`, `"10:30"` outside the column); the Try-again test (`expected false to be true`) and the lone-handle test (`expected 'menu' to be null`) failed on the unfixed page |
| §3 Flakes | one, pre-existing | `crossing.spec.ts` "Actions list … uncrossing restores both": 2 of 5 alone. SR1's test; named in the push question; owed |
| §3 Shared rules | by test | `dayList.ts`/`rhythmState.ts` → the 9 API files below; `ActionPreview.tsx` → `ActionPreview`, `FocusPage`, `CrossOutControl` tests and `crossing.spec.ts`; `TodayRow`/`TodayPage` are imported only by the route and their own tests |
| §3 Known issues | flagged | the two SR0 defects, for close-out |
| §4 Driven in a browser | screenshots, not a window | `today.spec.ts`'s reflow tests save a full-page screenshot of a full Today at 180 and 360 px in `en` and `fa` (timed rows with the Overlaps mark and a project, "Any time", an open Move up/Move down menu, the open fold); all four looked at. `fa` is mirrored (`dir=rtl`, the mark on the right edge, the handle on the left). Light scheme only (checklist 0.3) |
| §4 The reflow rule | by e2e | `expectReflow` at 180 and 360 px, `en` and `fa`, after `document.fonts.ready`, before and after opening the menu and the fold; plus the review's meta-line check |
| §4 Both calendars | by screenshot | the date line reads "Thursday, Nov 19" in `en` and «پنج‌شنبه 28 آبان» in `fa` (Jalali, Western digits) |
| §4 States | by test | empty, failed load (no session line, no empty line), loading and gathering placeholders, the fold's three states: `TodayPage.test` and `today.spec` |
| §4 Labels and keyboard | by reading and test | the handle is a labelled button ("Reorder <title>"); Enter opens Move up/Move down; the fold is a button with `aria-expanded`; the cross control is SR1's. `expectHitAreas` on the cross control and the handle. Gap: `@dnd-kit`'s instructions (owed) |
| §6 Acceptance | by test, except AC-16 | AC-1 (`root.tsx`, `rhythm.integration`), AC-2 (no flag exists), AC-3/AC-8/AC-53 (J1.1 e2e), AC-4 (SDL and documents gone; `schema.unit`), AC-7 (copy; i18n), AC-9/AC-10/AC-15 (J1.3 e2e), AC-11/AC-74 (Move up + reload, refused drag), AC-12 (SR0's `orderDay` writes the source; `orderDay.integration`), AC-13 (`SessionLine.test`), AC-14 (fold e2e), AC-68 (empty e2e). AC-16 by reading only (owed to SR3) |
| §6 State of the build | done | `tracker/canon/04-roadmap/00-state-of-the-build.md` in root-sot |
| §7 Persian copy quality | owed, founder | as every stage; the register mix above added |
| §7 The live site | not applicable | no deploy until MS2 |

**Test counts at the review** (Windows build machine, slot A, `msedge`):

- API: 9 files, **108 passed** (`today.integration`, `overlap.unit`, `schema.unit`, `rhythmSchema.unit`, `dayList.integration`, `orderDay.integration`, `rhythm.integration`, `crossing.integration`, `actions.integration`). `tsc --noEmit` clean.
- Client: 8 files, **70 passed** (the lane's 68 plus the review's 2: `SessionLine`, `TodayPage`, `rhythmFences.unit`, `CrossOutControl`, `ActionPreview`, `FocusPage`, `staleBuild`, `authSession`). `tsc --noEmit` clean. Both i18n checks green.
- e2e: `today.spec.ts` **11 passed** (the lane's 7 plus the review's 4 reflow tests). `crossing.spec.ts` 3 passed, 1 failed (the flake above); alone ×5, 3 passed, 2 failed.
- No full suites (not a milestone).

---

## Changelog

- **0.1 · 2026-11-19** — Written by `verify SR2` (Opus, unattended), from the lane report, the diff, the review's runs and its three fix commits.
