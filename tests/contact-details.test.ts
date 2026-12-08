import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { Prisma } from "../generated/prisma/client";

function load(path: string, mocks: Record<string, unknown>, globals = {}) {
  const exports: Record<string, (...args: never[]) => unknown> = {};
  vm.runInNewContext(ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, { exports, require: (name: string) => {
    assert.ok(name in mocks, `Unexpected dependency ${name}`);
    return mocks[name];
  }, Date, ...globals });
  return exports;
}

test("contact snapshot uses one bound query, normalizes UTC and omits ordering-only fields", async () => {
  let reads = 0;
  let found = true;
  const malicious = "' OR 1=1 --";
  const loaded = load("lib/contact-details-data.ts", {
    "server-only": {},
    "@/generated/prisma/client": { Prisma },
    "@/lib/db": { db: { $queryRaw: async (query: { text: string; values: unknown[] }) => {
      reads++;
      assert.ok(!query.text.includes(malicious));
      assert.deepEqual(query.values, ["user-a", "user-a", malicious, "workspace-a"]);
      return found ? [{ contact: { updatedAt: "2026-01-01T12:00:00" },
        myNotes: [{ createdAt: "2026-01-01T12:00:00" }], orgNotes: [],
        fields: [{ id: "f", label: "L", name: "n", type: "TEXT", options: null, position: 1 }],
      }] : [];
    } } },
  });
  const get = loaded.getContactDetailsData as unknown as (...args: string[]) => Promise<{
    contact: { updatedAt: string }; myNotes: { createdAt: string }[]; fields: Record<string, unknown>[];
  } | null>;
  const data = await get("workspace-a", "user-a", malicious);
  assert.equal(reads, 1);
  assert.equal(data?.contact.updatedAt, "2026-01-01T12:00:00.000Z");
  assert.equal(data?.myNotes[0]?.createdAt, "2026-01-01T12:00:00.000Z");
  assert.equal(data?.fields[0]?.position, undefined);
  found = false;
  assert.equal(await get("workspace-a", "user-a", malicious), null);
});

test("stage timing logs only fixed stage, duration and outcome on success and failure", async () => {
  const entries: string[] = [];
  const loaded = load("lib/contact-performance.ts", { "server-only": {} }, {
    performance: { now: () => 10 }, console: { info: (entry: string) => entries.push(entry) },
  });
  const measure = loaded.measureContactStage as unknown as <T>(stage: string, run: () => Promise<T>) => Promise<T>;
  assert.equal(await measure("details", async () => "secret value"), "secret value");
  await assert.rejects(measure("session", async () => { throw new Error("secret error"); }));
  assert.equal(entries.length, 2);
  assert.ok(entries.every((entry) => !entry.includes("secret")));
  assert.deepEqual(entries.map((entry) => JSON.parse(entry).ok), [true, false]);
});
