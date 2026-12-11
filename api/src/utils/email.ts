/**
 * An email is an identity, and case doesn't matter: however a person types an
 * address, the same address is the same person. Every email is passed through
 * this before it is written or looked up, so `User.email`'s unique index (which
 * SQLite compares case-sensitively) holds one account per address. The migration
 * `normalize_user_emails` brought the rows written before this rule into line.
 *
 * `toLowerCase`, not `toLocaleLowerCase`: the server's locale must not decide who
 * a person is.
 */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}
