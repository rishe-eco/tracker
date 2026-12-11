/**
 * An email is an identity, and case doesn't matter (founder's rule, after the AA2
 * verify found two case-twin accounts reading each other's journals): however a
 * person types an address, the same address is the same person.
 */
import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { readFileSync, readdirSync } from "fs";
import path from "path";
import { prisma, clearDb, makeCtx } from "../test/helpers";
import { mutationResolvers } from "../graphql/resolvers/mutations";
import { queryResolvers } from "../graphql/resolvers/query";

const ctx = { prisma };

beforeEach(async () => {
  await clearDb();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("register and login", () => {
  it("stores the address trimmed and lower-cased, however it was typed", async () => {
    const result = await mutationResolvers.register(null, { email: "  Founder@Example.TEST ", password: "pass123" }, ctx);
    expect(result.user.email).toBe("founder@example.test");
    const stored = await prisma.user.findUnique({ where: { id: result.user.id } });
    expect(stored?.email).toBe("founder@example.test");
  });

  it("logs a person in whatever case they type", async () => {
    const { user } = await mutationResolvers.register(null, { email: "founder@example.test", password: "secret" }, ctx);
    const result = await mutationResolvers.login(null, { email: " FOUNDER@example.Test", password: "secret" }, ctx);
    expect(result.user.id).toBe(user.id);
  });

  it("refuses the case-twin of an existing address as a duplicate", async () => {
    await mutationResolvers.register(null, { email: "founder@example.test", password: "a" }, ctx);
    await expect(
      mutationResolvers.register(null, { email: "FOUNDER@Example.test", password: "b" }, ctx)
    ).rejects.toThrow("Email already in use");
    expect(await prisma.user.count()).toBe(1);
  });
});

describe("journal access", () => {
  async function ownerAndPartner() {
    const owner = (await mutationResolvers.register(null, { email: "owner@example.test", password: "x" }, ctx)).user;
    const partner = (await mutationResolvers.register(null, { email: "Partner@Example.test", password: "x" }, ctx)).user;
    await mutationResolvers.updateDiscoverability(null, { discoverableByEmail: true }, makeCtx(partner));
    const journal = await mutationResolvers.createJournal(null, { title: "Shared" }, makeCtx(owner));
    return { owner, partner, journal };
  }

  it("an address added in another case reaches the same person", async () => {
    const { owner, partner, journal } = await ownerAndPartner();
    await mutationResolvers.addJournalAccess(null, { journalId: journal.id, email: "PARTNER@example.TEST" }, makeCtx(owner));
    const theirs = await queryResolvers.journals(null, {}, makeCtx(partner));
    expect(theirs.map((j: any) => j.id)).toContain(journal.id);
  });

  it("an address removed in another case removes the same person", async () => {
    const { owner, partner, journal } = await ownerAndPartner();
    await mutationResolvers.addJournalAccess(null, { journalId: journal.id, email: "partner@example.test" }, makeCtx(owner));
    await mutationResolvers.removeJournalAccess(null, { journalId: journal.id, email: " Partner@EXAMPLE.test" }, makeCtx(owner));
    const theirs = await queryResolvers.journals(null, {}, makeCtx(partner));
    expect(theirs.map((j: any) => j.id)).not.toContain(journal.id);
  });
});

describe("the normalize_user_emails migration", () => {
  const dir = path.resolve(__dirname, "../../prisma/migrations");
  const folder = readdirSync(dir).find((f) => f.endsWith("_normalize_user_emails"));
  const statements = readFileSync(path.join(dir, folder!, "migration.sql"), "utf8")
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("--"))
    .join("\n")
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean);

  async function migrate() {
    for (const sql of statements) await prisma.$executeRawUnsafe(sql);
  }

  it("lower-cases and trims stored addresses, so an account from before the rule logs in in any case", async () => {
    const before = (await mutationResolvers.register(null, { email: "x@example.test", password: "secret" }, ctx)).user;
    // A row as the old `register` wrote it.
    await prisma.user.update({ where: { id: before.id }, data: { email: " Old@Example.TEST" } });
    const journal = await prisma.journal.create({
      data: { title: "Old", accessList: { create: [{ userEmail: " Old@Example.TEST" }, { userEmail: "old@example.test" }, { userEmail: "Else@Example.test" }] } },
    });
    await migrate();
    expect((await prisma.user.findUnique({ where: { id: before.id } }))?.email).toBe("old@example.test");
    const rows = await prisma.journalAccess.findMany({ where: { journalId: journal.id }, orderBy: { id: "asc" } });
    expect(rows.map((r) => r.userEmail)).toEqual(["old@example.test", "else@example.test"]);
    const result = await mutationResolvers.login(null, { email: "OLD@example.test", password: "secret" }, ctx);
    expect(result.user.id).toBe(before.id);
  });

  it("fails on two accounts that become one address, and changes nothing", async () => {
    await prisma.user.createMany({
      data: [
        { email: "Twin@Example.test", password: "x" },
        { email: "twin@example.test", password: "x" },
        { email: "Other@Example.test", password: "x" },
      ],
    });
    const journal = await prisma.journal.create({ data: { title: "Twin's", accessList: { create: [{ userEmail: "Twin@Example.test" }] } } });
    await expect(migrate()).rejects.toThrow(/unique/i);
    const emails = (await prisma.user.findMany({ select: { email: true } })).map((u) => u.email).sort();
    expect(emails).toEqual(["Other@Example.test", "Twin@Example.test", "twin@example.test"]);
    const rows = await prisma.journalAccess.findMany({ where: { journalId: journal.id } });
    expect(rows.map((r) => r.userEmail)).toEqual(["Twin@Example.test"]);
  });
});
