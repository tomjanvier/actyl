import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { z } from "zod";
import { EMAIL_BATCH_LIMIT, EMAIL_BATCH_ERROR, EMAIL_CONCURRENCY, settleEmailBatch } from "../lib/email-batch";

test("email workers cap concurrency, preserve order and continue after failures without retrying", async () => {
  let active = 0;
  let peak = 0;
  const visited: number[] = [];
  const results = await settleEmailBatch(Array.from({ length: 500 }, (_, i) => i), async (i) => {
    visited.push(i);
    active++;
    peak = Math.max(peak, active);
    await new Promise<void>((resolve) => setImmediate(resolve));
    active--;
    if (i % 7 === 0) throw new Error("Synthetic delivery failure");
    return i;
  });
  assert.equal(peak, EMAIL_CONCURRENCY);
  assert.equal(active, 0);
  assert.equal(new Set(visited).size, 500);
  assert.equal(visited.length, 500);
  assert.equal(results.length, 500);
  results.forEach((result, i) => {
    assert.equal(result.status, i % 7 === 0 ? "rejected" : "fulfilled");
    if (result.status === "fulfilled") assert.equal(result.value, i);
  });
  assert.deepEqual(await settleEmailBatch([], async () => assert.fail("Empty batch")), []);
  const thrown = await settleEmailBatch([1], () => { throw new Error("Synchronous failure"); });
  assert.equal(thrown[0]?.status, "rejected");
});

function loadEmailActions() {
  const state = {
    allowed: true, authenticated: true, contribute: true, published: true,
    count: 0, writes: 0, sends: 0, reads: 0, active: 0, peak: 0,
    selectedContactId: undefined as string | undefined,
    cardWorkspaceId: undefined as string | undefined,
  };
  const contact = (i: number) => ({ id: `c-${i}`, firstName: "Test", lastName: String(i), email: `${i}@example.test` });
  const rows = () => Array.from({ length: state.count }, (_, i) => contact(i));
  const db = {
    campaign: {
      findUnique: async () => ({ id: "campaign-a", name: "Campaign", workspaceId: "workspace-a" }),
      findFirst: async ({ where }: { where: { isPublished: boolean } }) => {
        assert.equal(where.isPublished, true);
        return state.published ? { id: "campaign-a", name: "Campaign", workspaceId: "workspace-a", workspace: { name: "Workspace" } } : null;
      },
    },
    emailTemplate: { findFirst: async () => ({ id: "tpl-a", subject: "Subject", body: "Message" }), findMany: async () => [{ id: "tpl-a", subject: "Subject", body: "Message" }] },
    contact: { findMany: async ({ where }: { where: { workspaceId: string } }) => {
      state.reads++;
      assert.equal(where.workspaceId, "workspace-a");
      return rows();
    } },
    kanbanCard: { findMany: async ({ where }: { where: { campaignId: string; contactId?: string; contact: { workspaceId: string } } }) => {
      assert.equal(where.campaignId, "campaign-a");
      state.cardWorkspaceId = where.contact?.workspaceId;
      state.selectedContactId = where.contactId;
      return rows().filter((contact) => !where.contactId || contact.id === where.contactId).map((contact) => ({ contact }));
    } },
    emailBlast: { create: async () => { state.writes++; return { id: "blast-a" }; } },
    sentEmail: {
      count: async () => 0,
      create: async () => { state.writes++; return { id: "sent-a" }; },
      update: async () => { state.writes++; },
    },
  };
  const mocks: Record<string, unknown> = {
    zod: { z },
    "next/cache": { revalidatePath: () => {} },
    "@/lib/db": { db },
    "@/lib/auth": { getSession: async () => state.authenticated ? { workspaceId: "workspace-a", workspaceName: "Workspace", role: "ADMIN", user: { id: "user-a", name: "Test" } } : null },
    "@/lib/constants": { can: () => state.allowed },
    "@/lib/campaign-access": { getCampaignAccess: async () => ({ canContribute: state.contribute }) },
    "@/lib/email-batch": { EMAIL_BATCH_LIMIT, EMAIL_BATCH_ERROR, settleEmailBatch },
    "@/lib/email": {
      renderTemplate: (text: string) => text, wrapEmailHtml: () => "",
      dispatchEmail: async () => {
        const index = state.sends++;
        state.peak = Math.max(state.peak, ++state.active);
        await new Promise<void>((resolve) => setImmediate(resolve));
        state.active--;
        if (index % 3 === 0) throw new Error("Synthetic provider failure");
        return { ok: index % 3 !== 1, simulated: true };
      },
    },
    "@/lib/email-tracking": { emailOpenTrackingUrl: async () => null },
    "@/lib/rate-limit": { clientIp: async () => "test-ip", rateLimit: () => ({ allowed: true }) },
    "@/lib/supporters": { upsertSupporter: async () => {} },
    "@/lib/utils": { normalizeFr: (s: string) => s },
    "@/lib/turnstile": { verifyTurnstileToken: async () => ({ ok: true }) },
  };
  const source = ts.transpileModule(readFileSync(process.env.ACTYL_EMAIL_ACTION_SOURCE || "app/actions/emails.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  type Result = { error?: string; sent?: number; failed?: number; recipientCount?: number; failedCount?: number };
  const exports = {} as Record<"launchBlastAction" | "citizenSendAction", (input: unknown) => Promise<Result>>;
  vm.runInNewContext(source, { exports, process: { env: {} }, Date, require: (name: string) => {
    assert.ok(name in mocks, `Unexpected dependency ${name}`);
    return mocks[name];
  } });
  return { ...exports, state };
}

const blast = { campaignId: "campaign-a", templateId: "tpl-a", targetContactIds: ["c-1"] };
const citizen = { campaignSlug: "campaign", workspaceSlug: "workspace", name: "Test Person", city: "Paris", email: "test@example.test" };

test("internal delivery rejects malformed selections, denied access and empty audiences before writing", async () => {
  const api = loadEmailActions();
  for (const input of [null, {}, { ...blast, targetContactIds: [] }, { ...blast, targetContactIds: Array(501).fill("c-1") }, { ...blast, targetContactIds: [null] }]) {
    assert.ok((await api.launchBlastAction(input)).error);
  }
  assert.equal(api.state.reads, 0);
  assert.ok((await api.launchBlastAction(blast)).error);
  api.state.count = 501;
  assert.ok((await api.launchBlastAction(blast)).error);
  api.state.count = 3;
  api.state.contribute = false;
  assert.ok((await api.launchBlastAction(blast)).error);
  api.state.contribute = true;
  api.state.allowed = false;
  assert.ok((await api.launchBlastAction(blast)).error);
  api.state.allowed = true;
  api.state.authenticated = false;
  assert.ok((await api.launchBlastAction(blast)).error);
  assert.equal(api.state.writes, 0);
  assert.equal(api.state.sends, 0);
});

test("public delivery refuses oversized audiences before writes and preserves individual target selection", async () => {
  const api = loadEmailActions();
  api.state.count = 501;
  assert.equal((await api.citizenSendAction(citizen)).error, EMAIL_BATCH_ERROR);
  assert.equal(api.state.writes, 0);
  assert.equal(api.state.sends, 0);
  // Select a single reachable contact even when the campaign has >500 cards.
  const result = await api.citizenSendAction({ ...citizen, targetContactId: "c-2" });
  assert.ok(result.error); // The only simulated send throws; no false success.
  assert.equal(api.state.sends, 1);
  assert.equal(api.state.selectedContactId, "c-2");
  assert.equal(api.state.cardWorkspaceId, "workspace-a");
  api.state.published = false;
  assert.ok((await api.citizenSendAction(citizen)).error);
  assert.equal(api.state.sends, 1);
});

test("public delivery rejects malformed coordinates and oversized messages before database writes", async () => {
  const api = loadEmailActions();
  for (const input of [null, {}, { ...citizen, name: 7 }, { ...citizen, email: "invalid" }, { ...citizen, bodyOverride: "x".repeat(8001) }, { ...citizen, targetContactId: [] }]) {
    assert.ok((await api.citizenSendAction(input)).error);
  }
  assert.equal(api.state.sends, 0);
  assert.equal(api.state.writes, 0);
});

test("internal and public delivery preserve partial failure counts under bounded concurrency", async () => {
  for (const publicSend of [false, true]) {
    const api = loadEmailActions();
    api.state.count = 500;
    const result = publicSend ? await api.citizenSendAction(citizen) : await api.launchBlastAction({
      ...blast, targetContactIds: Array.from({ length: 500 }, (_, i) => `c-${i}`),
    });
    assert.equal(result.error, undefined);
    assert.equal(publicSend ? result.recipientCount : result.sent, 166);
    assert.equal(publicSend ? result.failedCount : result.failed, 334);
    assert.equal(api.state.sends, 500);
    assert.equal(api.state.peak, EMAIL_CONCURRENCY);
    assert.equal(api.state.active, 0);
  }
});
