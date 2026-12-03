"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { can } from "@/lib/constants";
import { contactHref, contactRelationsHref } from "@/lib/contact-links";
import { PRESIDENTIAL_PACK } from "@/lib/contact-relations";
import { db } from "@/lib/db";
import { getDisabledReferencePacks } from "@/lib/reference-pack-settings";

export type ContactRelationState = { error?: string; message?: string };

const relationInput = z.object({
  mode: z.enum(["contact", "campaign"]),
  targetId: z.string().trim().min(1).max(128),
  label: z.string().trim().max(120),
});

export async function addContactRelationAction(
  sourceId: string,
  _state: ContactRelationState,
  data: FormData,
): Promise<ContactRelationState> {
  const session = await getSession();
  if (!session || !can(session.role, "contact:edit")) return { error: "Permission refusée." };

  const parsed = relationInput.safeParse({
    mode: data.get("mode"),
    targetId: data.get("targetId"),
    label: data.get("label"),
  });
  if (!parsed.success) return { error: "Sélectionnez une fiche et vérifiez le libellé du lien." };

  const { mode, targetId, label } = parsed.data;
  const { workspaceId } = session;
  const source = await db.contact.findFirst({
    where: { id: sourceId, workspaceId },
    select: { id: true },
  });
  if (!source) return { error: "Fiche introuvable." };

  let relatedId: string;
  if (mode === "campaign") {
    const disabled = await getDisabledReferencePacks(workspaceId);
    if (disabled.has(PRESIDENTIAL_PACK)) return { error: "Le référentiel présidentiel est désactivé." };
    const team = await db.campaignTeam.findFirst({
      where: {
        id: targetId,
        workspaceId,
        list: { workspaceId, sourcePack: PRESIDENTIAL_PACK },
        candidateContactId: { not: source.id },
        candidate: { workspaceId },
      },
      select: { id: true, candidateContactId: true },
    });
    if (!team?.candidateContactId) return { error: "Équipe de campagne introuvable." };

    const { count } = await db.campaignTeamMember.createMany({
      data: { teamId: team.id, contactId: source.id, role: label || null },
      skipDuplicates: true,
    });
    if (!count) return { error: "Cette personne est déjà membre de cette campagne." };
    relatedId = team.candidateContactId;
    revalidatePath("/presidentielle");
  } else {
    if (label.length < 2) return { error: "Précisez le lien entre les deux personnes." };
    if (targetId === source.id) return { error: "Sélectionnez une autre personne." };
    const other = await db.contact.findFirst({
      where: { id: targetId, workspaceId },
      select: { id: true },
    });
    if (!other) return { error: "Contact introuvable." };

    const [contactId, relatedContactId] = source.id < other.id
      ? [source.id, other.id] as const
      : [other.id, source.id] as const;
    const { count } = await db.contactRelation.createMany({
      data: { workspaceId, contactId, relatedContactId, label },
      skipDuplicates: true,
    });
    if (!count) return { error: "Ces deux personnes sont déjà liées." };
    relatedId = other.id;
  }

  for (const id of [source.id, relatedId]) {
    revalidatePath(contactHref(id));
    revalidatePath(contactRelationsHref(id));
  }
  return { message: "Lien ajouté." };
}
