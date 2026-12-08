// Read-only SQL fixture: all table names are shadowed by synthetic CTEs.
// No business rows are read or written. --sql prints the statement for an
// external PostgreSQL connection; DATABASE_URL runs it with the app adapter.
import assert from "node:assert/strict";
import { contactDetailsQuery, type ContactDetailsData } from "../lib/contact-details-data";
import { db } from "../lib/db";

const ctes = `WITH
contacts AS (
  SELECT 'contact-' || i AS id, CASE WHEN i = 3 THEN 'workspace-b' ELSE 'workspace-a' END AS "workspaceId",
    'Synthetic' AS "firstName", i::text AS "lastName", NULL::text AS email, NULL::text AS phone,
    NULL::text AS title, NULL::text AS institution, NULL::text AS party, NULL::text AS region,
    'DECISION_MAKER' AS category, 'NATIONAL' AS level, 'UNKNOWN' AS stance, 3 AS "influenceScore",
    NULL::text AS bio, NULL::text AS "photoUrl", NULL::text AS themes, NULL::text AS twitter,
    NULL::text AS linkedin, NULL::text AS website, 'slate' AS "avatarColor", '2026-01-01'::timestamp AS "updatedAt"
  FROM generate_series(1,3) i
),
custom_fields(id, "workspaceId", label, name, type, options, position) AS (VALUES
  ('field-a', 'workspace-a', 'Label', 'label', 'TEXT', NULL::text, 1),
  ('field-b', 'workspace-b', 'Hidden', 'hidden', 'TEXT', NULL::text, 0)
),
custom_field_values("contactId", "fieldId", value) AS (VALUES
  ('contact-1', 'field-a', NULL::text), ('contact-1', 'field-b', 'must-not-leak')
),
private_notes(id, "contactId", "authorId", body, pinned, "createdAt") AS (VALUES
  ('mine', 'contact-1', 'user-a', 'private-a', true, '2026-01-01'::timestamp),
  ('other-user', 'contact-1', 'user-b', 'private-b', false, '2026-01-02'::timestamp)
),
org_notes(id, "contactId", "workspaceId", "authorName", body, pinned, "createdAt") AS (VALUES
  ('team', 'contact-1', 'workspace-a', 'Author', 'team-a', false, '2026-01-01'::timestamp),
  ('other-workspace', 'contact-1', 'workspace-b', 'Hidden', 'team-b', false, '2026-01-02'::timestamp)
),
contact_private_data("contactId", "userId", rating, tags, status) AS (VALUES
  ('contact-1', 'user-a', 4, NULL::text, NULL::text),
  ('contact-1', 'user-b', 1, 'hidden', 'hidden')
)
`;

export function fixtureQuery(workspaceId = "workspace-a", userId = "user-a", contactId = "contact-1") {
  const query = contactDetailsQuery(workspaceId, userId, contactId);
  return ctes + query.text.replace(/\$(\d+)/g, (_, n) => "'" + String(query.values[Number(n) - 1]).replaceAll("'", "''") + "'");
}

if (process.argv.includes("--sql")) {
  console.log(fixtureQuery());
} else if (process.env.DATABASE_URL) {
  const [data] = await db.$queryRawUnsafe<ContactDetailsData[]>(fixtureQuery());
  assert.ok(data);
  assert.equal(data.contact.id, "contact-1");
  assert.deepEqual(data.contact.customValues, { "field-a": "" });
  assert.deepEqual(data.fields.map((f) => f.id), ["field-a"]);
  assert.deepEqual(data.myNotes.map((n) => n.id), ["mine"]);
  assert.deepEqual(data.orgNotes.map((n) => n.id), ["team"]);
  assert.deepEqual(data.privateData, { rating: 4, tags: "", status: "" });
  assert.equal((await db.$queryRawUnsafe<unknown[]>(fixtureQuery("workspace-b"))).length, 0);
  assert.equal((await db.$queryRawUnsafe<unknown[]>(fixtureQuery("workspace-a", "user-a", "' OR 1=1 --"))).length, 0);
  const [empty] = await db.$queryRawUnsafe<ContactDetailsData[]>(fixtureQuery("workspace-a", "user-a", "contact-2"));
  assert.deepEqual(empty?.myNotes, []);
  assert.deepEqual(empty?.orgNotes, []);
  assert.equal(empty?.privateData, null);
  console.log("Contact details SQL: isolation, notes, fields, empty data and hostile ID passed.");
  await db.$disconnect();
} else {
  // Parameterization guard still runs in CI without a database.
  const value = "' OR 1=1 --";
  const query = contactDetailsQuery("workspace-a", "user-a", value);
  assert.ok(!query.text.includes(value));
  assert.ok(query.values.includes(value));
  console.log("Contact details parameterization passed; SQL execution skipped (no DATABASE_URL).");
}
