import { db } from "@/lib/db";
import { can } from "@/lib/constants";
import { requireSession } from "@/lib/auth";
import { PageHeader } from "@/components/layout/page-header";
import { TasksView } from "@/components/tasks/tasks-view";

export const metadata = { title: "Tâches" };

export default async function TasksPage() {
  const session = await requireSession();

  const canEdit = can(session.role, "task:edit");
  const tasks = await db.task.findMany({
    where: { workspaceId: session.workspaceId },
    orderBy: [{ done: "asc" }, { dueDate: "asc" }, { createdAt: "desc" }],
    take: 500,
    select: {
      id: true,
      title: true,
      notes: true,
      dueDate: true,
      done: true,
      assignedToId: true,
      contact: {
        select: {
          firstName: true,
          lastName: true,
          id: true,
          avatarColor: true,
        },
      },
      assignee: { select: { name: true } },
    },
  });

  return (
    <>
      <PageHeader
        crumbs={[{ label: "Actyl" }, { label: "Tâches" }]}
        title="Tâches & relances"
        description="Suivi opérationnel de l'équipe : qui relance qui, et pour quand."
      />
      <TasksView
        tasks={tasks.map((t) => ({
          id: t.id,
          title: t.title,
          notes: t.notes,
          dueDate: t.dueDate?.toISOString() ?? null,
          done: t.done,
          assignedToId: t.assignedToId,
          assignee: t.assignee?.name ?? null,
          contact: t.contact
            ? { id: t.contact.id, name: `${t.contact.firstName} ${t.contact.lastName}`, avatarColor: t.contact.avatarColor }
            : null,
        }))}
        canEdit={canEdit}
        canDelete={can(session.role, "task:delete")}
        currentUserId={session.user.id}
      />
    </>
  );
}
