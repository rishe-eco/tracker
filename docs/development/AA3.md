# AA3: The turn, conversations and the usage record

*The stage record for the AI assistant's AA3: what was built and decided, what is owed, what the canon must catch up on, and how it was verified.*

**Version 0.1 · Status: verified, ready to deploy · 2026-12-11 · Owner: founder** · branch `aa3-turn-conversations` from `main` @ `7407e3f` (`main` hadn't moved at the review, so nothing was merged in) · gate: `GATE OK` · card `tracker/modules/06-ai-assistant/briefs/AA3.md` in root-sot · reviewed by `verify AA3`, Opus, forked, on the Linux machine.

---

## Built

- **The usage record** (`api/src/services/assistant/usage.ts`): `serverDayKey(now)` is the process's local calendar day (PD-23), and `liftsOn` is the day after it. `dailyTurnLimit()` reads `ASSISTANT_DAILY_TURN_LIMIT` on every call, defaulting to 100. `isGregorianTodayKey` accepts a real `YYYY-MM-DD` within two days of the server's day. The counts are upserts with `increment` on `@@unique([userId, dayKey])`: `countTurnStarted` (a message counts both `messagesSent` and `turnsStarted`, a Retry only `turnsStarted`) and `countFailedTurn`.
- **The turn** (`turns.ts`):
  - `sendMessage` creates the conversation on the first message (D-14). It stores the trimmed person turn and a pending assistant turn carrying `todayKey`, counts both on today's usage row, and starts `runTurn` with `setImmediate`.
  - `runTurn` resolves the provider through `turnRuntime` (the fence again, by way of `resolveChatProvider`). It calls the provider with a minimal system prompt and the last 40 done turns, offering no tools, with a 30 s call timeout and a 60 s deadline (an abort plus a race). It stores the reply, or a failure with its code and duration. Every write after the request is an `updateMany … where status: "pending"`.
  - `retryTurn` creates a new pending turn for the same person turn and sets `retriedAt` conditionally.
  - `markLostTurns` turns a pending turn older than 90 s into `TURN_LOST` (D-15).
  - `settleTurns()` is the registry tests await.
- **Conversations** (`conversations.ts`): list (newest first by `updatedAt`, the preview being the first person turn cut at 80 code points), read (null id means the latest; retried failures hidden; `pending`), delete one, delete all. These build the wire shapes, which carry no provider, model, duration or tool rounds.
- **Errors** (`errors.ts`): `ASSISTANT_DAILY_CAP` (with `extensions.liftsOn`), `ASSISTANT_REPLY_PENDING`, `ASSISTANT_MESSAGE_TOO_LONG` (with `limit`), `BAD_DATE_KEY`, and `UserInputError` for an empty message.
- **Pins and the provider:** `modelFor(providerKey)` in `models.ts` (AC-20). `resolveChatProvider` takes an optional third argument, `timeoutMs`.
- **The API:** the `AssistantScreen` enum (PD-16's fifteen keys), `AssistantContextInput`, `AssistantTurn`, `AssistantConversation`, `AssistantConversationSummary`, and six operations. `sendAssistantMessage` and `retryAssistantTurn` are in the `on` class. `assistantConversations`, `assistantConversation`, `deleteAssistantConversation` and `deleteAllAssistantConversations` are in the `owner` class. All of it sits in the assistant block, before the Reflect banner.
- **Tests, new:** `assistantTurn.integration` (36), `assistantConversations.integration` (19, now 21), `assistantTurnPieces.unit`, and the helper `api/src/test/assistantTurnHelpers.ts`. One test changed on purpose: `assistantGuards.unit`, now with AA0's four operations plus AA3's six.
- **Two review commits:**
  - `eafddbb` (§3 Probes): **the list read every message the account ever sent.** Prisma's `distinct` sends no `DISTINCT` to SQLite. The query log showed `SELECT … FROM AssistantTurn WHERE userId = ? AND role = ? AND conversationId IN (…) ORDER BY createdAt`, and the engine dropped all but one row per conversation in memory. So each list open read every person turn's text, up to 4,000 characters each. It's now one indexed `findFirst` per conversation (`[conversationId, createdAt]`). The new test failed on the unfixed code (`expected undefined to be 1`: a `findMany` with no `take`).
  - `8c047cc` (§3 Probes): **opening an old conversation moved it to the top.** `TURN_LOST` is marked when someone reads, not when a message is written, yet `failTurn` touched `updatedAt` for it too. So reading an old conversation with a lost turn put it first in the list, and made it the latest that `assistantConversation(null)` opens. Marking a lost turn no longer touches the conversation. The new test failed on the unfixed code (the list came back as `[old, fresh]`).

No new dependency. No schema change, no migration. No stop file (`api/docker-compose.yml` and `api/.env.example` are unchanged), and no new `.env` line, so the push deploys without a manual step. Nothing in the client.

## Decided

The card's *Decided here*:

1. **`serverDayKey` is the local day.** *Accepted.* Tested in two zones by the lane. The container's zone is P0-7's (plan §0, needed by MS3).
2. **"Gregorian" means within 2 days of the server's day.** *Accepted.* Probed: `1405-03-25`, `2026-02-30`, ` 2026-06-15`, `2026-6-15`, a number and null are refused. ±2 days is accepted and ±3 refused. `dateKeyToDate` is UTC midnight, so no DST hour can tip the boundary.
3. **The clock is `Date`, and `turnRuntime` is replaceable.** *Accepted.* The real timer was checked once by probe (below).
4. **A deadline failure records exactly `deadlineMs`.** *Accepted.* Probed with real timers and a 300 ms deadline: `TURN_DEADLINE`, `durationMs` 300, the signal aborted.
5. **`failedTurns` goes on the day the turn was counted, `TURN_LOST` included.** *Accepted.*
6. **The cap reads outside the transaction; the counts use `increment`.** *Accepted,* with lane call 9 below.
7. **4,000 code points; an empty message is a `UserInputError`.** *Accepted.* Probed: 4,000 emoji with surrounding spaces stored as 4,000, 4,001 gives `ASSISTANT_MESSAGE_TOO_LONG`, whitespace only gives `BAD_USER_INPUT`.
8. **Retry's conditions and the order of its refusals.** *Accepted* (lane call 8). Probed: a Retry of a person turn is `Not found`. Two concurrent Retries of one failure give one success and one rejection, and the read shows one reply.
9. **`itemId` only for `goal`, `project` and `action`.** *Accepted;* tested.
10. **`AssistantConversationSummary` has no turns.** *Accepted.* The wire has no turns. The read behind it was the first review fix.

The lane's calls (report part 4):

1. **`runTurn` takes `ctx.prisma`.** *Accepted.* `api/src/index.ts` builds one module-level `PrismaClient` and puts that same client in every context. So `ctx.prisma` is the shared client the plan's trap asks for, not a per-request one. `assistantTurnPieces.unit` holds that `runTurn` takes no context.
2. **The trimmed text is checked and stored.** *Accepted.*
3. **An `itemId` over 64 characters is stored as null.** *Accepted* (D-13). Probed at 64 and 65.
4. **A reply with no text is `PROVIDER_ERROR`, and a tool call is `MALFORMED_TOOL_CALL`.** *Accepted* until AA4 reworks both.
5. **The deadline is a race as well as an abort.** *Accepted;* probed with a provider that never settles.
6. **A reply, a failure and Retry touch `updatedAt`.** *Accepted.* **Changed for `TURN_LOST`** (`8c047cc`): it is marked at read time, so it no longer touches.
7. **A turn's `createdAt` is forced after the conversation's last turn.** *Accepted.* At most a millisecond's shift, and it keeps `createdAt` a total order.
8. **Retry's check order.** *Accepted* (card row 8).
9. **Two truly concurrent sends can pass the cap by one, or both pass the pending check.** *Accepted,* as card row 6 decides. The counts can't lose an increment. The client's own pending state (AA6, AA7a) narrows it further.
10. **Retrying an older failure.** *Accepted,* as the card allows. The new reply lands at the end of the conversation.
11. **`toolRounds` 0 for a failure with a duration, null for `TURN_LOST`.** *Accepted.* A crash inside `runTurn` also stores null (outer catch).
12. **Lost turns are marked only when their conversation is read or sent to.** *Accepted* for AA3, as the plan says. Owed to AA9: its scripts read `failedTurns`, which misses a lost turn nobody opened (Owed).
13. **`AssistantScreen` values are lowercase, equal to `SCREEN_KEYS`.** *Accepted;* tested. Through Apollo, `GOAL` and `../reflect` are refused `BAD_USER_INPUT` before any resolver runs.

The lane report's part 5, answered:

1. **The brief's thirteen rules.** Already a carry-over in `STATE.md`. The fix to `brief-common.md` is the founder's (see the return).
2. **The SDL placement check.** *Accepted:* `assistantTurnPieces.unit` checks the SDL's text.
3. **"Checks AA0's fence again".** *Accepted:* `resolveChatProvider` is the fence's one call site, and `assistantTurn.integration` tests the real fence at run time. Wording for plan §5 AA3 (flagged).
4. **Retry's order against `Not found`.** Answered as card row 8.
5. **"The list never loads turns".** The lane read it as "one text per conversation", but its `distinct` query read every person turn. Fixed (`eafddbb`); now one row per conversation.
6. **A hanging provider hangs `settleTurns()`.** *Confirmed;* this review hit it once in a probe. The helper's `release` is the answer, and it goes in the capture note.

## Owed

- **AA9's scripts and lost turns** (lane call 12): `failedTurns` counts a `TURN_LOST` only once someone reads or sends in its conversation. A script that reads the usage rows undercounts lost turns, unless it marks them first or counts `status: "pending"` rows older than 90 s itself. *Owed to later stages,* needed by AA9's card. → open-work.
- **The live site after AA3's deploy:** the run ends `DEPLOYED <sha>`, then the founder signs in on the live site. No client calls the new operations, so nothing of the assistant shows. *Past the verification ceiling;* founder. → open-work.
- **Concurrent sends against the cap** (report part 6): not tested, and accepted as card row 6 decides. No row.
- **A restart under a pending turn in production** (D-15): simulated by a pending row and a moved clock, as the plan's test says. A real restart is a check for MS3's by-hand list, if the founder wants one. No row.

## Flagged for close-out

- **`02-graphql-api.md`:** six operations (`sendAssistantMessage`, `retryAssistantTurn`, `assistantConversations`, `assistantConversation`, `deleteAssistantConversation`, `deleteAllAssistantConversations`), five types (`AssistantScreen`, `AssistantContextInput`, `AssistantTurn`, `AssistantConversation`, `AssistantConversationSummary`), and the codes with their extensions (`liftsOn`, `limit`).
- **`07-build-plan.md` §6.2** (correction-only, through the founder): an empty message is `BAD_USER_INPUT` (card row 7).
- **`07-build-plan.md` §5 AA3** (correction-only): `runTurn` "checks AA0's fence again" by way of `resolveChatProvider`, not with a separate call. The list's preview reads one person turn per conversation. Retry's refusal order is card row 8. A lost mark doesn't move the conversation in the list.
- **`03-engineering/01-testing.md`** (a line, if close-out agrees): Prisma's `distinct` on SQLite is done in the engine, not in SQL, so it doesn't bound what is read.
- **`01-data-model.md`, the decision log:** nothing (no schema change).
- **`providers/index.ts`'s header** says only AA3's turn calls it, which is now true. Nothing to change.

## Verification

Checklist grades. These don't apply, because AA3 has no screen, no client code, no string for a person and no schema change: §1's daily flow, dead session and content packs; §2's house rules 2–4, 6, 7, 7d, word boundaries and 8–10; and all of §4 and §5.

| Item | Grade | How |
|---|---|---|
| §1 Ownership | by test and reading | every read and write goes through `ensureOwned` or filters by `userId`; another person's conversation or turn is `Not found` (tested for list, read, delete, send and Retry) |
| §1 The fences | by test | `noticingFences.unit`, `reflectFences.unit`, `rhythmSchema.unit`, `schema.unit`, `errorPolicy.integration`: 5 files, 65 passed; `assistantFence`, `assistantProviderFence` and `assistantSightFence` pass in the assistant run |
| §2 7e Wire dates | by reading | no `date-fns-jalali`; `addDays` and `isValidDateKey` from `rhythm/days`, `dateKeyToDate` (UTC); `serverDayKey` local, by decision |
| §3 Scope | by reading | `services/assistant/`, the assistant resolvers and SDL block, tests; no tools, no prompt, no client, no `.env.example` |
| §3 Dependencies | by reading | none new |
| §3 Tests | by reading and rerun | logic in API integration tests; the clock faked (`NOON`, 2026-06-15); nothing sleeps; every turn-starting test awaits `settleTurns()` |
| §3 Lane report item 5 | by reading | answered above |
| §3 Probes | by probe | below; two findings fixed |
| §3 A test the review adds | by test | two, each seen failing on the unfixed code (above) |
| §3 Flakes | — | none |
| §3 Shared rules | by rerun | `resolveChatProvider`'s new argument: `assistantProviderConfig.unit`, `assistantProviders.integration`, `assistantProviderFence.unit` pass; `turns.ts` changed: `assistantTurnPieces.unit`'s text fences pass |
| §3 Known issues | — | none fixed, none found |
| §6 Acceptance | by test | AC-20, AC-25, AC-27, AC-54, AC-58, AC-72, and the API halves of AC-55, AC-56, AC-74, AC-76 and AC-85, each with the plan's named test in `assistantTurn.integration` or `assistantConversations.integration` |
| §6 Type check, i18n | by run | `npx tsc --noEmit` in `api/` clean; no client file changed |

**Exercised, before reading the diff:**
- The lane's files at `90d4491`: `assistantTurn.integration`, `assistantConversations.integration`, `assistantTurnPieces.unit`, `assistantGuards.unit`: 4 files, 87 passed. `tsc` clean.
- The date rule, `contextJsonFor`, the code-point limit, a conversation deleted mid-turn (nothing throws; the usage row keeps `turnsStarted` 1 and `failedTurns` 0, because the turn is gone), and Retry's edges: by scratch tests, removed after.
- **Through Apollo** (report part 6 made no real GraphQL request): the app's `typeDefs` and `resolvers` in an `ApolloServer`, with `executeOperation`.
  - Send returned `pending: true` with `person:done, assistant:pending`.
  - Screens `../reflect` and `GOAL` were refused `BAD_USER_INPUT`.
  - Asking for `turns { provider }` was refused `GRAPHQL_VALIDATION_FAILED`.
  - A Jalali key was refused `BAD_DATE_KEY`.
  - At a limit of 1, the cap came back `ASSISTANT_DAILY_CAP` with `extensions.liftsOn` `2026-12-12`.
  - The list and the latest read back the reply, and delete all left `assistantConversation` null.
  - `errorPolicy`'s production `formatError` drops only `extensions.exception`, so `liftsOn` and `limit` reach a client.
- **The real deadline timer** (report part 6): with real timers and `deadlineMs` 300, a provider that never settles was cut at 392 ms of wall time. It stored `TURN_DEADLINE` with `durationMs` 300 and saw its signal abort. A quick reply afterwards cleared the timer.
- **The SQL behind the list:** Prisma's query log, which found the first fix.

**Rerun after the review's fixes** (`8c047cc`):
- Every `assistant*` file (`assistantConversations.integration`, `assistantFence.unit`, `assistantGuards.integration`, `assistantGuards.unit`, `assistantProviderConfig.unit`, `assistantProviderFence.unit`, `assistantProviders.integration`, `assistantSchema.unit`, `assistantSight.integration`, `assistantSightFence.unit`, `assistantSightPass.unit`, `assistantSwitch.integration`, `assistantTurn.integration`, `assistantTurnPieces.unit`): **14 files, 309 passed.**
- The SDL and schema text fences: **5 files, 65 passed** (above).
- `npx tsc --noEmit` in `api/`: clean.
- No full suites: the card asks for none.

**Fallbacks accepted:**
- **The container's time zone:** P0-7, the founder's, needed by MS3 (plan §0).
- **A real provider:** owed to AA11 (open-work, AA1's row).
- **The live site after the deploy:** past the ceiling, the founder's (open-work).
