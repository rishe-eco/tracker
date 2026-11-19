# SR1: Crossing out, everywhere

*The stage record for session rhythm's SR1: what was built and decided, what is owed, what the canon must catch up on, and how it was verified.*

**Version 0.1 · Status: verified; on local `main`, not pushed · 2026-11-19 · Owner: founder** · branch `sr1-crossing` from `main` @ `53cd2ec` (`main` hadn't moved at the review, so nothing was merged in) · gate: `GATE OK` · card `tracker/modules/05-session-rhythm/briefs/SR1.md` in root-sot · reviewed by `verify SR1`, Opus, run unattended by `lifecycle/bin/drive` (`unattended.md`).

---

## Built

- **Server**, the crossing rule in `api/src/services/rhythm/`:
  - `crossing.ts` (new) — `setCrossed(actionId, todayKey, crossed)`: refuses a `justToKnow` or fated action (PD-19) and a stranger's/missing one as `Not found` (convention 1); **cross** freezes `firstDueKey` and moves the action to today when it isn't already there (past, future or undated), writing a `DayRecord` with `crossedAt`/`crossMoved`/`movedFromKey` (null = had no date); **uncross** clears `crossedAt`, restores the day (or no date) a move came from when the record is still today's (AC-18), and deletes the record when it holds no look-back answer; it never touches `done` (§6 "The `done` invariant"). All of it reads and writes through SR0's `plannedDayKey`/`plannedDayData`/`freezeFirstDue`, never `tbd`/`forDate`/`firstDueKey` directly. `attachCrossedPending` batches `crossedPending` over a set of actions in one query (AC-75), the shape `tags` uses.
  - Resolvers: `setCrossed(id, todayKey, crossed): CrossResult { action, moved }` wired; `toggleAction` removed from the resolver, the SDL (`typeDefs.ts`) and `query.ts`/`typeResolvers.ts`; `Action.crossedPending` reads a batched value when a list query set it, else one row (`action(id)`); `projects`/`project`/`FocusPeriod.projects` batch `attachCrossedPending` once each (no N+1).
- **Client**, the control everywhere `ActionPreview`/`FocusCard` render and the shared save helpers:
  - `components/rhythm/CrossOutControl.tsx` (new) — the `size-4` square in the checkbox's slot (W26): `aria-pressed`, labelled by the row's title, `stopPropagation` so a link row never navigates (AC-21), a `::before` 44×44 px hit area with a built-in trailing margin (PD-16); and `CrossedTitle`, the animated strike-through that simply appears under reduced motion (AC-22).
  - `components/rhythm/NotSavedLine.tsx` (new) and `utils/useRetryableSave.ts` (new) — the amber "Not saved." + **Try again** line (W29, never red) and the hook that treats `useApi().call()`'s null (D-5) as a failure, for every later stage's own save.
  - `ActionPreview`, `FocusCard`, `FocusProjectCard`, `FocusPage`, `UndoToast`, `ProjectPreview`, `focusLogic.ts`, `queries.ts` — every `toggleAction` caller moved to `setCrossed` (AC-17); a crossed row stays in place (W13); a moving crossing shows "Moved to today and crossed out" (W14, a 4000 ms info line); Focus's undo toast reads "Crossed out: <title>", **Undo** uncrosses (D-12); "Moves at your next session" sits muted under the progress on Focus and the project page (W31). `TodayActionRow.tsx` deleted (see *Decided*).
  - `locales/en|fa/common.json` — `focus.completed` → `focus.crossedOut`; `rhythm.notSaved.*` and `rhythm.crossOut.*` added in both languages, informal Persian register.
- **Review commit** (the reviewer's to fix): `crossing.ts`'s cross upsert no longer erases a record's `crossMoved`/`movedFromKey` on a repeat cross of an action already on today (`moved=false`), which had broken the later uncross's restore (AC-18); a regression test in `crossing.integration.test.ts` was seen to fail first. See *Verification*.

No new dependency. No migration (SR1 exposes SR0's columns; it adds none). No `.env` change. No deploy (PD-10).

## Decided

The card's *Decided here*:

1. **New-file homes** — `useRetryableSave` in `client/app/utils/` beside `useSubmitGuard`; `NotSavedLine`/`CrossOutControl` under `client/app/components/rhythm/`. *Accepted;* colocation matches the repo, there is no central hooks dir, and the homes read clearly beside their siblings.
2. **`CrossResult` is `{ action: Action!, moved: Boolean! }`**, `moved` non-null. *Accepted;* `moved` means "did this call change the planned day" (not "is the action away from where it started"), matching SR0's non-null `orderDay` and driving W14's toast only on a real move.
3. **`crossedPending` batched in the Focus and project queries, not resolved per row.** *Accepted;* it is SR0's batching pattern, avoids an N+1, and the one-row fallback in `typeResolvers.ts` keeps a lone `action(id)` correct.

The lane's own calls (report part 4):

1. **`canCross` (hide the control on a fated/`justToKnow` row) is a plain boolean in `ActionPreview`, not a shared helper.** *Accepted;* it is one line used once per render branch, and `focusLogic.ts` already filters the Focus surfaces its own way — a third shared spelling would be premature. The server refuses both regardless (PD-19), so the boolean only governs what the row offers.
2. **`onCrossedChange` added to `ActionPreview`'s props.** *Accepted;* `ProjectPreview` keeps its own copy of each action (for the accordion, the muted line and the progress bar) and does not refetch per child change, so it needs to hear a crossing land — the same shape `onToggle`/`onDelete` already use.
3. **The "Moved to today and crossed out" line times out at 4000 ms, a local timer distinct from `UndoToast`'s `UNDO_MS` (5000 ms).** *Accepted;* it is informational, not an undo window, so borrowing the undo constant would conflate two meanings.
4. **`NotSavedLine` is `role="alert"`.** *Accepted;* `alert` is the standard assertive live-region role for "something just failed," and the card fixed the text and amber styling but not the role.
5. **The `showTodayOptions` branch of `ActionPreview` (Today's rows) also got `CrossOutControl`, and `TodayActionRow.tsx` was deleted** — both outside SR1's named scope ("Not here: Today's rows (SR2)"), inherited from the interrupted prior lane. *Accepted, with a flag to SR2 (below and `calls.md`).* Read against the code: `TodayActionRow.tsx` had no caller (`TodayPage.tsx` renders through `ActionPreview` with `showTodayOptions`) and no test, and is already on SR2's own delete list (plan §5 SR2 *Logic*) — reverting it would only restore a file importing the now-gone `TOGGLE_ACTION` and break `tsc`. The `showTodayOptions` branch shares `handleToggle`/the control JSX with the plain branch, so removing `toggleAction` "everywhere" (AC-17) necessarily touched it; it is very likely throwaway scaffolding SR2's distinct `TodayRow` replaces. No new Today row, fold, grouping or copy was added. **SR2 must check whether `showTodayOptions` survives its rebuild** — if `TodayRow` replaces it, this branch and its `canCross`/`crossed` plumbing become dead code the same way `TodayActionRow` just did.

The lane report's part 5, answered:

1. **The plan's cited stale test line (`actions.integration.test.ts:123-131`) was already corrected on the card** to `:137-149`/`:216-227`. Confirmed against the code; nothing to add.
2. **`TodayActionRow.tsx` deletion** and **the `showTodayOptions` control** — see lane call 5 above.
3. **`moved`'s truth on a no-op cross** (report part 4 item 4) — read as "this call changed the planned day," so a repeat cross returns `moved: false`; see *Verification* for the related provenance fix.

## Owed

- **Today's query gap** (report part 5 item 3): `GET_TODAY_ACTIONS` doesn't select `crossedPending`/`reviewSetting`, so **on Today** a `justToKnow` control isn't hidden (AC-20) and a crossed control reads unfilled after a reload (AC-75). SR1 left Today's query alone as the card asked; SR2 adds the two fields, or retires the `showTodayOptions` path entirely. *Owed to later stages,* needed by SR2's card/verify. → open-work.
- **The 180 px reflow and a both-languages/light-scheme hand pass of the new control** weren't driven: the card scoped e2e to four tests at 360 px (one `fa`), and `crossing.spec.ts` runs there and confirms RTL, but not at 180 px. Add the 180 px width to the spec when Today reuses the control. *Owed to later stages,* needed by SR2's UI verify (the control is reused on Today) or MS1. → open-work.
- **The push of SR1** is not done in this run (PD-10: nothing is pushed until MS2). *Owed to the founder.*

## Flagged for close-out

- **`tracker/canon/02-architecture/02-graphql-api.md`:** the new mutation `setCrossed(id, todayKey, crossed): CrossResult { action, moved }`; the new `Action.crossedPending` (batched) and `Action.reviewSetting` fields now exposed; the `ReviewSetting` enum and `CrossResult` type now on the SDL (SR0 declared the enum in Prisma but deferred it from GraphQL); and that **`toggleAction` is removed** from the SDL, resolver and client.
- **`tracker/canon/02-architecture/03-frontend.md`:** the shared `CrossOutControl`/`CrossedTitle`, `NotSavedLine` and `useRetryableSave`, and the cross-out-replaces-checkbox pattern across `ActionPreview`/`FocusCard`/`FocusProjectCard`/`ProjectPreview`.
- **`tracker/canon/04-roadmap/01-known-issues-and-debt.md`:** nothing to add — the one defect found (the repeat-cross provenance erase) was fixed in this stage, not carried.

## Verification

Checklist grades. §1's content-pack and fence items, §2's 2 (no new list field over GraphQL — `crossedPending` is a scalar, `reviewSetting` an existing enum), 7d/7e and word-boundary, §4's both-calendars, and §5 (schema) don't apply: SR1 adds no migration, no list field, no new date surface, and touches no content pack or fence file.

| Item | Grade | How |
|---|---|---|
| §1 Ownership | by reading | `setCrossed` runs `ensureOwned` (a stranger's/missing action → `Not found`, never "not yours"); `attachCrossedPending` and the batched queries read only the user's own projects/actions; all resolvers `requireAuth` |
| §1 The daily flow | by reading and test | `todayPreDayAfterDay.ts`/`actionGathering.ts` are untouched by the diff; `actions.integration` (16) and the gathering/focus reruns pass |
| §1 A dead session | by reading | `authSession.ts`/`root.tsx` untouched; crossing adds no auth path |
| §1 The fences | by reading | the diff touches no content pack or fence file; the new table rows are SR0's |
| §2 3–4 Validation | by reading | `assertDateKey(todayKey)` validates the key before any read; scope/estimate rules unchanged |
| §2 6 Network | by reading | `SET_CROSSED` goes through `useApi().call` and `queries.ts`; no new network path |
| §2 7 Strings | by test | `i18n:check-missing` "All translations look good!", `i18n:check-hardcoded` "No hardcoded UI strings found."; `rhythm.crossOut.*`/`rhythm.notSaved.*` and `focus.crossedOut` in both `en` and `fa`, informal Persian; the `fa` e2e confirms the control renders RTL |
| §2 7e Dates | by reading | `ActionPreview` reads dates through `useAppDate`'s `fmt`; the wire key is `toLocalDateString`; no `date-fns-jalali` on the wire |
| §3 Scope | by reading | in scope but for the two inherited Today items (lane call 5), accepted with an SR2 flag and an open-work row |
| §3 Dependencies | by reading | none added |
| §3 Tests | by test | logic in `crossing.integration`; thin component mocks; nothing depends on today's date (keys passed explicitly); all rerun green |
| §3 Lane report item 5 | by reading | answered above |
| §3 Probes | by probe | probed the repeat-cross path the tests didn't hold → found the provenance-erase defect (below) |
| §3 A test the review adds | by test | the repeat-cross regression test in `crossing.integration` was run against the unfixed code and seen to fail (`crossMoved` false, the uncross didn't restore), then passed with the fix |
| §3 Flakes | one, not reproduced | the lane's one transient `crossing.spec.ts` failure (an Actions-list uncross not restoring on a cold first run) — the review reran the whole spec cold once (4 passed, the previously-failing test in 1.8 s), on top of the lane's isolated / ×3 `--repeat-each` / second-full-run reruns, all green. Recorded as a cold-boot flake and named in the push question |
| §3 Shared rules | by test | the `crossing.ts` fix reran `crossing`+`actions`; `typeDefs.ts` → `schema`/`rhythmSchema`; `query.ts`/`typeResolvers.ts` → `focusPeriods`/`projects`; `focusLogic.ts` → `focusLogic.test` |
| §3 Known issues | none struck | the defect found was fixed here, not carried |
| §4 Driven in a browser | by e2e | `crossing.spec.ts` 4 passed (slot A, `msedge`): Focus, the actions list and the project page at 360 px, one `fa` RTL walk. Light scheme only (checklist 0.3) |
| §4 Reflow 180 px | owed | the card scoped e2e to 360 px; 180 px not driven → open-work (needed when Today reuses the control, SR2) |
| §4 States | by test | the error state (`NotSavedLine`) and the saving state are covered by the component and Focus tests; a control has no empty/loading state of its own |
| §4 Labels and keyboard | by test and reading | `CrossOutControl` is a labelled `<button aria-pressed>`, keyboard-reachable, focus visible; the component test checks the label and that a link row doesn't navigate |
| §6 typecheck, i18n, affected tests | by test | `npx tsc --noEmit` clean in `api/` and `client/`; both i18n checks green; the affected API, client and e2e files green (below) |
| §6 acceptance | by test and probe | AC-17 (`toggleAction` gone from SDL/resolver/queries — grep; `ToolsPage`'s local selection helper left, as the trap says), AC-18 (`crossing.integration` restores + the new repeat-cross regression test), AC-19 (move-to-today + first-due frozen, `crossing.integration`), AC-20 (control hidden on fated/`justToKnow`, `ActionPreview` + server refusal; **Today gap owed**), AC-21 (no nav in a link row, component + e2e), AC-22 (reduced motion, component), AC-55, AC-75 (`crossedPending` batched, `crossing.integration` + e2e) |
| §7 the live site after a deploy | owed | founder, after the MS2 push |

**Tests at the review** (Windows build machine, `sr1-crossing`):

- `api`, targeted, one `vitest run` each (`fileParallelism: false`): `crossing.integration` **18 passed** (17 lane + 1 review regression), `actions.integration` **16**; shared-rule reruns `schema.unit`+`rhythmSchema.unit` **19**, `focusPeriods.integration`+`focusPeriods.unit`+`projects.integration` **70** (including the fix rerun, 51 at land). `npx tsc --noEmit` in `api/`: clean.
- `client`: `CrossOutControl.test`, `ActionPreview.test`, `FocusPage.test`, `staleBuild.test`, `focusLogic.test` — **64 passed**. `npx tsc --noEmit` in `client/`: clean. Both i18n checks pass.
- `e2e`: `crossing.spec.ts`, slot A (`E2E_API_PORT=4010 E2E_WEB_PORT=5183`, `msedge`), cold run — **4 passed** (~53 s with webServer boot).
- No full suite: SR1 isn't a milestone.

**The review's fix** (the reviewer's to fix, `crossing.ts`): a cross of an action already planned on today (`moved=false`) upserted its `DayRecord` with `crossMoved: false, movedFromKey: null` in the `update` branch, erasing the provenance an earlier move today had recorded. Reachable by two rapid clicks that share one stale `crossed=false` closure (both issue a cross), or a crafted call; the matching uncross could then not restore the original day (AC-18). The `update` branch now writes `crossMoved`/`movedFromKey` only on a real move and otherwise refreshes `crossedAt` alone. A regression test (`a repeat cross of an already-moved action keeps its provenance…`) was seen to fail on the unfixed code first, then pass. The lane's e2e cold-boot flake (part 6) is a plausible second symptom of near-simultaneous crossing mutations but was not reproduced; left as a flake, named in the push question.

**Landing and deploy:** `main` was brought to SR1 by a plain fast-forward in the local checkout (no "SR1 merge commit" to push — PD-10 holds every push until MS2, unlike SR0's `--no-ff` first-push commit; `calls.md` row 34). Nothing is pushed: PD-10 holds the first push (SR0's merge commit alone) and the deploy for the founder, and nothing after SR0 reaches production until MS2. The push, its run, and the production checks are the founder's, after their word.
