import { contactFilters, contactSearchWhere, requestedPage, type ContactFilters } from "@/lib/crm-filters";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/auth";
import { can, CONTACT_CATEGORY_LABELS, type ContactCategory } from "@/lib/constants";
import { getSegmentsConfig } from "@/lib/flags";
import { getNewsletterConfig } from "@/lib/newsletter";
import { PageHeader } from "@/components/layout/page-header";
import { ContactsView } from "@/components/contacts/contacts-view";
import { getDisabledReferencePacks } from "@/lib/reference-pack-settings";
import type { ReferencePackKey } from "@/lib/datasets/reference-packs";

export const metadata = { title: "Contacts" };

const PAGE_SIZE = 100;

export default async function ContactsPage({
  searchParams,
}: {
  searchParams: Promise<Partial<ContactFilters> & {
    commission?: string;
    category?: string;
    page?: string;
    list?: string;
    unlisted?: string;
    mandate?: string;
    contact?: string;
  }>;
}) {
  const session = await requireSession();
  const params = await searchParams;
  const filters = contactFilters(params);
  const {
    category,
    commission,
    page: pageParam,
    list: requestedListId,
    contact: initialContactId,
    unlisted,
    mandate,
  } = params;
  const [segments, newsletter, directoryLists, disabledReferencePacks, groups] = await Promise.all([
    getSegmentsConfig(session.workspaceId),
    getNewsletterConfig(session.workspaceId),
    db.sharedList.findMany({
      where: { workspaceId: session.workspaceId },
      orderBy: { name: "asc" },
      select: { id: true, name: true, sourcePack: true },
    }),
    getDisabledReferencePacks(session.workspaceId),
    db.group.findMany({
      where: {
        workspaceId: session.workspaceId,
        ...(session.role === "ADMIN"
          ? {}
          : { members: { some: { membership: { userId: session.user.id } } } }),
      },
      orderBy: { name: "asc" },
      select: { id: true, name: true, color: true },
    }),
  ]);
  const visibleLists = directoryLists.filter(
    (list) =>
      !list.sourcePack ||
      !disabledReferencePacks.has(list.sourcePack as ReferencePackKey),
  );
  const activeList = visibleLists.find((list) => list.id === requestedListId);
  const onlyUnlisted = unlisted === "1";
  const formerMandate = mandate === "former";
  const enabledCategories = new Set([
    "DECISION_MAKER",
    "NGO_PROFESSIONAL",
    ...(segments.members ? ["MEMBER"] : []),
    ...(segments.volunteers ? ["VOLUNTEER"] : []),
    ...(segments.donors ? ["DONOR"] : []),
    ...(segments.supporters ? ["SUPPORTER"] : []),
  ]);
  // N'applique le filtre que si le segment est actif et reconnu.
  const activeCategory =
    category && enabledCategories.has(category) ? category : null;

  // La pagination serveur limite la réponse à cent contacts.
  let requested = requestedPage(pageParam);
  const activeCommission = commission && commission.length <= 300 ? commission : "";
  const newsletterEnabled = newsletter.enabled;
  const baseWhere = {
    workspaceId: session.workspaceId,
    ...(activeCommission ? { customValues: { some: { field: { workspaceId: session.workspaceId, name: "commission" }, OR: [{ value: { contains: JSON.stringify(activeCommission) } }, { value: activeCommission }] } } } : {}),
    ...(activeCategory ? { category: activeCategory } : {}),
    ...(activeList
      ? { listItems: { some: { listId: activeList.id } } }
      : onlyUnlisted
        ? { listItems: { none: {} } }
        : {}),
    ...(formerMandate
      ? {
          OR: [
            { sourceSystem: { in: ["assemblee-nationale-anciens", "senat-anciens", "parlement-europeen-anciens"] } },
            { title: { contains: "ancien", mode: "insensitive" as const } },
            { title: { contains: "ancienne", mode: "insensitive" as const } },
            { title: { contains: "ex-déput", mode: "insensitive" as const } },
            { title: { contains: "ex-sénat", mode: "insensitive" as const } },
          ],
        }
      : {}),
  };

  const where = { ...baseWhere, ...contactSearchWhere(filters, newsletterEnabled) };
  // Les liens des listes et des équipes doivent ouvrir la fiche, même hors page 1.
  if (initialContactId) {
    const target = await db.contact.findFirst({
      where: { ...where, id: initialContactId },
      select: { id: true, firstName: true, lastName: true },
    });
    if (target) {
      const preceding = await db.contact.count({ where: {
        AND: [where, { OR: [
          { lastName: { lt: target.lastName } },
          { lastName: target.lastName, firstName: { lt: target.firstName } },
          { lastName: target.lastName, firstName: target.firstName, id: { lt: target.id } },
        ] }],
      } });
      requested = Math.floor(preceding / PAGE_SIZE) + 1;
    }
  }
  const loadContacts = (page: number) => db.contact.findMany({
        where,
        orderBy: [{ lastName: "asc" }, { firstName: "asc" }, { id: "asc" }],
        take: PAGE_SIZE,
        skip: (page - 1) * PAGE_SIZE,
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          phone: true,
          title: true,
          institution: true,
          party: true,
          region: true,
          category: true,
          level: true,
          stance: true,
          influenceScore: true,
          bio: true,
          photoUrl: true,
          themes: true,
          twitter: true,
          linkedin: true,
          website: true,
          avatarColor: true,
          createdAt: true,
          updatedAt: true,
          newsletterStatus: newsletterEnabled ? true : false,
          newsletterSyncedAt: newsletterEnabled ? true : false,
          customValues: {
            select: { fieldId: true, value: true, field: { select: { name: true } } },
          },
        },
      });
  const [requestedContacts, total, fields, facets] = await Promise.all([
      loadContacts(requested),
      db.contact.count({ where }),
      db.customField.findMany({
        where: { workspaceId: session.workspaceId },
        orderBy: { position: "asc" },
      }),
      db.contact.findMany({
        where: baseWhere,
        select: { party: true, institution: true },
        distinct: ["party", "institution"],
      }),
    ]);
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(requested, pageCount);
  const contacts = page === requested ? requestedContacts : await loadContacts(page);

  const contactIds = contacts.map((contact) => contact.id);
  const groupIds = groups.map((group) => group.id);
  const [myNotes, myPrivateData, orgNoteRows, emailCounts, candidateTeams] = contactIds.length
    ? await Promise.all([
      db.privateNote.findMany({
        where: {
          authorId: session.user.id,
          contactId: { in: contactIds },
        },
        orderBy: [{ pinned: "desc" }, { createdAt: "desc" }],
        select: { id: true, contactId: true, body: true, pinned: true, createdAt: true },
      }),
      db.contactPrivateData.findMany({
        where: { userId: session.user.id, contactId: { in: contactIds } },
        select: { contactId: true, rating: true, tags: true, status: true },
      }),
      db.orgNote.findMany({
        where: { workspaceId: session.workspaceId, contactId: { in: contactIds } },
        orderBy: [{ pinned: "desc" }, { createdAt: "desc" }],
        select: { id: true, contactId: true, authorName: true, body: true, pinned: true, createdAt: true },
      }),
      db.sentEmail.groupBy({
        by: ["contactId"],
        where: { contactId: { in: contactIds } },
        _count: { id: true },
      }),
      disabledReferencePacks.has("presidentielle-2027") ? [] : db.campaignTeam.findMany({
        where: {
          workspaceId: session.workspaceId,
          candidateContactId: { in: contactIds },
          list: { sourcePack: "presidentielle-2027" },
        },
        select: {
          id: true,
          candidateName: true,
          candidateContactId: true,
          programUrl: true,
          members: {
            where: { contact: { workspaceId: session.workspaceId } },
            orderBy: [{ contact: { lastName: "asc" } }, { contact: { firstName: "asc" } }],
            select: {
              role: true,
              contact: {
                select: {
                  id: true,
                  firstName: true,
                  lastName: true,
                  title: true,
                  institution: true,
                },
              },
            },
          },
          positions: {
            where: { groupId: { in: groupIds } },
            orderBy: { updatedAt: "desc" },
            select: {
              id: true,
              topic: true,
              summary: true,
              stance: true,
              authorId: true,
              group: { select: { name: true } },
            },
          },
        },
      }),
    ])
    : [[], [], [], [], []] as const;

  const emailCountMap = new Map(
    emailCounts.map((row) => [row.contactId, row._count.id]),
  );

  const serialized = contacts.map((c) => ({
    ...c,
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
    newsletterStatus: (c as { newsletterStatus?: string | null }).newsletterStatus ?? null,
    newsletterSyncedAt:
      (c as { newsletterSyncedAt?: Date | null }).newsletterSyncedAt?.toISOString() ?? null,
    customValues: Object.fromEntries(
      c.customValues.map((cv) => [cv.fieldId, cv.value ?? ""]),
    ),
    emailsReceived: emailCountMap.get(c.id) ?? 0,
  }));

  return (
    <>
      <PageHeader
        crumbs={[{ label: "Actyl" }, { label: "Contacts" }]}
        title={
          activeList
            ? activeList.name
            : activeCategory
            ? CONTACT_CATEGORY_LABELS[activeCategory as ContactCategory]
            : enabledCategories.size > 1
              ? "Répertoire"
              : "Annuaire des décideurs"
        }
        description={
          activeList
            ? `${total.toLocaleString("fr-FR")} contact(s) dans cette liste partagée. Ouvrez une fiche pour la modifier ou proposer une correction.`
            : activeCategory
            ? `Segment ${CONTACT_CATEGORY_LABELS[activeCategory as ContactCategory].toLowerCase()} — ${total.toLocaleString("fr-FR")} fiche(s). Vos notes et évaluations personnelles restent privées.`
            : enabledCategories.size > 1
              ? `Toute votre base (${total.toLocaleString("fr-FR")} fiches) — décideurs, ONG et société civile, adhérent·e·s, bénévoles, donateur·ice·s et soutiens. Vos notes et évaluations personnelles restent privées.`
              : `Base centralisée et partagée (${total.toLocaleString("fr-FR")} fiches) : parlementaires, exécutifs, secteur privé, presse. Vos notes et évaluations personnelles restent privées.`
        }
      />
      <ContactsView
        key={JSON.stringify([filters, activeList?.id, activeCommission, onlyUnlisted, formerMandate, activeCategory, page])}
        filters={filters}
        parties={[...new Set(facets.flatMap(row => row.party ? [row.party] : []))].sort()}
        institutions={[...new Set(facets.flatMap(row => row.institution ? [row.institution] : []))].sort()}
        activeCommission={activeCommission}
        contacts={serialized}
        fields={fields.map((f) => ({
          id: f.id,
          label: f.label,
          name: f.name,
          type: f.type,
          options: f.options,
        }))}
        notes={myNotes.map((n) => ({
          ...n,
          createdAt: n.createdAt.toISOString(),
        }))}
        orgNotes={orgNoteRows.map((n) => ({
          id: n.id,
          contactId: n.contactId,
          authorName: n.authorName,
          body: n.body,
          pinned: n.pinned,
          createdAt: n.createdAt.toISOString(),
        }))}
        privateData={Object.fromEntries(
          myPrivateData.map((p) => [
            p.contactId,
            { rating: p.rating, tags: p.tags ?? "", status: p.status ?? "" },
          ]),
        )}
        canEdit={can(session.role, "contact:create")}
        canDelete={can(session.role, "campaign:delete")}
        canNewsletter={can(session.role, "email:send")}
        extendedDirectory={enabledCategories.size > 1}
        newsletterEnabled={newsletterEnabled}
        lists={visibleLists.map((list) => ({ id: list.id, name: list.name }))}
        activeListId={activeList?.id ?? ""}
        onlyUnlisted={onlyUnlisted}
        formerMandate={formerMandate}
        initialContactId={initialContactId ?? null}
        candidateProfiles={Object.fromEntries(
          candidateTeams.flatMap((team) =>
            team.candidateContactId
              ? [[team.candidateContactId, {
                  teamId: team.id,
                  candidateName: team.candidateName,
                  programUrl: team.programUrl,
                  members: team.members.filter((member) => member.contact.id !== team.candidateContactId).map((member) => ({
                    contactId: member.contact.id,
                    firstName: member.contact.firstName,
                    lastName: member.contact.lastName,
                    title: member.contact.title,
                    institution: member.contact.institution,
                    role: member.role,
                  })),
                  positions: team.positions.map((position) => ({
                    id: position.id,
                    topic: position.topic,
                    summary: position.summary,
                    stance: position.stance,
                    groupName: position.group?.name ?? "Équipe non renseignée",
                    canDelete:
                      session.role === "ADMIN" || position.authorId === session.user.id,
                  })),
                }]]
              : [],
          ),
        )}
        politicalGroups={groups}
        canAddPoliticalPosition={can(session.role, "note:add") && groups.length > 0}
        pagination={{ page, pageCount, total }}
      />
    </>
  );
}
