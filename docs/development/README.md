# Development

*The stage records and fix records for work built by the lifecycle method (`lifecycle/` in `rishe-eco/root-sot`), and each module's stage list. The commands are in the root `README.md` and `CLAUDE.md`; e2e's variables and slots are in `client/e2e/README.md`.*

## Reflect (`tracker/modules/02-reflect/` in root-sot)

| Stage | What | Record | Status |
|---|---|---|---|
| B0 | e2e lanes prep: own ports, scratch database and Vite cache per slot | [B0.md](B0.md) | verified 2026-10-21 |
| B1 | Schema, content pack and fences | [B1.md](B1.md) | verified 2026-10-21 |
| B2 | The entry API: every Reflect operation but the catches, session only | [B2.md](B2.md) | verified 2026-10-22 |
| B3 | The two catches: the interpretation and faux-feeling offers, server side | [B3.md](B3.md) | verified 2026-10-22 |
| B4 | Home, entry shell, pre-check, story, calm close | [B4.md](B4.md) | verified 2026-10-22 (e2e not rerun, founder's word) |
| B5 | Feelings and needs, reality check, close, after the entry | [B5.md](B5.md) | verified 2026-10-22 |
| B6 | Past entries: the list and one entry read back, with delete; the list rule any written text, a past entry without step | [B6.md](B6.md) | verified 2026-10-23 |
| B7 | Open the door | | |

## Session rhythm (`tracker/modules/05-session-rhythm/` in root-sot)

| Stage | What | Record | Status |
|---|---|---|---|
| SR0 | Schema and the shared day rules: four tables, the new action/interval/routine columns, the day-planning rules, the gathering horizon and `gatherKey` dedup, and the stale-build reload line | [SR0.md](SR0.md) | verified 2026-11-19 (on local `main`, not pushed) |
| SR1 | Crossing out, everywhere: the cross-out control and crossing API across the project page, actions list and Focus, "Moves at your next session", `toggleAction` gone, and the shared failure line and hit-area helper | [SR1.md](SR1.md) | verified 2026-11-19 (on local `main`, not pushed) |
| SR2 | Today, with the gate retired: the list on `dayList`, the session line, the fold, Move up/down and hold-to-drag, the empty and failed states; the wizards and pre/after-day API gone; `ensureRhythm` on first load | [SR2.md](SR2.md) | verified 2026-11-19 (on local `main`, not pushed) |
| SR3 | Quick capture and item settings: the top bar and its Add control, `N`, the capture sheet and `captureAction`; the review setting on the action, interval and routine forms; no estimate or start time required; and the nine re-review items from SR0/SR1 | [SR3.md](SR3.md) | verified 2026-11-19 (on local `main`, not pushed) |
| SR4 | Session API: shell, look-back, gap: `rhythmSession` and `startSession`, the look-back's fixed range and its items (PD-13), `answerItem` with follow-ups, Confirm these and Skip the rest, "Don't ask", the gap block and its choice; API only | [SR4.md](SR4.md) | verified 2026-11-19 (on local `main`, not pushed) |
| SR5 | Session API: look-ahead, next session, Finish: `rhythmLookAhead` (the next date and its pre-fill, the days up to it, "No date yet", "From before", "From the gap"), `setNextDate` with gathering, `markShown`, `letAllGo`, `planItem`, `removeItem`, `completeLookAhead`, `setWhenWhere` and `finishSession`; API only | [SR5.md](SR5.md) | verified 2026-11-19 (on local `main`, not pushed) |
| SR6 | Session screens: shell and look-back: `/session` without the app's navigation (`AppTopBar` barless, `N` kept), the header and resume, the look-back with the gap card, Confirm these, four answers and follow-ups with day chips, "Don't ask" with undo, Skip the rest, every failed save; the Look ahead step a placeholder until SR7; Today's journal row wraps at 180 px | [SR6.md](SR6.md) | verified 2026-11-19 (on local `main`, not pushed) |
| SR7 | Session screens: look-ahead, when and where: the look-ahead (gathered and read on each showing; the next date's six chips, "From before", "From the gap", "No date yet", the days with bands, overlaps, a row panel and hold-to-drag, capture onto a day), When and where with the `.ics`, Finish; a failed order drawn on Today; "Tracker was updated. Reload" mounted where the app renders | [SR7.md](SR7.md) | verified 2026-11-19 (on local `main`, not pushed) |
| SR8 | The record query, `rhythmGate`: the read-only report of the gate's measures (M1, M2, M3, begun after its due date, M6, W1) for one user over 28 days, `npm run rhythm:gate`, run on the box by the founder only | [SR8.md](SR8.md) | verified 2026-11-19 (ready to fast-forward local `main`, not pushed) |
| SR9 | MS2's fixes: hit areas and the rows due: the strict hit-area helper merged and three controls given 44 px (the cross-out control, Today's Reorder handle, the look-back's "Don't ask" in `fa`); the `gatherKey` dedup read bounded to the run's keys plus legacy rows; 180 px reflow on the actions list, Focus and the project page, with their overflows fixed; the locale's drag instructions on Today and the look-ahead; the calendar fitting 360 × 800 with the top bar; `IntervalForm`'s review setting tested; "Later…" committing on Enter or blur | [SR9.md](SR9.md) | verified 2026-11-20 (ready to fast-forward local `main`, not pushed) |

**MS2** (after SR9) · rerun 2026-11-20 on the Windows build machine, `main @ 72acbdd` (SR9 in: the strict hit-area helper and its three 44 px fixes), devices: none (an unattended run) · **suites green** · not closed: the by-hand list, then PD-10's push, the deploy and the founder's sign-in.

| Suite | Result |
|---|---|
| API (`npm test`, after `npx prisma generate`) | 80 files, 1,445 tests passed (327 s) |
| Client type check (`npx tsc --noEmit`) | clean |
| Client (`npm test`) | 43 files, 486 tests passed (86 s) |
| e2e (`npm run test:e2e`, Edge) | 139 tests, 139 passed, no flakes, none skipped (7.4 min) |

- The strict hit-area helper (an ancestor hit is a miss; each control scrolled into view), merged at SR9, now runs through the whole e2e suite: every spec that uses it passes. That was the full rerun SR6's open-work row left to MS2.
- Log: `.tmp/milestone-20261120-0400.log` on that machine (git-ignored).
- Not closed: the by-hand list (open-work, the rows whose *needed by* names MS2: the `.ics` in real calendars, a Persian reader, a real phone and screen reader in `fa`, `N` on a physical Persian keyboard, reduced motion). Session rhythm isn't on production until the push, so a by-hand check before it runs on local `main` on a copy of real data. Then the push (PD-10), the deploy with the `add_session_rhythm` migration, the sign-in, and `rhythmGate` on the box. The four design calls once due at MS2 are now the founder's after MS2, before close-out.

The first run, kept for the record: 2026-11-20, `main @ d55d1cf` (SR0–SR8 in) · suites green; the strict helper, then on a branch, found three controls under 44 px, which SR9 fixed.

| Suite | Result |
|---|---|
| API (`npm test`, after `npx prisma generate`) | 80 files, 1,443 tests passed (566 s) |
| Client type check (`npx tsc --noEmit`) | clean |
| Client (`npm test`) | 40 files, 469 tests passed (79 s) |
| e2e (`npm run test:e2e`, Edge) | 129 tests, 129 passed, no flakes, none skipped (5.9 min) |

- Log: `.tmp/milestone-MS2-20261120-0001.log` on that machine (git-ignored).
- The hit-area helper made strict (SR6's open-work row: an ancestor hit is a miss; each control scrolled into view): on the local branch `ms2/strict-hit-areas` (`92cd028`), not on `main`. Its four specs (capture, crossing, session, today): 53 tests, 48 passed, 5 failed. Three controls hold less than 44 px, hidden by the old check: the cross-out control (Focus, the actions list, Today; its `::before` is 42 px), Today's Reorder handle, and the look-back row's sixth button in `fa`. App defects, owed to a lane; the branch merges once they hold.
- Not closed: the by-hand list (open-work, the rows whose *needed by* names MS2: the `.ics` in real calendars, a Persian reader, a real phone and screen reader in `fa`, `N` on a physical Persian keyboard, reduced motion); seven lane rows (the three controls under 44 px among them) and four founder calls due at MS2, none taken by a stage; then the push (PD-10), the deploy with the `add_session_rhythm` migration, the sign-in, and `rhythmGate` on the box.

**MS1** (after SR5) · rerun 2026-11-19 on the Windows build machine, `main @ 4a32e9f` (SR6 in, with the journal quick-add's 180 px fix), devices: none (an unattended run) · **suites green** · not closed: the by-hand pass is owed to the founder.

| Suite | Result |
|---|---|
| API (`npm test`, after `npx prisma generate`) | 79 files, 1,436 tests passed (266 s) |
| Client type check (`npx tsc --noEmit`) | clean |
| Client (`npm test`) | 39 files, 422 tests passed |
| e2e (`npm run test:e2e`, Edge) | 115 tests, 115 passed, no flakes, none skipped (4.5 min) |

- `today.spec.ts`'s four "a full Today reflows" tests (180 and 360 px, `en` and `fa`), red at the first run, passed. `crossing.spec.ts`'s "uncrossing restores both" passed again.
- Log: `.tmp/milestone-MS1-20261119-2223.log` on that machine (git-ignored).
- Not closed: the founder's by-hand pass on their phone and computer (open-work, "Session rhythm MS1 by hand"). The five rows once due at MS1 were moved to MS2.

The first run, kept for the record: 2026-11-19, `main @ 2149e4b` · suites: API and client green; e2e red on one app defect.

| Suite | Result |
|---|---|
| API (`npm test`) | 79 files, 1,436 tests passed (275 s) |
| Client type check (`npx tsc --noEmit`) | clean |
| Client (`npm test`) | 38 files, 404 tests passed |
| e2e (`npm run test:e2e`, Edge) | 103 tests: 99 passed, 4 failed, no flakes (4.2 min) |

- The four failures were "a full Today reflows" (180 and 360 px, `en` and `fa`): the reflow helper found no content column on Today once the e2e user had a journal. Test infrastructure, fixed on `main` in `317b504`. Rerun of `today.spec.ts` and `reflect.spec.ts` (the helper's users) at `317b504`: 38 tests, 36 passed, 2 failed. The two are a real defect the old check hid: at 180 px, in `en` and `fa`, Today's journal quick-add puts its add button outside the column (159–195 px against 24–156 in `en`). A layout change, owed to a lane.
- `crossing.spec.ts`'s "uncrossing restores both", flaky before SR3, passed in the full run.
- The first attempt failed every API integration file: the main checkout's generated Prisma client predated SR0. `npx prisma generate` in `api/`, then the script again.
- Not closed: the by-hand items (Today, crossing and capture driven end to end on the founder's devices) and the open-work rows whose *needed by* names MS1.

## AI assistant (`tracker/modules/06-ai-assistant/` in root-sot)

| Stage | What | Record | Status |
|---|---|---|---|
| AA0 | The whole schema, the switch and consent: six tables, the feature script, `assistantState` and the three switch and consent mutations behind PD-5's four guard classes, the test-data fence | [AA0.md](AA0.md) | verified and deployed 2026-12-11 (`7499ace`) |
| AA1 | The provider layer and the seed: one `ChatProvider` interface over DeepSeek, Mistral and the fake, the model pins, `resolveChatProvider` (the fence's one call site), `ProviderError` and its content-free log line, the `.test` seed `npm run assistant:seed-test`, the `.env.example` block | [AA1.md](AA1.md) | verified and deployed 2026-12-11 (`74c2860`, through AA1b) |
| AA2 | Sight and the read tools: `sight` (the journals in sight, read on every call) and `pass` (the one exit), the sixteen read tools and their registry, one `ToolArgumentError`, the context header and PD-16's screen keys; nothing calls them yet | [AA2.md](AA2.md) | verified and deployed 2026-12-11 (`652453a`) |
| AA3 | The turn, conversations and the usage record: `sendAssistantMessage` and `retryAssistantTurn` (an asynchronous turn with the 30 s call timeout, the 60 s deadline and `TURN_LOST` after 90 s), list, read and delete, the daily cap with `liftsOn`, the usage row per server day | [AA3.md](AA3.md) | verified 2026-12-11, ready to deploy |

## Fixes

| Fix | Record | Status |
|---|---|---|
| B-15 | [fix-B-15.md](fix-B-15.md) | verified 2026-10-20 |
