# AA0: The whole schema, the switch and consent

*The stage record for the AI assistant's AA0: what was built and decided, what is owed, what the canon must catch up on, and how it was verified.*

**Version 0.2 · Status: verified and deployed · 2026-12-11 · Owner: founder** · branch `aa0-schema-switch` from `main` @ `08a8b84` (`main` and `origin/main` hadn't moved at the review, so nothing was merged in) · gate: `GATE OK` · card `tracker/modules/06-ai-assistant/briefs/AA0.md` in root-sot · reviewed by `verify AA0`, Opus, forked, on the Linux machine.

---

## Built

- **Schema** (`api/prisma/schema.prisma`, migration `20261211113437_add_ai_assistant`): six tables under their own `// ─── AI assistant` banner, between session rhythm's `RhythmGap` and the Reflect banner, each `onDelete: Cascade` from `User`, with six back-relations on `User`:
  - `UserFeature` (allowance and switch per account and key, `@@unique([userId, key])`);
  - `AssistantConsent` (one per user: `acceptedAt`, `provider`, `transcriptionProvider?`, `areaListVersion`);
  - `AssistantConversation`, `AssistantTurn`, `AssistantProposal` (the columns of plan §5 AA0, with their indexes; nothing writes them yet);
  - `AssistantUsageDay` (counts only, `@@unique([userId, dayKey])`, no text column and no id column but `userId`).
  The migration only creates tables and indexes: no `ALTER`, no `DROP`, no row touched.
- **Logic**, a new `api/src/services/assistant/`: `config.ts` (provider metadata for `deepseek`, test-data-only, and `mistral`, read from the environment on each call; the transcription provider; `AREA_LIST`, eleven keys, and `AREA_LIST_VERSION` `"1"`), `fence.ts` (`isTestAccount`, `fenceRefusal`, the content-free log line), `features.ts`, `errors.ts` (the four `ApolloError` refusals), `consent.ts` (current values, `diffConsent`, accept per PD-24, withdraw), `state.ts` (`loadAssistantSwitch`: the state and the first off reason), `guards.ts` (PD-5's table of twelve operations and the four class wrappers, each inside `requireAuth`).
- **API:** `assistantState`, `setAssistantOn(on)`, `acceptAssistantConsent(provider, transcriptionProvider, areaListVersion)`, `withdrawAssistantConsent`, in `graphql/resolvers/assistant.ts`; `AssistantState` and `AssistantProvider` in `typeDefs.ts`, before the Reflect banner.
- **Script:** `api/src/scripts/assistantFeature.ts` (`allow|revoke --email --key`, exit 1 on an unknown email or key or a malformed call), `npm run assistant:feature` → `node dist/scripts/assistantFeature.js`.
- **Tests, new:** `assistantSwitch.integration`, `assistantGuards.unit`, `assistantGuards.integration`, `assistantFence.unit`, `assistantSchema.unit`.
- **One review commit,** `1733539`: `ASSISTANT_OFF`'s `TEST_DATA_FENCE` message said "for test accounts only, and this isn't one", which is false for a `.test` account refused because the server is in production. One reason covers both causes, so the message now names neither. The production case in `assistantGuards.integration` now asserts that, and that its log line's reason is `production` (it asserted no log line before). Seen failing first on the unfixed message.

No new dependency. One migration. No `.env` line. No stop file (`api/docker-compose.yml`, `api/.env.example`, the deploy script) changed.

## Decided

The card's *Decided here*:

1. **Branch `aa0-schema-switch`, slot A.** *Accepted.*
2. **`areaListVersion` is a `String`; `AREA_LIST` holds keys, copy in the client.** *Accepted.*
3. **`consentChanges` names the differing values among the three.** *Accepted;* seen over HTTP (`["transcriptionProvider"]`, `["provider"]`).
4. **Accept with no provider refuses `ASSISTANT_OFF`, `NO_PROVIDER`.** *Accepted, widened by the lane* (call 4 below).
5. **Transcription provider from `ASSISTANT_TRANSCRIPTION_PROVIDER`, nothing in `.env.example`.** *Accepted;* `.env.example` is unchanged.
6. **The script's `run(argv, prisma)`, and `npm run assistant:feature`.** *Accepted;* built to `dist/scripts/assistantFeature.js` and run against a database (below).
7. **The cascade test in `assistantSwitch.integration`; `clearDb` only if needed.** *Accepted;* the test database cascades, and the test proves it.
8. **`assistantGuards.unit` asserts no GraphQL field writes allowance.** *Accepted;* it greps for `allowedAt:` writes and for callers of `allowFeature`/`revokeFeature`.

The lane's calls (report part 4):

1. **`NO_PROVIDER` before `CONSENT` in the off reason.** *Accepted.* With no provider, any stored consent differs on `provider`, so PD-5's order would name `CONSENT` and hide the cause. `TEST_DATA_FENCE` stays after `CONSENT`, as PD-5 has it. A departure from the plan's order: flagged for close-out.
2. **`available` and `unavailableReason` speak of the provider only.** *Accepted.*
3. **`on` is `allowed && onAt`, and stays true with out-of-date consent.** *Accepted* (AC-70). The `on` guard still refuses `CONSENT`.
4. **`setAssistantOn(true)` checks availability before consent; accept also refuses `TEST_DATA_FENCE`.** *Accepted.* Consent to a provider that would refuse the account records nothing true either. Seen over HTTP in production with `deepseek`.
5. **`ASSISTANT_CONSENT_CHANGED` carries `extensions.changes`.** *Accepted;* it survives the production formatter (HTTP probe below).
6. **`provider` null when none is usable; `transcriptionProvider` a string; `consentChanges` `[]` with no consent.** *Accepted.*
7. **Provider names trimmed and case-insensitive; a whitespace-only key is empty.** *Accepted;* probed (`" MISTRAL "`, a blank key, `__proto__`, `constructor`, `toString`: the three last give null).
8. **The `.test` check.** *Accepted;* probed with inputs the tests don't hold (below).
9. **The fence logs in the `on` guard only, not in the state query.** *Accepted:* the state is read on every load, and a log line per load would be noise.
10. **`assistantOwner` is `assistantState` under another name.** *Accepted.*
11. **Resolvers in `graphql/resolvers/assistant.ts`, spread and `Object.assign`ed in.** *Accepted;* `assistantGuards.unit` checks every assistant resolver is in the table.
12. **The six tables not added to `clearDb`.** *Accepted* (card row 7).
13. **Migration timestamp `20261211113437`.** *Accepted;* it sorts after `add_session_rhythm`.

The lane report's part 5, answered:

1. **`schema.prisma` is LF.** *Confirmed on Linux:* `git ls-files --eol` gives `i/lf w/lf`, and there's no `.gitattributes` rule for it. `brief-common.md`'s "`schema.prisma` is CRLF" (confirmed at `verify B1`, on Windows) is a Windows working-copy fact from `core.autocrlf`, not the file's. A correction for the founder (*For the main session*).
2. **`prisma format` rewrites about 65 unrelated lines.** *Accepted as a trap;* proposed for `brief-common.md`.
3. **`.tmp/` isn't git-ignored.** *Wrong:* `.gitignore` line 16 is `.tmp/`, and `git check-ignore -v .tmp/<file>` matches it in the worktree. `git check-ignore .tmp` prints nothing only because the directory pattern doesn't match a path that doesn't exist yet.
4. **`makeCtx` builds no `auth`.** *Accepted;* the new tests build their own session and token contexts. Proposed for `brief-common.md`.
5. **The plan's `transcriptionProvider` and `consentChanges` have no type.** *Answered* by calls 6 and card row 3.
6. **PD-5 doesn't cover stale consent with no provider.** *Answered* by call 1.
7. **A read-scoped token on a mutation through the real server.** *Checked by hand over HTTP:* `enforceTokenScope` refuses it with "This API token is read-only…", not `Unauthorized` (AC-7). Not in the suite: importing `index.ts` starts the server.
8. **Accept refuses more widely than the card says.** *Accepted* (call 4).
9. **`makeCtx` and the `reflect` wrapper exist twice.** *Noted;* not this stage's.

## Owed

- **A revoked account keeps its consent and can't withdraw it.** Revoke clears `allowedAt` and `onAt` but leaves `AssistantConsent`, and `withdrawAssistantConsent` is in PD-5's `allowed` class, so it answers `NOT_ALLOWED` (seen over HTTP). The row holds provider names only and nothing is sent anywhere, so it isn't a leak; but a consent the person can't remove is a consent they can't withdraw. The founder chooses: revoke also deletes consent, or withdraw moves to the `state` class. *Owed to later stages,* needed by AA6's card (settings and consent). → open-work.
- **What AA6's dialog must read from the state** (no defect in AA0): with no provider, a stored consent shows `consentOutOfDate: true, consentChanges: ["provider"]` beside `unavailableReason: "NO_PROVIDER"`, so the screen shows unavailable before "what changed"; and accept compares `transcriptionProvider` exactly, so the client sends back the state's `null`, never `""` (an empty string is refused `ASSISTANT_CONSENT_CHANGED`). *Owed to later stages,* needed by AA6's card. → open-work.
- **After the deploy, on the box** (the card's checks): `sudo docker exec api-api-1 npx prisma migrate status` reports `add_ai_assistant` applied, and `sudo docker exec api-api-1 node dist/scripts/assistantFeature.js allow --email nobody@none.test --key assistant` exits 1 with "No user with that email." Then sign in on the live site. *Past the verification ceiling;* founder. → open-work.
- **The migration on the production database.** Applied here to a copy of the main checkout's `dev.db` (three migrations behind; all three applied) and to fresh databases, never to production data. The deploy backs up first. *Past the verification ceiling;* founder, at the deploy. → open-work (same row).

## Flagged for close-out

- **`tracker/canon/02-architecture/01-data-model.md`:** the six assistant tables and the six `User` back-relations.
- **`tracker/decisions/decision-log.md`:** a migration note for `add_ai_assistant` (convention 12): tables and indexes only, nothing altered.
- **`tracker/canon/02-architecture/02-graphql-api.md`:** `assistantState`, `setAssistantOn`, `acceptAssistantConsent`, `withdrawAssistantConsent`; `AssistantState`, `AssistantProvider`; the four refusal codes, with `extensions.reason` on `ASSISTANT_OFF` and `extensions.changes` on `ASSISTANT_CONSENT_CHANGED`; session only, API tokens refused.
- **`07-build-plan.md` §5 AA0 and §6.2** (correction-only, through the founder): the off-reason order puts `NO_PROVIDER` before `CONSENT` (lane call 1); accept refuses `TEST_DATA_FENCE` as well as `NO_PROVIDER` (call 4); §5 AA0's trap "`schema.prisma` is CRLF" holds only for a Windows working copy.
- **`04-roadmap/01-known-issues-and-debt.md`:** nothing fixed, nothing new. The revoke/consent question is owed above, not a known issue until the founder decides.

## Verification

Checklist grades. §1's daily flow and content packs, §2's house rules 2–4, 6, 7, 7d, 7e, word boundaries and 8–10, and all of §4 don't apply: AA0 has no screen, no client code, no list field, no date on the wire and no string for a person.

| Item | Grade | How |
|---|---|---|
| §1 Ownership | by test and probe | every operation sits in `requireAuth`; each reads and writes by `ctx.user.id` only, takes no id argument, and has nothing of another account to reach. No user answers `Unauthorized` (test, and over HTTP) |
| §1 A dead session | by test | "a session whose user was deleted is Unauthorized"; the session-only refusal is `ASSISTANT_SESSION_ONLY`, never the string `requireAuth` throws |
| §1 The fences | by test | `schema.unit`, `reflectFences.unit`, `noticingFences.unit`, `rhythmSchema.unit` pass; `assistantSchema.unit` plants a model after the Reflect banner and sees it caught |
| §3 Scope | by reading | inside §5 AA0 and its *Not here*: no adapter, no `.env.example`, no conversation writes, no client |
| §3 Dependencies | by reading | none new; `ApolloError` is from `apollo-server-express`, already a dependency |
| §3 Tests | by reading and rerun | logic in API integration tests; nothing depends on today's date |
| §3 Lane report item 5 | by reading | answered above, item by item |
| §3 Probes | by probe | below; one finding, fixed in `1733539` |
| §3 A test the review adds | by test | the production fence case, seen failing on the old message: `expected 'The assistant's provider is for test…' not to match /isn't one|not a test account/i` |
| §3 Flakes | — | none |
| §3 Shared rules | by test | no shared rule or helper changed; `errorPolicy.integration` rerun |
| §5 Schema | by reading and test | the migration read; `prisma migrate diff --from-migrations … --to-schema-datamodel … --exit-code` reports no difference (CI's check); `01-data-model.md` and the migration note flagged |
| §6 Acceptance | by test and probe | AC-1, AC-2, AC-5, AC-7, AC-9, AC-21, AC-22 against the tests the lane report names; AC-7, AC-9, AC-21 also over HTTP |
| §6 Type check, i18n | by run | `npx tsc --noEmit` in `api/` clean; no client file changed, so the client checks weren't rerun (CI runs them) |

**Exercised, before reading the diff:**
- The ten targeted files at the lane's head: 10 files, 176 tests passed. `npx tsc --noEmit` clean; `npm run build` emits `dist/scripts/assistantFeature.js`.
- `prisma migrate deploy` onto a copy of the main checkout's `dev.db` (existing rows, three migrations behind): all three applied; `migrate status` up to date.
- The built server, `NODE_ENV=production`, on that copy, port 4099, driven with `curl`: no token → `Unauthorized`; a session not allowed → the state, and `setAssistantOn` → `ASSISTANT_OFF`/`NOT_ALLOWED`; a read token on the query and a write token on a mutation → `ASSISTANT_SESSION_ONLY`; a read token on a mutation → "This API token is read-only…"; the script (allow, case-folded email → 0; unknown email, unknown key, missing email → 1); on without consent → `ASSISTANT_CONSENT_NEEDED`; a wrong provider → `ASSISTANT_CONSENT_CHANGED` with `changes: ["provider"]`; accept → on, consented; a transcription provider added on restart → out of date, `["transcriptionProvider"]`, on refused; `deepseek` in production → `TEST_DATA_FENCE` on both on and accept (the message finding); no provider → `NO_PROVIDER`, off allowed, withdraw works; revoke then withdraw → `NOT_ALLOWED` (owed above). `code` and `reason` survived the production formatter in every reply.
- `isTestAccount` with untested inputs: a Cyrillic `е` in `test`, an ideographic full stop, a zero-width space, `.test..`, `a@x.test@evil.com`, `a@x.test.com`, `a@x.testing` → false; `A@B.Test.`, a tab and newline around the address, `a@evil.com@x.test` (the last `@`'s domain is `.test`) → true.

**Rerun after the review's fix**, at `1733539`: the same ten files (`assistantSwitch.integration`, `assistantGuards.unit`, `assistantGuards.integration`, `assistantFence.unit`, `assistantSchema.unit`, `schema.unit`, `reflectFences.unit`, `noticingFences.unit`, `rhythmSchema.unit`, `errorPolicy.integration`): **10 files, 176 tests passed.** `npx tsc --noEmit` clean. No full suites (the card asks for none).

**Fallbacks accepted:**
- **The image:** this machine has no Docker. Graded by `npm run build` (the Dockerfile's own build step) emitting the script, and the built `dist/` run in production mode. The image itself is checked by the founder's two commands after the deploy.
- **The live site after the deploy:** past the ceiling, the founder's (open-work).

**Deployed** 2026-12-11: `main` fast-forwarded to `7499ace` and pushed. The deploy run backed the database up (`pre-migrate-…-7499ace.db`) and ended `DEPLOYED 7499ace9ab9d8b834e40789964f8eaadf4c29acf`: https://github.com/rishe-eco/tracker/actions/runs/48781398889. The box checks above are still the founder's.
