"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Users,
  KanbanSquare,
  ListChecks,
  Settings,
  Plus,
  UsersRound,
} from "lucide-react";
import {
  CommandDialog,
  CommandInput,
  CommandList,
  CommandEmpty,
  CommandGroup,
  CommandItem,
  CommandShortcut,
} from "@/components/ui/command";

type CampaignOption = { id: string; slug: string; name: string; emoji: string; pinned: boolean };
type CampaignsResponse = { campaigns?: CampaignOption[] };

export function CommandMenuContent({
  open,
  onOpenChange,
  onCloseAutoFocus,
  presidentialEnabled = false,
  listShortcuts = [],
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCloseAutoFocus: (event: Event) => void;
  presidentialEnabled?: boolean;
  listShortcuts?: Array<{ id: string; name: string }>;
}) {
  const [campaigns, setCampaigns] = useState<CampaignOption[]>([]);
  const router = useRouter();

  // Charge les campagnes à la première ouverture de la palette.
  useEffect(() => {
    if (!open || campaigns.length) return;
    const controller = new AbortController();
    void fetch("/api/command/campaigns", { signal: controller.signal })
      .then(async (r): Promise<CampaignsResponse> =>
        r.ok ? ((await r.json()) as CampaignsResponse) : { campaigns: [] },
      )
      .then((d) => { if (!controller.signal.aborted) setCampaigns(d.campaigns ?? []); })
      .catch(() => {});
    return () => controller.abort();
  }, [open, campaigns.length]);

  function go(href: string) {
    onOpenChange(false);
    router.push(href);
  }

  return (
    <>
      <CommandDialog open={open} onOpenChange={onOpenChange} onCloseAutoFocus={onCloseAutoFocus}>
        <CommandInput placeholder="Rechercher ou naviguer…" />
        <CommandList>
          <CommandEmpty>Aucun résultat.</CommandEmpty>
          <CommandGroup heading="Navigation">
            <CommandItem onSelect={() => go("/contacts")}>
              <Users />
              Contacts — annuaire des décideurs
            </CommandItem>
            <CommandItem onSelect={() => go("/campaigns")}>
              <KanbanSquare />
              Campagnes
            </CommandItem>
            <CommandItem onSelect={() => go("/lists")}>
              <ListChecks />
              Listes partagées
            </CommandItem>
            {presidentialEnabled && (
              <CommandItem onSelect={() => go("/presidentielle")}>
                <UsersRound />
                Présidentielle 2027
              </CommandItem>
            )}
            <CommandItem onSelect={() => go("/settings")}>
              <Settings />
              Paramètres
            </CommandItem>
          </CommandGroup>
          {listShortcuts.length > 0 && (
            <CommandGroup heading="Listes épinglées">
              {listShortcuts.map((list) => (
                <CommandItem key={list.id} onSelect={() => go(`/contacts?list=${list.id}`)}>
                  <ListChecks />
                  {list.name}
                </CommandItem>
              ))}
            </CommandGroup>
          )}
          <CommandGroup heading="Campagnes épinglées">
            {campaigns.filter((c) => c.pinned).map((c) => (
              <CommandItem key={c.id} onSelect={() => go(`/campaigns/${c.slug}`)}>
                <span>{c.emoji}</span>
                {c.name}
                <CommandShortcut>Kanban</CommandShortcut>
              </CommandItem>
            ))}
          </CommandGroup>
          <CommandGroup heading="Actions">
            <CommandItem onSelect={() => go("/contacts?new=1")}>
              <Plus />
              Nouveau contact
            </CommandItem>
            <CommandItem onSelect={() => go("/campaigns?new=1")}>
              <Plus />
              Nouvelle campagne
            </CommandItem>
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </>
  );
}
