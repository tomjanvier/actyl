"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, ArrowRight, Loader2 } from "lucide-react";
import { enterAdminWorkspaceAction } from "@/app/actions/admin";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/filter-bar";
import { AccountRequestsSection } from "./settings-access";
import { CreateWorkspaceForm } from "./settings-forms";
import { toast } from "sonner";

type Workspace = {
  id: string;
  name: string;
  slug: string;
  memberships: Array<{
    user: { id: string; name: string; email: string };
    role: string;
  }>;
  _count: { contacts: number; campaigns: number; lists: number };
};
type Pending = {
  id: string;
  name: string;
  email: string;
  orgName: string;
  website: string | null;
  phone: string | null;
  monthlyContributionInterest: string | null;
  monthlyContributionAmount: number | null;
  createdAt: string;
};
export function AdminAccountRequests({
  pending,
  signupMode,
}: {
  pending: Pending[];
  signupMode: "OPEN" | "APPROVAL";
}) {
  const router = useRouter();
  return (
    <AccountRequestsSection
      isAdmin
      signupMode={signupMode}
      pending={pending}
      onChanged={() => router.refresh()}
    />
  );
}

export function AdminWorkspaces({
  workspaces,
  currentWorkspaceId,
}: {
  workspaces: Workspace[];
  currentWorkspaceId: string;
}) {
  const [query, setQuery] = useState("");
  const [entering, setEntering] = useState<string | null>(null);
  const router = useRouter();
  const search = query.trim().toLocaleLowerCase("fr");
  const visibleWorkspaces = workspaces.filter((workspace) =>
    [workspace.name, workspace.slug, ...workspace.memberships.flatMap(({ user }) => [user.name, user.email])]
      .some((value) => value.toLocaleLowerCase("fr").includes(search)),
  );

  async function enter(id: string) {
    setEntering(id);
    const data = new FormData();
    data.set("workspaceId", id);
    try {
      await enterAdminWorkspaceAction(data);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Accès impossible");
    } finally {
      setEntering(null);
    }
  }
  return (
    <section className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="crm-surface min-w-0 overflow-hidden rounded-xl">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4">
          <h2 className="font-semibold text-fg">Espaces de travail</h2>
          <SearchField
            value={query}
            onValueChange={setQuery}
            placeholder="Rechercher un espace…"
            width="w-full sm:w-60"
          />
        </header>
        {visibleWorkspaces.map((w) => (
          <article
            key={w.id}
            className="border-b border-linesoft p-4 last:border-0"
          >
            <div className="flex flex-wrap items-center gap-3">
              <Building2 className="size-5 text-faint" />
              <div className="min-w-0 flex-1">
                <h3 className="font-medium text-fg">{w.name}</h3>
                <p className="text-xs text-mut">
                  {w.slug}
                  {w.id === currentWorkspaceId ? " · espace actuel" : ""}
                </p>
              </div>
              <Button
                variant="outline"
                disabled={entering !== null}
                onClick={() => void enter(w.id)}
              >
                {entering === w.id ? (
                  <Loader2 className="animate-spin" />
                ) : (
                  <ArrowRight />
                )}
                Administrer
              </Button>
            </div>
            <p className="mt-3 text-xs text-mut">
              {w.memberships.length} membre
              {w.memberships.length > 1 ? "s" : ""} · {w._count.contacts}{" "}
              contacts · {w._count.campaigns} campagnes · {w._count.lists}{" "}
              listes
            </p>
            <details className="mt-3 text-xs">
              <summary className="cursor-pointer py-2 text-mut">
                Voir les membres et les rôles
              </summary>
              <ul className="space-y-2 py-2">
                {w.memberships.map((m) => (
                  <li
                    key={m.user.id}
                    className="flex flex-wrap justify-between gap-2 text-mut"
                  >
                    <span>
                      {m.user.name} · {m.user.email}
                    </span>
                    <span className="font-medium text-fg">{m.role}</span>
                  </li>
                ))}
              </ul>
            </details>
          </article>
        ))}
        {visibleWorkspaces.length === 0 && (
          <p className="p-6 text-sm text-mut">
            {search ? "Aucun espace ne correspond à la recherche." : "Aucun espace de travail."}
          </p>
        )}
      </div>
      <CreateWorkspaceForm onCreated={() => router.refresh()} />
    </section>
  );
}
