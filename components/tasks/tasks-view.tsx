"use client";

import dynamic from "next/dynamic";
import { useCallback, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Plus, Check, Trash2, CalendarDays, UserRound, ListTodo, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { cn, formatDate } from "@/lib/utils";
import {
  toggleTaskDoneAction,
  deleteTaskAction,
} from "@/app/actions/mobilization";
import { Button } from "@/components/ui/button";
import { EntityAvatar } from "@/components/ui/badge";

const TaskCreateForm = dynamic(
  () => import("./task-create-form").then((module) => module.TaskCreateForm),
  { loading: () => <p role="status" className="text-sm text-mut">Chargement du formulaire…</p> },
);

type TaskRow = {
  id: string;
  title: string;
  notes: string | null;
  dueDate: string | null;
  done: boolean;
  assignedToId: string | null;
  assignee: string | null;
  contact: { id: string; name: string; avatarColor: string } | null;
};

export function TasksView({
  tasks,
  canEdit,
  canDelete,
  currentUserId,
}: {
  tasks: TaskRow[];
  canEdit: boolean;
  canDelete: boolean;
  currentUserId: string;
}) {
  const router = useRouter();
  const [isRefreshing, startTransition] = useTransition();
  const [showForm, setShowForm] = useState(false);
  const [busyTask, setBusyTask] = useState<string | null>(null);
  const [filter, setFilter] = useState<"mine" | "open" | "all">("mine");

  const refresh = useCallback(() => {
    startTransition(() => router.refresh());
  }, [router]);

  const visible =
    filter === "mine"
      ? tasks.filter((t) => !t.done && t.assignedToId === currentUserId)
      : filter === "open"
        ? tasks.filter((t) => !t.done)
        : tasks;

  async function changeTask(task: TaskRow, remove = false) {
    if (busyTask || isRefreshing) return;
    if (remove && !confirm("Supprimer cette tâche ?")) return;
    setBusyTask(task.id);
    try {
      if (remove) await deleteTaskAction(task.id);
      else await toggleTaskDoneAction(task.id, !task.done);
      toast.success(remove ? "Tâche supprimée" : task.done ? "Tâche rouverte" : "Tâche terminée");
      refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Modification impossible");
    } finally {
      setBusyTask(null);
    }
  }

  return (
    <div className={cn("grid grid-cols-1 gap-6 px-4 py-5 sm:px-6", showForm && "lg:grid-cols-[minmax(0,1fr)_360px]")}>
      <div className="min-w-0">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-fg">Suivi des tâches</h2>
          {canEdit && (
            <Button variant="outline" aria-expanded={showForm} aria-controls="task-create-panel" onClick={() => setShowForm((open) => !open)}>
              <Plus aria-hidden="true" />{showForm ? "Fermer le formulaire" : "Nouvelle tâche"}
            </Button>
          )}
        </div>
        <div className="mb-3 flex flex-wrap items-center gap-1 rounded-lg bg-elev p-1 ring-1 ring-inset ring-line w-fit">
          {(
            [
              ["mine", "Mes tâches"],
              ["open", "Ouvertes"],
              ["all", "Toutes"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
              className={cn(
                "min-h-11 rounded-md px-3 py-1 text-[12.5px] font-medium transition-colors sm:min-h-8",
                filter === key
                  ? "bg-hoverstrong text-fg shadow-sm"
                  : "text-mut hover:text-fg",
              )}
            >
              {label}
            </button>
          ))}
          <span className="ml-auto pr-2 text-[11.5px] tabular-nums text-faint">
            {visible.filter((t) => !t.done).length} en cours
          </span>
        </div>

        <ul className="flex flex-col gap-1" aria-busy={busyTask !== null}>
          {visible.map((t) => (
            <li
              key={t.id}
              className="group flex items-start gap-3 rounded-xl border border-linesoft bg-card px-3.5 py-3 transition-colors hover:border-line"
            >
              {canEdit ? <button
                disabled={busyTask !== null || isRefreshing}
                aria-label={t.done ? `Rouvrir la tâche ${t.title}` : `Terminer la tâche ${t.title}`}
                aria-pressed={t.done}
                onClick={() => void changeTask(t)}
                title={t.done ? "Rouvrir" : "Marquer terminée"}
                className={cn(
                  "flex size-11 shrink-0 items-center justify-center rounded-lg border transition-colors disabled:opacity-50 sm:size-8",
                  t.done
                    ? "border-emerald-500 bg-emerald-500 text-white"
                    : "border-line hover:border-emerald-500/60",
                )}
              >
                {busyTask === t.id ? <Loader2 className="size-4 animate-spin" /> : t.done && <Check className="size-4" strokeWidth={3} />}
              </button> : (
                <span className="grid size-8 shrink-0 place-items-center text-faint">
                  {t.done ? <Check aria-label="Terminée" className="size-4" /> : <ListTodo aria-label="En cours" className="size-4" />}
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p
                  className={cn(
                    "text-[13.5px] font-medium",
                    t.done ? "text-faint line-through" : "text-fg",
                  )}
                >
                  {t.title}
                </p>
                {t.notes && (
                  <p className="mt-0.5 line-clamp-2 text-[12px] leading-relaxed text-mut">
                    {t.notes}
                  </p>
                )}
                <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px] text-faint">
                  {t.contact && (
                    <Link
                      href={`/contacts/${t.contact.id}`}
                      className="inline-flex items-center gap-1 hover:text-accent-text"
                    >
                      <EntityAvatar name={t.contact.name} color={t.contact.avatarColor} size="sm" />
                      {t.contact.name}
                    </Link>
                  )}
                  {t.dueDate && (
                    <span
                      className={cn(
                        "inline-flex items-center gap-1",
                        !t.done &&
                          new Date(t.dueDate) < new Date() &&
                          "font-medium text-rose-700 dark:text-rose-400",
                      )}
                    >
                      <CalendarDays className="size-3" />
                      échéance {formatDate(t.dueDate)}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1">
                    <UserRound className="size-3" />
                    {t.assignee ?? "non assignée"}
                  </span>
                </div>
              </div>
              {canDelete && (
                <Button
                  size="icon"
                  variant="ghost"
                  disabled={busyTask !== null || isRefreshing}
                  aria-label={`Supprimer la tâche ${t.title}`}
                  onClick={() => void changeTask(t, true)}
                  className="shrink-0 text-faint hover:text-rose-700 dark:hover:text-rose-400"
                >
                  <Trash2 aria-hidden="true" />
                </Button>
              )}
            </li>
          ))}
          {visible.length === 0 && (
            <li className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-line px-6 py-12 text-center">
              <ListTodo className="size-7 text-faint" />
              <p className="text-[13.5px] font-medium text-fg">Aucune tâche</p>
              <p className="max-w-xs text-[12.5px] text-mut">
                {filter === "mine" ? "Aucune tâche en cours ne vous est assignée."
                  : filter === "open" ? "Toutes les tâches affichées sont terminées."
                  : "Les tâches de cet espace apparaîtront ici."}
              </p>
            </li>
          )}
        </ul>
      </div>

      {canEdit && showForm && (
        <aside id="task-create-panel" className="animate-fade-up">
          <TaskCreateForm currentUserId={currentUserId} onCreated={refresh} />
        </aside>
      )}
    </div>
  );
}
