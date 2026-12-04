import { getEventDirectory } from "@/lib/event-directory";
import { requireSession } from "@/lib/auth";
import { can } from "@/lib/constants";
import { PageHeader } from "@/components/layout/page-header";
import { EventsView } from "@/components/events/events-view";

export const metadata = { title: "Événements" };

export default async function EventsPage() {
  const session = await requireSession();

  const canManage = can(session.role, "campaign:create");
  const canDelete = can(session.role, "campaign:delete");
  const events = await getEventDirectory(session.workspaceId, canManage || canDelete);

  return (
    <>
      <PageHeader
        crumbs={[{ label: "Actyl" }, { label: "Événements" }]}
        title="Événements & mobilisation terrain"
        description="Réunions, porte-à-porte, formations — publiez et suivez les inscriptions."
      />
      <EventsView
        events={events}
        canManage={canManage}
        canDelete={canDelete}
      />
    </>
  );
}
