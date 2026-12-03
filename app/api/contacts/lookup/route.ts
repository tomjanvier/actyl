import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { can } from "@/lib/constants";
import { db } from "@/lib/db";
import { literalSearchTerm } from "@/lib/crm-filters";

export async function GET(request: NextRequest) {
  const directory = request.nextUrl.searchParams.get("scope") === "directory";
  const session = await getSession();
  if (!session || (!directory && !can(session.role, "contact:edit"))) {
    return NextResponse.json({ error: "Accès refusé." }, { status: session ? 403 : 401 });
  }

  const query = request.nextUrl.searchParams.get("q")?.trim() ?? "";
  const exclude = request.nextUrl.searchParams.get("exclude") ?? "";
  if (query.length < 2 || query.length > 100 || exclude.length > 128) {
    return NextResponse.json({ rows: [] });
  }

  const rows = await db.contact.findMany({
    where: {
      workspaceId: session.workspaceId,
      id: { not: exclude },
      AND: query.split(/\s+/).map(literalSearchTerm).map((term) => ({
        OR: [
          { firstName: { contains: term, mode: "insensitive" } },
          { lastName: { contains: term, mode: "insensitive" } },
          { institution: { contains: term, mode: "insensitive" } },
          ...(directory ? [{ title: { contains: term, mode: "insensitive" as const } }] : []),
        ],
      })),
    },
    select: { id: true, firstName: true, lastName: true, institution: true, title: directory, photoUrl: directory, avatarColor: directory },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }, { id: "asc" }],
    take: directory ? 8 : 20,
  });
  return NextResponse.json({ rows });
}
