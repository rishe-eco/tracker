# SR0: Schema and the shared day rules

*The stage record for session rhythm's SR0: what was built and decided, what is owed, what the canon must catch up on, and how it was verified.*

**Version 0.1 · Status: verified; on local `main`, not pushed · 2026-11-19 · Owner: founder** · branch `sr0-schema-day-rules` from `main` @ `eea1c59` (`main` hadn't moved at the review, so nothing was merged in) · gate: `GATE OK` · card `tracker/modules/05-session-rhythm/briefs/SR0.md` in root-sot · reviewed by `verify SR0`, Opus, run unattended by `lifecycle/bin/drive` (`unattended.md`).

---

## Built

- **Schema** (`api/prisma/schema.prisma`, migration `20261119015901_add_session_rhythm`):
  - Four new tables — `RhythmState` (per-user singleton: `switchDateKey`, `spacingDays @default(3)`, `nextDueKey?`, `fromBeforeShownSessionId?`), `RhythmSession` (one resumable sitting; `openForUserId @unique` makes "at most one open per user" a database guarantee, AC-29), `DayRecord` (one action on one planned day, `@@unique([actionId, dateKey])`; the crossing columns land here now so one migration covers the module, PD-2), `RhythmGap` (the "ask me" items of a skipped stretch, `plannedItems` JSON).
  - New columns: `Action.reviewSetting @default(ask)`, `sortOrder Int?`, `firstDueKey String?`, `gatherKey String?`, and indexes `(userId, tbd)` / `(userId, forDate)`; `Interval.reviewSetting`/`sortOrder`; `Routine.reviewSetting`/`sortOrder`; `User` back-relations.
  - Four enums: `ReviewSetting { ask dontAsk justToKnow }`, `RhythmAnswer`, `RhythmFollowUp`, `GapChoice` — declared in `schema.prisma` only (nothing in SR0 exposes a field typed by them yet).
  - The migration adds columns and tables only (AC-6). For `Action`/`Interval`/`Routine` it is SQLite's table-rebuild-and-copy ("RedefineTables"), forced by the new non-nullable `reviewSetting` default: `CREATE new → INSERT … SELECT … FROM old → DROP → RENAME`. It copies existing rows unchanged and has no `UPDATE` of row content; see *Decided* below.
- **Server logic**, a new `api/src/services/rhythm/`:
  - `days.ts` — `plannedDayKey` (`forDate` if gathered else `tbd`, D-21), `plannedDayData` (the mirror write patch), `freezeFirstDue` (PD-7a, AC-54), plus `isValidDateKey`/`assertDateKey` (real-calendar round-trip, refusal text "Date must be YYYY-MM-DD") and `addDays`.
  - `dayList.ts` — `dayList` (actions planned that day with no fate, each with `crossed`/`overlaps`; overlap only between timed rows that both carry an estimate, D-4; order per §2.2 #8: start time, then `sortOrder` nulls-last, then `createdAt`) and `orderDay` (one group only — one start time or all untimed — writes `sortOrder` 1000, 2000, …, and a gathered row's source too; `ensureOwned` per id → `Not found`).
  - `rhythmState.ts` — `ensureRhythm` (idempotent, never moves the switch date) and `rhythmStatus` (the five-way read: `first`/`next`/`dueToday`/`wasDue`/`inProgress`).
  - `actionGathering.ts` — `getGatheringDateKeys(today, endKey?)` (today through `max(today+2, endKey)`, capped at `today+7`, AC-48); `gatherKey` set on every newly gathered row and `reviewSetting`/`sortOrder`/`firstDueKey` copied from the source; the dedup read widened to every gathered row of this user's active templates and keyed on `gatherKey ?? gatheredActionKey(row)` so a moved or retimed occurrence is never recreated (PD-3, D-2); `gatheredActionKey` exported as the documented fallback.
  - Resolvers: `addAction`/`updateAction`/`addProject` no longer require an estimate (AC-26); `updateAction` ignores `done` but keeps the SDL arg (PD-6, D-3); `updateAction`/`postponeAction` go through `freezeFirstDue`/`plannedDayData` (AC-54); `runActionGathering` gains `endDate`; new `orderDay`/`ensureRhythm` mutations and `dayList`/`rhythmStatus` queries; `typeDefs.ts` adds `DayListItem`, `RhythmStatus(State)` and the four operations.
  - `test/helpers.ts`: `clearDb` deletes the four rhythm tables before `user.deleteMany()` (the card's flagged gap).
- **Client**, the reload line only (PD-11, AC-72, W28 neutral style):
  - `api/staleBuild.ts` — a module-level `onStaleBuild`/`notifyStaleBuild` store, shaped like `authSession.ts`.
  - `api/useApi.ts` — a `GRAPHQL_VALIDATION_FAILED` reply (matched on `extensions.code`, never message text) calls `notifyStaleBuild()`.
  - `components/rhythm/StaleBuildNotice.tsx` — a `role="status"` banner, "Tracker was updated." + a native **Reload** button, mounted once in `root.tsx`'s `Layout` outside the router.
  - `rhythm.staleBuild.message`/`.reload` in both `common.json` (informal Persian, Latin brand kept).
- **No review commits.** The review found no defect that was the reviewer's to fix; nothing was changed on the branch.

No new dependency. One migration. No `.env` change. No deploy (PD-10).

## Decided

The card's *Decided here*:

1. **`rhythmStatus` returns a `RhythmStatus` object** (`state` + `switchDateKey`, `spacingDays`, `nextDueKey?`, `inProgressSessionId?`). *Accepted.* The five forms are read and tested (`rhythm.integration`); no screen consumes it until SR2, so only its testability was required.
2. **`todayActions`/`getTodayActions` stays beside the new `dayList`.** *Accepted.* `dayList` is additive; the gate, wizards and `preDayStatus` are untouched (the regression suites pass). SR2 retires it.
3. **`runActionGathering`'s `endDate` is `String` (nullable).** *Accepted;* matches the other `endDate: String` SDL args.
4. **The schema fence lives in a new `rhythmSchema.unit.test.ts`.** *Accepted.* Confirmed `schema.unit.test.ts` reads the GraphQL SDL (`typeDefs.ts`), never `schema.prisma`, so the card's fallback was the right branch.

The lane's own calls (report part 4):

1. **The `gatherKey` dedup read covers every gathered row of the user's active templates, not just the window.** *Accepted, with an owed item.* It is correct for any history: a row moved outside the window still dedupes on its frozen `gatherKey`, which a `forDate`-filtered read would miss (that is exactly D-2). It is also unbounded by date — a years-old daily interval reads every row it ever produced on each Today open. Nothing in SR0 caps this and D-17's growth table doesn't either; it is *not* a current defect (the read is small and indexed), so it is left as built and recorded under *Owed* to bound later, rather than changed unasked. *(Call row 30.)*
2. **`orderDay` returns `Boolean!`.** *Accepted;* no screen reads an ordered result in SR0, and this matches the house pattern for a write nothing reads back (`deleteFocusPeriod`).
3. **`ensureRhythm` returns `RhythmStatus`**, not a separate type. *Accepted;* one round trip, and the card's decision 1 only fixes `rhythmStatus`'s shape.
4. **A third service file, `rhythmState.ts`.** *Accepted;* `ensureRhythm`/`rhythmStatus` fit neither `days.ts` nor `dayList.ts`.
5–6. **The new columns and the four enums are not in the GraphQL SDL.** *Accepted;* nothing in SR0 reads them over the wire. SR1 (`reviewSetting`, crossing) and SR3 (review-setting forms) expose them when used. Flagged below so `02-graphql-api.md` records the deferral.
7. **`orderDay`'s one refusal message covers a cross-*day* mix too**, not only cross-start-time. *Accepted/confirmed.* The plan (§2.2 #8) only ever describes ordering within a day, so a second message would be surface no journey asks for; "Order applies within one start time." is read to cover both.
8. **`addAction`/`addProject` set `firstDueKey` directly from the new date**, not through `freezeFirstDue`. *Accepted;* a brand-new row has no prior date to freeze, so the freeze logic degenerates to the new date anyway; the direct call reads clearer.

The lane report's part 5, answered:

1. **The migration is a table rebuild, not `ALTER TABLE ADD COLUMN`.** *Accepted as AC-6-safe.* Read the SQL: the `INSERT … SELECT` copies every existing column of `Action`/`Interval`/`Routine` into the new shape and sets the new columns from their defaults; there is no `UPDATE` of existing row content. AC-6 ("no `UPDATE` of an existing row") is met; the rebuild is Prisma's standard path for a new non-nullable default.
2. **`orderDay`'s cross-day refusal** — see lane call 7 above, confirmed.
3. **PD-3 needed widening *which* rows are read, not only the key formula** — see lane call 1; the record agrees this is what makes D-2 actually not recreate a row.
4. **The card's decision-4 phrasing** ("if `schema.unit.test.ts` reads the file") — the new file was the right call; noted under the card's *Decided* 4 above.

## Owed

- **Bound the gather dedup read** (lane call 1): read only the keys a run is about to generate (plus legacy rows), not every gathered row of every active template, before this grows into a per-open cost for a user with long template history. Not a current defect. *Owed to later stages,* needed by MS1's milestone run at the latest (so the full API suite reflects the bound). → open-work.
- **A full gather → order → re-gather cycle** proving a template's `sortOrder` reaches a *future* occurrence. SR0 verifies `orderDay` writes the source's `sortOrder`, and `dayList` reads `Action.sortOrder`, but no SR0 test walks a second gather on a later date. Consistent with spec §2.2 #8 ("the next occurrences keep it" — future, not the one already gathered). *Owed to later stages,* needed by SR5's or MS1's verify. → open-work.
- **The production migration on a real deployed database** (report part 6): run only against fresh worktree/dev databases here. The one thing that would confirm AC-6 on real rows rather than fixtures. *Past the verification ceiling;* happens at the MS2 deploy, which backs up first. Founder. → open-work.
- **The push of SR0** is not done in this run (PD-10: nothing is pushed until MS2; SR0's merge commit is the founder's to push first). *Owed to the founder.*

## Flagged for close-out

- **`tracker/canon/02-architecture/01-data-model.md`:** the four tables (`RhythmState`, `RhythmSession`, `DayRecord`, `RhythmGap`), the new `Action`/`Interval`/`Routine` columns and indexes, and the four enums.
- **`tracker/decisions/decision-log.md`:** a migration note for `add_session_rhythm` (convention 12), naming the RedefineTables rebuild as the AC-6-safe path.
- **`tracker/canon/02-architecture/02-graphql-api.md`:** the new queries `dayList`/`rhythmStatus`, mutations `orderDay`/`ensureRhythm`, `runActionGathering(endDate)`, and the `DayListItem`/`RhythmStatus` types — and that the new Prisma columns/enums are deliberately not on the GraphQL `Action`/`Interval`/`Routine` types until SR1/SR3.
- **`tracker/canon/04-roadmap/01-known-issues-and-debt.md`:** add the unbounded gather dedup read as debt (with the bound named in *Owed*). D-2 (a moved/retimed gathered occurrence recreated on its old day) is addressed for rows gathered after this ships — there is no backfill (AC-6), so legacy rows still rely on the current-position fallback key; record both.
- **The SR0 card and `07-build-plan.md`:** the card's "No earlier stage record exists … `docs/development/` is created by SR0's verify" is wrong — the folder, `README.md` and `B0.md`–`B6.md`/`fix-B-15.md` exist since Reflect. This review added `SR0.md` to the existing folder and a *Session rhythm* section to the existing README. Correction-only. (This is D-18's point about config §1; the config was corrected in this run — see `calls.md` row 28.)

## Verification

Checklist grades. §1's content-pack item, §2's 2 (no new list field over GraphQL), 7d/7e (the banner shows no date or digit), word-boundary, and §4's reflow/calendars/states beyond the banner don't apply: SR0 ships no screen a journey walks and changes no list field, scope rule, wizard or `date-fns` import.

| Item | Grade | How |
|---|---|---|
| §1 Ownership | by reading and probe | `dayList`/`rhythmStatus` scope every query by `userId`; `orderDay` applies `ensureOwned` to each id (a stranger's or missing id → `Not found`); `ensureRhythm` keys on `ctx.user.id`. All resolvers `requireAuth` |
| §1 The daily flow | by test | `recurrence.unit`, `gathering.integration`, `actions.integration` pass; `actionGathering`/`todayPreDayAfterDay` overlap and `timeToMinutes` reused unchanged |
| §1 A dead session | by reading | `authSession.ts` untouched; `staleBuild.ts` is a separate parallel store matched on `extensions.code`, not on the `requireAuth` string; `authSession.test.tsx` passes |
| §1 The fences | by test | `noticingFences.unit` and `reflectFences.unit` pass; the four new tables sit *before* the Reflect banner, so the fences' slice-to-EOF is unbroken |
| §2 3–4 Validation | by test and probe | `assertDateKey` rejects a malformed/unreal key ("Date must be YYYY-MM-DD"); `runActionGathering` validates `endDate`'s format; the 0–1440 estimate range still checked (required is now always false) |
| §2 6 Network | by reading | the stale-build detection sits inside `useApi`; no new network path |
| §2 7 Strings | by test | `i18n:check-missing` "All translations look good!", `i18n:check-hardcoded` "No hardcoded UI strings found."; both strings in `en` and `fa`, informal Persian, Latin brand kept |
| §3 Scope | by reading | the diff stays inside §5 SR0 and its *Not here*: no crossing UI, no Today screen, no sessions; `ensureRhythm` is a resolver only, never called from the client |
| §3 Dependencies | by reading | none added (`@dnd-kit` unused here) |
| §3 Tests | by test | logic in API integration tests; the client banner tested with `useApi` mocked; nothing depends on today's date (keys passed explicitly). All rerun green at the review |
| §3 Lane report item 5 | by reading | answered above |
| §3 Probes | by probe | below |
| §3 A test the review adds | not applicable | no defect to fix |
| §3 Flakes | none | |
| §3 Shared rules | by test | `actionGathering`/`mutations` changed → reran `gathering`, `recurrence`, `actions`, `projects`, `goals`, `milestones`, `focusPeriods`, `apiTokens`, `skillPlanning`; all green |
| §3 Known issues | flagged | the unbounded read (debt) and D-2 (addressed, no backfill) → close-out |
| §4 The reload line | by test | `role="status"` banner, labeled native button (keyboard-reachable); proven by the component test on `useApi`/the store/the render, per the card's *Proving it here* (no screen a journey walks). Browser-driving deferred to when a screen renders it (SR2+) / MS2 |
| §5 Schema | by reading | the migration exists and was read (columns/tables only, AC-6-safe); `01-data-model.md` and a decision-log migration note flagged above |
| §6 typecheck, i18n, affected tests | by test | below |
| §6 acceptance | by test and probe | AC-5/AC-6 (`gathering.integration`, `rhythmSchema.unit`), AC-48 (`recurrence.unit`, `gathering.integration`, plus the probe below), AC-54 (`actions.integration`, `gathering.integration`), AC-72 (`staleBuild.test.tsx`) |
| §7 the production migration | owed | founder, at the MS2 deploy |
| §7 the live site after a deploy | owed | founder, after the MS2 push |

**Tests at the review** (Windows build machine, `sr0-schema-day-rules`):

- `api`, targeted, one `vitest run` each (`fileParallelism: false`): the 8 SR0 files (`schema.unit`, `rhythmSchema.unit`, `recurrence.unit`, `gathering.integration`, `actions.integration`, `dayList.integration`, `orderDay.integration`, `rhythm.integration`) — 8 files, **120 passed**; and the 8 regression files (`noticingFences.unit`, `reflectFences.unit`, `focusPeriods.integration`, `projects.integration`, `goals.integration`, `milestones.integration`, `apiTokens.integration`, `skillPlanning.unit`) — 8 files, **111 passed**. Total **16 files, 231 passed**. `npx tsc --noEmit` in `api/`: clean.
- `client`: `staleBuild.test.tsx`, `authSession.test.tsx` — 2 files, **14 passed**. `npx tsc --noEmit` in `client/`: clean. Both i18n checks pass.
- No full suite: SR0 isn't a milestone.

**Probes** (the two pure new rule functions, via `tsx` against the real source):

- `getGatheringDateKeys("2026-11-19")` → today..+2; with `endKey` in the past → today..+2 (no negative range); with `endKey` at +100 → capped at +7 (8 keys, last `2026-11-26`); with `endKey` at +4 → today..+4; with `endKey` = today → today..+2.
- `isValidDateKey`: `2026-02-30` false, `2024-02-29` true (leap), `2026-13-01` false, `2026-2-3` false (regex), `0000-00-00` false.
- `addDays("2026-01-31", 1)` → `2026-02-01`; `addDays("2026-01-01", -1)` → `2025-12-31`.

**Landing and deploy:** `main` was brought to SR0 by a `--no-ff` merge commit in the local checkout, so the founder has the single "SR0 merge" to push per PD-10 (`calls.md` row 29). Nothing is pushed: PD-10 holds the first push (SR0's merge commit alone) and the deploy for the founder, and nothing after SR0 reaches production until MS2. The migration runs at that deploy's boot, after a backup. The push, its run, and the production-migration check are the founder's, after their word.
