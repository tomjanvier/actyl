"use client";

import { useActionState, useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { createTaskAction, getTaskFormOptionsAction } from "@/app/actions/mobilization";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/controls";

type TaskOptions = Awaited<ReturnType<typeof getTaskFormOptionsAction>>;

export function TaskCreateForm({
  currentUserId,
  onCreated,
}: {
  currentUserId: string;
  onCreated: () => void;
}) {
  const [options, setOptions] = useState<TaskOptions | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    getTaskFormOptionsAction().then(
      (result) => { if (!cancelled) setOptions(result); },
      (failure: unknown) => { if (!cancelled) setError(failure instanceof Error ? failure.message : "Chargement impossible"); },
    );
    return () => { cancelled = true; };
  }, [attempt]);

  if (error) return (
    <div role="alert" className="space-y-3 rounded-xl border border-line p-4">
      <p className="text-sm text-mut">{error}</p>
      <Button variant="outline" onClick={() => { setError(null); setAttempt((value) => value + 1); }}>Réessayer</Button>
    </div>
  );
  if (!options) return <p role="status" className="text-sm text-mut">Chargement des contacts et des membres…</p>;
  return <QuickAddForm {...options} currentUserId={currentUserId} onCreated={onCreated} />;
}

function QuickAddForm({
  contacts,
  members,
  currentUserId,
  onCreated,
}: {
  contacts: TaskOptions["contacts"];
  members: TaskOptions["members"];
  currentUserId: string;
  onCreated: () => void;
}) {
  const [state, action, pending] = useActionState<
    { error?: string; ok?: boolean } | undefined,
    FormData
  >(createTaskAction, undefined);
  useEffect(() => {
    if (state?.ok) {
      toast.success("Tâche créée");
      onCreated();
    }
    if (state?.error) toast.error(state.error);
  }, [state, onCreated]);

  return (
    <form action={action} className="h-fit rounded-xl border border-dashed border-line p-4">
      <h3 className="mb-3 flex items-center gap-2 text-[13px] font-semibold text-fg">
        <Plus className="size-4 text-accent-text" /> Nouvelle tâche
      </h3>
      <Label htmlFor="task-title" className="mb-1 block">Intitulé *</Label>
      <Input id="task-title" name="title" minLength={3} maxLength={200} placeholder="Relancer le cabinet…" required className="mb-3" />
      <Label htmlFor="task-contact" className="mb-1 block">Contact concerné</Label>
      <select
        id="task-contact"
        name="contactId"
        defaultValue=""
        className="mb-3 min-h-11 w-full rounded-lg border border-line bg-elev px-2.5 text-[12.5px] text-fg outline-none focus-visible:ring-2 focus-visible:ring-accent-ring [&>option]:bg-raised"
      >
        <option value="">— aucun —</option>
        {contacts.map((c) => (
          <option key={c.id} value={c.id}>{c.name}</option>
        ))}
      </select>
      <Label htmlFor="task-assignee" className="mb-1 block">Assignée à</Label>
      <select
        id="task-assignee"
        name="assignedToId"
        defaultValue={currentUserId}
        className="mb-3 min-h-11 w-full rounded-lg border border-line bg-elev px-2.5 text-[12.5px] text-fg outline-none focus-visible:ring-2 focus-visible:ring-accent-ring [&>option]:bg-raised"
      >
        {members.map((m) => (
          <option key={m.userId} value={m.userId}>{m.name}</option>
        ))}
      </select>
      <Label htmlFor="task-due" className="mb-1 block">Échéance</Label>
      <Input id="task-due" name="dueDate" type="date" className="mb-3" />
      <Label htmlFor="task-notes" className="mb-1 block">Notes</Label>
      <Textarea id="task-notes" name="notes" maxLength={4000} rows={2} placeholder="Contexte, arguments…" className="mb-3" />
      <Button type="submit" size="sm" disabled={pending} className="w-full">
        {pending ? "Création…" : "Créer la tâche"}
      </Button>
    </form>
  );
}
