import "server-only";
import { db } from "@/lib/db";

/** Only serialize attendee names to roles that expose the attendance control. */
export async function getEventDirectory(workspaceId: string, canViewAttendees: boolean) {
  const [events, rsvpCounts] = await Promise.all([
    db.event.findMany({
      where: { workspaceId },
      orderBy: [{ startsAt: "desc" }, { id: "asc" }],
      take: 100,
      select: {
        id: true,
        title: true,
        description: true,
        location: true,
        startsAt: true,
        endsAt: true,
        isPublished: true,
        rsvps: canViewAttendees ? {
          select: { id: true, response: true, name: true },
          orderBy: [{ createdAt: "desc" }, { id: "asc" }],
          take: 20,
        } : false,
      },
    }),
    db.eventRsvp.groupBy({
      by: ["eventId", "response"],
      where: { event: { workspaceId } },
      _count: { _all: true },
    }),
  ]);
  const countsByEvent = new Map<string, { YES: number; MAYBE: number; total: number }>();
  for (const count of rsvpCounts) {
    const current = countsByEvent.get(count.eventId) ?? { YES: 0, MAYBE: 0, total: 0 };
    current.total += count._count._all;
    if (count.response === "YES") current.YES = count._count._all;
    if (count.response === "MAYBE") current.MAYBE = count._count._all;
    countsByEvent.set(count.eventId, current);
  }
  return events.map((event) => ({
    id: event.id,
    title: event.title,
    description: event.description,
    location: event.location,
    startsAt: event.startsAt.toISOString(),
    endsAt: event.endsAt?.toISOString() ?? null,
    isPublished: event.isPublished,
    yesCount: countsByEvent.get(event.id)?.YES ?? 0,
    maybeCount: countsByEvent.get(event.id)?.MAYBE ?? 0,
    rsvpCount: countsByEvent.get(event.id)?.total ?? 0,
    rsvps: canViewAttendees ? event.rsvps.map(({ id, name, response }) => ({ id, name, response })) : [],
  }));
}
