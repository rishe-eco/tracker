# SR4: Session API: shell, look-back, gap

*The stage record for session rhythm's SR4: what was built and decided, what is owed, what the canon must catch up on, and how it was verified.*

**Version 0.1 · Status: verified; ready to fast-forward local `main`, not pushed · 2026-11-19 · Owner: founder** · branch `sr4-session-api` from `main` @ `7d031e8` (`main` hadn't moved at the review, so nothing was merged in) · gate: `GATE OK` · card `tracker/modules/05-session-rhythm/briefs/SR4.md` in root-sot · reviewed by `verify SR4`, Opus 5.5, forked.

---

## Built

- **`api/src/services/rhythm/session.ts`** (`64bba19`), API only, no schema change and no client change:
  - `rhythmSession(todayKey)`: the open session's view, or null; it never creates one. `step` (`lookBack | lookAhead | finish`) is read from the stored times.
  - `startSession(todayKey)`: continues the open session (date, range and answers kept, AC-28), refusing a day before the session's own (PD-8); otherwise upserts `RhythmState` (card decision 2) and creates the session with `openForUserId`, dated `todayKey`, the range from the last completed session's date (or the switch date) to `todayKey − 1`, and the gap block from the range's start to `min(to, todayKey − spacing − 1)` when that is non-empty (AC-31, AC-49, J4.3). A P2002 on `openForUserId` is retried outside the transaction and reads the open session (AC-29).
  - The items (PD-13), computed live per request: per shown day, the "ask me", fateless actions planned that day, less legacy done (PD-7b) and less those answered in another session; plus the "ask me" actions answered that day in this session, whatever their fate or day now. A crossed, unanswered record reads as a pre-filled "happened". Gap days are left out unless the choice is Fill in. Empty days are omitted.
  - `answerItem`: one transaction under `withUserLock("session:<user>")`. It stores the answer, time, session, follow-up and `priorFate`; sets `done` exactly when some record says happened (AC-36); sets `PassedArchived` or `Backlog` for the fate-setting answers; moves through `plannedDayData` with `firstDueKey` and a legacy `gatherKey` frozen first, within `todayKey` to `todayKey + spacing − 1` (AC-65); and restores `priorFate` when an answer changes away from a fate it set (AC-66).
  - `confirmCrossed` and `completeLookBack` record "happened" on the still pre-filled items only; `completeLookBack` sets `lookBackFinishedAt` once (AC-32, AC-38, AC-39).
  - `setDontAsk(sessionId, actionId, on, todayKey)`: the action, and for a gathered one its interval or routine and every occurrence with `forDate` after `todayKey`; `on: false` is the undo (AC-37).
  - `setGapChoice(sessionId, choice | null)`: Not tracked stores a `RhythmGap` with its dates, this session and the first day's "ask me" items (id and title, at most 200, in day order); Fill in or null deletes it (AC-50, AC-57).
  - Every write refuses a finished session (`This session is finished.`) and runs every id through `ensureOwned` (AC-63).
- **SDL** (`typeDefs.ts`): enums `RhythmStep`, `RhythmAnswer`, `RhythmFollowUp`, `GapChoice`; types `RhythmSession`, `RhythmSessionDay`, `RhythmSessionItem`, `RhythmGapBlock`; the query and six mutations, wired as thin `requireAuth` wrappers in `query.ts` and `mutations.ts`.
- **`schema.prisma`**: `RhythmSession.dateKey`'s comment corrected to "the day the session was started; a continue keeps it". No migration.
- **Tests**: `session.integration.test.ts` (36 tests at land, 37 after the review), and card decision 8's fence in `rhythmSchema.unit.test.ts` (no `Int` or `Float` field in the four view types), seen failing by the lane on a planted `total: Int!`.
- **The review's fix** (`aacacd2`): `answerItem` and `setDontAsk` refuse a `todayKey` before the session's date with PD-8's message. See *Verification*.

## Decided

**The card's *Decided here*** 1–8 are kept as built: no cap on a day's items, only the gap's stored list at 200 (1); `startSession` upserts `RhythmState` (2); Confirm and complete touch only still pre-filled items (3); the new refusal `That follow-up doesn't fit that answer.` (4); with no gap choice, gap days are neither shown nor recorded (5); `setDontAsk(…, false)` sets `ask` on the same rows (6); an item set "don't ask" leaves the view at once (7); the no-totals fence (8). The card's reading that `answerItem` and `setDontAsk` take `todayKey` is accepted (flagged below).

**The lane's calls** (report part 4):

| # | Lane's call | Review |
|---|---|---|
| 1 | `startSession` returns the view; the other five mutations return `Boolean` and the client refetches `rhythmSession` | Accepted. One query is the screen's single source; SR6 refetches after each write. Easy to widen if SR6 needs it |
| 2 | Item shape: `answer` is the stored answer, or `happened` when `prefilled`; `crossed` separate; empty days omitted; `gap` returned whenever stored | Accepted. Driven through Apollo at the review (*Verification*) |
| 3 | The "answered in this session" clause also needs `reviewSetting = ask`, so card decision 7 holds | Accepted: decision 7 is the card's explicit call and needs it. PD-13's wording is flagged |
| 4 | `setDontAsk` writes only rows in the opposite state, so a "just to know" row is never overwritten; "after today" is `forDate > todayKey`; a source is written only when the user owns it | Accepted |
| 5 | `answerItem` answers `Not found` unless the action is among that day's computed items | Accepted. Stricter than the card; it also covers a hidden gap day and a don't-ask item |
| 6 | `moved` requires `moveToKey` and the reverse, else the new refusal | Accepted |
| 7 | `priorFate` is restored only while the action still holds the fate the old answer set | Accepted: never stomps a fate set elsewhere since (tested) |
| 8 | Legacy done is `done` with no answered `DayRecord` on any day | Accepted, PD-7b as written |
| 9 | `setGapChoice` with a choice on a session with no gap answers `Not found`; `null` is a no-op | Accepted |
| 10 | One lock key, `session:<userId>`, for all session writes; the P2002 retry sits outside the transaction | Accepted. The lock is in-process and production runs one API container (`config.md` §7), as SR3 row 3. The retry is untested by a forced race |
| 11 | The last completed session is the latest `completedAt` | Accepted |
| 12 | Item order within a day: start time, `sortOrder`, `createdAt`, as `dayList` | Accepted |

**The review's own call:** a write whose `todayKey` is before the session's date is a continue on an earlier day, so `answerItem` and `setDontAsk` now refuse it as `startSession` does (PD-8's "refuses a session continued on a day before its own date"). Without it, a move could land on a day of the look-back and the action was listed on two days (probed: plan §9 risk 4, "neither vanish nor appear twice"). PD-8's trust of date keys otherwise stands: a `todayKey` far after the session's date is accepted.

**`setDontAsk` doesn't check that the action is among the session's items** (any owned action is accepted). Accepted: ownership holds, and SR5's look-ahead may need the same call on its own items.

**The lane report's part 5**, answered:
1. `todayKey` in the view query is only validated. Accepted: the view is the stored range's; `todayKey` stays for SR5's look-ahead and the client's symmetry.
2. A gap needs a range older than `todayKey − spacing − 1`. Correct, and J4.3 matches; the testing note goes to the capture note.
3. The gap's stored "ask me" list leaves out answered and legacy done items on its first day. Accepted: they are not "ask me" items under PD-13.
4. CRLF: the index is LF with `autocrlf`; nothing to answer.
5. PD-13 against card decision 7: answered under lane call 3; PD-13's wording flagged.

## Owed

- **Gap answers survive a switch from Fill in to Not tracked.** Probed: with Fill in, a gap day's item answered "didn't happen, let go" (fate `PassedArchived`), then Not tracked: the answer and the fate stay, the day is hidden, and the gap's stored list is computed as usual. Nothing is lost, and Fill in shows the answer again, but the person no longer sees what they set. *Owed* to SR6: whether the screen offers Not tracked after a gap day is answered (W20's "change"), or the founder accepts it. → open-work.
- **The P2002 retry and two-process concurrency** aren't exercised: the in-process lock serialises one API container, and the unique key holds across processes. *Past the ceiling* while production runs one container. → open-work.
- **The push** is not done in this run (PD-10). *Owed to the founder.*

## Flagged for close-out

- **`tracker/canon/02-architecture/02-graphql-api.md`:** `rhythmSession(todayKey)`, the six mutations with their argument lists (`todayKey` on `answerItem` and `setDontAsk`), the four enums and four view types, the `Boolean` returns, and the refusals.
- **`07-build-plan.md` §5 SR4** (correction-only, for `close-out` or `revise`): `answerItem` and `setDontAsk` take `todayKey`. **§6.2:** add `That follow-up doesn't fit that answer.` (`answerItem`, SR4), and widen `A session can't continue before the day it started.`'s *When* to `answerItem` and `setDontAsk` with a `todayKey` before the session's date. **PD-13:** "plus any **"ask me"** action with a day record in the range answered in this session" (card decision 7).
- **`tracker/canon/02-architecture/01-data-model.md`:** `RhythmSession.dateKey` is the start date and a continue keeps it, if the data model describes it (no file in the canon quotes the old "or last continued" wording today).
- **Known issues:** none fixed or found.

## Verification

Checklist grades. §1's content-pack item, §2's 2, 6, 7, 7d, 7e, 8–10 and the word-boundary item, §4 (UI) and §5 (schema) don't apply: an API-only stage with no list field, no client, no strings, no text matching and no migration.

| Item | Grade | How |
|---|---|---|
| §1 Ownership | by test and reading | every resolver behind `requireAuth`; the session and every action through `ensureOwned` in the transaction; the query reads the caller's own open session. J5.7's test: a second account gets `Not found` on all six mutations, against G's session and against its own session with G's action, and nothing is written |
| §1 The daily flow | by test | `rhythm.integration` and `actions.integration` pass; `todayPreDayAfterDay.ts` and `actionGathering.ts` untouched (`gatheredActionKey` imported) |
| §1 A dead session | by reading | `authSession.ts` and `root.tsx` untouched |
| §1 The fences | by reading | no fence, content or `services/rhythm` source fence file changed; the new no-totals fence passes |
| §1 `done` writes (plan §9 risk 2) | by grep | `done` is written only by `answerItem` and `recordPrefilled` in `session.ts`, plus the existing create-time `done: false` |
| §2 3–4 Validation | by test and probe | every date key through `assertDateKey` (`2026-12-1`, `2026-02-30` and a leading space refused); the enums at the GraphQL layer |
| §3 Scope | by reading | inside §5 SR4; the schema change is a comment |
| §3 Dependencies | by reading | none added |
| §3 Tests | by test | logic in API integration tests keyed from T0 = `2026-12-01`; nothing depends on today's date |
| §3 Lane report item 5 | by reading | answered under *Decided* |
| §3 Probes | by probe | in a throwaway file, not committed: the GraphQL wire shape through `ApolloServer.executeOperation` (`startSession` and `rhythmSession` views with nested `action`, enum arguments, `setGapChoice(choice: null)`, `setDontAsk`, `completeLookBack` moving `step` to `lookAhead`, a mismatched follow-up refused with its exact text), all as intended (the lane's part 6, item 2). The move bound at `todayKey − 1`, `todayKey`, `+2`, `+3` with spacing 3 (refused, ok, ok, refused). A finished session's write refused; the query null after Finish; a second session on the same day has an empty range. **Found:** a `todayKey` before the session's date let a move land on a look-back day and list the action twice (fixed, `aacacd2`); gap answers surviving Fill in → Not tracked (*Owed*); `setDontAsk` on an action outside the session accepted (*Decided*) |
| §3 A test the review adds | by test | "a write whose todayKey is before the session's date is refused (PD-8) …" failed first on the unfixed code (`promise resolved "true" instead of rejecting`), then passed. The fix made the gap test's helper call (`todayKey` d5 on a session dated d15) the refused case; it now passes the session's day |
| §3 Flakes | none | |
| §3 Shared rules | by test | `session.ts` is imported only by `query.ts`, `mutations.ts` and its own test; the resolver-wiring files reran with `errorPolicy.integration` and `schema.unit` |
| §3 Known issues | none | |
| §6 Acceptance | by test | AC-28, AC-29, AC-31 to AC-39, AC-49, AC-50, AC-57, AC-63, AC-65, AC-66 and J5.7, each named in the lane report's part 3; decision 8 by `rhythmSchema.unit` |
| §6 State of the build | done | `tracker/canon/04-roadmap/00-state-of-the-build.md` in root-sot |
| §7 The live site | not applicable | no deploy until MS2 (PD-10) |
| §7 Two-process concurrency | owed (ceiling) | while production runs one API container |

**Test counts at the review** (Windows build machine, the lane's `api/prisma/test.db`, branch at `aacacd2`):

- Before the fix, the lane's set plus `schema.unit`: 6 files, **118 passed**. `tsc --noEmit` clean.
- After the fix: `session.integration` **37**, `crossing.integration` **23**, `rhythm.integration` **15**, `actions.integration` **21**, `rhythmSchema.unit` **21**, `schema.unit` **2**, `errorPolicy.integration` **3**: 7 files, **122 passed**. `tsc --noEmit` clean in `api/`.
- No client checks (no client change). No full suites (not a milestone).

---

## Changelog

- **0.1 · 2026-11-19** — Written by `verify SR4` (Opus 5.5, forked), from the lane report, the diff, the review's probes and runs, and its one fix commit.
