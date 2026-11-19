# SR5: Session API: look-ahead, next session, Finish

*The stage record for session rhythm's SR5: what was built and decided, what is owed, what the canon must catch up on, and how it was verified.*

**Version 0.1 · Status: verified; ready to fast-forward local `main`, not pushed · 2026-11-19 · Owner: founder** · branch `sr5-look-ahead` from `main` @ `c7d3db8` (`main` hadn't moved at the review, so nothing was merged in) · gate: `GATE OK` · card `tracker/modules/05-session-rhythm/briefs/SR5.md` in root-sot · reviewed by `verify SR5`, Opus 5.5, forked.

---

## Built

- **`api/src/services/rhythm/lookAhead.ts`** (`ccc5bef`), API only, no schema change and no client change:
  - `rhythmLookAhead(sessionId, todayKey)`: reads only. The next date (the stored one, or `todayKey` + the usual spacing; a stored date under `todayKey + 2`, left behind by a continue, reads as the pre-fill), every day from `todayKey` to the day before it through SR0's `dayList` (empty days included), "No date yet" (undated, fateless, not done, PD-7c), "From before" (null once another session has shown it; open, fateless, not-done actions planned before the switch date, AC-51), "From the gap" (null with no stored gap; the gap's stored items still fateless and not done, AC-67), and the session's `whenTime` and `place`. No count field (§6.5).
  - `setNextDate(sessionId, todayKey, dateKey)`: `todayKey + 2` to `+ 7` (AC-40), stored on the session; after the transaction commits, `runActionGathering` to the day before it (AC-41), on every call so a retry gathers.
  - `markShown(sessionId, block)` (PD-14), idempotent; `letAllGo(sessionId, block, actionIds, undo)`; `planItem(sessionId, actionId, dateKey | null, startTimeOfDay?, todayKey)` through `plannedDayData`, the first-due freeze and the legacy `gatherKey` freeze, as `answerItem`'s move; `removeItem(sessionId, actionId, removed)` (AC-43).
  - `completeLookAhead(sessionId, todayKey)` stores the shown next date and sets `lookAheadDoneAt` once; `setWhenWhere(sessionId, whenTime, place)` after it (AC-46); `finishSession(sessionId, todayKey)` completes the session, frees `openForUserId`, writes the state's `nextDueKey`, and its spacing when the session's date to the next date is 2 to 7 days (AC-46, AC-56).
  - Every write goes through SR4's `writeSession` (ownership, `This session is finished.`, the P2002 retry), now exported with `refuseBeforeSessionDay`, `DEFAULT_SPACING_DAYS`, `Db` and `Ctx`; every look-ahead write and the query refuse `That step isn't open yet.` until the look-back is finished.
- **SDL** (`typeDefs.ts`): enum `LookAheadBlock`; types `RhythmLookAhead`, `RhythmLookAheadDay`; the query and eight mutations, thin `requireAuth` wrappers in `query.ts` and `mutations.ts`.
- **Tests**: `lookAhead.integration.test.ts` (32 at land, 33 after the review); `RhythmLookAhead` and `RhythmLookAheadDay` added to the no-totals fence in `rhythmSchema.unit.test.ts` (card decision 5).
- **The review's fix** (`da923c4`): `finishSession` takes `todayKey`, refuses a key before the session's date, and writes the next date the view shows on that day. See *Decided* and *Verification*.

## Decided

**The card's *Decided here*** 1–6 are kept as built: the query only reads and the client gathers when the look-ahead opens (1; owed to SR7, below); `setWhenWhere` is refused before `lookAheadDoneAt` (2); "Later…" has no upper bound (3); an item sent to "No date yet" keeps its time (4); the new view types join `VIEW_TYPES` (5); the gather → `orderDay` → re-gather test (6) holds: an occurrence ordered to `sortOrder` 2000 on day 1 makes the occurrences gathered for days 3 to 5 by `setNextDate` carry 2000. It closes SR0's open-work row. The card's `todayKey` on `planItem` and `completeLookAhead` is accepted (flagged below).

**The lane's calls** (report part 4):

| # | Lane's call | Review |
|---|---|---|
| 1 | A stored next date under `todayKey + 2` (a continue on a later day, J4.11) reads as the pre-fill in the view and in `completeLookAhead`, which overwrites it | Accepted, and carried to Finish by the review (below): otherwise a past date was written as the due date |
| 2 | The query and `setNextDate` also refuse a `todayKey` before the session's date | Accepted: PD-8, as SR4's writes |
| 3 | `setNextDate` gathers on every call, after the commit, with `skipCompletedDates: true` | Accepted. `skipCompletedDates` (the default) skips days already gathered unless a template changed since; the gather takes its own lock outside the session's |
| 4 | View shape: `fromBefore` null when not on offer, `[]` when on offer and empty; `fromGap` null with no gap; every day listed, empty ones too; `[Action!]` lists with project | Accepted. Driven through Apollo at the review. SR7 draws "Nothing planned." per day, so empty days are needed |
| 5 | `letAllGo` skips ids not in the block now; its undo clears `PassedArchived` on any owned id sent | Accepted. The undo trusts the client's own list of what it let go; ownership holds on every id |
| 6 | `planItem` checks ownership and `dateKey >= todayKey`, not membership of a list | Accepted. Trap 3 holds: every date from today is a shown day or at or past the next date |
| 7 | `removeItem(true)` sets `PassedArchived` whatever the fate | Accepted: every list the look-ahead shows (`dayList`, "No date yet", both blocks) holds fateless actions only, so "back to none" is the fate it had |
| 8 | `finishSession` upserts the state; a retry is refused "This session is finished." | Accepted |
| 9 | `completeLookAhead` keeps `lookAheadDoneAt` once set | Accepted |
| 10 | `HH:mm` 00:00–23:59 on `planItem` and `setWhenWhere`; `setWhenWhere` null clears each field; place trimmed | Accepted. The resolver turns an omitted field into null, so a call that sends only `whenTime` clears the place; SR7 saves both at once (PD-12) |

**The review's own call: Finish writes the next date the view shows on `todayKey`.** `finishSession(sessionId)` wrote the session's stored `nextDateKey`. A look-ahead completed on one day stores that day's date; continued at the last step on a later day, Finish wrote it as the due date even when it had passed: probed, completed on 1 December (stored 4 December), finished on 6 December, `rhythmStatus` read `wasDue` straight after Finish. J4.11 counts the next-date limits from the day the session is continued. `finishSession` now takes `todayKey`, refuses one before the session's date (PD-8), and writes `effectiveNext` (the stored date, or the pre-fill when it is under today + 2), to the session and the state, as the view and `completeLookAhead` already read it. SR7's `.ics` and Finish read the same date. The mutation gains a required argument; no client calls it yet.

**The query reads a finished session** (it refuses only before the look-back is done). Accepted: it is the caller's own data, and a read.

**The lane report's part 5**, answered:
1. "From the gap … or set in this session" can't be false, since a gap belongs to one session. Correct; the plan's wording is flagged.
2. Null versus `[]`: answered under call 4.
3. A stale draft date after a continue: answered under call 1 and the review's call.
4. J5.7: `Not found` is the same for a missing and a foreign id, as convention 1 asks.
5. `skipCompletedDates`: answered under call 3. `getGatheringDateKeys`' cap at today+7 is never reached (the last shown day is at most today+6).

## Owed

- **SR7 gathers when the look-ahead opens** (card decision 1): `runActionGathering(todayKey, pre-fill − 1)` on open, as Today does on mount. Without it, a pre-fill past today+3 (a usual spacing of 4 to 7) shows days Today's horizon hasn't gathered. Plan §5 SR7 doesn't say so. → open-work.
- **SR4's `setGapChoice` is accepted after the look-back is finished.** Probed: after the look-ahead marked "From the gap" shown, `setGapChoice("notTracked")` again recreates the gap with `shownAt` null, and Fill in deletes it, so "From the gap" vanishes. Within the session the block shows either way, so nothing is offered twice; SR6 offers the gap choice only in the look-back. → open-work, SR6's card.
- **The push** is not done in this run (PD-10). *Owed to the founder.*

## Flagged for close-out

- **`tracker/canon/02-architecture/02-graphql-api.md`:** `rhythmLookAhead(sessionId, todayKey)`, the eight mutations with their argument lists (`todayKey` on `setNextDate`, `planItem`, `completeLookAhead` and `finishSession`), the `LookAheadBlock` enum, `RhythmLookAhead` and `RhythmLookAheadDay`, the `Boolean` returns, and the refusals.
- **`07-build-plan.md` §5 SR5** (correction-only, for `close-out` or `revise`): `planItem`, `completeLookAhead` and `finishSession` take `todayKey`; `markShown`/`letAllGo`'s `block` is the `LookAheadBlock` enum; "From the gap … while `shownAt` is null or set in this session" is always true (a gap is one session's), so it reads "while the session's gap is stored". **§6.2:** widen `A session can't continue before the day it started.`'s *When* to the look-ahead query and `setNextDate`, `planItem`, `completeLookAhead`, `finishSession`; widen `That day isn't one of the days being planned.` to `planItem` before today.
- **`team/open-work.md`:** SR0's row "no test walks a full gather → `orderDay` → re-gather" is struck by this review.
- **Known issues:** none fixed or found.

## Verification

Checklist grades. §1's content-pack and dead-session items, §2's 2, 6, 7, 7d, 7e, 8–10 and the word-boundary item, §4 (UI) and §5 (schema) don't apply: an API-only stage with no list field, no client, no strings, no text matching and no migration.

| Item | Grade | How |
|---|---|---|
| §1 Ownership | by test and reading | every resolver behind `requireAuth`; the session through `ensureOwned` (in `writeSession`, and in the query) and every action id through `ensureOwned` in the transaction. J5.7's test: a second account gets `Not found` on the query and all eight mutations, against G's session and against its own session with G's action, and nothing is written |
| §1 The daily flow | by test | `gathering.integration`, `rhythm.integration` and `dayList.integration` pass; `actionGathering.ts` and `todayPreDayAfterDay.ts` untouched |
| §1 The fences | by test | `noticingFences.unit` passes; the extended no-totals fence fails on a planted `total: Int!` in `RhythmLookAhead` (`type RhythmLookAhead declares no Int or Float field`), then the plant was reverted |
| §2 3–4 Validation | by test and probe | date keys through `assertDateKey` (`2026-02-30`, `2026-13-01`, `nope` refused); `HH:mm` (`24:00`, `9:00`, `25:00`, `6pm` refused, `00:00` accepted); place 80 accepted, 81 refused after the trim |
| §3 Scope | by reading | inside §5 SR5 and its *Not here* |
| §3 Dependencies | by reading | none added |
| §3 Tests | by test | logic in API integration tests keyed from T0 = `2026-12-01`; nothing depends on today's date |
| §3 Lane report item 5 | by reading | answered under *Decided* |
| §3 Probes | by probe | in a throwaway file, not committed. Through `ApolloServer.executeOperation` with a signed-in context (the lane's part 6): the query with nested `days.items.action.project`, `noDate`, `fromBefore`, `fromGap`; `planItem` with `startTimeOfDay` omitted (time kept) and `null` (cleared); `markShown` and `letAllGo` with the enum; `setNextDate`, `removeItem`, `completeLookAhead`, `setWhenWhere` with only `whenTime`, and `finishSession`, all without errors. `letAllGo` with one id three times; `markShown("fromGap")` with no gap (a no-op); a next date across 29 February 2028 (seven days listed, spacing 7). **Found:** Finish after a continue wrote a past due date (fixed, `da923c4`); `setGapChoice` after the look-back (*Owed*) |
| §3 A test the review adds | by test | "finished on a later day than the look-ahead was completed, a stale next date is replaced, never written past" failed first on the unfixed code on the due date (`expected '2026-12-04' to be '2026-12-09'`), then passed |
| §3 Flakes | none | |
| §3 Shared rules | by test | `session.ts` changed only by `export` keywords; it and `lookAhead.ts` are imported by `query.ts`, `mutations.ts` and their tests; `session.integration`, `schema.unit` and `errorPolicy.integration` reran |
| §3 Known issues | none | |
| §6 Acceptance | by test | AC-40, AC-41, AC-43, AC-44, AC-46, AC-51, AC-52, AC-56, AC-67, J4.11, J5.4, J5.5 and J5.7, each named in the lane report's part 3; trap 1 (the draft date never moves the due date), trap 2 (spacing unchanged past 7) and trap 3 (by reading, call 6) |
| §6 State of the build | done | `tracker/canon/04-roadmap/00-state-of-the-build.md` in root-sot |
| §7 The live site | not applicable | no deploy until MS2 (PD-10) |

**Test counts at the review** (Windows build machine, the lane's `api/prisma/test.db`, branch at `da923c4`):

- Before the fix: `lookAhead.integration` **32 passed**, as the lane reported.
- After the fix: `lookAhead.integration` **33**, `session.integration` **37**, `gathering.integration` **20**, `rhythm.integration` **15**, `dayList.integration` **12**, `rhythmSchema.unit` **23**, `noticingFences.unit` **11**, `schema.unit` **2**, `errorPolicy.integration` **3**: 9 files, **156 passed**. `tsc --noEmit` clean in `api/`.
- No client checks (no client change). No full suites (not a milestone; MS1 follows this stage).

---

## Changelog

- **0.1 · 2026-11-19** — Written by `verify SR5` (Opus 5.5, forked), from the lane report, the diff, the review's probes and runs, and its one fix commit.
