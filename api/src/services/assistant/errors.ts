/** The assistant's refusals (build plan §6.2): `ApolloError`, an English message, `extensions.code`. */
import { ApolloError, UserInputError } from "apollo-server-express";

export type AssistantOffReason = "NOT_ALLOWED" | "NOT_ON" | "CONSENT" | "NO_PROVIDER" | "TEST_DATA_FENCE";

const OFF_MESSAGES: Record<AssistantOffReason, string> = {
  NOT_ALLOWED: "The assistant isn't available for this account.",
  NOT_ON: "The assistant is off.",
  CONSENT: "The assistant needs your consent before it can be used.",
  NO_PROVIDER: "The assistant isn't set up on this server.",
  // One reason for both of the fence's causes (production, or a non-.test account), so it names neither.
  TEST_DATA_FENCE: "The assistant's provider is for test data only, and can't serve this account here.",
};

/** Not "Unauthorized": convention 11 reads that exact string as a dead session. */
export function sessionOnly(): ApolloError {
  return new ApolloError("The assistant is only available in the app, not to API tokens.", "ASSISTANT_SESSION_ONLY");
}

export function assistantOff(reason: AssistantOffReason): ApolloError {
  return new ApolloError(OFF_MESSAGES[reason], "ASSISTANT_OFF", { reason });
}

export function consentNeeded(): ApolloError {
  return new ApolloError("Consent is needed before the assistant can be turned on.", "ASSISTANT_CONSENT_NEEDED");
}

export function consentChanged(changes: string[]): ApolloError {
  return new ApolloError("What the consent covers has changed since it was shown.", "ASSISTANT_CONSENT_CHANGED", {
    changes,
  });
}

/** The daily turn cap (AC-27, AC-72). `liftsOn` is the server's next day, "YYYY-MM-DD". */
export function dailyCap(liftsOn: string): ApolloError {
  return new ApolloError("You've reached today's limit for the assistant. It lifts tomorrow.", "ASSISTANT_DAILY_CAP", { liftsOn });
}

export function replyPending(): ApolloError {
  return new ApolloError("The assistant is still answering the last message.", "ASSISTANT_REPLY_PENDING");
}

export function messageTooLong(limit: number): ApolloError {
  return new ApolloError(`A message can be at most ${limit} characters.`, "ASSISTANT_MESSAGE_TOO_LONG", { limit });
}

export function badDateKey(): ApolloError {
  return new ApolloError("Today's date must be a Gregorian YYYY-MM-DD, within two days of the server's.", "BAD_DATE_KEY");
}

/** An empty message after trimming: no §6.2 code covers it, so the plain input error. */
export function emptyMessage(): UserInputError {
  return new UserInputError("A message can't be empty.");
}
