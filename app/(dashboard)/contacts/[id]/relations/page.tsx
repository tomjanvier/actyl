import { Suspense } from "react";
import { notFound } from "next/navigation";
import { ContactRelationForm } from "@/components/contacts/contact-relation-form";
import { ContactRelationsList } from "@/components/contacts/contact-relations-list";
import { PageHeader } from "@/components/layout/page-header";
import { requireSession } from "@/lib/auth";
import { can } from "@/lib/constants";
import { contactHref } from "@/lib/contact-links";
import { getContactRelations, PRESIDENTIAL_PACK } from "@/lib/contact-relations";
import { db } from "@/lib/db";
import { getDisabledReferencePacks } from "@/lib/reference-pack-settings";
import { fullName } from "@/lib/utils";

export const metadata = { title: "Liens du contact" };

export default async function ContactRelationsPage({ params }: { params: Promise<{ id: string }> }) {
  const [session, { id }] = await Promise.all([requireSession(), params]);
  const { workspaceId } = session;
  const contact = await db.contact.findFirst({
    where: { id, workspaceId },
    select: { id: true, firstName: true, lastName: true, title: true, institution: true },
  });
  if (!contact) notFound();

  return (
    <>
      <PageHeader
        crumbs={[{ label: "Contacts", href: "/contacts" }, { label: fullName(contact), href: contactHref(id) }]}
        title={`Liens de ${fullName(contact)}`}
      />
      <div className="mx-auto max-w-5xl space-y-5 px-4 py-5 sm:px-7">
        <Suspense fallback={<p role="status" className="text-sm text-faint">Chargement des liens…</p>}>
          <Relations contactId={id} workspaceId={workspaceId} />
        </Suspense>
        {can(session.role, "contact:edit") && (
          <section id="ajouter-un-lien" className="scroll-mt-5">
            <Suspense fallback={<p role="status" className="text-sm text-faint">Chargement du formulaire…</p>}>
              <AddRelation contactId={id} workspaceId={workspaceId} />
            </Suspense>
          </section>
        )}
      </div>
    </>
  );
}

async function Relations({ contactId, workspaceId }: { contactId: string; workspaceId: string }) {
  const { isCandidate, team, related } = await getContactRelations(workspaceId, contactId);
  return (
    <>
      {isCandidate && (
        <section className="space-y-3 rounded-xl border border-line bg-raised p-4">
          <h2 className="text-base font-semibold text-fg">Équipe de campagne ({team.length})</h2>
          <ContactRelationsList links={team} empty="Aucun membre lié à cette campagne." />
        </section>
      )}
      <section className="space-y-3 rounded-xl border border-line bg-raised p-4">
        <h2 className="text-base font-semibold text-fg">Contacts liés ({related.length})</h2>
        <ContactRelationsList links={related} empty="Aucun contact lié à cette fiche." />
      </section>
    </>
  );
}

async function AddRelation({ contactId, workspaceId }: { contactId: string; workspaceId: string }) {
  const disabled = await getDisabledReferencePacks(workspaceId);
  const teams = disabled.has(PRESIDENTIAL_PACK) ? [] : await db.campaignTeam.findMany({
    where: {
      workspaceId,
      candidateContactId: { not: contactId },
      candidate: { workspaceId },
      list: { workspaceId, sourcePack: PRESIDENTIAL_PACK },
    },
    orderBy: [{ candidateName: "asc" }, { election: "desc" }],
    select: { id: true, candidateName: true, election: true },
  });
  return <ContactRelationForm key={contactId} contactId={contactId} teams={teams} />;
}
