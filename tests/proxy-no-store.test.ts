import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import { SignJWT } from "jose";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { config, proxy } from "../proxy";

const secret = "test-secret-with-sufficient-length";

test("protected redirects and responses are private and non-cacheable", async () => {
  const previousSecret = process.env.AUTH_SECRET;
  process.env.AUTH_SECRET = secret;
  try {
    const redirect = await proxy(new NextRequest("https://actyl.example/contacts?q=Camille&page=2"));
    assert.equal(redirect.status, 307);
    assert.equal(new URL(redirect.headers.get("location")!).searchParams.get("next"), "/contacts?q=Camille&page=2");
    assert.equal(redirect.headers.get("content-security-policy"), "frame-ancestors 'none'");
    assert.equal(redirect.headers.get("cache-control"), "private, no-store");
    assert.equal(redirect.headers.get("pragma"), "no-cache");

    const token = await new SignJWT({ sub: "user-test" })
      .setProtectedHeader({ alg: "HS256" })
      .setExpirationTime("5m")
      .sign(new TextEncoder().encode(secret));
    const request = new NextRequest("https://actyl.example/settings", {
      headers: { cookie: `actyl_session=${token}` },
    });
    const response = await proxy(request);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.equal(response.headers.get("pragma"), "no-cache");
  } finally {
    if (previousSecret === undefined) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = previousSecret;
  }
});

test("API route responses carry non-cacheable headers", async () => {
  const response = await proxy(new NextRequest("https://actyl.example/api/account"));
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal(response.headers.get("pragma"), "no-cache");
});

test("only static assets bypass the proxy; embeds retain their framing policy", async () => {
  for (const url of ["/_next/static/chunk.js", "/_next/image", "/brand/actyl-clair-logo.svg"]) {
    assert.equal(unstable_doesMiddlewareMatch({ config, url }), false, url);
  }

  for (const url of ["/contacts/example.png", "/api/email/open/example.png", "/embed/list/example.svg"]) {
    assert.equal(unstable_doesMiddlewareMatch({ config, url }), true, url);
  }

  const embed = await proxy(new NextRequest("https://actyl.example/embed/list/example.svg"));
  assert.equal(embed.headers.get("content-security-policy"), "frame-ancestors *");
  assert.equal(embed.headers.get("x-frame-options"), null);
});
