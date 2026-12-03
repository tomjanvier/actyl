import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/auth";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { FeedbackInbox } from "@/components/feedback/feedback-inbox";

export const metadata = {
  title: "Signalements",
  robots: { index: false, follow: false },
};

const statuses = [
  { id: "ouverts", label: "Ouverts", filter: "OPEN" },
  { id: "resolus", label: "Résolus", filter: "RESOLVED" },
  { id: "tous", label: "Tous", filter: undefined },
] as const;
const pageSize = 25;

function supportHref(status: (typeof statuses)[number]["id"], page = 1) {
  const params = new URLSearchParams();
  if (status !== "ouverts") params.set("statut", status);
  if (page > 1) params.set("page", String(page));
  return params.size ? `/admin/support?${params}` : "/admin/support";
}

export default async function FeedbackSupportPage({
  searchParams,
}: {
  searchParams: Promise<{ statut?: string | string[]; page?: string | string[] }>;
}) {
  const session = await requireSession();
  if (session.role !== "ADMIN" && !session.user.isSuperAdmin) notFound();

  const params = await searchParams;
  const status = statuses.find(({ id }) => id === params.statut) ?? statuses[0];
  const requestedPage = typeof params.page === "string" && /^[1-9]\d{0,6}$/.test(params.page)
    ? Number(params.page)
    : 1;
  const reports = await db.feedbackReport.findMany({
    where: {
      ...(session.user.isSuperAdmin ? {} : { workspaceId: session.workspaceId }),
      status: status.filter,
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (requestedPage - 1) * pageSize,
    take: pageSize + 1,
    select: {
      id: true,
      category: true,
      title: true,
      description: true,
      expected: true,
      observed: true,
      steps: true,
      pagePath: true,
      deviceInfo: true,
      status: true,
      githubSyncState: true,
      githubSyncNote: true,
      githubIssueUrl: true,
      resolvehqTicketUrl: true,
      resolvehqSyncState: true,
      resolvehqSyncNote: true,
      lastReplyAt: true,
      lastReplyMessage: true,
      createdAt: true,
      user: { select: { name: true, email: true } },
      workspace: { select: { name: true } },
    },
  });

  return (
    <>
      <PageHeader
        crumbs={[
          { label: "Actyl" },
          ...(session.user.isSuperAdmin ? [{ label: "Administration", href: "/admin" }] : []),
          { label: "Support" },
        ]}
        title="Signalements"
        description="Bugs, questions et idées envoyés depuis l’application. Les tickets complets créent une issue GitHub automatiquement."
      />
      <nav aria-label="Statut des signalements" className="mx-auto flex max-w-5xl flex-wrap gap-2 px-4 pt-5 sm:px-7">
        {statuses.map(({ id, label }) => (
          <Button key={id} asChild size="sm" variant={status.id === id ? "secondary" : "outline"}>
            <Link href={supportHref(id)} aria-current={status.id === id ? "page" : undefined} prefetch={false}>
              {label}
            </Link>
          </Button>
        ))}
      </nav>
      {reports.length === 0 ? (
        <p className="px-4 py-10 text-center text-sm text-mut">
          {requestedPage > 1 ? "Aucun signalement sur cette page."
            : status.id === "ouverts" ? "Aucun signalement ouvert."
            : status.id === "resolus" ? "Aucun signalement résolu."
            : "Aucun signalement pour le moment."}
        </p>
      ) : (
        <FeedbackInbox reports={reports.slice(0, pageSize).map((report) => ({
          ...report,
          createdAt: report.createdAt.toISOString(),
          lastReplyAt: report.lastReplyAt?.toISOString() ?? null,
        }))} />
      )}
      {(requestedPage > 1 || reports.length > pageSize) && (
        <nav aria-label="Pagination des signalements" className="mx-auto flex max-w-5xl flex-wrap items-center gap-3 px-4 pb-6 sm:px-7">
          <span className="text-sm tabular-nums text-mut">Page {requestedPage}</span>
          {requestedPage > 1 && (
            <Button asChild size="sm" variant="outline">
              <Link href={supportHref(status.id, reports.length === 0 ? 1 : requestedPage - 1)} prefetch={false}>
                {reports.length === 0 ? "Première page" : "Précédente"}
              </Link>
            </Button>
          )}
          {reports.length > pageSize && (
            <Button asChild size="sm" variant="outline">
              <Link href={supportHref(status.id, requestedPage + 1)} prefetch={false}>Suivante</Link>
            </Button>
          )}
        </nav>
      )}
    </>
  );
}
