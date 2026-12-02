import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { can } from "@/lib/constants";
import { db } from "@/lib/db";

export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session || !can(session.role, "contact:edit")) {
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
      AND: query.split(/\s+/).map((term) => ({
        OR: [
          { firstName: { contains: term, mode: "insensitive" } },
          { lastName: { contains: term, mode: "insensitive" } },
          { institution: { contains: term, mode: "insensitive" } },
        ],
      })),
    },
    select: { id: true, firstName: true, lastName: true, institution: true },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }, { id: "asc" }],
    take: 20,
  });
  return NextResponse.json({ rows });
}
