/**
 * Session management: signed JWT (jose) stored in an httpOnly cookie,
 * condensat bcrypt des mots de passe et contexte de session multi-espace.
 *
 * Le middleware vérifie le même JWT avant toute route privée ; `requireSession()`
 * apporte une seconde protection dans les composants serveur.
 */
import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import type { Role } from "@/lib/constants";

const SESSION_COOKIE = "actyl_session";
const WORKSPACE_COOKIE = "actyl_ws";
const SESSION_DAYS = 30;

function secret(): Uint8Array {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 16) throw new Error("AUTH_SECRET missing/too short");
  return new TextEncoder().encode(s);
}

export async function hashPassword(pw: string) {
  return bcrypt.hash(pw, 11);
}

export async function verifyPassword(pw: string, hash: string) {
  return bcrypt.compare(pw, hash);
}

export async function createSession(userId: string) {
  const token = await new SignJWT({ sub: userId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DAYS}d`)
    .sign(secret());
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
}

export async function destroySession() {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
  jar.delete(WORKSPACE_COOKIE);
}

export async function setWorkspaceCookie(workspaceId: string) {
  const jar = await cookies();
  jar.set(WORKSPACE_COOKIE, workspaceId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 365 * 24 * 60 * 60,
  });
}

export type SessionUser = {
  id: string;
  email: string;
  name: string;
  jobTitle: string | null;
  isSuperAdmin: boolean;
};

export type SessionContext = {
  user: SessionUser;
  workspaceId: string;
  role: Role;
  workspaceName: string;
  workspaceSlug: string;
  logoEmoji: string;
};

// Request-scoped only: never share membership or user data between visitors.
export const getUserMemberships = cache(async (userId: string) => {
  // One statement keeps authentication to one Neon HTTP round trip.
  const rows = await db.$queryRaw<Array<{
    id: string;
    userId: string;
    workspaceId: string;
    role: string;
    createdAt: Date;
    email: string;
    userName: string;
    jobTitle: string | null;
    isSuperAdmin: boolean;
    workspaceName: string;
    workspaceSlug: string;
    logoEmoji: string;
  }>>`
    SELECT m."id", m."userId", m."workspaceId", m."role", m."createdAt",
           u."email", u."name" AS "userName", u."jobTitle", u."isSuperAdmin",
           w."name" AS "workspaceName", w."slug" AS "workspaceSlug", w."logoEmoji"
    FROM "memberships" m
    JOIN "User" u ON u."id" = m."userId"
    JOIN "workspaces" w ON w."id" = m."workspaceId"
    WHERE m."userId" = ${userId}
    ORDER BY m."createdAt" ASC
  `;
  return rows.map(({ email, userName, jobTitle, isSuperAdmin, workspaceName, workspaceSlug, logoEmoji, ...membership }) => ({
    ...membership,
    user: { id: membership.userId, email, name: userName, jobTitle, isSuperAdmin },
    workspace: { id: membership.workspaceId, name: workspaceName, slug: workspaceSlug, logoEmoji },
  }));
});

async function readSession(): Promise<SessionContext | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  let userId: string;
  try {
    const { payload } = await jwtVerify(token, secret());
    userId = payload.sub as string;
  } catch {
    return null;
  }

  const memberships = await getUserMemberships(userId);
  if (!memberships.length) return null;

  const wanted = jar.get(WORKSPACE_COOKIE)?.value;
  const membership =
    memberships.find((m) => m.workspaceId === wanted) ?? memberships[0]!;

  const user = membership.user;
  const bootstrapSuperAdminEmail =
    process.env.ACTYL_SUPER_ADMIN_EMAIL?.trim().toLowerCase();

  return {
    user: {
      ...user,
      isSuperAdmin:
        user.isSuperAdmin || (!!bootstrapSuperAdminEmail && user.email.toLowerCase() === bootstrapSuperAdminEmail),
    },
    workspaceId: membership.workspaceId,
    role: membership.role as Role,
    workspaceName: membership.workspace.name,
    workspaceSlug: membership.workspace.slug,
    logoEmoji: membership.workspace.logoEmoji,
  };
}

export const getSession = cache(readSession);

/** Protection serveur redirigeant vers /sign-in sans authentification. */
export async function requireSession(): Promise<SessionContext> {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  return session;
}
