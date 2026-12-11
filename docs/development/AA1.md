# AA1: The provider layer and the seed

*The stage record for the AI assistant's AA1: what was built and decided, what is owed, what the canon must catch up on, and how it was verified.*

**Version 0.1 · Status: verified, ready to deploy (AA1b) · 2026-12-11 · Owner: founder** · branch `aa1-provider-layer` from `main` @ `5d8fef0` (`main` hadn't moved at the review, and `origin/main` @ `7499ace` is behind it, so nothing was merged in) · gate: `GATE OK` · card `tracker/modules/06-ai-assistant/briefs/AA1.md` in root-sot · reviewed by `verify AA1`, Opus, forked, on the Linux machine.

---

## Built

- **Provider metadata** (`api/src/services/assistant/config.ts`): `fake` joins `deepseek` and `mistral` in `PROVIDERS`, with `keyVar: null` and `devOnly: true`. `configuredProvider(nodeEnv?)` returns null for a `devOnly` provider in production, so the fake there reads as `NO_PROVIDER`.
- **Model pins** (`models.ts`): `deepseek-v4-pro` and `mistral-large-2512`, the second marked provisional (PD-8).
- **The provider layer** (`services/assistant/providers/`):
  - `types.ts`: `ChatProvider.complete({ messages, tools, signal }) → { text, toolCalls, raw: { status } }`, camelCase messages, `AdapterOptions` (`apiKey`, `model`, `baseUrl`, `timeoutMs`);
  - `errors.ts`: `ProviderError` (`code`, `status`), and `providerFailure()`, the one D-9 log line;
  - `openaiShape.ts`: the shared request, parse and fetch, with a 45 s default timeout, the caller's abort passed through, and the error mapping;
  - `deepseek.ts`, `mistral.ts`: thin adapters, each holding its host;
  - `fake.ts`: scripted replies keyed by the last user message (`FAKE_KEYS`: `fake:plain`, `fake:tool`, `fake:malformed`), its own nine-alphanumeric tool-call ids, and its replies run through the shared parser;
  - `index.ts`: `resolveChatProvider(email, nodeEnv?)`, the one place a call's provider is chosen and the fence consulted. Nothing calls it yet (AA3 does).
- **The seed** (`api/src/scripts/seedAssistantTest.ts`, `npm run assistant:seed-test -- --password <password>`): `founder@assistant.test` with two goals, two milestones (one last), two projects (one under a milestone, one under a goal), seven actions over today to today + 6, a note, a completed rhythm session three days back with its rhythm state, a default unshared journal, a shared journal (with `partner@assistant.test` on its access list and no User row for the partner), a closed Reflect entry, a completed Noticing sitting, the loop's Day-1 frame and a completed loop sitting, each with one pass, and `assistant` allowed. `MARKER-REFLECT-7Q2` is in the Reflect story; `MARKER-SHARED-9K4` in the shared journal's title and entry. It refuses production and a missing password before any database call; a second run creates nothing, re-allows and says so.
- **`api/.env.example`:** the assistant block, every line commented out, after the Anthropic block.
- **Tests, new:** `assistantProviderFence.unit`, `assistantProviderConfig.unit`, `assistantProviders.integration`, `mistralLive.integration`, `seedAssistantTest.integration`. **Changed on purpose:** `assistantGuards.unit` (the allowance callers are now the two scripts).
- **Three review commits:**
  - `1eb5364`: the seed wrote a completed `RhythmSession` with no `RhythmState`, so `rhythmStatus` read `first`, as if no session had ever completed, and the first visit's `ensureRhythm` would then set a switch date after the session. It also wrote a completed `LoopSitting` with no `FrameCompletion`, a state the loop's `startSitting` never allows. The seed now writes both, as `finishSession` and `completeFrame` do.
  - `e96dd91`: `.env.example` described `ASSISTANT_DERIVED_WORDING` as deciding whether "a derived wording of the person's own text reaches the provider", which reads as a privacy control. AC-92 makes it decide whether a proposal's title and definition of done carry the model's wording or are left blank. Fixed now because no later stage may touch `.env.example` (each change stops a deploy at exit 2).
  - `c4b7e98`: AC-23 asks for projects; the seed made one. A second, straight under a goal, gives AA2's read tools both project scopes.

No new dependency (PD-9). No schema change. One stop file changed, `api/.env.example`: the push stops at exit 2 (AA1b).

## Decided

The card's *Decided here*:

1. **The fake in production is `NO_PROVIDER`, through `configuredProvider()`.** *Accepted;* probed: `fake` in production gives `NO_PROVIDER` and logs nothing.
2. **`ProviderError` with `code` and `status`, not `ApolloError`.** *Accepted.*
3. **A 45 s adapter timeout; a caller abort passes through.** *Accepted;* probed: the caller's own reason comes back untouched, with no log line, both for an abort mid-request and for a signal already aborted.
4. **The AC-18 fence's scope** (hosts outside `__tests__/` and the adapters; SDK imports in assistant code only). *Accepted;* a real file planted in `services/` with a host, and one in `scripts/assistant*` re-exporting `@mistralai/mistralai`, each failed the fence, then were removed.
5. **A seed re-run creates nothing, re-allows and exits 0.** *Accepted;* run twice through `npm run assistant:seed-test` (below). One consequence, accepted: the seed isn't one transaction, so a run that dies half way leaves an account a re-run won't complete. It is a development script; the remedy is a fresh development database.
6. **No new dependency; the fake HTTP server is `node:http`.** *Accepted;* `package.json` gains one script line only.

The lane's calls (report part 4):

1. **`resolveChatProvider` logs the fence refusal itself.** *Accepted:* AA3 calls it outside the guards that log. Probed: one `assistant_fence_refused` line, reason `production` or `non_test_account`.
2. **`configuredProvider` and the resolver take one optional `nodeEnv`.** *Accepted.* As in AA0's fence, the comparison is exact: `NODE_ENV=Production` isn't production. The box sets the lowercase value.
3. **Tool-call arguments as a JSON string or an object; no id or name is `MALFORMED_TOOL_CALL`.** *Accepted.* An empty string is malformed too (probed). Whether a provider sends `""` for a tool with no parameters is owed to the live check (below).
4. **camelCase messages, converted on the wire.** *Accepted.*
5. **`console.warn` for the failure line; a timeout's status.** *Accepted, with the report corrected:* the report says a timeout reports status null even after headers arrive, but the code reports the status it had. Probed: a server that sends headers and then stalls gives `PROVIDER_TIMEOUT` with status 200; one that never answers gives status null. Either is content-free (D-9).
6. **The fake's keys, and a tool result always answered by text.** *Accepted.*
7. **The partner address only on the access list, with no User row.** *Accepted:* the journal is shared as the app defines it, and no second account is needed until a stage signs in as the partner.
8. **The production refusal checked in `run` and again in `seedAssistantTest`.** *Accepted.*
9. **The `.env.example` wording for the turn limit and derived wording.** *The turn limit accepted* (AC-27); *derived wording changed* (`e96dd91`).

The lane report's part 5, answered:

1. **`assistantGuards.unit` changed although the card said none.** *Accepted:* the seed must allow `assistant` (AC-23 [0.2]), and the assertion now names both scripts. The card's grep missed it; a lesson for the card, in the capture note.
2. **The API has no `~/utils/dateUtils`.** *Confirmed:* it's a client path. The seed uses the API's wire-date helpers, `toDateKey` and `dateKeyToDate` (`services/focusPeriods.ts`) and `addDays` (`services/rhythm/days.ts`), UTC and Gregorian. Proposed for `brief-common.md` (*For the main session*).
3. **`text` beside tool calls.** *Answered:* `""`. A correction-only note for plan §5 AA1, flagged below.
4. **AC-26's skip line comes from a companion test.** *Accepted:* `it.runIf(!apiKey)` prints it; the live test is `describe.skipIf`.
5. **`npm ci --legacy-peer-deps` not exercised.** *Not applicable:* no client change.

## Owed

- **The live adapters** (lane part 6): neither adapter has met its real service; `mistral-large-2512` is provisional and `deepseek-v4-pro` unconfirmed. AA11's first step repins Mistral with the founder's key. Add to it: one live tool call to each provider with a tool that takes no parameters, to see whether it sends `arguments: ""` (here `MALFORMED_TOOL_CALL`) or `"{}"`. *Owed to later stages,* needed by AA11's card. → open-work.
- **AA1b, the deploy:** the push stops at exit 2 (`api/.env.example` changed). The founder adds nothing to the box's `.env`, runs `sudo git pull --ff-only` in `/opt/stacks/tracker`, then **Run workflow**, which must end `DEPLOYED <sha>`; then signs in on the live site. The assistant stays unavailable there (no provider variable). *Past the verification ceiling;* founder. → open-work.

## Flagged for close-out

- **`07-build-plan.md` §5 AA1** (correction-only, through the founder): `text` is `""` when the reply is tool calls only; the fake in production is `NO_PROVIDER`, not the fence (card row 1); the seed's rows now include the rhythm state and the loop's frame.
- **`tracker/canon/03-engineering/00-setup-run-deploy.md`** and the code repo's **`CLAUDE.md`**: the assistant block in `api/.env.example` (`ASSISTANT_PROVIDER`, `fake` for local work and e2e, refused in production), and `npm run assistant:seed-test -- --password <password>` for the `.test` account.
- **`docs/development/AA0.md`** (this repo, not canon): it says `PROVIDERS` holds two entries and that only `assistantFeature.ts` calls `allowFeature`. Both changed here. History, not to be rewritten; noted so the next reader isn't misled.
- **`01-data-model.md`, `02-graphql-api.md`, the decision log:** nothing (no schema, no API).
- **`04-roadmap/01-known-issues-and-debt.md`:** nothing fixed, nothing new.

## Verification

Checklist grades. §1's ownership, daily flow, dead session and content packs, §2's house rules 2–4, 6, 7, 7d, word boundaries and 8–10, and all of §4 and §5 don't apply: AA1 has no resolver, no screen, no client code, no string for a person and no schema change.

| Item | Grade | How |
|---|---|---|
| §1 The fences | by test | `assistantFence.unit`, `assistantSchema.unit`, `noticingFences.unit`, `reflectFences.unit`, `sourceText.unit` pass; the new AC-18 fence seen failing on real planted files |
| §2 7e Wire dates | by reading | no `date-fns-jalali` in the API diff; the seed's dates through the API's UTC helpers (part 5 item 2) |
| §3 Scope | by reading | inside §5 AA1 and its *Not here*: no turn, no caller of the resolver, no schema |
| §3 Dependencies | by reading | none new |
| §3 Tests | by reading and rerun | logic in API tests; the seed tests use a fixed `NOW`; nothing depends on today's date |
| §3 Lane report item 5 | by reading | answered above |
| §3 Probes | by probe | below; two seed findings fixed (`1eb5364`, `c4b7e98`) |
| §3 A test the review adds | by test | "the session and loop rows read as their services read them", seen failing on each half (`expected 'first' not to be 'first'`; with the frame line removed, `expected false to be true`); the projects assertion seen failing (`expected 1 to be greater than or equal to 2`) |
| §3 Flakes | — | none |
| §3 Shared rules | by test | `config.ts`'s `configuredProvider` changed: its callers' files (`assistantSwitch.integration`, `assistantGuards.integration`, `assistantGuards.unit`) rerun green |
| §6 Acceptance | by test and probe | AC-18 (`assistantProviderFence.unit`, and planted files), AC-19 (`assistantProviderConfig.unit`, and the resolver matrix below), AC-23 (`seedAssistantTest.integration`, and the npm script with a sign-in), AC-24 (`assistantProviders.integration`, and the probes), AC-26 (`mistralLive.integration`: 1 passed, 1 skipped, no key) |
| §6 Type check, i18n | by run | `npx tsc --noEmit` in `api/` clean; no client file changed, so the client checks weren't rerun (CI runs them) |

**Exercised, before reading the diff:**
- The lane's ten files at `4a3d611`: 10 files, 193 passed, 1 skipped.
- The adapters against a local `node:http` server, with inputs the tests don't hold: headers then a stalled body → `PROVIDER_TIMEOUT`, status 200; `choices: []` → `PROVIDER_ERROR`; a 401 whose body holds a marker → `PROVIDER_ERROR` 401, and the log line holds neither body nor key; HTML with 200 → `PROVIDER_ERROR` 200; `arguments: ""` → `MALFORMED_TOOL_CALL`; connection refused → `PROVIDER_ERROR`, null; Persian content round-trips unchanged.
- `resolveChatProvider` over the environment: `fake` in production → `NO_PROVIDER`; `" FAKE "` → fake; `deepseek` in production with a key → `TEST_DATA_FENCE` (one log line); `deepseek` for a non-`.test` account → `TEST_DATA_FENCE`; `deepseek` with a blank key → `NO_PROVIDER`; `mistral` in production for any account → Mistral; `toString`, `__proto__` → `NO_PROVIDER`.
- The seed through `npm run assistant:seed-test` on a scratch database (never `dev.db`): no password → exit 1; `NODE_ENV=production` → exit 1; then seeded, exit 0; again, "exists", exit 0. Then the API on that database, port 4199, `ASSISTANT_PROVIDER=fake`, driven with `curl`: sign-in with the given password; both goals, the milestones, both journals (the shared one's access list holds both addresses; `journalEntries` and its search find `MARKER-SHARED-9K4`); today's action; one Reflect past row; one Noticing and one loop sitting; `assistantState` allowed, off, available. `rhythmStatus` read `first` here: the first finding.
- **The built form** (D-18): `tsc` to a scratch `dist/`, then `node dist/scripts/seedAssistantTest.js --password …` seeded a fresh database (exit 0) and refused production (exit 1). After the fix, the API on it read `rhythmStatus` `dueToday` (switch date before the session, next due today), and `feelingsNeedsState` `frameDone: true`, one sitting.

**Rerun after the review's fixes,** at `c4b7e98`: `assistantProviderFence.unit` 6, `assistantProviderConfig.unit` 12, `assistantProviders.integration` 52, `mistralLive.integration` 1 + 1 skipped, `seedAssistantTest.integration` 12, `assistantFence.unit` 29, `assistantGuards.unit` 7, `assistantSchema.unit` 23, `assistantGuards.integration` 32, `assistantSwitch.integration` 20, `noticingFences.unit` 11, `reflectFences.unit` 26, `sourceText.unit` 8, `rhythmGate.integration` 6: **14 files, 245 passed, 1 skipped.** `npx tsc --noEmit` clean. No full suites (the card asks for none).

**Fallbacks accepted:**
- **The seeded rows in their screens** (lane part 6): read through the queries those screens call, over HTTP, not in a browser. AA1 has no screen; the first assistant stage with one signs in as this account.
- **The live providers:** none here; owed to AA11 (above).
- **The live site after the deploy:** past the ceiling, the founder's (AA1b, open-work).

**Deployed** 2026-12-11 (AA1b): `main` fast-forwarded to `74c2860` and pushed; the push run stopped at exit 2 because `api/.env.example` changed (https://github.com/rishe-eco/tracker/actions/runs/48793889943). Nothing was added to the box's `.env`; after the founder's `git pull --ff-only` on the box, **Run workflow** ended `DEPLOYED 74c286014f9ae1d3505f49bba4894ba0d18adf3f`: https://github.com/rishe-eco/tracker/actions/runs/48798935532.
