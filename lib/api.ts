import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";

/**
 * Authentification de l'API publique d'ingestion (/api/v1/*).
 *
 * Les jetons suivent le format `actyl_<48 caractères hexadécimaux>`. Seul leur
 * condensat SHA-256 est stocké. La comparaison est réalisée en temps constant
 * et le préfixe permet l'identification sans conserver le secret.
 */
const PREFIX = "actyl_";
const TOKEN_USE_INTERVAL_MS = 60_000;
const MAX_JSON_BODY_BYTES = 64 * 1024;

export function generateApiToken(): { plaintext: string; hash: string; prefix: string } {
  const plaintext = PREFIX + randomBytes(24).toString("hex");
  return {
    plaintext,
    hash: hashToken(plaintext),
    prefix: plaintext.slice(0, 12),
  };
}

export function hashToken(plaintext: string): string {
  return createHash("sha256").update(plaintext).digest("hex");
}

export type ApiContext = {
  workspaceId: string;
  tokenId: string;
};

/**
 * Résout le jeton Bearer vers son espace. Retourne null s'il est absent, mal
 * formé, révoqué ou inconnu, puis actualise lastUsedAt si possible.
 */
export async function authenticateApiRequest(
  request: Request,
): Promise<ApiContext | null> {
  const header = request.headers.get("authorization") ?? "";
  if (!header.toLowerCase().startsWith("bearer ")) return null;

  const plaintext = header.slice(7).trim();
  // Shape check before hashing (cheap rejection of garbage).
  if (!/^actyl_[0-9a-f]{48}$/.test(plaintext)) {
    return null;
  }

  const hash = hashToken(plaintext);
  const token = await db.apiToken.findUnique({
    where: { tokenHash: hash },
    select: { id: true, workspaceId: true, revokedAt: true, lastUsedAt: true },
  });
  if (!token || token.revokedAt) return null;

  // Authentication still reads revocation on every call. Usage metadata only
  // needs minute-level precision; await it so a Worker cannot drop the promise.
  const now = new Date();
  const cutoff = new Date(now.getTime() - TOKEN_USE_INTERVAL_MS);
  if (!token.lastUsedAt || token.lastUsedAt <= cutoff) {
    await db.apiToken.updateMany({
      where: {
        id: token.id,
        workspaceId: token.workspaceId,
        revokedAt: null,
        OR: [{ lastUsedAt: null }, { lastUsedAt: { lte: cutoff } }],
      },
      data: { lastUsedAt: now },
    }).catch(() => {});
  }

  return { workspaceId: token.workspaceId, tokenId: token.id };
}

/** Compare en temps constant les secrets qui ne sont pas des jetons. */
export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}

// ── HTTP helpers ─────────────────────────────────────────────────────────────

/**
 * CORS pour /api/v1/* : WordPress appelle l'API côté serveur, mais une utilisation
 * not required, but permissive read/preflight keeps browser-based integrations
 * côté navigateur reste possible sans affaiblir l'authentification Bearer.
 */
export const apiCorsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, Idempotency-Key",
  "Access-Control-Max-Age": "86400",
};

export function apiJson(
  body: unknown,
  status = 200,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "private, no-store",
      Vary: "Authorization",
      ...apiCorsHeaders,
    },
  });
}

export function apiError(
  status: 400 | 401 | 404 | 409 | 429 | 500,
  error: string,
  extra?: Record<string, unknown>,
): Response {
  return apiJson({ error, ...extra }, status);
}

export function apiOptions(): Response {
  return new Response(null, { status: 204, headers: apiCorsHeaders });
}

/** Read one ingestion record, bounded to 64 KiB of UTF-8 bytes. */
export async function readJsonBody(request: Request): Promise<Record<string, unknown> | null> {
  if (!request.body) return null;
  const declaredLength = request.headers.get("content-length");
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  try {
    reader = request.body.getReader();
    // Content-Length is only an early rejection; count streamed bytes too.
    if (declaredLength && /^\d+$/.test(declaredLength)
      && Number(declaredLength) > MAX_JSON_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    let byteLength = 0;
    const decoder = new TextDecoder();
    const chunks: string[] = [];
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      byteLength += value.byteLength;
      if (byteLength > MAX_JSON_BODY_BYTES) {
        await reader.cancel();
        return null;
      }
      chunks.push(decoder.decode(value, { stream: true }));
    }
    chunks.push(decoder.decode());
    const body: unknown = JSON.parse(chunks.join(""));
    return typeof body === "object" && body !== null && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : null;
  } catch {
    return null;
  } finally {
    reader?.releaseLock();
  }
}
