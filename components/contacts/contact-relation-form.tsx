"use client";

import { useActionState, useEffect, useState } from "react";
import { addContactRelationAction } from "@/app/actions/contact-relations";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fullName } from "@/lib/utils";

type Choice = { id: string; firstName: string; lastName: string; institution: string | null };
type SearchResult = { query: string; rows: Choice[]; error: boolean };

const selectClass = "h-9 w-full rounded-md border border-line bg-elev px-2 text-sm text-fg";

export function ContactRelationForm({ contactId, teams }: {
  contactId: string;
  teams: Array<{ id: string; candidateName: string; election: string }>;
}) {
  const [mode, setMode] = useState<"contact" | "campaign">("contact");
  const [query, setQuery] = useState("");
  const [choice, setChoice] = useState("");
  const [result, setResult] = useState<SearchResult>();
  const [state, action, pending] = useActionState(addContactRelationAction.bind(null, contactId), {});
  const search = query.trim();
  const currentResult = result?.query === search ? result : undefined;
  const rows = currentResult?.rows ?? [];

  useEffect(() => {
    if (mode !== "contact" || search.length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({ q: search, exclude: contactId });
        const response = await fetch(`/api/contacts/lookup?${params}`, { signal: controller.signal });
        if (!response.ok) throw new Error();
        const data = await response.json() as { rows: Choice[] };
        if (!controller.signal.aborted) setResult({ query: search, rows: data.rows, error: false });
      } catch {
        if (!controller.signal.aborted) setResult({ query: search, rows: [], error: true });
      }
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [contactId, mode, search]);

  return (
    <form action={action} className="space-y-4 rounded-xl border border-line bg-raised p-4">
      <fieldset disabled={pending} className="grid gap-3 sm:grid-cols-2">
        <legend className="mb-3 text-base font-semibold text-fg">Relier cette personne</legend>
        <label className="space-y-1 text-sm text-mut">
          <span>Type de lien</span>
          <select
            name="mode"
            className={selectClass}
            value={mode}
            onChange={(event) => {
              setMode(event.target.value === "campaign" ? "campaign" : "contact");
              setChoice("");
            }}
          >
            <option value="contact">Contact lié</option>
            {teams.length > 0 && <option value="campaign">Membre d’une campagne</option>}
          </select>
        </label>
        {mode === "campaign" ? (
          <label className="space-y-1 text-sm text-mut">
            <span>Candidat·e</span>
            <select name="targetId" className={selectClass} value={choice} onChange={(event) => setChoice(event.target.value)} required>
              <option value="">Choisir un·e candidat·e</option>
              {teams.map((team) => <option key={team.id} value={team.id}>{team.candidateName} · {team.election}</option>)}
            </select>
          </label>
        ) : (
          <>
            <label className="space-y-1 text-sm text-mut">
              <span>Rechercher un contact</span>
              <Input value={query} onChange={(event) => { setQuery(event.target.value); setChoice(""); }} maxLength={100} placeholder="Nom ou organisation" />
            </label>
            {search.length >= 2 && (
              <div className="space-y-1 sm:col-span-2" aria-live="polite">
                {rows.length ? (
                  <label className="block space-y-1 text-sm text-mut">
                    <span>Contact à relier</span>
                    <select name="targetId" className={selectClass} value={choice} onChange={(event) => setChoice(event.target.value)} required>
                      <option value="">Choisir une fiche</option>
                      {rows.map((row) => <option key={row.id} value={row.id}>{fullName(row)}{row.institution ? ` · ${row.institution}` : ""}</option>)}
                    </select>
                  </label>
                ) : (
                  <p className="text-sm text-faint">
                    {currentResult?.error ? "Recherche indisponible." : currentResult ? "Aucune fiche trouvée." : "Recherche…"}
                  </p>
                )}
              </div>
            )}
          </>
        )}
        <label className="space-y-1 text-sm text-mut sm:col-span-2">
          <span>{mode === "campaign" ? "Rôle dans la campagne (facultatif)" : "Nature du lien"}</span>
          <Input key={mode} name="label" required={mode === "contact"} minLength={mode === "contact" ? 2 : undefined} maxLength={120} placeholder={mode === "campaign" ? "Ex. Responsable du programme" : "Ex. Collègues au sein de l’association"} />
        </label>
      </fieldset>
      <Button type="submit" size="sm" disabled={pending || !choice}>
        {pending ? "Enregistrement…" : "Ajouter le lien"}
      </Button>
      <p className={state.error ? "text-sm text-rose-600" : "text-sm text-mut"} role="status">{state.error ?? state.message}</p>
    </form>
  );
}
