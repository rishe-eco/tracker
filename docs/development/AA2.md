# AA2: Sight and the read tools

*The stage record for the AI assistant's AA2: what was built and decided, what is owed, what the canon must catch up on, and how it was verified.*

**Version 0.1 · Status: verified, ready to deploy · 2026-12-11 · Owner: founder** · branch `aa2-sight-read-tools` from `main` @ `bf3d43f` (`main` hadn't moved at the review, so nothing was merged in) · gate: `GATE OK` · card `tracker/modules/06-ai-assistant/briefs/AA2.md` in root-sot · reviewed by `verify AA2`, Opus, forked, on the Linux machine.

---

## Built

- **Sight** (`api/src/services/assistant/sight.ts`):
  - `sight(prisma, user)` returns the ids of the journals the assistant may read. A journal is in sight when its access rows hold exactly one distinct email, compared trimmed and lower-cased in code, and that email is the person's. A journal is also out when one of its rows is exactly another account's address (review fix `c985b1c`, below). Every journal read calls it, so nothing is cached (AC-15).
  - `pass(result)` is the one exit for what a tool returns. It makes a deep copy as plain JSON, turns every `Date` into `YYYY-MM-DD` through `toDateKey`, cuts any string at 2,000 characters without splitting a surrogate pair, and turns `undefined`, `NaN` and an invalid date into `null`.
- **The argument rules** (`tools/args.ts`): one `ToolArgumentError` class with four codes (`BAD_ARGUMENT`, `BAD_DATE_KEY`, `RANGE_TOO_LONG`, `LIMIT_TOO_LARGE`). An unknown key is refused. `limit` defaults to 50 and is at most 100. A date must be a real `YYYY-MM-DD`. A range needs both ends or neither, and its ends are at most 92 days apart. `schema()` sets `additionalProperties: false` on every tool that has parameters.
- **The sixteen read tools** (`tools/read/*.ts`), one handler file each, every `return` going through `return pass(…)`:
  - goals and projects: `list_goals`, `get_goal`, `list_projects`, `get_project`;
  - actions and the day: `list_actions`, `get_action`, `day_list` (the existing `dayList()` service);
  - the rest of the person's tracking: `list_intervals_routines`, `list_notes`, `list_session_records`, `list_time_themes_tags`, `list_focus_periods`;
  - journals: `list_journals`, `get_journal_entries`;
  - Noticing and the loop: `list_noticing`, `list_feelings_needs_loop`.

  `shared.ts` holds the action fields and their shape (`plannedDate`, `gathered`); `types.ts` holds `ReadHandler`.
- **The registry** (`tools/registry.ts`): `READ_TOOLS` (name, description, JSON schema, handler), `findTool`, `toolDefinitions()` (with no handlers). It wraps nothing.
- **The context header** (`context.ts`): `SCREEN_KEYS`, PD-16's fifteen keys, and `buildContextHeader(prisma, user, { screen, itemId?, todayKey })`, which returns `{ text, screenText, itemJson }`. Only `goal`, `project` and `action` look up an item, and only the person's own.
- **Tests, new:** `assistantSight.integration` (33 tests), `assistantSightFence.unit` (8), `assistantSightPass.unit` (5). Changed on purpose: none.
- **Two review commits:**
  - `c985b1c` (§1 Ownership, AC-12, AC-14): `register` stores the email as typed, and `User.email` is unique case-sensitively, so `founder@x.test` and `FOUNDER@x.test` can be two accounts. Lower-casing made them one person: each account's journals were in the other's sight, so `get_journal_entries` returned another account's entries. A journal the twin shared with the person also read as unshared, which is the prompt-injection path §2.2 row 6 closes. A row that is exactly another account's address now takes the journal out of sight. The new test failed on the unfixed code (`expected [ …(3) ] to not include '<the twin's journal>'`).
  - `e8825b8` (AC-12): `get_goal` returned only the projects straight under the goal. On the seed, "Launch the garden stall" read as having no projects, though "Build the stand" hangs off its first milestone. Each milestone now carries its projects, and the tool's description says where each kind of project comes back. The new assertion failed on the unfixed code (`Cannot read properties of undefined (reading 'map')`: the milestone had no `projects`).

No new dependency. No schema change. No stop file and no new `.env` line, so the push deploys without a manual step.

## Decided

The card's *Decided here*:

1. **Access emails compared trimmed and lower-cased, in code.** *Accepted, and extended* (`c985b1c`): lower-casing alone merged two accounts. A row that equals another account's address exactly now wins over the lower-cased comparison. Rows typed oddly that belong to no other account still count as the person's.
2. **`list_noticing` leaves out `motiveNote`.** *Confirmed.* The schema calls it the Reflect handoff answer, and AC-13 forbids Reflect state.
3. **The scope of the `reflect*` fence.** *Accepted.* Planted on a real file: `p.reflectState.findFirst()` appended to `context.ts` failed the fence, and so did a `return { notes }` that skipped `pass` in `listNotes.ts`. Both files were then restored.
4. **One `ToolArgumentError` with a short code.** *Accepted.*
5. **No new dependency.** *Accepted;* `package.json` is unchanged.

The lane's calls (report part 4):

1. **`sight` narrows candidates with SQL `contains`.** *Accepted.* On SQLite it's a case-insensitive LIKE for ASCII, so it only narrows, and the code decides. On Postgres it would hide mixed-case rows, which fails closed (flagged below).
2. **`{ found: false }` is the same answer for a missing, a foreign and an out-of-sight id.** *Accepted;* AC-15's "answers like one that doesn't exist" is tested.
3. **A range's ends are at most 92 days apart** (so 93 dates, counting both ends). *Accepted.* The plan's "at most 92 days" is a wording fix (flagged below).
4. **`limit` defaults to 50.** *Accepted.*
5. **`list_noticing` also leaves out `person`, `capacityTags` and `caughtTypes`.** *Accepted.* The schema says any sharing surface must de-identify `person`, and a provider is one. `caughtTypes` is "never shown". `capacityTags` is harmless but adds nothing a reply needs. The spec doesn't name the fields, so this is flagged below.
6. **The header returns `{ text, screenText, itemJson }`, and an unknown screen reads as `other`.** *Accepted.* `__proto__` and `constructor` read as `other` too (probed). AA3's enum makes an unknown screen unreachable over GraphQL. `reflect` is a screen name PD-16 allows, and no Reflect content goes with it.
7. **The pass fence is a textual rule.** *Accepted.* A handler with an implicit arrow return has no `return` and fails the fence, which is the safe direction.
8. **The Reflect fence's patterns.** *Accepted* (as card row 3).
9. **`list_actions` shows `plannedDate` and `gathered`.** *Accepted.* Sorting is by `tbd`, so a gathered action can sort off its `forDate`. The order isn't promised; `day_list` is the ordered view.
10. **`get_goal`'s projects were direct-goal projects only.** *Changed* (`e8825b8`).
11. **No tool is bare.** *Accepted.*

The lane report's part 5, answered:

1. **Handlers take `(prisma, user, args)`, not `userId`.** *Accepted;* a wording fix for plan §5 AA2 (flagged).
2. **"A range over 92 days" was ambiguous.** Answered as lane call 3.
3. **How to narrow without a case-insensitive mode.** Answered as lane call 1.
4. **The seed lacks intervals, routines, Time Themes, tags, focus periods and day answers.** *Accepted for AA2:* the test adds them. Owed to AA4: its marker test runs "on the seed" over every read tool, and on the seed alone five tools return nothing (Owed, below).
5. **The shared journal is linked to a goal.** *Confirmed;* no goal or project read carries `journals` (tested, and read in each select).
6. **`clearDb` doesn't name the assistant tables.** *Confirmed:* the cascade from `user.deleteMany` covers them.

## Owed

- **The seed's other rows, for AA4's marker test** (lane parts 5 and 7): `assistantMarkers.integration` calls every read tool on the seed, but the seed writes no interval, routine, Time Theme, tag, focus period or day answer, so five tools would return empty and prove nothing about their output. Either the seed gains those rows or the test adds them, as `assistantSight.integration` does. *Owed to later stages,* needed by AA4's card. → open-work.
- **The live site after AA2's deploy:** the run ends `DEPLOYED <sha>`; then the founder signs in on the live site. Nothing calls the new code yet, so nothing assistant-shaped changes there. *Past the verification ceiling;* founder. → open-work.
- **A real model's tool calls against these schemas** (lane part 6): this is the live check AA11 already owes (open-work, AA1's row). Nothing new to add.

## Flagged for close-out

- **`04-roadmap/01-known-issues-and-debt.md`, a new issue:** `register` (and `login`) take the email as typed, while `addJournalAccess` lower-cases and trims before it looks the user up. So two accounts can differ only in case, and an account registered with capitals can never be added to a journal ("No user found"). AA2's `sight` now fails closed against it. The fix (normalise at registration, plus a migration for existing rows) is the app's, not the assistant's.
- **`07-build-plan.md` §5 AA2** (correction-only, through the founder): tools take `(prisma, user, args)` with `user = { id, email }`, not `userId`. A range is "at most 92 days apart". `sight` also excludes a row that is exactly another account's address. `buildContextHeader` returns `screenText` beside `text` and `itemJson`. `get_goal` returns projects under their milestones.
- **`02-spec.md` AC-12** (through `revise`, if the founder wants it in the spec): the Noticing tool leaves out `person`, `motiveNote`, `capacityTags` and `caughtTypes`. AC-12 says only "Noticing".
- **The datasource:** if the commented-out Postgres datasource is ever used, `sight`'s `contains` pre-filter turns case-sensitive and hides mixed-case access rows. That fails closed, but it would hide the person's own journals. Worth a line in `01-data-model.md` beside the datasource note.
- **`01-data-model.md`, `02-graphql-api.md`, the decision log:** nothing (no schema, no API).

## Verification

Checklist grades. These don't apply, because AA2 has no resolver, no screen, no client code, no string for a person and no schema change: §1's daily flow, dead session and content packs; §2's house rules 2–4, 6, 7, 7d, word boundaries and 8–10; and all of §4 and §5.

| Item | Grade | How |
|---|---|---|
| §1 Ownership | by test and probe | every tool filters by `userId` or by `sight`; the two-account test passes; the case-twin hole found by probe, fixed in `c985b1c` and tested |
| §1 The fences | by test | `noticingFences.unit` and `reflectFences.unit` pass (2 files, 37 tests), as do `assistantFence.unit` and `assistantProviderFence.unit`; both new AA2 fences seen failing on real planted files |
| §2 7e Wire dates | by reading | no `date-fns-jalali`; dates through `toDateKey`, `dateKeyToDate` and `addDays`, UTC and Gregorian |
| §3 Scope | by reading | only `services/assistant/` and `__tests__/`; no model call, no GraphQL field, no schema |
| §3 Dependencies | by reading | none new |
| §3 Tests | by reading and rerun | logic in API tests; fixed `NOW` and date keys; nothing depends on today's date |
| §3 Lane report item 5 | by reading | answered above |
| §3 Probes | by probe | below; two findings fixed |
| §3 A test the review adds | by test | the case-twin test and the milestone-projects assertion, each seen failing first (above) |
| §3 Flakes | — | none |
| §3 Shared rules | by reading | no shared service changed; `dayList`, `toDateKey`, `addDays` called unchanged |
| §6 Acceptance | by test | AC-11 (`assistantSightFence.unit`; every handler through `pass`), AC-12 (`assistantSight.integration`: each tool, two accounts, and the case twin), AC-15 (shared between two calls), the static half of AC-13 and the tool-output half of AC-13 and AC-14 (both markers absent from every tool's output). The request-body half is AA4's `assistantMarkers.integration` |
| §6 Type check, i18n | by run | `npx tsc --noEmit` in `api/` clean; no client file changed |

**Exercised, before reading the diff:**
- The lane's three files at `5caa757`: 3 files, 45 passed.
- The argument rules, through a scratch script: an array, a string or `__proto__` as arguments → `BAD_ARGUMENT`; `limit` `"5"` → `BAD_ARGUMENT`, `50.0` → 50, `1e3` → `LIMIT_TOO_LARGE`; a numeric date, `2031-3-1` → `BAD_DATE_KEY`; `2032-02-29` accepted; 92 days across a DST change accepted; equal ends accepted; one end alone → `BAD_ARGUMENT`; an empty or 201-character id → `BAD_ARGUMENT`. One edge, accepted: a range ending in 9999 is refused as too long (`addDays` crosses into a six-digit year), which fails closed.
- `pass` on a `Map`, a `Set` and a `Buffer` gives `{}` or byte keys. No tool selects such a column (no `Bytes`, no `Decimal`), so this was accepted.
- `buildContextHeader` with `screen` `__proto__` or `constructor` → `other`.
- `sight` against the app's own write paths: `register` keeps the email's case, and `addJournalAccess` stores it lower-cased. So the twin accounts this test plants are reachable through the API. That was the first finding.
- The fences planted on real files (card row 3, above).

**Rerun after the review's fixes:**
- After `c985b1c`: `assistantSight.integration`, `assistantSightFence.unit`, `assistantSightPass.unit`, `assistantFence.unit`, `assistantGuards.integration`, `assistantGuards.unit`, `assistantProviderConfig.unit`, `assistantProviderFence.unit`, `assistantProviders.integration`, `assistantSchema.unit`, `assistantSwitch.integration`, `dayList.integration`, `seedAssistantTest.integration`, `journals.integration`: **14 files, 278 passed.**
- `noticingFences.unit`, `reflectFences.unit`: 2 files, 37 passed.
- After `e8825b8`: the three AA2 files, **3 files, 46 passed.** `npx tsc --noEmit` clean.
- No full suites: the card asks for none.

**Fallbacks accepted:**
- **Postgres:** not run; SQLite only (flagged above).
- **A real provider:** owed to AA11 (open-work, AA1's row).
- **The live site after the deploy:** past the ceiling; the founder's (open-work).

**Deployed** 2026-12-11: `main` fast-forwarded to `652453a` (carrying `bf3d43f`) and pushed; the push run ended `DEPLOYED 652453a8557677898bd76b40def1f204e99adf9a`: https://github.com/rishe-eco/tracker/actions/runs/48805551574.

**After the deploy** (2026-12-11, the founder): no `revise` of AC-12; `list_noticing` was completed instead. It now returns the day-one frame, `wasPrompted` and each pass's `capacityTags`. It still leaves out `motiveNote` (AC-13), `person` (Noticing's spec §7: no second reader) and `caughtTypes` with `NoticingState` (never aggregated, never shown). `assistantSight.integration` covers it, and the new assertions failed on the earlier tool first.
