"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Users } from "lucide-react";
import { toast } from "sonner";
import { cn, formatDateTime } from "@/lib/utils";
import { listEventRsvpsAction } from "@/app/actions/mobilization";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

type RsvpRow = {
  id: string;
  name: string;
  email: string;
  response: string;
  createdAt: string;
};

type RsvpPage = {
  items: RsvpRow[];
  page: number;
  totalPages: number;
  total: number;
  yesCount: number;
  maybeCount: number;
  filter: string | null;
};

const RESPONSE_LABELS: Record<string, string> = {
  YES: "Oui",
  MAYBE: "Peut-être",
  NO: "Non",
};

const FILTERS = [
  { key: "", label: "Tous" },
  { key: "YES", label: "Oui" },
  { key: "MAYBE", label: "Peut-être" },
  { key: "NO", label: "Non" },
];

/**
 * Dialogue de suivi des inscriptions : liste complète paginée (50 par page)
 * avec filtre par réponse, en remplacement de l'aperçu limité à 20 noms.
 */
export function RsvpListDialog({ eventId, title, rsvpCount }: { eventId: string; title: string; rsvpCount: number }) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState("");
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<RsvpPage | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await listEventRsvpsAction(eventId, page, filter || undefined);
      if ("error" in res && res.error) {
        toast.error(res.error);
        setOpen(false);
        return;
      }
      if ("ok" in res) {
        setData({
          items: res.items,
          page: res.page,
          totalPages: res.totalPages,
          total: res.total,
          yesCount: res.yesCount,
          maybeCount: res.maybeCount,
          filter: res.filter,
        });
      }
    } catch {
      toast.error("Chargement impossible. Réessayez.");
    } finally {
      setLoading(false);
    }
  }, [eventId, page, filter]);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setPage(1);
          setFilter("");
        }
      }}
    >
      <DialogTrigger asChild>
        <button
          title={`Voir les inscriptions de ${title}`}
          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11.5px] text-mut hover:bg-hover hover:text-fg"
        >
          <Users className="size-3.5" /> Inscrits ({rsvpCount})
        </button>
      </DialogTrigger>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle className="truncate">Inscriptions — {title}</DialogTitle>
          <DialogDescription>
            {data ? `${data.total} inscription${data.total > 1 ? "s" : ""} · ${data.yesCount} oui · ${data.maybeCount} peut-être` : "Chargement…"}
          </DialogDescription>
        </DialogHeader>
        <div className="mt-1 flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrer par réponse">
          {FILTERS.map(({ key, label }) => (
            <button
              key={key}
              onClick={() => {
                setFilter(key);
                setPage(1);
              }}
              aria-pressed={filter === key}
              className={cn(
                "rounded-full px-2.5 py-1 text-[11.5px] ring-1 ring-inset ring-line transition-colors",
                filter === key ? "bg-elev text-fg" : "text-mut hover:bg-hover hover:text-fg",
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <ul className="mt-3 max-h-72 overflow-y-auto rounded-lg border border-linesoft">
          {loading && !data ? (
            <li className="flex items-center justify-center gap-2 py-10 text-[12.5px] text-mut">
              <Loader2 className="size-4 animate-spin" /> Chargement…
            </li>
          ) : data && data.items.length > 0 ? (
            data.items.map((rsvp) => (
              <li key={rsvp.id} className="flex items-center justify-between gap-3 border-b border-linesoft px-3.5 py-2 last:border-b-0">
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-medium text-fg">{rsvp.name}</p>
                  <p className="truncate text-[11.5px] text-faint">{rsvp.email} · {formatDateTime(rsvp.createdAt)}</p>
                </div>
                <span className="shrink-0 rounded-md bg-elev px-1.5 py-0.5 text-[10.5px] font-medium text-mut ring-1 ring-inset ring-line">
                  {RESPONSE_LABELS[rsvp.response] ?? rsvp.response}
                </span>
              </li>
            ))
          ) : (
            <li className="py-8 text-center text-[12.5px] text-mut">Aucune inscription pour ce filtre.</li>
          )}
        </ul>
        {data && data.totalPages > 1 && (
          <div className="mt-3 flex items-center justify-between text-[12px] text-mut">
            <Button
              variant="outline"
              size="sm"
              disabled={loading || data.page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Précédent
            </Button>
            <span className="tabular-nums">Page {data.page} / {data.totalPages}</span>
            <Button
              variant="outline"
              size="sm"
              disabled={loading || data.page >= data.totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              Suivant
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
