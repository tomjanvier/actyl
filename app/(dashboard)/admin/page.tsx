import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowUpRight, Building2, ClipboardList, LifeBuoy, UsersRound } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { accountRequestContributions } from "@/lib/account-request-contributions";
import { db } from "@/lib/db";
import { getLandingSettings } from "@/lib/landing-settings";
import { getSignupMode } from "@/lib/signup-mode";
import { PageHeader } from "@/components/layout/page-header";
import { AdminAccountRequests, AdminWorkspaces } from "@/components/settings/admin-view";
import { LandingSettingsForm } from "@/components/settings/settings-forms";
import { Button } from "@/components/ui/button";

export const metadata = {
  title: "Super administration",
  robots: { index: false, follow: false },
};

const sections = [
  { id: "apercu", label: "Vue d’ensemble", href: "/admin" },
  { id: "espaces", label: "Espaces", href: "/admin?section=espaces" },
  { id: "acces", label: "Demandes d’accès", href: "/admin?section=acces" },
  { id: "page-publique", label: "Page d’accueil", href: "/admin?section=page-publique" },
] as const;

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ section?: string | string[] }>;
}) {
  const session = await requireSession();
  if (!session.user.isSuperAdmin) notFound();

  const { section } = await searchParams;
  const activeSection = sections.find(({ id }) => id === section)?.id ?? "apercu";

  return (
    <>
      <PageHeader
        crumbs={[{ label: "Actyl" }, { label: "Administration" }]}
        title="Super administration"
        description="Espaces, demandes d’accès et configuration de la plateforme."
      />
      <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-7">
        <nav aria-label="Sections d’administration" className="flex flex-wrap gap-2">
          {sections.map(({ id, label, href }) => (
            <Button key={id} asChild variant={activeSection === id ? "secondary" : "outline"}>
              <Link href={href} aria-current={activeSection === id ? "page" : undefined} prefetch={false}>
                {label}
              </Link>
            </Button>
          ))}
        </nav>
        <Suspense key={activeSection} fallback={<p role="status" className="text-sm text-mut">Chargement…</p>}>
          {activeSection === "espaces" && <WorkspacesPanel currentWorkspaceId={session.workspaceId} />}
          {activeSection === "acces" && <AccessPanel />}
          {activeSection === "page-publique" && <LandingPanel />}
          {activeSection === "apercu" && <OverviewPanel />}
        </Suspense>
      </div>
    </>
  );
}

async function OverviewPanel() {
  const [requests, reports, proposals, workspaces, members] = await Promise.all([
    db.accountRequest.count({ where: { status: "PENDING" } }),
    db.feedbackReport.count({ where: { status: "OPEN" } }),
    db.listChangeProposal.count({ where: { status: "PENDING", list: { sourcePack: { not: null } } } }),
    db.workspace.count(),
    db.user.count({ where: { memberships: { some: {} } } }),
  ]);
  const queues = [
    { label: "Demandes d’accès en attente", count: requests, href: "/admin?section=acces", icon: UsersRound },
    { label: "Signalements ouverts", count: reports, href: "/admin/support", icon: LifeBuoy },
    { label: "Propositions à valider", count: proposals, href: "/admin/propositions", icon: ClipboardList },
  ];

  return (
    <>
      <section aria-labelledby="admin-queues-heading">
        <h2 id="admin-queues-heading" className="mb-3 text-base font-semibold text-fg">À traiter</h2>
        <ul className="grid gap-3 md:grid-cols-3">
          {queues.map(({ label, count, href, icon: Icon }) => (
            <li key={href}>
              <Link href={href} prefetch={false} className="crm-surface group flex h-full items-center gap-3 rounded-xl p-4 transition-colors hover:border-accent-ring focus-visible:outline-2 focus-visible:outline-accent-ring">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent-text">
                  <Icon aria-hidden="true" className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-fg">{label}</span>
                  <span className="mt-1 block text-2xl font-semibold tabular-nums text-fg">{count}</span>
                </span>
                <ArrowUpRight aria-hidden="true" className="size-4 shrink-0 text-faint motion-safe:transition-transform motion-safe:group-hover:-translate-y-0.5 motion-safe:group-hover:translate-x-0.5" />
              </Link>
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="admin-config-heading" className="crm-surface rounded-xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Building2 aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-faint" />
            <div>
              <h2 id="admin-config-heading" className="text-sm font-semibold text-fg">Plateforme</h2>
              <p className="mt-1 text-sm tabular-nums text-mut">
                {workspaces} {workspaces === 1 ? "espace" : "espaces"} · {members} {members === 1 ? "utilisateur" : "utilisateurs"}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild size="sm" variant="outline"><Link href="/settings?tab=import" prefetch={false}>Référentiels</Link></Button>
            <Button asChild size="sm" variant="outline"><Link href="/settings?tab=api" prefetch={false}>Intégrations</Link></Button>
          </div>
        </div>
      </section>
    </>
  );
}

async function WorkspacesPanel({ currentWorkspaceId }: { currentWorkspaceId: string }) {
  const workspaces = await db.workspace.findMany({
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      slug: true,
      memberships: {
        select: {
          user: { select: { id: true, name: true, email: true } },
          role: true,
        },
      },
      _count: { select: { contacts: true, campaigns: true, lists: true } },
    },
  });
  return <AdminWorkspaces workspaces={workspaces} currentWorkspaceId={currentWorkspaceId} />;
}

async function AccessPanel() {
  const [requests, signupMode] = await Promise.all([
    db.accountRequest.findMany({
      where: { status: "PENDING" },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        name: true,
        email: true,
        orgName: true,
        website: true,
        phone: true,
        createdAt: true,
      },
    }),
    getSignupMode(),
  ]);
  const contributions = await accountRequestContributions(requests.map(({ id }) => id));

  return (
    <AdminAccountRequests
      pending={requests.map((request) => ({
        ...request,
        monthlyContributionInterest: contributions.get(request.id)?.interest ?? null,
        monthlyContributionAmount: contributions.get(request.id)?.amount ?? null,
        createdAt: request.createdAt.toISOString(),
      }))}
      signupMode={signupMode}
    />
  );
}

async function LandingPanel() {
  return <LandingSettingsForm settings={await getLandingSettings()} />;
}
