import assert from "node:assert/strict";
import test from "node:test";
import { rateLimit } from "../lib/rate-limit";

test("full rate-limit table preserves blocked clients and recovers after expiry", (t) => {
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  assert.equal(rateLimit("capacity-first", 1).allowed, true);
  for (let index = 1; index < 5000; index++) {
    assert.equal(rateLimit(`capacity-${index}`, 1).allowed, true);
  }
  assert.equal(rateLimit("capacity-first", 1).allowed, false);
  assert.equal(rateLimit("capacity-overflow", 1).allowed, false);
  assert.equal(rateLimit("capacity-first", 1).allowed, false);
  now += 60_001;
  assert.equal(rateLimit("capacity-overflow", 1).allowed, true);
  assert.equal(rateLimit("capacity-first", 1).allowed, true);
});
