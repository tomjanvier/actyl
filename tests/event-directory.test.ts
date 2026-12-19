import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

function loadModule<T>(path: string, mocks: Record<string, unknown>): T {
  const exports: Record<string, (...args: unknown[]) => Promise<unknown>> = {};
  vm.runInNewContext(ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, { exports, require: (name: string) => {
    assert.ok(name in mocks, `Unexpected dependency ${name}`);
    return mocks[name];
  }, Date });
  return exports as T;
}

test("event directory excludes attendee names for observers and returns full counts beyond its preview", async () => {
  const events = ["event-a", "event-b"].map((id) => ({
    id, workspaceId: "workspace-a", title: id, description: null, location: null,
    startsAt: new Date("2027-01-01T10:00:00Z"), endsAt: null, isPublished: true,
    rsvps: Array.from({ length: 20 }, (_, i) => ({ id: `${id}-${i}`, name: `Private attendee ${i}`, response: "YES" })),
  }));
  type Event = { rsvps: unknown[]; rsvpCount: number; yesCount: number; maybeCount: number };
  const actions = loadModule<{ getEventDirectory: (workspaceId: string, canViewAttendees: boolean) => Promise<Event[]> }>("lib/event-directory.ts", {
    "server-only": {},
    "@/lib/db": { db: {
      event: { findMany: async ({ where, select }: { where: { workspaceId: string }; select: { rsvps: unknown } }) => {
        assert.equal(where.workspaceId, "workspace-a");
        return events.map((e) => ({ ...e, rsvps: select.rsvps ? e.rsvps : undefined }));
      } },
      eventRsvp: { groupBy: async ({ where }: { where: { event: { workspaceId: string } } }) => {
        assert.equal(where.event.workspaceId, "workspace-a");
        return [
          { eventId: "event-a", response: "YES", _count: { _all: 35 } },
          { eventId: "event-a", response: "MAYBE", _count: { _all: 4 } },
          { eventId: "event-a", response: "NO", _count: { _all: 2 } },
        ];
      } },
    } },
  });
  const observer = await actions.getEventDirectory("workspace-a", false) as Event[];
  assert.equal(JSON.stringify(observer).includes("Private attendee"), false);
  assert.equal(observer[0]!.rsvps.length, 0);
  const manager = await actions.getEventDirectory("workspace-a", true) as Event[];
  assert.equal(manager[0]!.rsvps.length, 20);
  assert.equal(manager[0]!.rsvpCount, 41);
  assert.equal(manager[0]!.yesCount, 35);
  assert.equal(manager[0]!.maybeCount, 4);
  assert.equal(manager[1]!.rsvpCount, 0);
});

test("event creation rejects invalid date, duration and text before writing; permissions remain enforced", async () => {
  let signedIn = true;
  let allowed = true;
  const writes: Array<{ workspaceId: string; startsAt: Date; endsAt: Date }> = [];
  const { createEventAction } = loadModule<{ createEventAction: (previous: undefined, data: FormData) => Promise<{ error?: string; ok?: boolean }> }>("app/actions/mobilization.ts", {
    "next/cache": { revalidatePath: () => {} },
    zod: { z: (await import("zod")).z },
    "@/lib/auth": { getSession: async () => signedIn ? { workspaceId: "workspace-a", role: "ADMIN" } : null },
    "@/lib/constants": { can: () => allowed },
    "@/lib/rate-limit": {}, "@/lib/supporters": {}, "@/lib/turnstile": {}, "@/lib/event-rsvps": { getEventRsvpPage: async () => ({}) },
    "@/lib/db": { db: { event: { create: async ({ data }: { data: typeof writes[number] }) => { writes.push(data); } } } },
  });
  const form = (changes: Record<string, string>) => {
    const data = new FormData();
    for (const [k, v] of Object.entries({ title: "Synthetic meeting", startsAt: "2027-01-01T10:00:00Z", durationHours: "2", ...changes })) data.set(k, v);
    return data;
  };
  const invalidForms: Array<Record<string, string>> = [{ durationHours: "NaN" }, { durationHours: "Infinity" }, { durationHours: "1e100" }, { durationHours: "0" }, { startsAt: "invalid" }, { title: "x".repeat(201) }, { description: "x".repeat(4001) }, { location: "x".repeat(201) }];
  for (const changes of invalidForms) {
    assert.ok((await createEventAction(undefined, form(changes)) as { error?: string }).error);
  }
  assert.equal(writes.length, 0);
  allowed = false;
  assert.ok((await createEventAction(undefined, form({})) as { error?: string }).error);
  signedIn = false;
  assert.ok((await createEventAction(undefined, form({})) as { error?: string }).error);
  assert.equal(writes.length, 0);
  signedIn = true; allowed = true;
  assert.equal((await createEventAction(undefined, form({})) as { ok?: boolean }).ok, true);
  assert.equal(writes[0]!.workspaceId, "workspace-a");
  assert.equal(writes[0]!.endsAt.getTime() - writes[0]!.startsAt.getTime(), 2 * 3600_000);
});
