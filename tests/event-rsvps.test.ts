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

test("rsvp page paginates by 50, scopes to the workspace and clamps bad pages", async () => {
  const calls: Array<{ where: Record<string, unknown>; take?: number; skip?: number; orderBy?: unknown }> = [];
  const totalByWhere = new Map<string, number>();
  const db = {
    eventRsvp: {
      findMany: async ({ where, take, skip, orderBy, select }: { where: Record<string, unknown>; take?: number; skip?: number; orderBy?: unknown; select?: unknown }) => {
        calls.push({ where, take, skip, orderBy });
        assert.ok(select, "le select doit être explicite");
        return [];
      },
      count: async ({ where }: { where: Record<string, unknown> }) => {
        const key = JSON.stringify(where);
        if (!totalByWhere.has(key)) totalByWhere.set(key, 0);
        const current = totalByWhere.get(key)!;
        totalByWhere.set(key, current + 1);
        // 120 inscriptions totales, 80 oui, 30 peut-être, 10 non.
        if (where.response === "YES") return 80;
        if (where.response === "MAYBE") return 30;
        return 120;
      },
    },
  };
  const { getEventRsvpPage, RSVP_PAGE_SIZE } = loadModule<{ getEventRsvpPage: (workspaceId: string, eventId: string, page: number, filter?: string) => Promise<Record<string, unknown>>; RSVP_PAGE_SIZE: number }>("lib/event-rsvps.ts", {
    "server-only": {},
    "@/lib/db": { db },
  });
  assert.equal(RSVP_PAGE_SIZE, 50);
  const page1 = await getEventRsvpPage("workspace-a", "event-a", 1) as { items: unknown[]; page: number; totalPages: number; total: number; yesCount: number; maybeCount: number; filter: string | null };
  assert.deepEqual(page1.items, []);
  assert.equal(page1.total, 120);
  assert.equal(page1.totalPages, 3);
  assert.equal(page1.yesCount, 80);
  assert.equal(page1.maybeCount, 30);
  assert.equal(page1.filter, null);
  assert.equal(JSON.stringify(calls[0]!.where), JSON.stringify({ eventId: "event-a", event: { workspaceId: "workspace-a" } }));
  assert.equal(calls[0]!.take, 50);
  assert.equal(calls[0]!.skip, 0);
  // Page invalide -> 1 ; filtre inconnu -> ignoré.
  await getEventRsvpPage("workspace-a", "event-a", -4, "BOGUS");
  assert.equal(calls[1]!.skip, 0);
  assert.equal(JSON.stringify(calls[1]!.where), JSON.stringify({ eventId: "event-a", event: { workspaceId: "workspace-a" } }));
  // Page 3 -> skip 100 ; filtre oui appliqué aux lignes ET au total.
  await getEventRsvpPage("workspace-a", "event-a", 3, "YES");
  assert.equal(calls[2]!.skip, 100);
  assert.equal(JSON.stringify(calls[2]!.where), JSON.stringify({ eventId: "event-a", event: { workspaceId: "workspace-a" }, response: "YES" }));
});

test("listEventRsvpsAction enforces session, role and workspace before listing", async () => {
  let session: { workspaceId: string; role: string } | null = { workspaceId: "workspace-a", role: "ADMIN" };
  let eventsVisible: Array<{ id: string; workspaceId: string }> = [{ id: "event-a", workspaceId: "workspace-a" }];
  const listed: Array<{ workspaceId: string; eventId: string; page: number; filter?: string }> = [];
  const db = {
    event: {
      findFirst: async ({ where }: { where: { id: string; workspaceId: string } }) =>
        eventsVisible.find((e) => e.id === where.id && e.workspaceId === where.workspaceId) ? { id: where.id, title: where.id } : null,
    },
    eventRsvp: {
      findMany: async () => [],
      count: async ({ where }: { where: { response?: string } }) => (where.response === "YES" ? 80 : where.response === "MAYBE" ? 30 : 120),
    },
  };
  const can = (role: string | undefined, action: string) =>
    (role === "ADMIN" || role === "OWNER") && ["campaign:create", "campaign:delete"].includes(action);
  const { listEventRsvpsAction } = loadModule<{ listEventRsvpsAction: (eventId: string, page: number, filter?: string) => Promise<Record<string, unknown>> }>("app/actions/mobilization.ts", {
    "next/cache": { revalidatePath: () => {} },
    zod: { z: (await import("zod")).z },
    "@/lib/auth": { getSession: async () => session },
    "@/lib/constants": { can },
    "@/lib/db": { db },
    "@/lib/rate-limit": { clientIp: async () => "127.0.0.1", rateLimit: () => ({ allowed: true, retryAfterSec: 0 }) },
    "@/lib/event-rsvps": { getEventRsvpPage: async (workspaceId: string, eventId: string, page: number, filter?: string) => {
      listed.push({ workspaceId, eventId, page, filter });
      return { items: [], page, totalPages: 3, total: 120, yesCount: 80, maybeCount: 30, filter: filter ?? null };
    } },
    "@/lib/supporters": { upsertSupporter: async () => ({}) },
    "@/lib/turnstile": { verifyTurnstileToken: async () => true },
  });
  const ok = await listEventRsvpsAction("event-a", 2, "YES") as { ok?: boolean; total?: number; eventTitle?: string };
  assert.equal(ok.ok, true);
  assert.equal(ok.total, 120);
  assert.equal(ok.eventTitle, "event-a");
  assert.equal(JSON.stringify(listed), JSON.stringify([{ workspaceId: "workspace-a", eventId: "event-a", page: 2, filter: "YES" }]));
  session = null;
  assert.equal((await listEventRsvpsAction("event-a", 1)).error, "Non authentifié");
  session = { workspaceId: "workspace-a", role: "MEMBER" };
  assert.equal((await listEventRsvpsAction("event-a", 1)).error, "Permission refusée");
  session = { workspaceId: "workspace-a", role: "ADMIN" };
  eventsVisible = [];
  assert.equal((await listEventRsvpsAction("event-b", 1)).error, "Événement introuvable");
});
