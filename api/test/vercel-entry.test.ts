import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const rootPackagePath = resolve(dirname(fileURLToPath(import.meta.url)), "../../package.json");

describe("Vercel server entry", () => {
  it("keeps the repo root as an ES module", () => {
    const rootPackage = JSON.parse(readFileSync(rootPackagePath, "utf8")) as { type?: string };
    // @vercel/node compiles server.ts with module NodeNext. Without this field the
    // entry is CommonJS and require() of api/src/app.js crashes the serverless function.
    expect(rootPackage.type).toBe("module");
  });
});
