/**
 * The assistant's four guard classes (build plan PD-5), in one table that the
 * AC-5 walk test reads, and the wrappers that apply them. Every wrapper sits
 * inside `requireAuth`, so a caller with no user still gets `Unauthorized`
 * (convention 11) and nothing else does.
 *
 *  - state: session only. `assistantState` answers an account that isn't allowed.
 *  - allowed: session and allowed. The toggle, consent and withdraw work while off.
 *  - owner: session only (AC-58, AC-85): a person's own conversations, always.
 *  - on: session, allowed, on, consent current, provider available.
 */
import { requireAuth } from "../../graphql/auth";
import { assistantOff, sessionOnly } from "./errors";
import { logFenceRefusal } from "./fence";
import { loadAssistantSwitch } from "./state";

export type GuardClass = "state" | "allowed" | "owner" | "on";

/** Every assistant operation, by name. `POST /assistant/transcribe` is the REST route (AA12b). */
export const ASSISTANT_GUARDS: Record<string, GuardClass> = {
  assistantState: "state",
  setAssistantOn: "allowed",
  acceptAssistantConsent: "allowed",
  withdrawAssistantConsent: "allowed",
  assistantConversations: "owner",
  assistantConversation: "owner",
  deleteAssistantConversation: "owner",
  deleteAllAssistantConversations: "owner",
  sendAssistantMessage: "on",
  retryAssistantTurn: "on",
  decideAssistantProposal: "on",
  "POST /assistant/transcribe": "on",
};

type Resolver<TArgs> = (parent: any, args: TArgs, ctx: any) => any;

/** An API token, any scope, is refused (AC-7), with a message that isn't "Unauthorized". */
function requireSession(ctx: any) {
  if (ctx.auth?.kind !== "session") throw sessionOnly();
}

export const assistantState = <TArgs,>(resolver: Resolver<TArgs>) =>
  requireAuth<TArgs>((parent, args, ctx) => {
    requireSession(ctx);
    return resolver(parent, args, ctx);
  });

export const assistantOwner = assistantState;

export const assistantAllowed = <TArgs,>(resolver: Resolver<TArgs>) =>
  requireAuth<TArgs>(async (parent, args, ctx) => {
    requireSession(ctx);
    const { state } = await loadAssistantSwitch(ctx.prisma, ctx.user.id);
    if (!state.allowed) throw assistantOff("NOT_ALLOWED");
    return resolver(parent, args, ctx);
  });

export const assistantOn = <TArgs,>(resolver: Resolver<TArgs>) =>
  requireAuth<TArgs>(async (parent, args, ctx) => {
    requireSession(ctx);
    const { offReason, fence } = await loadAssistantSwitch(ctx.prisma, ctx.user.id);
    if (offReason) {
      if (offReason === "TEST_DATA_FENCE" && fence) logFenceRefusal(fence.provider, fence.reason);
      throw assistantOff(offReason);
    }
    return resolver(parent, args, ctx);
  });

/** The wrapper for a class: `guard("on")(resolver)`. */
export function guard(cls: GuardClass): <TArgs>(resolver: Resolver<TArgs>) => Resolver<TArgs> {
  return { state: assistantState, allowed: assistantAllowed, owner: assistantOwner, on: assistantOn }[cls];
}
