import "server-only";

import { db } from "@/lib/db";

/** Taille d'une page d'inscriptions dans le dialogue de suivi. */
export const RSVP_PAGE_SIZE = 50;

const RESPONSES = ["YES", "MAYBE", "NO"] as const;
export type RsvpResponse = (typeof RESPONSES)[number];

export type RsvpPageItem = {
  id: string;
  name: string;
  email: string;
  response: string;
  createdAt: string;
};

export type RsvpPage = {
  items: RsvpPageItem[];
  page: number;
  totalPages: number;
  total: number;
  yesCount: number;
  maybeCount: number;
  filter: RsvpResponse | null;
};

/**
 * Liste paginée des inscriptions d'un événement de l'espace, du plus récent au
 * plus ancien. Les rôles habilités à voir les participants passent par cette
 * fonction : elle ne renvoie jamais d'inscription d'un autre espace.
 */
export async function getEventRsvpPage(
  workspaceId: string,
  eventId: string,
  page: number,
  filter?: string,
): Promise<RsvpPage> {
  const safeFilter = RESPONSES.includes(filter as RsvpResponse) ? (filter as RsvpResponse) : null;
  const safePage = Number.isInteger(page) && page >= 1 ? page : 1;
  const where = {
    eventId,
    event: { workspaceId },
    ...(safeFilter ? { response: safeFilter } : {}),
  };
  const [items, total, yesCount, maybeCount] = await Promise.all([
    db.eventRsvp.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      take: RSVP_PAGE_SIZE,
      skip: (safePage - 1) * RSVP_PAGE_SIZE,
      select: { id: true, name: true, email: true, response: true, createdAt: true },
    }),
    db.eventRsvp.count({ where }),
    db.eventRsvp.count({ where: { eventId, event: { workspaceId }, response: "YES" } }),
    db.eventRsvp.count({ where: { eventId, event: { workspaceId }, response: "MAYBE" } }),
  ]);
  return {
    items: items.map((rsvp) => ({
      id: rsvp.id,
      name: rsvp.name,
      email: rsvp.email,
      response: rsvp.response,
      createdAt: rsvp.createdAt.toISOString(),
    })),
    page: safePage,
    totalPages: Math.max(1, Math.ceil(total / RSVP_PAGE_SIZE)),
    total,
    yesCount,
    maybeCount,
    filter: safeFilter,
  };
}
