import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireSession, getUserMemberships, type SessionContext } from "@/lib/auth";
import { getSegmentsConfig } from "@/lib/flags";
import { TooltipProvider } from "@/components/ui/controls";
import { Sidebar } from "@/components/layout/sidebar";
import { getDisabledReferencePacks } from "@/lib/reference-pack-settings";
import { getListShortcutIds } from "@/lib/list-shortcuts";
import { FeedbackWidget } from "@/components/feedback/feedback-widget";
import type { ReferencePackKey } from "@/lib/datasets/reference-packs";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requireSession();

  return (
    <TooltipProvider>
      <div className="flex min-h-screen">
        <Suspense fallback={<div aria-hidden className="hidden h-dvh w-56 shrink-0 border-r border-line bg-sidebar md:block" />}>
          <DashboardSidebar session={session} />
        </Suspense>
        <main className="min-w-0 flex-1">{children}</main>
        <FeedbackWidget />
      </div>
    </TooltipProvider>
  );
}

async function DashboardSidebar({ session }: { session: SessionContext }) {
  const pinnedListsPromise = getListShortcutIds(session.workspaceId, session.user.id)
    .then(async (shortcutIds) => {
      if (!shortcutIds.length) return [];
      const lists = await db.sharedList.findMany({
        where: { workspaceId: session.workspaceId, id: { in: shortcutIds } },
        select: { id: true, name: true, sourcePack: true },
      });
      const listsById = new Map(lists.map((list) => [list.id, list]));
      return shortcutIds.flatMap((id) => listsById.get(id) ?? []);
    });

  const [memberships, segments, pinnedCampaigns, pinnedLists, disabledPacks, presidentialList, categoryCounts] = await Promise.all([
    getUserMemberships(session.user.id),
    getSegmentsConfig(session.workspaceId),
    db.campaign.findMany({
      where: {
        OR: [
          { workspaceId: session.workspaceId, pinned: true },
          { shares: { some: { workspaceId: session.workspaceId, pinned: true } } },
        ],
      },
      orderBy: { name: "asc" },
      select: { id: true, slug: true, name: true, emoji: true },
      take: 8,
    }),
    pinnedListsPromise,
    getDisabledReferencePacks(session.workspaceId),
    db.sharedList.findFirst({
      where: { workspaceId: session.workspaceId, sourcePack: "presidentielle-2027" },
      select: { id: true },
    }),
    db.contact.groupBy({ by: ["category"], where: { workspaceId: session.workspaceId }, _count: { _all: true } }),
  ]);
  const visiblePinnedLists = pinnedLists.filter(
    (list) => !list.sourcePack || !disabledPacks.has(list.sourcePack as ReferencePackKey),
  );
  const workspaces = memberships.map((m) => ({
    id: m.workspace.id,
    name: m.workspace.name,
    slug: m.workspace.slug,
    logoEmoji: m.workspace.logoEmoji,
    role: m.role,
  }));

  // Une requête groupée alimente les compteurs de segments du menu.
  const counts = Object.fromEntries(
    categoryCounts.map((c) => [c.category, c._count._all]),
  );

  return (
    <Sidebar
      workspace={{
        id: session.workspaceId,
        name: session.workspaceName,
        slug: session.workspaceSlug,
        logoEmoji: session.logoEmoji,
        role: session.role,
      }}
      workspaces={workspaces}
      userName={session.user.name}
      isSuperAdmin={session.user.isSuperAdmin}
      pinnedCampaigns={pinnedCampaigns}
      pinnedLists={visiblePinnedLists}
      presidentialEnabled={
        !!presidentialList && !disabledPacks.has("presidentielle-2027")
      }
      directorySegments={[
              { key: "", label: "Tout le répertoire", count: categoryCounts.reduce((n, c) => n + c._count._all, 0) },
              { key: "DECISION_MAKER", label: "Décideur·e·ses", count: counts.DECISION_MAKER ?? 0 },
              ...(segments.members ? [{ key: "MEMBER", label: "Adhérent·e·s", count: counts.MEMBER ?? 0 }] : []),
              ...(segments.volunteers ? [{ key: "VOLUNTEER", label: "Bénévoles", count: counts.VOLUNTEER ?? 0 }] : []),
              ...(segments.donors ? [{ key: "DONOR", label: "Donateur·ice·s", count: counts.DONOR ?? 0 }] : []),
              ...(segments.supporters ? [{ key: "SUPPORTER", label: "Soutiens", count: counts.SUPPORTER ?? 0 }] : []),
              { key: "NGO_PROFESSIONAL", label: "ONG & société civile", count: counts.NGO_PROFESSIONAL ?? 0 },
            ]}
    />
  );
}
