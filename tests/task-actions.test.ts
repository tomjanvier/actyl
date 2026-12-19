import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

test("task actions validate input, permissions and workspace ownership before writing", async () => {
  let session: { workspaceId: string; role: string; user: { id: string } } | null = {
    workspaceId: "workspace-a",
    role: "ADMIN",
    user: { id: "user-a" },
  };
  let allowed = true;
  let ownsTask = true;
  let writes = 0;
  let reads = 0;
  const assertScope = ({ where }: { where: { workspaceId: string } }) => {
    reads++;
    assert.equal(where.workspaceId, "workspace-a");
  };
  const mutation = async (input: { where: { workspaceId: string } }) => {
    assertScope(input);
    if (!ownsTask) return { count: 0 };
    writes++;
    return { count: 1 };
  };
  const mocks: Record<string, unknown> = {
    "next/cache": { revalidatePath: () => {} },
    zod: { z: (await import("zod")).z },
    "@/lib/auth": { getSession: async () => session },
    "@/lib/constants": { can: () => allowed },
    "@/lib/rate-limit": {},
    "@/lib/supporters": {},
    "@/lib/turnstile": {},
    "@/lib/event-rsvps": { getEventRsvpPage: async () => ({}) },
    "@/lib/db": { db: {
      task: {
        create: async ({ data }: { data: { workspaceId: string; dueDate: Date } }) => {
          assert.equal(data.workspaceId, "workspace-a");
          assert.equal(data.dueDate.toISOString(), "2028-02-29T00:00:00.000Z");
          writes++;
        },
        updateMany: mutation,
        deleteMany: mutation,
      },
      contact: { findFirst: async (input: Parameters<typeof assertScope>[0]) => { assertScope(input); return null; }, findMany: async (input: Parameters<typeof assertScope>[0]) => { assertScope(input); return []; } },
      membership: { findFirst: async (input: Parameters<typeof assertScope>[0]) => { assertScope(input); return null; }, findMany: async (input: Parameters<typeof assertScope>[0]) => { assertScope(input); return []; } },
    } },
  };
  const source = ts.transpileModule(readFileSync("app/actions/mobilization.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  type ActionName = "createTaskAction" | "toggleTaskDoneAction" | "deleteTaskAction" | "getTaskFormOptionsAction";
  const exports = {} as Record<ActionName, (...args: unknown[]) => Promise<{ error?: string }>>;
  vm.runInNewContext(source, {
    exports,
    require: (name: string) => {
      assert.ok(name in mocks, `Unexpected dependency ${name}`);
      return mocks[name];
    },
    Date, FormData,
  });
  const form = (fields: Record<string, string>) => {
    const data = new FormData();
    for (const [key, value] of Object.entries({ title: "Tâche fictive", ...fields })) data.set(key, value);
    return data;
  };

  const invalidForms: Array<Record<string, string>> = [
    { title: "x".repeat(201) }, { notes: "x".repeat(4001) },
    { dueDate: "2027-02-29" }, { dueDate: "invalid" },
    { dueDate: "2028-02-30" }, { dueDate: "2028-02-29T00:00:00Z" },
  ];
  for (const fields of invalidForms) assert.ok((await exports.createTaskAction(undefined, form(fields))).error);
  assert.equal(reads, 0);
  assert.equal(writes, 0);
  assert.ok((await exports.createTaskAction(undefined, form({ contactId: "foreign-contact" }))).error);
  assert.ok((await exports.createTaskAction(undefined, form({ assignedToId: "foreign-user" }))).error);
  await exports.createTaskAction(undefined, form({ dueDate: "2028-02-29" }));
  assert.equal(writes, 1);

  allowed = false;
  assert.ok((await exports.createTaskAction(undefined, form({}))).error);
  await assert.rejects(exports.toggleTaskDoneAction("task-a", true), /Permission/);
  await assert.rejects(exports.deleteTaskAction("task-a"), /Permission/);
  await assert.rejects(exports.getTaskFormOptionsAction(), /Permission/);
  assert.equal(writes, 1);

  allowed = true;
  await exports.getTaskFormOptionsAction();
  await assert.rejects(exports.toggleTaskDoneAction("task-a", "true"), /invalide/);
  ownsTask = false;
  await assert.rejects(exports.toggleTaskDoneAction("foreign-task", true), /introuvable/);
  await assert.rejects(exports.deleteTaskAction("foreign-task"), /introuvable/);
  assert.equal(writes, 1);
  ownsTask = true;
  await exports.toggleTaskDoneAction("task-a", true);
  await exports.deleteTaskAction("task-a");
  assert.equal(writes, 3);

  session = null;
  await assert.rejects(exports.getTaskFormOptionsAction(), /Non authentifié/);
  assert.ok((await exports.createTaskAction(undefined, form({}))).error);
  await assert.rejects(exports.toggleTaskDoneAction("task-a", true), /Non authentifié/);
  await assert.rejects(exports.deleteTaskAction("task-a"), /Non authentifié/);
  assert.equal(writes, 3);
});
