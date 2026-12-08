import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import type { ContactRow, CustomFieldLite, MyNote, OrgNote } from "@/components/contacts/types";

export type ContactDetailsData = {
  contact: ContactRow;
  fields: CustomFieldLite[];
  myNotes: MyNote[];
  orgNotes: OrgNote[];
  privateData: { rating: number | null; tags: string; status: string } | null;
};

// One HTTP database round trip. Every subquery is anchored to the contact in
// the current workspace; personal data additionally requires the current user.
// Explicit projections avoid adding newly introduced private columns to RSC.
export function contactDetailsQuery(workspaceId: string, userId: string, contactId: string) {
  return Prisma.sql`
    SELECT
      jsonb_build_object(
        'id', c.id, 'firstName', c."firstName", 'lastName', c."lastName",
        'email', c.email, 'phone', c.phone, 'title', c.title, 'institution', c.institution,
        'party', c.party, 'region', c.region, 'category', c.category, 'level', c.level,
        'stance', c.stance, 'influenceScore', c."influenceScore", 'bio', c.bio,
        'photoUrl', c."photoUrl", 'themes', c.themes, 'twitter', c.twitter,
        'linkedin', c.linkedin, 'website', c.website, 'avatarColor', c."avatarColor",
        'updatedAt', c."updatedAt",
        'customValues', COALESCE((SELECT jsonb_object_agg(v."fieldId", COALESCE(v.value, ''))
          FROM custom_field_values v JOIN custom_fields f ON f.id = v."fieldId"
          WHERE v."contactId" = c.id AND f."workspaceId" = c."workspaceId"), '{}'::jsonb)
      ) AS contact,
      COALESCE((SELECT jsonb_agg(to_jsonb(f) ORDER BY f.position) FROM (
        SELECT id, label, name, type, options, position FROM custom_fields
        WHERE "workspaceId" = c."workspaceId"
      ) f), '[]'::jsonb) AS fields,
      COALESCE((SELECT jsonb_agg(to_jsonb(n) ORDER BY n.pinned DESC, n."createdAt" DESC) FROM (
        SELECT id, "contactId", body, pinned, "createdAt" FROM private_notes
        WHERE "contactId" = c.id AND "authorId" = ${userId}
      ) n), '[]'::jsonb) AS "myNotes",
      COALESCE((SELECT jsonb_agg(to_jsonb(n) ORDER BY n.pinned DESC, n."createdAt" DESC) FROM (
        SELECT id, "contactId", "authorName", body, pinned, "createdAt" FROM org_notes
        WHERE "contactId" = c.id AND "workspaceId" = c."workspaceId"
      ) n), '[]'::jsonb) AS "orgNotes",
      (SELECT jsonb_build_object('rating', p.rating, 'tags', COALESCE(p.tags, ''), 'status', COALESCE(p.status, ''))
        FROM contact_private_data p WHERE p."contactId" = c.id AND p."userId" = ${userId}
      ) AS "privateData"
    FROM contacts c WHERE c.id = ${contactId} AND c."workspaceId" = ${workspaceId}
    LIMIT 1
  `;
}

// PostgreSQL timestamp(3) JSON has no zone; Prisma treats these as UTC.
function isoTimestamp(value: string) {
  return new Date(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(value) ? value : `${value}Z`).toISOString();
}

export async function getContactDetailsData(workspaceId: string, userId: string, contactId: string) {
  const [data] = await db.$queryRaw<ContactDetailsData[]>(contactDetailsQuery(workspaceId, userId, contactId));
  if (!data) return null;
  // JSON timestamp values are strings, unlike top-level Prisma DateTime fields.
  data.contact.updatedAt = isoTimestamp(data.contact.updatedAt);
  data.myNotes = data.myNotes.map((note) => ({ ...note, createdAt: isoTimestamp(note.createdAt) }));
  data.orgNotes = data.orgNotes.map((note) => ({ ...note, createdAt: isoTimestamp(note.createdAt) }));
  // position is used for SQL ordering only, never sent to the client.
  data.fields = data.fields.map(({ id, label, name, type, options }) => ({ id, label, name, type, options }));
  return data;
}
