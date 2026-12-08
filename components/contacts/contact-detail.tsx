import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ContactProfile } from "@/components/contacts/contact-profile";
import { ContactRelationsList } from "@/components/contacts/contact-relations-list";
import { PageHeader } from "@/components/layout/page-header";
import { EntityAvatar } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { requireSession, type SessionContext } from "@/lib/auth";
import { can } from "@/lib/constants";
import { contactHref, contactRelationsHref } from "@/lib/contact-links";
import { getContactRelations, PRESIDENTIAL_PACK } from "@/lib/contact-relations";
import { db } from "@/lib/db";
import { getDisabledReferencePacks } from "@/lib/reference-pack-settings";
import { getContactDetailsData } from "@/lib/contact-details-data";
import { measureContactStage } from "@/lib/contact-performance";
import { fullName } from "@/lib/utils";

export async function ContactDetail({ id, inPanel = false }: { id: string; inPanel?: boolean }) {
  const session = await measureContactStage("session", () => requireSession());
  const { workspaceId } = session;
  const data = await measureContactStage("details", () => getContactDetailsData(workspaceId, session.user.id, id));
  if (!data) notFound();
  const { contact, fields, myNotes, orgNotes, privateData } = data;
  // The optional political layer must not gate the contact and its notes.
  const political = measureContactStage("political", () => getPoliticalProfile(session, id));

  return (
    <>
      <PageHeader
        crumbs={inPanel ? undefined : [{ label: "Contacts", href: "/contacts" }, { label: "Fiche contact" }]}
        className={inPanel ? "pb-4 pr-14 pt-5" : undefined}
        title={(
          <span className="flex items-center gap-3">
            <span aria-hidden="true" className="flex shrink-0">
              <EntityAvatar name={fullName(contact)} color={contact.avatarColor} photoUrl={contact.photoUrl} size="lg" />
            </span>
            <span>{fullName(contact)}</span>
          </span>
        )}
        description={[contact.title, contact.institution].filter(Boolean).join(" · ") || undefined}
        actions={
          <>
            {inPanel && (
              <Button size="sm" variant="outline" asChild>
                <a href={contactHref(id)}>Ouvrir la fiche complète</a>
              </Button>
            )}
            {can(session.role, "contact:edit") && (
              <Button size="sm" asChild>
                <Link href={`${contactRelationsHref(id)}#ajouter-un-lien`}>Relier un contact</Link>
              </Button>
            )}
          </>
        }
      />
      <div className="mx-auto max-w-5xl space-y-5 px-4 py-5 sm:px-7">
        <Suspense fallback={<p role="status" className="text-sm text-faint">Chargement des liens…</p>}>
          <RelationsPreview contactId={id} workspaceId={workspaceId} />
        </Suspense>
        <ContactProfile
          key={id}
          contact={contact}
          fields={fields}
          myNotes={myNotes}
          orgNotes={orgNotes}
          myPrivateData={privateData ?? undefined}
          canEdit={can(session.role, "contact:edit")}
          canDelete={can(session.role, "campaign:delete")}
          political={political}
          canAddPoliticalPosition={can(session.role, "note:add")}
        />
      </div>
    </>
  );
}

async function RelationsPreview({ contactId, workspaceId }: { contactId: string; workspaceId: string }) {
  const { isCandidate, team, related } = await measureContactStage("relations", () => getContactRelations(workspaceId, contactId));
  const links = isCandidate ? team : related;
  return (
    <section className="space-y-3 rounded-xl border border-line bg-raised p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-fg">
          {isCandidate ? "Équipe de campagne" : "Contacts liés"} ({links.length})
        </h2>
        <Button size="sm" variant="outline" asChild>
          <Link href={contactRelationsHref(contactId)}>Voir tous les liens</Link>
        </Button>
      </div>
      <ContactRelationsList links={links.slice(0, 4)} empty={isCandidate ? "Aucun membre lié à cette campagne." : "Aucun contact lié à cette fiche."} />
    </section>
  );
}

async function getPoliticalProfile({ workspaceId, role, user }: SessionContext, contactId: string) {
  const disabled = await getDisabledReferencePacks(workspaceId);
  if (disabled.has(PRESIDENTIAL_PACK)) return;
  const team = await db.campaignTeam.findFirst({
    where: { workspaceId, candidateContactId: contactId, list: { workspaceId, sourcePack: PRESIDENTIAL_PACK } },
    orderBy: { id: "asc" },
    select: { id: true, candidateName: true, programUrl: true },
  });
  if (!team) return;

  const groups = await db.group.findMany({
    where: {
      workspaceId,
      ...(role === "ADMIN" ? {} : { members: { some: { membership: { userId: user.id } } } }),
    },
    orderBy: { name: "asc" },
    select: { id: true, name: true, color: true },
  });
  const positions = groups.length ? await db.politicalPosition.findMany({
    where: { workspaceId, teamId: team.id, groupId: { in: groups.map((group) => group.id) } },
    orderBy: { updatedAt: "desc" },
    select: { id: true, topic: true, summary: true, stance: true, authorId: true, group: { select: { name: true } } },
  }) : [];
  return {
    groups,
    profile: {
      teamId: team.id,
      candidateName: team.candidateName,
      programUrl: team.programUrl,
      positions: positions.map(({ authorId, group, ...position }) => ({
        ...position,
        groupName: group?.name ?? "Équipe non renseignée",
        canDelete: role === "ADMIN" || authorId === user.id,
      })),
    },
  };
}
