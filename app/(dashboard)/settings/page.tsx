import { db } from "@/lib/db";
import { requireSession } from "@/lib/auth";
import { ROLE_META, ROLES, can } from "@/lib/constants";
import { getSignupMode } from "@/lib/signup-mode";
import { getSegmentsConfig } from "@/lib/flags";
import { getNewsletterConfig, maskApiKey } from "@/lib/newsletter";
import { PageHeader } from "@/components/layout/page-header";
import { SettingsView } from "@/components/settings/settings-view";
import { REFERENCE_PACKS } from "@/lib/datasets/reference-packs";
import { getDisabledReferencePacks } from "@/lib/reference-pack-settings";
import { getLandingSettings } from "@/lib/landing-settings";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";

export const metadata = { title: "Paramètres" };

function isMissingInvitationTable(error: unknown) {
  if (!(error instanceof Error)) return false;
  const code = "code" in error ? String(error.code) : "";
  return code === "P2021" ||
    (/workspace_invitations/i.test(error.message) && /does not exist|n'existe pas/i.test(error.message));
}

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const session = await requireSession();
  const { tab } = await searchParams;
  const invitationsQuery = session.role === "ADMIN"
    ? db.workspaceInvitation.findMany({
        where: { workspaceId: session.workspaceId },
        orderBy: { createdAt: "desc" },
        select: { id: true, email: true, name: true, role: true, createdAt: true, expiresAt: true },
      }).catch((error: unknown) => {
        if (!isMissingInvitationTable(error)) throw error;
        console.error("[settings] Invitation table is unavailable for this database.");
        return null;
      })
    : Promise.resolve([]);

  const [
    fields,
    groups,
    memberships,
    invitations,
    apiTokens,
    segments,
    newsletter,
    requests,
    signupMode,
    installedReferenceLists,
    disabledReferencePacks,
    workspaces,
    landingSettings,
    oidcClients,
    jobTitles,
  ] =
    await Promise.all([
      db.customField.findMany({
        where: { workspaceId: session.workspaceId },
        orderBy: { position: "asc" },
      }),
      db.group.findMany({
        where: { workspaceId: session.workspaceId },
        orderBy: { createdAt: "asc" },
        include: {
          members: {
            include: {
              membership: {
                include: { user: { select: { id: true, name: true, email: true } } },
              },
            },
          },
          _count: { select: { campaigns: true } },
        },
      }),
      db.membership.findMany({
        where: { workspaceId: session.workspaceId },
        orderBy: { createdAt: "asc" },
        include: {
          user: { select: { id: true, name: true, email: true, jobTitle: true } },
          groups: { include: { group: { select: { name: true } } } },
        },
      }),
      invitationsQuery,
      session.role === "ADMIN" ? db.apiToken.findMany({
        where: { workspaceId: session.workspaceId },
        orderBy: { createdAt: "desc" },
        select: { id: true, name: true, prefix: true, revokedAt: true, lastUsedAt: true, createdAt: true },
      }) : Promise.resolve([]),
      getSegmentsConfig(session.workspaceId),
      getNewsletterConfig(session.workspaceId),
      session.user.isSuperAdmin
        ? db.accountRequest.findMany({
            where: { status: "PENDING" },
            orderBy: { createdAt: "desc" },
            // Les anciennes bases peuvent ne pas encore exposer les champs
            // indicatifs de cotisation ; ne pas bloquer /settings pour autant.
            select: {
              id: true,
              name: true,
              email: true,
              orgName: true,
              website: true,
              phone: true,
              status: true,
              createdAt: true,
            },
          })
      : Promise.resolve([]),
    getSignupMode(),
    db.sharedList.findMany({
      where: { workspaceId: session.workspaceId, sourcePack: { not: null } },
      select: { sourcePack: true },
    }),
    getDisabledReferencePacks(session.workspaceId),
    session.user.isSuperAdmin
      ? db.workspace.findMany({
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            name: true,
            slug: true,
            createdAt: true,
            monthlyContributionInterest: true,
            monthlyContributionAmount: true,
            _count: { select: { memberships: true } },
          },
        })
      : Promise.resolve([]),
    getLandingSettings(),
    session.user.isSuperAdmin
      ? db.oidcClient.findMany({
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            clientId: true,
            name: true,
            redirectUris: true,
            revokedAt: true,
            createdAt: true,
            _count: { select: { tokens: true } },
          },
        })
      : Promise.resolve([]),
      db.jobTitle.findMany({ orderBy: { name: "asc" }, select: { name: true } }),
  ]);

  return (
    <>
      <PageHeader
        crumbs={[{ label: "Actyl" }, { label: "Paramètres" }]}
        title="Paramètres de l'espace"
        description={`${session.workspaceName} — configurez le schéma de données, les équipes et les accès.`}
        actions={
          <Link
            href={`/association/${session.workspaceSlug}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-line bg-card px-3 text-xs font-medium text-fg transition-colors hover:bg-hover"
          >
            Page publique <ArrowUpRight className="size-3.5" />
          </Link>
        }
      />
      {invitations === null && (
        <p role="status" className="mx-4 mt-4 rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-[13px] leading-relaxed text-fg sm:mx-7">
          La gestion des invitations est temporairement indisponible. Les autres paramètres restent accessibles.
        </p>
      )}
      <SettingsView
        initialTab={tab ?? null}
        role={session.role}
        isAdmin={session.role === "ADMIN"}
        isSuperAdmin={session.user.isSuperAdmin}
        canImportContacts={can(session.role, "contact:create")}
        currentUserId={session.user.id}
        currentUser={{
          id: session.user.id,
          name: session.user.name,
          email: session.user.email,
          jobTitle: session.user.jobTitle,
        }}
        jobTitles={jobTitles.map((job) => job.name)}
        fields={fields.map((f) => ({
          id: f.id,
          label: f.label,
          type: f.type,
          options: f.options,
          showInTable: f.showInTable,
        }))}
        groups={groups.map((g) => ({
          id: g.id,
          name: g.name,
          description: g.description,
          color: g.color,
          campaignCount: g._count.campaigns,
          members: g.members.map((m) => ({
            groupMemberId: m.id,
            membershipId: m.membershipId,
            name: m.membership.user.name,
            email: m.membership.user.email,
          })),
        }))}
        members={memberships.map((m) => ({
          membershipId: m.id,
          userId: m.user.id,
          name: m.user.name,
          email: m.user.email,
          jobTitle: m.user.jobTitle,
          role: (ROLES.includes(m.role as never) ? m.role : "MEMBER") as
            | "ADMIN"
            | "CAMPAIGNER"
            | "MEMBER"
            | "OBSERVER",
          groups: m.groups.map((gm) => gm.group.name),
        }))}
        invitations={(invitations ?? []).map((invitation) => ({
          ...invitation,
          createdAt: invitation.createdAt.toISOString(),
          expiresAt: invitation.expiresAt.toISOString(),
        }))}
        roleMeta={ROLE_META}
        canManageGroups={can(session.role, "campaign:create")}
        signupMode={signupMode}
        pendingRequests={requests.map((r) => ({
          id: r.id,
          name: r.name,
          email: r.email,
          orgName: r.orgName,
          website: r.website,
          phone: r.phone,
          monthlyContributionInterest: null,
          monthlyContributionAmount: null,
          createdAt: r.createdAt.toISOString(),
        }))}
        apiTokens={apiTokens.map((t) => ({
          id: t.id,
          name: t.name,
          prefix: t.prefix,
          revoked: !!t.revokedAt,
          lastUsedAt: t.lastUsedAt?.toISOString() ?? null,
          createdAt: t.createdAt.toISOString(),
        }))}
        segments={segments}
        referencePacks={REFERENCE_PACKS.map((pack) => ({
          ...pack,
          installed: installedReferenceLists.some(
            (list) => list.sourcePack === pack.key,
          ),
          enabled: !disabledReferencePacks.has(pack.key),
        }))}
        newsletter={{
          enabled: newsletter.enabled,
          apiKeyMasked: maskApiKey(newsletter.apiKey),
          listId: newsletter.listId,
        }}
        workspaces={workspaces.map((workspace) => ({
          id: workspace.id,
          name: workspace.name,
          slug: workspace.slug,
          memberCount: workspace._count.memberships,
          monthlyContributionInterest: workspace.monthlyContributionInterest,
          monthlyContributionAmount: workspace.monthlyContributionAmount,
          createdAt: workspace.createdAt.toISOString(),
        }))}
        landingSettings={landingSettings}
        oidcClients={oidcClients.map((client) => ({
          id: client.id,
          clientId: client.clientId,
          name: client.name,
          redirectUris: client.redirectUris.split("\n").filter(Boolean),
          revokedAt: client.revokedAt?.toISOString() ?? null,
          createdAt: client.createdAt.toISOString(),
          tokenCount: client._count.tokens,
        }))}
      />
    </>
  );
}
