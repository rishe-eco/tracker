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
| SR5 | Session API: look-ahead, next session, Finish: `rhythmLookAhead` (the next date and its pre-fill, the days up to it, "No date yet", "From before", "From the gap"), `setNextDate` with gathering, `markShown`, `letAllGo`, `planItem`, `removeItem`, `completeLookAhead`, `setWhenWhere` and `finishSession`; API only | [SR5.md](SR5.md) | verified 2026-11-19 (ready to fast-forward local `main`, not pushed) |
| SR6 | Session screens: shell and look-back | | |
| SR7 | Session screens: look-ahead, when and where | | |
| SR8 | The record query, `rhythmGate` | | |

## Fixes

| Fix | Record | Status |
|---|---|---|
| B-15 | [fix-B-15.md](fix-B-15.md) | verified 2026-10-20 |
