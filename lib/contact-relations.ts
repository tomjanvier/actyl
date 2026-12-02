import "server-only";
import { db } from "@/lib/db";
import { getDisabledReferencePacks } from "@/lib/reference-pack-settings";
import type { ContactRelations } from "@/components/contacts/types";

export const PRESIDENTIAL_PACK = "presidentielle-2027";

export const contactCardSelect = {
  id: true,
  firstName: true,
  lastName: true,
  title: true,
  institution: true,
  photoUrl: true,
  avatarColor: true,
} as const;

export async function getContactRelations(workspaceId: string, contactId: string): Promise<ContactRelations> {
  const campaignRelations = getDisabledReferencePacks(workspaceId).then(async (disabled) => {
    if (disabled.has(PRESIDENTIAL_PACK)) return { isCandidate: false, team: [], related: [] };

    const teamWhere = { workspaceId, list: { workspaceId, sourcePack: PRESIDENTIAL_PACK } };
    const [teams, memberships] = await Promise.all([
      db.campaignTeam.findMany({
        where: { ...teamWhere, candidateContactId: contactId },
        select: {
          id: true,
          members: {
            where: { contactId: { not: contactId }, contact: { workspaceId } },
            orderBy: [{ contact: { lastName: "asc" } }, { contact: { firstName: "asc" } }],
            select: { id: true, role: true, involvement: true, contact: { select: contactCardSelect } },
          },
        },
      }),
      db.campaignTeamMember.findMany({
        where: { contactId, team: { ...teamWhere, candidateContactId: { not: contactId }, candidate: { workspaceId } } },
        orderBy: { team: { candidateName: "asc" } },
        select: {
          id: true,
          role: true,
          involvement: true,
          team: { select: { candidate: { select: contactCardSelect } } },
        },
      }),
    ]);
    return {
      isCandidate: teams.length > 0,
      team: teams.flatMap((team) => team.members.map(({ id, contact, role, involvement }) => ({
        key: id, contact, label: role || involvement || "Membre de la campagne",
      }))),
      related: memberships.flatMap(({ id, team, role, involvement }) => {
        if (!team.candidate) return [];
        const position = role || involvement;
        return [{
          key: id, contact: team.candidate,
          label: position ? `Membre de sa campagne · ${position}` : "Membre de sa campagne",
        }];
      }),
    };
  });

  const [campaign, relations] = await Promise.all([
    campaignRelations,
    db.contactRelation.findMany({
      where: {
        workspaceId,
        OR: [{ contactId }, { relatedContactId: contactId }],
        contact: { workspaceId },
        relatedContact: { workspaceId },
      },
      orderBy: [{ contactId: "asc" }, { relatedContactId: "asc" }],
      select: {
        label: true,
        contact: { select: contactCardSelect },
        relatedContact: { select: contactCardSelect },
      },
    }),
  ]);

  return {
    ...campaign,
    related: [...campaign.related, ...relations.map(({ label, contact, relatedContact }) => {
      const other = contact.id === contactId ? relatedContact : contact;
      return { key: `contact:${other.id}`, contact: other, label };
    })],
  };
}
