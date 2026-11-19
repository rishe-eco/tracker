# SR6: Session screens: shell and look-back

*The stage record for session rhythm's SR6: what was built and decided, what is owed, what the canon must catch up on, and how it was verified.*

**Version 0.1 · Status: verified; ready to fast-forward local `main`, not pushed · 2026-11-19 · Owner: founder** · branch `sr6-session-look-back` from `main` @ `5581a1c` (`main` hadn't moved at the review, so nothing was merged in) · gate: `GATE OK` · card `tracker/modules/05-session-rhythm/briefs/SR6.md` in root-sot · reviewed by `verify SR6`, Opus 5.5, forked.

---

## Built

Client only: no API change, no schema change, no new dependency.

- **`/session`** (`d85de56`): `components/session/SessionPage.tsx` with `SessionHeader`, `GapCard`, `LookBackRow`, `DontAskToast` and `types.ts`; the route in `protectedRoutes.tsx`.
  - On mount, `startSession(todayKey)` and `rhythmStatus(todayKey)` in parallel; either failing is "The session didn't load." with **Try again**, the header still drawn (W28). The page opens at the first step not completed, with no notice (W21).
  - Header: "← Today", the three step names (a step the session is past is a link, the one on screen is `aria-current="step"`), "Saved as you go", muted (W25, W32).
  - Look back: the gap card (two dates, one line, **Not tracked** and **Fill in**; Not tracked shrinks it to a dimmed line with "change"; nothing after Fill in); "Crossed out" by day, rows pre-filled "happened" with a chevron, **Confirm these** with no number; "Not crossed"; four equal answers (two by two under `sm`, one row above), none pressed; follow-ups inline with day chips from today for `spacingDays` days; "no longer matters" as a dimmed line with "change"; "Don't ask about this" under every unanswered row with a five-second undo toast and the row dimmed; **Skip the rest** at the foot, **Look ahead** once everything is answered; "Nothing to look back on." with **Continue**.
  - After each of the five Boolean writes the page reads `rhythmSession` again; a failed read keeps the screen.
  - The Look ahead and When and where steps are a placeholder (a heading and one muted line) until SR7.
- **The chrome** (`d85de56`): `root.tsx` draws no `ResponsiveNavigation` on `/session`; `AppTopBar` gains `barless`, which draws no bar and keeps `N`, the capture sheet and its toast (AC-73).
- **Shared:** `NotSavedLine`'s **Try again** reaches 44 px by a `::before`, and the line takes a `className`. `api/queries.ts` gains `START_SESSION`, `GET_RHYTHM_SESSION` and the five writes.
- **Today at 180 px** (`db30e71`): `JournalQuickAdd`'s row wraps, the input on its own line under `sm`; `TodayRow`'s open menu `min-w-[140px]` → `min-w-28`.
- **Keys** `rhythm.session.*` in `en` and `fa`, no `{{count}}`, no plural key.
- **Tests** (`8f2b320`): `SessionPage.test.tsx` (18), `session.spec.ts` part 1 (12), and `rhythmFences.unit.test.ts`'s no-red scan now also reads `components/session`.
- **The review's fix** (`00e5a4a`): the moved day shown as chosen is read through `dateUtils` (`toLocalDateString(parseDateOnly(…))`) instead of slicing the wire string (convention 7e; same result today, one rule); `SessionLine`'s comment no longer says `/session` may 404.

## Decided

**The card's *Decided here*:**

| # | Decision | Review |
|---|---|---|
| 1 | After **Fill in** the gap card is gone; only the Not tracked line has "change" | Accepted. `GapCard` returns nothing for `fillIn`; driven in the gap e2e. Closes open-work "SR4: a gap day's answer survives a switch" |
| 2 | The gap line's "change" stays reachable until Finish, through the Look back link; `setGapChoice` after `lookBackFinishedAt` left as built | Accepted, with one consequence carried to SR7: a gap changed after the look-ahead has shown "From the gap" changes that block (SR5's probe), so SR7's look-ahead must read it again when it opens. Closes open-work "SR5: `setGapChoice` accepted after the look-back"; the SR7 row replaces it |
| 3 | e2e seeds through the API on a fresh user and walks days with `page.clock`, T0 = 2026-12-01 | Accepted, with the lane's token workaround (call 15) |
| 4 | The Look ahead step is a placeholder until SR7 | Accepted. The placeholder carries no SR7 semantics: a heading and a line |
| 5 | No new dependency | Held |

**The card's mismatch** (`AppTopBar` owns `N`): settled as the card said, by `barless`. Driven: "N opens capture on /session with no top bar drawn".

**The lane's calls** (report part 4):

| # | Lane's call | Review |
|---|---|---|
| 1 | Re-read `rhythmSession` after each write; a failed read keeps the screen | Accepted (SR4 call 1) |
| 2 | `rhythmStatus` loaded with `startSession`; either failing fails the load | Accepted |
| 3 | Unanswered rows open; answered rows fold and reopen on a tap; `partly`/`didn't happen` stay open, even on a failed save | Accepted; matches plate 5 |
| 4 | A pre-filled "happened" is drawn dashed, `aria-pressed="false"`, not answered until recorded | Accepted (the card's W15 reading). **One consequence goes to the founder**: with crossed rows still pre-filled and every uncrossed row answered, the foot still reads **Skip the rest**, though nothing would be skipped (AC-32 counts the pre-fills either way). Plate 5's caption ("with every item answered … becomes the primary Look ahead") and AC-38 ("with the uncrossed items left unanswered") read the other way. A label change, so not the review's |
| 5 | A selected follow-up can't be cleared, only changed | Accepted: the API restores a fate on a changed answer (AC-66), not on a cleared follow-up; the hint line says all are optional |
| 6 | The moved day read from `action.tbd` / `forDate` | Accepted; now through `dateUtils` (the review's fix) |
| 7 | "Don't ask": one toast at a time, keyed by action; on expiry the page re-reads | Accepted. Probed: a second "Don't ask" leaves the first row dimmed until the second toast ends; Undo of the second leaves the first final, as the report says |
| 8 | Step state local; a finished look-back's foot only navigates; gap undecided keeps Skip the rest | Accepted |
| 9 | `TodayRow`'s menu `min-w-28` (the open menu spilled 20 px at 180 px once the journal row wrapped) | Accepted: a correction the 180 px tests needed. It doesn't settle open-work "SR2: Today's row at 180 px is cramped" (the title still shows a few characters), which stays |
| 10 | `NotSavedLine`'s `::before` and `className` | Accepted. Probed against the older callers: on Today at 180 and 360 px and in the capture sheet at 360 px, a failed save's **Try again** covers no point of any neighbouring control |
| 11 | Gap range `{{from}} – {{to}}` in `dayMonth` | Accepted; Jalali in `fa` ("24 آبان – 6 آذر") |
| 12 | Look ahead placeholder | Accepted (card 4) |
| 13 | `fa` terms the spec doesn't fix | Accepted as proposals; the spec's §2.2 #17 terms are all used as given. For the founder to refuse on the diff (listed in the lane report's call 13); a Persian reader's pass is owed |
| 14 | The toast at `bottom-6`; a capture toast (`bottom-20`) within four seconds would overlap it | Accepted; part of the open-work "stacked toasts" row |
| 15 | `session.spec.ts` re-signs its token with the e2e secret for 90 days | Accepted after checking the cause: `authSession.ts` compares `exp` with `Date.now()`, which `page.clock` moves 12 days ahead of the real date. Contained to the spec; a shared helper is proposed (below) |
| 16 | Stale canon | Carried to *Flagged for close-out* |

**The lane report's part 5**, answered: 1 (the menu spill) is call 9; 2 and 3 (`expectHitAreas` doesn't scroll, the seven-day token against `page.clock`) go to the founder as `brief-common.md` or helper rules; 4 is call 4; 5 and 6 agree with the code; 7 (`SessionLine`'s comment) is fixed by the review.

## Owed

- **SR7: the look-ahead re-reads "From the gap" when it opens**, since the gap choice can change from the Look back link after the look-ahead has shown it (card decision 2). → open-work.
- **SR7: `session.spec.ts` part 2 adds a 180 px reflow run on `/session`** in `en` and `fa` (the reflow rule). The review probed it at 180 px in both languages and it holds today; no test asserts it. → open-work.
- **The e2e hit-area helper counts an ancestor as a hit** (`hitArea.ts`: `hit.contains(target)`), so a point that misses a control but lands on its row passes. Measured strictly at the review, every `/session` control holds 44 px, so nothing here hid behind it; other specs are unchecked. With the lane's note that it doesn't scroll controls into view. A shared helper: changing it reruns every spec that uses it, so at a milestone. → open-work, MS2.
- **`NotSavedLine`'s amber text is about 3.2:1 on white** (`text-amber-600`), under WCAG AA's 4.5:1 for 14 px text. Older than this stage (SR1); for `design-review`. → open-work.
- **By hand:** `/session` with a real screen reader and on a phone, in both languages; a Persian reader's pass on `rhythm.session.*`. → open-work, *Past the verification ceiling*.
- **The push** is not done in this run (PD-10). *Owed to the founder.*

## Flagged for close-out

- **`tracker/canon/02-architecture/03-frontend.md`:** the `/session` route and its page without navigation; `AppTopBar`'s `barless`; `NotSavedLine`'s `className` and its 44 px `::before`; `JournalQuickAdd`'s wrapping row.
- **`07-build-plan.md` §5 SR6** (correction-only): "`root.tsx` hides the navigation and `AppTopBar`" reads "hides the navigation and draws no top bar; `AppTopBar` stays mounted, `barless`, for `N`". The plan's trap on `page.clock` should add that the client signs out a token whose `exp` is past the page's clock.
- **`team/open-work.md`:** struck by this review: "MS1: at 180 px…" (`db30e71`), "SR4: a gap day's answer survives a switch…" (card decision 1), "SR5: `setGapChoice` accepted after the look-back…" (card decision 2, replaced by an SR7 row).
- **Known issues:** none fixed or found in `01-known-issues-and-debt.md`'s scope. The amber contrast above is a design-review item.

## Verification

Checklist grades. §1's ownership, daily flow, fences on the API and content packs, §2's 2, 3–4, word boundaries and 8–10, and §5 don't apply: a client-only stage with no resolver, list field, text matching, wizard, destructive action or migration.

| Item | Grade | How |
|---|---|---|
| §1 A dead session | by reading | `root.tsx` changed only the navigation and `AppTopBar`'s prop; `authSession.ts` untouched |
| §1 The fences | by test and probe | `rhythmFences.unit` passes; a planted `text-red-500` in `GapCard.tsx` failed it (`components/session/GapCard.tsx: red-500`), then the plant was reverted |
| §2 6 Network | by reading | every call through `useApi()` and the new `queries.ts` constants |
| §2 7 Strings | by test | `i18n:check-missing` "All translations look good!", `i18n:check-hardcoded` "No hardcoded UI strings found."; the §2.2 #17 terms checked against the `fa` file |
| §2 7d Digits | screenshots, not a window | Western digits in `fa` (chips "سه‌شنبه 10", headings "یکشنبه 8 آذر"); no `Intl` call in `components/session` |
| §2 7e Dates | by reading, and the review's fix | rendered dates through `useAppDate`'s `fmt`; `todayKey` through `toLocalDateString`; the moved day now through `parseDateOnly` |
| §3 Scope | by reading | inside §5 SR6 and its *Not here*, plus the open-work row the card named and the menu width it needed (call 9) |
| §3 Dependencies | by reading | none added |
| §3 Tests | by test | component tests mock `useApi`; e2e seeds by API with explicit keys and `page.clock`; nothing depends on the real date (the review's own probes used it, not committed) |
| §3 Lane report item 5 | by reading | answered under *Decided* |
| §3 Probes | by probe | in throwaway specs, not committed: `/session` at 180, 360 and 1200 px in `en` and `fa` with follow-ups open (`expectReflow` holds at 180 in both); a failed answer, the toast and the gap line at 360 px; a strict hit-area check (an ancestor hit counted as a miss) on every `/session` control with follow-ups, chips and a failed row open: none under 44 px; `NotSavedLine`'s `::before` against Today's rows at 180/360 px and the capture sheet: no neighbour covered; keyboard order Today → the four answers → "Don't ask about this", each with the base focus outline |
| §3 A test the review adds | none | |
| §3 Flakes | none | |
| §3 Shared rules | by test | `NotSavedLine` (Today, Focus, capture, the action preview): `TodayPage.test`, `Capture.test`, `CrossOutControl.test` and `today.spec` passed; `AppTopBar` and `root.tsx`: `Capture.test` here, and the lane's `capture.spec` + `navigation.spec` (15), not rerun since the review changed neither |
| §3 Known issues | none | |
| §4 Driven in a browser | screenshots, not a window | Edge (Playwright), light scheme, `en` and `fa`, 180/360/1200 px: look-back, follow-ups and chips, the folded and dimmed lines, the gap card and line, a failed row, the toast, the focus ring. `fa` mirrored: "→ امروز", chevrons flipped, logical properties (`text-start`, `end-0`) |
| §4 Reflow | by test and probe | `expectReflow` at 360 px in `en` and `fa` (tests); at 180 px in both (probe; owed as a test to SR7) |
| §4 Both calendars | screenshots | Gregorian in `en`, Jalali in `fa` for day headings, chips and the gap range; no week grid |
| §4 States | by test | loading skeleton, failed load with Try again, empty ("Nothing to look back on."), each save's failure |
| §4 Labels, keyboard | by reading and probe | every control is a `button` or link with text; the answers' group is labelled by the title; `aria-pressed` on answers, follow-ups and chips; focus visible (the app's base outline). When "Don't ask" disables its own button, focus leaves it for the page; where Tab goes next was not traced (the screen-reader pass is owed) |
| Design: contrast | partly, by computation | `NotSavedLine`'s `text-amber-600` on white is about 3.2:1 (owed, older than this stage); the rest of this stage's colours are the kit's tokens, left to `design-review` |
| §6 Acceptance | by test | AC-28 to AC-39, AC-49, AC-50, AC-60, AC-61, AC-65, AC-66 (screen half), AC-73 (top-bar half), J5.9, each named in the lane report's part 3 |
| §6 State of the build | done | `tracker/canon/04-roadmap/00-state-of-the-build.md` in root-sot |
| §7 Persian copy | owed, founder | open-work |
| §7 The live site | not applicable | no deploy until MS2 (PD-10) |

**Test counts at the review** (Windows build machine, Edge, slot A `E2E_API_PORT=4010 E2E_WEB_PORT=5183`):

- At land (`8f2b320`): client `SessionPage.test`, `rhythmFences.unit`, `SessionLine.test`, `TodayPage.test`, `Capture.test`, `CrossOutControl.test`: 6 files, **62 passed**. e2e `session.spec` + `today.spec`: **23 passed** (12 + 11, the four 180/360 px Today reflow tests in `en` and `fa` included).
- After the fix (`00e5a4a`): `tsc --noEmit` clean; `SessionPage.test`, `SessionLine.test`, `rhythmFences.unit`: 3 files, **30 passed**; both i18n checks pass; e2e `session.spec`: **12 passed**.
- No API run (no API change). No full suites (not a milestone; MS1's rerun follows this stage).

---

## Changelog

- **0.1 · 2026-11-19** — Written by `verify SR6` (Opus 5.5, forked), from the lane report, the diff, the review's probes and runs, and its one fix commit.
