import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import * as crypto from "node:crypto";

type Token = { id: string; workspaceId: string; revokedAt: Date | null; lastUsedAt: Date | null };
function loadApi() {
  const state = { token: { id: "token-a", workspaceId: "workspace-a", revokedAt: null, lastUsedAt: null } as Token | null, reads: 0, writes: 0, failWrite: false, finished: false };
  const update = async () => {
    state.writes++;
    await new Promise<void>((resolve) => setImmediate(resolve));
    if (state.failWrite) throw new Error("Synthetic database failure");
    state.finished = true;
    if (state.token) state.token.lastUsedAt = new Date();
    return { count: 1 };
  };
  const mocks: Record<string, unknown> = {
    "server-only": {},
    "node:crypto": crypto,
    "@/lib/db": { db: { apiToken: {
      findUnique: async () => { state.reads++; return state.token && { ...state.token }; },
      update,
      updateMany: update,
    } } },
  };
  const source = ts.transpileModule(readFileSync("lib/api.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {} as {
    readJsonBody: (request: Request) => Promise<Record<string, unknown> | null>;
    authenticateApiRequest: (request: Request) => Promise<{ workspaceId: string } | null>;
  };
  vm.runInNewContext(source, { exports, require: (name: string) => {
    assert.ok(name in mocks, `Unexpected dependency ${name}`);
    return mocks[name];
  }, Buffer, Date, TextDecoder, Response });
  return { ...exports, state };
}

const MAX_BYTES = 64 * 1024;
function bodyRequest(body: string, headers: HeadersInit = {}) {
  return new Request("https://actyl.example.test/api/v1/supporters", { method: "POST", body, headers });
}

test("API JSON accepts objects and enforces the byte limit including streamed or dishonest bodies", async () => {
  const api = loadApi();
  assert.equal((await api.readJsonBody(bodyRequest('{"name":"Ada"}')))?.name, "Ada");
  for (const body of ["", "{", "[]", "null", '"text"', "true"]) {
    assert.equal(await api.readJsonBody(bodyRequest(body)), null);
  }
  const boundary = JSON.stringify({ value: "x".repeat(MAX_BYTES - 12) });
  assert.equal(Buffer.byteLength(boundary), MAX_BYTES);
  assert.ok(await api.readJsonBody(bodyRequest(boundary)));
  assert.equal(await api.readJsonBody(bodyRequest(boundary.replace('"value"', '"values"'))), null);
  assert.equal(await api.readJsonBody(bodyRequest(JSON.stringify({ value: "é".repeat(MAX_BYTES / 2) }), { "Content-Length": "1" })), null);
  let cancelled = false;
  let reads = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) { reads++; controller.enqueue(new Uint8Array(MAX_BYTES + 1).fill(32)); },
    cancel() { cancelled = true; },
  }, { highWaterMark: 0 });
  const request = new Request("https://actyl.example.test/api/v1/supporters", { method: "POST", body: stream, duplex: "half" } as RequestInit);
  assert.equal(await api.readJsonBody(request), null);
  assert.equal(cancelled, true);
  assert.equal(reads, 1, "Stop reading when the bounded body is exceeded");
});

test("API JSON rejects an excessive declared length without consuming the stream and handles split UTF-8", async () => {
  const api = loadApi();
  let reads = 0;
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) { reads++; controller.enqueue(new TextEncoder().encode("{}")); controller.close(); },
    cancel() { cancelled = true; },
  }, { highWaterMark: 0 });
  const request = new Request("https://actyl.example.test/api/v1/supporters", { method: "POST", body: stream, headers: { "Content-Length": String(MAX_BYTES + 1) }, duplex: "half" } as RequestInit);
  assert.equal(await api.readJsonBody(request), null);
  assert.equal(reads, 0);
  assert.equal(cancelled, true);
  const consumed = bodyRequest("{}");
  await consumed.text();
  assert.equal(await api.readJsonBody(consumed), null);
  const broken = new Request("https://actyl.example.test/api/v1/supporters", { method: "POST", body: new ReadableStream({ start(controller) { controller.error(new Error("Synthetic stream failure")); } }), duplex: "half" } as RequestInit);
  assert.equal(await api.readJsonBody(broken), null);
  const bytes = new TextEncoder().encode('{"name":"Émilie 🌱"}');
  let index = 0;
  const split = new ReadableStream<Uint8Array>({ pull(controller) {
    if (index < bytes.length) controller.enqueue(bytes.slice(index, ++index)); else controller.close();
  } });
  const splitRequest = new Request("https://actyl.example.test/api/v1/supporters", { method: "POST", body: split, duplex: "half" } as RequestInit);
  assert.equal((await api.readJsonBody(splitRequest))?.name, "Émilie 🌱");
});

const authenticated = (value = `actyl_${"a".repeat(48)}`) => new Request("https://actyl.example.test/api/v1/ping", { headers: { Authorization: `Bearer ${value}` } });

test("API token use is awaited and throttled while every request still checks revocation", async () => {
  const api = loadApi();
  const context = await api.authenticateApiRequest(authenticated());
  assert.equal(context?.workspaceId, "workspace-a");
  assert.equal(api.state.finished, true, "No orphan database promise after the request returns");
  for (let index = 0; index < 120; index++) await api.authenticateApiRequest(authenticated());
  assert.equal(api.state.reads, 121);
  assert.equal(api.state.writes, 1, "Recent token use must not issue another write");
  api.state.token!.lastUsedAt = new Date(Date.now() - 61_000);
  await api.authenticateApiRequest(authenticated());
  assert.equal(api.state.writes, 2);
  api.state.token!.revokedAt = new Date();
  assert.equal(await api.authenticateApiRequest(authenticated()), null);
  assert.equal(api.state.writes, 2);
});

test("API rejects malformed credentials before querying and keeps usage metadata best-effort", async () => {
  const api = loadApi();
  for (const value of ["", `actyl_${"z".repeat(48)}`, `actyl_${"a".repeat(47)}`, `other_${"a".repeat(48)}`]) {
    assert.equal(await api.authenticateApiRequest(authenticated(value)), null);
  }
  assert.equal(api.state.reads, 0);
  api.state.failWrite = true;
  assert.equal((await api.authenticateApiRequest(authenticated()))?.workspaceId, "workspace-a");
  api.state.token = null;
  assert.equal(await api.authenticateApiRequest(authenticated()), null);
});
