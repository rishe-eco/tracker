-- An email is an identity, and case doesn't matter: every stored address becomes trimmed lower
-- case, as `normalizeEmail` (src/utils/email.ts) writes them from now on. No schema change.
--
-- SQLite's lower() folds ASCII only, and trim() is given the whitespace JS's trim() would most
-- plausibly meet in an email (space, tab, LF, CR). A non-ASCII capital is left as it is.

-- 1. Accounts, first and alone. If two accounts become the same address, the unique index on
--    "User"."email" aborts this statement, nothing in it is applied, and the migration fails
--    before any other table is touched. Nothing is merged and nothing is deleted: a person
--    resolves the case-twins by hand, marks this migration rolled back
--    (`prisma migrate resolve --rolled-back`), and deploys again.
UPDATE "User"
SET "email" = lower(trim("email", ' ' || char(9) || char(10) || char(13)))
WHERE "email" <> lower(trim("email", ' ' || char(9) || char(10) || char(13)));

-- 2. Journal access rows. Two rows on one journal that normalise to the same address give the
--    same person the same access twice, and would break the (journalId, userEmail) unique index;
--    the earliest row is kept. With step 1 passed, no two accounts share a normalised address,
--    so this never joins two people.
DELETE FROM "JournalAccess"
WHERE EXISTS (
  SELECT 1 FROM "JournalAccess" AS "kept"
  WHERE "kept"."journalId" = "JournalAccess"."journalId"
    AND "kept"."id" < "JournalAccess"."id"
    AND lower(trim("kept"."userEmail", ' ' || char(9) || char(10) || char(13)))
      = lower(trim("JournalAccess"."userEmail", ' ' || char(9) || char(10) || char(13)))
);

UPDATE "JournalAccess"
SET "userEmail" = lower(trim("userEmail", ' ' || char(9) || char(10) || char(13)))
WHERE "userEmail" <> lower(trim("userEmail", ' ' || char(9) || char(10) || char(13)));
