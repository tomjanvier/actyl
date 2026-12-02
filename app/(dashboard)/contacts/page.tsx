import { redirect } from "next/navigation";
import { contactFilters, contactSearchWhere, requestedPage, type ContactFilters } from "@/lib/crm-filters";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/auth";
import { can, CONTACT_CATEGORY_LABELS, type ContactCategory } from "@/lib/constants";
import { getSegmentsConfig } from "@/lib/flags";
import { getNewsletterConfig } from "@/lib/newsletter";
import { PageHeader } from "@/components/layout/page-header";
import { ContactsView } from "@/components/contacts/contacts-view";
import { getDisabledReferencePacks } from "@/lib/reference-pack-settings";
import { contactHref } from "@/lib/contact-links";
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
  const params = await searchParams;
  if (typeof params.contact === "string" && params.contact) redirect(contactHref(params.contact));
  const session = await requireSession();
  const filters = contactFilters(params);
  const {
    category,
    commission,
    page: pageParam,
    list: requestedListId,
    unlisted,
    mandate,
  } = params;
  const [segments, newsletter, directoryLists, disabledReferencePacks, fields] = await Promise.all([
    getSegmentsConfig(session.workspaceId),
    getNewsletterConfig(session.workspaceId),
    db.sharedList.findMany({
      where: { workspaceId: session.workspaceId },
      orderBy: { name: "asc" },
      select: { id: true, name: true, sourcePack: true },
    }),
    getDisabledReferencePacks(session.workspaceId),
    db.customField.findMany({
      where: { workspaceId: session.workspaceId },
      orderBy: { position: "asc" },
      select: { id: true, label: true, name: true, type: true, options: true },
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

  const requested = requestedPage(pageParam);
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
          level: true,
          stance: true,
          influenceScore: true,
          photoUrl: true,
          avatarColor: true,
          newsletterStatus: newsletterEnabled ? true : false,
          customValues: {
            select: { fieldId: true, value: true },
          },
        },
      });
  const [requestedContacts, total, facets] = await Promise.all([
      loadContacts(requested),
      db.contact.count({ where }),
      db.contact.groupBy({
        by: ["party", "institution"],
        where: baseWhere,
      }),
    ]);
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(requested, pageCount);
  const contacts = page === requested ? requestedContacts : await loadContacts(page);

  const contactIds = contacts.map((contact) => contact.id);
  const [privateTags, emailCounts] = contactIds.length
    ? await Promise.all([
        db.contactPrivateData.findMany({
          where: { userId: session.user.id, contactId: { in: contactIds } },
          select: { contactId: true, tags: true },
        }),
        db.sentEmail.groupBy({
          by: ["contactId"],
          where: { contactId: { in: contactIds } },
          _count: { id: true },
        }),
      ])
    : [[], []] as const;

  const emailCountMap = new Map(
    emailCounts.map((row) => [row.contactId, row._count.id]),
  );

  const serialized = contacts.map((c) => ({
    ...c,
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
        fields={fields}
        privateTags={Object.fromEntries(privateTags.map(({ contactId, tags }) => [contactId, tags]))}
        canEdit={can(session.role, "contact:create")}
        canDelete={can(session.role, "campaign:delete")}
        canNewsletter={can(session.role, "email:send")}
        extendedDirectory={enabledCategories.size > 1}
        newsletterEnabled={newsletterEnabled}
        lists={visibleLists.map((list) => ({ id: list.id, name: list.name }))}
        activeListId={activeList?.id ?? ""}
        onlyUnlisted={onlyUnlisted}
        formerMandate={formerMandate}
        pagination={{ page, pageCount, total }}
      />
    </>
  );
}
