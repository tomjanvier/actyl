CREATE TABLE "contact_relations" (
    "workspaceId" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "relatedContactId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    CONSTRAINT "contact_relations_pkey" PRIMARY KEY ("workspaceId", "contactId", "relatedContactId"),
    CONSTRAINT "contact_relations_distinct_contacts" CHECK ("contactId" <> "relatedContactId"),
    CONSTRAINT "contact_relations_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "contact_relations_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "contacts"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "contact_relations_relatedContactId_fkey" FOREIGN KEY ("relatedContactId") REFERENCES "contacts"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "contact_relations_workspaceId_relatedContactId_idx" ON "contact_relations"("workspaceId", "relatedContactId");
