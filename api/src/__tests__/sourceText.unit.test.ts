import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

// Re-review item 6: dayList.ts once held a literal NUL byte (a pasted
// "\u0000"), so git and ripgrep treated the file as binary and hid it from
// search and diff. A fence: no source file under services/rhythm holds one.
describe("rhythm source files are plain text", () => {
  const dir = path.resolve(__dirname, "../services/rhythm");
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".ts"))) {
    it(`${file} holds no NUL byte`, () => {
      expect(readFileSync(path.join(dir, file)).includes(0)).toBe(false);
    });
  }
});
