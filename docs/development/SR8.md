# SR8: The record query, `rhythmGate`

*The stage record for session rhythm's SR8: what was built and decided, what is owed, what the canon must catch up on, and how it was verified.*

**Version 0.1 · Status: verified; ready to fast-forward local `main`, not pushed · 2026-11-19 · Owner: founder** · branch `sr8-rhythm-gate` from `main` @ `da6b5e0` (`main` hadn't moved at the review, so nothing was merged in) · gate: `GATE OK` · card `tracker/modules/05-session-rhythm/briefs/SR8.md` in root-sot · reviewed by `verify SR8`, Opus 5.5, forked.

---

## Built

API only, read-only: no schema change, no resolver, no screen, no new dependency.

- **`api/src/services/rhythm/gateReport.ts`** (`258fec7`): `loadGateData(prisma, userId, fromKey)` reads with `findUnique`/`findMany` only, every query filtered by `userId`; `gateReport(data, fromKey)` is pure; `formatGateReport(report)` prints plain ASCII, one heading line per measure and indented list lines, sessions named by date key. The window is the 28 keys `fromKey` … `addDays(fromKey, 27)`. Measures: M1 (held, and started and not completed), M2 (every stretch ending at a window session, each over 7 days marked `gap stored`, `filled in` or `neither`, and the trailing stretch to the window's last day), M3 (per completed session: the look-back time, paused or not, its days less a stored gap, its answered records; the median of the unpaused), begun after its due date, M6 (`n of 28`), W1 (left-behind items, by day, then title).
- **`api/src/scripts/rhythmGate.ts`** (`258fec7`): `--email`, `--from`; a bad key prints `Date must be YYYY-MM-DD`, an unknown or missing email `No user with that email.`, both exit 1; prints the report and disconnects. `main()` guarded by `require.main === module`.
- **`api/package.json`** (`258fec7`): `"rhythm:gate": "node dist/scripts/rhythmGate.js"`. `npm run build` emits `dist/scripts/rhythmGate.js`; the image builds the same way (`api/Dockerfile` runs `npm run build` over `src`, `.dockerignore` drops only tests, `dist`, `.env` and databases), so it carries the script.
- **Tests** (`258fec7`): `rhythmGate.integration.test.ts`: the AC-58 fixture (a paused look-back, a stored gap, a filled-in return, W1 items of both kinds and a gathered one, a crossed unanswered record that is not W1, another user's rows, sessions begun after their due date, an even-count median), a look-back of 30:01 read as paused, the no-state case, and the write fence (planted once, clean on both files).
- **The review's fix** (`1d14f8c`): `loadGateData` bounded the day records by the *finished* look-backs' ranges only, so a completed session with no look-back times whose range opens before `--from` printed `0 answered` though it had answers. It now bounds them by every window session's range. One test added, seen failing first.

## Decided

**The card's *Decided here*:**

| # | Decision | Review |
|---|---|---|
| 1 | A session is in the window by its `dateKey`; M1 counts the completed, lists the rest as started and not completed | Held. Probed at the edges: sessions on `from−1` and `from+28` are out, `from` and `from+27` in |
| 2 | M2 over completed sessions; prior session (or `switchDateKey`) to this one; over 7 days `gap stored` / `filled in` / `neither`; the trailing stretch printed | Held |
| 3 | M3: paused when the finish's UTC date is later or the span is over 30:00; median of the unpaused, even count floored; missing times listed | Held. Probed: exactly 30:00 is not paused, 23:59:59 → 00:00:01 is |
| 4 | Items per look-back: records answered in that session, the range's days less a stored gap | Held, after the review's fix (the loader under-read the records of a no-times session) |
| 5 | Begun after its due date: `dateKey` later than the previous completed session's `nextDateKey` | Held |
| 6 | M6: distinct crossed `dateKey`s in the window, `n of 28` | Held |
| 7 | W1 over the covered days of the window's finished look-backs, less stored gaps | Held |
| 8 | Line format | Held: plain ASCII, no ids (asserted in the test) |

**The lane's calls** (report part 4):

| # | Lane's call | Review |
|---|---|---|
| 1 | No `RhythmState`: the window line, then `no rhythm state`, and stop | Accepted (card's *Not here*: no fix-up write) |
| 2 | A stretch's prior session may lie before the window; the trailing stretch starts at the last completed session on or before the window's last day | Accepted: the card's reading, and the eval plan's Fail row reads the stretch whole |
| 3 | Only a stretch over 7 days carries a gap label; the trailing one none | Accepted: no session ends it, so there is no gap choice to read |
| 4 | `N days, M answered` on every M3 line, the no-times lines too | Accepted |
| 5 | W1's loader pre-filters to `ask`, no fate, not done, planned in the covered span; a day covered twice is credited to the earlier session | Accepted. Two ranges overlap only when an unfinished session is followed by another (`startSession` opens a range at the last *completed* session's date), and the credit changes only the printed session, not the count |
| 6 | Begun-after-due checks started-not-completed sessions too | Accepted: it changes the count, and a session begun late was begun late whether or not it finished. The card's #5 doesn't restrict it |
| 7 | A dummy `api/.env`, not main's | Accepted; proposed for `brief-common.md` (the return of `verify SR8`) |
| 8 | A negative look-back span not special-cased | Accepted: `lookBackStartedAt` is set once at `startSession` and `lookBackFinishedAt` once at `completeLookBack`, both `new Date()` on one server, so a negative span needs the clock to step back. If it ever happens, `mss` prints it as `-1:-5`, visibly wrong rather than hidden |

**The lane report's part 5**, answered:
1. `neither` has a producer: any stretch over 7 days gets a gap question at `startSession` (the gap's end is today − spacing − 1 with spacing at most 7), so `neither` is a session completed with that question unanswered. That is the eval plan's reading of a failed return; no change.
2. `api/.env` created, not copied: accepted (call 7).
3. No fixture-user helper for scripts: noted in the capture note; `src/test/helpers.ts`'s `createTestUser` needs the test environment.

## Owed

- **Run on the box, against production** (`docker exec api-api-1 node dist/scripts/rhythmGate.js --email <email> --from <switch date>`): founder only, after MS2's deploy (eval plan §2, `unattended.md` rule 3). → open-work, founder.
- **The push** is not done in this run (PD-10). *Owed to the founder.*

## Flagged for close-out

- **`tracker/canon/03-engineering/00-setup-run-deploy.md`** and `tracker/DEPLOY-VPS.md` in root-sot: the `rhythm:gate` script and its `docker exec` line, if they list the API's scripts or the box's commands.
- **`06-eval-plan.md` §3.A** names the script "proposed as" `api/src/scripts/rhythmGate.ts`: it is built there now, with the command above. Its reading of `neither` (part 5 item 1) could say it is a gap question left unanswered.
- No data model, API, glossary or known-issues change.

## Verification

Checklist grades. §1's daily flow, dead session and content packs, all of §2, §4 and §5 don't apply: an API-only, read-only stage with no resolver, client file, string or migration.

| Item | Grade | How |
|---|---|---|
| §1 Ownership | by reading and test | no resolver; every query in `loadGateData` filters by `userId`; the fixture's second user changes no measure |
| §1 The fences | by test and probe | the new write fence matches a planted `prisma.action.update(` and `$executeRaw`, and nothing in `gateReport.ts` or `rhythmGate.ts` (after the fix too) |
| §3 Scope | by reading | four files, inside §5 SR8 and its *Not here*; no write, no resolver |
| §3 Dependencies | by reading | none added |
| §3 Tests | by test | an API integration file on a fixed `T0` = 2026-12-01; nothing reads today's date |
| §3 Lane report item 5 | by reading | answered under *Decided* |
| §3 Probes | by probe | in a throwaway file, not committed: window edges (`from−1`, `from`, `from+27`, `from+28`); 30:00 not paused, a UTC midnight crossing paused, median 1800 of one; a no-times session with its range before `--from` (**failed**: `answered 0`, the review's fix). The compiled script: no arguments → `Date must be YYYY-MM-DD`, exit 1; `--email` with no value → `No user with that email.`, exit 1; after the fix, against the lane's scratch database, the same report the lane pasted |
| §3 A test the review adds | done | "counts the answers of a no-times session whose range starts before the window": against `258fec7` it failed (`"answered": 0` where 1 was expected), then passed |
| §3 Flakes | none | |
| §3 Shared rules | not applicable | no shared helper changed; `days.ts` and `focusPeriods.ts` are only imported |
| §3 Known issues | none | |
| §6 Acceptance | by test | AC-58 |
| §6 State of the build | done | `tracker/canon/04-roadmap/00-state-of-the-build.md` 0.51 in root-sot |
| §7 The live site | owed, founder | the run on the box after MS2's deploy |

**Test counts at the review** (Windows build machine, no e2e slot):

- At land (`258fec7`): `rhythmGate.integration.test.ts` **5 passed** (5).
- After the fix (`1d14f8c`): `rhythmGate.integration.test.ts` **6 passed** (6). `npx tsc --noEmit` in `api/` clean; `npm run build` clean, emits `dist/scripts/rhythmGate.js`.
- No client run (no client change). No full suites (not a milestone; MS2 follows).
- The lane's scratch database was left at `api/prisma/prisma/sr8-scratch.db` (git-ignored; Prisma resolves `file:./prisma/…` from the schema's folder) and was removed at the review.

---

## Changelog

- **0.1 · 2026-11-19** — Written by `verify SR8` (Opus 5.5, forked), from the lane report, the diff, the review's probes and runs, and its fix commit.
